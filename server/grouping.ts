// A cost model's grouping: the sort fields applied below the use group level, outermost
// first. Stored as one comma-separated string ('uf1,mf1').

/** Which line-item column carries the sort code for each sort field. */
export const FIELD_TO_CODE_COLUMN = {
  uf1: 'uf1Id',
  mf1: 'mf1Id',
  bid_package: 'bidPackageId',
} as const

export type SortFieldKey = keyof typeof FIELD_TO_CODE_COLUMN

/** The grouping if it's usable: one or more known sort fields, none repeated. */
export function validGrouping(value: unknown): SortFieldKey[] | null {
  if (!Array.isArray(value) || value.length === 0) return null
  const known = value.every((f) => typeof f === 'string' && Object.hasOwn(FIELD_TO_CODE_COLUMN, f))
  return known && new Set(value).size === value.length ? value : null
}

export const parseGrouping = (stored: string): SortFieldKey[] =>
  validGrouping(stored.split(',')) ?? ['bid_package']

export const formatGrouping = (groupBy: SortFieldKey[]): string => groupBy.join(',')
