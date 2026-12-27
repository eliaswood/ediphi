import { useId, useRef } from 'react'
import { ChevronDown } from 'lucide-react'
import { Checkbox } from './ui/checkbox'

export interface CheckPickerItem {
  id: number
  label: string
  /** A quieter second line, for telling similar items apart. */
  detail?: string
  checked: boolean
}

/**
 * A toolbar button that opens a checklist: which use groups the model covers, and which
 * benchmarks it compares against. Each tick saves immediately and the list stays open.
 *
 * Uses the browser's own popover, which brings Escape and click-away to close.
 */
export function CheckPicker({
  label,
  items,
  onToggle,
}: {
  label: string
  items: CheckPickerItem[]
  onToggle: (id: number, checked: boolean) => void
}) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  // Popovers render in the top layer, so it has to be placed under its button by hand.
  const place = () => {
    const at = button.current?.getBoundingClientRect()
    if (!at || !panel.current) return
    panel.current.style.top = `${at.bottom + 4}px`
    panel.current.style.right = `${Math.max(8, window.innerWidth - at.right)}px`
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        onClick={place}
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[var(--color-input)] px-2.5 text-sm whitespace-nowrap shadow-sm hover:bg-[var(--color-accent)] focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:outline-none"
      >
        {label}
        <span className="text-[var(--color-muted-foreground)] tabular-nums">
          {items.filter((i) => i.checked).length} of {items.length}
        </span>
        <ChevronDown className="h-4 w-4 opacity-50" />
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="group"
        aria-label={label}
        className="fixed left-auto m-0 max-h-96 min-w-48 overflow-y-auto rounded-md border border-[var(--color-border)] bg-[var(--color-background)] p-1 shadow-lg"
      >
        {items.map((item) => (
          <label
            key={item.id}
            className="flex cursor-pointer items-start gap-2 rounded px-2 py-1.5 text-sm hover:bg-[var(--color-accent)]"
          >
            <Checkbox
              className="mt-0.5"
              checked={item.checked}
              onCheckedChange={(checked) => onToggle(item.id, checked === true)}
            />
            <span>
              {item.label}
              {item.detail && (
                <span className="block text-xs text-[var(--color-muted-foreground)]">
                  {item.detail}
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
    </>
  )
}
