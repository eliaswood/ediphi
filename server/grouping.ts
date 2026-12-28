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

/** A row's sort codes, outermost first; '' where the line items carry no code. */
export type CodePath = string[]

/** A lowest-level row's identity: its path through the grouping, "ug:1/uf1:…/mf1:…". */
export const formatRowKey = (useGroupId: number, groupBy: SortFieldKey[], codeIds: CodePath) =>
  [`ug:${useGroupId}`, ...codeIds.map((id, i) => `${groupBy[i]}:${id || 'none'}`)].join('/')

/** The reverse of formatRowKey, or null if the key isn't a full path in this grouping. */
export function parseRowKey(
  key: string,
  groupBy: SortFieldKey[],
): { useGroupId: number; codeIds: CodePath } | null {
  const [head, ...rest] = key.split('/')
  const useGroupId = /^ug:(\d+)$/.exec(head)?.[1]
  if (!useGroupId || rest.length !== groupBy.length) return null
  const codeIds: CodePath = []
  for (const [i, part] of rest.entries()) {
    const prefix = `${groupBy[i]}:`
    if (!part.startsWith(prefix) || part.length === prefix.length) return null
    const id = part.slice(prefix.length)
    codeIds.push(id === 'none' ? '' : id)
  }
  return { useGroupId: Number(useGroupId), codeIds }
}

/**
 * Whether a custom row can go at this path. Each level needs a sort code from its own field,
 * except that a row can join an "Unclassified" group that's already in the grid.
 */
export function canAddRow(
  key: string,
  groupBy: SortFieldKey[],
  existingKeys: Set<string>,
  fieldByCode: Map<string, string>,
): boolean {
  const path = parseRowKey(key, groupBy)
  if (!path || !existingKeys.has(`ug:${path.useGroupId}`)) return false
  const parts = key.split('/')
  return path.codeIds.every((id, i) =>
    id
      ? fieldByCode.get(id) === groupBy[i]
      : i < groupBy.length - 1 && existingKeys.has(parts.slice(0, i + 2).join('/')),
  )
}
