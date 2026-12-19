const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_LONG_TIMEOUT_MS = 20000;

const ERROR_TEMPLATES = {
  NOT_PAIRED: (detail, p) =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* NOT FOUND\n` +
    `│ *INFO:* WhatsApp belum ditautkan\n` +
    `│ *SOLUSI:* Ketik *${p}vcpair <nomor>* untuk pairing\n` +
    `╰────────────────────────`,

  PAIRING_PENDING: (detail) =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* MENUNGGU PAIRING\n` +
    `│ *INFO:* Kode pairing masih menunggu di HP\n` +
    (detail?.pairing_code ? `│ *KODE:* \`${detail.pairing_code}\`\n` : '') +
    `│ *SOLUSI:* Buka WhatsApp → Perangkat Taut\n` +
    `╰────────────────────────`,

  LOGGED_OUT: (detail, p) =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* SESSION EXPIRED\n` +
    `│ *INFO:* Sesi WhatsApp telah logout / dicabut\n` +
    `│ *SOLUSI:* Tautkan ulang dengan *${p}vcpair <nomor>*\n` +
    `╰────────────────────────`,

  RECONNECTING: () =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* RECONNECTING\n` +
    `│ *INFO:* Server sedang menyambung ulang ke WA\n` +
    `│ *SOLUSI:* Tunggu 10–20 detik lalu coba lagi\n` +
    `╰────────────────────────`,

  SERVER_OFFLINE: () =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* SERVER OFFLINE\n` +
    `│ *INFO:* Tidak bisa terhubung ke server VC\n` +
    `│ *SOLUSI:* Cek apakah server sedang aktif / maintenance\n` +
    `╰────────────────────────`,

  SERVER_TIMEOUT: () =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* TIMEOUT\n` +
    `│ *INFO:* Server terlalu lama merespons\n` +
    `│ *SOLUSI:* Coba lagi beberapa saat\n` +
    `╰────────────────────────`,

  INVALID_KEY: () =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* UNAUTHORIZED\n` +
    `│ *INFO:* API Key tidak valid atau belum terdaftar\n` +
    `│ *SOLUSI:* Periksa konfigurasi apiKey (atau kosongkan untuk mode gratis)\n` +
    `╰────────────────────────`,

  SESSION_FORBIDDEN: () =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* ACCESS DENIED\n` +
    `│ *INFO:* Session ini terkunci oleh token pemilik lain\n` +
    `│ *SOLUSI:* Gunakan sessionId & sessionToken milik bot sendiri\n` +
    `╰────────────────────────`,

  CALL_ACTIVE: (detail, p) =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* CALL ACTIVE\n` +
    `│ *INFO:* Masih ada video call yang berjalan\n` +
    (detail?.call?.target ? `│ *TARGET:* +${detail.call.target}\n` : '') +
    `│ *SOLUSI:* Ketik *${p}hangup* untuk mengakhiri\n` +
    `╰────────────────────────`,

  SERVER_BUSY: (detail) => {
    const slot = detail?.server
      ? `${detail.server.active_calls}/${detail.server.max_calls}`
      : 'penuh';
    return (
      `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
      `│ *STATUS:* SERVER BUSY\n` +
      `│ *INFO:* Slot video call sedang penuh (${slot})\n` +
      `│ *SOLUSI:* Coba lagi setelah ada panggilan selesai\n` +
      `╰────────────────────────`
    );
  },

  RATE_LIMITED: (detail) => {
    const sec = detail?.quota?.retry_after_sec || 0;
    const menit = sec > 0 ? Math.ceil(sec / 60) : 60;
    const limit = detail?.quota?.limit || 5;
    return (
      `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
      `│ *STATUS:* RATE LIMITED\n` +
      `│ *INFO:* Kuota gratis (${limit}x call/jam) habis\n` +
      `│ *TUNGGU:* ±${menit} menit lagi\n` +
      `│ *SOLUSI:* Tunggu reset atau isi apiKey\n` +
      `╰────────────────────────`
    );
  },

  MISSING_DEPS: () =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* ENGINE ERROR\n` +
    `│ *INFO:* Komponen media (ffmpeg/yt-dlp) belum siap\n` +
    `│ *SOLUSI:* Hubungi admin server\n` +
    `╰────────────────────────`,

  YT_BLOCKED: () =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* MEDIA FAILED\n` +
    `│ *INFO:* Gagal mengambil stream dari YouTube\n` +
    `│ *SOLUSI:* Coba link lain atau perbarui cookies server\n` +
    `╰────────────────────────`,

  NOT_IMPLEMENTED: () =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* NOT READY\n` +
    `│ *INFO:* Backend WhatsApp/media server belum disambungkan\n` +
    `│ *SOLUSI:* Hubungkan server/adapter.go ke engine wa-vc-bot\n` +
    `╰────────────────────────`,

  INVALID_REQUEST: (detail) =>
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* INVALID REQUEST\n` +
    `│ *INFO:* ${detail?.message || 'Parameter perintah tidak valid'}\n` +
    `╰────────────────────────`,
};

function formatVcNotice(code, detail = null, prefix = '#') {
  const tpl = ERROR_TEMPLATES[code];
  if (tpl) return tpl(detail, prefix);
  return (
    `╭───〔 *VIDCALLS-BRIDGE* 〕\n` +
    `│ *STATUS:* ${code || 'ERROR'}\n` +
    `│ *INFO:* ${detail?.message || 'Terjadi kendala pada layanan VC'}\n` +
    `╰────────────────────────`
  );
}

class VidCallsClient {
  /**
   * @param {object} options
   * @param {string} options.baseUrl                 URL server vidcalls-bridge (contoh: http://host:25577)
   * @param {string} [options.apiKey]                Opsional. Tanpa apiKey dibatasi 5x call/jam
   * @param {string} [options.sessionId='default']   ID unik per bot/nomor
   * @param {string} [options.sessionToken]          Token sesi otomatis dari hasil pairing
   * @param {function} [options.onSessionToken]      Callback (token, sessionId) saat token diperbarui
   * @param {string} [options.prefix='#']            Prefix command bot untuk pesan panduan
   * @param {number} [options.timeoutMs=8000]        Timeout request status
   * @param {number} [options.longTimeoutMs=20000]   Timeout request pairing/search/call
   */
  constructor(options = {}) {
    this.baseUrl = String(options.baseUrl || '').replace(/\/+$/, '');
    this.apiKey = options.apiKey ? String(options.apiKey).trim() : '';
    this.sessionId = options.sessionId ? String(options.sessionId).trim() : 'default';
    this.sessionToken = options.sessionToken ? String(options.sessionToken).trim() : '';
    this.onSessionToken =
      typeof options.onSessionToken === 'function' ? options.onSessionToken : null;
    this.prefix = options.prefix || '#';
    this.timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
    this.longTimeoutMs = options.longTimeoutMs || DEFAULT_LONG_TIMEOUT_MS;
  }

  getSessionToken() {
    return this.sessionToken;
  }

  setSessionToken(token) {
    this.sessionToken = token ? String(token).trim() : '';
    if (this.onSessionToken) this.onSessionToken(this.sessionToken, this.sessionId);
  }

  async _request(endpoint, options = {}, timeoutMs = this.timeoutMs) {
    if (!this.baseUrl) {
      return {
        ok: false,
        code: 'INVALID_REQUEST',
        message: 'baseUrl belum diatur',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const headers = {
      'Content-Type': 'application/json',
      'X-Session-Id': this.sessionId,
      ...(options.headers || {}),
    };
    if (this.apiKey) headers['X-API-Key'] = this.apiKey;
    if (this.sessionToken) headers['X-Session-Token'] = this.sessionToken;

    try {
      const res = await fetch(`${this.baseUrl}${endpoint}`, {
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
          code: 'SERVER_ERROR',
          message: `Respons server tidak valid (HTTP ${res.status})`,
        };
      }

      if (res.status === 401) {
        return { ok: false, ...data, code: data.code || 'INVALID_KEY' };
      }
      if (res.status === 403) {
        return { ok: false, ...data, code: data.code || 'SESSION_FORBIDDEN' };
      }
      if (res.status === 429) {
        return { ok: false, ...data, code: data.code || 'RATE_LIMITED' };
      }
      if (!res.ok) {
        return { ok: false, ...data, code: data.code || 'SERVER_ERROR' };
      }

      return data;
    } catch (err) {
      if (err?.name === 'AbortError') {
        return { ok: false, code: 'SERVER_TIMEOUT', message: 'Server tidak merespons' };
      }
      return { ok: false, code: 'SERVER_OFFLINE', message: err?.message || 'Koneksi gagal' };
    } finally {
      clearTimeout(timer);
    }
  }

  _withNotice(res) {
    if (res && !res.ok && !res.formatted) {
      return { ...res, formatted: formatVcNotice(res.code, res, this.prefix) };
    }
    return res;
  }

  checkStatus() {
    return this._request(`/api/session/status?session=${encodeURIComponent(this.sessionId)}`);
  }

  async ensureReady({ allowActiveCall = false } = {}) {
    const st = await this.checkStatus();
    const hardErrors = [
      'SERVER_OFFLINE',
      'SERVER_TIMEOUT',
      'INVALID_KEY',
      'SESSION_FORBIDDEN',
      'SERVER_ERROR',
      'NOT_IMPLEMENTED',
      'INVALID_REQUEST',
    ];

    if (hardErrors.includes(st.code)) {
      return { ready: false, status: st, text: formatVcNotice(st.code, st, this.prefix) };
    }
    if (st.code === 'LOGGED_OUT') {
      return { ready: false, status: st, text: formatVcNotice('LOGGED_OUT', st, this.prefix) };
    }
    if (st.code === 'PAIRING_PENDING') {
      return { ready: false, status: st, text: formatVcNotice('PAIRING_PENDING', st, this.prefix) };
    }
    if (!st.paired || st.code === 'NOT_PAIRED') {
      return { ready: false, status: st, text: formatVcNotice('NOT_PAIRED', st, this.prefix) };
    }
    if (!st.connected) {
      return { ready: false, status: st, text: formatVcNotice('RECONNECTING', st, this.prefix) };
    }
    if (st.deps && (!st.deps.ffmpeg || !st.deps.yt_dlp)) {
      return { ready: false, status: st, text: formatVcNotice('MISSING_DEPS', st, this.prefix) };
    }
    if (!allowActiveCall && st.active_call) {
      return { ready: false, status: st, text: formatVcNotice('CALL_ACTIVE', st, this.prefix) };
    }
    if (!allowActiveCall && st.server && st.server.active_calls >= st.server.max_calls) {
      return { ready: false, status: st, text: formatVcNotice('SERVER_BUSY', st, this.prefix) };
    }
    if (!allowActiveCall && st.quota && !st.quota.unlimited && st.quota.remaining <= 0) {
      return { ready: false, status: st, text: formatVcNotice('RATE_LIMITED', st, this.prefix) };
    }

    return { ready: true, status: st, text: null };
  }

  async buildMenu() {
    const st = await this.checkStatus();
    const p = this.prefix;

    let badge = 'NOT FOUND (Belum Ditautkan)';
    if (st.code === 'SERVER_OFFLINE') badge = 'SERVER OFFLINE';
    else if (st.code === 'SERVER_TIMEOUT') badge = 'SERVER TIMEOUT';
    else if (st.code === 'INVALID_KEY') badge = 'API KEY INVALID';
    else if (st.code === 'SESSION_FORBIDDEN') badge = 'SESSION TERKUNCI';
    else if (st.code === 'SERVER_ERROR') badge = 'SERVER ERROR';
    else if (st.code === 'LOGGED_OUT') badge = 'LOGOUT (Perlu Pairing Ulang)';
    else if (st.code === 'PAIRING_PENDING') badge = 'MENUNGGU KODE PAIRING';
    else if (st.paired && !st.connected) badge = 'RECONNECTING...';
    else if (st.paired && st.connected && st.active_call) badge = 'TERHUBUNG • SEDANG VC';
    else if (st.paired && st.connected) badge = 'TERHUBUNG • SIAP';

    const slotText = st.server
      ? `${st.server.active_calls}/${st.server.max_calls} aktif`
      : '-';
    const nomorText = st.jid ? `+${String(st.jid).split('@')[0]}` : '-';
    const mediaText = st.deps
      ? `ffmpeg: ${st.deps.ffmpeg ? 'OK' : 'MISSING'} | yt-dlp: ${st.deps.yt_dlp ? 'OK' : 'MISSING'}`
      : '-';
    const quotaText = !st.quota
      ? '-'
      : st.quota.unlimited
      ? 'Key (Unlimited)'
      : `Free (${st.quota.remaining}/${st.quota.limit} sisa/jam)`;

    const butuhPairing =
      st.code === 'NOT_PAIRED' ||
      st.code === 'LOGGED_OUT' ||
      (!st.paired &&
        !['SERVER_OFFLINE', 'SERVER_TIMEOUT', 'INVALID_KEY', 'SESSION_FORBIDDEN', 'SERVER_ERROR'].includes(
          st.code
        ));

    const footerHint = butuhPairing
      ? `\n_WhatsApp belum ditautkan. Jalankan *${p}vcpair <nomor>* terlebih dahulu._`
      : '';

    return (
      `╭───〔 *VIDCALLS-BRIDGE MENU* 〕\n` +
      `│ *Status  :* ${badge}\n` +
      `│ *Akun WA :* ${nomorText}\n` +
      `│ *Slot VC :* ${slotText}\n` +
      `│ *Kuota   :* ${quotaText}\n` +
      `│ *Media   :* ${mediaText}\n` +
      `├────────────────────────\n` +
      `│ • *${p}vcpair <nomor>* — Tautkan WA\n` +
      `│ • *${p}vcstatus* — Cek koneksi & VC\n` +
      `│ • *${p}cari <judul>* — Cari YouTube\n` +
      `│ • *${p}vidcall <nomor> <judul/url>*\n` +
      `│ • *${p}hangup* — Akhiri panggilan\n` +
      `│ • *${p}vclogout* — Lepas tautan WA\n` +
      `╰────────────────────────` +
      footerHint
    );
  }

  async requestPairing(phone) {
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    if (cleanPhone.length < 8) {
      return this._withNotice({
        ok: false,
        code: 'INVALID_REQUEST',
        message: 'Nomor WA minimal 8 digit (contoh: 6281234567890)',
      });
    }

    const res = await this._request(
      '/api/session/pair',
      {
        method: 'POST',
        body: JSON.stringify({ session: this.sessionId, phone: cleanPhone }),
      },
      this.longTimeoutMs
    );

    if (res.ok && res.session_token) {
      this.setSessionToken(res.session_token);
    }

    return this._withNotice(res);
  }

  async search(query) {
    const q = String(query || '').trim();
    if (!q) {
      return this._withNotice({
        ok: false,
        code: 'INVALID_REQUEST',
        message: 'Query pencarian tidak boleh kosong',
      });
    }

    const res = await this._request(
      `/api/search?q=${encodeURIComponent(q)}`,
      {},
      this.longTimeoutMs
    );
    return this._withNotice(res);
  }

  async call({ target, query, video_url, title, notify } = {}) {
    const guard = await this.ensureReady();
    if (!guard.ready) {
      return { ok: false, code: guard.status.code, formatted: guard.text, status: guard.status };
    }

    const res = await this._request(
      '/api/call',
      {
        method: 'POST',
        body: JSON.stringify({
          session: this.sessionId,
          target,
          query,
          video_url,
          title,
          notify,
        }),
      },
      this.longTimeoutMs
    );

    return this._withNotice(res);
  }

  async hangup() {
    const guard = await this.ensureReady({ allowActiveCall: true });
    if (!guard.ready) {
      return { ok: false, code: guard.status.code, formatted: guard.text, status: guard.status };
    }

    const res = await this._request('/api/hangup', {
      method: 'POST',
      body: JSON.stringify({ session: this.sessionId }),
    });

    return this._withNotice(res);
  }

  async logout() {
    const res = await this._request('/api/session/logout', {
      method: 'POST',
      body: JSON.stringify({ session: this.sessionId }),
    });

    if (res.ok) {
      this.setSessionToken('');
    }

    return this._withNotice(res);
  }
}

module.exports = { VidCallsClient, formatVcNotice };
