import { useMemo, useState } from 'react'
import { AgGridReact } from 'ag-grid-react'
import {
  AllCommunityModule,
  ModuleRegistry,
  themeQuartz,
  type CellClassParams,
  type CellEditRequestEvent,
  type CellKeyDownEvent,
  type ColDef,
  type ICellRendererParams,
  type ValueGetterParams,
} from 'ag-grid-community'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { CostModelGrid, GridCell, GridRow } from '../../shared/types'
import { fmtInt, fmtMoney, fmtMonthYear, fmtRate } from '../lib/utils'

ModuleRegistry.registerModules([AllCommunityModule])

const theme = themeQuartz.withParams({
  fontFamily: 'ui-sans-serif, system-ui, sans-serif',
  fontSize: 13,
  headerHeight: 52,
  rowHeight: 32,
  spacing: 5,
  borderColor: 'hsl(220 13% 91%)',
  headerBackgroundColor: 'hsl(220 14% 98%)',
  oddRowBackgroundColor: 'hsl(220 14% 99.6%)',
})

/** Group rows are shaded by depth, so nested groups stay distinct from their section. */
const groupClass = (row: FlatRow | undefined) =>
  row?.kind === 'group' ? (row.level === 0 ? 'cm-group-0' : 'cm-group-1') : ''

/** Column id of the model's one editable column. */
const GSF = 'gsf'

/** Shared by the model's GSF and Total columns, matching its Cost/GSF column. */
const modelColumn: ColDef<FlatRow> = {
  type: 'rightAligned',
  cellClass: (p: CellClassParams<FlatRow>) =>
    `ag-right-aligned-cell tabular-nums cm-col-model ${groupClass(p.data)}`,
}

/**
 * A row as AG Grid sees it. Row grouping is an Enterprise feature, so we keep the
 * grouping ourselves: the server hands us a tree (GridRow.children), we flatten it
 * to the visible rows and render the expand/collapse affordance in the Scope cell.
 */
interface FlatRow {
  key: string
  level: number
  label: string
  description: string | null
  kind: 'group' | 'leaf'
  hasChildren: boolean
  collapsed: boolean
  cells: Record<string, GridCell>
  useGroupId: number
  gsf: number | null
  total: number | null
}

export function CostGrid({
  grid,
  onGsfChange,
}: {
  grid: CostModelGrid
  /** Hands over the GSF as typed; the caller parses, saves and reports problems. */
  onGsfChange: (useGroupId: number, text: string) => void
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())

  const rows = useMemo(() => flatten(grid.rows, collapsed), [grid.rows, collapsed])

  const toggle = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const columnDefs = useMemo<ColDef<FlatRow>[]>(() => {
    const rateColumn = (colKey: string, isModel: boolean): ColDef<FlatRow> => ({
      colId: colKey,
      // The model's own column is the answer being built, so give it a little more
      // room than the comparables it averages.
      width: isModel ? 190 : 160,
      minWidth: 140,
      type: 'rightAligned',
      // Project names are long; wrap them rather than truncating a comparable's
      // identity down to "Riverside Apartment…".
      wrapHeaderText: true,
      autoHeaderHeight: true,
      cellClass: (p: CellClassParams<FlatRow>) =>
        [
          // `type: 'rightAligned'` sets a cellClass of its own, which ours would
          // otherwise replace — so re-add its alignment class here.
          'ag-right-aligned-cell',
          'tabular-nums',
          isModel ? 'cm-col-model' : '',
          groupClass(p.data),
        ]
          .filter(Boolean)
          .join(' '),
      valueGetter: (p: ValueGetterParams<FlatRow>) => p.data?.cells[colKey]?.costPerGsf ?? null,
      valueFormatter: (p: { value: number | null }) => fmtRate(p.value),
    })

    return [
      {
        colId: 'scope',
        headerName: 'Scope',
        // The one thing that must stay on screen while you scroll across comparables.
        pinned: 'left',
        width: 320,
        minWidth: 280,
        cellRenderer: ScopeCell,
        cellRendererParams: { toggle },
        cellClass: (p: CellClassParams<FlatRow>) => groupClass(p.data),
      },
      // Benchmark columns first, then the cost model's own — the server hands the
      // columns over in that order.
      ...grid.columns.map((col) => {
        const isModel = col.kind === 'model'
        return {
          ...rateColumn(col.key, isModel),
          headerName: isModel ? `${col.label} $/GSF` : col.label,
          headerTooltip: isModel
            ? 'Averaged from the benchmarks to the left. A dash counts as $0 if that benchmark has the use group; otherwise it is left out.'
            : [col.location, fmtMonthYear(col.dateCompleted), `${fmtInt(col.gsf)} GSF`]
                .filter(Boolean)
                .join(' · '),
        }
      }),
      {
        ...modelColumn,
        colId: GSF,
        headerName: 'GSF',
        headerTooltip:
          'The new project’s square footage for each use group. Type a number to set it.',
        width: 130,
        minWidth: 110,
        // Square footage belongs to the use group, so only its row takes one.
        editable: (p) => p.data?.level === 0,
        singleClickEdit: true,
        cellEditor: 'agTextCellEditor',
        cellDataType: false,
        cellRenderer: GsfCell,
        valueGetter: (p) => p.data?.gsf ?? null,
      },
      {
        ...modelColumn,
        colId: 'total',
        headerName: 'Total',
        headerTooltip: 'Cost/GSF × the use group’s GSF. Set a GSF to see it.',
        width: 150,
        minWidth: 130,
        valueGetter: (p) => p.data?.total ?? null,
        valueFormatter: (p) => fmtMoney(p.value),
      },
    ]
  }, [grid.columns])

  // The grid never edits its own rows (readOnlyEdit): it asks, and the saved value comes
  // back with the re-derived grid. A rejected edit therefore leaves the old number.
  const onCellEditRequest = (e: CellEditRequestEvent<FlatRow>) => {
    const text = String(e.newValue ?? '')
    if (text !== String(e.oldValue ?? '')) onGsfChange(e.data.useGroupId, text)
  }

  // Enter/Space on a group row expands or collapses it, so the grouping is reachable
  // without going back to the mouse.
  const onCellKeyDown = (e: CellKeyDownEvent<FlatRow>) => {
    // In the GSF column those keys belong to editing.
    if (e.column.getColId() === GSF) return
    const key = (e.event as KeyboardEvent).key
    if ((key === 'Enter' || key === ' ') && e.data?.hasChildren) {
      e.event?.preventDefault()
      toggle(e.data.key)
    }
  }

  return (
    <div className="h-full w-full">
      <AgGridReact<FlatRow>
        theme={theme}
        columnDefs={columnDefs}
        rowData={rows}
        getRowId={(p) => p.data.key}
        getRowClass={(p) => groupClass(p.data)}
        onCellKeyDown={onCellKeyDown}
        readOnlyEdit
        onCellEditRequest={onCellEditRequest}
        stopEditingWhenCellsLoseFocus
        tooltipShowDelay={300}
        overlayNoRowsTemplate="No use groups in this cost model — pick some in the toolbar."
        defaultColDef={{ suppressMovable: true, resizable: true, sortable: false }}
      />
    </div>
  )
}

/** The model's GSF, drawn as a field so it reads as editable even while empty. */
function GsfCell({ data }: ICellRendererParams<FlatRow>) {
  if (data?.level !== 0) return null
  return (
    <span className={data.gsf == null ? 'cm-gsf-field cm-gsf-empty' : 'cm-gsf-field'}>
      {data.gsf == null ? 'Set GSF' : fmtInt(data.gsf)}
    </span>
  )
}

type ScopeCellParams = ICellRendererParams<FlatRow> & { toggle: (key: string) => void }

function ScopeCell({ data, toggle }: ScopeCellParams) {
  if (!data) return null
  // Label and detail read as one line: "0330 - Concrete". A use group section is just
  // its own name, so it renders as "Apartments".
  const text = data.description ? `${data.label} - ${data.description}` : data.label
  return (
    <div className="flex items-center" style={{ paddingLeft: data.level * 16 }}>
      {data.hasChildren ? (
        <button
          tabIndex={-1}
          onClick={() => toggle(data.key)}
          className="mr-1 grid h-4 w-4 shrink-0 place-items-center rounded hover:bg-black/5"
          aria-label={data.collapsed ? 'Expand' : 'Collapse'}
        >
          {data.collapsed ? (
            <ChevronRight className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
      ) : (
        // Keeps every label's left edge aligned, chevron or not.
        <span className="mr-1 inline-block w-4 shrink-0" />
      )}
      <span className="truncate" title={text}>
        {text}
      </span>
    </div>
  )
}

/** Depth-first flatten of the row tree, skipping the children of collapsed rows. */
function flatten(rows: GridRow[], collapsed: Set<string>): FlatRow[] {
  const out: FlatRow[] = []
  const walk = (row: GridRow) => {
    const isCollapsed = collapsed.has(row.key)
    out.push({
      key: row.key,
      level: row.level,
      label: row.label,
      description: row.description,
      kind: row.kind,
      hasChildren: !!row.children?.length,
      collapsed: isCollapsed,
      cells: row.cells,
      useGroupId: row.useGroupId,
      gsf: row.gsf,
      total: row.total,
    })
    if (!isCollapsed) row.children?.forEach(walk)
  }
  rows.forEach(walk)
  return out
}
