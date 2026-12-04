/**
 * Coordinate helpers.
 *
 * Tiles store positions as integers in a 2^24-wide web-mercator "world"
 * (zoom-8 tile index in the high bits, 16 bits of in-tile position). For the
 * maths we project a market onto a flat plane measured in miles from its
 * centre. Mercator stretches distances by 1/cos(latitude); using the centre's
 * latitude for the whole market is off by about 1% at the edge of the largest
 * (50 mi) market, which is well inside the noise of the underlying data.
 */

export const TILE_ZOOM = 8
export const WORLD = 2 ** 24
const EARTH_CIRCUMFERENCE_MI = 24901.461
export const KM_PER_MILE = 1.609344

export interface LonLat {
  lon: number
  lat: number
}

export function lonLatToWorld(lon: number, lat: number): [number, number] {
  const phi = (lat * Math.PI) / 180
  const x = ((lon + 180) / 360) * WORLD
  const y = ((1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2) * WORLD
  return [x, y]
}

export function worldToLonLat(x: number, y: number): LonLat {
  const lon = (x / WORLD) * 360 - 180
  const n = Math.PI * (1 - (2 * y) / WORLD)
  const lat = (Math.atan(Math.sinh(n)) * 180) / Math.PI
  return { lon, lat }
}

export interface Projection {
  /** World units per mile at the market centre. */
  unitsPerMile: number
  cx: number
  cy: number
  /** Miles east / north of the centre. */
  toLonLat(xMi: number, yMi: number): LonLat
  fromLonLat(lon: number, lat: number): [number, number]
}

export function makeProjection(center: LonLat): Projection {
  const [cx, cy] = lonLatToWorld(center.lon, center.lat)
  const unitsPerMile = WORLD / (EARTH_CIRCUMFERENCE_MI * Math.cos((center.lat * Math.PI) / 180))
  return {
    unitsPerMile,
    cx,
    cy,
    toLonLat: (xMi, yMi) => worldToLonLat(cx + xMi * unitsPerMile, cy - yMi * unitsPerMile),
    fromLonLat: (lon, lat) => {
      const [x, y] = lonLatToWorld(lon, lat)
      return [(x - cx) / unitsPerMile, (cy - y) / unitsPerMile]
    },
  }
}

/** Keys ("x_y") of the zoom-8 tiles a circle touches. */
export function tilesForCircle(center: LonLat, radiusMi: number): string[] {
  const proj = makeProjection(center)
  const r = radiusMi * proj.unitsPerMile
  const size = WORLD / 2 ** TILE_ZOOM
  const max = 2 ** TILE_ZOOM - 1
  const clamp = (v: number) => Math.min(max, Math.max(0, Math.floor(v / size)))
  const keys: string[] = []
  for (let tx = clamp(proj.cx - r); tx <= clamp(proj.cx + r); tx++) {
    for (let ty = clamp(proj.cy - r); ty <= clamp(proj.cy + r); ty++) keys.push(`${tx}_${ty}`)
  }
  return keys
}

/** A circle as a closed lon/lat ring, for drawing. */
export function circleRing(proj: Projection, xMi: number, yMi: number, radiusMi: number, steps = 72): [number, number][] {
  const ring: [number, number][] = []
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI
    const p = proj.toLonLat(xMi + radiusMi * Math.cos(a), yMi + radiusMi * Math.sin(a))
    ring.push([p.lon, p.lat])
  }
  return ring
}

export function haversineMi(a: LonLat, b: LonLat): number {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLon = (b.lon - a.lon) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2
  return (EARTH_CIRCUMFERENCE_MI / Math.PI) * Math.asin(Math.sqrt(h))
}
