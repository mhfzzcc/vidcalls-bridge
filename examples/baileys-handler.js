// Untuk tes lokal di dalam repo gunakan: require('../src')
const {
  VidCallsBridge,
  formatVcNotice,
  looksLikeLocalPath,
  isHttpUrl,
  isYouTubeUrl,
} = require('vidcalls-bridge');

const vc = new VidCallsBridge({
  sessionDir: './vidcalls-session',
  // mediaDir: './media',         // Opsional: batasi akses file lokal ke folder tertentu
  prefix: ['#', '.', '!', '/'],   // Multi-prefix (tambah '' untuk tanpa prefix)
});

async function initVc() {
  await vc.start();
  console.log('[vidcalls-bridge] Engine lokal siap.');
}

async function handleVcMessage(sock, jid, messageText, { isOwner = false } = {}) {
  const parsed = vc.parseCommand(messageText);
  if (!parsed) return false;

  const { prefix: p, cmd, args } = parsed;

  if (cmd === 'vcmenu' || cmd === 'vcstatus') {
    const menu = await vc.buildMenu(p);
    await sock.sendMessage(jid, { text: menu });
    return true;
  }

  if (cmd === 'cari') {
    const query = args.join(' ');
    if (!query) {
      await sock.sendMessage(jid, { text: `Contoh: ${p}cari judul lagu` });
      return true;
    }

    const res = await vc.search(query, { prefix: p });
    if (!res.ok) {
      await sock.sendMessage(jid, { text: res.formatted || formatVcNotice(res.code, res, p) });
      return true;
    }
    if (!res.items?.length) {
      await sock.sendMessage(jid, { text: 'Video tidak ditemukan.' });
      return true;
    }

    const text = res.items
      .map((it) => `${it.index}. *${it.title}*\n${it.channel} • ${it.duration}\n${it.url}`)
      .join('\n\n');
    await sock.sendMessage(jid, { text });
    return true;
  }

  const isVideoCmd = ['vcall', 'vcalls', 'vidcall'].includes(cmd);
  const isVoiceCmd = ['tlpon', 'telpon', 'telepon', 'voicecall', 'audiocall'].includes(cmd);

  if (isVideoCmd || isVoiceCmd) {
    const [target, ...rest] = args;
    const source = rest.join(' ').trim();
    const labelCmd = isVoiceCmd ? 'tlpon' : 'vcall';

    if (!target || !source) {
      await sock.sendMessage(jid, {
        text: `Contoh: ${p}${labelCmd} 62812xxx judul/link youtube atau path file`,
      });
      return true;
    }

    const callOptions = {
      target,
      notify: target,
      prefix: p,
    };

    if (looksLikeLocalPath(source)) {
      if (!isOwner) {
        await sock.sendMessage(jid, {
          text: 'Pemutaran file lokal (path) hanya diizinkan untuk owner bot.',
        });
        return true;
      }
      callOptions.path = source;
    } else if (isHttpUrl(source) && !isYouTubeUrl(source)) {
      if (isVoiceCmd) callOptions.audio_url = source;
      else callOptions.video_url = source;
    } else {
      callOptions.query = source;
    }

    const res = isVoiceCmd
      ? await vc.voiceCall(callOptions)
      : await vc.videoCall(callOptions);

    if (!res.ok) {
      await sock.sendMessage(jid, { text: res.formatted });
      return true;
    }

    const jenis = isVoiceCmd ? 'Telepon' : 'Video call';
    const sumber = res.source_type === 'path' ? 'File lokal' : 'YouTube / URL';
    await sock.sendMessage(jid, {
      text:
        `${jenis} dimulai ke +${res.target}\n` + `*Sumber:* ${sumber}\n` +
        `*Media:* ${res.title \vert{}\vert{} res.label}\n` + `*Durasi:* ${res.duration || '-'}`,
    });
    return true;
  }

  if (cmd === 'hangup') {
    const res = await vc.hangup({ prefix: p });
    if (!res.ok) {
      await sock.sendMessage(jid, { text: res.formatted || formatVcNotice(res.code, res, p) });
      return true;
    }
    await sock.sendMessage(jid, {
      text: res.stopped ? 'Panggilan dihentikan.' : 'Tidak ada panggilan yang aktif.',
    });
    return true;
  }

  return false;
}

module.exports = { vc, initVc, handleVcMessage };
