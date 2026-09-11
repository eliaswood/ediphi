import type {
  BenchmarkSummary,
  CostModel,
  CostModelGrid,
  CostModelSummary,
  SortCode,
  SortField,
  UseGroup,
} from '../../shared/types'

async function http<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { 'content-type': 'application/json', ...init?.headers } : init?.headers,
  })
  if (!res.ok) throw new Error(`${init?.method ?? 'GET'} ${url} → ${res.status}`)
  return res.json() as Promise<T>
}

export interface Catalog {
  useGroups: UseGroup[]
  sortFields: SortField[]
  sortCodes: SortCode[]
}

/**
 * Every cost-model write answers with the model's freshly derived grid, so callers
 * can just `setGrid(await api.…)` and never re-derive anything client-side.
 */
export const api = {
  catalog: () => http<Catalog>('/api/catalog'),
  benchmarks: () => http<BenchmarkSummary[]>('/api/benchmarks'),

  listModels: () => http<CostModelSummary[]>('/api/cost-models'),
  createModel: (name: string) =>
    http<CostModel>('/api/cost-models', { method: 'POST', body: JSON.stringify({ name }) }),
  getModel: (id: number) => http<CostModelGrid>(`/api/cost-models/${id}`),
  deleteModel: (id: number) => http<{ ok: true }>(`/api/cost-models/${id}`, { method: 'DELETE' }),
  patchModel: (id: number, patch: { name?: string; groupBy?: string }) =>
    http<CostModelGrid>(`/api/cost-models/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),

  addEstimate: (id: number, estimateId: number) =>
    http<CostModelGrid>(`/api/cost-models/${id}/estimates`, {
      method: 'POST',
      body: JSON.stringify({ estimateId }),
    }),
  removeEstimate: (id: number, estimateId: number) =>
    http<CostModelGrid>(`/api/cost-models/${id}/estimates/${estimateId}`, { method: 'DELETE' }),
}
