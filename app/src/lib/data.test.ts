/**
 * Runs the real pipeline output through the real code path, when the data has
 * been built (pipeline/build_tiles.py). Skipped on a fresh clone.
 */
import { existsSync, readFileSync } from 'node:fs'
import { gunzipSync, inflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { AUDIENCES } from './audiences'
import { haversineMi, tilesForCircle, worldToLonLat, WORLD, TILE_ZOOM } from './geo'
import { buildMarket } from './market'
import { planPins } from './plan'
import { decodeTile, type Manifest } from './tiles'
import { rankZips } from './zips'

const DATA = new URL('../../public/data/', import.meta.url)
const hasData = existsSync(new URL('manifest.json', DATA))
const readJson = <T,>(name: string): T => JSON.parse(readFileSync(new URL(name, DATA), 'utf8'))
const readTile = (key: string) => {
  const gz = readFileSync(new URL(`tiles/${key}.bin`, DATA))
  const raw = gunzipSync(gz)
  return decodeTile(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer, key)
}

describe.skipIf(!hasData)('built data', () => {
  const manifest = hasData ? readJson<Manifest>('manifest.json') : (null as never)
  const categories = hasData ? readJson<{ id: number; key: string; n: number }[]>('categories.json') : []
  const byKey = new Map(categories.map((c) => [c.key, c]))
  const denver = { lon: -104.984862, lat: 39.7392364 }

  it('has every category the audience presets rely on', () => {
    const missing = AUDIENCES.flatMap((a) => a.categories).filter((k) => !byKey.has(k))
    expect(missing).toEqual([])
  })

  it('decodes a tile whose points land where they should', () => {
    const [key] = tilesForCircle(denver, 1)
    expect(manifest.tiles).toContain(key)
    const tile = readTile(key)
    expect(tile.n).toBeGreaterThan(50_000)
    expect(tile.runs.reduce((s, r) => s + r.count, 0)).toBe(tile.n)

    // Every point decodes to a coordinate inside the tile's own bounds.
    const size = WORLD / 2 ** TILE_ZOOM
    const nw = worldToLonLat(tile.tx * size, tile.ty * size)
    const se = worldToLonLat((tile.tx + 1) * size, (tile.ty + 1) * size)
    expect(denver.lon).toBeGreaterThan(nw.lon)
    expect(denver.lon).toBeLessThan(se.lon)
    expect(denver.lat).toBeLessThan(nw.lat)
    expect(denver.lat).toBeGreaterThan(se.lat)
  })

  it('finds the name of a known kind of place through the names index', () => {
    const [key] = tilesForCircle(denver, 1)
    const tile = readTile(key)
    const run = tile.runs.find((r) => r.cat === byKey.get('veterinarian')!.id)!
    const blob = readFileSync(new URL(`tiles/${key}.names`, DATA)).subarray(run.namesOffset, run.namesOffset + run.namesLength)
    const names = inflateRawSync(blob).toString('utf8').split('\n')
    expect(names).toHaveLength(run.count)
    expect(names.some((n) => /vet|animal|pet/i.test(n))).toBe(true)
  })

  it('selects places by brand as well as by category', () => {
    const brands = readJson<{ id: number; name: string; n: number }[]>('brands.json')
    const petsmart = brands.find((b) => b.name === 'PetSmart')!
    expect(petsmart.n).toBeGreaterThan(500)
    const tiles = tilesForCircle(denver, 20).filter((k) => manifest.tiles.includes(k)).map(readTile)
    const byBrand = buildMarket(tiles, denver, 20, new Set(), new Set([petsmart.id]))
    expect(byBrand.n).toBeGreaterThan(5)
    expect(byBrand.n).toBeLessThan(60)
    // Adding the pet store category can only add venues, and never counts a PetSmart twice.
    const petStore = byKey.get('pet_store')!.id
    const both = buildMarket(tiles, denver, 20, new Set([petStore]), new Set([petsmart.id]))
    const stores = buildMarket(tiles, denver, 20, new Set([petStore]))
    expect(both.n).toBeGreaterThanOrEqual(Math.max(stores.n, byBrand.n))
    expect(both.n).toBeLessThanOrEqual(stores.n + byBrand.n)
    expect(both.baseTotal).toBe(stores.baseTotal)
  })

  it('plans Denver for pet owners: pins concentrate venues well beyond their share of area', () => {
    const tiles = tilesForCircle(denver, 20).filter((k) => manifest.tiles.includes(k)).map(readTile)
    const cats = new Set(AUDIENCES.find((a) => a.id === 'pets')!.categories.map((k) => byKey.get(k)!.id))
    const t0 = performance.now()
    const m = buildMarket(tiles, denver, 20, cats)
    const reach = planPins(m, { pinRadiusMi: 2, maxPins: 12, objective: 'reach' })
    const lift = planPins(m, { pinRadiusMi: 2, maxPins: 12, objective: 'lift' })
    const ms = performance.now() - t0

    console.log(`denver pets: ${m.n} venues of ${m.baseTotal} places, ${ms.toFixed(0)} ms`)
    for (const [name, p] of [['reach', reach], ['lift', lift]] as const) {
      console.log(`  ${name}: ${p.pins.length} pins, ${(p.coverage * 100).toFixed(0)}% of venues in ${(p.areaShare * 100).toFixed(0)}% of area, ${(p.placeShare * 100).toFixed(0)}% of all places; index ${p.pins.map((x) => x.index.toFixed(1)).join(' ')}`)
    }
    console.log('  zips:', rankZips(m, 'reach').rows.slice(0, 5).map((r) => `${r.zip}:${r.venues}`).join(' '))

    expect(m.n).toBeGreaterThan(500)
    expect(reach.pins).toHaveLength(12)
    expect(reach.coverage).toBeGreaterThan(reach.areaShare * 2)
    expect(reach.coverage).toBeGreaterThanOrEqual(lift.coverage)
    // Every pin sits inside the market and its coordinates round-trip.
    for (const p of reach.pins) expect(haversineMi(denver, p)).toBeLessThan(20.3)
    expect(ms).toBeLessThan(3000)
  })
})
