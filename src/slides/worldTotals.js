// DEV ONLY: slides 5 and 6, the highest and lowest Total scores on the world
// map. Slide 5 shows them alone; slide 6 layers them on top of slide 2
// (largest changes). Delete before release to main (see src/slides/common.js).
//
// Same map frame as slides 1 and 2 (fitMap + mapAvail), so the geometry is
// identical and the slides can be stacked in a deck.

import * as d3 from "npm:d3";
import {
  bins,
  binLabels,
  binColors,
  decline,
  noData,
  ink,
  swatchOutline,
  formatChange,
} from "../components/tokens.js";
import { SLIDE, TYPE, slideSvg, setFont, measure, textOn } from "./common.js";
import {
  LEGEND,
  LABELS,
  swatchRow,
  fitMap,
  mapAvail,
  placeMap,
  layoutLabels,
  nearestOnBox,
} from "./worldMaps.js";

const NUMBER_WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

// Slide-only styling of the Total score layer
const TOTALS = {
  outline: 2.5, // ink outline around the countries on slide 6
  badgeGap: 8, // gap between the label text and the score badge
  badgePadX: 7,
  badgeRadius: 4,
};

// Hand-placed labels per slide (user review 15 Nov); all others are placed by
// layoutLabels. dir: compass direction from the anchor; len: distance to the
// label box (default = first ring, i.e. next to the anchor, no leader line).
const COMPASS = {
  E: [1, 0], W: [-1, 0], N: [0, -1], S: [0, 1],
  NE: [0.7, -0.7], SE: [0.7, 0.7], NW: [-0.7, -0.7], SW: [-0.7, 0.7],
};
const LABEL_OVERRIDES = {
  "slide 5": {
    SWE: { dir: "NW", len: 60 },
    FIN: { dir: "NE", len: 60 },
  },
  "slide 7": {
    SWE: { dir: "NW", len: 60 },
    FIN: { dir: "NE", len: 60 },
  },
  "slide 6": {
    SWE: { dir: "NW", len: 60 },
    FIN: { dir: "NE", len: 60 },
  },
};
const fixedLabels = (tag) =>
  Object.fromEntries(
    Object.entries(LABEL_OVERRIDES[tag] ?? {}).map(([iso3, o]) => [
      iso3,
      { dir: COMPASS[o.dir], dist: o.len ?? LABELS.rings[0] },
    ]),
  );

const categoryColor = (group) => binColors[binLabels.indexOf(group)];
const hasValue = (d) => typeof d.value === "number" && !isNaN(d.value);

/**
 * The n highest and n lowest Total scores in the latest year. Countries tied
 * with the n-th value are included (as highlightTop does for changes) and the
 * tie is reported in the console.
 */
export function totalExtremes(dfiCardinal, n = 5) {
  const year = d3.max(dfiCardinal, (d) => d.year);
  const rows = dfiCardinal.filter(
    (d) => d.pillar_txt === "Total score" && d.year === year && hasValue(d),
  );
  const byIso = (a, b) => a.ISO3_CODE.localeCompare(b.ISO3_CODE);
  let tied = false;
  const pick = (sorted, label, beyond) => {
    if (sorted.length <= n) return sorted;
    const cutoff = sorted[n - 1].value;
    const chosen = sorted.filter((d) => beyond(d.value, cutoff));
    if (chosen.length > n) {
      tied = true;
      console.info(
        `slide totals: ${chosen.length} ${label} for ${n} places; tied at ${cutoff}: ` +
          chosen
            .filter((d) => d.value === cutoff)
            .map((d) => d.ISO3_CODE)
            .join(", "),
      );
    }
    return chosen;
  };
  const high = pick(
    [...rows].sort((a, b) => b.value - a.value || byIso(a, b)),
    "highest",
    (v, cut) => v >= cut,
  );
  const low = pick(
    [...rows].sort((a, b) => a.value - b.value || byIso(a, b)),
    "lowest",
    (v, cut) => v <= cut,
  );
  const count = NUMBER_WORDS[n] ?? String(n);
  return {
    year,
    rows: [...high, ...low],
    note: `${count} highest and lowest Total scores, ${year}${tied ? " (ties included)" : ""}`,
  };
}

// Label anchor for a country drawn by mapTotalD3: centroid of the largest
// ring of its projected outline (d3.geoPath emits only M/L/Z), in the map's
// user space. Same idea as the component's largestPolygonCentroid.
function anchorFromPaths(paths) {
  let best = null;
  paths.each(function () {
    const d = this.getAttribute("d") || "";
    for (const sub of d.split(/(?=M)/)) {
      const nums = (sub.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []).map(Number);
      const ring = d3.range(0, nums.length - 1, 2).map((i) => [nums[i], nums[i + 1]]);
      if (ring.length < 3) continue;
      const area = Math.abs(d3.polygonArea(ring));
      if (!best || area > best.area) best = { area, ring };
    }
  });
  return best ? d3.polygonCentroid(best.ring) : null;
}

const countryPaths = (mapSvg, iso3) =>
  d3
    .select(mapSvg)
    .selectAll("path.country-base")
    .filter((f) => f?.properties?.ISO3_CODE === iso3);

// Labels: bold name, optional signed change, optional Total score badge in
// its category colour. Placed with slide 2's layout (layoutLabels).
function drawLabels(svg, rows, tag) {
  const layer = svg.append("g").attr("class", "slide-labels");
  const leaders = layer.append("g").attr("class", "slide-leaders");
  const texts = layer.append("g").attr("class", "slide-label-texts");

  const labels = rows.map((r) => {
    const g = texts.append("g").attr("class", "slide-label");
    const text = g
      .append("text")
      .attr("dominant-baseline", "central")
      .attr("fill", ink)
      .attr("stroke", SLIDE.background)
      .attr("stroke-width", LABELS.halo)
      .attr("stroke-linejoin", "round")
      .attr("paint-order", "stroke")
      .call(setFont, TYPE.label);
    text.append("tspan").text(r.name).call(setFont, TYPE.label, 700);
    if (r.change != null)
      text
        .append("tspan")
        .attr("dx", 8)
        .text(formatChange(r.change))
        .call(setFont, TYPE.label, 400);
    const tb = text.node().getBBox();
    let w = tb.width;
    const h = tb.height;
    text.attr("y", h / 2);

    if (r.total != null) {
      const badge = g
        .append("g")
        .attr("class", "slide-total-badge")
        .attr("transform", `translate(${w + TOTALS.badgeGap}, 0)`);
      const rect = badge
        .append("rect")
        .attr("height", h)
        .attr("rx", TOTALS.badgeRadius)
        .attr("fill", r.color)
        .attr("stroke", swatchOutline.stroke)
        .attr("stroke-width", swatchOutline.strokeWidth);
      const num = badge
        .append("text")
        .attr("y", h / 2)
        .attr("text-anchor", "middle")
        .attr("dominant-baseline", "central")
        .attr("fill", textOn(r.color))
        .text(Math.round(r.total))
        .call(setFont, TYPE.label, 700);
      const bw = num.node().getComputedTextLength() + 2 * TOTALS.badgePadX;
      rect.attr("width", bw);
      num.attr("x", bw / 2);
      w += TOTALS.badgeGap + bw;
    }
    return { ...r, g, w, h };
  });

  for (const l of layoutLabels(labels, tag, fixedLabels(tag))) {
    l.g.attr("transform", `translate(${l.box.x}, ${l.box.y})`);
    if (l.ring > 0) {
      const [ex, ey] = nearestOnBox(l.anchor, l.box);
      leaders
        .append("line")
        .attr("x1", l.anchor[0])
        .attr("y1", l.anchor[1])
        .attr("x2", ex)
        .attr("y2", ey)
        .attr("stroke", ink)
        .attr("stroke-width", 1);
    }
  }
}

function placeLegend(svg, items, top, box, tag) {
  const row = swatchRow(svg, items);
  if (row.width > SLIDE.width - 2 * SLIDE.margin)
    console.warn(`${tag}: legend is ${Math.round(row.width)}px wide, wider than the slide frame`);
  row.g.attr(
    "transform",
    `translate(${(SLIDE.width - row.width) / 2}, ${top + box.height + LEGEND.gapAbove})`,
  );
}

const totalRow = (d) => ({
  iso3: d.ISO3_CODE,
  name: d.NAME_ENGL,
  total: d.value,
  color: categoryColor(d.group_value),
});

// Slides 5 and 6: the Total score map with only the n highest and n lowest
// countries coloured (by category), every other country flat noData
function totalsMap(world, coast, dfiCardinal, n) {
  const svg = slideSvg();
  const avail = mapAvail();
  const { svg: mapSvg, box } = fitMap(world, coast, dfiCardinal, avail, {
    mode: "latest",
  });
  const { y: top, toSlide } = placeMap(svg, mapSvg, box, avail);

  const ex = totalExtremes(dfiCardinal, n);
  const chosen = new Set(ex.rows.map((d) => d.ISO3_CODE));
  const m = d3.select(mapSvg);
  // as slide 2: no hatching, everything outside the selection flat noData
  m.selectAll("path.country-base").attr("fill", noData);
  m.selectAll("path.country-data")
    .filter((f) => !chosen.has(f.properties.ISO3_CODE))
    .attr("fill", noData);

  const rows = ex.rows.map((d) => ({
    ...totalRow(d),
    anchor: toSlide(anchorFromPaths(countryPaths(mapSvg, d.ISO3_CODE))),
  }));
  const groups = binLabels.filter((g) => ex.rows.some((d) => d.group_value === g));
  const legendItems = [
    ...groups.map((g) => ({ label: g, color: categoryColor(g) })),
    { label: "Other countries", color: noData },
  ];
  return { svg, mapSvg, box, top, ex, rows, legendItems };
}

/**
 * Slide 5: Total score map with only the n highest and n lowest countries
 * coloured (by category), every other country flat grey; labels name + score
 */
export function slideWorldTotalExtremes(world, coast, dfiCardinal, n = 5) {
  const { svg, box, top, ex, rows, legendItems } = totalsMap(world, coast, dfiCardinal, n);
  measure(svg.node(), () => {
    drawLabels(svg, rows, "slide 5");
    placeLegend(svg, [...legendItems, { label: ex.note, note: true }], top, box, "slide 5");
  });
  return svg.node();
}

// Slide 6: list of the largest changes, in the Pacific left of the Americas
// (slide coordinates; the map frame is the same on slides 1, 2, 5 and 6)
const CHANGE_LIST = {
  x: SLIDE.margin,
  y: 560, // top of the title; below Hawaii, level with the Pacific off Peru
  maxRight: 540, // a column must end left of the South American coast
  columnGap: 36,
  lineHeight: 28,
  titleGap: 12, // title to column headings
  numberGap: 14, // country name to its change value
};

// The rows slide 2 highlights (mapTotalD3 highlightTop: one-year change,
// ties included), read from an off-screen render so both slides always agree
function changeRows(world, coast, dfiCardinal, n) {
  const { svg } = fitMap(world, coast, dfiCardinal, mapAvail(), {
    mode: "historical",
    highlightTop: n,
  });
  const group = svg.querySelector(".highlight-anchors");
  const rows = [...group.querySelectorAll("circle")].map((c) => ({
    iso3: c.dataset.iso3,
    name: c.dataset.name,
    change: +c.dataset.change,
  }));
  return { rows, note: group.dataset.note };
}

// Two columns (increases, decreases), name left, change right-aligned
function drawChangeList(svg, rows, title) {
  const L = CHANGE_LIST;
  const g = svg.append("g").attr("class", "slide-change-list");
  g.append("text")
    .attr("x", L.x)
    .attr("y", L.y)
    .attr("dominant-baseline", "hanging")
    .attr("fill", ink)
    .text(title)
    .call(setFont, TYPE.label, 700);

  const byName = (a, b) => a.name.localeCompare(b.name);
  const columns = [
    {
      head: "▲ Increase",
      color: bins.leading,
      rows: rows.filter((r) => r.change > 0).sort((a, b) => b.change - a.change || byName(a, b)),
    },
    {
      head: "▼ Decrease",
      color: decline,
      rows: rows.filter((r) => r.change < 0).sort((a, b) => a.change - b.change || byName(a, b)),
    },
  ];

  let x = L.x;
  const y0 = L.y + TYPE.label + L.titleGap;
  for (const col of columns) {
    const cg = g.append("g");
    cg.append("text")
      .attr("x", x)
      .attr("y", y0)
      .attr("dominant-baseline", "hanging")
      .attr("fill", col.color)
      .text(col.head)
      .call(setFont, TYPE.label, 700);
    const names = col.rows.map((r, i) =>
      cg
        .append("text")
        .attr("x", x)
        .attr("y", y0 + (i + 1) * L.lineHeight)
        .attr("dominant-baseline", "hanging")
        .attr("fill", ink)
        .text(r.name)
        .call(setFont, TYPE.label, 400),
    );
    const nameW = d3.max(names, (t) => t.node().getComputedTextLength()) ?? 0;
    const numbers = col.rows.map((r, i) =>
      cg
        .append("text")
        .attr("y", y0 + (i + 1) * L.lineHeight)
        .attr("dominant-baseline", "hanging")
        .attr("text-anchor", "end")
        .attr("fill", ink)
        .text(formatChange(r.change))
        .call(setFont, TYPE.label, 700),
    );
    const numW = d3.max(numbers, (t) => t.node().getComputedTextLength()) ?? 0;
    const right = x + nameW + L.numberGap + numW;
    numbers.forEach((t) => t.attr("x", right));
    const colRight = Math.max(right, x + cg.select("text").node().getComputedTextLength());
    x = colRight + L.columnGap;
  }
  const end = x - L.columnGap;
  if (end > L.maxRight)
    console.warn(`slide 6: change list ends at x=${Math.round(end)}, past ${L.maxRight}`);
}

// Ink outline around countries, above the fills and the coast (map and coast
// groups carry no transform in the static map, so the root is the same space)
function outlineCountries(mapSvg, isos, cls) {
  const outline = d3.select(mapSvg).append("g").attr("class", cls);
  for (const iso3 of isos)
    countryPaths(mapSvg, iso3).each(function () {
      outline
        .append(() => this.cloneNode(false))
        .attr("class", null)
        .attr("fill", "none")
        .attr("stroke", ink)
        .attr("stroke-width", TOTALS.outline)
        .attr("stroke-linejoin", "round")
        .attr("pointer-events", "none");
    });
}

function changeTitle(dfiCardinal, year) {
  const years = [...new Set(dfiCardinal.map((d) => d.year))].sort(d3.ascending);
  return `Largest changes, ${years[years.indexOf(year) - 1]}–${year}`;
}

/**
 * Slide 6: slide 5 (n highest and lowest Total scores, coloured, labelled
 * with score) plus the n largest one-year changes (as slide 2): those
 * countries are only outlined on the map and listed in the Pacific.
 */
export function slideWorldChangeAndTotals(world, coast, dfiCardinal, n = 5) {
  const { svg, mapSvg, box, top, ex, rows, legendItems } = totalsMap(
    world,
    coast,
    dfiCardinal,
    n,
  );
  const changes = changeRows(world, coast, dfiCardinal, n);

  outlineCountries(mapSvg, changes.rows.map((r) => r.iso3), "change-outline");

  measure(svg.node(), () => {
    drawLabels(svg, rows, "slide 6");
    drawChangeList(svg, changes.rows, changeTitle(dfiCardinal, ex.year));
    const tied = changes.note.includes("ties included") || ex.note.includes("ties included");
    const count = NUMBER_WORDS[n] ?? String(n);
    placeLegend(
      svg,
      [
        ...legendItems,
        {
          label: "Largest change (listed)",
          color: SLIDE.background,
          stroke: ink,
          strokeWidth: TOTALS.outline,
        },
        {
          label: `${count} highest and lowest scores ${ex.year}, ${count.toLowerCase()} largest changes${tied ? " (ties included)" : ""}`,
          note: true,
        },
      ],
      top,
      box,
      "slide 6",
    );
  });

  return svg.node();
}

/**
 * Slide 7: every country's Total score (as slide 1: four categories, hatched
 * where there is not enough data); the n highest and lowest are outlined and
 * labelled with name + score; the n largest one-year changes are only listed
 * in the Pacific (as slide 6), not marked on the map.
 */
export function slideWorldAllTotalsChangeList(world, coast, dfiCardinal, n = 5) {
  const svg = slideSvg();
  const avail = mapAvail();
  const { svg: mapSvg, box } = fitMap(world, coast, dfiCardinal, avail, {
    mode: "latest",
  });
  const { y: top, toSlide } = placeMap(svg, mapSvg, box, avail);

  const ex = totalExtremes(dfiCardinal, n);
  outlineCountries(mapSvg, ex.rows.map((d) => d.ISO3_CODE), "total-outline");
  const rows = ex.rows.map((d) => ({
    ...totalRow(d),
    anchor: toSlide(anchorFromPaths(countryPaths(mapSvg, d.ISO3_CODE))),
  }));
  const changes = changeRows(world, coast, dfiCardinal, n);

  measure(svg.node(), () => {
    drawLabels(svg, rows, "slide 7");
    drawChangeList(svg, changes.rows, changeTitle(dfiCardinal, ex.year));
    const count = NUMBER_WORDS[n] ?? String(n);
    placeLegend(
      svg,
      [
        ...binLabels.map((label, i) => ({ label, color: binColors[i] })),
        { label: "Not enough data", color: "url(#ned-hatch)" },
        {
          label: `${count} highest / lowest Total scores${ex.note.includes("ties included") ? " (ties incl.)" : ""}`,
          color: SLIDE.background,
          stroke: ink,
          strokeWidth: TOTALS.outline,
        },
      ],
      top,
      box,
      "slide 7",
    );
  });

  return svg.node();
}
