import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import type { Context } from 'hono'
import { and, eq, inArray } from 'drizzle-orm'
// Boots the SQLite connection and first-run seed of the benchmark catalog
// (see server/db.ts), so the data is ready when the API starts.
import { db } from './db'
import * as s from './schema'
import { buildGrid } from './costModel'
import { formatGrouping, parseRowKey, validGrouping, type SortFieldKey } from './grouping'
import type { BenchmarkSummary, CostModelGrid, CostModelSummary, GridRow } from '../shared/types'

const app = new Hono()

app.get('/api/health', (c) => c.json({ ok: true }))

// ─── Reference catalog (use groups, sort fields, sort codes) ─────────────────
app.get('/api/catalog', (c) =>
  c.json({
    useGroups: db.select().from(s.useGroups).all(),
    sortFields: db.select().from(s.sortFields).orderBy(s.sortFields.position).all(),
    sortCodes: db.select().from(s.sortCodes).all(),
  }),
)

// ─── Benchmarked estimates (the catalog the picker lists) ───────────────────
app.get('/api/benchmarks', (c) => {
  const useGroupName = new Map(
    db
      .select()
      .from(s.useGroups)
      .all()
      .map((u) => [u.id, u.name]),
  )
  const instances = db.select().from(s.useGroupInstances).all()
  const items = db.select().from(s.lineItems).all()

  const summaries: BenchmarkSummary[] = db
    .select()
    .from(s.benchmarkedEstimates)
    .all()
    .map((e) => {
      // An estimate can hold several instances of one use group ("Luxury Apts" +
      // "Affordable Units"), so the summary lists each use group once with the
      // instances behind it — the level a cost model compares at.
      const useGroups: BenchmarkSummary['useGroups'] = []
      for (const inst of instances.filter((i) => i.estimateId === e.id)) {
        let entry = useGroups.find((u) => u.id === inst.useGroupId)
        if (!entry) {
          entry = {
            id: inst.useGroupId,
            name: useGroupName.get(inst.useGroupId) ?? '?',
            sqft: 0,
            instances: [],
          }
          useGroups.push(entry)
        }
        entry.sqft += inst.sqft
        entry.instances.push({ name: inst.name, sqft: inst.sqft })
      }
      return {
        id: e.id,
        name: e.name,
        location: e.location,
        dateCompleted: e.dateCompleted,
        total: items.filter((li) => li.estimateId === e.id).reduce((sum, li) => sum + li.total, 0),
        gsf: useGroups.reduce((sum, u) => sum + u.sqft, 0),
        useGroups,
      }
    })
  return c.json(summaries)
})

// ─── Cost models ────────────────────────────────────────────────────────────
app.get('/api/cost-models', (c) => {
  const links = db.select().from(s.costModelEstimates).all()
  const summaries: CostModelSummary[] = db
    .select()
    .from(s.costModels)
    .all()
    .map((m) => ({
      id: m.id,
      name: m.name,
      createdAt: m.createdAt,
      estimateCount: links.filter((l) => l.costModelId === m.id).length,
    }))
  return c.json(summaries)
})

app.post('/api/cost-models', async (c) => {
  const { name } = await c.req.json<{ name?: string }>()
  if (!name?.trim()) return c.json({ error: 'name is required' }, 400)
  const row = db
    .insert(s.costModels)
    .values({ name: name.trim(), createdAt: new Date().toISOString() })
    .returning()
    .get()
  return c.json(row, 201)
})

app.get('/api/cost-models/:id', (c) => respondWithGrid(c, Number(c.req.param('id'))))

app.patch('/api/cost-models/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const body = await c.req.json<{ name?: string; groupBy?: unknown }>()
  const patch: Partial<typeof s.costModels.$inferInsert> = {}
  if (body.name?.trim()) patch.name = body.name.trim()
  if (body.groupBy !== undefined) {
    const groupBy = validGrouping(body.groupBy)
    if (!groupBy) return c.json({ error: 'grouping must be a list of different sort fields' }, 400)
    patch.groupBy = formatGrouping(groupBy)
  }
  if (Object.keys(patch).length)
    db.update(s.costModels).set(patch).where(eq(s.costModels.id, id)).run()
  return respondWithGrid(c, id)
})

app.delete('/api/cost-models/:id', (c) => {
  const id = Number(c.req.param('id'))
  db.transaction((tx) => {
    tx.delete(s.costModelEstimates).where(eq(s.costModelEstimates.costModelId, id)).run()
    tx.delete(s.costModelOverrides).where(eq(s.costModelOverrides.costModelId, id)).run()
    tx.delete(s.costModelCustomRows).where(eq(s.costModelCustomRows.costModelId, id)).run()
    tx.delete(s.costModelUseGroups).where(eq(s.costModelUseGroups.costModelId, id)).run()
    tx.delete(s.costModels).where(eq(s.costModels.id, id)).run()
  })
  return c.json({ ok: true })
})

// ─── Benchmarks in a model ──────────────────────────────────────────────────
app.post('/api/cost-models/:id/estimates', async (c) => {
  const id = Number(c.req.param('id'))
  const { estimateId } = await c.req.json<{ estimateId: number }>()
  const alreadyIn = db
    .select()
    .from(s.costModelEstimates)
    .where(
      and(
        eq(s.costModelEstimates.costModelId, id),
        eq(s.costModelEstimates.estimateId, estimateId),
      ),
    )
    .get()
  if (!alreadyIn) db.insert(s.costModelEstimates).values({ costModelId: id, estimateId }).run()
  return respondWithGrid(c, id)
})

app.delete('/api/cost-models/:id/estimates/:estimateId', (c) => {
  const id = Number(c.req.param('id'))
  db.delete(s.costModelEstimates)
    .where(
      and(
        eq(s.costModelEstimates.costModelId, id),
        eq(s.costModelEstimates.estimateId, Number(c.req.param('estimateId'))),
      ),
    )
    .run()
  return respondWithGrid(c, id)
})

// ─── Use groups in a model ──────────────────────────────────────────────────
app.patch('/api/cost-models/:id/use-groups/:useGroupId', async (c) => {
  const costModelId = Number(c.req.param('id'))
  const useGroupId = Number(c.req.param('useGroupId'))
  const body = await c.req.json<{ included?: unknown; gsf?: unknown }>()

  const patch: { included?: boolean; gsf?: number | null } = {}
  if (body.included !== undefined) {
    if (typeof body.included !== 'boolean')
      return c.json({ error: 'included must be true or false' }, 400)
    patch.included = body.included
  }
  if (body.gsf !== undefined) {
    // Null clears it. Zero isn't a size: a use group the project lacks is left out instead.
    if (body.gsf !== null && !(Number.isSafeInteger(body.gsf) && (body.gsf as number) > 0))
      return c.json({ error: 'GSF must be a whole number above zero' }, 400)
    patch.gsf = body.gsf as number | null
  }

  const model = db.select().from(s.costModels).where(eq(s.costModels.id, costModelId)).get()
  const useGroup = db.select().from(s.useGroups).where(eq(s.useGroups.id, useGroupId)).get()
  if (!model || !useGroup) return c.json({ error: 'not found' }, 404)

  if (Object.keys(patch).length)
    db.insert(s.costModelUseGroups)
      .values({ costModelId, useGroupId, ...patch })
      .onConflictDoUpdate({
        target: [s.costModelUseGroups.costModelId, s.costModelUseGroups.useGroupId],
        set: patch,
      })
      .run()
  return respondWithGrid(c, costModelId)
})

// ─── Overrides and custom rows ──────────────────────────────────────────────
// Both belong to the grouping on screen when they're made, so each write is checked
// against the grid as it stands: a stale page can't edit a row that's no longer there.

/** Set a cell's value and/or reason. A null value removes the override. */
app.put('/api/cost-models/:id/overrides', async (c) => {
  const costModelId = Number(c.req.param('id'))
  const { rowKey, columnKey, value, reason } = await c.req.json<Record<string, unknown>>()
  const grid = computeGrid(costModelId)
  if (!grid) return c.json({ error: 'not found' }, 404)

  const row = leafRows(grid.rows).find((r) => r.key === rowKey)
  if (!row) return c.json({ error: 'only the lowest-level rows can be overridden' }, 400)
  if (typeof columnKey !== 'string' || !(columnKey === 'total' || row.cells[columnKey]))
    return c.json({ error: 'unknown column' }, 400)
  if (row.cells[columnKey]?.absent)
    return c.json({ error: 'that benchmark doesn’t have this use group' }, 400)
  if (value != null && !(typeof value === 'number' && Number.isFinite(value) && value >= 0))
    return c.json({ error: 'the value must be a number, zero or more' }, 400)
  if (reason != null && typeof reason !== 'string')
    return c.json({ error: 'the reason must be text' }, 400)

  const o = s.costModelOverrides
  const grouping = formatGrouping(grid.groupBy as SortFieldKey[])
  const cell = (key: string) =>
    and(
      eq(o.costModelId, costModelId),
      eq(o.grouping, grouping),
      eq(o.rowKey, row.key),
      eq(o.columnKey, key),
    )
  db.transaction((tx) => {
    if (value === null) {
      tx.delete(o).where(cell(columnKey)).run()
      return
    }
    const patch = {
      ...(value !== undefined && { value: value as number }),
      ...(reason !== undefined && { reason: (reason as string | null)?.trim() || null }),
    }
    if (value === undefined) {
      if (reason !== undefined) tx.update(o).set(patch).where(cell(columnKey)).run()
      return
    }
    // The model's Cost/GSF and Total are two ways to say one thing: the latest one wins.
    if (columnKey === 'total') tx.delete(o).where(cell('model')).run()
    if (columnKey === 'model') tx.delete(o).where(cell('total')).run()
    tx.insert(o)
      .values({
        costModelId,
        grouping,
        rowKey: row.key,
        columnKey,
        value: value as number,
        ...patch,
      })
      .onConflictDoUpdate({
        target: [o.costModelId, o.grouping, o.rowKey, o.columnKey],
        set: patch,
      })
      .run()
  })
  return respondWithGrid(c, costModelId)
})

app.post('/api/cost-models/:id/custom-rows', async (c) => {
  const costModelId = Number(c.req.param('id'))
  const { rowKey } = await c.req.json<{ rowKey?: unknown }>()
  const grid = computeGrid(costModelId)
  if (!grid) return c.json({ error: 'not found' }, 404)

  const groupBy = grid.groupBy as SortFieldKey[]
  const path = typeof rowKey === 'string' ? parseRowKey(rowKey, groupBy) : null
  const codes = new Map(
    db
      .select()
      .from(s.sortCodes)
      .all()
      .map((code) => [code.id, code.sortFieldId]),
  )
  if (
    !path ||
    !grid.rows.some((r) => r.useGroupId === path.useGroupId) ||
    !path.codeIds.every((id, i) => codes.get(id) === groupBy[i])
  )
    return c.json({ error: 'pick a sort code for every level' }, 400)
  if (leafRows(grid.rows).some((r) => r.key === rowKey))
    return c.json({ error: 'that row is already in the table' }, 409)

  db.insert(s.costModelCustomRows)
    .values({ costModelId, grouping: formatGrouping(groupBy), rowKey: rowKey as string })
    .onConflictDoNothing()
    .run()
  return respondWithGrid(c, costModelId)
})

/** Deletes a custom row and the values typed into it. */
app.delete('/api/cost-models/:id/custom-rows', (c) => {
  const costModelId = Number(c.req.param('id'))
  const rowKey = c.req.query('rowKey') ?? ''
  const grid = computeGrid(costModelId)
  if (!grid) return c.json({ error: 'not found' }, 404)
  if (!leafRows(grid.rows).some((r) => r.key === rowKey && r.custom))
    return c.json({ error: 'only rows you added can be deleted' }, 400)

  const grouping = formatGrouping(grid.groupBy as SortFieldKey[])
  db.transaction((tx) => {
    for (const t of [s.costModelOverrides, s.costModelCustomRows])
      tx.delete(t)
        .where(and(eq(t.costModelId, costModelId), eq(t.grouping, grouping), eq(t.rowKey, rowKey)))
        .run()
  })
  return respondWithGrid(c, costModelId)
})

const leafRows = (rows: GridRow[]): GridRow[] =>
  rows.flatMap((row) => (row.kind === 'leaf' ? [row] : leafRows(row.children ?? [])))

/**
 * Loads everything one cost model needs and derives its grid. Every read AND write
 * endpoint answers with this, so the client always renders server-derived numbers
 * instead of guessing at what a change did to the rollups.
 */
function computeGrid(id: number): CostModelGrid | null {
  const costModel = db.select().from(s.costModels).where(eq(s.costModels.id, id)).get()
  if (!costModel) return null

  const estimateIds = db
    .select()
    .from(s.costModelEstimates)
    .where(eq(s.costModelEstimates.costModelId, id))
    .all()
    .map((l) => l.estimateId)

  // With no benchmarks pulled in there's nothing to compare, so the queries below
  // would all be `WHERE id IN ()` — skip them and derive an empty grid.
  const forEstimates = <T>(query: () => T[]): T[] => (estimateIds.length ? query() : [])

  return buildGrid({
    costModel,
    useGroups: db.select().from(s.useGroups).all(),
    modelUseGroups: db
      .select()
      .from(s.costModelUseGroups)
      .where(eq(s.costModelUseGroups.costModelId, id))
      .all(),
    overrides: db
      .select()
      .from(s.costModelOverrides)
      .where(eq(s.costModelOverrides.costModelId, id))
      .all(),
    customRows: db
      .select()
      .from(s.costModelCustomRows)
      .where(eq(s.costModelCustomRows.costModelId, id))
      .all(),
    estimates: forEstimates(() =>
      db
        .select()
        .from(s.benchmarkedEstimates)
        .where(inArray(s.benchmarkedEstimates.id, estimateIds))
        .all(),
    ),
    useGroupInstances: forEstimates(() =>
      db
        .select()
        .from(s.useGroupInstances)
        .where(inArray(s.useGroupInstances.estimateId, estimateIds))
        .all(),
    ),
    lineItems: forEstimates(() =>
      db.select().from(s.lineItems).where(inArray(s.lineItems.estimateId, estimateIds)).all(),
    ),
    sortCodeById: new Map(
      db
        .select()
        .from(s.sortCodes)
        .all()
        .map((code) => [code.id, code]),
    ),
  })
}

/** Answer with a cost model's derived grid, or 404 if there's no such model. */
function respondWithGrid(c: Context, id: number) {
  const grid = computeGrid(id)
  return grid ? c.json(grid) : c.json({ error: 'not found' }, 404)
}

const port = 4801
serve({ fetch: app.fetch, port }, ({ port }) => {
  console.log(`API listening on http://localhost:${port}`)
})
