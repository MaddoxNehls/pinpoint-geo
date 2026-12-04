import { describe, expect, it } from 'vitest'
import { decodeSettings, DEFAULTS, encodeSettings, type Settings } from './state'

describe('settings in the URL', () => {
  it('round-trips a preset plan', () => {
    const s: Settings = { ...DEFAULTS, audienceId: 'fitness', categories: decodeSettings('a=fitness').categories, city: { name: 'St. Louis', st: 'MO', lat: 38.6273, lon: -90.1979 }, radiusMi: 30, pinRadiusMi: 3, maxPins: 25, objective: 'reach' }
    expect(decodeSettings('#' + encodeSettings(s))).toEqual(s)
  })

  it('round-trips a custom audience', () => {
    const s: Settings = { ...DEFAULTS, audienceId: null, categories: ['brewery', 'bike_store'] }
    expect(decodeSettings(encodeSettings(s))).toEqual(s)
  })

  it('round-trips brands, including names with punctuation', () => {
    const s: Settings = { ...DEFAULTS, audienceId: null, categories: [], brands: ["Dunkin'", 'H&R Block', 'Exxon & Mobil Stations'] }
    expect(decodeSettings(encodeSettings(s))).toEqual(s)
    const mixed: Settings = { ...DEFAULTS, audienceId: null, categories: ['pet_store'], brands: ['Petco'] }
    expect(decodeSettings('#' + encodeSettings(mixed))).toEqual(mixed)
  })

  it('round-trips skipped areas', () => {
    const s: Settings = { ...DEFAULTS, skips: [{ lat: 39.65241, lon: -104.9567, radiusMi: 2 }, { lat: 39.8, lon: -105.1, radiusMi: 3 }] }
    expect(decodeSettings(encodeSettings(s))).toEqual(s)
    expect(decodeSettings('skip=abc;1,2;39.7,-105,2').skips).toEqual([{ lat: 39.7, lon: -105, radiusMi: 2 }])
  })

  it('falls back to defaults for anything malformed', () => {
    expect(decodeSettings('')).toEqual(DEFAULTS)
    expect(decodeSettings('#a=nope&ll=abc&r=7&pin=99&n=5000&by=magic')).toEqual(DEFAULTS)
  })

  it('never lets the pin be as large as the market', () => {
    expect(decodeSettings('r=5&pin=5').pinRadiusMi).toBe(1)
  })
})
