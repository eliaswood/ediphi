import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { buildGrid, type BuildGridInput } from './costModel'

// Runs the derivation over the real seed catalog and checks it against totals worked
// out independently here, straight from the JSON: dollars ÷ square feet.
const seed = JSON.parse(readFileSync(new URL('../seed_data.json', import.meta.url), 'utf8'))
const GROUPINGS = ['bid_package', 'uf1', 'mf1']

function inputFor(estimateIds: number[], groupBy: string): BuildGridInput {
  const chosen = seed.benchmarked_estimates.filter((e: any) => estimateIds.includes(e.id))
  return {
    costModel: { id: 1, name: 'Test model', groupBy },
    estimates: chosen.map((e: any) => ({
      id: e.id,
      name: e.name,
      location: e.location,
      dateCompleted: e.date_completed,
    })),
    useGroups: seed.use_groups,
    useGroupInstances: chosen.flatMap((e: any) =>
      e.use_group_instances.map((i: any) => ({
        id: i.id,
        estimateId: e.id,
        useGroupId: i.use_group_id,
        name: i.name,
        sqft: i.sqft,
      })),
    ),
    lineItems: chosen.flatMap((e: any) =>
      e.line_items.map((li: any) => ({
        estimateId: e.id,
        useGroupInstanceId: li.use_group_instance_id,
        total: li.total,
        uf1Id: li.uf1_id,
        mf1Id: li.mf1_id,
        bidPackageId: li.bid_package_id,
      })),
    ),
    sortCodeById: new Map(
      seed.sort_codes.map((c: any) => [
        c.id,
        { key: c.key, description: c.description, sortFieldId: c.sort_field_id },
      ]),
    ),
  }
}

/** A benchmark's whole cost in one use group over its whole square footage there. */
function expectedRate(estimateId: number, useGroupName: string): number | null {
  const estimate = seed.benchmarked_estimates.find((e: any) => e.id === estimateId)
  const useGroup = seed.use_groups.find((u: any) => u.name === useGroupName)
  const instances = estimate.use_group_instances.filter((i: any) => i.use_group_id === useGroup.id)
  if (!instances.length) return null
  const ids = new Set(instances.map((i: any) => i.id))
  const cost = estimate.line_items
    .filter((li: any) => ids.has(li.use_group_instance_id))
    .reduce((sum: number, li: any) => sum + li.total, 0)
  return cost / instances.reduce((sum: number, i: any) => sum + i.sqft, 0)
}

function assertClose(actual: number | null, expected: number | null, tolerance: number) {
  if (actual == null || expected == null) return assert.equal(actual, expected)
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be ≈ ${expected}`)
}

// Floating-point noise only: the server must not round, or cents lost per row turn into
// thousands of dollars once multiplied by a GSF.
const TOLERANCE = 1e-9

for (const groupBy of GROUPINGS) {
  test(`use group rows report cost ÷ square footage, grouped by ${groupBy}`, () => {
    const ids = [1, 2, 3, 4, 5]
    const grid = buildGrid(inputFor(ids, groupBy))
    assert.equal(grid.rows.length, 4)
    for (const row of grid.rows) {
      const rates = ids.map((id) => expectedRate(id, row.label))
      ids.forEach((id, i) => assertClose(row.cells[id].costPerGsf, rates[i], TOLERANCE))

      // The model's section figure is the plain average of the comparables' section
      // figures, whichever sort field the rows beneath are grouped by.
      const present = rates.filter((r): r is number => r != null)
      const average = present.reduce((a, b) => a + b, 0) / present.length
      assertClose(row.cells.model.costPerGsf, average, TOLERANCE)
    }
  })
}

test('a benchmark without a use group is blank there, not $0', () => {
  const grid = buildGrid(inputFor([1, 2], 'uf1'))
  const retail = grid.rows.find((r) => r.label === 'Retail')!
  assert.equal(retail.cells[1].costPerGsf, null)
  // …and it sits out of the average instead of dragging it toward zero.
  assert.equal(retail.cells.model.costPerGsf, retail.cells[2].costPerGsf)
})

test('a code one benchmark lacks stays blank there but averages in as $0', () => {
  const estimate = (id: number) => ({
    id,
    name: `Estimate ${id}`,
    location: null,
    dateCompleted: null,
  })
  const instance = (id: number, useGroupId: number) => ({
    id,
    estimateId: id,
    useGroupId,
    name: 'Main',
    sqft: 100,
  })
  const lineItem = (id: number, total: number, uf1Id: string) => ({
    estimateId: id,
    useGroupInstanceId: id,
    total,
    uf1Id,
    mf1Id: null,
    bidPackageId: null,
  })
  const code = (key: string) => ({ key, description: key, sortFieldId: 'uf1' })

  const grid = buildGrid({
    costModel: { id: 1, name: 'Test model', groupBy: 'uf1' },
    estimates: [estimate(1), estimate(2), estimate(3)],
    useGroups: [
      { id: 1, name: 'Apartments' },
      { id: 2, name: 'Retail' },
    ],
    // Estimate 3 has no apartments at all, so it must not count toward them.
    useGroupInstances: [instance(1, 1), instance(2, 1), instance(3, 2)],
    lineItems: [lineItem(1, 1000, 'x'), lineItem(2, 2000, 'y'), lineItem(3, 500, 'x')],
    sortCodeById: new Map([
      ['x', code('X')],
      ['y', code('Y')],
    ]),
  })

  const apartments = grid.rows.find((r) => r.label === 'Apartments')!
  const [x, y] = apartments.children!
  assert.equal(x.cells[2].costPerGsf, null)
  assert.equal(y.cells[1].costPerGsf, null)
  assert.equal(x.cells.model.costPerGsf, 5)
  assert.equal(y.cells.model.costPerGsf, 10)
  assert.equal(apartments.cells.model.costPerGsf, 15)
})
