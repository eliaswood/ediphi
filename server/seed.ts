import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sql } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import * as schema from './schema'

// Loads the benchmarked-estimate catalog from seed_data.json
// into SQLite. `seed_data.json` is the source of truth; this
// module just projects it into the tables in server/schema.ts.
//
//   - Called with no options by server/db.ts on first run (no-op once populated).
//   - Run `npm run db:seed` (→ server/seed-cli.ts) to force a clean reload after
//     editing the JSON.

const here = dirname(fileURLToPath(import.meta.url))
const DATA_PATH = join(here, '..', 'seed_data.json')

type Db = BetterSQLite3Database<typeof schema>

interface Dataset {
  use_groups: { id: number; name: string }[]
  sort_fields: { key: string; name: string; is_default: boolean; position: number }[]
  sort_codes: { id: string; sort_field_id: string; key: string; description: string }[]
  benchmarked_estimates: {
    id: number
    name: string
    location: string | null
    date_completed: string | null
    use_group_instances: { id: number; use_group_id: number; name: string; sqft: number }[]
    line_items: {
      description: string
      use_group_instance_id: number | null
      total: number
      uf1_id: string | null
      mf1_id: string | null
      bid_package_id: string | null
    }[]
  }[]
}

export function seedBenchmarks(
  db: Db,
  { reset = false } = {},
): { seeded: boolean; estimates?: number } {
  const alreadyPopulated = db.select().from(schema.benchmarkedEstimates).all().length > 0
  if (alreadyPopulated && !reset) return { seeded: false }

  const data = JSON.parse(readFileSync(DATA_PATH, 'utf8')) as Dataset

  db.transaction((tx) => {
    // Cost models point at catalog rows, which are about to be deleted and re-inserted
    // under the same ids. Check foreign keys at commit instead of per statement, so a
    // reload works while models exist — and still rolls back if the JSON has dropped
    // something a model uses. (SQLite resets this pragma when the transaction ends.)
    tx.run(sql`PRAGMA defer_foreign_keys = ON`)

    // Clear child → parent so foreign keys stay satisfied. Line items reference sort
    // codes, which reference sort fields, so they unwind in that order.
    tx.delete(schema.lineItems).run()
    tx.delete(schema.sortCodes).run()
    tx.delete(schema.useGroupInstances).run()
    tx.delete(schema.benchmarkedEstimates).run()
    tx.delete(schema.sortFields).run()
    tx.delete(schema.useGroups).run()

    tx.insert(schema.useGroups).values(data.use_groups).run()
    tx.insert(schema.sortFields)
      .values(
        data.sort_fields.map((f) => ({
          key: f.key,
          name: f.name,
          isDefault: f.is_default,
          position: f.position,
        })),
      )
      .run()
    tx.insert(schema.sortCodes)
      .values(
        data.sort_codes.map((c) => ({
          id: c.id,
          sortFieldId: c.sort_field_id,
          key: c.key,
          description: c.description,
        })),
      )
      .run()

    for (const e of data.benchmarked_estimates) {
      tx.insert(schema.benchmarkedEstimates)
        .values({ id: e.id, name: e.name, location: e.location, dateCompleted: e.date_completed })
        .run()

      // The JSON carries explicit instance ids, so they go in as-is; line items
      // reference them directly.
      const instanceIds = new Set<number>()
      for (const inst of e.use_group_instances) {
        tx.insert(schema.useGroupInstances)
          .values({
            id: inst.id,
            estimateId: e.id,
            useGroupId: inst.use_group_id,
            name: inst.name,
            sqft: inst.sqft,
          })
          .run()
        instanceIds.add(inst.id)
      }

      for (const li of e.line_items) {
        if (li.use_group_instance_id != null && !instanceIds.has(li.use_group_instance_id)) {
          throw new Error(
            `Estimate ${e.id} ("${e.name}") line "${li.description}" references use group ` +
              `instance ${li.use_group_instance_id}, which isn't in the estimate's ` +
              `use_group_instances.`,
          )
        }
        tx.insert(schema.lineItems)
          .values({
            estimateId: e.id,
            useGroupInstanceId: li.use_group_instance_id,
            description: li.description,
            total: li.total,
            uf1Id: li.uf1_id,
            mf1Id: li.mf1_id,
            bidPackageId: li.bid_package_id,
          })
          .run()
      }
    }
  })

  return { seeded: true, estimates: data.benchmarked_estimates.length }
}
