import { useMemo, useRef, useState } from 'react'
import { AgGridReact } from 'ag-grid-react'
import {
  AllCommunityModule,
  ModuleRegistry,
  themeQuartz,
  type CellEditingStartedEvent,
  type CellEditRequestEvent,
  type CellFocusedEvent,
  type CellKeyDownEvent,
  type ColDef,
  type ColGroupDef,
  type ICellRendererParams,
} from 'ag-grid-community'
import { ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react'
import type { CellEdit, CostModelGrid, GridCell, GridRow } from '../../shared/types'
import type { Catalog } from '../lib/api'
import { fmtInt, fmtMoney, fmtMonthYear, fmtRate } from '../lib/utils'
import { AddRowDialog } from './AddRowDialog'
import { EditBar, type SelectedEdit } from './EditBar'

ModuleRegistry.registerModules([AllCommunityModule])

const theme = themeQuartz.withParams({
  fontFamily: 'ui-sans-serif, system-ui, sans-serif',
  fontSize: 13,
  headerHeight: 32,
  rowHeight: 32,
  spacing: 5,
  borderColor: 'hsl(220 13% 91%)',
  headerBackgroundColor: 'hsl(220 14% 98%)',
  oddRowBackgroundColor: 'hsl(220 14% 99.6%)',
})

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
  kind: 'group' | 'leaf' | 'footer'
  hasChildren: boolean
  collapsed: boolean
  cells: Record<string, GridCell>
  useGroupId: number
  gsf: number | null
  total: number | null
  totalEdit?: CellEdit
  custom?: boolean
  savedValues?: number
  blank?: boolean
}

// Column ids match the keys the server stores overrides under: a benchmark's id, 'model'
// or 'total'. GSF belongs to the use group, so it saves separately.
const GSF = 'gsf'
const MODEL = 'model'
const TOTAL = 'total'

/** The override in a cell, if the estimator typed one there. */
const editIn = (row: FlatRow | undefined, colId: string): CellEdit | undefined =>
  colId === TOTAL ? row?.totalEdit : row?.cells[colId]?.edit

const formatFor = (colId: string) => (colId === TOTAL ? fmtMoney : fmtRate)

// Kept out of the component: a new object on each render makes AG Grid reapply every column
// definition. Widths are `initialWidth` for the same reason, so a resized column stays put.
const defaultColDef: ColDef<FlatRow> = { suppressMovable: true, resizable: true, sortable: false }

// Setting a headerClass replaces the one `rightAligned` brings, so it's repeated here.
const MODEL_HEADER_CLASS = 'ag-right-aligned-header cm-head-model'

/** Group rows are shaded by depth, so nested groups stay distinct from their section. */
const rowClassRules = {
  'cm-group-0': (p: { data?: FlatRow }) => p.data?.kind === 'group' && p.data.level === 0,
  'cm-group-1': (p: { data?: FlatRow }) => p.data?.kind === 'group' && p.data.level > 0,
  'cm-footer': (p: { data?: FlatRow }) => p.data?.kind === 'footer',
}

/** What the benchmark, Cost/GSF and Total columns share: a number you can type over. */
function valueColumn(colId: string, isModel: boolean): ColDef<FlatRow> {
  const format = formatFor(colId)
  return {
    colId,
    type: 'rightAligned',
    cellClass: `ag-right-aligned-cell tabular-nums${isModel ? ' cm-col-model' : ''}`,
    cellClassRules: { 'cm-edited': (p) => !!editIn(p.data, colId) },
    cellDataType: false,
    // Only lowest-level rows take a value; everything above is their sum. A benchmark
    // without this use group has no square footage, so there's nothing to type a rate for.
    editable: (p) => p.data?.kind === 'leaf' && !p.data.cells[colId]?.absent,
    cellEditor: 'agTextCellEditor',
    // Edit what's on screen ($23.56), not the fifteen decimals behind it.
    cellEditorParams: { useFormatter: true },
    valueGetter: (p) =>
      (colId === TOTAL ? p.data?.total : p.data?.cells[colId]?.costPerGsf) ?? null,
    valueFormatter: (p) => format(p.value),
    tooltipValueGetter: (p) => {
      const edit = editIn(p.data, colId)
      if (edit)
        return `Overridden, was ${edit.original == null ? 'blank' : format(edit.original)}. ${edit.reason ?? 'No reason given.'}`
      if (colId === MODEL && p.data?.cells[MODEL]?.fromTotal)
        return 'Worked back from the overridden Total.'
      return null
    },
  }
}

export function CostGrid({
  grid,
  catalog,
  onGsfChange,
  onValueChange,
  onReasonChange,
  onAddRow,
  onDeleteRow,
}: {
  grid: CostModelGrid
  catalog: Catalog
  /** GSF and values are handed over as typed; the caller parses, saves and reports. */
  onGsfChange: (useGroupId: number, text: string) => void
  onValueChange: (rowKey: string, columnKey: string, text: string) => void
  onReasonChange: (rowKey: string, columnKey: string, reason: string) => void
  onAddRow: (rowKey: string) => void
  onDeleteRow: (rowKey: string) => void
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [focused, setFocused] = useState<{ rowKey: string; colId: string } | null>(null)
  const [addingTo, setAddingTo] = useState<FlatRow | null>(null)

  const allRows = useMemo(() => flatten(grid.rows, new Set()), [grid.rows])
  const rows = useMemo(() => flatten(grid.rows, collapsed), [grid.rows, collapsed])
  const footer = useMemo(() => [footerRow(grid)], [grid])

  const toggle = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const deleteRow = (row: FlatRow) => {
    // Counted by the server: some may belong to a benchmark that isn't on screen any more.
    if (!row.savedValues || window.confirm('Delete this row and the values typed into it?'))
      onDeleteRow(row.key)
  }

  // The column definitions outlive any one render, so the Scope cell reaches its handlers
  // through here instead of rebuilding every column whenever one changes.
  const actions = useRef<ScopeActions>(null!)
  actions.current = { toggle, add: setAddingTo, remove: deleteRow }

  const columnDefs = useMemo<(ColDef<FlatRow> | ColGroupDef<FlatRow>)[]>(() => {
    const benchmarks = grid.columns.filter((col) => col.kind === 'benchmark')
    return [
      {
        colId: 'scope',
        headerName: 'Scope',
        // The one thing that must stay on screen while you scroll across comparables.
        pinned: 'left',
        initialWidth: 300,
        minWidth: 220,
        cellRenderer: ScopeCell,
        cellRendererParams: { actions },
      },
      ...(benchmarks.length
        ? [
            {
              headerName: 'Benchmarks, Cost/GSF',
              headerClass: 'cm-head-group',
              children: benchmarks.map((col) => ({
                ...valueColumn(col.key, false),
                // Share whatever width is left, so the benchmarks always meet the model's
                // columns; past the minimum they scroll. `initialFlex` lets a resize stick.
                initialFlex: 1,
                minWidth: 120,
                // Project names are long; wrap them rather than truncating a comparable's
                // identity down to "Riverside Apartment…".
                wrapHeaderText: true,
                autoHeaderHeight: true,
                headerName: col.label,
                headerTooltip: [
                  col.location,
                  fmtMonthYear(col.dateCompleted),
                  `${fmtInt(col.gsf)} GSF`,
                ]
                  .filter(Boolean)
                  .join(' · '),
              })),
            },
          ]
        : []),
      {
        headerName: grid.name,
        headerClass: 'cm-head-group cm-head-model',
        // The answer being built stays in view however many comparables there are.
        children: [
          {
            ...valueColumn(MODEL, true),
            pinned: 'right',
            headerName: 'Cost/GSF',
            headerClass: MODEL_HEADER_CLASS,
            headerTooltip:
              'Averaged from the benchmarks to the left. A dash counts as $0 if that benchmark has the use group; otherwise it is left out.',
            initialWidth: 115,
            minWidth: 100,
          },
          {
            colId: GSF,
            pinned: 'right',
            headerName: 'GSF',
            headerClass: MODEL_HEADER_CLASS,
            headerTooltip:
              'The new project’s square footage for each use group. Type a number to set it.',
            type: 'rightAligned',
            cellClass: 'ag-right-aligned-cell tabular-nums cm-col-model',
            initialWidth: 110,
            minWidth: 100,
            // Square footage belongs to the use group, so only its row takes one. The Blank
            // row's is the sum of theirs.
            editable: (p) => p.data?.kind === 'group' && p.data.level === 0 && !p.data.blank,
            singleClickEdit: true,
            cellEditor: 'agTextCellEditor',
            cellDataType: false,
            cellRenderer: GsfCell,
            valueGetter: (p) => p.data?.gsf ?? null,
          },
          {
            ...valueColumn(TOTAL, true),
            pinned: 'right',
            headerName: 'Total',
            headerClass: MODEL_HEADER_CLASS,
            headerTooltip: 'Cost/GSF × the use group’s GSF. Set a GSF to see it.',
            initialWidth: 130,
            minWidth: 110,
          },
        ],
      },
    ]
  }, [grid.columns, grid.name])

  // What each cell held when its editor opened. An earlier save can land while a cell is
  // open (type a Cost/GSF, Tab to Total) and change the value underneath it.
  const openedWith = useRef(new Map<string, number | null>())
  const onCellEditingStarted = (e: CellEditingStartedEvent<FlatRow>) => {
    if (e.data) openedWith.current.set(`${e.data.key}|${e.column.getColId()}`, e.value ?? null)
  }

  // The grid never edits its own rows (readOnlyEdit): it asks, and the saved value comes
  // back with the re-derived grid. A rejected edit therefore leaves the old number.
  const onCellEditRequest = (e: CellEditRequestEvent<FlatRow>) => {
    const colId = e.column.getColId()
    const text = String(e.newValue ?? '').trim()
    if (colId === GSF) {
      if (text !== String(e.oldValue ?? '')) onGsfChange(e.data.useGroupId, text)
      return
    }
    // Opening a cell and leaving it alone isn't an override, nor is clearing one that
    // was never overridden.
    const opened = openedWith.current.get(`${e.data.key}|${colId}`)
    if (text === formatFor(colId)(opened) || (!text && !editIn(e.data, colId))) return
    onValueChange(e.data.key, colId, text)
  }

  const onCellKeyDown = (e: CellKeyDownEvent<FlatRow>) => {
    if (e.column.getColId() !== 'scope' || !e.data) return
    const event = e.event as KeyboardEvent
    // Everything the Scope column's buttons do, without going back to the mouse.
    if ((event.key === 'Enter' || event.key === ' ') && e.data.hasChildren) toggle(e.data.key)
    else if (event.key === '+' && e.data.kind === 'group') setAddingTo(e.data)
    else if ((event.key === 'Delete' || event.key === 'Backspace') && e.data.custom)
      deleteRow(e.data)
    else return
    event.preventDefault()
  }

  const onCellFocused = (e: CellFocusedEvent<FlatRow>) => {
    // Clicking into the bar below takes focus off the grid; keep showing the same cell.
    if (e.rowIndex == null || !e.column) return
    const row = e.rowPinned ? undefined : e.api.getDisplayedRowAtIndex(e.rowIndex)?.data
    const colId = typeof e.column === 'string' ? e.column : e.column.getColId()
    setFocused(row ? { rowKey: row.key, colId } : null)
  }

  const selected = focused && selectedEdit(grid, allRows, focused)

  return (
    <div className="flex h-full w-full flex-col">
      <div className="min-h-0 flex-1">
        <AgGridReact<FlatRow>
          theme={theme}
          columnDefs={columnDefs}
          rowData={rows}
          pinnedBottomRowData={footer}
          getRowId={(p) => p.data.key}
          rowClassRules={rowClassRules}
          onCellKeyDown={onCellKeyDown}
          onCellFocused={onCellFocused}
          animateRows={false}
          // Where scrollbars overlay the page (the Mac default) AG Grid measures 0 and draws
          // its own over Total's last digits. A set width reserves the space instead.
          scrollbarWidth={16}
          readOnlyEdit
          onCellEditingStarted={onCellEditingStarted}
          onCellEditRequest={onCellEditRequest}
          stopEditingWhenCellsLoseFocus
          // A row can change in ways its values don't show, such as gaining a reason.
          onRowDataUpdated={(e) => e.api.refreshCells({ force: true })}
          tooltipShowDelay={300}
          overlayNoRowsTemplate="No use groups in this cost model. Pick some in the toolbar."
          defaultColDef={defaultColDef}
        />
      </div>
      <EditBar
        selected={selected}
        onReason={(reason) => focused && onReasonChange(focused.rowKey, focused.colId, reason)}
        onReset={() => focused && onValueChange(focused.rowKey, focused.colId, '')}
      />
      {addingTo && (
        <AddRowDialog
          parent={addingTo}
          existingKeys={new Set(allRows.map((r) => r.key))}
          groupBy={grid.groupBy}
          sortFields={catalog.sortFields}
          sortCodes={catalog.sortCodes}
          onClose={() => setAddingTo(null)}
          onAdd={(rowKey) => {
            // Open every group on the way down, so the new row is there to type into.
            setCollapsed((prev) => new Set([...prev].filter((k) => !rowKey.startsWith(`${k}/`))))
            setAddingTo(null)
            onAddRow(rowKey)
          }}
        />
      )}
    </div>
  )
}

/** Describes the selected cell for the bar under the grid, if it holds an override. */
function selectedEdit(
  grid: CostModelGrid,
  rows: FlatRow[],
  { rowKey, colId }: { rowKey: string; colId: string },
): SelectedEdit | null {
  const row = rows.find((r) => r.key === rowKey)
  const edit = editIn(row, colId)
  if (!row || !edit) return null
  const column =
    colId === TOTAL
      ? 'Total'
      : colId === MODEL
        ? 'Cost/GSF'
        : grid.columns.find((c) => c.key === colId)?.label
  return {
    id: `${rowKey}|${colId}`,
    where: `${rowName(row)}, ${column}`,
    edit,
    format: formatFor(colId),
  }
}

/** The footer, laid out as a row so it lines up under the columns it sums. */
function footerRow({ summary }: CostModelGrid): FlatRow {
  const partial = summary.total != null && summary.incomplete.length > 0
  return {
    key: 'footer',
    level: 0,
    kind: 'footer',
    label: partial ? `Total so far (incomplete: ${summary.incomplete.join(', ')})` : 'Total',
    description: null,
    hasChildren: false,
    collapsed: false,
    cells: Object.fromEntries(
      Object.entries(summary.costPerGsf).map(([key, costPerGsf]) => [key, { costPerGsf }]),
    ),
    useGroupId: 0,
    gsf: summary.gsf,
    total: summary.total,
  }
}

/** The model's GSF, drawn as a field so it reads as editable even while empty. */
function GsfCell({ data }: ICellRendererParams<FlatRow>) {
  if (data?.kind === 'footer') return <>{fmtInt(data.gsf)}</>
  if (data?.kind !== 'group' || data.level !== 0) return null
  if (data.blank) return <span title="Every use group’s GSF added up">{fmtInt(data.gsf)}</span>
  return (
    <span className={data.gsf == null ? 'cm-gsf-field cm-gsf-empty' : 'cm-gsf-field'}>
      {data.gsf == null ? 'Set GSF' : fmtInt(data.gsf)}
    </span>
  )
}

/** "0330 - Concrete" as one line; a use group is just its own name. */
const rowName = (row: FlatRow) =>
  row.description ? `${row.label} - ${row.description}` : row.label

interface ScopeActions {
  toggle: (key: string) => void
  add: (row: FlatRow) => void
  remove: (row: FlatRow) => void
}
type ScopeCellParams = ICellRendererParams<FlatRow> & { actions: { current: ScopeActions } }

function ScopeCell({ data, actions }: ScopeCellParams) {
  if (!data) return null
  const text = rowName(data)
  return (
    <div className="flex items-center" style={{ paddingLeft: data.level * 16 }}>
      {data.hasChildren ? (
        <button
          tabIndex={-1}
          onClick={() => actions.current.toggle(data.key)}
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
      <span className="min-w-0 flex-1 truncate" title={text}>
        {text}
      </span>
      {data.custom && (
        <span className="ml-1.5 shrink-0 rounded bg-[var(--color-secondary)] px-1.5 text-xs leading-5 text-[var(--color-muted-foreground)]">
          Added
        </span>
      )}
      {data.kind === 'group' && (
        <button
          tabIndex={-1}
          onClick={() => actions.current.add(data)}
          className="cm-row-btn"
          aria-label={`Add a row to ${text}`}
          title="Add a row"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      )}
      {data.custom && (
        <button
          tabIndex={-1}
          onClick={() => actions.current.remove(data)}
          className="cm-row-btn"
          aria-label={`Delete ${text}`}
          title="Delete this row"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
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
      totalEdit: row.totalEdit,
      custom: row.custom,
      savedValues: row.savedValues,
      blank: row.blank,
    })
    if (!isCollapsed) row.children?.forEach(walk)
  }
  rows.forEach(walk)
  return out
}
