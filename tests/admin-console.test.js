// Khu Quản trị console on the memory repository (Postgres: tests/postgres/admin-console.test.js).
import { consoleContracts } from './contracts/adminConsoleContract.js';
import { createInitialStore } from '../src/data/seed.js';
import { getRepository } from '../src/db/repository.js';
consoleContracts(async () => { const store = createInitialStore(); return { store, repo: getRepository(store) }; });
