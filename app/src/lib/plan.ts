/**
 * The planner: choose a small set of fixed-radius pins that capture as much
 * of the audience's venues as possible.
 *
 * This is the classic maximum-coverage problem, solved greedily: repeatedly
 * place the pin that adds the most not-yet-covered venues. Greedy is provably
 * within 1 - 1/e (63%) of optimal and in practice much closer, and it has a
 * property a media buyer can use: pins come out ranked, so cutting the list
 * at any length is still the best plan of that length the greedy would make.
 *
 * Two objectives:
 *   reach — count venues. Finds where the audience's venues are densest,
 *           which is often simply where everything is densest.
 *   lift  — count venues *beyond what the area's overall business density
 *           predicts*. A downtown with 40 pet businesses among 9,000 places is
 *           unremarkable; a neighbourhood with 25 among 600 is a dog
 *           neighbourhood. This objective finds the second kind.
 */
import { baselineWithin, BASE_CELL_MI, type Market } from './market'

export type Objective = 'reach' | 'lift'

export interface PlanOptions {
  pinRadiusMi: number
  maxPins: number
  objective: Objective
  /** Areas the buyer has ruled out (miles from the market centre). Venues inside are never targeted. */
  skip?: { x: number; y: number; radiusMi: number }[]
}

export interface Pin {
  /** Miles east / north of the market centre. */
  x: number
  y: number
  lon: number
  lat: number
  radiusMi: number
  /** Venues this pin added that earlier pins had not covered. */
  added: number
  /** Venues inside the pin, including ones shared with earlier pins. */
  venues: number
  /** All places inside the pin. */
  places: number
  /** Venue share here relative to the market-wide share. 1 = typical. */
  index: number
  /** Running share of the market's venues covered once this pin is included. */
  cumulativeShare: number
}

export interface Plan {
  pins: Pin[]
  /** For each venue, the 0-based pin that first covered it, -1 if uncovered, or -2 if it sits in a skipped area. */
  assignment: Int16Array
  covered: number
  total: number
  /** Share of the market's venues inside at least one pin. */
  coverage: number
  /** Share of the market's area inside at least one pin. */
  areaShare: number
  /** Share of all the market's places inside at least one pin. */
  placeShare: number
}

const UNCOVERED = -1
const SKIPPED = -2

/** Buckets venue indices by grid cell so "what is near here" is a 3x3 lookup. */
class SpatialHash {
  private readonly cellStart: Uint32Array
  private readonly items: Uint32Array
  private readonly size: number
  private readonly cell: number
  private readonly half: number
  private readonly x: Float32Array
  private readonly y: Float32Array

  constructor(x: Float32Array, y: Float32Array, halfExtent: number, cell: number) {
    this.x = x
    this.y = y
    this.cell = cell
    this.half = halfExtent
    this.size = Math.max(1, Math.ceil((2 * halfExtent) / cell))
    const counts = new Uint32Array(this.size * this.size + 1)
    const cellOf = new Uint32Array(x.length)
    for (let i = 0; i < x.length; i++) {
      const c = this.cellIndex(x[i], y[i])
      cellOf[i] = c
      counts[c + 1]++
    }
    for (let c = 0; c < this.size * this.size; c++) counts[c + 1] += counts[c]
    this.cellStart = counts
    this.items = new Uint32Array(x.length)
    const cursor = counts.slice(0, -1)
    for (let i = 0; i < x.length; i++) this.items[cursor[cellOf[i]]++] = i
  }

  private clampCell(v: number): number {
    return Math.min(this.size - 1, Math.max(0, Math.floor((v + this.half) / this.cell)))
  }

  private cellIndex(x: number, y: number): number {
    return this.clampCell(y) * this.size + this.clampCell(x)
  }

  /** Calls `visit` with each venue index within `r` of (cx, cy). */
  forEachWithin(cx: number, cy: number, r: number, visit: (i: number) => void): void {
    const x0 = this.clampCell(cx - r)
    const x1 = this.clampCell(cx + r)
    const y0 = this.clampCell(cy - r)
    const y1 = this.clampCell(cy + r)
    const r2 = r * r
    for (let gy = y0; gy <= y1; gy++) {
      for (let gx = x0; gx <= x1; gx++) {
        const c = gy * this.size + gx
        for (let k = this.cellStart[c], end = this.cellStart[c + 1]; k < end; k++) {
          const i = this.items[k]
          const dx = this.x[i] - cx
          const dy = this.y[i] - cy
          if (dx * dx + dy * dy <= r2) visit(i)
        }
      }
    }
  }
}

export function planPins(m: Market, opts: PlanOptions): Plan {
  const { pinRadiusMi: r, objective } = opts
  const R = m.radiusMi
  const assignment = new Int16Array(m.n).fill(-1)
  const empty: Plan = { pins: [], assignment, covered: 0, total: m.n, coverage: 0, areaShare: 0, placeShare: 0 }
  if (m.n === 0 || opts.maxPins <= 0) return empty

  const hash = new SpatialHash(m.x, m.y, R, r)
  for (const s of opts.skip ?? []) hash.forEachWithin(s.x, s.y, s.radiusMi, (i) => (assignment[i] = SKIPPED))
  /** Venues per place across the whole market: what a "typical" area looks like. */
  const marketRate = m.baseTotal > 0 ? m.n / m.baseTotal : 0

  const countUncovered = (cx: number, cy: number) => {
    let n = 0
    hash.forEachWithin(cx, cy, r, (i) => {
      if (assignment[i] === UNCOVERED) n++
    })
    return n
  }
  const score = (cx: number, cy: number) => {
    const uncovered = countUncovered(cx, cy)
    if (objective === 'reach' || uncovered === 0) return uncovered
    return uncovered - marketRate * baselineWithin(m, cx, cy, r)
  }

  // Candidate centres: a lattice at half the pin radius, kept only where a pin
  // would actually contain something.
  const step = r / 2
  const side = Math.floor((2 * R) / step) + 1
  const candX: number[] = []
  const candY: number[] = []
  const gain: number[] = []
  for (let j = 0; j < side; j++) {
    const cy = -R + j * step
    for (let i = 0; i < side; i++) {
      const cx = -R + i * step
      if (cx * cx + cy * cy > R * R) continue
      if (countUncovered(cx, cy) === 0) continue
      candX.push(cx)
      candY.push(cy)
      gain.push(score(cx, cy))
    }
  }

  // A pin has to earn its place: at least 2 new venues, and in lift mode it
  // must beat the market's typical rate.
  const minAdded = 2
  const pins: Pin[] = []
  let covered = 0

  while (pins.length < opts.maxPins) {
    let best = -1
    let bestGain = objective === 'lift' ? 1e-9 : minAdded - 1e-9
    for (let c = 0; c < gain.length; c++) {
      if (gain[c] > bestGain) {
        bestGain = gain[c]
        best = c
      }
    }
    if (best < 0) break

    // Slide the pin onto the centre of mass of what it captures; keep the move
    // only if it scores at least as well.
    let cx = candX[best]
    let cy = candY[best]
    for (let iter = 0; iter < 4; iter++) {
      let sx = 0
      let sy = 0
      let n = 0
      hash.forEachWithin(cx, cy, r, (i) => {
        if (assignment[i] === UNCOVERED) {
          sx += m.x[i]
          sy += m.y[i]
          n++
        }
      })
      if (n === 0) break
      const nx = sx / n
      const ny = sy / n
      if (Math.hypot(nx - cx, ny - cy) < 0.02 || nx * nx + ny * ny > R * R) break
      if (score(nx, ny) < score(cx, cy)) break
      cx = nx
      cy = ny
    }

    let added = 0
    let venues = 0
    const pinIndex = pins.length
    hash.forEachWithin(cx, cy, r, (i) => {
      venues++
      if (assignment[i] === UNCOVERED) {
        assignment[i] = pinIndex
        added++
      }
    })
    if (added < minAdded) {
      // Cannot happen for the best lattice candidate in reach mode, but in lift
      // mode a high-ratio pin can be tiny. Retire the candidate and move on.
      for (let i = 0; i < assignment.length; i++) if (assignment[i] === pinIndex) assignment[i] = -1
      gain[best] = -Infinity
      continue
    }
    covered += added

    const places = Math.max(venues, baselineWithin(m, cx, cy, r))
    const ll = m.proj.toLonLat(cx, cy)
    pins.push({
      x: cx,
      y: cy,
      lon: ll.lon,
      lat: ll.lat,
      radiusMi: r,
      added,
      venues,
      places,
      index: marketRate > 0 ? venues / places / marketRate : 0,
      cumulativeShare: covered / m.n,
    })

    // Only candidates that can see the venues we just covered need rescoring.
    const reach = 2 * r + step
    for (let c = 0; c < gain.length; c++) {
      if (gain[c] === -Infinity) continue
      if (Math.abs(candX[c] - cx) <= reach && Math.abs(candY[c] - cy) <= reach) gain[c] = score(candX[c], candY[c])
    }
  }

  const footprint = unionFootprint(m, pins)
  return {
    pins,
    assignment,
    covered,
    total: m.n,
    coverage: covered / m.n,
    areaShare: footprint.area / (Math.PI * R * R),
    placeShare: m.baseTotal > 0 ? footprint.places / m.baseTotal : 0,
  }
}

/** Area (sq mi, clipped to the market) and place count inside the union of the pins. */
function unionFootprint(m: Market, pins: Pin[]): { area: number; places: number } {
  const size = m.baseSize
  const inside = new Uint8Array(size * size)
  const R = m.radiusMi
  const toCell = (v: number) => Math.floor((v + R) / BASE_CELL_MI)
  for (const p of pins) {
    const x0 = Math.max(0, toCell(p.x - p.radiusMi))
    const x1 = Math.min(size - 1, toCell(p.x + p.radiusMi))
    const y0 = Math.max(0, toCell(p.y - p.radiusMi))
    const y1 = Math.min(size - 1, toCell(p.y + p.radiusMi))
    const r2 = p.radiusMi * p.radiusMi
    for (let gy = y0; gy <= y1; gy++) {
      const cy = (gy + 0.5) * BASE_CELL_MI - R
      for (let gx = x0; gx <= x1; gx++) {
        const cx = (gx + 0.5) * BASE_CELL_MI - R
        if ((cx - p.x) ** 2 + (cy - p.y) ** 2 <= r2 && cx * cx + cy * cy <= R * R) inside[gy * size + gx] = 1
      }
    }
  }
  let cells = 0
  let places = 0
  for (let c = 0; c < inside.length; c++) {
    if (inside[c]) {
      cells++
      places += m.baseGrid[c]
    }
  }
  return { area: cells * BASE_CELL_MI * BASE_CELL_MI, places }
}
