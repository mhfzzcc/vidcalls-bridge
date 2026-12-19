# wa-bridge (`vidcalls-bridge`)

Bridge JavaScript/TypeScript untuk menjalankan **Video Call & Telepon WhatsApp** (streaming YouTube, URL langsung, atau file lokal) menggunakan engine Go (`meowcaller` + `hypermeow`) tanpa `@roamhq/wrtc` dan tanpa perlu install Go.

Port lokal dan token autentikasi dikelola otomatis oleh `VidCallsBridge`, dan binary engine otomatis diunduh dari **GitHub Releases** sesuai perangkat saat `npm install` dijalankan.

## Platform yang Didukung
| Platform | Binary |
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

Saat proses install selesai, `scripts/postinstall.js` otomatis mengunduh binary yang sesuai dari [GitHub Releases](https://github.com/mhfzzcc/vidcalls-bridge/releases) ke folder `node_modules/vidcalls-bridge/bin/`.

### Jika Binary Belum Terunduh Otomatis
Jika memakai `--ignore-scripts` atau package manager yang mematikan script `postinstall`, jalankan manual:

```bash
node node_modules/vidcalls-bridge/scripts/postinstall.js --force
```

Atau unduh binary sesuai perangkat dari [halaman Releases]([[https://github.com/mhfzzcc/vidcalls-bridge/releases](https://github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0)](https://github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0)), simpan di folder sendiri (misal `./vc-bin/`), jalankan `chmod +x`, lalu arahkan lewat opsi `binDir`.

### Environment Variable Opsional (Saat Install)
| Variable | Fungsi | Default |
| :--- | :--- | :--- |
| `VIDCALLS_REPO` | Override repo GitHub Releases | `mhfzzcc/vidcalls-bridge` |
| `VIDCALLS_VERSION` | Pilih tag rilis tertentu (misal `v1.0.0`) | `latest` |
| `VIDCALLS_SKIP_DOWNLOAD` | Set `1` untuk melewati auto-download | - |
| `VIDCALLS_FORCE_DOWNLOAD` | Set `1` untuk paksa unduh ulang | - |

## Cara Pakai (JavaScript / Baileys)

```js
const path = require('path');
const VidCallsBridge = require('vidcalls-bridge');
const { looksLikeLocalPath, isHttpUrl, isYouTubeUrl } = VidCallsBridge;

const vc = new VidCallsBridge({
  sessionDir: path.join(__dirname, 'vidcalls-session'),
  mediaDir: path.join(__dirname, 'media'), // opsional: batasi akses file lokal
  prefix: ['#', '.', '!'],
});

// 1. Jalankan engine Go saat bot startup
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
async function handleMessage(sock, jid, rawText) {
  const parsed = vc.parseCommand(rawText);
  if (!parsed) return;

  const { cmd, args, text, prefix } = parsed;

  if (cmd === 'vcmenu' || cmd === 'vcstatus') {
    const menu = await vc.buildMenu(prefix);
    return sock.sendMessage(jid, { text: menu });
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
| `inheritStdio` | `true` | Tampilkan log & input Pairing Code di console yang sama |
| `checkDeps` | `true` | Cek keberadaan `ffmpeg` dan `yt-dlp` saat `start()` |
| `timeoutMs` | `6000` | Timeout request status & hangup (ms) |
| `longTimeoutMs` | `20000` | Timeout request search & call (ms) |

## Referensi Method & Helper

### Method Instance (`VidCallsBridge`)
| Method | Fungsi |
| :--- | :--- |
| `vc.start()` | Memilih port lokal kosong, menjalankan engine Go, dan menunggu `/health` siap |
| `vc.stop()` | Menghentikan proses engine Go |
| `vc.checkStatus()` / `vc.status()` | Cek status binary, dependency (`ffmpeg`/`yt-dlp`), pairing, koneksi, dan panggilan aktif |
| `vc.ensureReady(options)` | Guard kesiapan engine (mengembalikan `{ ready, status, text }`) |
| `vc.buildMenu(usedPrefix)` | Membuat teks menu status & daftar perintah siap kirim ke WhatsApp |
| `vc.parseCommand(text)` | Memecah pesan masuk sesuai multi-prefix (`prefix`, `cmd`, `args`, `text`, `raw`) |
| `vc.search(query, options)` | Cari video YouTube lewat engine lokal |
| `vc.call(options)` | Mulai panggilan (`type: 'video' | 'audio'`) dari `path`, `video_url`/`audio_url`, atau `query` |
| `vc.videoCall(options)` | Shortcut `call({ ...options, type: 'video' })` |
| `vc.voiceCall(options)` | Shortcut `call({ ...options, type: 'audio' })` |
| `vc.hangup(options)` | Mengakhiri panggilan yang sedang aktif |

### Export Helper Tambahan
- `formatVcNotice(code, detail, prefix)`
- `normalizePrefixes(input)`
- `normalizeCallType(input)`
- `looksLikeLocalPath(input)`
- `isHttpUrl(input)`
- `isYouTubeUrl(input)`
- `parseCommand(text, inputPrefixes)`

## Catatan Pairing Pertama
Saat engine dijalankan pertama kali tanpa `session.db` di `sessionDir`:
- Engine Go meminta nomor WhatsApp untuk **Pairing Code 8 digit** di console.
- Jika bot Baileys kamu juga meminta pairing di console yang sama, jalankan engine sekali di terminal terpisah agar input nomor tidak bentrok.

## Masalah Umum
- **`BINARY_MISSING`:** jalankan `node node_modules/vidcalls-bridge/scripts/postinstall.js --force`, atau unduh binary manual dari halaman Releases ke `binDir`.
- **IP VPS/panel kena blokir YouTube (`YT_BLOCKED`):** ekspor cookies YouTube (format Netscape) menjadi `cookies.txt` dan simpan di dalam `sessionDir` (sejajar `session.db`).
- **Panggilan tersambung tapi layar/suara kosong:** pastikan server/hosting mengizinkan koneksi **UDP outbound**.
- **Video patah-patah:** periksa limit CPU server (disarankan minimal 2 vCPU untuk encoding H.264 real-time).

## Untuk Maintainer (Update Binary Rilis)
1. Build 3 arsitektur: `wa-vc-android-arm64`, `wa-vc-linux-amd64`, `wa-vc-linux-arm64`.
2. Buat Release baru di `[https://github.com/mhfzzcc/vidcalls-bridge/releases](https://github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0)` dengan tag `v1.0.o`, lalu lampirkan ketiga file tersebut.
3. Pastikan repositori bersifat **Public** agar auto-download saat `npm install` berjalan tanpa token.

## Lisensi
MIT
