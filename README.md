# vidcalls-bridge

Client JavaScript/TypeScript dan backend HTTP multi-session Go untuk fitur **Video Call WhatsApp + streaming YouTube** dengan deteksi status lengkap, **API Key opsional** (tanpa key = **5× call/jam**), dan perlindungan sesi otomatis menggunakan `session_token`.

## Fitur
- Deteksi status lengkap di setiap perintah (`NOT_PAIRED`, `PAIRING_PENDING`, `LOGGED_OUT`, `RECONNECTING`, `SERVER_OFFLINE`, `SERVER_TIMEOUT`, `INVALID_KEY`, `SESSION_FORBIDDEN`, `CALL_ACTIVE`, `SERVER_BUSY`, `RATE_LIMITED`, `MISSING_DEPS`, `YT_BLOCKED`).
- Tampilan menu status real-time (`#vcmenu` / `#vcstatus`).
- **API Key opsional:** kosongkan untuk mode gratis (**5× call/jam**), isi key valid untuk akses tanpa batas.
- Otomatis mengunci sesi bot dengan `session_token` setelah pairing agar sesi tidak bisa dipakai/di-logout orang lain.
- Siap dipakai di **JavaScript (CommonJS)** dan **TypeScript** (`.d.ts`).

## Struktur Repo
```text
vidcalls-bridge/
├── src/                      # Client module JS/TS (dipasang lewat npm)
├── examples/baileys-handler.js
└── server/                   # Backend HTTP Go multi-session (Pterodactyl / VPS)
```

## Pemasangan Client (Bot JS/TS)
```bash
npm install github:USERNAME/vidcalls-bridge
```

> Syarat: Node.js `>= 18`.

## Contoh Pemakaian (JavaScript)
```js
const { VidCallsClient } = require('vidcalls-bridge');

const vc = new VidCallsClient({
  baseUrl: 'http://ALAMAT_SERVER:25577',
  // apiKey: 'KEY_OPSIONAL',       // Kosongkan untuk mode gratis 5x call/jam
  sessionId: 'bot_budi',           // Unik per bot
  prefix: '#',
  onSessionToken: (token) => {
    // Simpan token ke file agar sesi tetap terkunci & terbaca saat bot restart
    console.log('Session token diperbarui:', token ? 'saved' : 'cleared');
  },
});

// Menu status lengkap
const menu = await vc.buildMenu();

// Pairing pertama kali (khusus owner bot)
const pair = await vc.requestPairing('6281234567890');

// Memulai video call (otomatis cek status pairing, server, slot, dan kuota)
const res = await vc.call({ target: '628567897721', query: 'judul atau link youtube' });
if (!res.ok) {
  console.log(res.formatted);
}
```

Contoh tampilan saat bot belum ditautkan:
```text
╭───〔 *VIDCALLS-BRIDGE* 〕
│ *STATUS:* NOT FOUND
│ *INFO:* WhatsApp belum ditautkan
│ *SOLUSI:* Ketik *#vcpair <nomor>* untuk pairing
╰────────────────────────
```

Lihat integrasi lengkap command `#vcmenu`, `#vcpair`, `#cari`, `#vidcall`, `#hangup`, dan `#vclogout` di `examples/baileys-handler.js`.

## Pemakaian TypeScript
```ts
import { VidCallsClient } from 'vidcalls-bridge';

const vc = new VidCallsClient({
  baseUrl: 'http://ALAMAT_SERVER:25577',
  sessionId: 'bot_ts',
});

const status = await vc.checkStatus();
console.log(status.code, status.quota);
```

## Kode Status yang Dideteksi
| Kode | Arti |
| :--- | :--- |
| `READY` | Sesi tersambung dan siap digunakan |
| `NOT_PAIRED` | WhatsApp belum ditautkan |
| `PAIRING_PENDING` | Menunggu kode pairing dimasukkan di HP |
| `LOGGED_OUT` | Sesi berakhir / dicabut dari Perangkat Taut |
| `RECONNECTING` | Koneksi WA di server sedang menyambung ulang |
| `SERVER_OFFLINE` | Server tidak dapat dijangkau |
| `SERVER_TIMEOUT` | Server melewati batas waktu respons |
| `INVALID_KEY` | Header `X-API-Key` diisi tetapi tidak valid |
| `SESSION_FORBIDDEN` | `session_token` tidak cocok dengan pemilik sesi |
| `CALL_ACTIVE` | Sesi masih memiliki video call yang berjalan |
| `SERVER_BUSY` | Slot video call serentak server penuh |
| `RATE_LIMITED` | Kuota gratis 5× call/jam habis |
| `MISSING_DEPS` | `ffmpeg` atau `yt-dlp` belum tersedia di server |
| `YT_BLOCKED` | `yt-dlp` gagal mengambil stream YouTube |
| `NOT_IMPLEMENTED` | `server/adapter.go` belum disambungkan ke engine `wa-vc-bot` |

## Endpoint Backend (`server/`)
| Method | Path | Keterangan |
| :--- | :--- | :--- |
| `GET` | `/health` | Cek server hidup, slot, dan ketersediaan `ffmpeg`/`yt-dlp` |
| `GET` | `/api/session/status?session=<id>` | Status sesi lengkap + kuota |
| `POST` | `/api/session/pair` | Request pairing code (`{ session, phone }`), mengembalikan `session_token` |
| `POST` | `/api/session/logout` | Lepas sesi WA |
| `GET` | `/api/search?q=<judul>` | Pencarian YouTube (tidak memotong kuota call) |
| `POST` | `/api/call` | Mulai VC (`{ session, target, query/video_url }`) |
| `POST` | `/api/hangup` | Akhiri VC aktif |

### Environment Variable Server
| Variable | Default | Keterangan |
| :--- | :--- | :--- |
| `API_ADDR` | `0.0.0.0:${SERVER_PORT}` / `0.0.0.0:8787` | Alamat bind HTTP server |
| `SESSIONS_DIR` | `sessions` | Folder penyimpanan `meta.json` dan `<session>.db` |
| `MAX_ACTIVE_CALLS` | `3` | Batas VC aktif serentak di server |
| `FREE_CALLS_PER_HOUR` | `5` | Batas `/api/call` per jam tanpa API key (per JID) |
| `IP_FALLBACK_CALLS_PER_HOUR` | `15` | Batas cadangan per IP per jam untuk mencegah spam ganti session |
| `API_KEY` / `API_KEYS` | *(kosong)* | Opsional. Pisahkan dengan koma, atau simpan per baris di `api_keys.txt` |

### Build & Deploy Server di Pterodactyl
1. Sambungkan implementasi `MediaAdapter` di `server/adapter.go` ke engine `wa-vc-bot` (`hypermeow` + `meowcaller` + `yt-dlp` + `ffmpeg`).
2. Cross-compile binary Linux dari Termux/PC:
   ```bash
   cd server
   CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -ldflags="-s -w" -o vidcalls-server-linux-amd64 .
   ```
3. Upload `vidcalls-server-linux-amd64`, `server/index.js`, serta binary statis `bin/ffmpeg` & `bin/yt-dlp` ke panel Pterodactyl (Egg Node.js).
4. Jika IP datacenter terkena verifikasi bot YouTube, tambahkan `cookies.txt` (format Netscape).

## Catatan Keamanan
- Jangan commit `sessions/`, `*.db`, `api_keys.txt`, `cookies.txt`, atau `vc-token.json` ke GitHub.
- Alamat panel Pterodactyl langsung biasanya masih **HTTP** tanpa TLS; bila dibuka ke publik dengan API key, disarankan menaruhnya di belakang **HTTPS** (misalnya domain/reverse proxy atau Cloudflare Tunnel).
- Gunakan **nomor WhatsApp khusus bot**, bukan nomor utama pribadi.

## Lisensi
MIT
