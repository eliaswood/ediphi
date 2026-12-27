import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/** Merge Tailwind class lists, last-wins on conflicts (the shadcn helper). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const usd0 = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})
const usd2 = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** Whole-dollar money (totals). */
export const fmtMoney = (n: number | null | undefined) => (n == null ? '—' : usd0.format(n))
/** Cost/GSF, shown at cent precision ($/sqft). */
export const fmtRate = (n: number | null | undefined) => (n == null ? '—' : usd2.format(n))
export const fmtInt = (n: number | null | undefined) =>
  n == null ? '—' : new Intl.NumberFormat('en-US').format(n)

/**
 * Square footage as typed: "50,000" → 50000, blank → null (clears it). Returns undefined
 * for anything that isn't a whole number above zero.
 */
export const parseGsf = (text: string): number | null | undefined => {
  const digits = text.replace(/[,\s]/g, '')
  if (!digits) return null
  const n = Number(digits)
  return /^\d+$/.test(digits) && n > 0 && Number.isSafeInteger(n) ? n : undefined
}

/**
 * Money as typed: "$1,234.50" → 1234.5, blank → null (puts the original back). Returns
 * undefined for anything that isn't a number, zero or more.
 */
export const parseMoney = (text: string): number | null | undefined => {
  const digits = text.replace(/[$,\s]/g, '')
  if (!digits) return null
  return /^(\d+\.?\d*|\.\d+)$/.test(digits) ? Number(digits) : undefined
}

/**
 * "Sep 2023" from a benchmark's ISO completion timestamp, read in UTC — the stamps
 * are UTC midnight, so reading them locally can slip the month backwards.
 */
export const fmtMonthYear = (iso: string | null | undefined) => {
  if (!iso) return '—'
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return '—'
  return new Date(ms).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
