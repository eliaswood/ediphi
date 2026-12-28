import { integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'

// Single source of truth for the DB shape AND the row types.
// Add the tables you need, then run `npm run db:push` to sync the database.
//
// The benchmarked-estimate catalog below is given to you (seeded, read-only).
// Define the cost-model tables you build alongside it — right here in this file.

// ─────────────────────────────────────────────────────────────────────────────
// Benchmarked-estimate catalog — SEEDED, READ-ONLY REFERENCE DATA
//
// These tables hold the pre-benchmarked estimates the estimator pulls into a cost
// model. They are populated from `seed_data.json` (the source of
// truth) by `server/seed.ts` — on first run automatically, or on demand via
// `npm run db:seed`. You shouldn't need to edit these tables or write to them at
// runtime; build the cost-model tables you own alongside them.
//
// Cost/GSF is never stored — it's derived (a row's total ÷ the relevant square
// footage). Money is whole dollars.
//
// Note the asymmetry between the two: a benchmarked estimate's costs hang off *use
// group instances*, while a cost model is expressed in *tenant use groups*. Every
// instance of a use group within one estimate rolls up into that estimate's single
// column value for the use group — the rollup server/costModel.ts does on read.
// ─────────────────────────────────────────────────────────────────────────────

// Tenant-level use groups (Apartments, Retail, Parking, …) — the shared vocabulary
// every estimate and cost model is expressed in. A benchmarked estimate never uses
// one directly; it uses one or more `useGroupInstances` of it.
export const useGroups = sqliteTable('use_groups', {
  id: integer('id').primaryKey(),
  name: text('name').notNull(),
})

// The fields the cost-model table can group its rows by. One is the default
// (Bid Package); `position` gives a stable display order.
export const sortFields = sqliteTable('sort_fields', {
  key: text('key').primaryKey(), // 'bid_package' | 'uf1' | 'mf1'
  name: text('name').notNull(),
  isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
  position: integer('position').notNull(),
})

// Every available code for a sort field — the whole catalog, not just the codes
// line items happen to use. Line items reference these by id, and the cost-model UI
// offers the not-yet-used ones when adding a custom row. `key` is the code itself
// (e.g. '0330', 'A', '03 00 00'); `sortFieldId` points at the owning sort field.
export const sortCodes = sqliteTable('sort_codes', {
  id: text('id').primaryKey(),
  sortFieldId: text('sort_field_id')
    .notNull()
    .references(() => sortFields.key),
  key: text('key').notNull(),
  description: text('description').notNull(),
})

// A finished estimate that's been archived ("benchmarked") for reuse as a
// comparison. Its overall value and gross area are derived from its line items
// and use groups, not stored.
export const benchmarkedEstimates = sqliteTable('benchmarked_estimates', {
  id: integer('id').primaryKey(),
  name: text('name').notNull(),
  location: text('location'),
  // ISO 8601 timestamp in UTC (e.g. '2023-09-14T00:00:00.000Z').
  dateCompleted: text('date_completed'),
})

// A named occurrence of a tenant use group inside one estimate, carrying its own
// square footage — e.g. an estimate can hold both "Apartments: Luxury Apts" and
// "Apartments: Affordable Units". An estimate may have several instances of the
// same `useGroupId`; the pair (name, sqft) is what makes them distinct.
export const useGroupInstances = sqliteTable('use_group_instances', {
  id: integer('id').primaryKey(),
  estimateId: integer('estimate_id')
    .notNull()
    .references(() => benchmarkedEstimates.id),
  useGroupId: integer('use_group_id')
    .notNull()
    .references(() => useGroups.id),
  name: text('name').notNull(),
  sqft: integer('sqft').notNull(),
})

// A single priced row inside a benchmarked estimate. Belongs to exactly one use
// group instance (`useGroupInstanceId`) — or none, in which case it falls into the
// "Blank" group. References a sort code (by id) on each of the three sort fields.
export const lineItems = sqliteTable('line_items', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  estimateId: integer('estimate_id')
    .notNull()
    .references(() => benchmarkedEstimates.id),
  useGroupInstanceId: integer('use_group_instance_id').references(() => useGroupInstances.id),
  description: text('description').notNull(),
  total: integer('total').notNull(),
  uf1Id: text('uf1_id').references(() => sortCodes.id),
  mf1Id: text('mf1_id').references(() => sortCodes.id),
  bidPackageId: text('bid_package_id').references(() => sortCodes.id),
})

// ─────────────────────────────────────────────────────────────────────────────
// Cost-model tables — THE PART WE OWN (read/write at runtime)
//
// A cost model is the artifact the estimator builds: a name, the benchmarked
// estimates pulled in for comparison, and a grouping config. Everything numeric
// (Cost/GSF, averages, totals) is DERIVED at read time from the seeded catalog + these rows
// — never stored — so the numbers are stable and reproducible. The derivation lives
// in server/costModel.ts.
//
// What IS stored is only what the estimator decided: use groups, GSF, overrides, rows.
// ─────────────────────────────────────────────────────────────────────────────

// The cost model itself. `groupBy` lists the sort fields applied BELOW the use group
// level, outermost first and comma-separated: 'uf1,mf1' is Use Group > UF1 > MF1. It is
// only ever read and written whole; server/grouping.ts parses and validates it.
export const costModels = sqliteTable('cost_models', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  groupBy: text('group_by').notNull().default('bid_package'),
  createdAt: text('created_at').notNull(),
})

// Which benchmarked estimates are pulled into a model (many-to-many).
export const costModelEstimates = sqliteTable('cost_model_estimates', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  costModelId: integer('cost_model_id')
    .notNull()
    .references(() => costModels.id),
  estimateId: integer('estimate_id')
    .notNull()
    .references(() => benchmarkedEstimates.id),
})

// The estimator's choices about each use group: whether the model covers it, and how
// much of it the new project has. No row means "covered, GSF not set yet", so a new
// model starts with every use group. Leaving one out keeps its GSF for if it returns.
export const costModelUseGroups = sqliteTable(
  'cost_model_use_groups',
  {
    costModelId: integer('cost_model_id')
      .notNull()
      .references(() => costModels.id),
    useGroupId: integer('use_group_id')
      .notNull()
      .references(() => useGroups.id),
    included: integer('included', { mode: 'boolean' }).notNull().default(true),
    gsf: integer('gsf'),
  },
  (t) => [primaryKey({ columns: [t.costModelId, t.useGroupId] })],
)

// Values the estimator typed over a cell. `rowKey` is the grid row's path and `grouping`
// the grouping it was made in: change the grouping and the row it belongs to no longer
// exists, so the override waits there rather than being guessed onto other rows.
// `columnKey` is a benchmark's id, 'model' (the model's Cost/GSF) or 'total'. Catalog rows
// are never touched; an override only ever applies inside its own cost model.
export const costModelOverrides = sqliteTable(
  'cost_model_overrides',
  {
    costModelId: integer('cost_model_id')
      .notNull()
      .references(() => costModels.id),
    grouping: text('grouping').notNull(),
    rowKey: text('row_key').notNull(),
    columnKey: text('column_key').notNull(),
    value: real('value').notNull(),
    reason: text('reason'),
  },
  (t) => [primaryKey({ columns: [t.costModelId, t.grouping, t.rowKey, t.columnKey] })],
)

// Rows added for scope none of the benchmarks have. They hold no numbers themselves:
// values go in as overrides, like any other cell.
export const costModelCustomRows = sqliteTable(
  'cost_model_custom_rows',
  {
    costModelId: integer('cost_model_id')
      .notNull()
      .references(() => costModels.id),
    grouping: text('grouping').notNull(),
    rowKey: text('row_key').notNull(),
  },
  (t) => [primaryKey({ columns: [t.costModelId, t.grouping, t.rowKey] })],
)

export type UseGroup = typeof useGroups.$inferSelect
export type SortField = typeof sortFields.$inferSelect
export type SortCode = typeof sortCodes.$inferSelect
export type BenchmarkedEstimate = typeof benchmarkedEstimates.$inferSelect
export type UseGroupInstance = typeof useGroupInstances.$inferSelect
export type LineItem = typeof lineItems.$inferSelect
export type CostModel = typeof costModels.$inferSelect
export type CostModelEstimate = typeof costModelEstimates.$inferSelect
export type CostModelUseGroup = typeof costModelUseGroups.$inferSelect
export type CostModelOverride = typeof costModelOverrides.$inferSelect
export type CostModelCustomRow = typeof costModelCustomRows.$inferSelect
