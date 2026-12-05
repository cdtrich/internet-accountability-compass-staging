---
title: Slide export (dev only)
draft: true
toc: false
sidebar: false
pager: false
footer: ""
header: ""
head: '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Noto+Sans:ital,wght@0,100..900;1,100..900&family=Nunito+Sans:ital,opsz,wght@0,6..12,200..1000;1,6..12,200..1000&family=PT+Sans:ital,wght@0,400;0,700;1,400;1,700&display=swap" rel="stylesheet">'
---

<!--
  DEV ONLY. DELETE BEFORE RELEASE TO MAIN (listed in v3_BRIEF.md).
  Slide export page for scripts/export-slides.mjs (npm run export:slides).
  `draft: true` makes `observable build` skip this page ("(skipped)");
  `observable preview` still serves it at /slide-export.
  Each slide is one 1920x1080 SVG inside #slide-N; data-ready="true" is set
  once it is complete. Slide code: src/slides/.
-->

<style>
#observablehq-center { margin: 0 !important; padding: 0 !important; }
#observablehq-main { max-width: none !important; margin: 0 !important; padding: 0 !important; }
.slide { width: 1920px; height: 1080px; margin: 0 0 40px; overflow: hidden; pointer-events: none; }
.slide > svg { display: block; }
</style>

```js
import { slideWorldLatest, slideWorldTopChange } from "./slides/worldMaps.js";
import { slideCountryCompare } from "./slides/countryCompare.js";
import { slideEuCompare } from "./slides/euCompare.js";
import { slideWorldTotalExtremes, slideWorldChangeAndTotals, slideWorldAllTotalsChangeList } from "./slides/worldTotals.js";
```

```js
// Data exactly as src/index.md loads it. index.md also remaps pillar_txt via
// pillar_num, but dfiCardinal.csv has no pillar_num column, so that is a
// no-op and is left out here.
const dfiCardinal = FileAttachment("./data/dfiCardinal.csv").csv({ typed: true });
// as the country template loads it
const dfiFull = FileAttachment("./data/dfiFull.csv").csv({ typed: true });
const worldLoad = FileAttachment("./data/CNTR_RG_20M_2024_4326.json").json();
const coastLoad = FileAttachment("./data/COAS_RG_20M_2016_4326.json").json();
```

```js
const world = topojson
  .feature(worldLoad, worldLoad.objects.CNTR_RG_20M_2024_4326)
  .features.filter((d) => d.properties.NAME_ENGL !== "Antarctica")
  .filter((d) => d.properties.SVRG_UN === "UN Member State")
  .map((d) => {
    d.properties = {
      CNTR_ID: d.properties.CNTR_ID,
      ISO3_CODE: d.properties.ISO3_CODE,
      NAME_ENGL: d.properties.NAME_ENGL,
    };
    return d;
  });
const coast = topojson.feature(coastLoad, coastLoad.objects.COAS_RG_20M_2016_4326);
```

```js
// Text is measured during layout: wait for the site font first
await document.fonts.load('22px "Nunito Sans"');
await document.fonts.load('700 22px "Nunito Sans"');
await document.fonts.ready;

function mount(id, node) {
  const el = document.getElementById(id);
  el.replaceChildren(node);
  el.dataset.ready = "true";
}

mount("slide-1", slideWorldLatest(world, coast, dfiCardinal));
mount("slide-2", slideWorldTopChange(world, coast, dfiCardinal, 5));
mount("slide-3", slideEuCompare(world, dfiCardinal, 3));
mount("slide-4", slideCountryCompare(dfiFull, dfiCardinal, "EST", "CHN"));
mount("slide-5", slideWorldTotalExtremes(world, coast, dfiCardinal, 5));
mount("slide-6", slideWorldChangeAndTotals(world, coast, dfiCardinal, 5));
mount("slide-7", slideWorldAllTotalsChangeList(world, coast, dfiCardinal, 5));
```

<div class="slide" id="slide-1"></div>
<div class="slide" id="slide-2"></div>
<div class="slide" id="slide-3"></div>
<div class="slide" id="slide-4"></div>
<div class="slide" id="slide-5"></div>
<div class="slide" id="slide-6"></div>
<div class="slide" id="slide-7"></div>
