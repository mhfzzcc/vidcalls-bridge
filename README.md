<div align="center">

# vidcalls-bridge

**Bridge JavaScript & TypeScript untuk Video Call & Telepon WhatsApp**  
Streaming **YouTube**, **URL langsung**, atau **file lokal** lewat engine Go (`meowcaller` + `hypermeow`) — tanpa `@roamhq/wrtc`, tanpa perlu install Go, dan tidak bentrok dengan bot **Baileys**.

[![Release](https://img.shields.io/badge/Release-v1.0.0-25D366?style=flat-square&logo=github)](https://github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933?style=flat-square&logo=node.js&logoColor=white)](#syarat-sistem)
[![Platform](https://img.shields.io/badge/Platform-Termux%20%7C%20Linux-2496ED?style=flat-square&logo=linux&logoColor=white)](#platform-didukung)
[![TypeScript](https://img.shields.io/badge/TypeScript-Types%20Included-3178C6?style=flat-square&logo=typescript&logoColor=white)](#contoh-typescript)
[![License](https://img.shields.io/badge/License-MIT-F59E0B?style=flat-square)](#lisensi)

[Fitur](#fitur-utama) · [Instalasi](#instalasi) · [Panduan Pemula](#panduan-pemula) · [Daftar Perintah](#daftar-perintah) · [Contoh Kode](#contoh-kode) · [Troubleshooting](#pemecahan-masalah)

</div>

---

<a id="fitur-utama"></a>
## Fitur Utama

* **Video Call & Telepon WA** — kirim panggilan video (`.vcall`) maupun suara biasa (`.tlpon`) dari judul/link YouTube, URL langsung, atau file lokal.
* **Pairing Langsung via Chat** — tautkan akun lewat command `.vcpair 628xxx` tanpa membuka console terpisah dan tanpa berebut input dengan Baileys.
* **Sistem Gerbang Kunci (`🔒` → `🔓`)** — semua fitur aksi (`cari`, `vcall`, `tlpon`, `hangup`) otomatis terkunci sampai WhatsApp tertaut, lalu terbuka otomatis tanpa restart bot.
* **Jalan Bersamaan dengan Baileys** — engine Go berjalan di background lewat pipe (`inheritStdio: false`) dengan folder sesi sendiri, port lokal otomatis, dan token keamanan internal.
* **Multi-Prefix & Type-Safe** — mendukung banyak prefix sekaligus (`#`, `.`, `!`, atau tanpa prefix) serta dilengkapi deklarasi TypeScript (`.d.ts`).

### Cara Kerja Singkat

```text
┌──────────────────────┐        ┌──────────────────────────┐
│   Bot WhatsApp JS    │        │    vidcalls-bridge       │
│  (Baileys / Console) │◄──────►│  (Port & Token Otomatis) │
│   Auth: ./session    │  API   └────────────┬─────────────┘
└──────────────────────┘  Lokal              │ Pipe (Anti Bentrok)
                                             ▼
                                ┌──────────────────────────┐
                                │   Engine Go (wa-vc-*)    │
                                │ Session: ./vidcalls-     │
                                │          session/        │
                                │   + ffmpeg  + yt-dlp     │
                                └──────────────────────────┘
```

> [!NOTE]
> Bot Baileys dan `vidcalls-bridge` **saling terpisah**. Keduanya bisa login ke nomor WhatsApp yang sama (sebagai 2 perangkat tertaut berbeda) maupun ke nomor yang berbeda.

---

<a id="platform-didukung"></a>
## Platform Didukung

Semua binary engine siap pakai tersedia di halaman Release:  
**[github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0](https://github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0)**

| Platform | Arsitektur | Nama File Binary |
| :--- | :--- | :--- |
| **Termux (Android)** | `arm64` | `wa-vc-android-arm64` |
| **Linux / VPS / Pterodactyl** | `x86_64` (`amd64`) | `wa-vc-linux-amd64` |
| **Linux / VPS / PRoot Ubuntu** | `arm64` | `wa-vc-linux-arm64` |

---

<a id="syarat-sistem"></a>
## Syarat Sistem

Pastikan 3 komponen ini sudah terpasang di perangkat atau server kamu:

* **Node.js** versi `18` atau lebih baru
* **ffmpeg** (dengan encoder `libx264` untuk video call)
* **yt-dlp** (untuk mencari & memutar media dari YouTube)

### Install Dependency — Termux (Android)
```bash
pkg update && pkg install -y nodejs ffmpeg python
pip install -U yt-dlp
```

### Install Dependency — Ubuntu / Debian VPS
```bash
sudo apt update && sudo apt install -y nodejs ffmpeg python3-pip
sudo pip3 install -U yt-dlp
```

> [!TIP]
> **Pengguna Panel Pterodactyl (tanpa akses root):**  
> Taruh file binary statis `ffmpeg` dan `yt-dlp` ke dalam folder `node_modules/vidcalls-bridge/bin/` atau ke folder custom yang kamu tentukan lewat opsi `binDir`.

---

<a id="instalasi"></a>
## Instalasi

Jalankan perintah ini di dalam folder project bot kamu:

```bash
npm install github:mhfzzcc/vidcalls-bridge
```

Saat instalasi selesai, script `postinstall.js` akan otomatis mengunduh binary yang sesuai perangkat kamu dari [Release v1.0.0](https://github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0) ke folder `node_modules/vidcalls-bridge/bin/`.

<details>
<summary><b>Binary tidak terunduh otomatis? / Cara install manual & Env Variable</b></summary>

<br>

Jika kamu memakai `--ignore-scripts` atau package manager yang mematikan `postinstall`, jalankan manual:

```bash
node node_modules/vidcalls-bridge/scripts/postinstall.js --force
```

Atau unduh manual binary sesuai platform dari [Release v1.0.0](https://github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0), taruh di folder sendiri (contoh `./vc-bin/`), beri izin eksekusi (`chmod +x ./vc-bin/wa-vc-*`), lalu arahkan lewat opsi `binDir`.

**Environment Variable Opsional (saat `npm install`):**

| Variable | Fungsi | Default |
| :--- | :--- | :--- |
| `VIDCALLS_REPO` | Override repositori GitHub Releases | `mhfzzcc/vidcalls-bridge` |
| `VIDCALLS_VERSION` | Pilih tag rilis tertentu (misal `v1.0.0`) | `latest` |
| `VIDCALLS_SKIP_DOWNLOAD` | Set `1` untuk melewati download otomatis | `-` |
| `VIDCALLS_FORCE_DOWNLOAD` | Set `1` untuk memaksa download ulang | `-` |

</details>

---

<a id="panduan-pemula"></a>
## Panduan Pemula (Step-by-Step)

Ikuti 5 langkah berurutan ini supaya langsung jalan tanpa bingung:

### Langkah 1 — Pisahkan Folder Sesi
Jangan pernah menyamakan folder sesi `vidcalls-bridge` dengan folder auth Baileys.

```text
bot-kamu/
├── session/             ← milik Baileys (jangan disentuh)
├── vidcalls-session/    ← milik vidcalls-bridge (otomatis dibuat)
├── media/               ← opsional: tempat file video/audio lokal
└── index.js
```

> [!IMPORTANT]
> Menggabungkan dua sesi ke folder yang sama bisa membuat sesi rusak atau bentrok. Biarkan `sessionDir` memakai folder terpisah seperti `./vidcalls-session`.

### Langkah 2 — Masukkan Nomor Owner di Kode Bot
Perintah `.vcpair`, `.vccancel`, dan `.vcunpair` **wajib dibatasi hanya untuk owner** agar orang lain di grup tidak bisa mengganti atau menghapus akun WA bot kamu.

"Khusus owner" **bukan** setting di dalam library `vidcalls-bridge`, melainkan daftar nomor milikmu sendiri di file bot:

```js
// Tulis nomor WA kamu tanpa +, spasi, atau tanda strip
const OWNER_LIST = ['6281234567890'];
```

> [!WARNING]
> Kalau kamu menyalin kode tanpa mengganti nomor di `OWNER_LIST` (atau lupa mengirim nilai `isOwner`), bot akan selalu membalas **`Khusus owner bot.`** — termasuk saat kamu mengetiknya sendiri.

### Langkah 3 — Pasang Kode Integrasi di Bot
Salin kode di bagian [Contoh Kode (JavaScript / Baileys)](#contoh-kode) ke dalam bot kamu.  
Jangan lupa panggil `vc.start()` saat bot menyala dan daftarkan `vc.stop()` saat bot dimatikan (`SIGINT` / `SIGTERM`).

### Langkah 4 — Pairing Langsung dari Chat WhatsApp
Setelah bot menyala (meski belum di-pairing, bot **tetap jalan normal** dan hanya mengunci fitur VC):

1. Kirim chat ke bot dari nomor owner:
   ```text
   .vcpair 6281234567890
   ```
   *(Format `081234567890` juga otomatis diubah ke `6281234567890`.)*
2. Tunggu sebentar hingga bot membalas **Pairing Code 8 digit** (contoh: `K9X2-M4P7`).
3. Di HP nomor yang mau ditautkan, buka:  
   **WhatsApp → Perangkat Tertaut → Tautkan Perangkat → Tautkan dengan nomor telepon**.
4. Masukkan kode 8 digit tersebut.
5. Begitu terhubung, bot mengirim notifikasi sukses dan semua fitur langsung berubah dari **`🔒`** ke **`🔓`** **tanpa perlu restart bot**.

> [!TIP]
> Mau ganti nomor WA yang tertaut? Kirim **`.vcpair 6289876543210 reset`**.  
> Mau membatalkan kode yang sedang menunggu? Kirim **`.vccancel`**.  
> Mau logout & mengunci ulang semua fitur? Kirim **`.vcunpair`**.

### Langkah 5 — Tes Status & Perintah Pertama
1. Kirim **`.vcstatus`** — pastikan status menunjukkan `TERHUBUNG • SIAP` serta `ffmpeg: OK | yt-dlp: OK`.
2. Kirim **`.cari tulus hati hati di jalan`** — untuk mengetes pencarian YouTube.
3. Kirim **`.vcall 6281234567890 tulus hati hati di jalan`** — untuk memulai video call, dan **`.hangup`** untuk mengakhirinya.

---

<a id="daftar-perintah"></a>
## Daftar Perintah

Semua perintah mendukung multi-prefix default (`#`, `.`, `!`).

| Perintah | Contoh | Akses | Sebelum Pairing | Fungsi |
| :--- | :--- | :--- | :---: | :--- |
| `vcstatus` / `vcmenu` | `.vcstatus` | Semua | Terbuka | Cek status koneksi, akun WA, dependency & menu |
| `vcpair <nomor>` | `.vcpair 6281234567890` | **Owner** | Terbuka | Meminta kode pairing lewat chat (tambah `reset` untuk ganti akun) |
| `vccancel` | `.vccancel` | **Owner** | Terbuka | Membatalkan proses pairing yang sedang menunggu |
| `vcunpair` | `.vcunpair` | **Owner** | Terbuka | Menghapus `session.db` & mengunci ulang fitur |
| `cari <judul>` | `.cari and i hope` | Semua | 🔒 Terkunci | Mencari daftar video di YouTube |
| `vcall <nomor> <sumber>` | `.vcall 62812xxx and i hope` | Semua | 🔒 Terkunci | Memulai **video call** |
| `tlpon <nomor> <sumber>` | `.tlpon 62812xxx ./lagu.mp3` | Semua | 🔒 Terkunci | Memulai **telepon suara** |
| `hangup` | `.hangup` | Semua | 🔒 Terkunci | Mengakhiri panggilan yang sedang aktif |

### 3 Sumber Media yang Bisa Dipakai (`vcall` & `tlpon`)

| Jenis Sumber | Contoh Input | Keterangan |
| :--- | :--- | :--- |
| **YouTube (Judul / Link)** | `.vcall 628xxx monokrom` atau link `youtu.be/...` | Butuh `yt-dlp` & `ffmpeg` |
| **URL Media Langsung** | `.tlpon 628xxx https://site.com/audio.mp3` | Link langsung berawalan `http://` / `https://` |
| **File Lokal** | `.vcall 628xxx ./media/video.mp4` | Dibatasi ke `mediaDir` jika opsi tersebut diisi |

---

<a id="contoh-kode"></a>
## Contoh Kode

### JavaScript (Baileys — Siap Pakai)

```js
const path = require('path');
const VidCallsBridge = require('vidcalls-bridge');
const { looksLikeLocalPath, isHttpUrl, isYouTubeUrl } = VidCallsBridge;

// 1. Daftar nomor WA owner (tanpa +, spasi, atau strip)
const OWNER_LIST = ['6281234567890'];

// 2. Inisialisasi bridge (folder sesi terpisah dari auth Baileys)
const vc = new VidCallsBridge({
  sessionDir: path.join(__dirname, 'vidcalls-session'),
  mediaDir: path.join(__dirname, 'media'), // opsional: batasi akses file lokal
  prefix: ['#', '.', '!'],
  // pairLog: true, // aktifkan hanya saat debugging output binary Go
});

// 3. Jalankan non-blocking saat bot start (tidak bentrok dengan console Baileys)
vc.start()
  .then(() => console.log('[vidcalls-bridge] siap'))
  .catch((err) => console.error('[vidcalls-bridge] gagal start:', err.message));

// 4. Matikan engine dengan rapi saat bot dihentikan
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    vc.stop();
    process.exit(0);
  });
}

// Helper: cek apakah pengirim pesan termasuk owner
function isOwnerMsg(msg) {
  if (!msg?.key) return false;
  if (msg.key.fromMe) return true; // pesan dari nomor bot sendiri
  const sender = msg.key.participant || msg.key.remoteJid || '';
  const digits = sender.split('@')[0].split(':')[0].replace(/\D/g, '');
  return OWNER_LIST.includes(digits);
}

// Helper: ambil teks pesan dari berbagai tipe pesan Baileys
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

// 5. Panggil fungsi ini di dalam event sock.ev.on('messages.upsert', ...)
async function handleVcCommand(sock, msg) {
  const jid = msg?.key?.remoteJid;
  if (!jid) return;

  const rawText = getMessageText(msg);
  const parsed = vc.parseCommand(rawText);
  if (!parsed) return;

  const { cmd, args, text, prefix } = parsed;
  const reply = (content) => sock.sendMessage(jid, { text: content }, { quoted: msg });

  // Menu & Cek Status
  if (cmd === 'vcmenu' || cmd === 'vcstatus') {
    const menu = await vc.buildMenu(prefix);
    return reply(menu);
  }

  // Pairing via Chat (khusus owner)
  if (cmd === 'vcpair') {
    if (!isOwnerMsg(msg)) return reply('Khusus owner bot.');

    const phone = args[0];
    const reset = args.includes('reset') || args.includes('--reset');
    await reply('Meminta kode pairing...');

    const res = await vc.pair(phone, {
      reset,
      prefix,
      onPaired: ({ phone: linked }) => {
        sock.sendMessage(jid, {
          text: `✅ *VIDCALLS-BRIDGE* terhubung ke +${linked}.\nSemua fitur sudah terbuka 🔓`,
        });
      },
      onPairFailed: ({ message }) => {
        sock.sendMessage(jid, {
          text: `⚠️ Pairing gagal: ${message}`,
        });
      },
    });

    if (!res.ok && res.log_tail?.length) {
      console.log('[vcpair log_tail]', res.log_tail);
    }
    return reply(res.formatted || res.message);
  }

  // Batalkan Pairing (khusus owner)
  if (cmd === 'vccancel') {
    if (!isOwnerMsg(msg)) return reply('Khusus owner bot.');
    const res = await vc.cancelPair();
    return reply(res.message);
  }

  // Hapus Sesi & Kunci Ulang (khusus owner)
  if (cmd === 'vcunpair') {
    if (!isOwnerMsg(msg)) return reply('Khusus owner bot.');
    const res = await vc.unpair();
    return reply(res.formatted || res.message);
  }

  // Cari YouTube
  if (cmd === 'cari') {
    const res = await vc.search(text, { prefix });
    if (!res.ok) return reply(res.formatted || res.message);

    const list = res.items
      .map((it) => `${it.index}. *${it.title}*\n   ${it.channel} • ${it.duration}\n   ${it.url}`)
      .join('\n\n');
    return reply(list || 'Tidak ada hasil ditemukan.');
  }

  // Video Call & Telepon Suara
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
    return reply(`${label} dimulai ke +${res.target}\n*Media:* ${res.title || res.label || source}`);
  }

  // Akhiri Panggilan
  if (cmd === 'hangup') {
    const res = await vc.hangup({ prefix });
    if (!res.ok) return reply(res.formatted || res.message);
    return reply(res.stopped ? 'Panggilan dihentikan.' : 'Tidak ada panggilan aktif.');
  }
}

// Contoh pemasangan di listener Baileys:
// sock.ev.on('messages.upsert', async ({ messages }) => {
//   const msg = messages?.[0];
//   if (!msg?.message) return;
//   await handleVcCommand(sock, msg);
// });
```

<a id="contoh-typescript"></a>
<details>
<summary><b>Contoh TypeScript</b></summary>

<br>

```ts
import path from 'path';
import VidCallsBridge, { formatVcNotice } from 'vidcalls-bridge';

const vc = new VidCallsBridge({
  sessionDir: path.join(__dirname, 'vidcalls-session'),
  prefix: ['#', '.', '!'],
});

await vc.start();

// Pairing via chat/kode (owner)
const pairRes = await vc.pair('6281234567890', {
  onPaired: ({ phone }) => console.log(`Terhubung ke +${phone}`),
  onPairFailed: ({ message }) => console.warn(`Gagal pairing: ${message}`),
});
console.log(pairRes.formatted || pairRes.message);

// Cari & Video Call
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

</details>

<details>
<summary><b>Pairing Alternatif via Terminal (Opsional)</b></summary>

<br>

Jika kamu tetap ingin menautkan akun lewat terminal terpisah (di luar bot):

```bash
# Pairing baru
npx vidcalls-pair --session ./vidcalls-session

# Hapus sesi lama & pairing ulang
npx vidcalls-pair --session ./vidcalls-session --reset
```

</details>

---

## Opsi Konfigurasi

Semua opsi bersifat **opsional** — `new VidCallsBridge()` sudah berjalan dengan nilai default yang aman untuk bot Baileys.

| Opsi | Default | Keterangan |
| :--- | :--- | :--- |
| `sessionDir` | `./vidcalls-session` | Folder penyimpanan `session.db` & `cookies.txt` |
| `binDir` | `<package>/bin` | Lokasi binary `wa-vc-*` (dan opsional `ffmpeg`/`yt-dlp`) |
| `mediaDir` | `null` | Batasi akses file lokal hanya di dalam folder ini |
| `prefix` / `prefixes` | `['#', '.', '!']` | Daftar prefix (tambahkan `''` untuk mengizinkan tanpa prefix) |
| `inheritStdio` | `false` | Biarkan `false` agar tidak bentrok dengan console bot |
| `pairLog` | `false` | Cetak output mentah binary Go ke console saat `pair()` |
| `checkDeps` | `true` | Cek ketersediaan `ffmpeg` & `yt-dlp` saat `start()` |
| `allowUnpairedStart` | `false` | Paksa jalankan binary Go meski `session.db` belum ada |
| `strictStart` | `false` | Lempar error saat `start()` timeout (default: bot tetap hidup) |
| `timeoutMs` | `6000` | Timeout request status & `hangup` (ms) |
| `longTimeoutMs` | `20000` | Timeout request `search` & `call` (ms) |
| `startTimeoutMs` | `20000` | Batas waktu menunggu engine siap saat `start()` (ms) |
| `pairTimeoutMs` | `30000` | Batas waktu menunggu kode pairing muncul (ms) |
| `pairFallbackMs` | `6000` | Jeda sebelum fallback kirim nomor jika prompt tak terdeteksi (ms) |
| `pairWaitTimeoutMs` | `180000` | Batas waktu menunggu kode dimasukkan di WhatsApp (ms) |
| `onPaired` | `null` | Callback global saat pairing selesai `({ phone, jid })` |
| `onPairFailed` | `null` | Callback global saat pairing gagal `({ phone, reason, message })` |

---

## Referensi Method & Helper

<details>
<summary><b>Lihat daftar lengkap method instance & helper export</b></summary>

<br>

### Method Instance (`VidCallsBridge`)

| Method | Fungsi |
| :--- | :--- |
| `start()` | Menjalankan engine Go dengan port & token otomatis (aman dipanggil saat belum pairing) |
| `stop()` | Menghentikan proses engine Go & proses pairing yang sedang aktif |
| `pair(phone, opts)` / `requestPairingCode()` | Meminta kode pairing 8 digit via pipe & auto-unlock saat tertaut |
| `cancelPair()` | Membatalkan proses pairing yang sedang berjalan |
| `unpair()` / `resetSession()` | Menghapus `session.db` dan mengunci ulang semua fitur |
| `getPairingState()` | Membaca state pairing (`idle`, `requesting`, `waiting`, `paired`, `failed`) |
| `checkStatus()` / `status()` | Cek status binary, dependency, pairing, koneksi, dan panggilan aktif |
| `ensureReady(options)` | Guard kesiapan engine (mengembalikan `{ ready, status, text }`) |
| `buildMenu(usedPrefix)` | Membuat kartu menu siap kirim dengan indikator `🔒` / `🔓` |
| `parseCommand(text)` | Memecah pesan sesuai multi-prefix (`prefix`, `cmd`, `args`, `text`, `raw`) |
| `search(query, options)` | Mencari video YouTube (terkunci sampai pairing selesai) |
| `call(options)` | Memulai panggilan (`type: 'video' \| 'audio'`) dari `path`, `video_url`/`audio_url`, atau `query` |
| `videoCall(options)` | Shortcut `call({ ...options, type: 'video' })` |
| `voiceCall(options)` | Shortcut `call({ ...options, type: 'audio' })` |
| `hangup(options)` | Mengakhiri panggilan yang sedang berjalan |

### Export Helper Tambahan
`formatVcNotice` · `normalizePrefixes` · `normalizeCallType` · `normalizePhone` · `looksLikeLocalPath` · `isHttpUrl` · `isYouTubeUrl` · `parseCommand`

</details>

---

<a id="pemecahan-masalah"></a>
## Pemecahan Masalah (Troubleshooting)

| Gejala / Error | Penyebab | Solusi |
| :--- | :--- | :--- |
| **`Khusus owner bot.`** | Nomor pengirim belum ada di `OWNER_LIST` atau ID pengirim berupa `@lid` | Pastikan nomor sudah ditulis `628xxx` di `OWNER_LIST`. Pada Baileys terbaru, cek ID asli pengirim via `console.log(msg.key.participant \|\| msg.key.remoteJid)` |
| **Ketik `.vcpair` tidak ada respon** | Handler belum terpasang di `messages.upsert` atau prefix berbeda | Pastikan `handleVcCommand` dipanggil dan prefix yang diketik ada di opsi `prefix` |
| **`PAIR_FAILED` / kode tidak muncul** | Proses binary Go lama nyangkut, format nomor salah, atau prompt Go berbeda | Jalankan `pkill -f wa-vc`, cek format nomor (`628xxx`), lalu aktifkan `pairLog: true` & cek isi `res.log_tail` di console |
| **`BINARY_MISSING`** | File binary belum terunduh saat install | Jalankan `node node_modules/vidcalls-bridge/scripts/postinstall.js --force` atau unduh manual dari [Release v1.0.0](https://github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0) |
| **`MISSING DEPS`** | `ffmpeg` atau `yt-dlp` belum terpasang / tidak terbaca di `PATH` | Install dependency sesuai platform atau taruh binary-nya di `binDir` |
| **`YT_BLOCKED`** | IP VPS/panel diblokir sementara oleh YouTube | Ekspor cookies YouTube (format Netscape) menjadi `cookies.txt` dan simpan di dalam `sessionDir` |
| **Tersambung tapi gambar/suara kosong** | Server memblokir trafik media | Pastikan hosting/VPS mengizinkan koneksi **UDP outbound** |
| **Video patah-patah / lag** | Kapasitas CPU server kurang | Disarankan minimal **2 vCPU** untuk encoding H.264 real-time |

---

## Update Package ke Versi Terbaru

Jika ada pembaruan di GitHub, jalankan perintah ini di folder bot kamu lalu restart:

```bash
rm -rf node_modules/vidcalls-bridge
npm install github:mhfzzcc/vidcalls-bridge
```

<details>
<summary><b>Catatan untuk Maintainer (Membuat Rilis Binary Baru)</b></summary>

<br>

1. Build 3 arsitektur binary: `wa-vc-android-arm64`, `wa-vc-linux-amd64`, dan `wa-vc-linux-arm64`.
2. Buat Release baru di `https://github.com/mhfzzcc/vidcalls-bridge/releases` dengan tag `vX.Y.Z` (jangan centang *pre-release* agar endpoint `/releases/latest` selalu menemukannya).
3. Lampirkan ketiga file binary tersebut dan pastikan repositori bersifat **Public** agar auto-download saat `npm install` berjalan tanpa token.

</details>

---

<a id="lisensi"></a>
<div align="center">

Dilisensikan di bawah **MIT License**  
[Releases v1.0.0](https://github.com/mhfzzcc/vidcalls-bridge/releases/tag/v1.0.0) · [Laporkan Bug](https://github.com/mhfzzcc/vidcalls-bridge/issues)

</div>
