// Cost-model derivation — the single source of truth for every number the grid
// shows. Deliberately a PURE function of the stored cost-model rows + the seeded
// catalog, so the output is deterministic and reproducible: the same inputs always
// yield the same numbers. Nothing here reads the clock, a random source, or the DB.
//
// Rates are carried at full precision and rounded only for display (fmtRate in
// src/lib/utils.ts), so they still foot after being summed or multiplied by a GSF.

import type { CostModelGrid, GridCell, GridColumn, GridRow, ModelUseGroup } from '../shared/types'
import { FIELD_TO_CODE_COLUMN, parseGrouping, type SortFieldKey } from './grouping'

/** The cost model's own column. Benchmark columns are keyed by estimate id. */
const MODEL = 'model'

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

export interface BuildGridInput {
  costModel: { id: number; name: string; groupBy: string }
  /** The benchmarks pulled into this model, in display order. */
  estimates: { id: number; name: string; location: string | null; dateCompleted: string | null }[]
  /** The tenant's use groups — the vocabulary the grid's top level is expressed in. */
  useGroups: { id: number; name: string }[]
  /** The model's stored choices. A use group with no entry is included, with no GSF. */
  modelUseGroups: { useGroupId: number; included: boolean; gsf: number | null }[]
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
    // A line item with no use group instance (the "Blank" group) has no square footage
    // to normalize against, so it can't be compared as a Cost/GSF and is left out.
    if (li.useGroupInstanceId == null) continue
    const useGroupId = instanceById.get(li.useGroupInstanceId)?.useGroupId
    if (useGroupId == null) continue
    const list = itemsByUseGroup.get(useGroupId)
    if (list) list.push(li)
    else itemsByUseGroup.set(useGroupId, [li])
  }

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
      gsf: useGroupInstances
        .filter((i) => i.estimateId === e.id)
        .reduce((sum, i) => sum + i.sqft, 0),
    })),
    { key: MODEL, kind: 'model', label: costModel.name },
  ]
  const columnKeys = columns.map((c) => c.key)

  const rows = sections.map((section) =>
    buildSectionRow({
      section,
      items: itemsByUseGroup.get(section.useGroupId) ?? [],
      groupBy,
      estimates,
      sortCodeById,
      columnKeys,
    }),
  )

  return {
    id: costModel.id,
    name: costModel.name,
    groupBy,
    useGroups: modelUseGroups,
    columns,
    rows,
  }
}

interface RowArgs {
  section: UseGroupSection
  items: LineItemRow[]
  groupBy: SortFieldKey[]
  estimates: BuildGridInput['estimates']
  sortCodeById: BuildGridInput['sortCodeById']
  columnKeys: string[]
}

/** A use group's section row, and the sort-code rows beneath it. */
function buildSectionRow(args: RowArgs): GridRow {
  const { section, items, columnKeys } = args
  const key = `ug:${section.useGroupId}`
  return {
    // The use group names itself; there's no one benchmark behind the row to credit.
    ...groupRow(key, 0, section.label, null, buildCodeRows(args, items, 0, key), columnKeys),
    useGroupId: section.useGroupId,
    gsf: section.gsf,
  }
}

/**
 * The rows for one level of the grouping, and everything nested below it. A row's key is
 * its path ("ug:1/uf1:…/mf1:…"), so one code under two parents makes two distinct rows.
 */
function buildCodeRows(
  args: RowArgs,
  items: LineItemRow[],
  depth: number,
  parentKey: string,
): GridRow[] {
  const { section, groupBy, estimates, sortCodeById, columnKeys } = args
  const field = groupBy[depth]
  const codeColumn = FIELD_TO_CODE_COLUMN[field]

  // Partition by the sort code carried on this level's field. Items with no code on that
  // field land in one "Unclassified" row.
  const byCode = new Map<string, LineItemRow[]>()
  for (const li of items) {
    const codeId = li[codeColumn] ?? ''
    const list = byCode.get(codeId)
    if (list) list.push(li)
    else byCode.set(codeId, [li])
  }

  return [...byCode.entries()]
    .map(([codeId, codeItems]): GridRow => {
      const code = sortCodeById.get(codeId)
      const key = `${parentKey}/${field}:${codeId || 'none'}`
      const label = code ? code.key : 'Unclassified'
      const description = code ? code.description : null

      if (depth < groupBy.length - 1) {
        const children = buildCodeRows(args, codeItems, depth + 1, key)
        return {
          ...groupRow(key, depth + 1, label, description, children, columnKeys),
          useGroupId: section.useGroupId,
        }
      }

      const cells = leafCells(codeItems, section, estimates)
      const rate = cells[MODEL].costPerGsf
      return {
        key,
        level: depth + 1,
        kind: 'leaf',
        label,
        description,
        cells,
        useGroupId: section.useGroupId,
        gsf: null,
        // Without a GSF there is no total yet, which is a blank rather than a $0.
        total: rate != null && section.gsf != null ? rate * section.gsf : null,
      }
    })
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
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
): Record<string, GridCell> {
  const costByEstimate = new Map<number, number>()
  for (const li of items) {
    costByEstimate.set(li.estimateId, (costByEstimate.get(li.estimateId) ?? 0) + li.total)
  }

  const cells: Record<string, GridCell> = {}
  for (const e of estimates) {
    const sqft = section.sqftByEstimate.get(e.id)
    const cost = costByEstimate.get(e.id)
    // A benchmark with no square footage in this use group has nothing to divide by,
    // and one that priced nothing under this code has nothing to divide — either way
    // it has no figure to compare, which is a blank cell rather than a $0.
    cells[String(e.id)] = { costPerGsf: sqft && cost != null ? cost / sqft : null }
  }

  // Averaged over every comparable that carries this use group. One that priced nothing
  // under this code shows a blank but counts as $0: it built the space without that
  // scope. Skipping it instead would average each row over a different set of
  // comparables, and the rows would add up to more than any of them cost. Comparables
  // without the use group at all sit out.
  const carriers = estimates.filter((e) => section.sqftByEstimate.get(e.id))
  const rates = carriers.map((e) => cells[String(e.id)].costPerGsf)
  cells[MODEL] = {
    costPerGsf: rates.some((r) => r != null)
      ? rates.reduce<number>((sum, r) => sum + (r ?? 0), 0) / rates.length
      : null,
  }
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
