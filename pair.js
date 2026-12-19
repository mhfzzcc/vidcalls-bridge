#!/usr/bin/env node
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

function resolveLocalPath(rawPath) {
  const input = String(rawPath || '').trim();
  if (!input) return '';
  if (input === '~') return os.homedir();
  if (input.startsWith('~/')) return path.join(os.homedir(), input.slice(2));
  return path.resolve(input);
}

function getBinaryName() {
  const isTermux =
    process.platform === 'android' ||
    Boolean(process.env.PREFIX && process.env.PREFIX.includes('com.termux'));

  if (isTermux) return 'wa-vc-android-arm64';
  if (process.platform === 'linux' && process.arch === 'arm64') return 'wa-vc-linux-arm64';
  if (process.platform === 'linux' && process.arch === 'x64') return 'wa-vc-linux-amd64';
  return null;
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

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Opsi ${flag} membutuhkan path folder.`);
  }
  return resolveLocalPath(value);
}

function parseArgs(argv) {
  const opts = {
    sessionDir: path.join(process.cwd(), 'vidcalls-session'),
    binDir: path.join(__dirname, 'bin'),
    reset: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--reset') {
      opts.reset = true;
    } else if (arg === '--session' || arg === '--session-dir') {
      opts.sessionDir = requireValue(arg, argv[++i]);
    } else if (arg.startsWith('--session=')) {
      opts.sessionDir = requireValue('--session', arg.slice('--session='.length));
    } else if (arg.startsWith('--session-dir=')) {
      opts.sessionDir = requireValue('--session-dir', arg.slice('--session-dir='.length));
    } else if (arg === '--bin-dir') {
      opts.binDir = requireValue(arg, argv[++i]);
    } else if (arg.startsWith('--bin-dir=')) {
      opts.binDir = requireValue('--bin-dir', arg.slice('--bin-dir='.length));
    }
  }

  return opts;
}

function printHelp() {
  console.log(`Pemakaian:
  npx vidcalls-pair [opsi]
  node node_modules/vidcalls-bridge/pair.js [opsi]

Opsi:
  --session <folder>   Folder penyimpanan session.db (default: ./vidcalls-session)
  --bin-dir <folder>   Folder lokasi binary wa-vc-* (default: <package>/bin)
  --reset              Hapus session.db lama sebelum pairing ulang
  -h, --help           Tampilkan bantuan ini`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const binName = getBinaryName();
  if (!binName) {
    console.error(
      `[vidcalls-bridge] Platform belum didukung: ${process.platform}/${process.arch}`
    );
    process.exit(1);
  }

  const binPath = path.join(opts.binDir, binName);
  if (!fs.existsSync(binPath)) {
    const postinstallPath = path.join(__dirname, 'scripts', 'postinstall.js');
    console.error(`[vidcalls-bridge] Binary tidak ditemukan: ${binPath}`);
    console.error(`Jalankan: node "${postinstallPath}" --force`);
    console.error('Atau unduh manual dari https://github.com/mhfzzcc/vidcalls-bridge/releases');
    process.exit(1);
  }

  try {
    fs.chmodSync(binPath, 0o755);
  } catch {}

  fs.mkdirSync(opts.sessionDir, { recursive: true });

  const sessionFiles = ['session.db', 'session.db-wal', 'session.db-shm'];
  if (opts.reset) {
    for (const file of sessionFiles) {
      const target = path.join(opts.sessionDir, file);
      if (fs.existsSync(target)) fs.unlinkSync(target);
    }
    console.log('[vidcalls-bridge] Session lama dihapus.');
  } else if (fs.existsSync(path.join(opts.sessionDir, 'session.db'))) {
    console.log(`[vidcalls-bridge] Catatan: session.db sudah ada di ${opts.sessionDir}.`);
    console.log('[vidcalls-bridge] Tambahkan --reset jika ingin pairing ulang dengan nomor baru.');
  }

  const host = '127.0.0.1';
  const port = await getFreePort(host);
  const token = crypto.randomBytes(16).toString('hex');
  const envPath = `${opts.binDir}${path.delimiter}${process.env.PATH || ''}`;

  console.log(`[vidcalls-bridge] Binary  : ${binPath}`);
  console.log(`[vidcalls-bridge] Session : ${opts.sessionDir}`);
  console.log(
    '[vidcalls-bridge] Masukkan nomor WA (format 628xxx) jika diminta, lalu tautkan kode di WhatsApp.'
  );
  console.log(
    '[vidcalls-bridge] Setelah status terhubung & session.db terbuat, tekan Ctrl+C lalu jalankan bot.\n'
  );

  const proc = spawn(binPath, [], {
    cwd: opts.sessionDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      PATH: envPath,
      API_ADDR: `${host}:${port}`,
      API_KEY: token,
    },
  });

  process.on('SIGTERM', () => {
    if (proc.exitCode === null && !proc.killed) {
      try {
        proc.kill('SIGTERM');
      } catch {}
    }
  });

  proc.on('error', (err) => {
    console.error(`[vidcalls-bridge] Gagal menjalankan engine: ${err.message}`);
    process.exit(1);
  });

  proc.on('exit', (code) => {
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error(`[vidcalls-bridge] Error: ${err.message}`);
  process.exit(1);
});
