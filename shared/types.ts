// Row types are inferred from the Drizzle schema (server/schema.ts) so the DB
// shape and the client's types can't drift. Everything here is type-only, so
// nothing ends up in the client bundle.
export type {
  UseGroup,
  SortField,
  SortCode,
  BenchmarkedEstimate,
  UseGroupInstance,
  LineItem,
  CostModel,
  CostModelEstimate,
  CostModelUseGroup,
  CostModelOverride,
  CostModelCustomRow,
} from '../server/schema'

// ─────────────────────────────────────────────────────────────────────────────
// API view types — the shapes the endpoints return, shared with the client.
// These are NOT table rows: the grid below is derived on every read (see
// server/costModel.ts), so none of it is stored.
// ─────────────────────────────────────────────────────────────────────────────

/** A benchmarked estimate as the picker lists it. */
export interface BenchmarkSummary {
  id: number
  name: string
  location: string | null
  /** ISO 8601 timestamp in UTC. */
  dateCompleted: string | null
  /** Sum of every line item — what the whole project priced at. */
  total: number
  /** Sum of every use group instance's square footage. */
  gsf: number
  /** Its use groups, each with the instances that make it up. */
  useGroups: {
    id: number
    name: string
    sqft: number
    instances: { name: string; sqft: number }[]
  }[]
}

/** A cost model in the list view. */
export interface CostModelSummary {
  id: number
  name: string
  createdAt: string
  estimateCount: number
}

/** One column of the grid: the cost model itself, or one benchmark. */
export interface GridColumn {
  key: string
  kind: 'model' | 'benchmark'
  label: string
  location?: string | null
  dateCompleted?: string | null
  /** Benchmarks only: the estimate's total square footage. */
  gsf?: number
}

/** One (row, column) intersection. Cost/GSF in dollars per square foot. */
export interface GridCell {
  costPerGsf: number | null
  /** Set when the estimator typed this value. */
  edit?: CellEdit
  /** The benchmark doesn't have this use group, so there's no Cost/GSF to give it. */
  absent?: boolean
  /** Worked back from a typed Total rather than averaged. */
  fromTotal?: boolean
}

/** What an override replaced, and why. */
export interface CellEdit {
  /** The derived value underneath, which resetting brings back. */
  original: number | null
  reason: string | null
}

/** The footer: each column over the whole model. */
export interface GridSummary {
  /** Cost ÷ square footage across use groups. Rates don't add up when the areas differ. */
  costPerGsf: Record<string, number | null>
  gsf: number | null
  total: number | null
  /** Included use groups missing a Total or a GSF, so a partial sum can't pass for complete. */
  incomplete: string[]
}

/** Overrides and custom rows made under another grouping, which this one can't show. */
export interface HiddenEdits {
  groupBy: string[]
  overrides: number
  customRows: number
}

/**
 * A row of the grid. `level` is the nesting depth (0 = top level) and `children`
 * holds a group row's rows — AG Grid Community has no row grouping, so the client
 * flattens this tree itself (see src/components/CostGrid.tsx).
 */
export interface GridRow {
  /** Stable, derived identity — also the row id AG Grid tracks. */
  key: string
  level: number
  kind: 'group' | 'leaf'
  label: string
  /** Sort-code rows: the code's description ("Concrete"). */
  description: string | null
  cells: Record<string, GridCell>
  /** The tenant use group this row sits in. */
  useGroupId: number
  /** Use group rows: the cost model's own GSF for it. Null on leaves, or until it's set. */
  gsf: number | null
  /** The model's Cost/GSF × its GSF for the use group. Null while either is missing. */
  total: number | null
  /** Set when the estimator typed the Total; the Cost/GSF is then worked back from it. */
  totalEdit?: CellEdit
  /** Added by the estimator, with no benchmark behind it. */
  custom?: boolean
  /** Custom rows: values saved on it, including for benchmarks since taken out of the model. */
  savedValues?: number
  /** The "Blank" row: costs no use group carries, so its GSF is the whole building's. */
  blank?: boolean
  children?: GridRow[]
}

/** A tenant use group as one cost model sees it. */
export interface ModelUseGroup {
  id: number
  name: string
  included: boolean
  gsf: number | null
}

/** Everything the workspace needs to render one cost model. */
export interface CostModelGrid {
  id: number
  name: string
  /** The sort fields grouped below the use group level, outermost first. */
  groupBy: string[]
  /** Every tenant use group, including those the model leaves out. */
  useGroups: ModelUseGroup[]
  columns: GridColumn[]
  rows: GridRow[]
  summary: GridSummary
  hiddenEdits: HiddenEdits[]
}
