const fs = require('fs');
const path = require('path');

const REPO = process.env.VIDCALLS_REPO || 'mhfzzcc/vidcalls-bridge';
const VERSION = process.env.VIDCALLS_VERSION || 'latest';
const FORCE =
  process.argv.includes('--force') || process.env.VIDCALLS_FORCE_DOWNLOAD === '1';

function getBinaryName() {
  const isTermux =
    process.platform === 'android' ||
    Boolean(process.env.PREFIX && process.env.PREFIX.includes('com.termux'));

  if (isTermux) return 'wa-vc-android-arm64';
  if (process.platform === 'linux' && process.arch === 'arm64') return 'wa-vc-linux-arm64';
  if (process.platform === 'linux' && process.arch === 'x64') return 'wa-vc-linux-amd64';
  return null;
}

function getDownloadUrl(binName) {
  if (VERSION === 'latest') {
    return `https://github.com/${REPO}/releases/latest/download/${binName}`;
  }
  const tag = VERSION.startsWith('v') ? VERSION : `v${VERSION}`;
  return `https://github.com/${REPO}/releases/download/${tag}/${binName}`;
}

async function main() {
  if (process.env.VIDCALLS_SKIP_DOWNLOAD === '1') {
    console.log('[vidcalls-bridge] Skip download binary (VIDCALLS_SKIP_DOWNLOAD=1).');
    return;
  }

  const binName = getBinaryName();
  if (!binName) {
    console.warn(
      `[vidcalls-bridge] Platform belum didukung otomatis (${process.platform}/${process.arch}). ` +
        'Didukung: Termux (android-arm64), Linux (x64 & arm64).'
    );
    return;
  }

  const binDir = path.join(__dirname, '..', 'bin');
  const dest = path.join(binDir, binName);

  if (!FORCE && fs.existsSync(dest) && fs.statSync(dest).size > 0) {
    try {
      fs.chmodSync(dest, 0o755);
    } catch {}
    console.log(`[vidcalls-bridge] Binary sudah tersedia: ${binName}`);
    return;
  }

  fs.mkdirSync(binDir, { recursive: true });
  const url = getDownloadUrl(binName);
  console.log(`[vidcalls-bridge] Mengunduh ${binName} dari ${url} ...`);

  const fetchOpts = { redirect: 'follow' };
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    fetchOpts.signal = AbortSignal.timeout(120000);
  }

  const res = await fetch(url, fetchOpts);
  if (!res.ok) {
    const hint =
      res.status === 404
        ? 'Pastikan Release sudah di-publish (bukan Draft/Pre-release), nama aset sesuai, dan repo Public.'
        : 'Periksa koneksi internet server lalu coba ulang.';
    throw new Error(`HTTP ${res.status} ${res.statusText}. ${hint}`);
  }

  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length === 0) {
    throw new Error('File yang diunduh kosong (0 byte).');
  }

  const tmpDest = `${dest}.tmp`;
  try {
    fs.writeFileSync(tmpDest, buf);
    fs.chmodSync(tmpDest, 0o755);
    fs.renameSync(tmpDest, dest);
  } catch (err) {
    if (fs.existsSync(tmpDest)) {
      try {
        fs.unlinkSync(tmpDest);
      } catch {}
    }
    throw err;
  }

  console.log(
    `[vidcalls-bridge] Berhasil memasang ${binName} (${(buf.length / 1024 / 1024).toFixed(1)} MB)`
  );
}

main().catch((err) => {
  console.warn(`[vidcalls-bridge] Gagal mengunduh binary otomatis: ${err.message}`);
  console.warn(
    `[vidcalls-bridge] Unduh manual dari https://github.com/${REPO}/releases atau jalankan ulang: ` +
      'node scripts/postinstall.js --force'
  );
});
