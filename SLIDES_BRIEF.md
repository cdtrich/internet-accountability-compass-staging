# SLIDES_BRIEF.md: presentation visuals (16:9) for the IAC

Working brief for Claude Code. Companion to v3_BRIEF.md. Read both before starting.

## Goal
Produce four presentation-ready visuals (16:9) that match the IAC's visual
style exactly, by rendering the site's own D3 components in a headless browser
and saving the results to a subfolder. Do NOT redraw them in R, matplotlib or
any other library; the point is a single source of truth for style.

## Hard constraints (read first)
- Work only on branch `dev`. Never push to `origin`, never touch `main`, never
  edit `.github/workflows/`, never change the production URL/base path.
  Pushes, if any, go to remote `staging` only, and only if I ask.
- The export page must NOT end up on the live site. Keep it on `dev`, add a
  note at the top of the file, and list it in a "delete before release to main"
  section of v3_BRIEF.md. (Verify how Framework treats `_`-prefixed files in
  `observable build`; do not assume.)
- Do not change the look of existing site components. Additions to shared
  components must be optional, off by default, and leave existing output
  byte-identical when the new option is not passed. Check by diffing a normal
  `observable build` page before and after.
- R loaders and the data file (`src/data/Internet-Accountability-Index-V3.0.xlsx`)
  are read-only for this task. Do not regenerate country pages.
- No hardcoded colours, fonts or sizes if a token exists: use `tokens.js`
  (`binLabels`, `binColors`, `decline`, `noData`, `noChange`, `ink`, ...) and
  `scales.js`. Category bands come from methodology.md (0-49 / 50-64 / 65-79 /
  80-100); read them from the tokens/scales, don't retype them.
- Everything English. Static output only.

## Approach
1. **Export page** `src/slide-export.md` (dev only). Renders each visual in a
   fixed 1920x1080 container (`#slide-1` ... `#slide-4`), white background, no
   sidebar/header/toggles, no tooltips, no hover handlers, all transitions and
   animation durations set to 0 (add a `static: true` option to the components
   that animate, e.g. `polarCountryD3`). Load data exactly as the live pages do
   (reuse the same loaders/imports as `src/index.md` and the country template).
2. **Capture script** `scripts/export-slides.mjs` (Node, `playwright`):
   - starts `observable preview` itself (or accepts `--url`), waits for
     `document.fonts.ready` and for all `#slide-N` elements to be non-empty;
   - viewport 1920x1080, `deviceScaleFactor: 2`;
   - for each slide writes `exports/slides/0N_<name>.png` (3840x2160) via an
     element screenshot of `#slide-N`, and `exports/slides/0N_<name>.svg` by
     serialising the slide's `<svg>` with computed styles inlined (fonts, fills,
     strokes, pattern defs must survive; check the hatching patterns);
   - exits non-zero if anything is missing, empty or has console errors.
3. **Browser:** try Playwright's bundled Chromium first
   (`npx playwright install chromium`; I have admin rights on this machine).
   If that fails, fall back to the system Edge/Chrome via `channel: "msedge"`.
   Do not require anything beyond `npm install` + that one command for others.
4. Add `exports/` to `.gitignore`. Add an npm script `export:slides`.
5. Put a short README block at the top of `scripts/export-slides.mjs` (how to
   run, what it writes, how to add a slide).

## The four visuals

### 1. Total score world map (latest)
As on `src/index.md`, `mapTotalD3(..., { mode: "latest" })`. Fill by category,
hatching for partial / not-enough-data as on the site, coast line, Antarctica
dropped. Include the category legend, laid out for a slide (legend below or
bottom-left, sized for projection, min ~18px text). No zoom/pan controls.
Map fills the slide width with sensible margins; no title unless trivial
(I add titles in PowerPoint).

### 2. Total score world map (historical change), top 5 only
`mapTotalD3(..., { mode: "historical", highlightTop: 5 })`. New optional
option `highlightTop` (default `undefined` = current behaviour):
- rank countries by year-over-year change in Total score (latest vs previous
  year, same calculation as the existing historical mode);
- the 5 largest positive and 5 largest negative changes keep the normal
  historical styling (improve colour / `decline` colour, opacity by magnitude);
- every other country is `noData`-style grey (flat grey, no hatching), with a
  legend note "Five largest increases and decreases";
- label the 10 highlighted countries (name + signed change, `formatChange`),
  with leader lines where they would collide;
- ties at the cut-off: break by absolute change, then ISO3 alphabetically, and
  report any tie in the console.

### 3. EU choropleth + historical line chart (one slide)
Layout assumption: map left (~55%), line chart right (~45%), same height.
**Map:** EU27 only (clip/zoom to mainland Europe + Cyprus; ignore overseas
territories), conic or azimuthal equal-area projection. Fill by Total score
category (latest year). Inside each country: ISO2 code in bold, and the Total
score (rounded as on the site) in regular weight underneath. Small countries
(Malta, Luxembourg, Cyprus, Belgium, Netherlands, Slovenia, Estonia, Latvia,
Lithuania, Denmark) need labels placed outside with a short leader line or a
nudged position; define the offsets in a small config object, not scattered.
Needs an ISO3 -> ISO2 lookup for the 27 members (static table in the export
module; keep it out of shared components).
**Line chart:** one line per EU country, x = years in the data (latest
included), y = Total score. Line colour = category of the country's latest
value (same `binColors`). Direct labels (no legend) for the 3 biggest risers
and 3 biggest fallers over the full period (first available year -> latest),
labelled with country name at the line end; resolve overlaps with a simple
vertical repel. Other lines unlabelled and lower contrast (thinner / lower
opacity), but still coloured by category. Axis/grid style as in existing
historical charts (e.g. `indicatorHistorical.js`).
Missing years: break the line, do not interpolate silently.

### 4. Estonia vs China (one slide, two columns)
Top row, per country: the country radial (`polarCountryD3`, static) with the
cardinal scores alongside, laid out as at the top of the country page. Inspect
the generated country page template first and reproduce that header exactly
(what "cardinal scores" means there is the source of truth; if it is
different from "the pillar scores", say so before building).
Bottom row, per country: historical line chart of the cardinal scores, one line
per cardinal/pillar series in its pillar colour (`scales.js`), same y-axis
(0-100) and x-axis for both countries so they compare directly, direct labels
at line ends, no legend.
Column widths equal; a thin divider or whitespace between countries.

## Acceptance criteria
- `npm run export:slides` produces 4 PNG (3840x2160) + 4 SVG in
  `exports/slides/` with stable file names, from a clean checkout of `dev`.
- Re-running with unchanged data gives identical output.
- Visual 1 and 2's map geometry, colours and hatching match the live site;
  include a side-by-side comparison screenshot of slide 1 vs the live map in
  your report.
- No text is clipped at the slide edges; minimum text size 14px at 1920 wide
  (ideally 18px+ for labels, 24px+ for ISO codes in visual 3).
- `observable build` output for all existing pages is unchanged (state how you
  checked), and the export page is excluded or clearly flagged for removal.
- No colour literal added outside tokens, apart from the new config objects.

## Order of work (small steps, stop for review after each)
1. Read v3_BRIEF.md, `src/index.md`, `src/components/{tokens,scales,mapTotalD3,mapLegend,polarCountryD3,indicatorHistorical}.js`
   and the country template. Report what each visual needs, what exists,
   and anything in this brief that contradicts the code. Do not write code yet.
2. Export page skeleton + capture script, with visual 1 only. Show me the PNG.
3. Visual 2 (`highlightTop`).
4. Visual 4 (reuses existing components, least new code).
5. Visual 3 (most new code).
6. SVG serialisation check (open each SVG in a browser and in PowerPoint if
   available; report font and pattern issues), README block, `.gitignore`.

## Rollback
Everything lives on `dev` in new files plus small optional-option additions to
components. To undo: `git revert` the commits from this task (list their
hashes in your final report), or delete `src/slide-export.md`,
`scripts/export-slides.mjs`, `exports/` and the added component options.

## Open points (assumptions; tell me if you find evidence against them)
- "Biggest risers/fallers" in visual 2 = latest vs previous year; in visual 3 =
  first available year vs latest.
- Visual 3 layout is side by side, not stacked.
- "Cardinal scores" in visual 4 = whatever the country page header shows.
- Bundled Chromium is preferred over system Edge/Chrome.
