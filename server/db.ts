import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as schema from './schema'
import { seedBenchmarks } from './seed'

const here = dirname(fileURLToPath(import.meta.url))

const sqlite = new Database(join(here, '..', 'app.db'))
sqlite.pragma('journal_mode = WAL')
sqlite.pragma('foreign_keys = ON')

export const db = drizzle(sqlite, { schema })

// Load the read-only benchmarked-estimate catalog from seed_data.json
// on first run (no-op once populated). The tables are created by `drizzle-kit push`,
// which runs automatically before `npm run dev`. Force a clean reload of the catalog
// with `npm run db:seed`.
seedBenchmarks(db)
