import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ChevronRight, Layers, X } from 'lucide-react'
import { api, type Catalog } from '../lib/api'
import type { BenchmarkSummary, CostModelGrid } from '../../shared/types'
import { CostGrid } from '../components/CostGrid'
import { BenchmarkToggles } from '../components/BenchmarkToggles'
import { UseGroupPicker } from '../components/UseGroupPicker'
import { parseGsf } from '../lib/utils'
import { Input } from '../components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'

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

  if (!catalog || !grid) {
    return <div className="p-6 text-sm text-[var(--color-muted-foreground)]">Loading…</div>
  }

  const includedIds = new Set(
    grid.columns.filter((c) => c.kind === 'benchmark').map((c) => Number(c.key)),
  )

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-[var(--color-border)] px-4 py-2">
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

        {/* Use Group is always the top level of a cost model; the estimator chooses
            what sits under it. The brief wants several levels here eventually. */}
        <div className="flex shrink-0 items-center gap-1.5 text-sm whitespace-nowrap text-[var(--color-muted-foreground)]">
          <Layers className="h-4 w-4" />
          Use Group
          <ChevronRight className="h-3.5 w-3.5" />
        </div>
        <Select
          value={grid.groupBy}
          onValueChange={(groupBy) => save(() => api.patchModel(modelId, { groupBy }))}
        >
          <SelectTrigger className="w-56 shrink-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {catalog.sortFields.map((f) => (
              <SelectItem key={f.key} value={f.key}>
                {f.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="mx-1 h-5 w-px shrink-0 bg-[var(--color-border)]" />

        <UseGroupPicker
          useGroups={grid.useGroups}
          onToggle={(useGroupId, included) =>
            save(() => api.patchUseGroup(modelId, useGroupId, { included }))
          }
        />

        <div className="mx-1 h-5 w-px shrink-0 bg-[var(--color-border)]" />

        <BenchmarkToggles
          benchmarks={benchmarks}
          includedIds={includedIds}
          onToggle={(estimateId, include) =>
            save(() =>
              include
                ? api.addEstimate(modelId, estimateId)
                : api.removeEstimate(modelId, estimateId),
            )
          }
        />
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
      {includedIds.size === 0 && (
        <p className="shrink-0 border-b border-[var(--color-border)] px-4 py-1.5 text-sm text-[var(--color-muted-foreground)]">
          Nothing to compare yet — check a benchmark in the toolbar.
        </p>
      )}

      <div className="min-h-0 flex-1">
        <CostGrid grid={grid} onGsfChange={changeGsf} />
      </div>
    </div>
  )
}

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
      className="h-8 w-72 shrink-0 border-transparent font-medium shadow-none hover:border-[var(--color-input)]"
    />
  )
}
