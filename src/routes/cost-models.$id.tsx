import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, X } from 'lucide-react'
import { api, type Catalog } from '../lib/api'
import type { BenchmarkSummary, CostModelGrid } from '../../shared/types'
import { CostGrid } from '../components/CostGrid'
import { GroupingPicker } from '../components/GroupingPicker'
import { CheckPicker } from '../components/CheckPicker'
import { fmtInt, fmtMoney, fmtMonthYear, parseGsf, parseMoney } from '../lib/utils'
import { Input } from '../components/ui/input'

export const Route = createFileRoute('/cost-models/$id')({
  component: Workspace,
})

function Workspace() {
  const modelId = Number(Route.useParams().id)
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [benchmarks, setBenchmarks] = useState<BenchmarkSummary[]>([])
  const [grid, setGrid] = useState<CostModelGrid | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const saves = useRef(Promise.resolve())

  useEffect(() => {
    api.catalog().then(setCatalog)
    api.benchmarks().then(setBenchmarks)
    api.getModel(modelId).then(setGrid)
  }, [modelId])

  // Saves run one at a time, so quick successive edits can't have their answers arrive
  // out of order and leave an older grid on screen.
  const save = (write: () => Promise<CostModelGrid>) => {
    // Cleared up front: once this save lands, the message may be about a newer edit.
    setProblem(null)
    saves.current = saves.current.then(async () => {
      try {
        setGrid(await write())
      } catch (e) {
        setProblem(`That change wasn’t saved: ${e instanceof Error ? e.message : 'unknown error'}`)
      }
    })
  }

  const changeGsf = (useGroupId: number, text: string) => {
    const gsf = parseGsf(text)
    if (gsf === undefined)
      setProblem(`“${text.trim()}” wasn’t saved: GSF must be a whole number above zero.`)
    else save(() => api.patchUseGroup(modelId, useGroupId, { gsf }))
  }

  const changeValue = (rowKey: string, columnKey: string, text: string) => {
    const value = parseMoney(text)
    if (value === undefined)
      setProblem(`“${text}” wasn’t saved: a value must be a number, zero or more.`)
    else save(() => api.putOverride(modelId, { rowKey, columnKey, value }))
  }

  if (!catalog || !grid) {
    return <div className="p-6 text-sm text-[var(--color-muted-foreground)]">Loading…</div>
  }

  const includedIds = new Set(
    grid.columns.filter((c) => c.kind === 'benchmark').map((c) => Number(c.key)),
  )

  const fieldName = (key: string) => catalog.sortFields.find((f) => f.key === key)?.name ?? key

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--color-border)] px-4 py-2">
        <Link
          to="/"
          aria-label="Back to cost models"
          className="text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)]"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <NameField
          value={grid.name}
          onCommit={(name) => save(() => api.patchModel(modelId, { name }))}
        />

        <div className="mx-1 h-5 w-px shrink-0 bg-[var(--color-border)]" />

        <GroupingPicker
          sortFields={catalog.sortFields}
          groupBy={grid.groupBy}
          onChange={(groupBy) => save(() => api.patchModel(modelId, { groupBy }))}
        />

        <div className="ml-auto flex shrink-0 items-center gap-3">
          <CheckPicker
            label="Use groups"
            items={grid.useGroups.map((u) => ({ id: u.id, label: u.name, checked: u.included }))}
            onToggle={(useGroupId, included) =>
              save(() => api.patchUseGroup(modelId, useGroupId, { included }))
            }
          />
          <CheckPicker
            label="Benchmarks"
            items={benchmarks.map((b) => ({
              id: b.id,
              label: b.name,
              // What makes one comparable to this job: where, when, how big, how much.
              detail: [
                b.location,
                fmtMonthYear(b.dateCompleted),
                `${fmtInt(b.gsf)} GSF`,
                fmtMoney(b.total),
              ]
                .filter(Boolean)
                .join(' · '),
              checked: includedIds.has(b.id),
            }))}
            onToggle={(estimateId, include) =>
              save(() =>
                include
                  ? api.addEstimate(modelId, estimateId)
                  : api.removeEstimate(modelId, estimateId),
              )
            }
          />
        </div>
      </div>

      {problem && (
        <div
          role="alert"
          className="flex shrink-0 items-center justify-between border-b border-[var(--color-border)] bg-[hsl(0_86%_97%)] px-4 py-1.5 text-sm text-[var(--color-destructive)]"
        >
          {problem}
          <button aria-label="Dismiss" onClick={() => setProblem(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {grid.hiddenEdits.map((hidden) => (
        <div
          key={hidden.groupBy.join()}
          role="status"
          className="flex shrink-0 items-center gap-3 border-b border-[var(--color-border)] bg-[hsl(45_93%_94%)] px-4 py-1.5 text-sm"
        >
          <span>
            Not applied in this grouping:{' '}
            {[
              hidden.overrides && plural(hidden.overrides, 'override'),
              hidden.customRows && plural(hidden.customRows, 'added row'),
            ]
              .filter(Boolean)
              .join(' and ')}{' '}
            made under {hidden.groupBy.map(fieldName).join(' > ')}. Totals may differ.
          </span>
          <button
            className="shrink-0 font-medium underline underline-offset-2"
            onClick={() => save(() => api.patchModel(modelId, { groupBy: hidden.groupBy }))}
          >
            Switch back
          </button>
        </div>
      ))}
      {includedIds.size === 0 && (
        <p className="shrink-0 border-b border-[var(--color-border)] px-4 py-1.5 text-sm text-[var(--color-muted-foreground)]">
          Nothing to compare yet — check a benchmark in the toolbar.
        </p>
      )}

      <div className="min-h-0 flex-1">
        <CostGrid
          grid={grid}
          catalog={catalog}
          onGsfChange={changeGsf}
          onValueChange={changeValue}
          onReasonChange={(rowKey, columnKey, reason) =>
            save(() => api.putOverride(modelId, { rowKey, columnKey, reason }))
          }
          onAddRow={(rowKey) => save(() => api.addCustomRow(modelId, rowKey))}
          onDeleteRow={(rowKey) => save(() => api.deleteCustomRow(modelId, rowKey))}
        />
      </div>
    </div>
  )
}

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

/** The model's name, edited in place: commits on blur or Enter, reverts on Escape. */
function NameField({ value, onCommit }: { value: string; onCommit: (name: string) => void }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])

  const commit = () => {
    const name = draft.trim()
    if (name && name !== value) onCommit(name)
    else setDraft(value)
  }

  return (
    <Input
      aria-label="Cost model name"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          setDraft(value)
          e.currentTarget.blur()
        }
      }}
      className="h-8 w-40 shrink border-transparent font-medium shadow-none hover:border-[var(--color-input)]"
    />
  )
}
