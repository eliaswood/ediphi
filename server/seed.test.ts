import assert from 'node:assert/strict'
import { test } from 'node:test'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { generateSQLiteDrizzleJson, generateSQLiteMigration } from 'drizzle-kit/api'
import * as schema from './schema'
import { seedBenchmarks } from './seed'

/** A throwaway in-memory database with the real schema; never touches app.db. */
async function freshDb() {
  const sqlite = new Database(':memory:')
  sqlite.pragma('foreign_keys = ON')
  const statements = await generateSQLiteMigration(
    await generateSQLiteDrizzleJson({}),
    await generateSQLiteDrizzleJson(schema),
  )
  for (const statement of statements) sqlite.exec(statement)
  return drizzle(sqlite, { schema })
}

test('reseeding is repeatable and leaves cost models intact', async () => {
  const db = await freshDb()
  assert.equal(seedBenchmarks(db).seeded, true)
  assert.equal(seedBenchmarks(db).seeded, false)

  const model = db
    .insert(schema.costModels)
    .values({ name: 'In use', createdAt: '2026-01-01T00:00:00.000Z' })
    .returning()
    .get()
  db.insert(schema.costModelEstimates).values({ costModelId: model.id, estimateId: 1 }).run()
  db.insert(schema.costModelUseGroups)
    .values({ costModelId: model.id, useGroupId: 1, included: false, gsf: 50_000 })
    .run()
  const row = { costModelId: model.id, grouping: 'uf1', rowKey: 'ug:1/uf1:x' }
  db.insert(schema.costModelCustomRows).values(row).run()
  db.insert(schema.costModelOverrides)
    .values({ ...row, columnKey: 'model', value: 12.5, reason: 'why' })
    .run()

  const lineItemCount = db.select().from(schema.lineItems).all().length
  seedBenchmarks(db, { reset: true })
  seedBenchmarks(db, { reset: true })

  assert.equal(db.select().from(schema.lineItems).all().length, lineItemCount)
  assert.equal(db.select().from(schema.costModels).all().length, 1)
  assert.equal(db.select().from(schema.costModelEstimates).all().length, 1)
  assert.deepEqual(db.select().from(schema.costModelUseGroups).all(), [
    { costModelId: model.id, useGroupId: 1, included: false, gsf: 50_000 },
  ])
  assert.equal(db.select().from(schema.costModelCustomRows).all().length, 1)
  assert.equal(db.select().from(schema.costModelOverrides).all()[0].value, 12.5)
})
