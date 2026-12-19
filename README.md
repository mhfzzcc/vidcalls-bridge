<div align="center">

<!-- Header animasi gelombang smooth (solid dark slate -> emerald) -->
<img src="https://capsule-render.vercel.app/api?type=waving&color=0:0f172a,100:10b981&height=190&section=header&text=vidcalls-bridge&fontSize=44&fontColor=ffffff&animation=fadeIn&fontAlignY=38&desc=WhatsApp%20Video%20Call%20%26%20Voice%20Call%20Bridge&descAlignY=58&descSize=16" width="100%" alt="vidcalls-bridge banner" />

<!-- Animasi typing smooth -->
<a href="https://github.com/mhfzzcc/vidcalls-bridge">
  <img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=500&size=15&duration=3200&pause=1200&color=10B981&center=true&vCenter=true&width=560&lines=Stream+YouTube%2C+URL%2C+dan+file+lokal+ke+WhatsApp+Call;Tanpa+%40roamhq%2Fwrtc+%E2%80%A2+Tanpa+perlu+install+Go;Pairing+via+chat+bot+%E2%80%A2+Aman+bareng+Baileys" alt="Typing animation" />
</a>

<br/>

<!-- Badge solid satu palet warna (tidak tabrakan) -->
[![Release](https://img.shields.io/badge/release-v1.0.0-10B981?style=flat-square&logo=github&logoColor=white)](https://github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0)
[![Node.js](https://img.shields.io/badge/node-%3E%3D18-0F172A?style=flat-square&logo=nodedotjs&logoColor=10B981)](#dependency)
[![TypeScript](https://img.shields.io/badge/types-included-0F172A?style=flat-square&logo=typescript&logoColor=3B82F6)](#typescript)
[![Platform](https://img.shields.io/badge/platform-Termux%20%7C%20Linux-1E293B?style=flat-square&logo=linux&logoColor=white)](#platform--binary)
[![License](https://img.shields.io/badge/license-MIT-1E293B?style=flat-square)](LICENSE)

<br/>

[Arsitektur](#arsitektur-singkat) · [Instalasi](#instalasi) · [Cara Pairing](#cara-pairing) · [Perintah](#daftar-perintah) · [Contoh Kode](#contoh-kode) · [Troubleshooting](#troubleshooting)

</div>

---

Bridge Node.js/TypeScript buat menjalankan **Video Call & Telepon WhatsApp** (stream dari YouTube, URL langsung, atau file lokal) lewat binary Go (`meowcaller` + `hypermeow`) tanpa `@roamhq/wrtc` dan tanpa perlu install Go.

Port lokal, API token, dan proses pairing diurus otomatis lewat pipe `stdin`/`stdout` (`inheritStdio: false`), jadi aman dijalankan bareng bot **Baileys** tanpa rebutan input di console.

---

## Arsitektur Singkat

```text
Bot WhatsApp (Baileys)          vidcalls-bridge              Engine Go (wa-vc-*)
auth: ./session/       <----->  port & token otomatis  --->  session: ./vidcalls-session/
console tetap bersih            pipe stdin/stdout            ffmpeg + yt-dlp
```

Folder sesi `vidcalls-bridge` (`vidcalls-session/`) **harus dipisah** dari folder auth Baileys (`session/`). Keduanya jalan sebagai 2 perangkat tertaut terpisah — bisa di nomor WA yang sama atau berbeda.

---

## Platform & Binary

Binary prebuilt ada di [Release v1.0.0](https://github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0):

| Platform | Arsitektur | Asset Binary |
| :--- | :--- | :--- |
| Termux (Android) | `arm64` | `wa-vc-android-arm64` |
| Linux / VPS / Pterodactyl | `x86_64` | `wa-vc-linux-amd64` |
| Linux / VPS / PRoot Ubuntu | `arm64` | `wa-vc-linux-arm64` |

---

## Dependency

Wajib terpasang di sistem atau di dalam folder `binDir`:
- **Node.js** `>= 18`
- **ffmpeg** (dengan encoder `libx264` untuk video call)
- **yt-dlp** (untuk pencarian & streaming YouTube)

**Termux:**
```bash
pkg update && pkg install -y nodejs ffmpeg python
pip install -U yt-dlp
```

**Ubuntu / Debian:**
```bash
sudo apt update && sudo apt install -y nodejs ffmpeg python3-pip
sudo pip3 install -U yt-dlp
```

Untuk panel **Pterodactyl** tanpa akses root, taruh binary statis `ffmpeg` dan `yt-dlp` ke `node_modules/vidcalls-bridge/bin/` atau folder custom yang diarahkan lewat opsi `binDir`.

---

## Instalasi

```bash
npm install github:mhfzzcc/vidcalls-bridge
```

`scripts/postinstall.js` otomatis mengunduh binary sesuai perangkat ke `node_modules/vidcalls-bridge/bin/`.

<details>
<summary><b>Download manual & env variable opsional</b></summary>

<br/>

Kalau memakai `--ignore-scripts` atau binary tidak terunduh:
```bash
node node_modules/vidcalls-bridge/scripts/postinstall.js --force
```

Atau unduh manual dari [Release v1.0.0](https://github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0), taruh di folder pilihan (misal `./vc-bin/`), jalankan `chmod +x ./vc-bin/wa-vc-*`, lalu set opsi `binDir: './vc-bin'`.

| Variable | Fungsi | Default |
| :--- | :--- | :--- |
| `VIDCALLS_REPO` | Override repo GitHub Releases | `mhfzzcc/vidcalls-bridge` |
| `VIDCALLS_VERSION` | Tag rilis tertentu (misal `v1.0.0`) | `latest` |
| `VIDCALLS_SKIP_DOWNLOAD` | Set `1` untuk skip auto-download | - |
| `VIDCALLS_FORCE_DOWNLOAD` | Set `1` untuk paksa download ulang | - |

</details>

---

## Cara Pairing

Selama belum di-pairing, bot Baileys tetap jalan normal dan cuma fitur aksi (`cari`, `vcall`, `tlpon`, `hangup`) yang dikunci (`🔒`).

> **Catatan soal "khusus owner":** pembatasan owner dilakukan di kode bot kamu (bukan di dalam library). Masukkan nomor WA kamu sendiri ke array `OWNER_LIST` supaya user lain di grup tidak bisa memakai `vcpair`, `vccek`, `vccancel`, atau `vcunpair`.

### 1. Mode Otomatis (default)
```text
.vcpair 6281234567890
```
1. Bot membalas kode pairing 8 digit (contoh: `K9X2-M4P7`).
2. Di HP: **WhatsApp → Perangkat Tertaut → Tautkan dengan nomor telepon**, lalu masukkan kode.
3. Engine dicek otomatis di background. Begitu terhubung, status berubah ke `🔓` tanpa restart bot.

### 2. Mode Manual
```text
.vcpair 6281234567890 manual
```
Polling background dimatikan. Setelah kode selesai dimasukkan di HP, jalankan:
```text
.vccek
```
Mode otomatis juga tetap bisa dicek pakai `.vccek` kapan saja.

### 3. Force Reload (kalau di HP sudah tertaut tapi status masih pending)
```text
.vccek force
```
Ini mematikan proses pairing tanpa menghapus `session.db`, menyalakan ulang engine, lalu cek status lagi.

### 4. Ganti Nomor / Cancel / Unpair
```text
.vcpair 6289876543210 reset   # hapus sesi lama & pairing nomor baru
.vccancel                     # batalkan proses pairing yang sedang menunggu
.vcunpair                     # hapus session.db & kunci ulang semua fitur
```

### Alternatif via Terminal (opsional)
```bash
npx vidcalls-pair --session ./vidcalls-session
npx vidcalls-pair --session ./vidcalls-session --reset
```

---

## Daftar Perintah

Default prefix: `#`, `.`, `!`.

| Perintah | Akses | Sebelum Pair | Keterangan |
| :--- | :--- | :---: | :--- |
| `.vcstatus` / `.vcmenu` | Semua | Aktif | Cek status koneksi, akun WA, ffmpeg/yt-dlp, dan menu |
| `.vcpair <nomor> [manual\|auto\|reset]` | Owner | Aktif | Minta kode pairing lewat chat |
| `.vccek [force]` / `.vcconfirm` | Owner | Aktif | Cek/konfirmasi pairing manual (`force` untuk reload sesi) |
| `.vccancel` | Owner | Aktif | Batalkan proses pairing yang berjalan |
| `.vcunpair` | Owner | Aktif | Hapus `session.db` & kunci ulang fitur |
| `.cari <judul>` | Semua | Terkunci | Cari video di YouTube |
| `.vcall <nomor> <sumber>` | Semua | Terkunci | Mulai video call |
| `.tlpon <nomor> <sumber>` | Semua | Terkunci | Mulai telepon suara |
| `.hangup` | Semua | Terkunci | Akhiri panggilan yang aktif |

**Sumber media (`vcall` & `tlpon`):**
- **YouTube:** judul lagu/video atau link `youtube.com` / `youtu.be` (butuh `yt-dlp` & `ffmpeg`).
- **URL langsung:** link media berawalan `http://` atau `https://`.
- **File lokal:** path seperti `./media/video.mp4` (kalau `mediaDir` diisi, file di luar folder itu otomatis ditolak).

---

## Contoh Kode

### JavaScript (Baileys)

```js
const path = require('path');
const VidCallsBridge = require('vidcalls-bridge');
const { looksLikeLocalPath, isHttpUrl, isYouTubeUrl } = VidCallsBridge;

// Ganti dengan nomor WA kamu (tanpa +, spasi, atau strip)
const OWNER_LIST = ['6281234567890'];

const vc = new VidCallsBridge({
  sessionDir: path.join(__dirname, 'vidcalls-session'),
  mediaDir: path.join(__dirname, 'media'), // opsional: batasi akses file lokal
  prefix: ['#', '.', '!'],
  autoCheckPair: true, // ubah ke false jika ingin default cek manual (.vccek)
  // pairLog: true,    // aktifkan kalau butuh debug output mentah binary Go
});

// Start non-blocking supaya tidak menghambat koneksi Baileys
vc.start()
  .then(() => console.log('[vidcalls-bridge] ready'))
  .catch((err) => console.error('[vidcalls-bridge] start error:', err.message));

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    vc.stop();
    process.exit(0);
  });
}

function isOwnerMsg(msg) {
  if (!msg?.key) return false;
  if (msg.key.fromMe) return true;
  const sender = msg.key.participant || msg.key.remoteJid || '';
  const digits = sender.split('@')[0].split(':')[0].replace(/\D/g, '');
  return OWNER_LIST.includes(digits);
}

function getMessageText(msg) {
  const m = msg?.message;
  if (!m) return '';
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    ''
  );
}

async function handleVcCommand(sock, msg) {
  const jid = msg?.key?.remoteJid;
  if (!jid) return;

  const parsed = vc.parseCommand(getMessageText(msg));
  if (!parsed) return;

  const { cmd, args, text, prefix } = parsed;
  const reply = (content) => sock.sendMessage(jid, { text: content }, { quoted: msg });

  if (cmd === 'vcmenu' || cmd === 'vcstatus') {
    const menu = await vc.buildMenu(prefix);
    return reply(menu);
  }

  if (cmd === 'vcpair') {
    if (!isOwnerMsg(msg)) return reply('Khusus owner bot.');

    const phone = args[0];
    const flags = args.slice(1).map((a) => a.toLowerCase());
    const reset = flags.includes('reset') || flags.includes('--reset');
    const mode = flags.includes('manual')
      ? 'manual'
      : flags.includes('auto')
      ? 'auto'
      : undefined;

    await reply('Meminta kode pairing...');

    const res = await vc.pair(phone, {
      reset,
      mode,
      prefix,
      onPaired: ({ phone: linked }) => {
        sock.sendMessage(jid, {
          text: `VIDCALLS-BRIDGE terhubung ke +${linked}. Fitur sudah terbuka.`,
        });
      },
      onPairFailed: ({ message }) => {
        sock.sendMessage(jid, { text: `Pairing gagal: ${message}` });
      },
    });

    if (!res.ok && res.log_tail?.length) {
      console.log('[vcpair log_tail]', res.log_tail);
    }
    return reply(res.formatted || res.message);
  }

  if (cmd === 'vccek' || cmd === 'vcconfirm') {
    if (!isOwnerMsg(msg)) return reply('Khusus owner bot.');

    const force = args.some((a) => ['force', '--force', 'reload'].includes(a.toLowerCase()));
    const res = await vc.confirmPair({
      force,
      prefix,
      silentCallback: true,
    });
    return reply(res.formatted || res.message);
  }

  if (cmd === 'vccancel') {
    if (!isOwnerMsg(msg)) return reply('Khusus owner bot.');
    const res = await vc.cancelPair();
    return reply(res.message);
  }

  if (cmd === 'vcunpair') {
    if (!isOwnerMsg(msg)) return reply('Khusus owner bot.');
    const res = await vc.unpair();
    return reply(res.formatted || res.message);
  }

  if (cmd === 'cari') {
    const res = await vc.search(text, { prefix });
    if (!res.ok) return reply(res.formatted || res.message);

    const list = res.items
      .map((it) => `${it.index}. *${it.title}*\n   ${it.channel} • ${it.duration}\n   ${it.url}`)
      .join('\n\n');
    return reply(list || 'Tidak ada hasil.');
  }

  if (cmd === 'vcall' || cmd === 'tlpon') {
    const [target, ...rest] = args;
    const source = rest.join(' ').trim();
    if (!target || !source) {
      return reply(`Format: *${prefix}${cmd} <nomor> <judul/url/path>*`);
    }

    const payload = { target, notify: target, prefix };
    if (looksLikeLocalPath(source)) {
      payload.path = source;
    } else if (isHttpUrl(source) && !isYouTubeUrl(source)) {
      if (cmd === 'tlpon') payload.audio_url = source;
      else payload.video_url = source;
    } else {
      payload.query = source;
    }

    const res = await (cmd === 'tlpon' ? vc.voiceCall(payload) : vc.videoCall(payload));
    if (!res.ok) return reply(res.formatted || res.message);

    const label = cmd === 'tlpon' ? 'Telepon' : 'Video call';
    return reply(`${label} dimulai ke +${res.target}\nMedia: ${res.title || res.label || source}`);
  }

  if (cmd === 'hangup') {
    const res = await vc.hangup({ prefix });
    if (!res.ok) return reply(res.formatted || res.message);
    return reply(res.stopped ? 'Panggilan dihentikan.' : 'Tidak ada panggilan aktif.');
  }
}
```

<details id="typescript">
<summary><b>Contoh TypeScript</b></summary>

<br/>

```ts
import path from 'path';
import VidCallsBridge, { formatVcNotice } from 'vidcalls-bridge';

const vc = new VidCallsBridge({
  sessionDir: path.join(__dirname, 'vidcalls-session'),
  prefix: ['#', '.', '!'],
  autoCheckPair: true,
});

await vc.start();

const pairRes = await vc.pair('6281234567890', {
  mode: 'manual',
  onPaired: ({ phone }) => console.log(`Connected: +${phone}`),
});
console.log(pairRes.formatted || pairRes.message);

const checkRes = await vc.confirmPair({ force: false });
console.log(checkRes.ok ? checkRes.phone : checkRes.formatted);

const searchRes = await vc.search('and i hope');
if (!searchRes.ok) {
  console.log(searchRes.formatted || formatVcNotice(searchRes.code));
} else {
  const callRes = await vc.videoCall({
    target: '628567897721',
    query: searchRes.items[0].url,
  });
  console.log(callRes.ok ? callRes.target : callRes.formatted);
}
```

</details>

---

## Opsi Constructor & Referensi Method

<details>
<summary><b>Lihat semua opsi constructor</b></summary>

<br/>

| Opsi | Default | Keterangan |
| :--- | :--- | :--- |
| `sessionDir` | `./vidcalls-session` | Folder `session.db` & `cookies.txt` |
| `binDir` | `<package>/bin` | Lokasi binary `wa-vc-*` (dan opsional `ffmpeg`/`yt-dlp`) |
| `mediaDir` | `null` | Batasi akses path file lokal ke dalam folder ini |
| `prefix` / `prefixes` | `['#', '.', '!']` | Multi-prefix (`''` untuk mengizinkan tanpa prefix) |
| `inheritStdio` | `false` | Set `false` agar engine tidak mengambil console bot |
| `pairLog` | `false` | Cetak log mentah binary Go ke console saat `pair()` |
| `autoCheckPair` | `true` | `true` = cek pairing otomatis; `false` = manual via `confirmPair()` |
| `checkDeps` | `true` | Cek keberadaan `ffmpeg` dan `yt-dlp` saat `start()` |
| `allowUnpairedStart` | `false` | Tetap jalankan binary Go meski `session.db` belum ada |
| `strictStart` | `false` | Throw error kalau `start()` timeout (default: hanya warning) |
| `timeoutMs` | `6000` | Timeout request status & `hangup` (ms) |
| `longTimeoutMs` | `20000` | Timeout request `search` & `call` (ms) |
| `startTimeoutMs` | `20000` | Timeout menunggu engine siap saat `start()` (ms) |
| `pairTimeoutMs` | `30000` | Timeout menunggu kode pairing muncul (ms) |
| `pairFallbackMs` | `6000` | Jeda fallback kirim nomor jika prompt tak terdeteksi (ms) |
| `pairWaitTimeoutMs` | `180000` | Timeout menunggu kode dimasukkan di WA (ms) |
| `onPaired` | `null` | Callback global `({ phone, jid })` saat pairing sukses |
| `onPairFailed` | `null` | Callback global `({ phone, reason, message })` saat pairing gagal/timeout |

</details>

<details>
<summary><b>Lihat semua method & helper export</b></summary>

<br/>

| Method | Fungsi |
| :--- | :--- |
| `start()` | Jalankan engine Go dengan port & token otomatis |
| `stop()` | Hentikan engine Go & proses pairing aktif |
| `pair(phone, opts)` / `requestPairingCode()` | Minta kode pairing 8 digit (`reset`, `mode`, `autoCheck`, `onPaired`, `onPairFailed`) |
| `confirmPair(opts)` / `checkPair(opts)` | Cek/konfirmasi pairing manual (`force`, `silentCallback`, `timeoutMs`) |
| `cancelPair()` | Batalkan proses pairing yang sedang menunggu |
| `unpair()` / `resetSession()` | Hapus `session.db` & kunci ulang semua fitur |
| `getPairingState()` | Ambil state pairing saat ini (`idle`, `requesting`, `waiting`, `paired`, `failed`) |
| `checkStatus(opts)` / `status(opts)` | Cek status binary, dependency, pairing, koneksi, dan panggilan aktif |
| `ensureReady(opts)` | Guard kesiapan engine (`{ ready, status, text }`) |
| `buildMenu(usedPrefix)` | Generate teks menu status & command siap kirim ke WA |
| `parseCommand(text)` | Parse pesan berdasarkan multi-prefix |
| `search(query, opts)` | Cari video YouTube |
| `call(opts)` | Mulai panggilan (`type: 'video' \| 'audio'`) dari `path`, `video_url`/`audio_url`, atau `query` |
| `videoCall(opts)` | Shortcut `call({ ...opts, type: 'video' })` |
| `voiceCall(opts)` | Shortcut `call({ ...opts, type: 'audio' })` |
| `hangup(opts)` | Akhiri panggilan aktif |

Helper export: `formatVcNotice`, `normalizePrefixes`, `normalizeCallType`, `normalizePhone`, `looksLikeLocalPath`, `isHttpUrl`, `isYouTubeUrl`, `parseCommand`.

</details>

---

## Troubleshooting

- **Balasan `"Khusus owner bot."`:** nomor pengirim belum masuk di `OWNER_LIST`, atau di Baileys terbaru pengirimnya berbentuk `@lid`. Cek pakai `console.log(msg.key.participant || msg.key.remoteJid)`.
- **`.vcpair` tidak merespon:** pastikan `handleVcCommand` sudah dipanggil di `messages.upsert` dan prefix-nya sesuai opsi `prefix`.
- **Status nyangkut di `MENUNGGU PAIRING` padahal di HP sudah tertaut:** jalankan `.vccek`, atau `.vccek force` untuk reload engine tanpa menghapus `session.db`.
- **`PAIR_FAILED` / kode tidak keluar:** jalankan `pkill -f wa-vc` dulu, cek format nomor (`628xxx`), lalu aktifkan `pairLog: true` dan cek isi `res.log_tail`.
- **`BINARY_MISSING`:** jalankan `node node_modules/vidcalls-bridge/scripts/postinstall.js --force`, atau unduh manual dari [Release v1.0.0](https://github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0).
- **`MISSING DEPS`:** install `ffmpeg` dan `yt-dlp` atau taruh binary statisnya di `binDir`.
- **`YT_BLOCKED`:** ekspor cookies YouTube format Netscape ke `cookies.txt`, taruh di dalam `sessionDir` (sejajar `session.db`).
- **Tersambung tapi gambar/suara kosong:** pastikan server/panel mengizinkan **UDP outbound**.
- **Video lag:** minimal disarankan 2 vCPU untuk encoding H.264 real-time.

---

## Update Package

```bash
rm -rf node_modules/vidcalls-bridge
npm install github:mhfzzcc/vidcalls-bridge
pkill -f wa-vc || true
```

<!-- Footer gelombang smooth senada dengan header -->
<div align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&color=0:10b981,100:0f172a&height=90&section=footer" width="100%" alt="footer" />
</div>
