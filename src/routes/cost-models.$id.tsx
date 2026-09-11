import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { ArrowLeft, ChevronRight, Layers } from 'lucide-react'
import { api, type Catalog } from '../lib/api'
import type { BenchmarkSummary, CostModelGrid } from '../../shared/types'
import { CostGrid } from '../components/CostGrid'
import { BenchmarkToggles } from '../components/BenchmarkToggles'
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

  useEffect(() => {
    api.catalog().then(setCatalog)
    api.benchmarks().then(setBenchmarks)
    api.getModel(modelId).then(setGrid)
  }, [modelId])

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
          onCommit={async (name) => setGrid(await api.patchModel(modelId, { name }))}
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
          onValueChange={async (groupBy) => setGrid(await api.patchModel(modelId, { groupBy }))}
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

        <BenchmarkToggles
          benchmarks={benchmarks}
          includedIds={includedIds}
          onToggle={async (estimateId, include) =>
            setGrid(
              include
                ? await api.addEstimate(modelId, estimateId)
                : await api.removeEstimate(modelId, estimateId),
            )
          }
        />
      </div>

      <div className="min-h-0 flex-1">
        <CostGrid grid={grid} />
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
