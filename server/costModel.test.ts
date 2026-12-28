import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { buildGrid, type BuildGridInput } from './costModel'
import { canAddRow, parseRowKey, validGrouping } from './grouping'
import type { GridRow } from '../shared/types'

// Runs the derivation over the real seed catalog and checks it against totals worked
// out independently here, straight from the JSON: dollars ÷ square feet.
const seed = JSON.parse(readFileSync(new URL('../seed_data.json', import.meta.url), 'utf8'))
const GROUPINGS = ['bid_package', 'uf1', 'mf1']

function inputFor(
  estimateIds: number[],
  groupBy: string,
  modelUseGroups: BuildGridInput['modelUseGroups'] = [],
): BuildGridInput {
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
    modelUseGroups,
    overrides: [],
    customRows: [],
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

const useGroupRows = (rows: GridRow[]) => rows.filter((r) => !r.blank)

for (const groupBy of GROUPINGS) {
  test(`use group rows report cost ÷ square footage, grouped by ${groupBy}`, () => {
    const ids = [1, 2, 3, 4, 5]
    const grid = buildGrid(inputFor(ids, groupBy))
    const rows = useGroupRows(grid.rows)
    assert.equal(rows.length, 4)
    for (const row of rows) {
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
    modelUseGroups: [],
    overrides: [],
    customRows: [],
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

const useGroupId = (name: string): number => seed.use_groups.find((u: any) => u.name === name).id

for (const groupBy of GROUPINGS) {
  test(`Total is the average rate × the model's GSF, grouped by ${groupBy}`, () => {
    const ids = [1, 2, 3, 4, 5]
    const modelUseGroups = seed.use_groups.map((u: any, i: number) => ({
      useGroupId: u.id,
      included: true,
      gsf: 37_501 * (i + 1),
    }))
    const grid = buildGrid(inputFor(ids, groupBy, modelUseGroups))
    const rows = useGroupRows(grid.rows)
    assert.equal(rows.length, seed.use_groups.length)
    for (const row of rows) {
      const gsf = modelUseGroups.find((m: any) => m.useGroupId === row.useGroupId).gsf
      const present = ids
        .map((id) => expectedRate(id, row.label))
        .filter((r): r is number => r != null)
      const average = present.reduce((a, b) => a + b, 0) / present.length

      assert.equal(row.gsf, gsf)
      // A hundredth of a cent on millions of dollars: any rounded rate would miss it.
      assertClose(row.total, average * gsf, 1e-4)
      const childSum = row.children!.reduce((sum, child) => sum + child.total!, 0)
      assert.equal(row.total, childSum)
    }
  })
}

test('a use group left out of the model has no section', () => {
  const all = buildGrid(inputFor([1, 2], 'uf1'))
  const without = buildGrid(
    inputFor([1, 2], 'uf1', [{ useGroupId: useGroupId('Retail'), included: false, gsf: 9000 }]),
  )
  assert.deepEqual(
    without.rows.map((r) => r.label),
    all.rows.map((r) => r.label).filter((label) => label !== 'Retail'),
  )
  // Its GSF is remembered for when it's put back.
  const retail = without.useGroups.find((u) => u.name === 'Retail')!
  assert.deepEqual([retail.included, retail.gsf], [false, 9000])
})

test('a use group with no GSF has a rate but no Total, not $0', () => {
  const grid = buildGrid(
    inputFor([1, 2], 'uf1', [{ useGroupId: useGroupId('Retail'), included: true, gsf: 9000 }]),
  )
  const apartments = grid.rows.find((r) => r.label === 'Apartments')!
  assert.notEqual(apartments.cells.model.costPerGsf, null)
  assert.equal(apartments.gsf, null)
  assert.equal(apartments.total, null)
  assert.ok(apartments.children!.every((c) => c.total === null))
  // One use group's GSF never leaks into another's.
  assert.notEqual(grid.rows.find((r) => r.label === 'Retail')!.total, null)
})

test('a use group no benchmark carries still gets a row, with no Total', () => {
  // Parkline (1) has no retail.
  const grid = buildGrid(
    inputFor([1], 'uf1', [{ useGroupId: useGroupId('Retail'), included: true, gsf: 9000 }]),
  )
  const retail = grid.rows.find((r) => r.label === 'Retail')!
  assert.equal(retail.gsf, 9000)
  assert.equal(retail.cells.model.costPerGsf, null)
  assert.equal(retail.total, null)
  assert.deepEqual(retail.children, [])
  // The same holds before any benchmark is picked at all.
  assert.equal(buildGrid(inputFor([], 'uf1')).rows.length, seed.use_groups.length)
})

test('nested grouping keeps every total and adds up at every level', () => {
  const ids = [1, 2, 3, 4, 5]
  const modelUseGroups = seed.use_groups.map((u: any) => ({
    useGroupId: u.id,
    included: true,
    gsf: 40_000,
  }))
  const flat = buildGrid(inputFor(ids, 'uf1', modelUseGroups))
  const nested = buildGrid(inputFor(ids, 'uf1,mf1,bid_package', modelUseGroups))
  assert.deepEqual(nested.groupBy, ['uf1', 'mf1', 'bid_package'])

  const keys = new Set<string>()
  const check = (row: GridRow) => {
    assert.ok(!keys.has(row.key), `duplicate row ${row.key}`)
    keys.add(row.key)
    assert.equal(row.kind, row.level === 3 ? 'leaf' : 'group')
    if (!row.children) return
    for (const col of [...ids, 'model']) {
      const rates = row.children.map((c) => c.cells[col].costPerGsf).filter((r) => r != null)
      const sum = rates.length ? rates.reduce((a, b) => a + b, 0) : null
      assertClose(row.cells[col].costPerGsf, sum, TOLERANCE)
    }
    row.children.forEach(check)
  }
  nested.rows.forEach(check)

  // Splitting UF1 rows further must not change what they say.
  nested.rows.forEach((section, i) => {
    assertClose(section.total, flat.rows[i].total, 1e-4)
    section.children!.forEach((row, j) => {
      const same = flat.rows[i].children![j]
      assert.equal(row.key, same.key)
      assertClose(row.total, same.total, 1e-4)
    })
  })
})

test('a grouping must be different, known sort fields', () => {
  assert.deepEqual(validGrouping(['uf1', 'mf1']), ['uf1', 'mf1'])
  for (const bad of [[], ['uf1', 'uf1'], ['nope'], ['toString'], 'uf1', null, [1]])
    assert.equal(validGrouping(bad), null)
})

// ── Overrides, custom rows and the footer ───────────────────────────────────
const GSF = 10_000
const allGsf = seed.use_groups.map((u: any) => ({ useGroupId: u.id, included: true, gsf: GSF }))
const leavesOf = (rows: GridRow[]): GridRow[] =>
  rows.flatMap((r) => (r.kind === 'leaf' ? [r] : leavesOf(r.children!)))
const override = (rowKey: string, columnKey: string, value: number, grouping = 'uf1') => ({
  grouping,
  rowKey,
  columnKey,
  value,
  reason: 'why',
})
const base = inputFor([1, 2], 'uf1', allGsf)
const apartmentsRow = () => buildGrid(base).rows.find((r) => r.label === 'Apartments')!.children![0]

test('overriding a benchmark cell moves the average and everything above it', () => {
  const before = apartmentsRow()
  const grid = buildGrid({ ...base, overrides: [override(before.key, '1', 100)] })
  const section = grid.rows.find((r) => r.label === 'Apartments')!
  const row = section.children![0]
  assert.deepEqual(row.cells[1], {
    costPerGsf: 100,
    edit: { original: before.cells[1].costPerGsf, reason: 'why' },
  })
  assertClose(row.cells.model.costPerGsf, (100 + before.cells[2].costPerGsf!) / 2, TOLERANCE)
  assertClose(row.total, row.cells.model.costPerGsf! * GSF, 1e-6)
  assertClose(
    section.total,
    section.children!.reduce((n, r) => n + r.total!, 0),
    1e-6,
  )
})

test('an overridden model value holds still when the benchmarks change', () => {
  const { key } = apartmentsRow()
  for (const ids of [[1, 2], [1, 2, 3], []]) {
    const grid = buildGrid({
      ...inputFor(ids, 'uf1', allGsf),
      overrides: [override(key, 'model', 42)],
    })
    // Even with no benchmarks left, the row stays: someone set that number by hand.
    const row = leavesOf(grid.rows).find((r) => r.key === key)!
    assert.equal(row.cells.model.costPerGsf, 42)
    assert.equal(row.total, 42 * GSF)
  }
})

test('an overridden Total works back to a Cost/GSF and survives a missing GSF', () => {
  const before = apartmentsRow()
  const overrides = [override(before.key, 'total', 500_000)]
  const row = leavesOf(buildGrid({ ...base, overrides }).rows).find((r) => r.key === before.key)!
  assert.equal(row.total, 500_000)
  assert.equal(row.cells.model.costPerGsf, 50)
  assert.deepEqual(row.totalEdit, { original: before.total, reason: 'why' })

  const noGsf = buildGrid({ ...inputFor([1, 2], 'uf1'), overrides })
  assert.equal(leavesOf(noGsf.rows).find((r) => r.key === before.key)!.total, 500_000)
  assert.equal(noGsf.summary.total, 500_000)
  assert.equal(noGsf.summary.costPerGsf.model, null)
  // With no GSF to divide by, the average stays and the use group's Cost/GSF holds.
  const apartments = (g: typeof noGsf) => g.rows.find((r) => r.label === 'Apartments')!
  const untouched = buildGrid(inputFor([1, 2], 'uf1'))
  assert.deepEqual(apartments(noGsf).cells.model, apartments(untouched).cells.model)
  // One typed Total doesn't price the rest of its use group.
  assert.ok(noGsf.summary.incomplete.includes('Apartments'))
})

test('a value typed for one benchmark outlives the benchmark its row came from', () => {
  // Every seeded benchmark prices every code, so take one code away from Market & 5th (2).
  const { key } = apartmentsRow()
  const codeId = key.split(':').at(-1)
  const only1 = (ids: number[]) => {
    const input = inputFor(ids, 'uf1', allGsf)
    return {
      ...input,
      lineItems: input.lineItems.filter((li) => li.estimateId !== 2 || li.uf1Id !== codeId),
      overrides: [override(key, '2', 100)],
    }
  }
  const find = (ids: number[]) => leavesOf(buildGrid(only1(ids)).rows).find((r) => r.key === key)
  assert.equal(find([1, 2])!.cells[2].costPerGsf, 100)
  assert.equal(find([2])!.cells.model.costPerGsf, 100)
  // With benchmark 2 gone as well, the value applies to nothing on screen.
  assert.equal(find([]), undefined)
})

test('edits stay with the grouping they were made in and are reported elsewhere', () => {
  const { key } = apartmentsRow()
  const edits = {
    overrides: [override(key, 'model', 42)],
    customRows: [{ grouping: 'uf1', rowKey: `ug:${useGroupId('Amenity')}/uf1:x` }],
  }
  const other = inputFor([1, 2], 'uf1,mf1', allGsf)
  const grid = buildGrid({ ...other, ...edits })
  assert.deepEqual(grid.rows, buildGrid(other).rows)
  assert.deepEqual(grid.hiddenEdits, [{ groupBy: ['uf1'], overrides: 1, customRows: 1 }])
  assert.deepEqual(buildGrid({ ...base, ...edits }).hiddenEdits, [])
})

test('a custom row starts blank and counts once it has a value', () => {
  const ids = seed.sort_codes.filter((c: any) => c.sort_field_id === 'uf1').map((c: any) => c.id)
  const existing = new Set(leavesOf(buildGrid(base).rows).map((r) => r.key))
  const rowKey = ids
    .map((id: string) => `ug:${useGroupId('Apartments')}/uf1:${id}`)
    .find((k: string) => !existing.has(k))
  assert.ok(rowKey)
  const customRows = [{ grouping: 'uf1', rowKey }]
  const before = buildGrid(base)

  const blank = buildGrid({ ...base, customRows })
  const row = leavesOf(blank.rows).find((r) => r.key === rowKey)!
  assert.equal(row.custom, true)
  assert.deepEqual([row.cells.model.costPerGsf, row.total], [null, null])
  assert.equal(blank.summary.total, before.summary.total)

  // Values for a benchmark no longer in the model still count: deleting the row loses them.
  const offScreen = buildGrid({ ...base, customRows, overrides: [override(rowKey, '3', 5)] })
  const savedOn = (g: typeof blank) => leavesOf(g.rows).find((r) => r.key === rowKey)!.savedValues
  assert.deepEqual([savedOn(blank), savedOn(offScreen)], [0, 1])

  const filled = buildGrid({ ...base, customRows, overrides: [override(rowKey, 'model', 3)] })
  assertClose(filled.summary.total, before.summary.total! + 3 * GSF, 1e-4)
})

test('the footer is dollars over square feet, not a sum of rates', () => {
  const ids = [1, 2, 3, 4, 5]
  for (const groupBy of ['uf1', 'uf1,mf1']) {
    const grid = buildGrid(inputFor(ids, groupBy, allGsf))
    for (const id of ids) {
      const e = seed.benchmarked_estimates.find((b: any) => b.id === id)
      // Every line item, with or without a use group: the footer is the whole project.
      const cost = e.line_items.reduce((n: number, li: any) => n + li.total, 0)
      const sqft = e.use_group_instances.reduce((n: number, i: any) => n + i.sqft, 0)
      assertClose(grid.summary.costPerGsf[id], cost / sqft, TOLERANCE)
    }
    const total = leavesOf(grid.rows).reduce((n, r) => n + (r.total ?? 0), 0)
    assertClose(grid.summary.total, total, 1e-4)
    assert.equal(grid.summary.gsf, GSF * seed.use_groups.length)
    assert.deepEqual(grid.summary.incomplete, [])
  }
})

test('the footer names the use groups its Total is missing', () => {
  // Neither 2 nor 4 has costs outside a use group, so there's no Blank row in the way.
  const grid = buildGrid(
    inputFor([2, 4], 'uf1', [{ useGroupId: useGroupId('Apartments'), included: true, gsf: GSF }]),
  )
  assert.ok(!grid.summary.incomplete.includes('Apartments'))
  assert.ok(grid.summary.incomplete.includes('Retail'))
  const apartments = grid.rows.find((r) => r.label === 'Apartments')!
  assert.equal(grid.summary.total, apartments.total)
  assertClose(grid.summary.costPerGsf.model, apartments.cells.model.costPerGsf, TOLERANCE)
})

test('row keys only parse as a full path in their own grouping', () => {
  assert.deepEqual(parseRowKey('ug:1/uf1:a/mf1:none', ['uf1', 'mf1']), {
    useGroupId: 1,
    codeIds: ['a', ''],
  })
  for (const bad of ['ug:1', 'ug:1/uf1:a', 'ug:1/mf1:a/uf1:b', 'x/uf1:a/mf1:b', 'ug:1/uf1:/mf1:b'])
    assert.equal(parseRowKey(bad, ['uf1', 'mf1']), null)
})

test('a custom row can join an Unclassified group, but only one that exists', () => {
  const fields = new Map([
    ['a', 'uf1'],
    ['b', 'mf1'],
  ])
  const existing = new Set(['ug:1', 'ug:1/uf1:none', 'ug:2'])
  const can = (key: string) => canAddRow(key, ['uf1', 'mf1'], existing, fields)
  assert.ok(can('ug:1/uf1:a/mf1:b'))
  assert.ok(can('ug:1/uf1:none/mf1:b'))
  for (const bad of [
    'ug:2/uf1:none/mf1:b',
    'ug:1/uf1:a/mf1:none',
    'ug:1/uf1:b/mf1:a',
    'ug:9/uf1:a/mf1:b',
  ])
    assert.equal(can(bad), false)
})

// ── Costs with no use group ─────────────────────────────────────────────────
const blankRow = (grid: { rows: GridRow[] }) => grid.rows.find((r) => r.blank)
/** A benchmark's costs outside any use group, over its whole building. */
const blankRate = (id: number) => {
  const e = seed.benchmarked_estimates.find((b: any) => b.id === id)
  const cost = e.line_items
    .filter((li: any) => li.use_group_instance_id == null)
    .reduce((n: number, li: any) => n + li.total, 0)
  return cost / e.use_group_instances.reduce((n: number, i: any) => n + i.sqft, 0)
}

test('costs with no use group are spread over the whole building', () => {
  for (const groupBy of ['bid_package', 'uf1,mf1']) {
    const grid = buildGrid(inputFor([1, 2, 3, 4, 5], groupBy, allGsf))
    const row = blankRow(grid)!
    assert.equal(grid.rows.at(-1), row)
    for (const id of [1, 3, 5]) assertClose(row.cells[id].costPerGsf, blankRate(id), TOLERANCE)
    // The benchmarks that list no such costs sit out, rather than counting as $0.
    for (const id of [2, 4]) assert.equal(row.cells[id].costPerGsf, null)
    const average = (blankRate(1) + blankRate(3) + blankRate(5)) / 3
    assertClose(row.cells.model.costPerGsf, average, TOLERANCE)

    const buildingGsf = GSF * seed.use_groups.length
    assert.equal(row.gsf, buildingGsf)
    assertClose(row.total, average * buildingGsf, 1e-4)
    // The footer adds its dollars without counting the same square feet twice.
    assert.equal(grid.summary.gsf, buildingGsf)
    assertClose(grid.summary.costPerGsf.model, grid.summary.total! / buildingGsf, TOLERANCE)
  }
})

test('the Blank row follows the use groups in the model', () => {
  const some = allGsf.map((u: any) => ({
    ...u,
    included: u.useGroupId === useGroupId('Apartments'),
  }))
  const grid = buildGrid(inputFor([3], 'uf1', some))
  const apartments = grid.rows.find((r) => r.label === 'Apartments')!
  assert.equal(blankRow(grid)!.gsf, GSF)
  // A smaller scope carries its share of the building's costs, not all of them.
  for (const col of ['3', 'model'])
    assertClose(
      grid.summary.costPerGsf[col],
      apartments.cells[col].costPerGsf! + blankRate(3),
      TOLERANCE,
    )

  const none = allGsf.map((u: any) => ({ ...u, included: false }))
  assert.deepEqual(buildGrid(inputFor([3], 'uf1', none)).rows, [])
  // No GSF yet: a rate, but no Total.
  assert.equal(blankRow(buildGrid(inputFor([3], 'uf1')))!.total, null)
})

test('the Blank row takes overrides, and only shows when it has something in it', () => {
  assert.equal(blankRow(buildGrid(inputFor([2, 4], 'uf1', allGsf))), undefined)

  const { key } = blankRow(buildGrid(inputFor([1], 'uf1', allGsf)))!.children![0]
  const typed = (ids: number[]) =>
    buildGrid({ ...inputFor(ids, 'uf1', allGsf), overrides: [override(key, 'model', 0)] })
  const before = buildGrid(inputFor([1], 'uf1', allGsf))
  assertClose(typed([1]).summary.total, before.summary.total! - blankRow(before)!.total!, 1e-4)
  // It outlives the benchmark it came from, like any value typed by hand.
  assert.equal(blankRow(typed([2]))!.children![0].cells.model.costPerGsf, 0)
})
