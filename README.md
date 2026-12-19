# vidcalls-bridge

Bridge JavaScript/TypeScript untuk menjalankan **Video Call & Telepon WhatsApp** (streaming YouTube, URL langsung, atau file lokal) menggunakan engine Go (`meowcaller` + `hypermeow`) tanpa `@roamhq/wrtc` dan tanpa perlu install Go.

Port lokal, token autentikasi, dan proses **pairing via command WhatsApp** dikelola otomatis oleh `VidCallsBridge` (tidak bentrok dengan console bot JS/TS). Semua fitur (`cari`, `vcall`, `tlpon`, `hangup`) otomatis terkunci (`🔒`) sampai akun WhatsApp ditautkan (`🔓`).

## Releases & Platform yang Didukung

Binary engine prebuilt tersedia di halaman Release:
**https://github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0**

| Platform | Asset Binary (`v1.0.0`) |
| :--- | :--- |
| Termux (Android ARM64) | `wa-vc-android-arm64` |
| Linux x86_64 (VPS / Pterodactyl) | `wa-vc-linux-amd64` |
| Linux ARM64 (VPS / PRoot Ubuntu) | `wa-vc-linux-arm64` |

## Syarat Sistem
- **Node.js** `>= 18`
- **ffmpeg** (dengan encoder `libx264`)
- **yt-dlp** (wajib untuk pencarian & streaming YouTube)

### Install Dependency di Termux
```bash
pkg update && pkg install -y nodejs ffmpeg python
pip install -U yt-dlp
```

### Install Dependency di Ubuntu / Debian VPS
```bash
sudo apt update && sudo apt install -y nodejs ffmpeg python3-pip
sudo pip3 install -U yt-dlp
```

*(Untuk panel Pterodactyl tanpa akses root, taruh binary statis `ffmpeg` dan `yt-dlp` ke dalam folder `bin/` milik package atau ke folder `binDir` pilihanmu.)*

## Pemasangan

```bash
npm install github:mhfzzcc/vidcalls-bridge
```

Saat proses install selesai, `scripts/postinstall.js` otomatis mengunduh binary yang sesuai perangkat dari [Release v1.0.0](https://github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0) ke folder `node_modules/vidcalls-bridge/bin/`.

### Jika Binary Belum Terunduh Otomatis
Jika memakai `--ignore-scripts` atau package manager yang mematikan script `postinstall`, jalankan manual:

```bash
node node_modules/vidcalls-bridge/scripts/postinstall.js --force
```

Atau unduh manual binary sesuai perangkat dari [https://github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0](https://github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0), simpan di folder sendiri (misal `./vc-bin/`), jalankan `chmod +x`, lalu arahkan lewat opsi `binDir`.

### Environment Variable Opsional (Saat Install)
| Variable | Fungsi | Default |
| :--- | :--- | :--- |
| `VIDCALLS_REPO` | Override repo GitHub Releases | `mhfzzcc/vidcalls-bridge` |
| `VIDCALLS_VERSION` | Pilih tag rilis tertentu (misal `v1.0.0`) | `latest` |
| `VIDCALLS_SKIP_DOWNLOAD` | Set `1` untuk melewati auto-download | - |
| `VIDCALLS_FORCE_DOWNLOAD` | Set `1` untuk paksa unduh ulang | - |

## Pairing via Command Bot (Direkomendasikan — Anti Bentrok Console)

`VidCallsBridge` secara default menjalankan engine Go tanpa mengambil alih `stdin`/`stdout` (`inheritStdio: false`). Cukup jalankan `await vc.start()` saat bot menyala, lalu owner menautkan akun langsung lewat chat:

1. Kirim **`.vcpair 6281234567890`** ke bot.
2. Bot membalas **Pairing Code 8 digit** (contoh: `K9X2-M4P7`).
3. Buka **WhatsApp → Perangkat Tertaut → Tautkan dengan nomor telepon**, lalu masukkan kode tersebut.
4. Begitu terhubung, engine otomatis aktif dan semua fitur terbuka (`🔓`) **tanpa restart bot**.

*(Gunakan `.vcpair 628xxx reset` jika ingin mengganti nomor yang sudah tertaut, atau `.vcunpair` untuk menghapus sesi dan mengunci ulang semua fitur.)*

### Pairing Alternatif via Terminal (Opsional)
Kalau tetap ingin pairing lewat CLI terpisah:
```bash
npx vidcalls-pair --session ./vidcalls-session
# Hapus sesi lama & pairing ulang:
npx vidcalls-pair --session ./vidcalls-session --reset
```

## Cara Pakai (JavaScript / Baileys)

```js
const path = require('path');
const VidCallsBridge = require('vidcalls-bridge');
const { looksLikeLocalPath, isHttpUrl, isYouTubeUrl } = VidCallsBridge;

const vc = new VidCallsBridge({
  sessionDir: path.join(__dirname, 'vidcalls-session'),
  mediaDir: path.join(__dirname, 'media'), // opsional: batasi akses file lokal
  prefix: ['#', '.', '!'],
  // pairLog: true, // aktifkan jika ingin melihat output mentah Go saat debugging pairing
});

// 1. Jalankan engine Go saat bot startup (aman walau belum pairing — tidak bentrok console)
(async () => {
  await vc.start();
  console.log('vidcalls-bridge siap');
})();

// Pastikan engine ikut mati saat panel/server mengirim sinyal stop
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    vc.stop();
    process.exit(0);
  });
}

// 2. Contoh handler pesan di bot Baileys
async function handleMessage(sock, jid, rawText, isOwner = false) {
  const parsed = vc.parseCommand(rawText);
  if (!parsed) return;

  const { cmd, args, text, prefix } = parsed;

  if (cmd === 'vcmenu' || cmd === 'vcstatus') {
    const menu = await vc.buildMenu(prefix);
    return sock.sendMessage(jid, { text: menu });
  }

  // Command sensitif — batasi hanya untuk OWNER bot!
  if (cmd === 'vcpair') {
    if (!isOwner) return sock.sendMessage(jid, { text: 'Khusus owner bot.' });

    const phone = args[0];
    const reset = args.includes('reset') || args.includes('--reset');
    await sock.sendMessage(jid, { text: 'Meminta kode pairing...' });

    const res = await vc.pair(phone, {
      reset,
      prefix,
      onPaired: ({ phone: linked }) => {
        sock.sendMessage(jid, {
          text: `✅ *VIDCALLS-BRIDGE* terhubung ke +${linked}. Semua fitur terbuka 🔓`,
        });
      },
      onPairFailed: ({ message }) => {
        sock.sendMessage(jid, { text: `⚠️ Pairing gagal: ${message}` });
      },
    });

    return sock.sendMessage(jid, { text: res.formatted || res.message });
  }

  if (cmd === 'vcunpair') {
    if (!isOwner) return sock.sendMessage(jid, { text: 'Khusus owner bot.' });
    const res = await vc.unpair();
    return sock.sendMessage(jid, { text: res.formatted });
  }

  if (cmd === 'cari') {
    const res = await vc.search(text, { prefix });
    if (!res.ok) return sock.sendMessage(jid, { text: res.formatted });

    const list = res.items
      .map((it) => `${it.index}. *${it.title}*\n   ${it.channel} • ${it.duration}\n   ${it.url}`)
      .join('\n\n');
    return sock.sendMessage(jid, { text: list });
  }

  if (cmd === 'vcall' || cmd === 'tlpon') {
    const [target, ...rest] = args;
    const source = rest.join(' ').trim();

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
    if (!res.ok) return sock.sendMessage(jid, { text: res.formatted });

    const label = cmd === 'tlpon' ? 'Telepon' : 'Video call';
    return sock.sendMessage(jid, {
      text: `${label} dimulai ke +${res.target}\n*Media:* ${res.title || res.label || source}`,
    });
  }

  if (cmd === 'hangup') {
    const res = await vc.hangup({ prefix });
    if (!res.ok) return sock.sendMessage(jid, { text: res.formatted });

    return sock.sendMessage(jid, {
      text: res.stopped ? 'Panggilan dihentikan.' : 'Tidak ada panggilan aktif.',
    });
  }
}
```

## Cara Pakai (TypeScript)

```ts
import path from 'path';
import VidCallsBridge, { formatVcNotice } from 'vidcalls-bridge';

const vc = new VidCallsBridge({
  sessionDir: path.join(__dirname, 'vidcalls-session'),
  prefix: ['#', '.', '!'],
});

await vc.start();

// Pairing via kode (owner)
const pairRes = await vc.pair('6281234567890', {
  onPaired: ({ phone }) => console.log(`Terhubung ke +${phone}`),
});
console.log(pairRes.formatted || pairRes.message);

const hasil = await vc.search('and i hope');
if (!hasil.ok) {
  console.log(hasil.formatted || formatVcNotice(hasil.code));
} else {
  const callRes = await vc.videoCall({
    target: '628567897721',
    query: hasil.items[0].url,
  });
  console.log(callRes.ok ? callRes.target : callRes.formatted);
}
```

## Opsi Constructor

| Opsi | Default | Keterangan |
| :--- | :--- | :--- |
| `sessionDir` | `./vidcalls-session` | Folder penyimpanan `session.db` & `cookies.txt` |
| `binDir` | `<package>/bin` | Lokasi binary `wa-vc-*` (dan opsional `ffmpeg`/`yt-dlp`) |
| `mediaDir` | `null` | Opsional: batasi sumber file lokal hanya di dalam folder ini |
| `prefix` / `prefixes` | `['#', '.', '!']` | Multi-prefix command (sertakan `''` untuk mengizinkan tanpa prefix) |
| `inheritStdio` | `false` | Set `false` agar engine tidak bentrok dengan console bot |
| `pairLog` | `false` | Tampilkan log mentah stdout/stderr Go saat `pair()` |
| `checkDeps` | `true` | Cek keberadaan `ffmpeg` dan `yt-dlp` saat `start()` |
| `allowUnpairedStart` | `false` | Paksa jalankan binary Go walau `session.db` belum ada |
| `timeoutMs` | `6000` | Timeout request status & hangup (ms) |
| `longTimeoutMs` | `20000` | Timeout request search & call (ms) |
| `startTimeoutMs` | `15000` | Timeout menunggu `/health` saat `start()` (ms) |
| `pairTimeoutMs` | `25000` | Timeout menunggu kode pairing muncul (ms) |
| `pairWaitTimeoutMs` | `180000` | Timeout menunggu konfirmasi kode di WhatsApp (ms) |
| `onPaired` | `null` | Callback global saat pairing berhasil `({ phone, jid })` |
| `onPairFailed` | `null` | Callback global saat pairing gagal/kedaluwarsa `({ phone, reason, message })` |

## Referensi Method & Helper

### Method Instance (`VidCallsBridge`)
| Method | Fungsi |
| :--- | :--- |
| `vc.start()` | Memilih port lokal kosong, menjalankan engine Go tanpa bentrok console, dan menunggu `/health` siap |
| `vc.stop()` | Menghentikan proses engine Go maupun proses pairing aktif |
| `vc.pair(phone, opts)` / `vc.requestPairingCode()` | Meminta Pairing Code 8 digit lewat pipe `stdin`/`stdout` (otomatis unlock saat tertaut) |
| `vc.cancelPair()` | Membatalkan proses pairing yang sedang berjalan |
| `vc.unpair()` / `vc.resetSession()` | Menghapus `session.db` dan mengunci kembali semua fitur |
| `vc.getPairingState()` | Melihat state pairing saat ini (`idle`, `requesting`, `waiting`, `paired`, `failed`) |
| `vc.checkStatus()` / `vc.status()` | Cek status binary, dependency, pairing, koneksi, dan panggilan aktif |
| `vc.ensureReady(options)` | Guard kesiapan engine (mengembalikan `{ ready, status, text }`) |
| `vc.buildMenu(usedPrefix)` | Membuat teks menu status & daftar perintah (`🔒`/`🔓`) siap kirim ke WhatsApp |
| `vc.parseCommand(text)` | Memecah pesan masuk sesuai multi-prefix (`prefix`, `cmd`, `args`, `text`, `raw`) |
| `vc.search(query, options)` | Cari video YouTube (terkunci sampai pairing selesai) |
| `vc.call(options)` | Mulai panggilan (`type: 'video' | 'audio'`) dari `path`, `video_url`/`audio_url`, atau `query` |
| `vc.videoCall(options)` | Shortcut `call({ ...options, type: 'video' })` |
| `vc.voiceCall(options)` | Shortcut `call({ ...options, type: 'audio' })` |
| `vc.hangup(options)` | Mengakhiri panggilan yang sedang aktif |

### Export Helper Tambahan
- `formatVcNotice(code, detail, prefix)`
- `normalizePrefixes(input)`
- `normalizeCallType(input)`
- `normalizePhone(raw)`
- `looksLikeLocalPath(input)`
- `isHttpUrl(input)`
- `isYouTubeUrl(input)`
- `parseCommand(text, inputPrefixes)`

## Masalah Umum
- **`BINARY_MISSING`:** jalankan `node node_modules/vidcalls-bridge/scripts/postinstall.js --force`, atau unduh manual dari [Release v1.0.0](https://github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0) ke `binDir`.
- **`PAIR_FAILED` / kode tidak muncul:** pastikan format nomor benar (`628xxx`), tidak ada binary Go lama yang masih nyangkut (`pkill -f wa-vc`), lalu aktifkan `pairLog: true` untuk melihat output mentah dari binary Go.
- **IP VPS/panel kena blokir YouTube (`YT_BLOCKED`):** ekspor cookies YouTube (format Netscape) menjadi `cookies.txt` dan simpan di dalam `sessionDir` (sejajar `session.db`).
- **Panggilan tersambung tapi layar/suara kosong:** pastikan server/hosting mengizinkan koneksi **UDP outbound**.
- **Video patah-patah:** periksa limit CPU server (disarankan minimal 2 vCPU untuk encoding H.264 real-time).

## Untuk Maintainer (Update Binary Rilis)
1. Build 3 arsitektur: `wa-vc-android-arm64`, `wa-vc-linux-amd64`, `wa-vc-linux-arm64`.
2. Buat Release baru di `https://github.com/mhfzzcc/vidcalls-bridge/releases` dengan tag `vX.Y.Z` (jangan centang *pre-release* agar `/releases/latest` selalu menemukannya), lalu lampirkan ketiga file tersebut.
3. Pastikan repositori bersifat **Public** agar auto-download saat `npm install` berjalan tanpa token.

## Lisensi
MIT
