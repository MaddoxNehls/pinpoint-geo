/**
 * The same question answered in ZIP codes, the one geography every ad
 * platform accepts. ZIPs come from each place's own address in Overture, so
 * no boundary files are needed: a ZIP is simply the places that say they're in it.
 */
import type { Market } from './market'
import type { Objective } from './plan'

export interface ZipRow {
  zip: string
  venues: number
  places: number
  /** Venue share in this ZIP relative to the market-wide share. 1 = typical. */
  index: number
  cumulativeShare: number
}

export interface ZipPlan {
  rows: ZipRow[]
  /** Venues that carry a ZIP at all. */
  withZip: number
  total: number
}

/** A ZIP needs a few venues before its numbers mean anything. */
const MIN_VENUES = 3

export function rankZips(m: Market, objective: Objective): ZipPlan {
  const counts = new Map<number, number>()
  let withZip = 0
  for (let i = 0; i < m.n; i++) {
    const z = m.zip[i]
    if (!z) continue
    withZip++
    counts.set(z, (counts.get(z) ?? 0) + 1)
  }
  const rate = m.baseTotal > 0 ? m.n / m.baseTotal : 0

  const rows = [...counts.entries()]
    .filter(([, venues]) => venues >= MIN_VENUES)
    .map(([zip, venues]) => {
      const places = Math.max(venues, m.baseByZip.get(zip) ?? venues)
      return {
        zip: String(zip).padStart(5, '0'),
        venues,
        places,
        index: rate > 0 ? venues / places / rate : 0,
        excess: venues - rate * places,
        cumulativeShare: 0,
      }
    })
    .sort((a, b) => (objective === 'lift' ? b.excess - a.excess : b.venues - a.venues) || a.zip.localeCompare(b.zip))

  let running = 0
  return {
    rows: rows.map(({ excess: _excess, ...row }) => {
      running += row.venues
      return { ...row, cumulativeShare: m.n > 0 ? running / m.n : 0 }
    }),
    withZip,
    total: m.n,
  }
}
