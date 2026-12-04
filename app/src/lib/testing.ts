/** Test helpers: build a Market from plain point lists, without tiles. */
import { makeProjection } from './geo'
import { BASE_CELL_MI, type Market } from './market'

export interface FakePoint {
  x: number
  y: number
  zip?: number
}

/** `venues` are the audience's places; `others` are every other place (baseline only). */
export function fakeMarket(radiusMi: number, venues: FakePoint[], others: FakePoint[] = []): Market {
  const center = { lon: -104.99, lat: 39.74 }
  const baseSize = Math.ceil((2 * radiusMi) / BASE_CELL_MI)
  const baseGrid = new Float32Array(baseSize * baseSize)
  const baseByZip = new Map<number, number>()
  for (const p of [...venues, ...others]) {
    const gx = Math.min(baseSize - 1, Math.floor((p.x + radiusMi) / BASE_CELL_MI))
    const gy = Math.min(baseSize - 1, Math.floor((p.y + radiusMi) / BASE_CELL_MI))
    baseGrid[gy * baseSize + gx]++
    if (p.zip) baseByZip.set(p.zip, (baseByZip.get(p.zip) ?? 0) + 1)
  }
  return {
    center,
    radiusMi,
    proj: makeProjection(center),
    tiles: [],
    n: venues.length,
    x: Float32Array.from(venues.map((p) => p.x)),
    y: Float32Array.from(venues.map((p) => p.y)),
    cat: new Uint16Array(venues.length).fill(1),
    zip: Uint32Array.from(venues.map((p) => p.zip ?? 0)),
    tileIndex: new Uint8Array(venues.length),
    pointIndex: new Uint32Array(venues.length),
    baseGrid,
    baseSize,
    baseTotal: venues.length + others.length,
    baseByZip,
  }
}

/** Deterministic pseudo-random numbers in [0, 1). */
export function seeded(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

/** `n` points scattered within `spread` miles of a centre. */
export function cluster(rand: () => number, cx: number, cy: number, n: number, spread: number, zip?: number): FakePoint[] {
  return Array.from({ length: n }, () => {
    const a = rand() * 2 * Math.PI
    const d = Math.sqrt(rand()) * spread
    return { x: cx + d * Math.cos(a), y: cy + d * Math.sin(a), zip }
  })
}
