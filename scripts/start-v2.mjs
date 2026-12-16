#!/usr/bin/env node
// Cross-platform one-command production launcher for Taste of Vietnam (Editorial v2 + API).
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webDistIndex = path.join(root, 'web', 'dist', 'index.html');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

if (!fs.existsSync(webDistIndex)) {
  console.log('web/dist not found — building React v2 bundle first...');
  const webModules = path.join(root, 'web', 'node_modules');
  if (!fs.existsSync(webModules)) {
    const installRes = spawnSync(npmCmd, ['--prefix', 'web', 'ci'], { cwd: root, stdio: 'inherit', shell: isWin });
    if (installRes.status !== 0) process.exit(installRes.status ?? 1);
  }
  const buildRes = spawnSync(npmCmd, ['run', 'build:web'], { cwd: root, stdio: 'inherit', shell: isWin });
  if (buildRes.status !== 0) process.exit(buildRes.status ?? 1);
}

const env = {
  ...process.env,
  PORT: process.env.PORT || '3000',
  UI_MODE: process.env.UI_MODE || 'v2',
  OTP_SANDBOX: process.env.OTP_SANDBOX ?? 'true',
  ADMIN_PHONES: process.env.ADMIN_PHONES || '0900000001',
  SEED_DEMO_CATALOG: process.env.SEED_DEMO_CATALOG ?? 'true',
  SEED_DEMO_MODULES: process.env.SEED_DEMO_MODULES ?? '1',
};

const child = spawn(process.execPath, [path.join(root, 'server.js')], {
  cwd: root,
  env,
  stdio: 'inherit',
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => child.kill(sig));
}
child.on('exit', (code) => process.exit(code ?? 0));
