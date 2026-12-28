import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import type { Context } from 'hono'
import { and, eq, inArray } from 'drizzle-orm'
// Boots the SQLite connection and first-run seed of the benchmark catalog
// (see server/db.ts), so the data is ready when the API starts.
import { db } from './db'
import * as s from './schema'
import { buildGrid } from './costModel'
import { formatGrouping, validGrouping } from './grouping'
import type { BenchmarkSummary, CostModelGrid, CostModelSummary } from '../shared/types'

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
