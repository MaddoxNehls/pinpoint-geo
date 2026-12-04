import { useEffect, useRef, useState } from 'react'
import type { Tab } from '../App'
import { int, pct, plural, times } from '../format'
import type { Reference } from '../hooks/useData'
import type { Market } from '../lib/market'
import { venueName } from '../lib/names'
import type { Pin, Plan } from '../lib/plan'
import type { ZipPlan, ZipRow } from '../lib/zips'
import type { Settings } from '../state'

interface Props {
  settings: Settings
  noun: string
  reference: Reference | undefined
  market: Market | null
  plan: Plan | null
  zipPlan: ZipPlan | null
  zipRows: ZipRow[]
  zipCount: number
  onZipCount: (n: number) => void
  tab: Tab
  onTab: (t: Tab) => void
  selectedPin: number | null
  onSelectPin: (i: number | null) => void
  onHoverPin: (i: number | null) => void
  onSkip: (pin: Pin) => void
  onRestore: () => void
  error: string | null
  onRetry: () => void
  onExport: () => void
}

export function Results(props: Props) {
  const { settings, noun, market, plan, zipPlan, error } = props
  const where = `${settings.radiusMi} miles of ${settings.city.name}`

  if (error) {
    return (
      <section className="results notice" role="alert">
        <h2>The place data didn't load</h2>
        <p>{error}. Check your connection, then try again.</p>
        <button type="button" className="button" onClick={props.onRetry}>
          Try again
        </button>
      </section>
    )
  }
  if (!market || !plan || !zipPlan) {
    return (
      <section className="results notice" aria-busy="true">
        <p className="loading">Reading every place within {where}…</p>
        <div className="skeleton" aria-hidden="true">
          <i style={{ width: '92%' }} />
          <i style={{ width: '68%' }} />
          <i style={{ width: '100%', height: 8, marginTop: 14 }} />
          <i style={{ width: '100%', height: 8 }} />
          <i style={{ width: '100%', height: 8 }} />
        </div>
      </section>
    )
  }
  if (market.baseTotal === 0) {
    return (
      <section className="results notice">
        <h2>No places here</h2>
        <p>Pinpoint covers the United States, and there is no Overture place data within {where}. Pick a US city to plan a market.</p>
      </section>
    )
  }
  if (market.n === 0) {
    return (
      <section className="results notice">
        <h2>No {noun} here</h2>
        <p>
          None of the {int(market.baseTotal)} places within {where} match these venue types. Widen the market radius or add more venue types.
        </p>
      </section>
    )
  }
  if (plan.pins.length === 0) {
    return (
      <section className="results notice">
        <h2>Nothing stands out</h2>
        <p>
          There are {plural(market.n, 'matching venue')} within {where}, but no {settings.pinRadiusMi}-mile pin holds enough of them to be worth targeting. Try a
          larger pin radius or placing pins where venues are densest.
        </p>
        {settings.skips.length > 0 && (
          <button type="button" className="button" onClick={props.onRestore}>
            Restore {plural(settings.skips.length, 'skipped area')}
          </button>
        )}
      </section>
    )
  }

  const zipShare = props.zipRows.at(-1)?.cumulativeShare ?? 0
  const zipPlaces = props.zipRows.reduce((sum, r) => sum + r.places, 0)
  const showReachWarning = settings.objective === 'reach'
  return (
    <section className="results">
      {props.tab === 'pins' ? (
        <Headline subject={plural(plan.pins.length, 'pin')} singular={plan.pins.length === 1} noun={noun} coverage={plan.coverage} placeShare={plan.placeShare} areaShare={plan.areaShare} market={market} settings={settings} showReachWarning={showReachWarning} />
      ) : (
        <Headline subject={plural(props.zipRows.length, 'ZIP code')} singular={props.zipRows.length === 1} noun={noun} coverage={zipShare} placeShare={zipPlaces / market.baseTotal} market={market} settings={settings} showReachWarning={showReachWarning} />
      )}

      <div className="tabs" role="tablist" aria-label="Plan format">
        <button type="button" role="tab" id="tab-pins" aria-selected={props.tab === 'pins'} aria-controls="tabpanel" onClick={() => props.onTab('pins')}>
          Radius pins
        </button>
        <button type="button" role="tab" id="tab-zips" aria-selected={props.tab === 'zips'} aria-controls="tabpanel" onClick={() => props.onTab('zips')}>
          ZIP codes
        </button>
      </div>

      <div id="tabpanel" role="tabpanel" aria-labelledby={`tab-${props.tab}`}>
        {props.tab === 'pins' ? (
          <>
            <div className="pin-head" aria-hidden="true">
              <span>Pin</span>
              <span>New venues it adds</span>
              <span title="Share of places in the pin that are matching venues, relative to the market average">Index</span>
              <span title="Share of the market's venues covered by this pin and those above it">Running</span>
            </div>
            <ol className="pins">
            {plan.pins.map((pin, i) => (
              <PinRow key={i} index={i} pin={pin} market={market} plan={plan} reference={props.reference} open={props.selectedPin === i} onToggle={() => props.onSelectPin(props.selectedPin === i ? null : i)} onHover={props.onHoverPin} onSkip={() => props.onSkip(pin)} />
            ))}
            </ol>
            {settings.skips.length > 0 && (
              <p className="skipped">
                {plural(settings.skips.length, 'area')} skipped; the plan works around {settings.skips.length === 1 ? 'it' : 'them'}.{' '}
                <button type="button" className="link" onClick={props.onRestore}>
                  Restore
                </button>
              </p>
            )}
          </>
        ) : (
          <div className="zips">
            <label className="field">
              <span className="field-label">ZIP codes to include: {props.zipRows.length}</span>
              <input type="range" min={1} max={Math.max(1, Math.min(200, zipPlan.rows.length))} value={Math.min(props.zipCount, zipPlan.rows.length)} onChange={(e) => props.onZipCount(Number(e.target.value))} />
            </label>
            <table>
              <thead>
                <tr>
                  <th scope="col">ZIP</th>
                  <th scope="col" className="num">Venues</th>
                  <th scope="col" className="num">Index</th>
                  <th scope="col" className="num">Running share</th>
                </tr>
              </thead>
              <tbody>
                {props.zipRows.map((r) => (
                  <tr key={r.zip}>
                    <th scope="row">{r.zip}</th>
                    <td className="num">{int(r.venues)}</td>
                    <td className="num">
                      <IndexChip index={r.index} />
                    </td>
                    <td className="num">{pct(r.cumulativeShare)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="hint">
              ZIPs come from each venue's own address in Overture. {int(zipPlan.total - zipPlan.withZip)} of {int(zipPlan.total)} venues list no ZIP, and ZIPs with
              fewer than 3 venues are left out{zipPlan.rows.length > props.zipRows.length ? `; ${int(zipPlan.rows.length - props.zipRows.length)} more qualify` : ''}.
            </p>
          </div>
        )}
      </div>

      <div className="export-bar">
        <button type="button" className="button primary" onClick={props.onExport}>
          Export this plan
        </button>
        <CopyLink />
      </div>
    </section>
  )
}

interface HeadlineProps {
  /** "12 pins" or "20 ZIP codes". */
  subject: string
  singular: boolean
  noun: string
  coverage: number
  placeShare: number
  /** Unknown for ZIPs: Overture has their places, not their boundaries. */
  areaShare?: number
  market: Market
  settings: Settings
  showReachWarning: boolean
}

function Headline({ subject, singular, noun, coverage, placeShare, areaShare, market, settings, showReachWarning }: HeadlineProps) {
  const lifted = coverage > placeShare * 1.15
  const concentration = placeShare > 0 ? coverage / placeShare : 0
  return (
    <div className="headline">
      <h2 className="visually-hidden">
        {subject} {singular ? 'holds' : 'hold'} {pct(coverage)} of the {noun} and {pct(placeShare)} of all businesses.
      </h2>
      <p className="lead" aria-hidden="true">
        {subject} {singular ? 'holds' : 'hold'}
      </p>
      <div className="stats" aria-hidden="true">
        <Stat kind="venue" share={coverage} label={`of the market's ${int(market.n)} ${noun}`} />
        <Stat kind="base" share={placeShare} label={`of its ${int(market.baseTotal)} businesses and places`} />
      </div>
      <p className="verdict">
        {lifted && <strong>{times(concentration)} the concentration of the market as a whole</strong>}
        {lifted && areaShare !== undefined && ', '}
        {areaShare !== undefined && `on ${pct(areaShare)} of the land within ${settings.radiusMi} mi of ${settings.city.name}`}
        {(lifted || areaShare !== undefined) && '.'}
      </p>
      {!lifted && showReachWarning && (
        <p className="hint">This is no more selective than the market as a whole: it follows general business density. Placing pins where the audience over-indexes fixes that.</p>
      )}
    </div>
  )
}

function Stat({ kind, share, label }: { kind: 'venue' | 'base'; share: number; label: string }) {
  return (
    <div className={`stat ${kind}`}>
      <strong>{pct(share)}</strong>
      <span className="track">
        <span className="fill" style={{ width: `${Math.max(1, share * 100)}%` }} />
      </span>
      <span className="stat-label">{label}</span>
    </div>
  )
}

function IndexChip({ index }: { index: number }) {
  const level = index >= 1.5 ? 'high' : index >= 1.05 ? 'mid' : 'low'
  return (
    <span className={`index ${level}`} title="Share of places here that are matching venues, relative to the market average">
      {times(index)}
    </span>
  )
}

interface PinRowProps {
  index: number
  pin: Pin
  market: Market
  plan: Plan
  reference: Reference | undefined
  open: boolean
  onToggle: () => void
  onHover: (i: number | null) => void
  onSkip: () => void
}

function PinRow({ index, pin, market, plan, reference, open, onToggle, onHover, onSkip }: PinRowProps) {
  const ref = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [open])

  return (
    <li ref={ref} className={open ? 'open' : undefined} onMouseEnter={() => onHover(index)} onMouseLeave={() => onHover(null)}>
      <button type="button" className="pin-row" aria-expanded={open} onClick={onToggle}>
        <span className="badge">{index + 1}</span>
        <span className="pin-main">
          <span className="pin-added">+{plural(pin.added, 'venue')}</span>
          <span className="track">
            <span className="fill" style={{ width: `${Math.max(1, (pin.added / plan.pins[0].added) * 100)}%` }} />
          </span>
        </span>
        <IndexChip index={pin.index} />
        <span className="running" title="Share of the market's venues covered by this pin and those above it">
          {pct(pin.cumulativeShare)}
        </span>
      </button>
      {open && <PinDetail index={index} pin={pin} market={market} plan={plan} reference={reference} onSkip={onSkip} />}
    </li>
  )
}

function PinDetail({ index, pin, market, plan, reference, onSkip }: Omit<PinRowProps, "open" | "onToggle" | "onHover">) {
  const [names, setNames] = useState<string[] | null>(null)

  const members: number[] = []
  const byCategory = new Map<number, number>()
  for (let i = 0; i < market.n; i++) {
    if (plan.assignment[i] !== index) continue
    members.push(i)
    byCategory.set(market.cat[i], (byCategory.get(market.cat[i]) ?? 0) + 1)
  }
  const mix = [...byCategory.entries()].sort((a, b) => b[1] - a[1])

  useEffect(() => {
    let live = true
    // An even sample across the pin's venues rather than the first few, which would all be one category.
    const want = Math.min(8, members.length)
    const sample = Array.from({ length: want }, (_, k) => members[Math.floor((k * members.length) / want)])
    Promise.all(sample.map((i) => venueName(market, i)))
      .then((found) => live && setNames([...new Set(found.filter(Boolean))]))
      .catch(() => live && setNames([]))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [market, plan, index])

  return (
    <div className="pin-detail">
      <p>
        {plural(pin.venues, 'matching venue')} among {int(pin.places)} places, which is <strong>{times(pin.index)}</strong> the market's usual share.
        {pin.venues > pin.added && ` ${plural(pin.venues - pin.added, 'is', 'are')} already counted by an earlier pin.`}
      </p>
      <p className="mix">{mix.map(([cat, n]) => `${int(n)} ${reference?.byId.get(cat)?.label.toLowerCase() ?? 'other'}`).join(', ')}</p>
      <p className="names">
        {names === null ? 'Looking up venues…' : names.length === 0 ? 'Venue names are unavailable right now.' : `Including ${names.join(', ')}.`}
      </p>
      <p className="coords">
        {pin.lat.toFixed(5)}, {pin.lon.toFixed(5)}, radius {pin.radiusMi} mi
      </p>
      <button type="button" className="button small" onClick={onSkip} title="Leave this area out; the plan places the pin somewhere else">
        Skip this area
      </button>
    </div>
  )
}

function CopyLink() {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="button"
      onClick={() => {
        navigator.clipboard.writeText(window.location.href).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 1800)
        })
      }}
    >
      {copied ? 'Link copied' : 'Copy link to this plan'}
    </button>
  )
}
