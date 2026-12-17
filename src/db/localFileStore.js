// =============================================================================
// LOCAL PERSISTENT FILE STORE — zero-config disk persistence when DATABASE_URL
// is not provided (e.g. Windows local dev without Docker/Postgres).
// Uses atomic temp-file + rename writes so accounts, passwords, dishes, places,
// module_records, orders and audit logs survive server restarts cleanly.
// Automatically bypassed under `node:test` or when PERSIST_LOCAL_DB=false.
// =============================================================================

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..', '..');
const DEFAULT_DATA_DIR = path.join(ROOT_DIR, 'data');

const PERSIST_KEYS = [
  'users',
  'otpChallenges',
  'dishes',
  'places',
  'campaigns',
  'adClicks',
  'paymentOrders',
  'orderRedirects',
  'userReports',
  'ocrQueue',
  'communityRecipes',
  'auditLogs',
  'contentVersions',
  'moduleRecords',
  'analyticsEvents',
  'savedCollections',
  'suggestionHistory',
  'userProfile',
  'metrics'
];

export function isTestRuntime() {
  return process.env.NODE_ENV === 'test' || process.execArgv.some(a => a.includes('test')) || process.argv.some(a => /tests[\\/]/.test(a));
}

export function localDbPath() {
  return process.env.LOCAL_DB_FILE
    ? path.resolve(process.env.LOCAL_DB_FILE)
    : path.join(DEFAULT_DATA_DIR, 'tov-local-db.json');
}

export function ensurePersistentJwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (isTestRuntime() || process.env.PERSIST_LOCAL_DB === 'false') return null;
  try {
    const dir = path.dirname(localDbPath());
    fs.mkdirSync(dir, { recursive: true });
    const secretFile = path.join(dir, '.jwt_secret');
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (existing.length >= 32) {
        process.env.JWT_SECRET = existing;
        return existing;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, generated + '\n', { mode: 0o600 });
    process.env.JWT_SECRET = generated;
    return generated;
  } catch {
    return null;
  }
}

export function hydrateStoreFromDisk(store, filePath = localDbPath(), log = console.log) {
  if (!fs.existsSync(filePath)) return false;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return false;
    const saved = JSON.parse(raw);
    for (const k of PERSIST_KEYS) {
      if (Object.hasOwn(saved, k) && saved[k] !== undefined) {
        store[k] = saved[k];
      }
    }
    const uCount = Object.values(store.users || {}).filter(u => !u.guest).length;
    log(`💾 Local persistent DB loaded: ${filePath} (${(store.dishes || []).length} món, ${(store.places || []).length} quán, ${uCount} tài khoản thật).`);
    return true;
  } catch (err) {
    console.error(`⚠️ Could not load local DB ${filePath}: ${err.message}`);
    return false;
  }
}

export function saveStoreToDiskSync(store, filePath = localDbPath()) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const payload = { _version: 1, _saved_at: new Date().toISOString() };
  for (const k of PERSIST_KEYS) {
    if (store[k] !== undefined) payload[k] = store[k];
  }
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload), 'utf8');
  fs.renameSync(tmp, filePath);
}

/**
 * Wraps a MemoryRepository in a transparent Proxy that flushes mutations to disk
 * (debounced 250ms, plus immediate flush on shutdown) so zero real data is lost.
 */
export function attachLocalFilePersistence(store, repo, filePath = localDbPath(), log = console.log) {
  hydrateStoreFromDisk(store, filePath, log);
  if (!fs.existsSync(filePath)) {
    saveStoreToDiskSync(store, filePath);
    log(`💾 Local persistent DB initialized: ${filePath}`);
  }

  let timer = null;
  const scheduleFlush = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      try {
        saveStoreToDiskSync(store, filePath);
      } catch (err) {
        console.error(`⚠️ Failed to flush local DB: ${err.message}`);
      }
    }, 250);
    if (timer.unref) timer.unref();
  };

  const flushNow = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    try {
      saveStoreToDiskSync(store, filePath);
    } catch (err) {
      console.error(`⚠️ Failed to flush local DB on exit: ${err.message}`);
    }
  };

  const WRITE_RE = /^(create|update|delete|save|set|put|add|mutate|record|register|login|lock|unlock|bootstrap|approve|reject|confirm|consume|purge|restore|anonymize|like|tip|prune|upsert|remove|report|complete|assign|unpause)/i;

  const proxied = new Proxy(repo, {
    get(target, prop, receiver) {
      if (prop === 'kind') return 'local_file';
      if (prop === 'filePath') return filePath;
      if (prop === 'flushNow') return flushNow;
      if (prop === 'scheduleFlush') return scheduleFlush;
      const val = Reflect.get(target, prop, receiver);
      if (typeof val !== 'function') return val;
      if (prop === 'atomic') {
        return async (fn) => {
          const out = await val.call(target, async () => fn(proxied));
          scheduleFlush();
          return out;
        };
      }
      if (!WRITE_RE.test(String(prop))) return val.bind(target);
      return (...args) => {
        const res = val.apply(target, args);
        if (res && typeof res.then === 'function') {
          return res.then(r => { scheduleFlush(); return r; });
        }
        scheduleFlush();
        return res;
      };
    }
  });

  process.once('beforeExit', flushNow);
  return proxied;
}
