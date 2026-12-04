/** Looking up what a venue is called, on demand. */
import type { Market } from './market'
import { loadNames } from './tiles'

export async function venueName(m: Market, i: number): Promise<string> {
  const tile = m.tiles[m.tileIndex[i]]
  const run = tile.runs.find((r) => r.cat === m.cat[i])
  if (!run) return ''
  const names = await loadNames(tile, run)
  return names[m.pointIndex[i] - run.start] ?? ''
}
