#!/usr/bin/env node
// Startup preflight verification for Taste of Vietnam (Node >=20, bundles, icons, env).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nodeMajor = Number(process.versions.node.split('.')[0]);

const checks = [
  { name: 'Node.js >= 20', ok: nodeMajor >= 20, detail: `v${process.versions.node}` },
  { name: 'Classic UI bundle (ui-design/index.html)', ok: fs.existsSync(path.join(root, 'ui-design', 'index.html')), detail: 'ui-design/index.html' },
  { name: 'React v2 bundle (web/dist/index.html)', ok: fs.existsSync(path.join(root, 'web', 'dist', 'index.html')), detail: 'web/dist/index.html' },
  { name: 'PWA icon 192x192', ok: fs.existsSync(path.join(root, 'ui-design', 'assets', 'icon-192.png')), detail: 'ui-design/assets/icon-192.png' },
  { name: 'PWA icon 512x512', ok: fs.existsSync(path.join(root, 'ui-design', 'assets', 'icon-512.png')), detail: 'ui-design/assets/icon-512.png' },
];

let failed = 0;
console.log('Taste of Vietnam — Startup Preflight');
for (const c of checks) {
  console.log(`  ${c.ok ? '[OK]' : '[FAIL]'} ${c.name} (${c.detail})`);
  if (!c.ok) failed += 1;
}

if (failed > 0) {
  console.error(`\nPreflight failed (${failed} item(s)). Run "npm run build:all" to rebuild missing bundles.`);
  process.exit(1);
}
console.log('\nAll startup checks passed. Ready to launch with "npm run start:v2" or "npm start".');
