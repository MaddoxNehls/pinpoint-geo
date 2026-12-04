/**
 * Export formats. Each one follows the platform's own documentation
 * (links in the README); where a platform has no documented way to import
 * something, we don't pretend it does.
 */
import { circleRing, KM_PER_MILE, type Projection } from './geo'
import type { Pin } from './plan'
import type { ZipRow } from './zips'

export const LIMITS = {
  /** Google Ads: proximity targets per campaign. */
  googleProximityPerCampaign: 500,
  /** Google Ads: smallest allowed radius. */
  googleMinRadiusKm: 1,
  /** Meta Marketing API: custom_locations per ad set. */
  metaCustomLocations: 200,
  /** Meta Marketing API: custom location radius, miles. */
  metaMinRadiusMi: 0.63,
  metaMaxRadiusMi: 50,
  /** TikTok: location selections per ad group. */
  tiktokLocations: 3000,
} as const

const coord = (v: number) => v.toFixed(6)
const csvCell = (v: string | number) => {
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
const csv = (rows: (string | number)[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
const trimRadius = (r: number) => String(Number(r.toFixed(2)))

/**
 * Google Ads Editor — proximity targets use `(distance:latitude:longitude)`
 * in a Location column, one per row. Import via Account > Import > Paste text.
 */
export function googleAdsEditorCsv(pins: Pin[], campaign: string): string {
  return csv([['Campaign', 'Location'], ...pins.map((p) => [campaign, `(${trimRadius(p.radiusMi)}mi:${coord(p.lat)}:${coord(p.lon)})`])])
}

/** Meta Marketing API — the `geo_locations` block of an ad set's targeting spec. */
export function metaTargetingJson(pins: Pin[]): string {
  return JSON.stringify(
    {
      geo_locations: {
        custom_locations: pins.map((p) => ({
          latitude: Number(coord(p.lat)),
          longitude: Number(coord(p.lon)),
          radius: Number(trimRadius(p.radiusMi)),
          distance_unit: 'mile',
        })),
        location_types: ['home', 'recent'],
      },
    },
    null,
    2,
  )
}

/** A plain table of the plan, for a media plan doc or any other platform. */
export function pinsCsv(pins: Pin[]): string {
  return csv([
    ['pin', 'latitude', 'longitude', 'radius_mi', 'radius_km', 'venues_added', 'venues_in_pin', 'audience_index', 'cumulative_share'],
    ...pins.map((p, i) => [
      i + 1,
      coord(p.lat),
      coord(p.lon),
      trimRadius(p.radiusMi),
      (p.radiusMi * KM_PER_MILE).toFixed(2),
      p.added,
      p.venues,
      p.index.toFixed(2),
      p.cumulativeShare.toFixed(3),
    ]),
  ])
}

export function pinsGeoJson(pins: Pin[], proj: Projection): string {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: pins.map((p, i) => ({
      type: 'Feature',
      properties: { pin: i + 1, radius_mi: p.radiusMi, venues_added: p.added, venues_in_pin: p.venues, audience_index: Number(p.index.toFixed(2)) },
      geometry: { type: 'Polygon', coordinates: [circleRing(proj, p.x, p.y, p.radiusMi)] },
    })),
  })
}

/** One 5-digit ZIP per line: pastes into Meta's and Google's bulk location boxes and TikTok's bulk upload. */
export function zipList(rows: ZipRow[]): string {
  return rows.map((r) => r.zip).join('\n')
}

export function zipsCsv(rows: ZipRow[]): string {
  return csv([
    ['zip', 'venues', 'all_places', 'audience_index', 'cumulative_share'],
    ...rows.map((r) => [r.zip, r.venues, r.places, r.index.toFixed(2), r.cumulativeShare.toFixed(3)]),
  ])
}

export function download(filename: string, content: string, type = 'text/plain'): void {
  const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
