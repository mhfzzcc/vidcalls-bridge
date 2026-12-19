const fs = require('fs');
const path = require('path');
// Untuk tes lokal di dalam repo gunakan: require('../src')
const { VidCallsClient, formatVcNotice } = require('vidcalls-bridge');

const TOKEN_FILE = path.join(process.cwd(), 'vc-token.json');

function loadSavedToken() {
  try {
    const raw = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'));
    return raw.sessionToken || '';
  } catch {
    return '';
  }
}

function saveToken(token, sessionId) {
  try {
    if (!token) {
      if (fs.existsSync(TOKEN_FILE)) fs.unlinkSync(TOKEN_FILE);
      return;
    }
    fs.writeFileSync(TOKEN_FILE, JSON.stringify({ sessionId, sessionToken: token }, null, 2));
  } catch (err) {
    console.warn('[vidcalls-bridge] Gagal menyimpan token sesi:', err.message);
  }
}

const vc = new VidCallsClient({
  baseUrl: 'http://NekoHost-CA:25577', // Ganti dengan URL server kamu
  // apiKey: 'ISI_KEY_JIKA_ADA',       // Opsional: tanpa key otomatis 5x call/jam
  sessionId: 'bot_utama',              // Unik per bot
  sessionToken: loadSavedToken(),
  onSessionToken: saveToken,
  prefix: '#',
});

async function handleVcCommand(sock, jid, cmd, args, { isOwner = false } = {}) {
  if (cmd === 'vcmenu' || cmd === 'vcstatus') {
    const menu = await vc.buildMenu();
    return sock.sendMessage(jid, { text: menu });
  }

  if (cmd === 'vcpair') {
    if (!isOwner) {
      return sock.sendMessage(jid, { text: 'Perintah ini khusus owner bot.' });
    }
    const phone = args[0];
    if (!phone) {
      return sock.sendMessage(jid, { text: 'Contoh: #vcpair 6281234567890' });
    }

    const res = await vc.requestPairing(phone);
    if (!res.ok) {
      return sock.sendMessage(jid, { text: res.formatted || formatVcNotice(res.code, res, '#') });
    }
    return sock.sendMessage(jid, {
      text:
        `*KODE PAIRING:* \`${res.pairing_code}\`\n` +
        `Buka WhatsApp → Perangkat Taut → Tautkan dengan nomor telepon.\n` +
        `Setelah tersambung, cek dengan *#vcstatus*.`,
    });
  }

  if (cmd === 'cari') {
    const query = args.join(' ');
    if (!query) {
      return sock.sendMessage(jid, { text: 'Contoh: #cari judul lagu' });
    }

    const res = await vc.search(query);
    if (!res.ok) {
      return sock.sendMessage(jid, { text: res.formatted || formatVcNotice(res.code, res, '#') });
    }
    if (!res.items?.length) {
      return sock.sendMessage(jid, { text: 'Video tidak ditemukan.' });
    }

    const text = res.items
      .map((it) => `${it.index}. *${it.title}*\n   ${it.channel} • ${it.duration}\n   ${it.url}`)
      .join('\n\n');
    return sock.sendMessage(jid, { text });
  }

  if (cmd === 'vidcall') {
    const [target, ...rest] = args;
    const query = rest.join(' ');
    if (!target || !query) {
      return sock.sendMessage(jid, { text: 'Contoh: #vidcall 62812xxx judul/link youtube' });
    }

    const res = await vc.call({ target, query, notify: target });
    if (!res.ok) {
      // Otomatis tampil: VIDCALLS-BRIDGE / STATUS: NOT FOUND / WhatsApp belum ditautkan
      return sock.sendMessage(jid, { text: res.formatted });
    }
    return sock.sendMessage(jid, {
      text:
        `Video call dimulai ke +${res.target}\n` +
        `*Judul:* ${res.title || res.label}\n` +
        `*Durasi:* ${res.duration || '-'}`,
    });
  }

  if (cmd === 'hangup') {
    const res = await vc.hangup();
    if (!res.ok) {
      return sock.sendMessage(jid, { text: res.formatted || formatVcNotice(res.code, res, '#') });
    }
    return sock.sendMessage(jid, {
      text: res.stopped ? 'Video call dihentikan.' : 'Tidak ada video call yang aktif.',
    });
  }

  if (cmd === 'vclogout') {
    if (!isOwner) {
      return sock.sendMessage(jid, { text: 'Perintah ini khusus owner bot.' });
    }
    const res = await vc.logout();
    if (!res.ok) {
      return sock.sendMessage(jid, { text: res.formatted || formatVcNotice(res.code, res, '#') });
    }
    return sock.sendMessage(jid, { text: 'Sesi WhatsApp berhasil dilepas dari server.' });
  }
}

module.exports = { vc, handleVcCommand };
