import { useEffect, useRef, useState } from 'react'
import { LngLatBounds, Map as MapLibre, NavigationControl, Popup, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import type { Tab } from '../App'
import type { Reference } from '../hooks/useData'
import { circleRing, makeProjection } from '../lib/geo'
import type { Market } from '../lib/market'
import { venueName } from '../lib/names'
import type { Plan } from '../lib/plan'
import type { Settings } from '../state'

setWorkerUrl(workerUrl)

const BASEMAP = 'https://tiles.openfreemap.org/styles/positron'
const PIN = '#5b3df5'
const VENUE = '#f26b1d'
const MUTED = '#a7a3b8'

interface Props {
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

export function MapView({ settings, reference, market, plan, tab, zipSet, selectedPin, hoveredPin, onSelectPin }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibre | null>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  // The click handlers are bound once; they read the latest props through this ref.
  const latest = useRef({ market, reference, onSelectPin })
  useEffect(() => {
    latest.current = { market, reference, onSelectPin }
  })

  useEffect(() => {
    let map: MapLibre
    try {
      map = new MapLibre({
        container: container.current!,
        style: BASEMAP,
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

    map.on('load', () => {
      for (const id of ['mask', 'market', 'skips', 'pins', 'labels', 'venues']) map.addSource(id, { type: 'geojson', data: fc() as never })

      map.addLayer({ id: 'mask', type: 'fill', source: 'mask', paint: { 'fill-color': '#f1f0f6', 'fill-opacity': 0.72 } })
      map.addLayer({ id: 'market', type: 'line', source: 'market', paint: { 'line-color': '#1c1b3a', 'line-width': 1.25, 'line-dasharray': [3, 3], 'line-opacity': 0.55 } })
      map.addLayer({ id: 'skips-fill', type: 'fill', source: 'skips', paint: { 'fill-color': '#1c1b3a', 'fill-opacity': 0.07 } })
      map.addLayer({ id: 'skips-line', type: 'line', source: 'skips', paint: { 'line-color': '#5a5878', 'line-width': 1.2, 'line-dasharray': [2, 2] } })
      map.addLayer({
        id: 'pins-halo',
        type: 'line',
        source: 'pins',
        paint: { 'line-color': PIN, 'line-width': ['case', ['get', 'selected'], 12, 6], 'line-opacity': 0.12, 'line-blur': 4 },
      })
      map.addLayer({
        id: 'pins-fill',
        type: 'fill',
        source: 'pins',
        paint: { 'fill-color': PIN, 'fill-opacity': ['case', ['get', 'selected'], 0.26, 0.12] },
      })
      map.addLayer({
        id: 'pins-line',
        type: 'line',
        source: 'pins',
        paint: { 'line-color': PIN, 'line-width': ['case', ['get', 'selected'], 3, 1.5] },
      })
      map.addLayer({
        id: 'venues',
        type: 'circle',
        source: 'venues',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, ['case', ['get', 'on'], 2.2, 1.4], 13, ['case', ['get', 'on'], 5.5, 4]],
          'circle-color': ['case', ['get', 'on'], VENUE, MUTED],
          'circle-opacity': ['case', ['get', 'on'], 0.95, 0.7],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 9, 0, 12, 1],
        },
      })
      map.addLayer({
        id: 'labels-badge',
        type: 'circle',
        source: 'labels',
        paint: { 'circle-radius': 10, 'circle-color': ['case', ['get', 'selected'], '#1c1b3a', PIN], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5 },
      })
      map.addLayer({
        id: 'labels-text',
        type: 'symbol',
        source: 'labels',
        layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-allow-overlap': true, 'text-ignore-placement': true },
        paint: { 'text-color': '#ffffff' },
      })

      const pinClick = (e: { features?: { properties?: Record<string, unknown> }[] }) => {
        const pin = e.features?.[0]?.properties?.pin
        if (typeof pin === 'number') latest.current.onSelectPin(pin)
      }
      map.on('click', 'labels-badge', pinClick)

      let popup: Popup | null = null
      map.on('click', (e) => {
        const [venue] = map.queryRenderedFeatures(e.point, { layers: ['venues'] })
        if (!venue) {
          const [pin] = map.queryRenderedFeatures(e.point, { layers: ['pins-fill'] })
          if (pin && !map.queryRenderedFeatures(e.point, { layers: ['labels-badge'] }).length) pinClick({ features: [pin] })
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
      for (const layer of ['venues', 'labels-badge', 'pins-fill']) {
        map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'))
        map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''))
      }
      setReady(true)
    })

    return () => {
      mapRef.current = null
      setReady(false)
      map.remove()
    }
    // The map is created once; later settings changes move it in the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Market outline, and a veil over everything outside it. Drawn from settings so it appears before the data does.
  const { lat, lon } = settings.city
  const { radiusMi } = settings
  const pinOpen = selectedPin !== null
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const proj = makeProjection({ lat, lon })
    const ring = circleRing(proj, 0, 0, radiusMi, 120)
    const world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]]
    setData(map, 'market', fc([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ring } }]))
    setData(map, 'mask', fc([{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [world, ring] } }]))
    const bounds = ring.reduce((b, c) => b.extend(c), new LngLatBounds(ring[0], ring[0]))
    map.fitBounds(bounds, { padding: 36, duration: 600 })
    // `pinOpen` is a dependency so that closing a pin's detail returns to the whole market.
  }, [ready, lat, lon, radiusMi, pinOpen])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    if (!market || !plan) {
      setData(map, 'venues', fc())
      return
    }
    const venues: object[] = []
    for (let i = 0; i < market.n; i++) {
      const ll = market.proj.toLonLat(market.x[i], market.y[i])
      const on = tab === 'pins' ? plan.assignment[i] >= 0 : zipSet.has(market.zip[i])
      venues.push({ type: 'Feature', properties: { i, on }, geometry: { type: 'Point', coordinates: [ll.lon, ll.lat] } })
    }
    // Covered venues are drawn last so they sit on top of the muted ones.
    venues.sort((a, b) => Number((a as { properties: { on: boolean } }).properties.on) - Number((b as { properties: { on: boolean } }).properties.on))
    setData(map, 'venues', fc(venues))
  }, [ready, market, plan, tab, zipSet])

  // Pins are redrawn on hover, so they are kept apart from the (much larger) venue layer.
  const skips = settings.skips
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    if (!market || !plan) {
      for (const id of ['pins', 'labels', 'skips']) setData(map, id, fc())
      return
    }
    const showPins = tab === 'pins'
    const lit = (i: number) => i === selectedPin || i === hoveredPin
    setData(
      map,
      'skips',
      fc(
        showPins
          ? skips.map((s) => {
              const [x, y] = market.proj.fromLonLat(s.lon, s.lat)
              return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circleRing(market.proj, x, y, s.radiusMi)] } }
            })
          : [],
      ),
    )
    setData(
      map,
      'pins',
      fc(showPins ? plan.pins.map((p, i) => ({ type: 'Feature', properties: { pin: i, selected: lit(i) }, geometry: { type: 'Polygon', coordinates: [circleRing(market.proj, p.x, p.y, p.radiusMi)] } })) : []),
    )
    setData(
      map,
      'labels',
      fc(
        showPins
          ? plan.pins.map((p, i) => {
              const top = market.proj.toLonLat(p.x, p.y + p.radiusMi)
              return { type: 'Feature', properties: { pin: i, label: String(i + 1), selected: lit(i) }, geometry: { type: 'Point', coordinates: [top.lon, top.lat] } }
            })
          : [],
      ),
    )
  }, [ready, market, plan, tab, selectedPin, hoveredPin, skips])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready || !market || !plan || selectedPin === null) return
    const p = plan.pins[selectedPin]
    if (!p) return
    const ring = circleRing(market.proj, p.x, p.y, p.radiusMi, 16)
    const bounds = ring.reduce((b, c) => b.extend(c), new LngLatBounds(ring[0], ring[0]))
    map.fitBounds(bounds, { padding: 150, duration: 700, maxZoom: 13 })
  }, [ready, market, plan, selectedPin])

  return (
    <div className="map-wrap">
      <div ref={container} className="map" role="application" aria-label={`Map of the plan for ${settings.city.name}`} />
      {failed && <p className="map-fallback">This browser can't draw the map (WebGL is unavailable). The plan and exports on the left still work.</p>}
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
