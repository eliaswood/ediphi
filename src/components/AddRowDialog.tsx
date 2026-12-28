import { useState } from 'react'
import type { GridRow, SortCode, SortField } from '../../shared/types'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from './ui/dialog'
import { Label } from './ui/label'

/**
 * Adds a row for scope none of the benchmarks have. It asks for a sort code at each level
 * below the row it was opened from, and only offers codes that aren't there already.
 */
export function AddRowDialog({
  parent,
  existingKeys,
  groupBy,
  sortFields,
  sortCodes,
  onAdd,
  onClose,
}: {
  parent: Pick<GridRow, 'key' | 'level' | 'label' | 'description'>
  existingKeys: Set<string>
  groupBy: string[]
  sortFields: SortField[]
  sortCodes: SortCode[]
  onAdd: (rowKey: string) => void
  onClose: () => void
}) {
  const fields = groupBy.slice(parent.level)
  const [picked, setPicked] = useState<string[]>(fields.map(() => ''))

  const pathTo = (codes: string[]) =>
    [parent.key, ...codes.map((id, i) => `${fields[i]}:${id}`)].join('/')
  const ready = picked.every(Boolean)
  const parentName = parent.description ? `${parent.label} - ${parent.description}` : parent.label

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle>Add a row to {parentName}</DialogTitle>
        <DialogDescription>
          For scope your benchmarks don’t have. The row starts blank; type its value in the table.
        </DialogDescription>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (ready) onAdd(pathTo(picked))
          }}
        >
          {fields.map((field, i) => {
            const isLast = i === fields.length - 1
            const above = picked.slice(0, i)
            const waiting = above.some((id) => !id)
            const codes = sortCodes
              .filter((c) => c.sortFieldId === field)
              .filter((c) => !isLast || !existingKeys.has(pathTo([...above, c.id])))
              .sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }))
            return (
              <div key={field} className="grid gap-1.5">
                <Label htmlFor={`code-${field}`}>
                  {sortFields.find((f) => f.key === field)?.name}
                </Label>
                <select
                  id={`code-${field}`}
                  autoFocus={i === 0}
                  disabled={waiting}
                  value={picked[i]}
                  // What's free further down depends on this level, so start those over.
                  onChange={(e) =>
                    setPicked(picked.map((p, j) => (j < i ? p : j === i ? e.target.value : '')))
                  }
                  className="h-9 w-full rounded-md border border-[var(--color-input)] bg-[var(--color-background)] px-2 text-sm focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:outline-none disabled:opacity-50"
                >
                  <option value="">
                    {codes.length ? 'Choose a sort code' : 'Every code is already in the table'}
                  </option>
                  {codes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.key} - {c.description}
                    </option>
                  ))}
                </select>
              </div>
            )
          })}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!ready}>
              Add row
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
