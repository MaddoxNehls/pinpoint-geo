/**
 * The plan's inputs, written as one sentence. Each underlined phrase opens its
 * editor directly below, so the whole brief stays readable while you change it.
 */
import { useId, useMemo, useState, type ReactNode } from 'react'
import { int } from '../format'
import type { Brand, Category, Reference } from '../hooks/useData'
import { AUDIENCES } from '../lib/audiences'
import { MARKET_RADII, MAX_PINS, PIN_RADII, type City, type Settings } from '../state'

type Field = 'audience' | 'radius' | 'city' | 'pins' | 'pinRadius' | 'objective'

interface Props {
  settings: Settings
  reference: Reference | undefined
  onChange: (patch: Partial<Settings>) => void
}

export function Brief({ settings, reference, onChange }: Props) {
  const [open, setOpen] = useState<Field | null>(null)
  const editorId = useId()
  const audience = AUDIENCES.find((a) => a.id === settings.audienceId)

  const token = (field: Field, text: ReactNode) => (
    <button type="button" className="token" aria-expanded={open === field} aria-controls={editorId} onClick={() => setOpen(open === field ? null : field)}>
      {text}
    </button>
  )

  return (
    <section className="brief" aria-label="Plan settings">
      <p className="sentence">
        Reach {token('audience', audience ? audience.name.toLowerCase() : customLabel(settings))} within{' '}
        {token('radius', `${settings.radiusMi} miles`)} of {token('city', `${settings.city.name}${settings.city.st ? `, ${settings.city.st}` : ''}`)} using up to{' '}
        {token('pins', `${settings.maxPins} pins`)} of {token('pinRadius', `${settings.pinRadiusMi} mi radius`)}, placed where{' '}
        {token('objective', settings.objective === 'lift' ? 'they over-index' : 'venues are densest')}.
      </p>

      {!open && <p className="brief-hint">Select any underlined phrase to change it.</p>}

      <div id={editorId} className="editor" hidden={!open}>
        {open === 'audience' && <AudienceEditor settings={settings} reference={reference} onChange={onChange} />}
        {open === 'city' && (
          <CityEditor
            cities={reference?.cities ?? []}
            onPick={(city) => {
              onChange({ city })
              setOpen(null)
            }}
          />
        )}
        {open === 'radius' && (
          <Choices
            label="Market radius"
            hint="How far from the city centre the market extends."
            options={MARKET_RADII.map((r) => ({ value: r, label: `${r} mi` }))}
            value={settings.radiusMi}
            onPick={(radiusMi) => onChange({ radiusMi, pinRadiusMi: settings.pinRadiusMi >= radiusMi ? PIN_RADII[0] : settings.pinRadiusMi })}
          />
        )}
        {open === 'pinRadius' && (
          <Choices
            label="Pin radius"
            hint="Smaller pins are more selective; larger pins cover more with fewer. Meta and Google both accept 1 mile and up."
            options={PIN_RADII.filter((r) => r < settings.radiusMi).map((r) => ({ value: r, label: `${r} mi` }))}
            value={settings.pinRadiusMi}
            onPick={(pinRadiusMi) => onChange({ pinRadiusMi })}
          />
        )}
        {open === 'pins' && (
          <label className="field">
            <span className="field-label">Most pins to place: {settings.maxPins}</span>
            <input type="range" min={1} max={MAX_PINS} value={settings.maxPins} onChange={(e) => onChange({ maxPins: Number(e.target.value) })} />
            <span className="hint">Pins are ranked, so a shorter list is always the top of a longer one. Planning stops early if no pin would add two venues.</span>
          </label>
        )}
        {open === 'objective' && (
          <fieldset className="field">
            <legend className="field-label">Place pins where</legend>
            <label className="radio">
              <input type="radio" name="objective" checked={settings.objective === 'lift'} onChange={() => onChange({ objective: 'lift' })} />
              <span>
                <strong>They over-index</strong>
                Areas with more of these venues than their overall business density predicts. Finds the audience's own neighbourhoods.
              </span>
            </label>
            <label className="radio">
              <input type="radio" name="objective" checked={settings.objective === 'reach'} onChange={() => onChange({ objective: 'reach' })} />
              <span>
                <strong>Venues are densest</strong>
                Areas with the most venues, full stop. Covers more of them, but busy commercial districts win whether or not the audience is special there.
              </span>
            </label>
          </fieldset>
        )}
      </div>
    </section>
  )
}

function customLabel({ categories, brands }: Settings): string {
  if (categories.length === 0 && brands.length > 0 && brands.length <= 2) return `${brands.join(' and ')} shoppers`
  const parts = [categories.length && `${categories.length} venue ${categories.length === 1 ? 'type' : 'types'}`, brands.length && `${brands.length} ${brands.length === 1 ? 'brand' : 'brands'}`]
  return `a custom audience (${parts.filter(Boolean).join(', ')})`
}

function Choices<T extends number>({ label, hint, options, value, onPick }: { label: string; hint: string; options: { value: T; label: string }[]; value: T; onPick: (v: T) => void }) {
  return (
    <fieldset className="field">
      <legend className="field-label">{label}</legend>
      <div className="segmented">
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onPick(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
      <span className="hint">{hint}</span>
    </fieldset>
  )
}

function AudienceEditor({ settings, reference, onChange }: Props) {
  const [query, setQuery] = useState('')
  const selected = settings.categories
  const brands = settings.brands
  const matches = useMemo(() => searchCategories(reference?.categories ?? [], query, selected), [reference, query, selected])
  const brandMatches = useMemo(() => searchBrands(reference?.brands ?? [], query, brands), [reference, query, brands])
  const setCategories = (categories: string[]) => onChange({ audienceId: null, categories })
  const setBrands = (next: string[]) => onChange({ audienceId: null, brands: next })
  const onlyOne = selected.length + brands.length === 1

  return (
    <div className="field">
      <span className="field-label">Start from an audience</span>
      <div className="presets">
        {AUDIENCES.map((a) => (
          <button key={a.id} type="button" aria-pressed={a.id === settings.audienceId} onClick={() => onChange({ audienceId: a.id, categories: a.categories, brands: [] })}>
            {a.name}
          </button>
        ))}
      </div>

      <span className="field-label">Venue types and brands that define it</span>
      <ul className="chips">
        {selected.map((key) => (
          <li key={key}>
            {reference?.byKey.get(key)?.label ?? key}
            <button type="button" aria-label={`Remove ${reference?.byKey.get(key)?.label ?? key}`} disabled={onlyOne} onClick={() => setCategories(selected.filter((k) => k !== key))}>
              ×
            </button>
          </li>
        ))}
        {brands.map((name) => (
          <li key={`brand:${name}`} className="brand">
            {name}
            <button type="button" aria-label={`Remove ${name}`} disabled={onlyOne} onClick={() => setBrands(brands.filter((b) => b !== name))}>
              ×
            </button>
          </li>
        ))}
      </ul>

      <label className="search">
        <span className="visually-hidden">Add a venue type or brand</span>
        <input type="search" placeholder="Add a venue type or a brand, e.g. yoga studio, Petco" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      {query.trim() && (
        <ul className="options">
          {matches.length + brandMatches.length === 0 && <li className="empty">No venue type or brand matches “{query.trim()}”. Overture's categories are literal: try a simpler word.</li>}
          {brandMatches.map((b) => (
            <li key={`brand:${b.id}`}>
              <button
                type="button"
                onClick={() => {
                  setBrands([...brands, b.name])
                  setQuery('')
                }}
              >
                <span>
                  {b.name}
                  <small>Brand: plan around its locations</small>
                </span>
                <span className="count">{int(b.n)} in the US</span>
              </button>
            </li>
          ))}
          {matches.map((c) => (
            <li key={c.key}>
              <button
                type="button"
                onClick={() => {
                  setCategories([...selected, c.key])
                  setQuery('')
                }}
              >
                <span>
                  {c.label}
                  {c.path.length > 0 && <small>{c.path.join(' › ')}</small>}
                </span>
                <span className="count">{int(c.n)} in the US</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Brands are listed largest first, so the first few matches are the ones people mean. */
function searchBrands(all: Brand[], query: string, exclude: string[]): Brand[] {
  const q = query.trim().toLowerCase()
  if (q.length < 2) return []
  const taken = new Set(exclude)
  const starts: Brand[] = []
  const contains: Brand[] = []
  for (const b of all) {
    if (taken.has(b.name)) continue
    const name = b.name.toLowerCase()
    if (name.startsWith(q)) starts.push(b)
    else if (name.includes(q)) contains.push(b)
    if (starts.length >= 4) break
  }
  return [...starts, ...contains].slice(0, 4)
}

function searchCategories(all: Category[], query: string, exclude: string[]): Category[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const words = q.split(/\s+/)
  const taken = new Set(exclude)
  return all
    .filter((c) => !taken.has(c.key))
    .map((c) => {
      const label = c.label.toLowerCase()
      const hay = `${label} ${c.path.join(' ').toLowerCase()}`
      if (!words.every((w) => hay.includes(w))) return null
      // Label matches beat path matches; prefix matches beat both; then by how common the category is.
      const rank = label.startsWith(q) ? 0 : words.every((w) => label.includes(w)) ? 1 : 2
      return { c, rank }
    })
    .filter((m) => m !== null)
    .sort((a, b) => a.rank - b.rank || b.c.n - a.c.n)
    .slice(0, 8)
    .map((m) => m.c)
}

function CityEditor({ cities, onPick }: { cities: City[]; onPick: (c: City) => void }) {
  const [query, setQuery] = useState('')
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/\s*,\s*/, ', ')
    if (!q) return cities.slice(0, 8)
    // The list is sorted by population, so the first matches are the likeliest.
    const starts: City[] = []
    const contains: City[] = []
    for (const c of cities) {
      const full = `${c.name}, ${c.st}`.toLowerCase()
      if (full.startsWith(q)) starts.push(c)
      else if (full.includes(q)) contains.push(c)
      if (starts.length >= 8) break
    }
    return [...starts, ...contains].slice(0, 8)
  }, [cities, query])

  return (
    <div className="field">
      <label className="search">
        <span className="field-label">City or town</span>
        <input type="search" autoFocus placeholder="Search 9,000 US cities and towns" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <ul className="options">
        {matches.length === 0 && <li className="empty">No US city or town matches “{query.trim()}”.</li>}
        {matches.map((c) => (
          <li key={`${c.name},${c.st},${c.lat}`}>
            <button type="button" onClick={() => onPick(c)}>
              <span>
                {c.name}, {c.st}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
