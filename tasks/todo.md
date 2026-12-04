# Pinpoint — plan

- [x] Read the brief; research Valid (AI ad agency: media buying, performance creative)
- [x] Choose direction with Maddox: geo-target planner for media buyers
- [x] Verify ad-platform import formats against platform docs
- [x] Pipeline: Overture S3 → US places parquet → binary z8 tiles + taxonomy + city index
- [x] Core library with tests: geometry, tiles, market, planner (reach + lift), ZIP ranking, exports
- [x] UI: sentence brief, results (pins / ZIPs), map, export dialog, shareable URL
- [x] Browser verification: desktop, mobile, empty/ocean/rural markets, custom categories
- [ ] Deploy and verify the live site
- [ ] README with live URL; submission zip

## Review

- Raw density ranking found downtown (46% of venues, 44% of all places in Denver). Over-index ranking
  against an all-places baseline became the default (37% vs 18%).
- Overture's schema changed since older docs: `categories` is gone, replaced by `basic_category` and
  `taxonomy`. Checked with DESCRIBE before writing the pipeline.
- MapLibre 6 dropped the default export and needs `setWorkerUrl` under a bundler.
- Data is 208 MB, so static hosting on GitHub Pages rather than Vercel.
