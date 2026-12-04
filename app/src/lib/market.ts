/**
 * A "market" is everything inside a circle around a city: the venues that
 * match the chosen audience, plus a coarse count of *all* places, which is the
 * baseline that tells us whether an area is special or just busy.
 */
import { makeProjection, WORLD, TILE_ZOOM, type LonLat, type Projection } from './geo'
import { NO_ZIP, type Tile } from './tiles'

/** Side of a baseline grid cell, in miles. */
export const BASE_CELL_MI = 0.25

export interface Market {
  center: LonLat
  radiusMi: number
  proj: Projection
  tiles: Tile[]
  /** Matching venues. */
  n: number
  x: Float32Array
  y: Float32Array
  cat: Uint16Array
  /** ZIP as an integer, 0 when unknown. */
  zip: Uint32Array
  /** Where the venue lives in the tile data, so its name can be looked up later. */
  tileIndex: Uint8Array
  pointIndex: Uint32Array
  /** All places in the market, binned on a square grid covering the circle. */
  baseGrid: Float32Array
  baseSize: number
  baseTotal: number
  /** All places per ZIP. */
  baseByZip: Map<number, number>
}

/** A place is a venue if its category is in `categories` or its brand is in `brands`. */
export function buildMarket(tiles: Tile[], center: LonLat, radiusMi: number, categories: ReadonlySet<number>, brands: ReadonlySet<number> = new Set()): Market {
  const proj = makeProjection(center)
  const tileSize = WORLD / 2 ** TILE_ZOOM
  const r2 = radiusMi * radiusMi
  const baseSize = Math.ceil((2 * radiusMi) / BASE_CELL_MI)
  const baseGrid = new Float32Array(baseSize * baseSize)
  const baseByZip = new Map<number, number>()
  let baseTotal = 0

  const xs: number[] = []
  const ys: number[] = []
  const cats: number[] = []
  const zips: number[] = []
  const tileIdx: number[] = []
  const pointIdx: number[] = []

  tiles.forEach((tile, t) => {
    const ox = tile.tx * tileSize - proj.cx
    const oy = tile.ty * tileSize - proj.cy
    const scale = tileSize / 65536 / proj.unitsPerMile
    const xOff = ox / proj.unitsPerMile
    const yOff = oy / proj.unitsPerMile
    for (const run of tile.runs) {
      const wholeRun = categories.has(run.cat)
      const checkBrand = !wholeRun && brands.size > 0
      for (let i = run.start, end = run.start + run.count; i < end; i++) {
        const x = xOff + tile.x[i] * scale
        const y = -(yOff + tile.y[i] * scale)
        if (x * x + y * y > r2) continue
        const zi = tile.zipIdx[i]
        const zip = zi === NO_ZIP ? 0 : tile.zips[zi]
        const gx = Math.min(baseSize - 1, Math.floor((x + radiusMi) / BASE_CELL_MI))
        const gy = Math.min(baseSize - 1, Math.floor((y + radiusMi) / BASE_CELL_MI))
        baseGrid[gy * baseSize + gx]++
        baseTotal++
        if (zip) baseByZip.set(zip, (baseByZip.get(zip) ?? 0) + 1)
        if (wholeRun || (checkBrand && brands.has(tile.brand[i]))) {
          xs.push(x)
          ys.push(y)
          cats.push(run.cat)
          zips.push(zip)
          tileIdx.push(t)
          pointIdx.push(i)
        }
      }
    }
  })

  return {
    center,
    radiusMi,
    proj,
    tiles,
    n: xs.length,
    x: Float32Array.from(xs),
    y: Float32Array.from(ys),
    cat: Uint16Array.from(cats),
    zip: Uint32Array.from(zips),
    tileIndex: Uint8Array.from(tileIdx),
    pointIndex: Uint32Array.from(pointIdx),
    baseGrid,
    baseSize,
    baseTotal,
    baseByZip,
  }
}

/** All places within `r` miles of a point, from the baseline grid. */
export function baselineWithin(m: Market, cx: number, cy: number, r: number): number {
  const size = m.baseSize
  const toCell = (v: number) => Math.floor((v + m.radiusMi) / BASE_CELL_MI)
  const x0 = Math.max(0, toCell(cx - r))
  const x1 = Math.min(size - 1, toCell(cx + r))
  const y0 = Math.max(0, toCell(cy - r))
  const y1 = Math.min(size - 1, toCell(cy + r))
  const r2 = r * r
  let sum = 0
  for (let gy = y0; gy <= y1; gy++) {
    const dy = (gy + 0.5) * BASE_CELL_MI - m.radiusMi - cy
    for (let gx = x0; gx <= x1; gx++) {
      const dx = (gx + 0.5) * BASE_CELL_MI - m.radiusMi - cx
      if (dx * dx + dy * dy <= r2) sum += m.baseGrid[gy * size + gx]
    }
  }
  return sum
}
