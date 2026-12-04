/** The plan's inputs, and how they round-trip through the URL so a plan can be shared as a link. */
import { AUDIENCES } from './lib/audiences'
import type { Objective } from './lib/plan'

export interface City {
  name: string
  st: string
  lat: number
  lon: number
}

export interface Skip {
  lat: number
  lon: number
  radiusMi: number
}

export interface Settings {
  /** A preset id, or null once the venue types have been edited by hand. */
  audienceId: string | null
  categories: string[]
  /** Chains to plan around, by Overture brand name. */
  brands: string[]
  city: City
  radiusMi: number
  pinRadiusMi: number
  maxPins: number
  objective: Objective
  /** Areas ruled out by hand; the planner works around them. */
  skips: Skip[]
}

export const MARKET_RADII = [5, 10, 20, 30, 50]
export const PIN_RADII = [1, 2, 3, 5]
export const MAX_PINS = 50

export const DEFAULTS: Settings = {
  audienceId: 'pets',
  categories: AUDIENCES[0].categories,
  brands: [],
  city: { name: 'Denver', st: 'CO', lat: 39.7392, lon: -104.9849 },
  radiusMi: 20,
  pinRadiusMi: 2,
  maxPins: 12,
  objective: 'lift',
  skips: [],
}

export function encodeSettings(s: Settings): string {
  const p = new URLSearchParams()
  if (s.audienceId) p.set('a', s.audienceId)
  else {
    if (s.categories.length) p.set('cats', s.categories.join(','))
    if (s.brands.length) p.set('brands', s.brands.join('|'))
  }
  p.set('city', `${s.city.name},${s.city.st}`)
  p.set('ll', `${s.city.lat.toFixed(4)},${s.city.lon.toFixed(4)}`)
  p.set('r', String(s.radiusMi))
  p.set('pin', String(s.pinRadiusMi))
  p.set('n', String(s.maxPins))
  p.set('by', s.objective)
  if (s.skips.length) p.set('skip', s.skips.map((k) => `${k.lat.toFixed(5)},${k.lon.toFixed(5)},${k.radiusMi}`).join(';'))
  return p.toString().replace(/%2C/g, ',')
}

const pick = (value: number, allowed: number[], fallback: number) => (allowed.includes(value) ? value : fallback)

export function decodeSettings(hash: string): Settings {
  const p = new URLSearchParams(hash.replace(/^#/, ''))
  const s: Settings = { ...DEFAULTS }

  const preset = AUDIENCES.find((a) => a.id === p.get('a'))
  const cats = p.get('cats')?.split(',').filter(Boolean)
  if (preset) {
    s.audienceId = preset.id
    s.categories = preset.categories
  } else {
    const brands = p.get('brands')?.split('|').filter(Boolean) ?? []
    if (cats?.length || brands.length) {
      s.audienceId = null
      s.categories = cats ?? []
      s.brands = brands
    }
  }

  const [lat, lon] = (p.get('ll') ?? '').split(',').map(Number)
  const cityParts = (p.get('city') ?? '').split(',')
  if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && cityParts[0]) {
    s.city = { name: cityParts[0], st: cityParts[1] ?? '', lat, lon }
  }

  s.radiusMi = pick(Number(p.get('r')), MARKET_RADII, DEFAULTS.radiusMi)
  s.pinRadiusMi = pick(Number(p.get('pin')), PIN_RADII, DEFAULTS.pinRadiusMi)
  const n = Math.round(Number(p.get('n')))
  if (n >= 1 && n <= MAX_PINS) s.maxPins = n
  if (p.get('by') === 'reach' || p.get('by') === 'lift') s.objective = p.get('by') as Objective
  s.skips = (p.get('skip') ?? '')
    .split(';')
    .map((part) => part.split(',').map(Number))
    .filter((v) => v.length === 3 && v.every(Number.isFinite) && v[2] > 0)
    .map(([lat, lon, radiusMi]) => ({ lat, lon, radiusMi }))
  // A pin as large as the market is not a plan.
  if (s.pinRadiusMi >= s.radiusMi) s.pinRadiusMi = PIN_RADII[0]
  return s
}
