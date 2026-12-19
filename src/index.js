const { spawn } = require('child_process');
const crypto = require('crypto');
const net = require('net');
const os = require('os');
const path = require('path');
const fs = require('fs');

const DEFAULT_PREFIXES = ['#', '.', '!'];
const DEFAULT_TIMEOUT_MS = 6000;
const DEFAULT_LONG_TIMEOUT_MS = 20000;

function normalizePrefixes(input) {
  if (input === undefined || input === null) {
    return [...DEFAULT_PREFIXES];
  }
  const rawList = Array.isArray(input) ? input : [input];
  const seen = new Set();
  const result = [];
  for (const item of rawList) {
    if (item === undefined || item === null) continue;
    const p = String(item);
    if (!seen.has(p)) {
      seen.add(p);
      result.push(p);
    }
  }
  return result.length > 0 ? result : [...DEFAULT_PREFIXES];
}

function getPrimaryPrefix(prefix) {
  const list = normalizePrefixes(prefix);
  const nonEmpty = list.find((p) => p !== '');
  return nonEmpty !== undefined ? nonEmpty : '';
}

function normalizeCallType(input) {
  const raw = String(input || 'video').trim().toLowerCase();
  if (['voice', 'audio', 'call', 'tlpon', 'telpon', 'telepon', 'vn', 'suara'].includes(raw)) {
    return 'audio';
  }
  if (['video', 'vcall', 'vcalls', 'vc', 'vid', 'vidcall'].includes(raw)) {
    return 'video';
  }
  return null;
}

function isHttpUrl(input) {
  return /^https?:\/\//i.test(String(input || '').trim());
}

function isYouTubeUrl(input) {
  return /^https?:\/\/(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i.test(
    String(input || '').trim()
  );
}

function looksLikeLocalPath(input) {
  const s = String(input || '').trim();
  if (!s || isHttpUrl(s)) return false;
  if (s.startsWith('/') || s.startsWith('./') || s.startsWith('../') || s.startsWith('~/')) {
    return true;
  }
  if (/^[a-zA-Z]:\\/.test(s)) return true;
  if (/\.(mp4|mkv|webm|mov|avi|mp3|wav|ogg|opus|m4a|flac|aac)$/i.test(s)) {
    return true;
  }
  return false;
}

function resolveLocalPath(rawPath) {
  const input = String(rawPath || '').trim();
  if (!input) return '';
  if (input === '~') return os.homedir();
  if (input.startsWith('~/')) {
    return path.join(os.homedir(), input.slice(2));
  }
  return path.resolve(input);
}

function isLexicallyInsideDir(targetPath, dirPath) {
  const rel = path.relative(path.resolve(dirPath), path.resolve(targetPath));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function isRealPathInsideDir(targetPath, dirPath) {
  try {
    const realFile = fs.realpathSync(targetPath);
    const realDir = fs.realpathSync(dirPath);
    const rel = path.relative(realDir, realFile);
    return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
  } catch {
    return false;
  }
}

function parseCommand(text, inputPrefixes = DEFAULT_PREFIXES) {
  if (typeof text !== 'string') return null;
  const raw = text.trim();
  if (!raw) return null;

  const prefixes = normalizePrefixes(inputPrefixes);
  const nonEmpty = prefixes
    .filter((p) => p !== '')
    .sort((a, b) => b.length - a.length);
  const allowNoPrefix = prefixes.includes('');

  let matchedPrefix = null;
  let body = '';

  for (const p of nonEmpty) {
    if (raw.startsWith(p)) {
      matchedPrefix = p;
      body = raw.slice(p.length).trim();
      break;
    }
  }

  if (matchedPrefix === null) {
    if (!allowNoPrefix) return null;
    matchedPrefix = '';
    body = raw;
  }

  if (!body) return null;

  const parts = body.split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const args = parts.slice(1);
  const restText = body.slice(parts[0].length).trim();

  return {
    prefix: matchedPrefix,
    cmd,
    command: cmd,
    args,
    text: restText,
    raw,
  };
}

function hasCommand(cmd, envPath) {
  const dirs = (envPath || process.env.PATH || '').split(path.delimiter);
  for (const dir of dirs) {
    if (!dir) continue;
    try {
      fs.accessSync(path.join(dir, cmd), fs.constants.X_OK);
      return true;
    } catch {}
  }
  return false;
}

function getFreePort(host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, host, () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 8787;
      server.close(() => resolve(port));
    });
  });
}

function cleanDigits(raw) {
  return String(raw || '').replace(/\D/g, '');
}

const ERROR_TEMPLATES = {
  NOT_PAIRED: () =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* NOT FOUND\n` +
    `│ *INFO:* WhatsApp belum ditautkan (fitur terkunci)\n` +
    `│ *SOLUSI:* Jalankan npx vidcalls-pair (atau node node_modules/vidcalls-bridge/pair.js)\n` +
    `╰────────────────────────`,

  RECONNECTING: () =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* RECONNECTING\n` +
    `│ *INFO:* Engine sedang menyambung ulang ke WA\n` +
    `│ *SOLUSI:* Tunggu 10–20 detik lalu coba lagi\n` +
    `╰────────────────────────`,

  ENGINE_OFFLINE: () =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* ENGINE OFFLINE\n` +
    `│ *INFO:* Engine lokal vidcalls-bridge belum berjalan\n` +
    `│ *SOLUSI:* Pastikan await vc.start() dipanggil saat bot start\n` +
    `╰────────────────────────`,

  ENGINE_TIMEOUT: () =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* TIMEOUT\n` +
    `│ *INFO:* Engine lokal terlalu lama merespons\n` +
    `│ *SOLUSI:* Coba lagi beberapa saat\n` +
    `╰────────────────────────`,

  BINARY_MISSING: (detail) =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* BINARY MISSING\n` +
    `│ *INFO:* File ${detail?.binary || 'engine Go'} tidak ditemukan\n` +
    `│ *SOLUSI:* Jalankan node node_modules/vidcalls-bridge/scripts/postinstall.js --force\n` +
    `│         atau unduh dari github.com/mhfzzcc/vidcalls-bridge/releases\n` +
    `╰────────────────────────`,

  UNSUPPORTED_PLATFORM: (detail) =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* UNSUPPORTED\n` +
    `│ *INFO:* Platform ${detail?.platform || process.platform}/${detail?.arch || process.arch} belum didukung\n` +
    `│ *SOLUSI:* Gunakan Termux Android (arm64) atau Linux (x64/arm64)\n` +
    `╰────────────────────────`,

  MISSING_DEPS: (detail) => {
    const missing = [];
    if (detail?.deps && !detail.deps.ffmpeg) missing.push('ffmpeg');
    if (detail?.deps && !detail.deps.yt_dlp) missing.push('yt-dlp');
    const list = missing.length ? missing.join(', ') : 'ffmpeg / yt-dlp';
    return (
      `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
      `│ *STATUS:* MISSING DEPS\n` +
      `│ *INFO:* Tool belum terpasang: ${list}\n` +
      `│ *SOLUSI:* Install di sistem atau taruh binary-nya di folder bin/\n` +
      `╰────────────────────────`
    );
  },

  FILE_NOT_FOUND: (detail) =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* FILE NOT FOUND\n` +
    `│ *INFO:* File lokal tidak ditemukan atau bukan file\n` +
    (detail?.path ? `│ *PATH:* ${detail.path}\n` : '') +
    `│ *SOLUSI:* Cek ulang lokasi & nama file\n` +
    `╰────────────────────────`,

  PATH_NOT_ALLOWED: () =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* ACCESS DENIED\n` +
    `│ *INFO:* Lokasi file berada di luar folder mediaDir yang diizinkan\n` +
    `│ *SOLUSI:* Taruh file media di dalam folder mediaDir\n` +
    `╰────────────────────────`,

  CALL_ACTIVE: (detail, p) => {
    const isAudio =
      detail?.call?.call_type === 'audio' || detail?.call?.type === 'audio';
    const jenis = isAudio ? 'telepon' : 'video call';
    return (
      `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
      `│ *STATUS:* CALL ACTIVE\n` +
      `│ *INFO:* Masih ada ${jenis} yang berjalan\n` +
      (detail?.call?.target ? `│ *TARGET:* +${detail.call.target}\n` : '') +
      `│ *SOLUSI:* Ketik *${p}hangup* untuk mengakhiri\n` +
      `╰────────────────────────`
    );
  },

  YT_BLOCKED: () =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* MEDIA FAILED\n` +
    `│ *INFO:* Gagal mengambil stream dari YouTube\n` +
    `│ *SOLUSI:* Coba link lain atau tambah cookies.txt di sessionDir\n` +
    `╰────────────────────────`,

  INVALID_REQUEST: (detail) =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* INVALID REQUEST\n` +
    `│ *INFO:* ${detail?.message || 'Parameter perintah tidak valid'}\n` +
    `╰────────────────────────`,
};

function formatVcNotice(code, detail = null, prefix = DEFAULT_PREFIXES) {
  const p = typeof prefix === 'string' ? prefix : getPrimaryPrefix(prefix);
  const tpl = ERROR_TEMPLATES[code];
  if (tpl) return tpl(detail, p);
  return (
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* ${code || 'ERROR'}\n` +
    `│ *INFO:* ${detail?.message || 'Terjadi kendala pada engine VC'}\n` +
    `╰────────────────────────`
  );
}

class VidCallsBridge {
  /**
   * @param {object} [options]
   * @param {string} [options.sessionDir]                Folder penyimpanan session.db & cookies.txt
   * @param {string} [options.binDir]                    Folder lokasi binary Go (dan opsional ffmpeg/yt-dlp)
   * @param {string} [options.mediaDir]                  Opsional: batasi akses path file lokal hanya di folder ini
   * @param {string|string[]} [options.prefix=['#','.','!']] Multi-prefix command
   * @param {string[]} [options.prefixes]                Alias untuk options.prefix
   * @param {boolean} [options.inheritStdio=true]        Tampilkan log & input Pairing Code di console
   * @param {boolean} [options.checkDeps=true]           Cek ffmpeg & yt-dlp saat start()
   * @param {boolean} [options.allowUnpairedStart=false] Tetap jalankan binary Go walau session.db belum ada
   * @param {number} [options.timeoutMs=6000]            Timeout request status
   * @param {number} [options.longTimeoutMs=20000]       Timeout request search/call
   */
  constructor(options = {}) {
    this.sessionDir = options.sessionDir || path.join(process.cwd(), 'vidcalls-session');
    this.binDir = options.binDir || path.join(__dirname, '..', 'bin');
    this.mediaDir = options.mediaDir ? resolveLocalPath(options.mediaDir) : null;
    this.prefixes = normalizePrefixes(options.prefix ?? options.prefixes);
    this.primaryPrefix = getPrimaryPrefix(this.prefixes);
    this.inheritStdio = options.inheritStdio !== false;
    this.checkDeps = options.checkDeps !== false;
    this.allowUnpairedStart = options.allowUnpairedStart === true;
    this.timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
    this.longTimeoutMs = options.longTimeoutMs || DEFAULT_LONG_TIMEOUT_MS;

    // Internal — diatur otomatis, pengguna tidak perlu urus port atau API key
    this._host = '127.0.0.1';
    this._port = null;
    this._token = crypto.randomBytes(16).toString('hex');
    this._baseUrl = null;
    this._proc = null;
    this._startingPromise = null;
    this._cleanup = () => this.stop();
  }

  _resolvePrefix(override) {
    if (typeof override === 'string') return override;
    if (Array.isArray(override)) return getPrimaryPrefix(override);
    return this.primaryPrefix;
  }

  _envPath() {
    return `${this.binDir}${path.delimiter}${process.env.PATH || ''}`;
  }

  _resolveBinary() {
    const isTermux =
      process.platform === 'android' ||
      Boolean(process.env.PREFIX && process.env.PREFIX.includes('com.termux'));

    let name = null;
    if (isTermux) {
      name = 'wa-vc-android-arm64';
    } else if (process.platform === 'linux') {
      if (process.arch === 'arm64') name = 'wa-vc-linux-arm64';
      else if (process.arch === 'x64') name = 'wa-vc-linux-amd64';
    }

    if (!name) {
      return {
        ok: false,
        code: 'UNSUPPORTED_PLATFORM',
        platform: process.platform,
        arch: process.arch,
        message: `Platform belum didukung: ${process.platform}/${process.arch}`,
      };
    }

    const fullPath = path.join(this.binDir, name);
    if (!fs.existsSync(fullPath)) {
      const postinstallPath = path.join(__dirname, '..', 'scripts', 'postinstall.js');
      return {
        ok: false,
        code: 'BINARY_MISSING',
        binary: name,
        path: fullPath,
        message:
          `Binary tidak ditemukan: ${fullPath}\n` +
          `Jalankan: node "${postinstallPath}" --force\n` +
          'Atau unduh manual dari https://github.com/mhfzzcc/vidcalls-bridge/releases',
      };
    }

    try {
      fs.chmodSync(fullPath, 0o755);
    } catch {}

    return { ok: true, name, path: fullPath };
  }

  _detectDeps() {
    const envPath = this._envPath();
    const check = (tool) => {
      const localTool = path.join(this.binDir, tool);
      if (fs.existsSync(localTool)) {
        try {
          fs.chmodSync(localTool, 0o755);
        } catch {}
      }
      return hasCommand(tool, envPath);
    };
    return {
      ffmpeg: check('ffmpeg'),
      yt_dlp: check('yt-dlp'),
    };
  }

  _hasSessionFile() {
    try {
      const stat = fs.statSync(path.join(this.sessionDir, 'session.db'));
      return stat.isFile() && stat.size > 0;
    } catch {
      return false;
    }
  }

  _validateLocalMediaPath(rawPath) {
    const resolved = resolveLocalPath(rawPath);
    if (!resolved) {
      return { ok: false, code: 'INVALID_REQUEST', message: 'Path file tidak boleh kosong' };
    }

    if (this.mediaDir && !isLexicallyInsideDir(resolved, this.mediaDir)) {
      return { ok: false, code: 'PATH_NOT_ALLOWED', message: 'Path berada di luar mediaDir' };
    }

    let stat;
    try {
      stat = fs.statSync(resolved);
    } catch {
      return { ok: false, code: 'FILE_NOT_FOUND', path: resolved, message: 'File tidak ditemukan' };
    }

    if (!stat.isFile()) {
      return { ok: false, code: 'FILE_NOT_FOUND', path: resolved, message: 'Path bukan file' };
    }

    if (this.mediaDir && !isRealPathInsideDir(resolved, this.mediaDir)) {
      return { ok: false, code: 'PATH_NOT_ALLOWED', message: 'Symlink mengarah ke luar mediaDir' };
    }

    return { ok: true, path: resolved };
  }

  parseCommand(text) {
    return parseCommand(text, this.prefixes);
  }

  _waitUntilReady(proc) {
    return new Promise((resolve, reject) => {
      let done = false;
      let timer = null;

      const finish = (err) => {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        if (err) reject(err);
        else resolve();
      };

      const tick = async () => {
        if (done) return;
        if (this._proc !== proc || proc.exitCode !== null) {
          return finish(
            new Error('[vidcalls-bridge] Engine berhenti sebelum siap digunakan.')
          );
        }
        try {
          const res = await fetch(`${this._baseUrl}/health`);
          if (res.ok) {
            const data = await res.json();
            if (!done && data.ok) return finish();
          }
        } catch {}
        if (!done) timer = setTimeout(tick, 500);
      };

      proc.once('error', (err) => finish(err));
      proc.once('exit', () => {
        finish(
          new Error('[vidcalls-bridge] Engine berhenti sebelum siap digunakan.')
        );
      });
      tick();
    });
  }

  async start() {
    if (this._startingPromise) return this._startingPromise;
    if (this._proc) return;

    this._startingPromise = (async () => {
      try {
        fs.mkdirSync(this.sessionDir, { recursive: true });
        const bin = this._resolveBinary();
        if (!bin.ok) {
          throw new Error(`[vidcalls-bridge] ${bin.message}`);
        }

        if (!this.allowUnpairedStart && !this._hasSessionFile()) {
          console.warn(
            `[vidcalls-bridge] WhatsApp belum ditautkan (session.db tidak ditemukan di ${this.sessionDir}). ` +
              'Semua fitur terkunci sampai pairing selesai. Jalankan: npx vidcalls-pair'
          );
          return;
        }

        if (this.checkDeps) {
          const deps = this._detectDeps();
          const missing = [];
          if (!deps.ffmpeg) missing.push('ffmpeg');
          if (!deps.yt_dlp) missing.push('yt-dlp');
          if (missing.length > 0) {
            console.warn(
              `[vidcalls-bridge] Peringatan: tool belum terpasang (${missing.join(', ')}). ` +
                `Install dulu di sistem atau taruh binary-nya di ${this.binDir}`
            );
          }
        }

        this._port = await getFreePort(this._host);
        this._baseUrl = `http://${this._host}:${this._port}`;

        const proc = spawn(bin.path, [], {
          cwd: this.sessionDir,
          stdio: this.inheritStdio ? 'inherit' : 'ignore',
          env: {
            ...process.env,
            PATH: this._envPath(),
            API_ADDR: `${this._host}:${this._port}`,
            API_KEY: this._token,
          },
        });
        this._proc = proc;

        proc.on('exit', (code, signal) => {
          console.log(
            `[vidcalls-bridge] berhenti (code=${code}, signal=${signal || '-'})`
          );
          process.removeListener('exit', this._cleanup);
          if (this._proc === proc) {
            this._proc = null;
            this._baseUrl = null;
          }
        });

        process.once('exit', this._cleanup);

        try {
          await this._waitUntilReady(proc);
        } catch (err) {
          this.stop();
          throw err;
        }
      } finally {
        this._startingPromise = null;
      }
    })();

    return this._startingPromise;
  }

  stop() {
    const proc = this._proc;
    this._proc = null;
    this._baseUrl = null;
    process.removeListener('exit', this._cleanup);
    if (proc && !proc.killed) {
      try {
        proc.kill('SIGTERM');
      } catch {}
    }
  }

  async _req(endpoint, options = {}, timeoutMs = this.timeoutMs, auth = true) {
    if (!this._baseUrl || !this._proc) {
      return {
        ok: false,
        code: this._hasSessionFile() ? 'ENGINE_OFFLINE' : 'NOT_PAIRED',
        message: this._hasSessionFile()
          ? 'Engine lokal belum berjalan'
          : 'WhatsApp belum ditautkan',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };
    if (auth) headers['X-API-Key'] = this._token;

    try {
      const res = await fetch(`${this._baseUrl}${endpoint}`, {
        ...options,
        signal: controller.signal,
        headers,
      });

      let data;
      try {
        data = await res.json();
      } catch {
        return {
          ok: false,
          code: 'ENGINE_ERROR',
          message: `Respons tidak valid dari engine (HTTP ${res.status})`,
        };
      }

      if (!res.ok || data.ok === false) {
        const rawErr = String(data.error || data.message || `HTTP ${res.status}`);
        let code = data.code || 'ENGINE_ERROR';
        if (/not a bot|cookies|yt-dlp|youtube/i.test(rawErr)) {
          code = 'YT_BLOCKED';
        } else if (/belum.*(pair|taut|login)|not paired/i.test(rawErr)) {
          code = 'NOT_PAIRED';
        } else if (/active|sedang.*(call|vc|tlpon|telepon)/i.test(rawErr)) {
          code = 'CALL_ACTIVE';
        }
        return { ok: false, ...data, code, message: rawErr };
      }

      return data;
    } catch (err) {
      if (err?.name === 'AbortError') {
        return { ok: false, code: 'ENGINE_TIMEOUT', message: 'Engine terlalu lama merespons' };
      }
      return { ok: false, code: 'ENGINE_OFFLINE', message: err?.message || 'Koneksi lokal gagal' };
    } finally {
      clearTimeout(timer);
    }
  }

  _withNotice(res, prefixOverride) {
    if (res && !res.ok && !res.formatted) {
      return {
        ...res,
        formatted: formatVcNotice(res.code, res, this._resolvePrefix(prefixOverride)),
      };
    }
    return res;
  }

  async checkStatus() {
    const bin = this._resolveBinary();
    const deps = this._detectDeps();

    if (!bin.ok) {
      return {
        ok: false,
        code: bin.code,
        binary: bin.binary,
        platform: bin.platform,
        arch: bin.arch,
        paired: false,
        connected: false,
        active_call: false,
        deps,
        message: bin.message,
      };
    }

    if (!this._proc || !this._baseUrl) {
      const hasSession = this._hasSessionFile();
      return {
        ok: false,
        code: hasSession ? 'ENGINE_OFFLINE' : 'NOT_PAIRED',
        paired: hasSession,
        connected: false,
        active_call: false,
        deps,
        message: hasSession ? 'Engine lokal belum berjalan' : 'WhatsApp belum ditautkan',
      };
    }

    const health = await this._req('/health', {}, this.timeoutMs, false);
    if (!health.ok) {
      return {
        ok: false,
        code: health.code,
        paired: this._hasSessionFile(),
        connected: false,
        active_call: false,
        deps,
        message: health.message,
      };
    }

    if (health.paired === false) {
      return {
        ok: false,
        code: 'NOT_PAIRED',
        paired: false,
        connected: false,
        active_call: Boolean(health.active),
        deps,
        message: 'WhatsApp belum ditautkan',
      };
    }

    const st = await this._req('/api/status', {}, this.timeoutMs, true);
    if (!st.ok) {
      return {
        ok: false,
        code: st.code,
        paired: Boolean(health.paired),
        connected: false,
        active_call: Boolean(health.active),
        deps,
        message: st.message,
      };
    }

    const paired = Boolean(st.paired);
    const connected = st.connected !== false && paired;
    const activeCall = Boolean(st.active || st.active_call);

    let code = 'READY';
    let message = 'Terhubung dan siap digunakan';
    if (!paired) {
      code = 'NOT_PAIRED';
      message = 'WhatsApp belum ditautkan';
    } else if (!connected) {
      code = 'RECONNECTING';
      message = 'Engine sedang menyambung ulang ke WA';
    }

    return {
      ok: code === 'READY',
      code,
      paired,
      connected,
      jid: st.jid || '',
      active_call: activeCall,
      call: st.call,
      deps,
      message,
    };
  }

  status() {
    return this.checkStatus();
  }

  async ensureReady({
    allowActiveCall = false,
    requireYtDlp = true,
    requireFfmpeg = true,
    prefix,
  } = {}) {
    const st = await this.checkStatus();
    const activePrefix = this._resolvePrefix(prefix);

    if (
      [
        'UNSUPPORTED_PLATFORM',
        'BINARY_MISSING',
        'ENGINE_OFFLINE',
        'ENGINE_TIMEOUT',
        'ENGINE_ERROR',
      ].includes(st.code)
    ) {
      return { ready: false, status: st, text: formatVcNotice(st.code, st, activePrefix) };
    }
    if (!st.paired || st.code === 'NOT_PAIRED') {
      return { ready: false, status: st, text: formatVcNotice('NOT_PAIRED', st, activePrefix) };
    }
    if (!st.connected || st.code === 'RECONNECTING') {
      return { ready: false, status: st, text: formatVcNotice('RECONNECTING', st, activePrefix) };
    }
    if (st.deps) {
      const missingFfmpeg = requireFfmpeg && !st.deps.ffmpeg;
      const missingYtDlp = requireYtDlp && !st.deps.yt_dlp;
      if (missingFfmpeg || missingYtDlp) {
        return {
          ready: false,
          status: st,
          text: formatVcNotice(
            'MISSING_DEPS',
            {
              deps: {
                ffmpeg: requireFfmpeg ? st.deps.ffmpeg : true,
                yt_dlp: requireYtDlp ? st.deps.yt_dlp : true,
              },
            },
            activePrefix
          ),
        };
      }
    }
    if (!allowActiveCall && st.active_call) {
      return { ready: false, status: st, text: formatVcNotice('CALL_ACTIVE', st, activePrefix) };
    }

    return { ready: true, status: st, text: null };
  }

  async buildMenu(usedPrefix) {
    const st = await this.checkStatus();
    const p = this._resolvePrefix(usedPrefix);
    const prefixListText = this.prefixes
      .map((item) => (item === '' ? '(tanpa prefix)' : item))
      .join('  ');

    const unlocked = Boolean(st.ok && st.paired && st.connected);
    const lock = unlocked ? '🔓' : '🔒';

    const activeCallType =
      st.call?.call_type === 'audio' || st.call?.type === 'audio'
        ? 'TELEPON'
        : 'VC';

    let badge = 'NOT FOUND (Belum Ditautkan)';
    if (st.code === 'BINARY_MISSING') badge = 'BINARY TIDAK DITEMUKAN';
    else if (st.code === 'UNSUPPORTED_PLATFORM') badge = 'PLATFORM BELUM DIDUKUNG';
    else if (st.code === 'ENGINE_OFFLINE') badge = 'ENGINE OFFLINE';
    else if (st.code === 'ENGINE_TIMEOUT') badge = 'ENGINE TIMEOUT';
    else if (st.code === 'RECONNECTING') badge = 'RECONNECTING...';
    else if (st.paired && st.connected && st.active_call) {
      badge = `TERHUBUNG • SEDANG ${activeCallType}`;
    } else if (st.paired && st.connected) {
      badge = 'TERHUBUNG • SIAP';
    }

    const nomorText = st.jid ? `+${String(st.jid).split('@')[0]}` : '-';
    const mediaText = st.deps
      ? `ffmpeg: ${st.deps.ffmpeg ? 'OK' : 'MISSING'} | yt-dlp: ${st.deps.yt_dlp ? 'OK' : 'MISSING'}`
      : '-';

    const footerHint =
      st.code === 'NOT_PAIRED'
        ? `\n_WhatsApp belum ditautkan (fitur terkunci). Jalankan \`npx vidcalls-pair\` di terminal dulu._`
        : '';

    return (
      `╭───〔 *VIDCALLS-BRIDGE MENU* 〕\n` +
      `│ *Status  :* ${badge}\n` +
      `│ *Akun WA :* ${nomorText}\n` +
      `│ *Media   :* ${mediaText}\n` +
      `│ *Prefix  :* ${prefixListText}\n` +
      `├────────────────────────\n` +
      `│ • *${p}vcstatus* — Cek status & media\n` +
      `│ • ${lock} *${p}cari <judul>* — Cari YouTube\n` +
      `│ • ${lock} *${p}vcall <nomor> <judul/url/path>*\n` +
      `│   └ Video call (YouTube / file lokal)\n` +
      `│ • ${lock} *${p}tlpon <nomor> <judul/url/path>*\n` +
      `│   └ Telepon biasa (YouTube / file lokal)\n` +
      `│ • ${lock} *${p}hangup* — Akhiri panggilan\n` +
      `╰────────────────────────` +
      footerHint
    );
  }

  async search(query, { prefix } = {}) {
    const q = String(query || '').trim();
    if (!q) {
      return this._withNotice(
        { ok: false, code: 'INVALID_REQUEST', message: 'Query pencarian tidak boleh kosong' },
        prefix
      );
    }

    const guard = await this.ensureReady({
      allowActiveCall: true,
      requireYtDlp: true,
      requireFfmpeg: false,
      prefix,
    });
    if (!guard.ready) {
      return { ok: false, code: guard.status.code, formatted: guard.text, status: guard.status };
    }

    const res = await this._req(
      `/api/search?q=${encodeURIComponent(q)}`,
      {},
      this.longTimeoutMs,
      true
    );
    return this._withNotice(res, prefix);
  }

  async call({
    target,
    type = 'video',
    path: localPath,
    file_path,
    query,
    video_url,
    audio_url,
    title,
    notify,
    prefix,
  } = {}) {
    const callType = normalizeCallType(type);
    if (!callType) {
      return this._withNotice(
        {
          ok: false,
          code: 'INVALID_REQUEST',
          message: 'Tipe panggilan tidak valid (gunakan "video" atau "audio")',
        },
        prefix
      );
    }

    const cleanTarget = cleanDigits(target);
    if (cleanTarget.length < 8) {
      return this._withNotice(
        {
          ok: false,
          code: 'INVALID_REQUEST',
          message: 'Nomor target minimal 8 digit (contoh: 6281234567890)',
        },
        prefix
      );
    }

    const rawLocalPath = localPath ?? file_path;
    const rawDirectUrl =
      callType === 'audio' ? audio_url ?? video_url : video_url ?? audio_url;
    const rawQuery = String(query || '').trim();

    let sourceType = null;
    let validatedPath = '';
    let directUrl = '';

    if (rawLocalPath !== undefined && rawLocalPath !== null && String(rawLocalPath).trim() !== '') {
      const check = this._validateLocalMediaPath(rawLocalPath);
      if (!check.ok) {
        return this._withNotice(check, prefix);
      }
      sourceType = 'path';
      validatedPath = check.path;
    } else if (rawDirectUrl !== undefined && String(rawDirectUrl).trim() !== '') {
      directUrl = String(rawDirectUrl).trim();
      if (!isHttpUrl(directUrl)) {
        return this._withNotice(
          {
            ok: false,
            code: 'INVALID_REQUEST',
            message: 'URL langsung harus diawali http:// atau https://',
          },
          prefix
        );
      }
      sourceType = 'url';
    } else if (rawQuery) {
      sourceType = 'youtube';
    } else {
      return this._withNotice(
        {
          ok: false,
          code: 'INVALID_REQUEST',
          message:
            'Isi salah satu sumber media: path (file lokal), query (YouTube), atau video_url/audio_url',
        },
        prefix
      );
    }

    const guard = await this.ensureReady({
      requireYtDlp: sourceType === 'youtube',
      requireFfmpeg: true,
      prefix,
    });
    if (!guard.ready) {
      return { ok: false, code: guard.status.code, formatted: guard.text, status: guard.status };
    }

    const payload = {
      target: cleanTarget,
      call_type: callType,
      video: callType === 'video',
      source_type: sourceType,
      title: title ? String(title).trim() : undefined,
      notify: notify ? cleanDigits(notify) : undefined,
    };

    if (sourceType === 'path') {
      payload.path = validatedPath;
      payload.file_path = validatedPath;
      if (!payload.title) {
        payload.title = path.basename(validatedPath);
      }
    } else if (sourceType === 'url') {
      payload.video_url = directUrl;
      if (callType === 'audio') payload.audio_url = directUrl;
    } else {
      payload.query = rawQuery;
    }

    const res = await this._req(
      '/api/call',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      this.longTimeoutMs,
      true
    );

    if (res.ok) {
      res.call_type = res.call_type || callType;
      res.source_type = res.source_type || sourceType;
    }

    return this._withNotice(res, prefix);
  }

  videoCall(options = {}) {
    return this.call({ ...options, type: 'video' });
  }

  voiceCall(options = {}) {
    return this.call({ ...options, type: 'audio' });
  }

  async hangup({ prefix } = {}) {
    const guard = await this.ensureReady({
      allowActiveCall: true,
      requireYtDlp: false,
      requireFfmpeg: false,
      prefix,
    });
    if (!guard.ready) {
      return { ok: false, code: guard.status.code, formatted: guard.text, status: guard.status };
    }

    const res = await this._req('/api/hangup', { method: 'POST' }, this.timeoutMs, true);
    return this._withNotice(res, prefix);
  }
}

module.exports = VidCallsBridge;
module.exports.VidCallsBridge = VidCallsBridge;
module.exports.formatVcNotice = formatVcNotice;
module.exports.normalizePrefixes = normalizePrefixes;
module.exports.normalizeCallType = normalizeCallType;
module.exports.looksLikeLocalPath = looksLikeLocalPath;
module.exports.isHttpUrl = isHttpUrl;
module.exports.isYouTubeUrl = isYouTubeUrl;
module.exports.parseCommand = parseCommand;
