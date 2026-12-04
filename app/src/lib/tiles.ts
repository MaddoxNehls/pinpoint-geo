/**
 * Loading and decoding the static place tiles written by pipeline/build_tiles.py
 * (see that file for the byte layout).
 */

const DATA_URL = `${import.meta.env.BASE_URL}data/`
export const NO_ZIP = 0xffff

export interface CategoryRun {
  cat: number
  /** Index of the run's first point. */
  start: number
  count: number
  namesOffset: number
  namesLength: number
}

export interface Tile {
  key: string
  tx: number
  ty: number
  n: number
  runs: CategoryRun[]
  zips: Uint32Array
  x: Uint16Array
  y: Uint16Array
  zipIdx: Uint16Array
  /** Brand id per point; 0 when the place has no listed brand. */
  brand: Uint16Array
}

export interface Manifest {
  release: string
  tileZoom: number
  minConfidence: number
  places: number
  categories: number
  cities: number
  brands: number
  tiles: string[]
}

export function decodeTile(buf: ArrayBuffer, key: string): Tile {
  const view = new DataView(buf)
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3))
  if (magic !== 'PPT2') throw new Error(`Tile ${key} is not in the expected format`)
  const n = view.getUint32(4, true)
  const k = view.getUint32(8, true)
  const nz = view.getUint32(12, true)

  const runs: CategoryRun[] = []
  let offset = 16
  let start = 0
  for (let i = 0; i < k; i++, offset += 16) {
    const count = view.getUint32(offset + 4, true)
    runs.push({
      cat: view.getUint16(offset, true),
      start,
      count,
      namesOffset: view.getUint32(offset + 8, true),
      namesLength: view.getUint32(offset + 12, true),
    })
    start += count
  }
  if (start !== n) throw new Error(`Tile ${key} is corrupt (${start} of ${n} points indexed)`)

  const zips = new Uint32Array(buf, offset, nz)
  offset += nz * 4
  const x = new Uint16Array(buf, offset, n)
  offset += n * 2
  const y = new Uint16Array(buf, offset, n)
  offset += n * 2
  const zipIdx = new Uint16Array(buf, offset, n)
  offset += n * 2
  const brand = new Uint16Array(buf, offset, n)

  const [tx, ty] = key.split('_').map(Number)
  return { key, tx, ty, n, runs, zips, x, y, zipIdx, brand }
}

async function inflate(data: Blob, format: 'gzip' | 'deflate-raw'): Promise<ArrayBuffer> {
  return new Response(data.stream().pipeThrough(new DecompressionStream(format))).arrayBuffer()
}

async function fetchOk(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(DATA_URL + path, init)
  if (!res.ok) throw new Error(`Could not load ${path} (HTTP ${res.status})`)
  return res
}

export async function loadJson<T>(path: string): Promise<T> {
  return (await fetchOk(path)).json() as Promise<T>
}

const tileCache = new Map<string, Promise<Tile>>()

export function loadTile(key: string): Promise<Tile> {
  let tile = tileCache.get(key)
  if (!tile) {
    tile = fetchOk(`tiles/${key}.bin`)
      .then((res) => res.blob())
      .then((blob) => inflate(blob, 'gzip'))
      .then((buf) => decodeTile(buf, key))
    tile.catch(() => tileCache.delete(key))
    tileCache.set(key, tile)
  }
  return tile
}

const namesCache = new Map<string, Promise<string[]>>()

/** Names of every place in one category run, in point order. Fetches only that run's bytes. */
export function loadNames(tile: Tile, run: CategoryRun): Promise<string[]> {
  const id = `${tile.key}/${run.cat}`
  let names = namesCache.get(id)
  if (!names) {
    const end = run.namesOffset + run.namesLength - 1
    names = fetchOk(`tiles/${tile.key}.names`, { headers: { Range: `bytes=${run.namesOffset}-${end}` } })
      .then(async (res) => {
        let blob = await res.blob()
        // A host that ignores Range returns the whole file (200); cut our slice out of it.
        if (res.status === 200) blob = blob.slice(run.namesOffset, end + 1)
        return inflate(blob, 'deflate-raw')
      })
      .then((buf) => new TextDecoder().decode(buf).split('\n'))
    names.catch(() => namesCache.delete(id))
    namesCache.set(id, names)
  }
  return names
}
