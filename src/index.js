const { spawn } = require('child_process');
const crypto = require('crypto');
const net = require('net');
const os = require('os');
const path = require('path');
const fs = require('fs');

const DEFAULT_PREFIXES = ['#', '.', '!'];
const DEFAULT_TIMEOUT_MS = 6000;
const DEFAULT_LONG_TIMEOUT_MS = 20000;
const DEFAULT_START_TIMEOUT_MS = 20000;
const DEFAULT_PAIR_TIMEOUT_MS = 30000;
const DEFAULT_PAIR_FALLBACK_MS = 6000;
const DEFAULT_PAIR_WAIT_MS = 180000;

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
  return String(raw || '')
    .split('@')[0]
    .split(':')[0]
    .replace(/\D/g, '');
}

function normalizePhone(raw) {
  let digits = cleanDigits(raw);
  if (/^08\d{7,}$/.test(digits)) {
    digits = '62' + digits.slice(1);
  }
  return digits;
}

function isValidJid(jid) {
  const s = String(jid || '').trim();
  return s !== '' && /\d{5,}/.test(s);
}

function evaluateEngineState(health, st) {
  const h = health && typeof health === 'object' ? health : null;
  const s = st && typeof st === 'object' && st.ok !== false ? st : null;

  const hasExplicitPaired =
    Boolean(s && typeof s.paired === 'boolean') ||
    Boolean(h && typeof h.paired === 'boolean');

  const statusJid = s && s.jid && s.paired !== false ? s.jid : '';
  const healthJid = h && h.jid && h.paired !== false ? h.jid : '';
  const jid = (s && s.jid) || (h && h.jid) || '';

  const explicitPairedTrue =
    Boolean(s && (s.paired === true || s.logged_in === true)) ||
    Boolean(h && (h.paired === true || h.logged_in === true)) ||
    isValidJid(statusJid) ||
    isValidJid(healthJid);

  let paired = false;
  if (explicitPairedTrue) {
    paired = true;
  } else if (!hasExplicitPaired) {
    paired = Boolean((s && s.connected === true) || (h && h.connected === true));
  }

  let connected = paired;
  if (s && typeof s.connected === 'boolean') {
    connected = s.connected && paired;
  } else if (h && typeof h.connected === 'boolean') {
    connected = h.connected && paired;
  }

  return {
    paired,
    connected,
    jid: isValidJid(jid) ? String(jid).trim() : '',
  };
}

function stripAnsi(str) {
  return String(str || '')
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
}

function isQrScreen(text) {
  const clean = stripAnsi(text);
  return /[█▄▀]{10,}/.test(clean) || /scan\s+(?:the\s+)?qr(?:\s+code)?/i.test(clean);
}

const SKIP_PAIR_WORDS = new Set([
  'PAIR-CODE',
  'CODE-PAIR',
  'AUTH-CODE',
  'AUTO-PAIR',
  'AUTO-PLAY',
  'ANTI-CALL',
  'HTTP-ONLY',
  'HTTP-POST',
  'READ-ONLY',
  'USER-DATA',
  'MAIN-MENU',
  'LOGGED-IN',
  'NODE-PATH',
  'DATA-BASE',
  'FILE-PATH',
  'CALL-TYPE',
  'CONN-OPEN',
]);

function isValidPairCandidate(raw, hasStrongContext) {
  if (!raw) return null;
  const clean = String(raw).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length !== 8) return null;
  const formatted = `${clean.slice(0, 4)}-${clean.slice(4)}`;
  if (SKIP_PAIR_WORDS.has(formatted)) return null;
  if (/^\d{8}$/.test(clean) && !hasStrongContext) return null;
  if (!hasStrongContext && !/\d/.test(clean)) return null;
  return formatted;
}

function extractPairingCode(line, contextText = '') {
  const s = stripAnsi(line).trim();
  if (!s || /[█▄▀]{10,}/.test(s)) return null;

  const hasContext = /(?:pair(?:ing)?\s*(?:code)?|kode\s*(?:pair(?:ing)?|taut(?:kan)?|verifikasi|login)|tautkan)/i.test(
    contextText || s
  );

  // 1. Format eksplisit: "Kode pairing: K9X2-M4P7", "Kode pairing anda: K9X2 M4P7", "code = K9X2M4P7"
  const strict = s.match(
    /(?<!(?:exit|status|error|err|http|area|country|zip)\s)(?:pairing\s*code|pair\s*code|kode\s*(?:pairing|taut(?:kan)?|verifikasi|login)|code|kode)[^:=\n→>]{0,25}[:=→>]\s*[*`"'\[(\s]*([A-Za-z0-9]{4}[-\s]?[A-Za-z0-9]{4})(?![A-Za-z0-9-])/i
  );
  if (strict) {
    const raw = strict[1];
    if (!/^[a-z]{8}$/.test(raw)) {
      const candidate = isValidPairCandidate(raw, true);
      if (candidate) return candidate;
    }
  }

  // 2. Baris berdiri sendiri (termasuk di dalam box-drawing │ K9X2-M4P7 │ atau bold/backtick)
  const strippedBox = s
    .replace(/^[│┃|║┌┐└┘├┤┬┴┼═─*`"'[\](\s•\-]+/, '')
    .replace(/[│┃|║┌┐└┘├┤┬┴┼═─*`"'[\])\s]+$/, '');
  const solo = strippedBox.match(/^([A-Z0-9]{4}[-\s]?[A-Z0-9]{4})$/);
  if (solo) {
    const hasSep = /[-\s]/.test(solo[1]);
    if (hasSep || hasContext) {
      const candidate = isValidPairCandidate(solo[1], hasContext);
      if (candidate) return candidate;
    }
  }

  // 3. Baris dengan konteks pairing (termasuk dari baris-baris sebelumnya) + pola XXXX-XXXX
  if (hasContext) {
    const matches = s.matchAll(/(?<![A-Za-z0-9-])([A-Z0-9]{4}-[A-Z0-9]{4})(?![A-Za-z0-9-])/g);
    for (const m of matches) {
      const candidate = isValidPairCandidate(m[1], true);
      if (candidate) return candidate;
    }
  }

  return null;
}

function detectPairMenuChoice(text) {
  const clean = stripAnsi(text);
  const hasQr = /\bqr(?:\s*code)?\b/i.test(clean);
  const hasPair = /\b(?:pair(?:ing)?|kode\s*taut|link\s+with\s+phone)\b/i.test(clean);
  if (!hasQr || !hasPair) return null;

  const lines = clean.split('\n');
  for (const line of lines) {
    const m = line.match(/^\s*\[?([12])\]?\s*[.):\-]?\s*.*(?:pair|kode|taut|nomor|phone)/i);
    if (m) return m[1];
  }

  const inline = clean.match(
    /(?:^|[\s[(,;])([12])\s*(?:[.):\-]|\s+(?:untuk|for|to))\s*(?:[a-z]+\s+){0,2}(?:pair|kode|taut|nomor|phone)/i
  );
  if (inline) return inline[1];

  return null;
}

function isPhonePrompt(text) {
  const clean = stripAnsi(text);
  const lines = clean.split('\n').filter((l) => l.trim() !== '');
  if (lines.length === 0) return false;

  const tail = lines.slice(-3).join('\n');
  const lastLine = lines[lines.length - 1] || '';

  // Abaikan baris log informatif yang sudah memuat nomor 9+ digit setelah titik dua
  if (/(?:phone|nomor)\s*(?:number|wa|whatsapp|bot)?\s*[:=]\s*\+?\d{9,}/i.test(lastLine)) {
    return false;
  }

  return (
    /(?:masukkan|input|ketik|silakan|enter|type|please)\s+(?:your\s+)?(?:nomor|no\.?|phone|wa|whatsapp|hp)/i.test(
      tail
    ) ||
    /(?:contoh|example)\s*[:(]?\s*\+?628/i.test(tail) ||
    /(?:nomor\s*(?:wa|whatsapp|hp|bot)?|phone\s*(?:number)?)\s*(?:\([^)]{0,40}\))?\s*[:?>]\s*$/im.test(
      lastLine
    )
  );
}

function isPairSuccessLine(text) {
  const clean = stripAnsi(text);
  if (
    /not\s+paired|belum\s*(?:di)?(?:pair|taut|login)|unpaired|failed|gagal|rejected|expired|timeout|reconnect/i.test(
      clean
    )
  ) {
    return false;
  }
  return /(?:successfully\s+(?:paired|connected|logged\s+in)|paired\s+successfully|pair(?:ing)?\s*(?:success|complete|berhasil)|device\s+paired|logged\s+in|login\s+(?:berhasil|sukses)|berhasil\s+(?:terhubung|login|tertaut|ditautkan|pairing)|sudah\s+(?:terhubung|tertaut)|connected\s+(?:to\s+(?:whatsapp|wa)|as\b|!)|client\s+connected|tersambung\s+ke\s+whatsapp|terhubung\s+(?:ke\s+whatsapp|sebagai))/i.test(
    clean
  );
}

function isPairFailureLine(text) {
  const clean = stripAnsi(text).trim();
  if (!clean) return false;
  if (/not\s+paired|belum\s+(?:di)?(?:pair|taut|login)/i.test(clean)) return false;
  return /(?:pair(?:ing)?\s+(?:failed|error|gagal|rejected|timeout|expired)|failed\s+to\s+pair|gagal\s+(?:pair(?:ing)?|minta\s+kode|mendapatkan\s+kode)|invalid\s+phone|nomor\s+tidak\s+valid|rate[\s-]?limit|429\s+too\s+many)/i.test(
    clean
  );
}

function attachSafePipeErrorHandlers(proc) {
  if (!proc) return;
  if (proc.stdin) proc.stdin.on('error', () => {});
  if (proc.stdout) proc.stdout.on('error', () => {});
  if (proc.stderr) proc.stderr.on('error', () => {});
}

function terminateProc(proc, graceMs = 2000) {
  return new Promise((resolve) => {
    if (!proc || proc.exitCode !== null || proc.signalCode !== null) {
      return resolve();
    }
    let done = false;
    let killTimer = null;
    let hardTimer = null;

    const finish = () => {
      if (done) return;
      done = true;
      if (killTimer) clearTimeout(killTimer);
      if (hardTimer) clearTimeout(hardTimer);
      proc.removeListener('exit', finish);
      resolve();
    };

    proc.once('exit', finish);
    try {
      proc.kill('SIGTERM');
    } catch {
      return finish();
    }

    killTimer = setTimeout(() => {
      if (!done && proc.exitCode === null) {
        try {
          proc.kill('SIGKILL');
        } catch {
          finish();
        }
      }
    }, graceMs);

    hardTimer = setTimeout(finish, graceMs + 1000);
  });
}

async function fetchJsonWithTimeout(url, headers = {}, timeoutMs = 2500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function formatConnectedBox(phone, note = 'Semua fitur siap digunakan', label = 'TERHUBUNG 🔓') {
  return (
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* ${label}\n` +
    (phone ? `│ *NOMOR:* +${phone}\n` : '') +
    `│ *INFO:* ${note}\n` +
    `╰────────────────────────`
  );
}

const ERROR_TEMPLATES = {
  NOT_PAIRED: (_detail, p) =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* NOT FOUND\n` +
    `│ *INFO:* WhatsApp belum ditautkan (fitur terkunci)\n` +
    `│ *SOLUSI:* Ketik *${p}vcpair 628xxx* (owner)\n` +
    `│         atau jalankan npx vidcalls-pair di terminal\n` +
    `╰────────────────────────`,

  PAIRING_PENDING: (detail, p) => {
    if (detail?.pairing?.state === 'requesting') {
      return (
        `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
        `│ *STATUS:* MEMINTA KODE\n` +
        (detail?.pairing?.phone ? `│ *NOMOR:* +${detail.pairing.phone}\n` : '') +
        `│ *INFO:* Sedang menghubungi server WA...\n` +
        `╰────────────────────────`
      );
    }
    const sisa = detail?.pairing?.expiresAt
      ? Math.max(0, Math.ceil((detail.pairing.expiresAt - Date.now()) / 1000))
      : null;
    const modeLabel = detail?.pairing?.mode === 'manual' ? 'MANUAL' : 'OTOMATIS';
    return (
      `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
      `│ *STATUS:* MENUNGGU PAIRING (${modeLabel})\n` +
      (detail?.pairing?.phone ? `│ *NOMOR:* +${detail.pairing.phone}\n` : '') +
      (detail?.pairing?.code ? `│ *KODE:* *${detail.pairing.code}*\n` : '') +
      (sisa !== null ? `│ *SISA:* ${sisa} detik\n` : '') +
      `│ *INFO:* Masukkan kode di WA → Perangkat Tertaut\n` +
      `│ *CEK:* Ketik *${p}vccek* (atau *${p}vccek force* jika sudah tertaut)\n` +
      `╰────────────────────────`
    );
  },

  ALREADY_PAIRED: (_detail, p) =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* ALREADY PAIRED\n` +
    `│ *INFO:* WhatsApp sudah tertaut\n` +
    `│ *SOLUSI:* Ketik *${p}vcpair 628xxx reset* untuk ganti nomor\n` +
    `╰────────────────────────`,

  PAIR_FAILED: (detail) =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* PAIR FAILED\n` +
    `│ *INFO:* ${detail?.message || 'Gagal meminta kode pairing'}\n` +
    `│ *SOLUSI:* Cek nomor (contoh: 6281234567890) lalu ulangi\n` +
    `╰────────────────────────`,

  RECONNECTING: () =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* RECONNECTING\n` +
    `│ *INFO:* Engine sedang menyambung ulang ke WA\n` +
    `│ *SOLUSI:* Tunggu 10–20 detik lalu coba lagi\n` +
    `╰────────────────────────`,

  ENGINE_OFFLINE: (detail) =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* ENGINE OFFLINE\n` +
    `│ *INFO:* ${detail?.message || 'Engine lokal vidcalls-bridge belum berjalan'}\n` +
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
    `│         atau unduh dari github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0\n` +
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
   * @param {string} [options.sessionDir]                Folder penyimpanan session.db & cookies.txt (terpisah dari auth Baileys)
   * @param {string} [options.binDir]                    Folder lokasi binary Go (dan opsional ffmpeg/yt-dlp)
   * @param {string} [options.mediaDir]                  Opsional: batasi akses path file lokal hanya di folder ini
   * @param {string|string[]} [options.prefix=['#','.','!']] Multi-prefix command
   * @param {string[]} [options.prefixes]                Alias untuk options.prefix
   * @param {boolean} [options.inheritStdio=false]       Default false agar console tidak bentrok dengan Baileys
   * @param {boolean} [options.pairLog=false]            Tampilkan log stdout/stderr Go saat proses pair()
   * @param {boolean} [options.autoCheckPair=true]       True = cek pairing otomatis di background; false = manual via confirmPair()
   * @param {boolean} [options.checkDeps=true]           Cek ffmpeg & yt-dlp saat start()
   * @param {boolean} [options.allowUnpairedStart=false] Tetap jalankan binary Go walau session.db belum ada
   * @param {boolean} [options.strictStart=false]        Jika true, start() melempar error saat timeout startup
   * @param {number} [options.timeoutMs=6000]            Timeout request status
   * @param {number} [options.longTimeoutMs=20000]       Timeout request search/call
   * @param {number} [options.startTimeoutMs=20000]      Timeout menunggu /health saat start()
   * @param {number} [options.pairTimeoutMs=30000]       Timeout menunggu kode pairing muncul
   * @param {number} [options.pairFallbackMs=6000]       Jeda sebelum fallback kirim nomor jika prompt tak terdeteksi
   * @param {number} [options.pairWaitTimeoutMs=180000]  Timeout menunggu konfirmasi kode di WA
   * @param {function} [options.onPaired]                Callback ({ phone, jid }) saat pairing berhasil
   * @param {function} [options.onPairFailed]            Callback ({ phone, reason, message }) saat pairing gagal/timeout
   */
  constructor(options = {}) {
    this.sessionDir = options.sessionDir || path.join(process.cwd(), 'vidcalls-session');
    this.binDir = options.binDir || path.join(__dirname, '..', 'bin');
    this.mediaDir = options.mediaDir ? resolveLocalPath(options.mediaDir) : null;
    this.prefixes = normalizePrefixes(options.prefix ?? options.prefixes);
    this.primaryPrefix = getPrimaryPrefix(this.prefixes);
    this.inheritStdio = options.inheritStdio === true;
    this.pairLog = options.pairLog === true;
    this.autoCheckPair = options.autoCheckPair !== false;
    this.checkDeps = options.checkDeps !== false;
    this.allowUnpairedStart = options.allowUnpairedStart === true;
    this.strictStart = options.strictStart === true;
    this.timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
    this.longTimeoutMs = options.longTimeoutMs || DEFAULT_LONG_TIMEOUT_MS;
    this.startTimeoutMs = options.startTimeoutMs || DEFAULT_START_TIMEOUT_MS;
    this.pairTimeoutMs = options.pairTimeoutMs || DEFAULT_PAIR_TIMEOUT_MS;
    this.pairFallbackMs = options.pairFallbackMs || DEFAULT_PAIR_FALLBACK_MS;
    this.pairWaitTimeoutMs = options.pairWaitTimeoutMs || DEFAULT_PAIR_WAIT_MS;
    this.onPaired = typeof options.onPaired === 'function' ? options.onPaired : null;
    this.onPairFailed =
      typeof options.onPairFailed === 'function' ? options.onPairFailed : null;

    // Internal — diatur otomatis, terpisah penuh dari auth & console Baileys
    this._host = '127.0.0.1';
    this._port = null;
    this._token = crypto.randomBytes(16).toString('hex');
    this._baseUrl = null;
    this._proc = null;
    this._startingPromise = null;
    this._lifecycleGen = 0;
    this._lastStartError = null;

    // State pairing via command
    this._pairProc = null;
    this._pairAttemptId = 0;
    this._pairAutoCheck = this.autoCheckPair;
    this._pairCleanupOnCancel = false;
    this._pairBaseUrl = null;
    this._pairToken = null;
    this._tryPromotePair = null;
    this._clearPairTimers = () => {};
    this._pairing = {
      state: 'idle',
      phone: null,
      code: null,
      mode: this.autoCheckPair ? 'auto' : 'manual',
      pairedAt: null,
      expiresAt: null,
      message: '',
    };

    this._cleanup = () => this.stop();
  }

  _clearPairMeta() {
    this._tryPromotePair = null;
    this._pairBaseUrl = null;
    this._pairToken = null;
  }

  _cleanupExitedPairProc() {
    if (!this._pairProc) return false;
    if (this._pairProc.exitCode === null && !this._pairProc.killed) return false;

    this._clearPairTimers();
    this._clearPairTimers = () => {};
    this._pairProc = null;
    this._clearPairMeta();
    this._pairAutoCheck = this.autoCheckPair;
    if (this._pairing.state === 'waiting' || this._pairing.state === 'requesting') {
      this._pairing = {
        ...this._pairing,
        state: this._hasSessionFile() ? 'idle' : 'failed',
        code: null,
        expiresAt: null,
        message: '',
      };
    }
    return true;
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
          'Atau unduh manual dari https://github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0',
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

  _removeSessionFiles() {
    for (const file of ['session.db', 'session.db-wal', 'session.db-shm']) {
      const target = path.join(this.sessionDir, file);
      try {
        if (fs.existsSync(target)) fs.unlinkSync(target);
      } catch {}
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

  async _probeEngineReady(baseUrl, token, timeoutMs = 2500) {
    const [health, st] = await Promise.all([
      fetchJsonWithTimeout(`${baseUrl}/health`, {}, timeoutMs),
      fetchJsonWithTimeout(`${baseUrl}/api/status`, { 'X-API-Key': token }, timeoutMs),
    ]);

    const healthReachable = Boolean(health && typeof health === 'object' && health.ok !== false);
    const statusReachable = Boolean(st && typeof st === 'object' && st.ok !== false);
    if (!healthReachable && !statusReachable) {
      return { reachable: false, paired: false, connected: false, jid: '' };
    }

    const evaluated = evaluateEngineState(
      healthReachable ? health : null,
      statusReachable ? st : null
    );
    return {
      reachable: true,
      paired: evaluated.paired,
      connected: evaluated.connected,
      jid: evaluated.jid,
    };
  }

  parseCommand(text) {
    return parseCommand(text, this.prefixes);
  }

  getPairingState() {
    return { ...this._pairing };
  }

  _attachExitCleanup() {
    process.removeListener('exit', this._cleanup);
    process.once('exit', this._cleanup);
  }

  _waitUntilReady(proc, gen, stateCtx = null) {
    return new Promise((resolve, reject) => {
      let done = false;
      let timer = null;
      const deadline = Date.now() + this.startTimeoutMs;

      const finish = (err, meta = null) => {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        if (err) reject(err);
        else resolve(meta || { ready: true, needsPairing: false, cancelled: false });
      };

      const tick = async () => {
        if (done) return;
        if (this._lifecycleGen !== gen) {
          return finish(null, { ready: false, needsPairing: false, cancelled: true });
        }
        if (stateCtx?.needsPairing) {
          return finish(null, { ready: false, needsPairing: true, cancelled: false });
        }
        if (this._proc !== proc || proc.exitCode !== null) {
          return finish(
            new Error('[vidcalls-bridge] Engine berhenti sebelum siap digunakan.')
          );
        }
        if (Date.now() > deadline) {
          return finish(
            new Error(
              `[vidcalls-bridge] Engine timeout saat startup (>${Math.round(
                this.startTimeoutMs / 1000
              )} detik).`
            )
          );
        }

        const probe = await this._probeEngineReady(this._baseUrl, this._token, 2500);
        if (done) return;
        if (this._lifecycleGen !== gen) {
          return finish(null, { ready: false, needsPairing: false, cancelled: true });
        }
        if (probe.reachable) {
          if (!probe.paired && !this.allowUnpairedStart) {
            return finish(null, { ready: false, needsPairing: true, cancelled: false });
          }
          return finish(null, {
            ready: true,
            needsPairing: !probe.paired,
            cancelled: false,
            jid: probe.jid || '',
          });
        }

        if (!done) timer = setTimeout(tick, 600);
      };

      proc.once('error', (err) => finish(err));
      proc.once('exit', () => {
        if (this._lifecycleGen !== gen) {
          finish(null, { ready: false, needsPairing: false, cancelled: true });
        } else {
          finish(new Error('[vidcalls-bridge] Engine berhenti sebelum siap digunakan.'));
        }
      });
      tick();
    });
  }

  async start() {
    if (this._startingPromise) return this._startingPromise;
    if (this._proc || this._pairProc) return;

    const myGen = ++this._lifecycleGen;
    this._lastStartError = null;

    this._startingPromise = (async () => {
      try {
        fs.mkdirSync(this.sessionDir, { recursive: true });
        const bin = this._resolveBinary();
        if (!bin.ok) {
          this._lastStartError = bin.message;
          throw new Error(`[vidcalls-bridge] ${bin.message}`);
        }

        if (!this.allowUnpairedStart && !this._hasSessionFile()) {
          console.warn(
            `[vidcalls-bridge] WhatsApp belum ditautkan (session.db tidak ditemukan di ${this.sessionDir}). ` +
              `Bot tetap berjalan; fitur VC terkunci sampai pairing lewat *${this.primaryPrefix}vcpair 628xxx* (vc.pair()).`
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

        const port = await getFreePort(this._host);
        if (this._lifecycleGen !== myGen || this._pairProc) return;

        const token = crypto.randomBytes(16).toString('hex');
        const baseUrl = `http://${this._host}:${port}`;

        const proc = spawn(bin.path, [], {
          cwd: this.sessionDir,
          stdio: this.inheritStdio ? 'inherit' : ['pipe', 'pipe', 'pipe'],
          env: {
            ...process.env,
            PATH: this._envPath(),
            API_ADDR: `${this._host}:${port}`,
            API_KEY: token,
          },
        });
        attachSafePipeErrorHandlers(proc);

        this._port = port;
        this._token = token;
        this._baseUrl = baseUrl;
        this._proc = proc;

        const stateCtx = { needsPairing: false };
        if (!this.inheritStdio) {
          let buf = '';
          const onData = (chunk) => {
            if (this._lifecycleGen !== myGen) return;
            const clean = stripAnsi(chunk.toString('utf8'));
            buf = (buf + clean).slice(-2048);
            if (
              !this.allowUnpairedStart &&
              (detectPairMenuChoice(buf) !== null || isPhonePrompt(buf) || isQrScreen(buf))
            ) {
              stateCtx.needsPairing = true;
            }
          };
          if (proc.stdout) proc.stdout.on('data', onData);
          if (proc.stderr) proc.stderr.on('data', onData);
        }

        proc.on('exit', (code, signal) => {
          console.log(
            `[vidcalls-bridge] berhenti (code=${code}, signal=${signal || '-'})`
          );
          if (this._proc === proc) {
            this._proc = null;
            this._baseUrl = null;
            if (!this._pairProc) process.removeListener('exit', this._cleanup);
          }
        });

        this._attachExitCleanup();

        try {
          const readyInfo = await this._waitUntilReady(proc, myGen, stateCtx);
          if (!readyInfo || readyInfo.cancelled) {
            if (this._proc === proc) {
              this._stopEngineOnly();
              await terminateProc(proc, 2000);
            }
            return;
          }
          if (readyInfo.needsPairing) {
            console.warn(
              `[vidcalls-bridge] Sesi belum tertaut/kedaluwarsa. Bot tetap berjalan; pairing lewat *${this.primaryPrefix}vcpair 628xxx* (vc.pair()).`
            );
            this._stopEngineOnly();
            await terminateProc(proc, 2000);
            return;
          }
          this._pairing = {
            state: 'paired',
            phone: readyInfo.jid ? cleanDigits(readyInfo.jid) : this._pairing.phone,
            code: null,
            mode: this._pairing.mode || (this.autoCheckPair ? 'auto' : 'manual'),
            pairedAt: this._pairing.pairedAt || Date.now(),
            expiresAt: null,
            message: 'Terhubung dan siap digunakan',
          };
        } catch (err) {
          this._lastStartError = err?.message || String(err);
          this._stopEngineOnly();
          await terminateProc(proc, 2000);
          if (this.strictStart) throw err;
          console.warn(
            `${this._lastStartError} (bot tetap berjalan; jalankan *${this.primaryPrefix}vcpair 628xxx* atau restart nanti).`
          );
        }
      } finally {
        this._startingPromise = null;
      }
    })();

    return this._startingPromise;
  }

  _stopEngineOnly() {
    const proc = this._proc;
    this._proc = null;
    this._baseUrl = null;
    if (!this._pairProc) {
      process.removeListener('exit', this._cleanup);
    }
    if (proc && proc.exitCode === null && !proc.killed) {
      try {
        proc.kill('SIGTERM');
      } catch {}
    }
    return proc;
  }

  stop() {
    this._lifecycleGen++;
    this._pairAttemptId++;
    this._clearPairTimers();
    this._clearPairTimers = () => {};
    const pairProc = this._pairProc;
    this._pairProc = null;
    this._clearPairMeta();
    this._pairAutoCheck = this.autoCheckPair;
    if (pairProc && pairProc.exitCode === null && !pairProc.killed) {
      try {
        pairProc.kill('SIGTERM');
      } catch {}
    }
    if (this._pairCleanupOnCancel) {
      this._removeSessionFiles();
      this._pairCleanupOnCancel = false;
    }
    this._stopEngineOnly();
    process.removeListener('exit', this._cleanup);
  }

  async pair(targetPhoneOrOpts, maybeOptions = {}) {
    const isObj = targetPhoneOrOpts && typeof targetPhoneOrOpts === 'object';
    const rawPhone = isObj
      ? targetPhoneOrOpts.phone ?? targetPhoneOrOpts.number ?? targetPhoneOrOpts.target
      : targetPhoneOrOpts;
    const options = isObj ? targetPhoneOrOpts : maybeOptions || {};
    const {
      reset = false,
      mode,
      autoCheck,
      prefix,
      onPaired,
      onPairFailed,
      pairTimeoutMs = this.pairTimeoutMs,
      pairFallbackMs = this.pairFallbackMs,
      pairWaitTimeoutMs = this.pairWaitTimeoutMs,
    } = options;
    const p = this._resolvePrefix(prefix);

    const effectiveAutoCheck =
      mode === 'manual'
        ? false
        : mode === 'auto'
        ? true
        : autoCheck !== undefined
        ? Boolean(autoCheck)
        : this.autoCheckPair;
    const pairMode = effectiveAutoCheck ? 'auto' : 'manual';

    const phone = normalizePhone(rawPhone);
    if (phone.length < 9 || phone.length > 16) {
      return this._withNotice(
        {
          ok: false,
          code: 'INVALID_REQUEST',
          message: `Nomor WA tidak valid (contoh: ${p}vcpair 6281234567890)`,
        },
        prefix
      );
    }

    const bin = this._resolveBinary();
    if (!bin.ok) {
      return this._withNotice(bin, prefix);
    }

    fs.mkdirSync(this.sessionDir, { recursive: true });

    // Tolak jika sudah terhubung kecuali user meminta reset
    if (!reset && this._proc && this._baseUrl) {
      const cur = await this.checkStatus();
      if (cur.paired && cur.connected) {
        return this._withNotice(
          { ok: false, code: 'ALREADY_PAIRED', message: 'WhatsApp sudah tertaut' },
          prefix
        );
      }
    }

    // Batalkan start() atau pairing lama secara aman agar tidak lock session.db
    this._lifecycleGen++;
    const attemptId = ++this._pairAttemptId;
    this._clearPairTimers();
    this._clearPairTimers = () => {};

    const prevPair = this._pairProc;
    this._pairProc = null;
    this._clearPairMeta();
    const prevEngine = this._stopEngineOnly();

    await Promise.all([
      terminateProc(prevPair, 2000),
      terminateProc(prevEngine, 2000),
    ]);

    if (this._pairAttemptId !== attemptId) {
      return this._withNotice(
        { ok: false, code: 'PAIR_FAILED', message: 'Pairing dibatalkan oleh permintaan baru' },
        prefix
      );
    }

    const hadSessionBefore = this._hasSessionFile();
    if (reset) {
      this._removeSessionFiles();
    }
    const cleanupOnFail = reset || !hadSessionBefore;
    this._pairCleanupOnCancel = cleanupOnFail;
    this._pairAutoCheck = effectiveAutoCheck;
    this._lastStartError = null;

    const port = await getFreePort(this._host);
    if (this._pairAttemptId !== attemptId) {
      return this._withNotice(
        { ok: false, code: 'PAIR_FAILED', message: 'Pairing dibatalkan oleh permintaan baru' },
        prefix
      );
    }

    const token = crypto.randomBytes(16).toString('hex');
    const baseUrl = `http://${this._host}:${port}`;

    this._pairing = {
      state: 'requesting',
      phone,
      code: null,
      mode: pairMode,
      pairedAt: null,
      expiresAt: null,
      message: 'Meminta kode pairing...',
    };

    const proc = spawn(bin.path, [], {
      cwd: this.sessionDir,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        ...process.env,
        PATH: this._envPath(),
        API_ADDR: `${this._host}:${port}`,
        API_KEY: token,
      },
    });
    attachSafePipeErrorHandlers(proc);

    this._pairProc = proc;
    this._attachExitCleanup();

    const notifyPaired = (info) => {
      const cb = typeof onPaired === 'function' ? onPaired : this.onPaired;
      if (cb) {
        try {
          cb(info);
        } catch {}
      }
    };

    const notifyFailed = (info) => {
      const cb = typeof onPairFailed === 'function' ? onPairFailed : this.onPairFailed;
      if (cb) {
        try {
          cb(info);
        } catch {}
      }
    };

    return new Promise((resolve) => {
      const startedAt = Date.now();
      let lastOutputAt = startedAt;
      let modeSentAt = 0;

      let resolved = false;
      let promoted = false;
      let codeFound = null;
      let sentModeChoice = false;
      let sentPhone = false;
      let sawQr = false;
      let sawPairedText = false;
      let lineBuf = '';
      let rollingBuf = '';
      const recentLines = [];
      const logTail = [];

      let codeTimer = null;
      let fallbackTimer = null;
      let waitTimer = null;
      let healthTimer = null;
      let inFlightPromote = null;

      const clearTimers = () => {
        if (codeTimer) clearTimeout(codeTimer);
        if (fallbackTimer) clearInterval(fallbackTimer);
        if (waitTimer) clearTimeout(waitTimer);
        if (healthTimer) clearTimeout(healthTimer);
        codeTimer = null;
        fallbackTimer = null;
        waitTimer = null;
        healthTimer = null;
      };
      this._clearPairTimers = clearTimers;

      const doneResolve = (payload) => {
        if (resolved) return;
        resolved = true;
        resolve(payload);
      };

      const sendLine = (val) => {
        if (proc.stdin && proc.stdin.writable && proc.exitCode === null) {
          try {
            proc.stdin.write(`${val}\n`);
          } catch {}
        }
      };

      const promotePaired = (jid = '', { skipCallback = false } = {}) => {
        if (promoted || this._pairAttemptId !== attemptId) return;
        promoted = true;
        clearTimers();
        this._pairCleanupOnCancel = false;
        if (this._pairProc === proc) {
          this._pairProc = null;
          this._clearPairMeta();
        }
        this._pairAutoCheck = this.autoCheckPair;

        this._proc = proc;
        this._port = port;
        this._token = token;
        this._baseUrl = baseUrl;
        this._lastStartError = null;
        this._attachExitCleanup();

        const linkedPhone = jid ? cleanDigits(jid) : phone;
        this._pairing = {
          state: 'paired',
          phone: linkedPhone,
          code: null,
          mode: pairMode,
          pairedAt: Date.now(),
          expiresAt: null,
          message: 'Terhubung dan siap digunakan',
        };

        if (!resolved) {
          doneResolve({
            ok: true,
            state: 'PAIRED',
            mode: pairMode,
            phone: linkedPhone,
            jid,
            message: 'WhatsApp berhasil ditautkan dan semua fitur terbuka',
            formatted: formatConnectedBox(linkedPhone),
          });
        }
        if (!skipCallback) {
          notifyPaired({ phone: linkedPhone, jid });
        }
      };

      const tryPromote = (probeTimeoutMs = 1800, { skipCallback = false } = {}) => {
        if (promoted) {
          return Promise.resolve({
            promoted: true,
            reachable: true,
            paired: true,
            connected: true,
            jid: '',
          });
        }
        if (this._pairAttemptId !== attemptId || proc.exitCode !== null) {
          return Promise.resolve({
            promoted: false,
            reachable: false,
            paired: false,
            connected: false,
            jid: '',
          });
        }
        if (inFlightPromote) return inFlightPromote;
        inFlightPromote = (async () => {
          try {
            const probe = await this._probeEngineReady(baseUrl, token, probeTimeoutMs);
            if (promoted || this._pairAttemptId !== attemptId) {
              return {
                promoted,
                reachable: probe.reachable,
                paired: probe.paired,
                connected: probe.connected,
                jid: probe.jid || '',
              };
            }
            if (probe.reachable && probe.paired) {
              promotePaired(probe.jid || '', { skipCallback });
              return {
                promoted: true,
                reachable: true,
                paired: true,
                connected: probe.connected,
                jid: probe.jid || '',
              };
            }
            return {
              promoted: false,
              reachable: probe.reachable,
              paired: probe.paired,
              connected: probe.connected,
              jid: probe.jid || '',
            };
          } finally {
            inFlightPromote = null;
          }
        })();
        return inFlightPromote;
      };

      this._pairBaseUrl = baseUrl;
      this._pairToken = token;
      this._tryPromotePair = tryPromote;

      const failCurrent = async (reason, message, killProc = true, checkProbeFirst = false) => {
        if (this._pairAttemptId !== attemptId || promoted) return;
        clearTimers();

        // Pastikan tidak membunuh/menghapus session.db jika ternyata baru saja sukses pairing
        if (checkProbeFirst && proc.exitCode === null) {
          const res = await tryPromote();
          if (res.promoted || this._pairAttemptId !== attemptId || promoted) return;
        }

        this._pairCleanupOnCancel = false;
        if (cleanupOnFail) this._removeSessionFiles();
        if (this._pairProc === proc) {
          this._pairProc = null;
          this._clearPairMeta();
        }
        this._pairAutoCheck = this.autoCheckPair;
        if (killProc && proc.exitCode === null && !proc.killed) {
          try {
            proc.kill('SIGTERM');
          } catch {}
        }
        this._pairing = {
          state: 'failed',
          phone,
          code: null,
          mode: pairMode,
          pairedAt: null,
          expiresAt: null,
          message,
        };
        if (!resolved) {
          doneResolve(
            this._withNotice(
              {
                ok: false,
                code: 'PAIR_FAILED',
                reason,
                phone,
                message,
                log_tail: logTail.slice(-6),
              },
              prefix
            )
          );
        } else {
          notifyFailed({ phone, reason, message });
        }
      };

      const scheduleHealthPoll = (delayMs = 1200) => {
        if (!effectiveAutoCheck) return;
        if (promoted || this._pairAttemptId !== attemptId || proc.exitCode !== null) return;
        if (healthTimer) clearTimeout(healthTimer);
        healthTimer = setTimeout(async () => {
          if (promoted || this._pairAttemptId !== attemptId || proc.exitCode !== null) return;
          const res = await tryPromote();
          if (res.promoted) return;
          scheduleHealthPoll(sawPairedText ? 500 : 1200);
        }, delayMs);
      };

      const handleText = (text, isCompleteLine) => {
        if (this._pairAttemptId !== attemptId || promoted) return;

        if (isCompleteLine) {
          const trimmed = text.trim();
          if (trimmed && !/[█▄▀]{10,}/.test(trimmed)) {
            recentLines.push(trimmed);
            if (recentLines.length > 4) recentLines.shift();
            logTail.push(trimmed.slice(0, 160));
            if (logTail.length > 10) logTail.shift();
            if (this.pairLog) console.log(`[vidcalls-bridge:pair] ${trimmed}`);
          }
        }

        if (isQrScreen(rollingBuf)) {
          sawQr = true;
        }

        if (!sentModeChoice && !codeFound) {
          const choice = detectPairMenuChoice(rollingBuf);
          if (choice) {
            sentModeChoice = true;
            modeSentAt = Date.now();
            rollingBuf = '';
            recentLines.length = 0;
            sendLine(choice);
            return;
          }
        }

        if (!sentPhone && !codeFound && isPhonePrompt(rollingBuf)) {
          sentPhone = true;
          rollingBuf = '';
          recentLines.length = 0;
          sendLine(phone);
          return;
        }

        if (!codeFound) {
          const ctx = `${recentLines.slice(-3).join('\n')}\n${text}`;
          const extracted = extractPairingCode(text, ctx);
          if (extracted) {
            codeFound = extracted;
            if (codeTimer) {
              clearTimeout(codeTimer);
              codeTimer = null;
            }
            if (fallbackTimer) {
              clearInterval(fallbackTimer);
              fallbackTimer = null;
            }

            const expiresAt = Date.now() + pairWaitTimeoutMs;
            const expiresSec = Math.round(pairWaitTimeoutMs / 1000);
            this._pairing = {
              state: 'waiting',
              phone,
              code: codeFound,
              mode: pairMode,
              pairedAt: null,
              expiresAt,
              message: effectiveAutoCheck
                ? 'Menunggu konfirmasi di WhatsApp'
                : `Menunggu cek manual (${p}vccek)`,
            };

            const modeHint = effectiveAutoCheck
              ? `│ *CEK   :* Otomatis (manual: *${p}vccek*)`
              : `│ *CEK   :* Manual — ketik *${p}vccek* selesai taut`;

            doneResolve({
              ok: true,
              state: 'WAITING_CONFIRM',
              mode: pairMode,
              phone,
              code: codeFound,
              pairing_code: codeFound,
              expires_in_sec: expiresSec,
              message: 'Kode pairing berhasil dibuat',
              formatted:
                `╭───〔 *VIDCALLS-BRIDGE PAIR* 〕\n` +
                `│ *NOMOR :* +${phone}\n` +
                `│ *KODE  :* *${codeFound}*\n` +
                `│ *BATAS :* ${expiresSec} detik\n` +
                `${modeHint}\n` +
                `├────────────────────────\n` +
                `│ Buka WhatsApp → Perangkat\n` +
                `│ Tertaut → Tautkan dengan\n` +
                `│ nomor telepon, lalu ketik kode.\n` +
                `╰────────────────────────`,
            });

            waitTimer = setTimeout(() => {
              failCurrent(
                'EXPIRED',
                'Kode pairing kedaluwarsa sebelum ditautkan di WhatsApp',
                true,
                true
              );
            }, pairWaitTimeoutMs);
            scheduleHealthPoll(800);
            return;
          }
        }

        if (isCompleteLine && sentPhone && !sawPairedText && isPairFailureLine(text)) {
          failCurrent('BINARY_ERROR', text.trim().slice(0, 160), true, true);
          return;
        }

        if (!sawPairedText && isPairSuccessLine(text)) {
          sawPairedText = true;
          if (effectiveAutoCheck) {
            tryPromote().then((res) => {
              if (!res.promoted) scheduleHealthPoll(500);
            });
          } else {
            this._pairing = {
              ...this._pairing,
              message: `Terdeteksi tertaut — ketik ${p}vccek untuk konfirmasi`,
            };
          }
        }
      };

      const onData = (chunk) => {
        if (this._pairAttemptId !== attemptId || promoted) return;
        lastOutputAt = Date.now();
        const clean = stripAnsi(chunk.toString('utf8'));
        lineBuf += clean;
        rollingBuf = (rollingBuf + clean).slice(-2048);

        const lines = lineBuf.split('\n');
        lineBuf = lines.pop() || '';
        for (const line of lines) {
          handleText(line, true);
          if (this._pairAttemptId !== attemptId || promoted) return;
        }
        if (lineBuf.trim()) {
          handleText(lineBuf, false);
        }
      };

      if (proc.stdout) proc.stdout.on('data', onData);
      if (proc.stderr) proc.stderr.on('data', onData);

      // Fallback cerdas: tidak menembak nomor ke menu pilihan maupun layar QR
      fallbackTimer = setInterval(() => {
        if (sentPhone || codeFound || promoted || this._pairAttemptId !== attemptId) {
          if (fallbackTimer) clearInterval(fallbackTimer);
          return;
        }
        const now = Date.now();
        if (sawQr && !sentModeChoice) return;
        if (sentModeChoice && now - modeSentAt >= 4500 && now - lastOutputAt >= 2000) {
          sentPhone = true;
          sendLine(phone);
          return;
        }
        if (!sentModeChoice && now - startedAt >= pairFallbackMs && now - lastOutputAt >= 2000) {
          sentPhone = true;
          sendLine(phone);
        }
      }, 1000);

      codeTimer = setTimeout(() => {
        if (!codeFound && !promoted) {
          const hint = sawQr
            ? 'Binary menampilkan layar QR tanpa prompt nomor. Aktifkan pairLog: true untuk melihat output aslinya.'
            : 'Kode pairing tidak muncul. Aktifkan opsi pairLog: true untuk cek output binary Go.';
          failCurrent('CODE_TIMEOUT', hint, true, true);
        }
      }, pairTimeoutMs);

      scheduleHealthPoll(1000);

      proc.on('error', (err) => {
        if (promoted) {
          console.error(`[vidcalls-bridge] engine error: ${err.message}`);
          return;
        }
        failCurrent('SPAWN_ERROR', `Gagal menjalankan binary Go: ${err.message}`, false, false);
      });

      proc.on('exit', (code, signal) => {
        clearTimers();
        if (promoted) {
          console.log(`[vidcalls-bridge] berhenti (code=${code}, signal=${signal || '-'})`);
          if (this._proc === proc) {
            this._proc = null;
            this._baseUrl = null;
            process.removeListener('exit', this._cleanup);
          }
          return;
        }

        if (this._pairProc === proc) {
          this._pairProc = null;
          this._clearPairMeta();
        }
        this._pairAutoCheck = this.autoCheckPair;
        if (this._pairAttemptId !== attemptId) return;

        if (sawPairedText && code === 0 && this._hasSessionFile()) {
          this._pairCleanupOnCancel = false;
          this._pairing = {
            state: 'paired',
            phone,
            code: null,
            mode: pairMode,
            pairedAt: Date.now(),
            expiresAt: null,
            message: 'Pairing selesai, menyalakan engine...',
          };
          if (!resolved) {
            doneResolve({
              ok: true,
              state: 'PAIRED',
              mode: pairMode,
              phone,
              message: 'WhatsApp berhasil ditautkan',
              formatted: formatConnectedBox(phone),
            });
          }
          this.start().catch(() => {});
          notifyPaired({ phone, jid: '' });
          return;
        }

        failCurrent(
          'EXITED',
          `Engine berhenti sebelum pairing selesai (code=${code}, signal=${signal || '-'})`,
          false,
          false
        );
      });
    });
  }

  requestPairingCode(phone, options = {}) {
    return this.pair(phone, options);
  }

  async confirmPair(options = {}) {
    const {
      force = false,
      prefix,
      silentCallback = false,
      timeoutMs = this.timeoutMs,
    } = options;
    const p = this._resolvePrefix(prefix);

    const bin = this._resolveBinary();
    if (!bin.ok) {
      return this._withNotice(bin, prefix);
    }

    this._cleanupExitedPairProc();

    // 1. Jika masih ada proses pairing aktif, cek langsung sekarang (manual check)
    if (this._pairProc) {
      const probeTimeout = Math.min(timeoutMs, 3500);
      const probe =
        typeof this._tryPromotePair === 'function'
          ? await this._tryPromotePair(probeTimeout, { skipCallback: silentCallback })
          : { promoted: false, reachable: false, paired: false, connected: false, jid: '' };

      if (probe.promoted) {
        const linked = cleanDigits(probe.jid) || this._pairing.phone || '';
        return {
          ok: true,
          state: 'PAIRED',
          paired: true,
          connected: probe.connected !== false,
          source: 'pair_probe',
          phone: linked,
          jid: probe.jid || '',
          message: 'Pairing terverifikasi dan semua fitur terbuka',
          formatted: formatConnectedBox(
            linked,
            'Cek manual berhasil — semua fitur siap digunakan'
          ),
        };
      }

      // Jika user pakai mode force (mis. di HP sudah tertaut tapi API Go telat update)
      if (force) {
        if (!this._hasSessionFile()) {
          return {
            ok: false,
            code: 'PAIRING_PENDING',
            paired: false,
            connected: false,
            pairing: { ...this._pairing },
            message: 'File session.db belum terbentuk. Masukkan kode di WA dulu lalu ulangi.',
            formatted: formatVcNotice(
              'PAIRING_PENDING',
              { pairing: this._pairing },
              p
            ),
          };
        }

        // Jaga agar session.db tidak ikut terhapus saat proses pairing dihentikan
        this._pairCleanupOnCancel = false;
        await this.cancelPair();
        await this.start();

        const reloaded = await this.checkStatus({ probePair: true });
        if (reloaded.ok && reloaded.paired && reloaded.connected) {
          const linked = cleanDigits(reloaded.jid) || this._pairing.phone || '';
          return {
            ok: true,
            state: 'PAIRED',
            paired: true,
            connected: true,
            source: 'force_restart',
            phone: linked,
            jid: reloaded.jid || '',
            status: reloaded,
            message: 'Sesi berhasil dimuat ulang dan semua fitur terbuka',
            formatted: formatConnectedBox(
              linked,
              'Reload sesi berhasil — semua fitur siap digunakan'
            ),
          };
        }

        return {
          ok: false,
          code: reloaded.code,
          paired: reloaded.paired,
          connected: reloaded.connected,
          status: reloaded,
          message: reloaded.message,
          formatted: formatVcNotice(reloaded.code, reloaded, p),
        };
      }

      // Belum terdeteksi terhubung — kembalikan status pending + petunjuk force
      const pendingInfo = { ...this._pairing };
      return {
        ok: false,
        code: 'PAIRING_PENDING',
        paired: false,
        connected: false,
        reachable: probe.reachable,
        pairing: pendingInfo,
        message: probe.reachable
          ? 'Engine belum melaporkan tertaut. Jika di HP sudah tertaut, jalankan mode force.'
          : 'Engine belum merespons status pairing. Tunggu sebentar lalu cek ulang.',
        formatted: formatVcNotice('PAIRING_PENDING', { pairing: pendingInfo }, p),
      };
    }

    // 2. Tidak ada proses pairing — jika engine belum jalan tapi session.db ada, nyalakan dulu
    if (!this._proc && this._hasSessionFile()) {
      await this.start();
    } else if (this._proc && force && this._hasSessionFile()) {
      this._lifecycleGen++;
      const prevEngine = this._stopEngineOnly();
      await terminateProc(prevEngine, 2000);
      await this.start();
    }

    const st = await this.checkStatus({ probePair: true });
    if (st.ok && st.paired && st.connected) {
      const linked = cleanDigits(st.jid) || this._pairing.phone || '';
      return {
        ok: true,
        state: 'PAIRED',
        paired: true,
        connected: true,
        source: force ? 'force_restart' : 'engine_status',
        phone: linked,
        jid: st.jid || '',
        status: st,
        message: 'WhatsApp sudah terhubung dan siap digunakan',
        formatted: formatConnectedBox(linked),
      };
    }

    return {
      ok: false,
      code: st.code,
      paired: st.paired,
      connected: st.connected,
      status: st,
      message: st.message,
      formatted: formatVcNotice(st.code, st, p),
    };
  }

  checkPair(options = {}) {
    return this.confirmPair(options);
  }

  async cancelPair() {
    this._pairAttemptId++;
    this._clearPairTimers();
    this._clearPairTimers = () => {};

    const proc = this._pairProc;
    this._pairProc = null;
    this._clearPairMeta();
    this._pairAutoCheck = this.autoCheckPair;
    await terminateProc(proc, 2000);

    if (this._pairCleanupOnCancel) {
      this._removeSessionFiles();
      this._pairCleanupOnCancel = false;
    }

    this._pairing = {
      state: 'idle',
      phone: null,
      code: null,
      mode: this.autoCheckPair ? 'auto' : 'manual',
      pairedAt: null,
      expiresAt: null,
      message: '',
    };

    return { ok: true, cancelled: Boolean(proc), message: 'Proses pairing dibatalkan' };
  }

  async unpair() {
    this._lifecycleGen++;
    await this.cancelPair();
    const engine = this._stopEngineOnly();
    await terminateProc(engine, 2000);
    this._removeSessionFiles();
    this._lastStartError = null;
    process.removeListener('exit', this._cleanup);
    this._pairing = {
      state: 'idle',
      phone: null,
      code: null,
      mode: this.autoCheckPair ? 'auto' : 'manual',
      pairedAt: null,
      expiresAt: null,
      message: '',
    };
    return {
      ok: true,
      unpaired: true,
      message: 'Sesi WhatsApp dihapus, semua fitur terkunci kembali',
      formatted:
        `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
        `│ *STATUS:* UNPAIRED 🔒\n` +
        `│ *INFO:* Sesi WhatsApp berhasil dihapus\n` +
        `│ *SOLUSI:* Ketik *${this.primaryPrefix}vcpair 628xxx* untuk tautkan ulang\n` +
        `╰────────────────────────`,
    };
  }

  resetSession() {
    return this.unpair();
  }

  async _req(endpoint, options = {}, timeoutMs = this.timeoutMs, auth = true) {
    if (!this._baseUrl || !this._proc) {
      return {
        ok: false,
        code: this._hasSessionFile() ? 'ENGINE_OFFLINE' : 'NOT_PAIRED',
        message: this._hasSessionFile()
          ? this._lastStartError || 'Engine lokal belum berjalan'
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

  async checkStatus(options = {}) {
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

    this._cleanupExitedPairProc();

    const shouldProbePair =
      options && options.probePair !== undefined
        ? Boolean(options.probePair)
        : this._pairAutoCheck !== false;

    if (this._pairProc && shouldProbePair && typeof this._tryPromotePair === 'function') {
      await this._tryPromotePair();
    }

    if (
      this._pairProc &&
      (this._pairing.state === 'waiting' || this._pairing.state === 'requesting')
    ) {
      return {
        ok: false,
        code: 'PAIRING_PENDING',
        paired: false,
        connected: false,
        active_call: false,
        pairing: { ...this._pairing },
        deps,
        message:
          this._pairing.state === 'requesting'
            ? 'Sedang meminta kode pairing...'
            : this._pairing.mode === 'manual'
            ? 'Mode manual: ketik vccek setelah memasukkan kode di WA'
            : 'Menunggu konfirmasi kode pairing di WhatsApp',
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
        start_error: this._lastStartError || undefined,
        message: hasSession
          ? this._lastStartError || 'Engine lokal belum berjalan'
          : 'WhatsApp belum ditautkan',
      };
    }

    const [health, st] = await Promise.all([
      this._req('/health', {}, this.timeoutMs, false),
      this._req('/api/status', {}, this.timeoutMs, true),
    ]);

    if (!health.ok && !st.ok) {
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

    const evaluated = evaluateEngineState(health.ok ? health : null, st.ok ? st : null);
    if (!evaluated.paired) {
      if (this._pairing.state === 'paired') {
        this._pairing = {
          ...this._pairing,
          state: 'idle',
          code: null,
          expiresAt: null,
        };
      }
      return {
        ok: false,
        code: 'NOT_PAIRED',
        paired: false,
        connected: false,
        active_call: Boolean(
          (st.ok && (st.active || st.active_call)) || (health.ok && health.active)
        ),
        deps,
        message: 'WhatsApp belum ditautkan',
      };
    }

    if (!st.ok) {
      return {
        ok: false,
        code: st.code,
        paired: true,
        connected: false,
        active_call: Boolean(health.ok && health.active),
        jid: evaluated.jid,
        deps,
        message: st.message,
      };
    }

    const paired = evaluated.paired;
    const connected = evaluated.connected;
    const activeCall = Boolean(st.active || st.active_call || (health.ok && health.active));

    let code = 'READY';
    let message = 'Terhubung dan siap digunakan';
    if (!connected) {
      code = 'RECONNECTING';
      message = 'Engine sedang menyambung ulang ke WA';
    } else if (this._pairing.state !== 'paired') {
      this._pairing = {
        ...this._pairing,
        state: 'paired',
        phone: evaluated.jid ? cleanDigits(evaluated.jid) : this._pairing.phone,
        code: null,
        pairedAt: this._pairing.pairedAt || Date.now(),
        expiresAt: null,
        message: 'Terhubung dan siap digunakan',
      };
    }

    return {
      ok: code === 'READY',
      code,
      paired,
      connected,
      jid: evaluated.jid,
      active_call: activeCall,
      call: st.call,
      deps,
      message,
    };
  }

  status(options = {}) {
    return this.checkStatus(options);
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
        'PAIRING_PENDING',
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
    else if (st.code === 'PAIRING_PENDING') {
      const modeTag = st.pairing?.mode === 'manual' ? 'MANUAL' : 'AUTO';
      badge =
        st.pairing?.state === 'requesting'
          ? `MEMINTA KODE PAIRING (+${st.pairing?.phone || ''})`
          : `MENUNGGU PAIRING • ${modeTag} (+${st.pairing?.phone || ''})`;
    } else if (st.code === 'ENGINE_OFFLINE') badge = 'ENGINE OFFLINE';
    else if (st.code === 'ENGINE_TIMEOUT') badge = 'ENGINE TIMEOUT';
    else if (st.code === 'RECONNECTING') badge = 'RECONNECTING...';
    else if (st.paired && st.connected && st.active_call) {
      badge = `TERHUBUNG • SEDANG ${activeCallType}`;
    } else if (st.paired && st.connected) {
      badge = 'TERHUBUNG • SIAP';
    }

    const nomorText = st.jid ? `+${cleanDigits(st.jid)}` : '-';
    const mediaText = st.deps
      ? `ffmpeg: ${st.deps.ffmpeg ? 'OK' : 'MISSING'} | yt-dlp: ${st.deps.yt_dlp ? 'OK' : 'MISSING'}`
      : '-';

    let footerHint = '';
    if (st.code === 'NOT_PAIRED') {
      footerHint = `\n_WhatsApp belum ditautkan (fitur terkunci). Ketik *${p}vcpair 628xxx* (owner) untuk pairing._`;
    } else if (st.code === 'PAIRING_PENDING') {
      if (st.pairing?.mode === 'manual') {
        footerHint = `\n_Mode manual: ketik *${p}vccek* setelah memasukkan kode di WA (atau *${p}vccek force*)._`;
      } else if (st.pairing?.code) {
        footerHint = `\n_Masukkan kode *${st.pairing.code}* di WA → Perangkat Tertaut (atau cek manual: *${p}vccek*)._`;
      }
    }

    return (
      `╭───〔 *VIDCALLS-BRIDGE MENU* 〕\n` +
      `│ *Status  :* ${badge}\n` +
      `│ *Akun WA :* ${nomorText}\n` +
      `│ *Media   :* ${mediaText}\n` +
      `│ *Prefix  :* ${prefixListText}\n` +
      `├────────────────────────\n` +
      `│ • *${p}vcstatus* — Cek status & media\n` +
      `│ • *${p}vcpair <nomor> [manual|auto|reset]*\n` +
      `│ • *${p}vccek [force]* — Cek/konfirmasi pairing\n` +
      `│ • *${p}vccancel* — Batalkan pairing\n` +
      `│ • *${p}vcunpair* — Hapus sesi WA\n` +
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
module.exports.normalizePhone = normalizePhone;
module.exports.looksLikeLocalPath = looksLikeLocalPath;
module.exports.isHttpUrl = isHttpUrl;
module.exports.isYouTubeUrl = isYouTubeUrl;
module.exports.parseCommand = parseCommand;
