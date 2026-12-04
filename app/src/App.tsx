import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Brief } from './components/Brief'
import { ExportDialog } from './components/ExportDialog'
import { CopyLink, Results } from './components/Results'
import { useMarketTiles, useReference } from './hooks/useData'
import { useTheme } from './hooks/useTheme'
import { AUDIENCES } from './lib/audiences'
import { buildMarket } from './lib/market'
import { planPins } from './lib/plan'
import { rankZips } from './lib/zips'
import { decodeSettings, encodeSettings, type Settings } from './state'

export type Tab = 'pins' | 'zips'

// MapLibre is most of the bundle; the plan itself doesn't need to wait for it.
const MapView = lazy(() => import('./components/MapView').then((m) => ({ default: m.MapView })))

const listOf = (names: string[]) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)

export default function App() {
  const [settings, setSettings] = useState<Settings>(() => decodeSettings(window.location.hash))
  const [tab, setTab] = useState<Tab>('pins')
  const [zipCount, setZipCount] = useState(20)
  const [selectedPin, setSelectedPin] = useState<number | null>(null)
  const [exporting, setExporting] = useState(false)
  const [hoveredPin, setHoveredPin] = useState<number | null>(null)
  const [theme, toggleTheme] = useTheme()

  const update = (patch: Partial<Settings>) => {
    setSelectedPin(null)
    setHoveredPin(null)
    // Skipped areas belong to a market; a new city starts clean.
    setSettings((s) => ({ ...s, ...patch, skips: patch.skips ?? (patch.city ? [] : s.skips) }))
  }

  useEffect(() => {
    window.history.replaceState(null, '', `#${encodeSettings(settings)}`)
  }, [settings])

  // A plan link pasted into an already-open tab changes only the hash.
  useEffect(() => {
    const onHash = () => {
      setSelectedPin(null)
      setSettings(decodeSettings(window.location.hash))
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const reference = useReference()
  const ref = reference.status === 'ready' ? reference.data : undefined
  const tiles = useMarketTiles(ref?.manifest, settings.city, settings.radiusMi)

  const categoryIds = useMemo(() => {
    const ids = new Set<number>()
    for (const key of settings.categories) {
      const c = ref?.byKey.get(key)
      if (c) ids.add(c.id)
    }
    return ids
  }, [ref, settings.categories])

  const brandIds = useMemo(() => {
    const ids = new Set<number>()
    for (const name of settings.brands) {
      const b = ref?.brandByName.get(name)
      if (b) ids.add(b.id)
    }
    return ids
  }, [ref, settings.brands])

  const { city, radiusMi, pinRadiusMi, maxPins, objective } = settings
  const market = useMemo(
    () => (tiles.status === 'ready' ? buildMarket(tiles.data, { lat: city.lat, lon: city.lon }, radiusMi, categoryIds, brandIds) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tiles.status === 'ready' ? tiles.data : null, city.lat, city.lon, radiusMi, categoryIds, brandIds],
  )
  const { skips } = settings
  const plan = useMemo(() => {
    if (!market) return null
    const skip = skips.map((s) => {
      const [x, y] = market.proj.fromLonLat(s.lon, s.lat)
      return { x, y, radiusMi: s.radiusMi }
    })
    return planPins(market, { pinRadiusMi, maxPins, objective, skip })
  }, [market, pinRadiusMi, maxPins, objective, skips])
  const zipPlan = useMemo(() => (market ? rankZips(market, objective) : null), [market, objective])
  const zipRows = useMemo(() => zipPlan?.rows.slice(0, zipCount) ?? [], [zipPlan, zipCount])
  const zipSet = useMemo(() => new Set(zipRows.map((r) => Number(r.zip))), [zipRows])

  const brandsOnly = settings.categories.length === 0 && settings.brands.length > 0 && settings.brands.length <= 3
  const noun = AUDIENCES.find((a) => a.id === settings.audienceId)?.noun ?? (brandsOnly ? `${listOf(settings.brands)} locations` : 'matching venues')
  const error = reference.status === 'error' ? reference.message : tiles.status === 'error' ? tiles.message : null

  return (
    <div className="app">
      <aside className="panel">
        <header className="masthead">
          <h1>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="10" className="mark-ring" />
              <circle cx="12" cy="12" r="3.2" className="mark-dot" />
            </svg>
            Pinpoint
          </h1>
          <p>Geo-targeting plans from the places an audience actually goes.</p>
          <button type="button" className="theme-toggle" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} title={theme === 'dark' ? 'Light mode' : 'Dark mode'}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {theme === 'dark' ? (
                <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <circle cx="12" cy="12" r="4.2" />
                  <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" />
                </g>
              ) : (
                <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
              )}
            </svg>
          </button>
        </header>

        <Brief settings={settings} reference={ref} onChange={update} />

        <Results
          settings={settings}
          noun={noun}
          reference={ref}
          market={market}
          plan={plan}
          zipPlan={zipPlan}
          zipRows={zipRows}
          zipCount={zipCount}
          onZipCount={setZipCount}
          tab={tab}
          onTab={setTab}
          selectedPin={selectedPin}
          onSelectPin={setSelectedPin}
          onHoverPin={setHoveredPin}
          onSkip={(pin) => update({ skips: [...skips, { lat: pin.lat, lon: pin.lon, radiusMi: pin.radiusMi }] })}
          onRestore={() => update({ skips: [] })}
          error={error}
          onRetry={tiles.retry}
        />

        <footer className="colophon">
          <details>
            <summary>How this works, and what it can't tell you</summary>
            <p>
              Pinpoint reads every place in the market from Overture Maps and keeps the ones matching your venue types. It then places pins one at a time, each
              where it adds the most venues no earlier pin covers, so the list is ranked and you can cut it at any length.
            </p>
            <p>
              Ranking by over-index compares an area's venues with what its overall business density predicts. That is the difference between a neighbourhood
              that is full of pet businesses and one that is simply full of businesses.
            </p>
            <p>
              Venues are a proxy for where an audience spends time. They are not a headcount: Overture has no population data, so this shows where to aim, not
              how many people you'll reach. Check estimated audience size in the ad platform after you import.
            </p>
          </details>
          {ref && (
            <p>
              Places © <a href="https://overturemaps.org" target="_blank" rel="noreferrer">Overture Maps Foundation</a>, release {ref.manifest.release}.{' '}
              {(ref.manifest.places / 1e6).toFixed(1)}M US places with confidence of {ref.manifest.minConfidence} or higher; permanently closed places removed.
            </p>
          )}
        </footer>

        {/* A direct child of the panel so it stays pinned to the bottom wherever the panel is scrolled. */}
        {!error && plan && plan.pins.length > 0 && (
          <div className="export-bar">
            <button type="button" className="button primary" onClick={() => setExporting(true)}>
              Export this plan
            </button>
            <CopyLink />
          </div>
        )}
      </aside>

      <Suspense fallback={<div className="map-wrap" />}>
      <MapView
        theme={theme}
        settings={settings}
        reference={ref}
        market={market}
        plan={plan}
        tab={tab}
        zipSet={zipSet}
        selectedPin={selectedPin}
        hoveredPin={hoveredPin}
        onSelectPin={(i) => {
          setTab('pins')
          setSelectedPin(i)
        }}
      />
      </Suspense>

      {exporting && market && plan && (
        <ExportDialog settings={settings} market={market} plan={plan} zipRows={zipRows} initialTab={tab} onClose={() => setExporting(false)} />
      )}
    </div>
  )
}
