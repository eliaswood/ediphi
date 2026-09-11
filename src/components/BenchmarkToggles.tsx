import type { BenchmarkSummary } from '../../shared/types'
import { Checkbox } from './ui/checkbox'

/**
 * The benchmarked estimates a cost model compares against: every estimate in the
 * catalog, checked when it's in the model. Toggling one saves immediately.
 */
export function BenchmarkToggles({
  benchmarks,
  includedIds,
  onToggle,
}: {
  benchmarks: BenchmarkSummary[]
  includedIds: Set<number>
  onToggle: (estimateId: number, include: boolean) => void
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 overflow-x-auto">
      <span className="shrink-0 text-sm text-[var(--color-muted-foreground)]">Benchmarks</span>
      {benchmarks.map((b) => (
        <label
          key={b.id}
          className="flex shrink-0 cursor-pointer items-center gap-1.5 text-sm whitespace-nowrap"
        >
          <Checkbox
            checked={includedIds.has(b.id)}
            onCheckedChange={(checked) => onToggle(b.id, checked === true)}
          />
          {b.name}
        </label>
      ))}
    </div>
  )
}
