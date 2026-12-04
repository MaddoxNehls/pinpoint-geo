export const int = (n: number) => Math.round(n).toLocaleString('en-US')

/** A share as a whole percent, without ever rounding a real value to 0% or 100%. */
export function pct(share: number): string {
  if (share <= 0) return '0%'
  if (share >= 1) return '100%'
  const v = Math.round(share * 100)
  return v === 0 ? '<1%' : v === 100 ? '99%' : `${v}%`
}

export const times = (index: number) => `${index >= 10 ? Math.round(index) : index.toFixed(1)}×`

export const plural = (n: number, one: string, many = `${one}s`) => `${int(n)} ${n === 1 ? one : many}`
