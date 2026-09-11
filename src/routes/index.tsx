import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import type { CostModelSummary } from '../../shared/types'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Label } from '../components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../components/ui/dialog'

export const Route = createFileRoute('/')({
  component: CostModelList,
})

function CostModelList() {
  const navigate = useNavigate()
  const [models, setModels] = useState<CostModelSummary[] | null>(null)
  const [name, setName] = useState('')
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    api.listModels().then(setModels)
  }, [])

  async function create() {
    if (!name.trim()) return
    setCreating(true)
    try {
      const model = await api.createModel(name.trim())
      setOpen(false)
      setName('')
      navigate({ to: '/cost-models/$id', params: { id: String(model.id) } })
    } finally {
      setCreating(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('Delete this cost model? This cannot be undone.')) return
    await api.deleteModel(id)
    setModels(await api.listModels())
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <div className="mb-6 flex items-start justify-between">
        <div>
          <h1 className="text-xl font-semibold">Cost Models</h1>
          <p className="text-sm text-[var(--color-muted-foreground)]">
            Price a new job by comparing finished, benchmarked estimates.
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4" /> New cost model
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New cost model</DialogTitle>
              <DialogDescription>
                All you need to start is a name — you pick the benchmarks next.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor="cm-name">Name</Label>
              <Input
                id="cm-name"
                autoFocus
                value={name}
                placeholder="e.g. Riverside Apartments — Concept"
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && create()}
              />
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button onClick={create} disabled={!name.trim() || creating}>
                Create
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {models == null ? (
        <p className="text-sm text-[var(--color-muted-foreground)]">Loading…</p>
      ) : models.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--color-border)] p-10 text-center text-sm text-[var(--color-muted-foreground)]">
          No cost models yet. Create your first one to get started.
        </div>
      ) : (
        <ul className="divide-y divide-[var(--color-border)] rounded-lg border border-[var(--color-border)]">
          {models.map((m) => (
            <li
              key={m.id}
              className="flex cursor-pointer items-center justify-between px-4 py-3 hover:bg-[var(--color-accent)]"
              onClick={() => navigate({ to: '/cost-models/$id', params: { id: String(m.id) } })}
            >
              <div>
                <div className="font-medium">{m.name}</div>
                <div className="text-xs text-[var(--color-muted-foreground)]">
                  {m.estimateCount} benchmark{m.estimateCount === 1 ? '' : 's'}
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Delete ${m.name}`}
                onClick={(e) => {
                  e.stopPropagation()
                  remove(m.id)
                }}
              >
                <Trash2 className="h-4 w-4 text-[var(--color-muted-foreground)]" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
