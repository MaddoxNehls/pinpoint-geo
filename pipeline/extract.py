"""Step 1 — pull US places and US localities out of an Overture release.

Reads Overture's cloud-hosted GeoParquet straight from S3 with DuckDB (no
account, no key) and writes two small local parquet files that the next step
(build_tiles.py) turns into the static tiles the app serves.

    uv run python extract.py [--release 2026-11-18.0]

Only the columns the product needs are projected, and the bbox predicate is
pushed down to parquet row-group statistics, so this downloads a fraction of
the ~60M-row global places theme.
"""
from __future__ import annotations

import argparse
import time
from pathlib import Path

import duckdb

DEFAULT_RELEASE = "2026-11-18.0"
DATA = Path(__file__).parent / "data"

# Generous box around the 50 states; the country filter does the exact cut.
US_BBOX = dict(xmin=-180.0, xmax=-66.0, ymin=18.0, ymax=72.0)


def connect() -> duckdb.DuckDBPyConnection:
    con = duckdb.connect()
    con.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial;")
    con.execute("SET s3_region='us-west-2'; SET preserve_insertion_order=false;")
    return con


def extract_places(con: duckdb.DuckDBPyConnection, release: str) -> None:
    src = f"s3://overturemaps-us-west-2/release/{release}/theme=places/type=place/*"
    out = DATA / "us_places.parquet"
    con.execute(
        f"""
        COPY (
            SELECT
                id,
                bbox.xmin::DOUBLE              AS lon,
                bbox.ymin::DOUBLE              AS lat,
                confidence::FLOAT              AS confidence,
                operating_status,
                basic_category,
                taxonomy.primary               AS category,
                taxonomy.hierarchy             AS hierarchy,
                names.primary                  AS name,
                brand.names.primary            AS brand,
                addresses[1].postcode          AS postcode,
                addresses[1].region            AS region
            FROM read_parquet('{src}', hive_partitioning=1)
            WHERE bbox.xmin BETWEEN {US_BBOX['xmin']} AND {US_BBOX['xmax']}
              AND bbox.ymin BETWEEN {US_BBOX['ymin']} AND {US_BBOX['ymax']}
              AND addresses[1].country = 'US'
        ) TO '{out.as_posix()}' (FORMAT parquet, COMPRESSION zstd)
        """
    )
    n = con.execute(f"SELECT count(*) FROM '{out.as_posix()}'").fetchone()[0]
    print(f"places: {n:,} rows -> {out.name} ({out.stat().st_size / 1e6:.0f} MB)")


def extract_localities(con: duckdb.DuckDBPyConnection, release: str) -> None:
    src = f"s3://overturemaps-us-west-2/release/{release}/theme=divisions/type=division/*"
    out = DATA / "us_divisions.parquet"
    con.execute(
        f"""
        COPY (
            SELECT
                id,
                names.primary       AS name,
                subtype,
                class,
                region,
                population,
                ST_X(geometry)      AS lon,
                ST_Y(geometry)      AS lat
            FROM read_parquet('{src}', hive_partitioning=1)
            WHERE country = 'US'
              AND subtype IN ('locality', 'localadmin', 'county', 'neighborhood', 'macrohood', 'borough')
        ) TO '{out.as_posix()}' (FORMAT parquet, COMPRESSION zstd)
        """
    )
    n = con.execute(f"SELECT count(*) FROM '{out.as_posix()}'").fetchone()[0]
    print(f"divisions: {n:,} rows -> {out.name}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--release", default=DEFAULT_RELEASE)
    ap.add_argument("--only", choices=["places", "divisions"])
    args = ap.parse_args()

    DATA.mkdir(exist_ok=True)
    (DATA / "release.txt").write_text(args.release)
    con = connect()
    t = time.time()
    if args.only != "places":
        extract_localities(con, args.release)
    if args.only != "divisions":
        extract_places(con, args.release)
    print(f"done in {time.time() - t:.0f}s")


if __name__ == "__main__":
    main()
