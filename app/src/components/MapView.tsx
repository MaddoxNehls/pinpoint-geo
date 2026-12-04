import { useEffect, useRef, useState } from 'react'
import { LngLatBounds, Map as MapLibre, NavigationControl, Popup, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import type { Tab } from '../App'
import type { Reference } from '../hooks/useData'
import type { Theme } from '../hooks/useTheme'
import { circleRing, makeProjection } from '../lib/geo'
import type { Market } from '../lib/market'
import { venueName } from '../lib/names'
import type { Plan } from '../lib/plan'
import type { Settings } from '../state'

setWorkerUrl(workerUrl)

/** Basemap and overlay colours per theme. The overlay colours mirror the CSS variables. */
const THEMES = {
  light: {
    style: 'https://tiles.openfreemap.org/styles/positron',
    ink: '#111111',
    onInk: '#ffffff',
    venue: '#ff4a1c',
    muted: '#9b9b9b',
    veil: '#f3f3f1',
    veilOpacity: 0.72,
    selectedLine: '#111111',
    selectedFill: 0.34,
  },
  dark: {
    style: 'https://tiles.openfreemap.org/styles/dark',
    ink: '#f2f2ee',
    onInk: '#141414',
    venue: '#ff5a2e',
    muted: '#8c8c87',
    veil: '#000000',
    veilOpacity: 0.5,
    selectedLine: '#ffe14d',
    selectedFill: 0.1,
  },
} as const

/** The highlighter colour that marks whatever is selected, in the panel and on the map. */
const MARK = '#ffe14d'

const SOURCES = ['mask', 'market', 'skips', 'pins', 'labels', 'venues'] as const
const CLICKABLE = ['venues', 'labels-badge', 'pins-fill']

interface Props {
  theme: Theme
  settings: Settings
  reference: Reference | undefined
  market: Market | null
  plan: Plan | null
  tab: Tab
  zipSet: Set<number>
  selectedPin: number | null
  hoveredPin: number | null
  onSelectPin: (i: number) => void
}

type FC = { type: 'FeatureCollection'; features: object[] }
const fc = (features: object[] = []): FC => ({ type: 'FeatureCollection', features })
const setData = (map: MapLibre, id: string, data: FC) => (map.getSource(id) as GeoJSONSource | undefined)?.setData(data as never)
const boundsOf = (ring: [number, number][]) => ring.reduce((b, c) => b.extend(c), new LngLatBounds(ring[0], ring[0]))

/** On wide screens the plan panel floats over the left of the map; keep the market clear of it. */
function viewPadding(extra: number) {
  const panel = document.querySelector<HTMLElement>('.panel')
  const floating = panel && window.matchMedia('(min-width: 861px)').matches
  return { top: extra, right: extra, bottom: extra, left: extra + (floating ? panel.offsetWidth + 16 : 0) }
}

/**
 * The stock dark basemap is too dark to navigate by: labels and minor roads sit within a few
 * percent of the background. Lift labels to a soft light grey with a dark halo and give roads
 * enough contrast to follow, while keeping everything quieter than the plan drawn on top.
 */
const DARK_ROADS: Record<string, string> = {
  highway_path: '#262625',
  highway_minor: '#2e2e2c',
  highway_major_casing: '#4c4c49',
  highway_major_subtle: '#3a3a38',
  highway_motorway_casing: '#5a5a56',
}

function tuneDarkBasemap(map: MapLibre) {
  for (const layer of map.getStyle().layers) {
    if (layer.type !== 'symbol' || !layer.layout?.['text-field']) continue
    map.setPaintProperty(layer.id, 'text-color', '#c4c4bd')
    map.setPaintProperty(layer.id, 'text-halo-color', '#0c0c0c')
    map.setPaintProperty(layer.id, 'text-halo-width', 1.4)
  }
  for (const [id, color] of Object.entries(DARK_ROADS)) {
    if (map.getLayer(id)) map.setPaintProperty(id, 'line-color', color)
  }
}

/** Everything Pinpoint draws on top of the basemap. Runs again whenever the basemap style is swapped. */
function addPlanLayers(map: MapLibre, theme: Theme) {
  const c = THEMES[theme]
  for (const id of SOURCES) map.addSource(id, { type: 'geojson', data: fc() as never })

  map.addLayer({ id: 'mask', type: 'fill', source: 'mask', paint: { 'fill-color': c.veil, 'fill-opacity': c.veilOpacity } })
  map.addLayer({ id: 'market', type: 'line', source: 'market', paint: { 'line-color': c.ink, 'line-width': 1, 'line-dasharray': [3, 3], 'line-opacity': 0.55 } })
  map.addLayer({ id: 'skips-fill', type: 'fill', source: 'skips', paint: { 'fill-color': c.ink, 'fill-opacity': 0.08 } })
  map.addLayer({ id: 'skips-line', type: 'line', source: 'skips', paint: { 'line-color': c.ink, 'line-opacity': 0.5, 'line-width': 1, 'line-dasharray': [2, 2] } })
  map.addLayer({
    id: 'pins-fill',
    type: 'fill',
    source: 'pins',
    paint: { 'fill-color': ['case', ['get', 'selected'], MARK, c.ink], 'fill-opacity': ['case', ['get', 'selected'], c.selectedFill, 0.06] },
  })
  map.addLayer({ id: 'pins-line', type: 'line', source: 'pins', paint: { 'line-color': ['case', ['get', 'selected'], c.selectedLine, c.ink], 'line-width': ['case', ['get', 'selected'], 2.5, 1.5] } })
  map.addLayer({
    id: 'venues',
    type: 'circle',
    source: 'venues',
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, ['case', ['get', 'on'], 2.2, 1.4], 13, ['case', ['get', 'on'], 5.5, 4]],
      'circle-color': ['case', ['get', 'on'], c.venue, c.muted],
      'circle-opacity': ['case', ['get', 'on'], 1, 0.65],
      'circle-stroke-color': c.onInk,
      'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 9, 0, 12, 1],
    },
  })
  map.addLayer({
    id: 'labels-badge',
    type: 'circle',
    source: 'labels',
    paint: { 'circle-radius': 10, 'circle-color': ['case', ['get', 'selected'], MARK, c.ink], 'circle-stroke-color': ['case', ['get', 'selected'], '#111111', c.onInk], 'circle-stroke-width': 1.5 },
  })
  map.addLayer({
    id: 'labels-text',
    type: 'symbol',
    source: 'labels',
    layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-allow-overlap': true, 'text-ignore-placement': true },
    paint: { 'text-color': ['case', ['get', 'selected'], '#111111', c.onInk] },
  })
}

export function MapView({ theme, settings, reference, market, plan, tab, zipSet, selectedPin, hoveredPin, onSelectPin }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibre | null>(null)
  /** True while the plan layers exist; false during a basemap swap. */
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  // Handlers are bound once; they read the latest props through this ref.
  const latest = useRef({ market, reference, onSelectPin, theme })
  useEffect(() => {
    latest.current = { market, reference, onSelectPin, theme }
  })

  useEffect(() => {
    let map: MapLibre
    try {
      map = new MapLibre({
        container: container.current!,
        style: THEMES[theme].style,
        center: [settings.city.lon, settings.city.lat],
        zoom: 9,
        attributionControl: { compact: true, customAttribution: 'Places © <a href="https://overturemaps.org" target="_blank" rel="noreferrer">Overture Maps Foundation</a>' },
      })
    } catch {
      // WebGL is unavailable. Reported once, from the only place it can be detected.
      // oxlint-disable-next-line react/set-state-in-effect
      setFailed(true)
      return
    }
    mapRef.current = map
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    map.dragRotate.disable()
    map.touchZoomRotate.disableRotation()

    map.on('style.load', () => {
      if (latest.current.theme === 'dark') tuneDarkBasemap(map)
      addPlanLayers(map, latest.current.theme)
      setReady(true)
    })

    const pinClick = (e: { features?: { properties?: Record<string, unknown> }[] }) => {
      const pin = e.features?.[0]?.properties?.pin
      if (typeof pin === 'number') latest.current.onSelectPin(pin)
    }
    let popup: Popup | null = null
    map.on('click', (e) => {
      if (!map.getLayer('venues')) return
      const [venue] = map.queryRenderedFeatures(e.point, { layers: ['venues'] })
      if (!venue) {
        const [pin] = map.queryRenderedFeatures(e.point, { layers: ['labels-badge', 'pins-fill'] })
        if (pin) pinClick({ features: [pin] })
        return
      }
      const { market: m, reference: ref } = latest.current
      const i = venue.properties.i as number
      if (!m || i >= m.n) return
      const body = document.createElement('div')
      body.className = 'venue-popup'
      const name = body.appendChild(document.createElement('strong'))
      name.textContent = '…'
      const kind = body.appendChild(document.createElement('span'))
      const zip = m.zip[i] ? `, ZIP ${String(m.zip[i]).padStart(5, '0')}` : ''
      kind.textContent = `${ref?.byId.get(m.cat[i])?.label ?? 'Place'}${zip}`
      venueName(m, i)
        .then((n) => (name.textContent = n || 'Unnamed place'))
        .catch(() => (name.textContent = 'Name unavailable'))
      popup?.remove()
      popup = new Popup({ closeButton: false, offset: 8, maxWidth: '260px' }).setLngLat((venue.geometry as { coordinates: [number, number] }).coordinates).setDOMContent(body).addTo(map)
    })
    for (const layer of CLICKABLE) {
      map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'))
      map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''))
    }

    return () => {
      mapRef.current = null
      setReady(false)
      map.remove()
    }
    // The map is created once; later changes move or restyle it in the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Switching theme swaps the basemap, which discards our layers; 'style.load' puts them back.
  const appliedTheme = useRef(theme)
  useEffect(() => {
    const map = mapRef.current
    if (!map || appliedTheme.current === theme) return
    appliedTheme.current = theme
    setReady(false)
    map.setStyle(THEMES[theme].style)
  }, [theme])

  // Market outline, and a veil over everything outside it. Drawn from settings so it appears before the data does.
  const { lat, lon } = settings.city
  const { radiusMi } = settings
  const pinOpen = selectedPin !== null
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const ring = circleRing(makeProjection({ lat, lon }), 0, 0, radiusMi, 120)
    const world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]]
    setData(map, 'market', fc([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ring } }]))
    setData(map, 'mask', fc([{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [world, ring] } }]))
    map.fitBounds(boundsOf(ring), { padding: viewPadding(40), duration: 600 })
    // `pinOpen` is a dependency so that closing a pin's detail returns to the whole market.
  }, [ready, lat, lon, radiusMi, pinOpen])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    if (!market || !plan) {
      setData(map, 'venues', fc())
      return
    }
    const off: object[] = []
    const on: object[] = []
    for (let i = 0; i < market.n; i++) {
      const ll = market.proj.toLonLat(market.x[i], market.y[i])
      const covered = tab === 'pins' ? plan.assignment[i] >= 0 : zipSet.has(market.zip[i])
      ;(covered ? on : off).push({ type: 'Feature', properties: { i, on: covered }, geometry: { type: 'Point', coordinates: [ll.lon, ll.lat] } })
    }
    // Covered venues go last so they are drawn on top of the muted ones.
    setData(map, 'venues', fc([...off, ...on]))
  }, [ready, market, plan, tab, zipSet])

  // Pins are redrawn on hover, so they are kept apart from the (much larger) venue layer.
  const skips = settings.skips
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    if (!market || !plan || tab !== 'pins') {
      for (const id of ['pins', 'labels', 'skips']) setData(map, id, fc())
      return
    }
    const lit = (i: number) => i === selectedPin || i === hoveredPin
    const circle = (x: number, y: number, r: number, properties: object) => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [circleRing(market.proj, x, y, r)] } })
    setData(
      map,
      'skips',
      fc(
        skips.map((s) => {
          const [x, y] = market.proj.fromLonLat(s.lon, s.lat)
          return circle(x, y, s.radiusMi, {})
        }),
      ),
    )
    setData(map, 'pins', fc(plan.pins.map((p, i) => circle(p.x, p.y, p.radiusMi, { pin: i, selected: lit(i) }))))
    setData(
      map,
      'labels',
      fc(
        plan.pins.map((p, i) => {
          const top = market.proj.toLonLat(p.x, p.y + p.radiusMi)
          return { type: 'Feature', properties: { pin: i, label: String(i + 1), selected: lit(i) }, geometry: { type: 'Point', coordinates: [top.lon, top.lat] } }
        }),
      ),
    )
  }, [ready, market, plan, tab, selectedPin, hoveredPin, skips])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready || !market || !plan || selectedPin === null) return
    const p = plan.pins[selectedPin]
    if (!p) return
    map.fitBounds(boundsOf(circleRing(market.proj, p.x, p.y, p.radiusMi, 16)), { padding: viewPadding(130), duration: 700, maxZoom: 13 })
  }, [ready, market, plan, selectedPin])

  return (
    <div className="map-wrap">
      <div ref={container} className="map" role="application" aria-label={`Map of the plan for ${settings.city.name}`} />
      {failed && <p className="map-fallback">This browser can't draw the map (WebGL is unavailable). The plan and exports still work.</p>}
      <ul className="legend" aria-label="Map legend">
        <li>
          <i className="dot on" /> {tab === 'pins' ? 'Venue inside a pin' : 'Venue in a chosen ZIP'}
        </li>
        <li>
          <i className="dot off" /> Venue left out
        </li>
        {tab === 'pins' && (
          <li>
            <i className="ring" /> Radius pin, ranked
          </li>
        )}
        {tab === 'pins' && settings.skips.length > 0 && (
          <li>
            <i className="ring skipped" /> Skipped area
          </li>
        )}
      </ul>
    </div>
  )
}
