// Cost-model derivation — the single source of truth for every number the grid
// shows. Deliberately a PURE function of the stored cost-model rows + the seeded
// catalog, so the output is deterministic and reproducible: the same inputs always
// yield the same numbers. Nothing here reads the clock, a random source, or the DB.
//
// Rates are carried at full precision and rounded only for display (fmtRate in
// src/lib/utils.ts), so they still foot after being summed or multiplied by a GSF.

import type {
  CostModelGrid,
  GridCell,
  GridColumn,
  GridRow,
  GridSummary,
  HiddenEdits,
  ModelUseGroup,
} from '../shared/types'
import {
  FIELD_TO_CODE_COLUMN,
  formatGrouping,
  formatRowKey,
  parseGrouping,
  parseRowKey,
  type CodePath,
  type SortFieldKey,
} from './grouping'

/** The cost model's own column. Benchmark columns are keyed by estimate id. */
const MODEL = 'model'
/** The column key an overridden Total is stored under. */
const TOTAL = 'total'
/** Stands in for a use group id on the "Blank" row. Real ids start at 1. */
const NO_USE_GROUP = 0

export interface InstanceRow {
  id: number
  estimateId: number
  useGroupId: number
  name: string
  sqft: number
}

export interface LineItemRow {
  estimateId: number
  useGroupInstanceId: number | null
  total: number
  uf1Id: string | null
  mf1Id: string | null
  bidPackageId: string | null
}

export interface OverrideRow {
  grouping: string
  rowKey: string
  columnKey: string
  value: number
  reason: string | null
}

export interface BuildGridInput {
  costModel: { id: number; name: string; groupBy: string }
  /** The benchmarks pulled into this model, in display order. */
  estimates: { id: number; name: string; location: string | null; dateCompleted: string | null }[]
  /** The tenant's use groups — the vocabulary the grid's top level is expressed in. */
  useGroups: { id: number; name: string }[]
  /** The model's stored choices. A use group with no entry is included, with no GSF. */
  modelUseGroups: { useGroupId: number; included: boolean; gsf: number | null }[]
  /** Values typed over cells, and rows added by hand — under every grouping. */
  overrides: OverrideRow[]
  customRows: { grouping: string; rowKey: string }[]
  /** Every use group instance of those benchmarks. */
  useGroupInstances: InstanceRow[]
  /** Every line item of those benchmarks. */
  lineItems: LineItemRow[]
  sortCodeById: Map<string, { key: string; description: string; sortFieldId: string }>
}

/**
 * One top-level section of the grid: a tenant use group, the level a cost model is
 * expressed in.
 *
 * This is where the catalog's shape and the cost model's part ways. A benchmark prices
 * its costs against use group *instances* — "Luxury Apts", "Affordable Units" — and can
 * carry several of the same use group. A cost model has no instances, so every instance
 * of a use group inside one benchmark rolls up into that benchmark's single figure for
 * it: the instances' costs over the instances' square footage.
 */
interface UseGroupSection {
  useGroupId: number
  /** The tenant use group's name, e.g. "Apartments". */
  label: string
  /** Square footage this use group carries in each benchmark — the column's denominator. */
  sqftByEstimate: Map<number, number>
  /** The cost model's own square footage for it, once the estimator has set one. */
  gsf: number | null
  /** Costs that belong to no use group, measured against the whole building. */
  blank?: boolean
}

export function buildGrid(input: BuildGridInput): CostModelGrid {
  const { costModel, estimates, useGroups, useGroupInstances, lineItems, sortCodeById } = input
  const groupBy = parseGrouping(costModel.groupBy)

  const stored = new Map(input.modelUseGroups.map((m) => [m.useGroupId, m]))
  const modelUseGroups: ModelUseGroup[] = useGroups
    .map((u) => ({
      id: u.id,
      name: u.name,
      included: stored.get(u.id)?.included ?? true,
      gsf: stored.get(u.id)?.gsf ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
  const instanceById = new Map(useGroupInstances.map((inst) => [inst.id, inst]))

  // Roll the instances up: square footage per use group, per benchmark.
  const sqftByUseGroup = new Map<number, Map<number, number>>()
  for (const inst of useGroupInstances) {
    let byEstimate = sqftByUseGroup.get(inst.useGroupId)
    if (!byEstimate) sqftByUseGroup.set(inst.useGroupId, (byEstimate = new Map()))
    byEstimate.set(inst.estimateId, (byEstimate.get(inst.estimateId) ?? 0) + inst.sqft)
  }

  // …and the line items with them, from the instance they were priced against to the
  // use group that instance belongs to.
  const itemsByUseGroup = new Map<number, LineItemRow[]>()
  for (const li of lineItems) {
    const useGroupId =
      li.useGroupInstanceId == null
        ? NO_USE_GROUP
        : instanceById.get(li.useGroupInstanceId)?.useGroupId
    if (useGroupId == null) continue
    const list = itemsByUseGroup.get(useGroupId)
    if (list) list.push(li)
    else itemsByUseGroup.set(useGroupId, [li])
  }

  // Costs with no use group (general conditions, insurance) serve the whole building, so
  // that's the square footage they're spread over. Only benchmarks that list such costs
  // get one: for the rest we can't tell "none" from "priced into other lines", so they sit
  // out of the average rather than counting as $0.
  const buildingSqft = (estimateId: number) =>
    useGroupInstances.filter((i) => i.estimateId === estimateId).reduce((n, i) => n + i.sqft, 0)
  const blankItems = itemsByUseGroup.get(NO_USE_GROUP) ?? []
  sqftByUseGroup.set(
    NO_USE_GROUP,
    new Map(blankItems.map((li) => [li.estimateId, buildingSqft(li.estimateId)])),
  )

  // The use groups the estimator chose, not whichever the benchmarks happen to carry:
  // one with nothing to compare against still needs a row to hold its GSF.
  const sections: UseGroupSection[] = modelUseGroups
    .filter((u) => u.included)
    .map((u) => ({
      useGroupId: u.id,
      label: u.name,
      sqftByEstimate: sqftByUseGroup.get(u.id) ?? new Map(),
      gsf: u.gsf,
    }))

  const columns: GridColumn[] = [
    ...estimates.map((e) => ({
      key: String(e.id),
      kind: 'benchmark' as const,
      label: e.name,
      location: e.location,
      dateCompleted: e.dateCompleted,
      gsf: buildingSqft(e.id),
    })),
    { key: MODEL, kind: 'model', label: costModel.name },
  ]
  const columnKeys = columns.map((c) => c.key)

  // Edits belong to the grouping they were made in; the rest are reported, not applied.
  const grouping = formatGrouping(groupBy)
  const overrides = new Map<string, Map<string, OverrideRow>>()
  for (const o of input.overrides) {
    if (o.grouping !== grouping) continue
    const byColumn = overrides.get(o.rowKey) ?? new Map<string, OverrideRow>()
    overrides.set(o.rowKey, byColumn.set(o.columnKey, o))
  }

  // Rows no line item asks for: the estimator's own, and any holding a typed value that
  // still counts. The latter must outlive the benchmark they came from, or removing a
  // benchmark would silently drop a number someone set by hand.
  const addedKeys = new Set(
    input.customRows.filter((r) => r.grouping === grouping).map((r) => r.rowKey),
  )
  const keptKeys = [...overrides]
    .filter(([rowKey, byColumn]) => {
      const sqft = sqftByUseGroup.get(parseRowKey(rowKey, groupBy)?.useGroupId ?? 0)
      return [...byColumn.keys()].some(
        (column) => column === MODEL || column === TOTAL || sqft?.get(Number(column)),
      )
    })
    .map(([rowKey]) => rowKey)

  // Shown when there's something in it, below the use groups it's spread across.
  const blankKey = `ug:${NO_USE_GROUP}/`
  if (
    sections.length &&
    (blankItems.length || [...addedKeys, ...keptKeys].some((key) => key.startsWith(blankKey)))
  )
    sections.push({
      useGroupId: NO_USE_GROUP,
      label: 'Blank',
      sqftByEstimate: sqftByUseGroup.get(NO_USE_GROUP)!,
      gsf: sumPresent(sections.map((s) => s.gsf)),
      blank: true,
    })

  const rows = sections.map((section) => {
    const leaves = new Map<string, Leaf>()
    const leafAt = (codeIds: CodePath): Leaf => {
      const key = formatRowKey(section.useGroupId, groupBy, codeIds)
      let leaf = leaves.get(key)
      if (!leaf) leaves.set(key, (leaf = { key, codeIds, items: [], custom: false }))
      return leaf
    }
    for (const li of itemsByUseGroup.get(section.useGroupId) ?? [])
      leafAt(groupBy.map((field) => li[FIELD_TO_CODE_COLUMN[field]] ?? '')).items.push(li)
    for (const key of [...addedKeys, ...keptKeys]) {
      const path = parseRowKey(key, groupBy)
      if (path?.useGroupId !== section.useGroupId) continue
      const leaf = leafAt(path.codeIds)
      leaf.custom = addedKeys.has(key) && !leaf.items.length
    }
    return buildSectionRow({
      section,
      leaves: [...leaves.values()],
      groupBy,
      estimates,
      sortCodeById,
      columnKeys,
      overrides,
    })
  })

  return {
    id: costModel.id,
    name: costModel.name,
    groupBy,
    useGroups: modelUseGroups,
    columns,
    rows,
    summary: buildSummary(rows, sections, estimates),
    hiddenEdits: hiddenEdits(input, grouping),
  }
}

/** A lowest-level row before it's priced: its place in the grouping and what's in it. */
interface Leaf {
  key: string
  codeIds: CodePath
  items: LineItemRow[]
  custom: boolean
}

interface RowArgs {
  section: UseGroupSection
  leaves: Leaf[]
  groupBy: SortFieldKey[]
  estimates: BuildGridInput['estimates']
  sortCodeById: BuildGridInput['sortCodeById']
  columnKeys: string[]
  /** This grouping's overrides, by row key and then column key. */
  overrides: Map<string, Map<string, OverrideRow>>
}

/** A use group's section row, and the sort-code rows beneath it. */
function buildSectionRow(args: RowArgs): GridRow {
  const { section, leaves, columnKeys } = args
  const key = `ug:${section.useGroupId}`
  return {
    // The use group names itself; there's no one benchmark behind the row to credit.
    ...groupRow(
      key,
      0,
      section.label,
      section.blank ? 'No use group' : null,
      buildCodeRows(args, leaves, 0, key),
      columnKeys,
    ),
    useGroupId: section.useGroupId,
    gsf: section.gsf,
    blank: section.blank,
  }
}

/**
 * The rows for one level of the grouping, and everything nested below it. A row's key is
 * its path ("ug:1/uf1:…/mf1:…"), so one code under two parents makes two distinct rows.
 */
function buildCodeRows(args: RowArgs, leaves: Leaf[], depth: number, parentKey: string): GridRow[] {
  const { section, groupBy, sortCodeById, columnKeys } = args

  // Partition by this level's sort code. Items with no code on the field land in one
  // "Unclassified" row.
  const byCode = new Map<string, Leaf[]>()
  for (const leaf of leaves) {
    const codeId = leaf.codeIds[depth]
    const list = byCode.get(codeId)
    if (list) list.push(leaf)
    else byCode.set(codeId, [leaf])
  }

  return [...byCode.entries()]
    .map(([codeId, codeLeaves]): GridRow => {
      const code = sortCodeById.get(codeId)
      const key = `${parentKey}/${groupBy[depth]}:${codeId || 'none'}`
      const label = code ? code.key : 'Unclassified'
      const description = code ? code.description : null

      if (depth < groupBy.length - 1) {
        const children = buildCodeRows(args, codeLeaves, depth + 1, key)
        return {
          ...groupRow(key, depth + 1, label, description, children, columnKeys),
          useGroupId: section.useGroupId,
        }
      }
      // At the last level a path identifies exactly one leaf.
      return {
        key,
        level: depth + 1,
        kind: 'leaf',
        label,
        description,
        useGroupId: section.useGroupId,
        gsf: null,
        ...priceLeaf(codeLeaves[0], args),
      }
    })
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
}

/** A lowest-level row's numbers: derived first, then whatever the estimator typed over. */
function priceLeaf(
  leaf: Leaf,
  { section, estimates, overrides }: RowArgs,
): Pick<GridRow, 'cells' | 'total' | 'totalEdit' | 'custom' | 'savedValues'> {
  const typed = overrides.get(leaf.key)
  const cells = leafCells(leaf.items, section, estimates, typed)
  const added = leaf.custom ? { custom: true, savedValues: typed?.size ?? 0 } : {}
  // Without a GSF there is no total yet, which is a blank rather than a $0.
  const totalFor = (rate: number | null) =>
    rate != null && section.gsf != null ? rate * section.gsf : null

  const typedTotal = typed?.get(TOTAL)
  if (!typedTotal) return { cells, total: totalFor(cells[MODEL].costPerGsf), ...added }

  // A typed Total stands on its own, and the Cost/GSF is whatever it works out to. With no
  // GSF to divide by, the average stays: blanking it would lower the rows above.
  const original = totalFor(cells[MODEL].costPerGsf)
  if (section.gsf != null)
    cells[MODEL] = { costPerGsf: typedTotal.value / section.gsf, fromTotal: true }
  return {
    cells,
    total: typedTotal.value,
    totalEdit: { original, reason: typedTotal.reason },
    ...added,
  }
}

/** A row that only sums the rows beneath it, so every level of the grid foots. */
function groupRow(
  key: string,
  level: number,
  label: string,
  description: string | null,
  children: GridRow[],
  columnKeys: string[],
): Omit<GridRow, 'useGroupId'> {
  return {
    key,
    level,
    kind: 'group',
    label,
    description,
    cells: summarize(children, columnKeys),
    gsf: null,
    total: sumPresent(children.map((child) => child.total)),
    children,
  }
}

/**
 * Cost/GSF per column for one sort-code row: each benchmark's cost for the row over the
 * square footage that benchmark carries in this use group, and the cost model's own
 * value — the average of the comparables, which is where the estimator starts from.
 */
function leafCells(
  items: LineItemRow[],
  section: UseGroupSection,
  estimates: BuildGridInput['estimates'],
  typed: Map<string, OverrideRow> | undefined,
): Record<string, GridCell> {
  const costByEstimate = new Map<number, number>()
  for (const li of items) {
    costByEstimate.set(li.estimateId, (costByEstimate.get(li.estimateId) ?? 0) + li.total)
  }
  const withOverride = (columnKey: string, derived: number | null): GridCell => {
    const o = typed?.get(columnKey)
    return o
      ? { costPerGsf: o.value, edit: { original: derived, reason: o.reason } }
      : { costPerGsf: derived }
  }

  const cells: Record<string, GridCell> = {}
  for (const e of estimates) {
    const sqft = section.sqftByEstimate.get(e.id)
    const cost = costByEstimate.get(e.id)
    // A benchmark with no square footage in this use group has nothing to divide by,
    // and one that priced nothing under this code has nothing to divide — either way
    // it has no figure to compare, which is a blank cell rather than a $0.
    cells[String(e.id)] = sqft
      ? withOverride(String(e.id), cost != null ? cost / sqft : null)
      : { costPerGsf: null, absent: true }
  }

  // Averaged over every comparable that carries this use group. One that priced nothing
  // under this code shows a blank but counts as $0: it built the space without that
  // scope. Skipping it instead would average each row over a different set of
  // comparables, and the rows would add up to more than any of them cost. Comparables
  // without the use group at all sit out.
  const carriers = estimates.filter((e) => section.sqftByEstimate.get(e.id))
  const rates = carriers.map((e) => cells[String(e.id)].costPerGsf)
  const average = rates.some((r) => r != null)
    ? rates.reduce<number>((sum, r) => sum + (r ?? 0), 0) / rates.length
    : null
  cells[MODEL] = withOverride(MODEL, average)
  return cells
}

/**
 * A group row's figure for each column: the SUM of the rows beneath it. Every row in a
 * use group is divided by the same square footage, so their Cost/GSFs add up — $10/SF of
 * concrete plus $5/SF of steel is $15/SF of building. (Averaging them would answer
 * "what does a typical bid package cost", and change with how finely you group.)
 */
function summarize(children: GridRow[], columnKeys: string[]): Record<string, GridCell> {
  const cells: Record<string, GridCell> = {}
  for (const key of columnKeys) {
    cells[key] = { costPerGsf: sumPresent(children.map((child) => child.cells[key]?.costPerGsf)) }
  }
  return cells
}

/** The sum of the values that exist, or null when none do. */
function sumPresent(values: (number | null | undefined)[]): number | null {
  const present = values.filter((v): v is number => v != null)
  return present.length ? present.reduce((sum, v) => sum + v, 0) : null
}

/**
 * The footer: what each column comes to across every use group in the model. The Blank row
 * covers the same square feet as the use groups, not more of them, so its Cost/GSF is added
 * on top and its GSF is never counted again.
 */
function buildSummary(
  allRows: GridRow[],
  sections: UseGroupSection[],
  estimates: BuildGridInput['estimates'],
): GridSummary {
  const blank = allRows.find((row) => row.blank)
  const rows = allRows.filter((row) => !row.blank)
  const plusBlank = (rate: number | null, blankRate: number | null | undefined) =>
    rate != null ? rate + (blankRate ?? 0) : null

  const costPerGsf: Record<string, number | null> = {}
  for (const e of estimates) {
    // Back to dollars before adding up: a rate over 90,000 SF of apartments and one over
    // 5,000 SF of retail can't be summed or averaged as they stand.
    const sqft = sumPresent(rows.map((_, i) => sections[i].sqftByEstimate.get(e.id)))
    const cost = sumPresent(
      rows.map((row, i) => {
        const rate = row.cells[String(e.id)]?.costPerGsf
        return rate != null ? rate * (sections[i].sqftByEstimate.get(e.id) ?? 0) : null
      }),
    )
    costPerGsf[String(e.id)] = plusBlank(
      sqft && cost != null ? cost / sqft : null,
      blank?.cells[String(e.id)]?.costPerGsf,
    )
  }

  const priced = rows.filter((row) => row.total != null)
  const useGroupTotal = sumPresent(priced.map((row) => row.total))
  const pricedGsf = priced.every((row) => row.gsf != null)
    ? sumPresent(priced.map((row) => row.gsf))
    : null
  costPerGsf[MODEL] = plusBlank(
    useGroupTotal != null && pricedGsf ? useGroupTotal / pricedGsf : null,
    blank?.total != null && blank.gsf ? blank.total / blank.gsf : null,
  )

  return {
    costPerGsf,
    gsf: sumPresent(rows.map((row) => row.gsf)),
    total: sumPresent([useGroupTotal, blank?.total]),
    // A Total typed before there's a GSF prices one row, not the use group around it.
    incomplete: rows.filter((row) => row.total == null || row.gsf == null).map((row) => row.label),
  }
}

/** What's waiting under the groupings that aren't on screen, one entry per grouping. */
function hiddenEdits(input: BuildGridInput, active: string): HiddenEdits[] {
  const byGrouping = new Map<string, HiddenEdits>()
  const entry = (grouping: string) => {
    let e = byGrouping.get(grouping)
    if (!e)
      byGrouping.set(
        grouping,
        (e = { groupBy: parseGrouping(grouping), overrides: 0, customRows: 0 }),
      )
    return e
  }
  for (const o of input.overrides) if (o.grouping !== active) entry(o.grouping).overrides++
  for (const r of input.customRows) if (r.grouping !== active) entry(r.grouping).customRows++
  return [...byGrouping.values()]
}
