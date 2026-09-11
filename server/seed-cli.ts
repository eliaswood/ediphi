// Entry point for `npm run db:seed`: force a clean reload of the benchmarked-estimate
// catalog from seed_data.json. Kept separate from db.ts and seed.ts
// (which import each other) so there's no import cycle to run directly.
import { db } from './db'
import { seedBenchmarks } from './seed'

const result = seedBenchmarks(db, { reset: true })
console.log(`Reloaded benchmark catalog from seed_data.json — ${result.estimates} estimates.`)
