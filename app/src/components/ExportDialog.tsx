import { useEffect, useRef, useState } from 'react'
import type { Tab } from '../App'
import { plural } from '../format'
import { download, googleAdsEditorCsv, LIMITS, metaTargetingJson, pinsCsv, pinsGeoJson, zipList, zipsCsv } from '../lib/exports'
import type { Market } from '../lib/market'
import type { Plan } from '../lib/plan'
import type { ZipRow } from '../lib/zips'
import type { Settings } from '../state'

interface Props {
  settings: Settings
  market: Market
  plan: Plan
  zipRows: ZipRow[]
  initialTab: Tab
  onClose: () => void
}

export function ExportDialog({ settings, market, plan, zipRows, initialTab, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [campaign, setCampaign] = useState(`${settings.city.name} geo test`)
  const slug = `pinpoint-${settings.city.name}-${settings.city.st}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '')
  const pins = plan.pins

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  const zips = (
    <section>
      <h3>{plural(zipRows.length, 'ZIP code')}</h3>
      <p>The one format every platform takes. Change how many ZIPs are included with the slider on the ZIP codes tab.</p>
      <Export
        title="ZIP list, one per line"
        note={`Meta: Locations, Add locations in bulk, type Postal code. Google Ads: bulk locations, up to 1,000 per paste. TikTok: Bulk upload, Zip/Postal code (US only, up to ${LIMITS.tiktokLocations.toLocaleString('en-US')} per ad group).`}
        content={() => zipList(zipRows)}
        filename={`${slug}-zips.txt`}
      />
      <Export title="ZIPs with venue counts and index" note="For the media plan." content={() => zipsCsv(zipRows)} filename={`${slug}-zips.csv`} type="text/csv" />
    </section>
  )

  const radius = (
    <section>
      <h3>{plural(pins.length, 'radius pin')}</h3>
      <label className="field">
        <span className="field-label">Campaign name for the Google file</span>
        <input type="text" value={campaign} onChange={(e) => setCampaign(e.target.value)} />
      </label>
      <Export
        title="Google Ads Editor"
        note={`CSV with one proximity target per row, written as (${settings.pinRadiusMi}mi:latitude:longitude). Import it in Google Ads Editor; the campaign name must match an existing campaign. Google allows ${LIMITS.googleProximityPerCampaign} proximity targets per campaign.`}
        content={() => googleAdsEditorCsv(pins, campaign.trim() || 'Campaign')}
        filename={`${slug}-google-ads-editor.csv`}
        type="text/csv"
      />
      <Export
        title="Meta Marketing API"
        note={`The geo_locations block of an ad set's targeting spec, with each pin as a custom location (limit ${LIMITS.metaCustomLocations}). Meta documents no bulk import for pins in Ads Manager: without the API, drop pins by hand from the coordinates file, or use the ZIP list.`}
        content={() => metaTargetingJson(pins)}
        filename={`${slug}-meta-targeting.json`}
        type="application/json"
      />
      <Export title="Coordinates and stats" note="Latitude, longitude, radius, venues and index for every pin." content={() => pinsCsv(pins)} filename={`${slug}-pins.csv`} type="text/csv" />
      <Export title="GeoJSON circles" note="For a GIS tool or any map." content={() => pinsGeoJson(pins, market.proj)} filename={`${slug}-pins.geojson`} type="application/geo+json" />
    </section>
  )

  return (
    <dialog ref={dialog} className="export" aria-labelledby="export-title" onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current.close()}>
      <div className="export-body">
        <header>
          <h2 id="export-title">Export this plan</h2>
          <button type="button" className="close" aria-label="Close" onClick={() => dialog.current?.close()}>
            ×
          </button>
        </header>
        {initialTab === 'zips' ? [<div key="z">{zips}</div>, <div key="r">{radius}</div>] : [<div key="r">{radius}</div>, <div key="z">{zips}</div>]}
        <p className="hint">
          Running housing, employment or credit ads on Meta? Those campaigns can't target by ZIP, and Meta widens every pin to at least 15 miles, so a plan
          this precise won't survive import.
        </p>
      </div>
    </dialog>
  )
}

function Export({ title, note, content, filename, type }: { title: string; note: string; content: () => string; filename: string; type?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="export-item">
      <div>
        <h4>{title}</h4>
        <p>{note}</p>
      </div>
      <div className="export-actions">
        <button
          type="button"
          className="button"
          onClick={() => {
            navigator.clipboard.writeText(content()).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 1800)
            })
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button type="button" className="button" onClick={() => download(filename, content(), type)}>
          Download
        </button>
      </div>
    </div>
  )
}
