# Pinpoint

**Pinpoint turns an audience into a geo-targeting plan: the fewest radius pins (or ZIP codes) that capture where that audience actually goes, ready to import into an ad platform.**

Live: **https://maddoxnehls.github.io/pinpoint-geo/**

![Pinpoint planning pins for pet owners around Denver](docs/screenshot.png)

## Who it's for, and why this

A media buyer launching a campaign for a pet brand in Denver has to decide *where* in Denver. Today that's a guess: target the whole metro and waste most of the budget, or pick ZIP codes from memory. The buyer knows who the audience is; what they lack is a map of where that audience spends its time.

Overture's places data is that map. It has 2,000+ categories of place, so "dog owners" can be written down as *vets, groomers, pet stores, dog parks, trainers and boarders*, and those venues can be located in any US market. It also names the brand behind 1.5M US places, which covers the other thing buyers use radius targeting for: conquesting around a competitor's stores. Pinpoint does that, then solves the planning problem on top: where do I put a limited number of pins to capture the most of them?

I chose it because Valid buys media for brands whose customers show up in the physical world, and location targeting is a setting every campaign has and almost nobody has data for. It's a tool someone at Valid could use on a Monday.

## Using it

The controls are one sentence. Click any underlined phrase to change it:

> Reach **dog and pet owners** within **20 miles** of **Denver, CO** using up to **12 pins** of **2 mi radius**, placed where **they over-index**.

- **Audience**: start from one of 12 presets, then add or remove venue types by searching Overture's taxonomy.
- **Brands**: the same search finds 4,400 chains. Type "Petco" to plan around a competitor's locations, alone or mixed with venue types.
- **Market**: any of 9,000 US cities and towns, with a 5 to 50 mile radius.
- **Result**: a ranked list of pins on the map, and the same plan as ZIP codes. Click a pin to see what's in it, including real venue names.
- **Skip an area**: if a pin lands somewhere you don't serve, skip it. The planner leaves that area alone and spends the pin on the next best place.
- **Export**: Google Ads Editor CSV, Meta Marketing API targeting JSON, a ZIP list for Meta, Google and TikTok, plus plain CSV and GeoJSON.
- **Share**: the URL holds the whole plan.
- **Dark or light**: dark by default; the toggle in the corner switches the interface and the basemap together.

## The decision that matters most: over-index, not density

The obvious version of this product counts venues and puts pins where there are the most. I built that first, ran it on Denver, and it was useless in an instructive way: 12 pins captured 46% of the pet venues and 44% of *all businesses*. It had found downtown. Every category is densest downtown, because everything is.

So the default ranking compares each area's venues with what its overall business density predicts, using every place in the market (not just the matching ones) as the baseline. The same 12 pins then hold 37% of pet venues but only 18% of all businesses, and they land on suburban neighbourhoods where pet businesses are twice their usual share. That gap is what the headline reports, and each pin and ZIP shows its index. Raw density is still available as a setting, and the app says so when a plan is no more selective than the market.

## How it's built

```
Overture S3 (GeoParquet)
   │  pipeline/extract.py      DuckDB, bbox + column pushdown: 18.8M US places in ~20 s
   ▼
pipeline/build_tiles.py        filter, quantise, sort → 966 zoom-8 tiles
   ▼
app/public/data/               static files on any host; no server, no database
   ▼
browser                        load 1–4 tiles, plan in ~20 ms, draw with MapLibre
```

**Overture data used**

| Theme | Fields | For |
| --- | --- | --- |
| places | `taxonomy.primary`, `taxonomy.hierarchy` | defining an audience as venue types |
| places | `bbox` (position) | everything |
| places | `confidence`, `operating_status` | dropping places that probably don't exist (confidence < 0.6) or have closed |
| places | `addresses[0].postcode` | the ZIP plan, with no boundary files |
| places | `names.primary` | showing what's inside a pin |
| places | `brand.names.primary` | planning around a chain's locations (brands with 25+ US locations) |
| divisions | `names.primary`, `region`, `population`, position | the city search |

**No backend.** A free-tier server would cold-start for 30+ seconds the first time a reviewer opens the link, and this workload doesn't need one. The pipeline writes a custom binary tile per zoom-8 cell: 8 bytes per place before gzip, about 4.7 after, 70 MB for the country. The browser reads tiles straight into typed arrays. A 50-mile market around New York is 825,000 places and replans in about 60 ms on the main thread.

**Names on demand.** Names are 140 MB, twice the size of everything else, and only needed when someone opens a pin. They live in a second file per tile, stored as one compressed block per category, and are fetched with HTTP `Range` requests. Opening a pin downloads a few kilobytes.

**The planner** (`app/src/lib/plan.ts`) is greedy maximum coverage: place the pin that adds the most uncovered venues, slide it onto the centre of mass of what it caught, repeat. Greedy is within 63% of optimal in the worst case and has a property buyers can use: pins come out ranked, so a 10-pin plan is the top of the 20-pin plan.

**Export formats come from the platforms' own documentation**, not from memory:

- Google Ads Editor proximity targets, `(2mi:39.739236:-104.984862)`: [support.google.com/google-ads/editor/answer/30573](https://support.google.com/google-ads/editor/answer/30573). Limits: [answer/6372658](https://support.google.com/google-ads/answer/6372658).
- Meta `geo_locations.custom_locations` and limits: [Marketing API basic targeting](https://developers.facebook.com/docs/marketing-api/audiences/reference/basic-targeting).
- TikTok ZIP targeting (5-digit, US only): [ads.tiktok.com/help/article/location-targeting](https://ads.tiktok.com/help/article/location-targeting).

I could not find Meta documentation for bulk-importing pins in Ads Manager, so the app doesn't claim a file for it. It offers the API JSON and says to use the ZIP list otherwise.

## Trade-offs and cuts

- **Venues are a proxy, not people.** Overture has no population, so Pinpoint says where to aim and never how many people are there. The app states this, and points to the ad platform's own audience estimate. I considered using Overture's addresses theme as a household count, but US address coverage is uneven by county, and a reach number that is wrong in some states is worse than none.
- **US only.** Radius-in-miles and 5-digit ZIPs are US conventions, and the country filter keeps the data near 215 MB. The pipeline is one bbox away from another country.
- **Confidence ≥ 0.6.** Together with dropping permanently closed places, this removes 4.0M of 18.8M US places. It costs some real venues and removes many duplicates; I chose precision because a pin full of ghost businesses destroys trust faster than a missing one.
- **One pin radius per plan.** Mixed radii would cover more with fewer pins, but make the ranking harder to explain. Cut.
- **Skipping, not dragging.** You can rule an area out and the planner works around it, but you can't drag a pin to an exact spot. Skipping keeps every pin a planner's choice with stats that stay true; free dragging would need the numbers to explain a human override. I'd add it next.
- **ZIPs have no polygons.** A ZIP here is the set of places whose address says so. That's enough to rank and export, but ZIPs are highlighted on the map by their venues rather than drawn as areas.
- **Presets are my judgment.** "Parents of young kids" is ten categories I picked. They're editable, and the URL keeps custom ones.
- **Data size.** About 215 MB of static tiles is fine for a CDN but past some hosts' free limits, which is why this is on GitHub Pages rather than Vercel.

## Run it

Requires Node 20+ and, for the data, [uv](https://docs.astral.sh/uv/).

```bash
# 1. Build the data (about 1 minute, ~1 GB of working files in pipeline/data)
cd pipeline
uv sync
uv run python extract.py          # US places + localities from Overture S3
uv run python build_tiles.py      # writes app/public/data

# 2. Run the app
cd ../app
npm install
npm run dev

npm test          # 30 tests; 5 of them run the real tiles end to end when the data is built
npm run build     # static site in app/dist
```

To deploy, `./deploy.sh <git remote url>` builds the site and pushes `app/dist` to that repository's `gh-pages` branch. Any static host works; the build uses relative URLs.

## Layout

```
pipeline/
  extract.py        Overture S3 → local parquet (DuckDB)
  build_tiles.py    parquet → binary tiles, taxonomy, city index (format documented in the file)
app/src/
  lib/              geometry, tile decoding, market assembly, planner, ZIP ranking, exports (all tested)
  components/       Brief (the sentence), Results, MapView, ExportDialog
  state.ts          plan settings ⇄ URL
```

Data © Overture Maps Foundation (release 2026-11-18.0); basemap by OpenFreeMap, © OpenMapTiles and OpenStreetMap contributors.
