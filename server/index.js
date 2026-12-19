const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const rootDir = __dirname;
const binDir = path.join(rootDir, 'bin');

fs.mkdirSync(binDir, { recursive: true });
fs.mkdirSync(path.join(rootDir, 'sessions'), { recursive: true });

const archMap = {
  x64: 'vidcalls-server-linux-amd64',
  arm64: 'vidcalls-server-linux-arm64',
};

let binPath = path.join(rootDir, archMap[process.arch] || archMap.x64);
if (!fs.existsSync(binPath)) {
  const fallback = path.join(rootDir, 'vidcalls-server');
  if (!fs.existsSync(fallback)) {
    console.error(`[LAUNCHER] Binary server tidak ditemukan (${process.platform}/${process.arch})`); process.exit(1); } binPath = fallback; }  for (const p of [binPath, path.join(binDir, 'ffmpeg'), path.join(binDir, 'yt-dlp')]) { if (fs.existsSync(p)) { try { fs.chmodSync(p, 0o755); } catch {} } }  const apiAddr = process.env.API_ADDR \vert{}\vert{} `0.0.0.0:${process.env.SERVER_PORT || 8787}`;

console.log(`[LAUNCHER] Platform : ${process.platform}${process.arch}`);
console.log(`[LAUNCHER] Binary   : ${path.basename(binPath)}`); console.log(`[LAUNCHER] API_ADDR : ${apiAddr}`);

const child = spawn(binPath, [], {
  cwd: rootDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    PATH: `${binDir}:${process.env.PATH || ''}`,
    API_ADDR: apiAddr,
  },
});

child.on('error', (err) => {
  console.error('[LAUNCHER] Gagal menjalankan binary:', err.message);
  process.exit(1);
});

child.on('exit', (code, signal) => {
  if (signal) process.exit(1);
  process.exit(code ?? 0);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    if (!child.killed) child.kill(sig);
  });
}
