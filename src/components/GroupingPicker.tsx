import { ChevronRight, Layers } from 'lucide-react'
import type { SortField } from '../../shared/types'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select'

const NONE = 'none'

/**
 * How the grid's rows nest: "Use Group > UF1 > MF1". Use Group is always first. Each
 * level offers the sort fields the levels before it haven't taken, and there's always one
 * empty level at the end until every field is used.
 */
export function GroupingPicker({
  sortFields,
  groupBy,
  onChange,
}: {
  sortFields: SortField[]
  groupBy: string[]
  onChange: (groupBy: string[]) => void
}) {
  const levels = groupBy.length < sortFields.length ? [...groupBy, NONE] : groupBy

  const setLevel = (i: number, field: string) => {
    const before = groupBy.slice(0, i)
    // Clearing a level closes the gap; picking a field used further in moves it out here.
    const after = groupBy.slice(i + 1).filter((f) => f !== field)
    onChange(field === NONE ? [...before, ...after] : [...before, field, ...after])
  }

  return (
    <div
      role="group"
      aria-label="Row grouping"
      className="flex shrink-0 items-center gap-1.5 text-sm whitespace-nowrap text-[var(--color-muted-foreground)]"
    >
      <Layers className="h-4 w-4" />
      Use Group
      {levels.map((field, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <ChevronRight className="h-3.5 w-3.5" />
          <Select value={field} onValueChange={(next) => setLevel(i, next)}>
            <SelectTrigger
              aria-label={`Grouping level ${i + 1}`}
              className={field === NONE ? 'border-dashed' : 'text-[var(--color-foreground)]'}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sortFields
                .filter((f) => !groupBy.slice(0, i).includes(f.key))
                .map((f) => (
                  <SelectItem key={f.key} value={f.key}>
                    {f.name}
                  </SelectItem>
                ))}
              {field === NONE ? (
                <SelectItem value={NONE}>Add level</SelectItem>
              ) : (
                groupBy.length > 1 && <SelectItem value={NONE}>Remove level</SelectItem>
              )}
            </SelectContent>
          </Select>
        </div>
      ))}
    </div>
  )
}
