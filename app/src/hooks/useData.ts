import { useEffect, useMemo, useState } from 'react'
import { tilesForCircle, type LonLat } from '../lib/geo'
import { loadJson, loadTile, type Manifest, type Tile } from '../lib/tiles'
import type { City } from '../state'

export interface Category {
  id: number
  key: string
  label: string
  path: string[]
  /** Places with this category across the US. */
  n: number
}

export interface Brand {
  id: number
  name: string
  /** Locations across the US. */
  n: number
}

export interface Reference {
  manifest: Manifest
  categories: Category[]
  byKey: Map<string, Category>
  byId: Map<number, Category>
  brands: Brand[]
  brandByName: Map<string, Brand>
  cities: City[]
}

type Loadable<T> = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T }

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** The small files everything else depends on: manifest, taxonomy, city list. */
export function useReference(): Loadable<Reference> {
  const [state, setState] = useState<Loadable<Reference>>({ status: 'loading' })
  useEffect(() => {
    let live = true
    Promise.all([loadJson<Manifest>('manifest.json'), loadJson<Category[]>('categories.json'), loadJson<[string, string, number, number, number][]>('cities.json'), loadJson<Brand[]>('brands.json')])
      .then(([manifest, categories, cities, brands]) => {
        if (!live) return
        setState({
          status: 'ready',
          data: {
            manifest,
            categories,
            byKey: new Map(categories.map((c) => [c.key, c])),
            byId: new Map(categories.map((c) => [c.id, c])),
            brands,
            brandByName: new Map(brands.map((b) => [b.name, b])),
            cities: cities.map(([name, st, lat, lon]) => ({ name, st, lat, lon })),
          },
        })
      })
      .catch((e) => live && setState({ status: 'error', message: message(e) }))
    return () => {
      live = false
    }
  }, [])
  return state
}

/** The place tiles covering one market. `data` is empty when the market has no coverage. */
export function useMarketTiles(manifest: Manifest | undefined, center: LonLat, radiusMi: number): Loadable<Tile[]> & { retry: () => void } {
  const [attempt, setAttempt] = useState(0)
  const request = `${center.lat},${center.lon},${radiusMi},${attempt}`
  const [result, setResult] = useState<{ request: string; state: Loadable<Tile[]> }>({ request: '', state: { status: 'loading' } })

  const keys = useMemo(() => {
    if (!manifest) return null
    const available = new Set(manifest.tiles)
    return tilesForCircle(center, radiusMi).filter((k) => available.has(k))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manifest, center.lat, center.lon, radiusMi])

  useEffect(() => {
    if (!keys) return
    let live = true
    Promise.all(keys.map(loadTile))
      .then((tiles) => live && setResult({ request, state: { status: 'ready', data: tiles } }))
      .catch((e) => live && setResult({ request, state: { status: 'error', message: message(e) } }))
    return () => {
      live = false
    }
  }, [keys, request])

  const state: Loadable<Tile[]> = result.request === request ? result.state : { status: 'loading' }
  return { ...state, retry: () => setAttempt((a) => a + 1) }
}
