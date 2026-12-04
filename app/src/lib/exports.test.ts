import { describe, expect, it } from 'vitest'
import { googleAdsEditorCsv, metaTargetingJson, pinsCsv, pinsGeoJson, zipList, zipsCsv } from './exports'
import { makeProjection, haversineMi } from './geo'
import type { Pin } from './plan'
import { rankZips } from './zips'
import { cluster, fakeMarket, seeded } from './testing'

const pin = (over: Partial<Pin> = {}): Pin => ({
  x: 0,
  y: 0,
  lon: -104.984862,
  lat: 39.7392364,
  radiusMi: 2,
  added: 40,
  venues: 44,
  places: 900,
  index: 1.84,
  cumulativeShare: 0.31,
  ...over,
})

describe('exports', () => {
  it('writes Google Ads Editor proximity targets as (distance:latitude:longitude)', () => {
    const out = googleAdsEditorCsv([pin(), pin({ lat: 39.7, lon: -105.01, radiusMi: 1.5 })], 'Denver, pets')
    expect(out.split('\r\n')).toEqual(['Campaign,Location', '"Denver, pets",(2mi:39.739236:-104.984862)', '"Denver, pets",(1.5mi:39.700000:-105.010000)', ''])
  })

  it('writes a Meta targeting spec with custom_locations in miles', () => {
    const spec = JSON.parse(metaTargetingJson([pin()]))
    expect(spec.geo_locations.custom_locations).toEqual([{ latitude: 39.739236, longitude: -104.984862, radius: 2, distance_unit: 'mile' }])
    expect(spec.geo_locations.location_types).toEqual(['home', 'recent'])
  })

  it('numbers pins from 1 in the plain CSV', () => {
    const lines = pinsCsv([pin(), pin()]).trim().split('\r\n')
    expect(lines).toHaveLength(3)
    expect(lines[2].startsWith('2,39.739236,-104.984862,2,3.22,40,44,1.84,0.310')).toBe(true)
  })

  it('draws GeoJSON circles with the right radius on the ground', () => {
    const proj = makeProjection({ lon: -104.984862, lat: 39.7392364 })
    const fc = JSON.parse(pinsGeoJson([pin()], proj))
    const ring: [number, number][] = fc.features[0].geometry.coordinates[0]
    expect(ring[0]).toEqual(ring.at(-1))
    for (const [lon, lat] of ring) {
      expect(haversineMi({ lon, lat }, { lon: -104.984862, lat: 39.7392364 })).toBeCloseTo(2, 1)
    }
  })
})

describe('rankZips', () => {
  const rand = seeded(9)
  const venues = [...cluster(rand, -3, 0, 40, 1, 80202), ...cluster(rand, 3, 0, 25, 1, 80210), ...cluster(rand, 0, 5, 2, 1, 80301), ...cluster(rand, 0, -5, 6, 1, 2134), ...cluster(rand, 0, 0, 4, 1)]
  const others = [...cluster(rand, -3, 0, 3960, 1, 80202), ...cluster(rand, 3, 0, 175, 1, 80210), ...cluster(rand, 0, -5, 94, 1, 2134)]
  const m = fakeMarket(10, venues, others)

  it('ranks by venues, drops ZIPs with too few, and keeps leading zeros', () => {
    const plan = rankZips(m, 'reach')
    expect(plan.rows.map((r) => r.zip)).toEqual(['80202', '80210', '02134'])
    expect(plan.rows.map((r) => r.venues)).toEqual([40, 25, 6])
    expect(plan.withZip).toBe(73)
    expect(plan.total).toBe(77)
    expect(plan.rows[1].cumulativeShare).toBeCloseTo(65 / 77)
  })

  it('ranks over-indexed ZIPs first under lift', () => {
    const plan = rankZips(m, 'lift')
    expect(plan.rows[0].zip).toBe('80210')
    expect(plan.rows[0].index).toBeGreaterThan(plan.rows.find((r) => r.zip === '80202')!.index)
  })

  it('exports ZIPs one per line and as CSV', () => {
    const { rows } = rankZips(m, 'reach')
    expect(zipList(rows)).toBe('80202\n80210\n02134')
    expect(zipsCsv(rows).split('\r\n')[0]).toBe('zip,venues,all_places,audience_index,cumulative_share')
  })
})
