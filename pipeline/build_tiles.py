"""Step 2 — turn the extracted parquet into the static files the app serves.

    uv run python build_tiles.py

Outputs (to ../app/public/data):

  manifest.json      release, totals, and the list of tiles that exist
  categories.json    Overture's place taxonomy as seen in the US, with counts
  brands.json        chains with 25+ US locations (Overture's brand field)
  cities.json        US localities (Overture divisions) for the market search
  tiles/{x}_{y}.bin    gzip'd points for one zoom-8 web-mercator tile
  tiles/{x}_{y}.names  place names, one raw-deflate block per category

Why a custom format instead of GeoJSON/PMTiles: the app does its maths in the
browser on *every* place in a market (the selected venues, plus all places as
a baseline), so it wants typed arrays, not features. A point costs 8 bytes
before gzip. Names are only needed when someone inspects a pin, so they live
in a second file laid out per category and are fetched with HTTP Range
requests — a click downloads a few KB, not the whole tile's names.

.bin layout (little-endian, whole file gzip'd):

  char[4]  magic "PPT2"
  u32      n        points
  u32      k        category runs
  u32      nz       distinct ZIPs
  k  x { u16 category_id, u16 pad, u32 count, u32 names_offset, u32 names_length }
  nz x u32          ZIP codes (as integers)
  n  x u16          x within tile (0..65535, web mercator)
  n  x u16          y within tile
  n  x u16          index into ZIP table (0xFFFF = unknown)
  n  x u16          brand id (0 = none or a brand too small to list)

Points are sorted by category, so a "run" is a contiguous slice.
"""
from __future__ import annotations

import gzip
import json
import math
import shutil
import struct
import time
import zlib
from pathlib import Path

import duckdb
import numpy as np

HERE = Path(__file__).parent
DATA = HERE / "data"
OUT = HERE.parent / "app" / "public" / "data"

TILE_ZOOM = 8
# Overture's own guidance treats low-confidence places as likely not to exist.
# Below 0.6 the US data is dominated by duplicates and long-dead listings.
MIN_CONFIDENCE = 0.6
MAX_CITIES = 9000
# A brand needs enough locations to be worth planning around.
MIN_BRAND_LOCATIONS = 25
NO_ZIP = 0xFFFF


def label(key: str) -> str:
    words = key.replace("_", " ")
    return words[:1].upper() + words[1:]


def prepare(con: duckdb.DuckDBPyConnection) -> None:
    """One sorted table: tile, in-tile position, category id, zip, name."""
    scale = 1 << (TILE_ZOOM + 16)
    con.execute(
        f"""
        CREATE OR REPLACE TABLE cats AS
        SELECT
            (row_number() OVER (ORDER BY count(*) DESC, category))::USMALLINT AS cat_id,
            category,
            any_value(hierarchy) AS hierarchy,
            count(*) AS n
        FROM '{(DATA / 'us_places.parquet').as_posix()}'
        WHERE confidence >= {MIN_CONFIDENCE}
          AND operating_status IS DISTINCT FROM 'permanently_closed'
          AND category IS NOT NULL
        GROUP BY category
        """
    )
    con.execute(
        f"""
        CREATE OR REPLACE TABLE brands AS
        SELECT (row_number() OVER (ORDER BY count(*) DESC, brand))::USMALLINT AS brand_id, brand, count(*) AS n
        FROM '{(DATA / 'us_places.parquet').as_posix()}'
        WHERE confidence >= {MIN_CONFIDENCE}
          AND operating_status IS DISTINCT FROM 'permanently_closed'
          AND brand IS NOT NULL
        GROUP BY brand
        HAVING count(*) >= {MIN_BRAND_LOCATIONS}
        """
    )
    con.execute(
        f"""
        CREATE OR REPLACE TABLE pts AS
        WITH src AS (
            SELECT
                floor((lon + 180) / 360 * {scale})::BIGINT AS gx,
                floor((1 - ln(tan(radians(lat)) + 1 / cos(radians(lat))) / pi()) / 2 * {scale})::BIGINT AS gy,
                category,
                brand,
                TRY_CAST(substr(postcode, 1, 5) AS INTEGER) AS zip,
                replace(replace(name, chr(10), ' '), chr(13), ' ') AS name
            FROM '{(DATA / 'us_places.parquet').as_posix()}'
            WHERE confidence >= {MIN_CONFIDENCE}
              AND operating_status IS DISTINCT FROM 'permanently_closed'
        )
        SELECT
            (gx >> 16)::INTEGER       AS tx,
            (gy >> 16)::INTEGER       AS ty,
            coalesce(c.cat_id, 0)::USMALLINT AS cat_id,   -- 0 = uncategorised (baseline only)
            (gx & 65535)::USMALLINT   AS px,
            (gy & 65535)::USMALLINT   AS py,
            zip,
            coalesce(b.brand_id, 0)::USMALLINT AS brand_id,
            name
        FROM src LEFT JOIN cats c USING (category) LEFT JOIN brands b USING (brand)
        ORDER BY tx, ty, cat_id, py, px
        """
    )


def write_tile(con: duckdb.DuckDBPyConnection, tx: int, ty: int, tiles_dir: Path) -> int:
    r = con.execute(
        "SELECT cat_id, px, py, zip, brand_id, name FROM pts WHERE tx = ? AND ty = ? ORDER BY cat_id, py, px",
        [tx, ty],
    ).fetchnumpy()
    cat, px, py, names = r["cat_id"], r["px"], r["py"], r["name"]
    zip_raw = np.ma.filled(r["zip"], -1).astype(np.int64)
    n = len(cat)

    zips = np.unique(zip_raw[zip_raw > 0])
    if len(zips) >= NO_ZIP:
        raise RuntimeError(f"tile {tx}/{ty} has too many ZIPs for a u16 index")
    zip_idx = np.searchsorted(zips, zip_raw).astype(np.uint16)
    zip_idx[zip_raw <= 0] = NO_ZIP

    run_cats, run_starts, run_counts = np.unique(cat, return_index=True, return_counts=True)
    names_blob = bytearray()
    runs = bytearray()
    for c, start, count in zip(run_cats, run_starts, run_counts):
        text = "\n".join(str(s) for s in names[start : start + count]).encode("utf-8")
        comp = zlib.compressobj(9, zlib.DEFLATED, -15)  # raw deflate
        block = comp.compress(text) + comp.flush()
        runs += struct.pack("<HHIII", int(c), 0, int(count), len(names_blob), len(block))
        names_blob += block

    body = b"".join(
        [
            b"PPT2",
            struct.pack("<III", n, len(run_cats), len(zips)),
            bytes(runs),
            zips.astype("<u4").tobytes(),
            px.astype("<u2").tobytes(),
            py.astype("<u2").tobytes(),
            zip_idx.astype("<u2").tobytes(),
            r["brand_id"].astype("<u2").tobytes(),
        ]
    )
    (tiles_dir / f"{tx}_{ty}.bin").write_bytes(gzip.compress(body, 9, mtime=0))
    (tiles_dir / f"{tx}_{ty}.names").write_bytes(bytes(names_blob))
    return n


def write_categories(con: duckdb.DuckDBPyConnection) -> int:
    rows = con.execute("SELECT cat_id, category, hierarchy, n FROM cats ORDER BY cat_id").fetchall()
    cats = [
        {
            "id": cat_id,
            "key": key,
            "label": label(key),
            "path": [label(p) for p in (hierarchy or [])[:-1]],
            "n": n,
        }
        for cat_id, key, hierarchy, n in rows
    ]
    (OUT / "categories.json").write_text(json.dumps(cats, separators=(",", ":")))
    return len(cats)


def write_brands(con: duckdb.DuckDBPyConnection) -> int:
    rows = con.execute("SELECT brand_id, brand, n FROM brands ORDER BY brand_id").fetchall()
    brands = [{"id": i, "name": name, "n": n} for i, name, n in rows]
    (OUT / "brands.json").write_text(json.dumps(brands, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    return len(brands)


def write_cities(con: duckdb.DuckDBPyConnection) -> int:
    """Localities from Overture's divisions theme, ranked by population."""
    rows = con.execute(
        f"""
        SELECT name, replace(region, 'US-', '') AS st, round(lat, 4), round(lon, 4), population
        FROM (
            SELECT *, row_number() OVER (PARTITION BY name, region ORDER BY population DESC) AS rn
            FROM '{(DATA / 'us_divisions.parquet').as_posix()}'
            WHERE subtype = 'locality' AND population IS NOT NULL AND name IS NOT NULL AND region IS NOT NULL
        )
        WHERE rn = 1
        ORDER BY population DESC
        LIMIT {MAX_CITIES}
        """
    ).fetchall()
    (OUT / "cities.json").write_text(json.dumps([list(r) for r in rows], separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    return len(rows)


def main() -> None:
    t0 = time.time()
    release = (DATA / "release.txt").read_text().strip()
    if OUT.exists():
        shutil.rmtree(OUT)
    tiles_dir = OUT / "tiles"
    tiles_dir.mkdir(parents=True)

    con = duckdb.connect(str(DATA / "work.duckdb"))
    prepare(con)
    print(f"prepared in {time.time() - t0:.0f}s")

    tiles = con.execute("SELECT tx, ty, count(*) FROM pts GROUP BY 1, 2 ORDER BY 1, 2").fetchall()
    total = 0
    for i, (tx, ty, _) in enumerate(tiles):
        total += write_tile(con, tx, ty, tiles_dir)
        if i % 100 == 0:
            print(f"  tile {i}/{len(tiles)}  ({time.time() - t0:.0f}s)")

    n_cats = write_categories(con)
    n_cities = write_cities(con)
    n_brands = write_brands(con)
    manifest = {
        "release": release,
        "tileZoom": TILE_ZOOM,
        "minConfidence": MIN_CONFIDENCE,
        "places": total,
        "categories": n_cats,
        "cities": n_cities,
        "brands": n_brands,
        "tiles": [f"{tx}_{ty}" for tx, ty, _ in tiles],
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, separators=(",", ":")))

    size = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file())
    print(f"{total:,} places, {len(tiles)} tiles, {n_cats} categories, {n_cities} cities")
    print(f"{size / 1e6:.0f} MB in {OUT}  ({time.time() - t0:.0f}s)")


if __name__ == "__main__":
    main()
