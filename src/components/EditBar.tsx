import type { CellEdit } from '../../shared/types'
import { Button } from './ui/button'
import { Input } from './ui/input'

/** The selected cell, when it holds an override. */
export interface SelectedEdit {
  id: string
  where: string
  edit: CellEdit
  format: (n: number | null) => string
}

/**
 * One line under the grid about the selected cell: what an override replaced, why, and a
 * way back. It's always there so the grid doesn't jump, and says how to edit otherwise.
 */
export function EditBar({
  selected,
  onReason,
  onReset,
}: {
  selected: SelectedEdit | null
  onReason: (reason: string) => void
  onReset: () => void
}) {
  return (
    <div className="flex h-11 shrink-0 items-center gap-3 border-t border-[var(--color-border)] px-4 text-sm">
      {selected ? (
        <>
          <span className="min-w-0 truncate">
            <span className="font-medium">{selected.where}</span>
            <span className="text-[var(--color-muted-foreground)]">
              {' '}
              overridden, was{' '}
              {selected.edit.original == null ? 'blank' : selected.format(selected.edit.original)}
            </span>
          </span>
          <Input
            // A fresh field for each cell, and whenever the saved reason changes.
            key={`${selected.id}|${selected.edit.reason ?? ''}`}
            aria-label="Reason for this override"
            placeholder="Why? Add a reason for your team"
            defaultValue={selected.edit.reason ?? ''}
            maxLength={500}
            className="h-7 min-w-40 flex-1"
            onBlur={(e) => {
              const reason = e.target.value.trim()
              if (reason !== (selected.edit.reason ?? '')) onReason(reason)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
          />
          <Button variant="outline" size="sm" onClick={onReset}>
            Reset
          </Button>
        </>
      ) : (
        <span className="truncate text-[var(--color-muted-foreground)]">
          Select a cell on a lowest-level row and type to override it. Delete puts the original
          back. Overridden cells are marked with a blue corner.
        </span>
      )}
    </div>
  )
}
