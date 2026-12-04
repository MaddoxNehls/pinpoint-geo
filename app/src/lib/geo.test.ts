import { describe, expect, it } from 'vitest'
import { haversineMi, lonLatToWorld, makeProjection, tilesForCircle, worldToLonLat } from './geo'

describe('geo', () => {
  it('round-trips lon/lat through world coordinates', () => {
    const [x, y] = lonLatToWorld(-122.4194, 37.7749)
    const back = worldToLonLat(x, y)
    expect(back.lon).toBeCloseTo(-122.4194, 6)
    expect(back.lat).toBeCloseTo(37.7749, 6)
  })

  it('measures local miles that agree with great-circle distance', () => {
    for (const center of [{ lon: -80.19, lat: 25.76 }, { lon: -122.33, lat: 47.61 }]) {
      const proj = makeProjection(center)
      expect(haversineMi(center, proj.toLonLat(10, 0))).toBeCloseTo(10, 1)
      expect(haversineMi(center, proj.toLonLat(0, -10))).toBeCloseTo(10, 0)
      const [x, y] = proj.fromLonLat(...(Object.values(proj.toLonLat(3, 4)) as [number, number]))
      expect(x).toBeCloseTo(3, 4)
      expect(y).toBeCloseTo(4, 4)
    }
  })

  it('finds the tiles a market touches', () => {
    expect(tilesForCircle({ lon: -104.98, lat: 39.74 }, 1)).toEqual(['53_97'])
    expect(tilesForCircle({ lon: -104.98, lat: 39.74 }, 50).length).toBeGreaterThanOrEqual(2)
  })
})
