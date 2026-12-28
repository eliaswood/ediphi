import { useId, useRef } from 'react'
import { ChevronDown } from 'lucide-react'
import type { ModelUseGroup } from '../../shared/types'
import { Checkbox } from './ui/checkbox'

/**
 * Which use groups the cost model covers. Unticking one saves immediately and removes
 * its section from the grid; its GSF is kept for if it's ticked again.
 *
 * Uses the browser's own popover, which brings Escape and click-away to close.
 */
export function UseGroupPicker({
  useGroups,
  onToggle,
}: {
  useGroups: ModelUseGroup[]
  onToggle: (useGroupId: number, included: boolean) => void
}) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  // Popovers render in the top layer, so it has to be placed under its button by hand.
  const place = () => {
    const at = button.current?.getBoundingClientRect()
    if (!at || !panel.current) return
    panel.current.style.top = `${at.bottom + 4}px`
    panel.current.style.left = `${at.left}px`
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        onClick={place}
        className="flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-[var(--color-input)] px-3 text-sm whitespace-nowrap shadow-sm hover:bg-[var(--color-accent)] focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:outline-none"
      >
        Use groups
        <span className="text-[var(--color-muted-foreground)] tabular-nums">
          {useGroups.filter((u) => u.included).length} of {useGroups.length}
        </span>
        <ChevronDown className="h-4 w-4 opacity-50" />
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="group"
        aria-label="Use groups in this cost model"
        className="fixed m-0 max-h-80 min-w-48 overflow-y-auto rounded-md border border-[var(--color-border)] bg-[var(--color-background)] p-1 shadow-lg"
      >
        {useGroups.map((u) => (
          <label
            key={u.id}
            className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-[var(--color-accent)]"
          >
            <Checkbox
              checked={u.included}
              onCheckedChange={(checked) => onToggle(u.id, checked === true)}
            />
            {u.name}
          </label>
        ))}
      </div>
    </>
  )
}
