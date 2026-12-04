// DEV ONLY: slides 1 (and later 2), world maps rendered by the site's own
// mapTotalD3. Delete before release to main (see src/slides/common.js).

import * as d3 from "npm:d3";
import { mapTotalD3 } from "../components/mapTotalD3.js";
import {
  bins,
  binLabels,
  binColors,
  decline,
  noData,
  ink,
  inkMuted,
  swatchOutline,
  formatChange,
} from "../components/tokens.js";
import {
  SLIDE,
  TYPE,
  slideSvg,
  setFont,
  measure,
  unionBBox,
  staticMapSvg,
} from "./common.js";

export const LEGEND = { swatch: 28, textGap: 10, itemGap: 44, gapAbove: 36 };

// Renders the map at `width` and returns the static SVG plus the tight
// box around the drawn geometry (countries + coast)
function renderMap(world, coast, data, width, mapOptions) {
  const svg = staticMapSvg(
    mapTotalD3(world, coast, data, { width, ...mapOptions }),
  );
  const box = measure(svg, (node) =>
    unionBBox([
      node.querySelector(".map-group"),
      node.querySelector(".coast-group"),
    ]),
  );
  return { svg, box };
}

// Fits the map into `avail` (width x height) at scale 1: the component is
// rendered at the width that makes its geometry fit, so strokes and hatch
// density are exactly as on the site at that width
export function fitMap(world, coast, data, avail, mapOptions = {}) {
  let width = avail.width;
  let map = renderMap(world, coast, data, width, mapOptions);
  const k = Math.min(avail.width / map.box.width, avail.height / map.box.height);
  if (k < 1) {
    width = Math.floor(width * k);
    map = renderMap(world, coast, data, width, mapOptions);
  }
  const { svg, box } = map;
  d3.select(svg)
    .attr("width", box.width)
    .attr("height", box.height)
    .attr("viewBox", [box.x, box.y, box.width, box.height])
    .attr("overflow", "hidden");
  return { svg, box, renderWidth: width };
}

// One horizontal row of swatches, measured so it can be centred. An item
// with `note: true` is text only (muted), e.g. an explanatory note.
export function swatchRow(parent, items) {
  const g = parent.append("g").attr("class", "slide-legend");
  let x = 0;
  items.forEach((item) => {
    const entry = g
      .append("g")
      .attr("class", "slide-legend-item")
      .attr("transform", `translate(${x}, 0)`);
    if (!item.note)
      entry
        .append("rect")
        .attr("width", LEGEND.swatch)
        .attr("height", LEGEND.swatch)
        .attr("fill", item.color)
        .attr("stroke", item.stroke ?? swatchOutline.stroke)
        .attr("stroke-width", item.strokeWidth ?? swatchOutline.strokeWidth);
    const textX = item.note ? 0 : LEGEND.swatch + LEGEND.textGap;
    const text = entry
      .append("text")
      .attr("x", textX)
      .attr("y", LEGEND.swatch / 2)
      .attr("dominant-baseline", "central")
      .attr("fill", item.note ? inkMuted : ink)
      .text(item.label)
      .call(setFont, TYPE.legend);
    x += textX + text.node().getComputedTextLength() + LEGEND.itemGap;
  });
  return { g, width: x - LEGEND.itemGap, height: LEGEND.swatch };
}

// Map frame shared by slides 1 and 2, so both maps have the same geometry
export function mapAvail() {
  const legendHeight = LEGEND.swatch + LEGEND.gapAbove;
  return {
    width: SLIDE.width - 2 * SLIDE.margin,
    height: SLIDE.height - 2 * SLIDE.margin - legendHeight,
  };
}

export function placeMap(svg, mapSvg, box, avail) {
  const x = (SLIDE.width - box.width) / 2;
  const y = SLIDE.margin + (avail.height - box.height) / 2;
  d3.select(mapSvg).attr("x", x).attr("y", y);
  svg.node().appendChild(mapSvg);
  // map user space -> slide coordinates
  return {
    x,
    y,
    toSlide: ([px, py]) => [x + px - box.x, y + py - box.y],
  };
}

/**
 * Slide 1: Total score world map, latest year, category legend below
 */
export function slideWorldLatest(world, coast, dfiCardinal) {
  const svg = slideSvg();
  const avail = mapAvail();
  const { svg: mapSvg, box } = fitMap(world, coast, dfiCardinal, avail, {
    mode: "latest",
  });
  const { y: top } = placeMap(svg, mapSvg, box, avail);

  // Legend: the four bins in order, then "Not enough data" with the map's
  // own hatch pattern (defined inside the map SVG, id "ned-hatch")
  const items = [
    ...binLabels.map((label, i) => ({ label, color: binColors[i] })),
    { label: "Not enough data", color: "url(#ned-hatch)" },
  ];
  measure(svg.node(), () => {
    const row = swatchRow(svg, items);
    row.g.attr(
      "transform",
      `translate(${(SLIDE.width - row.width) / 2}, ${top + box.height + LEGEND.gapAbove})`,
    );
  });

  return svg.node();
}

// Label layout for slide 2: greedy, deterministic. Each label tries
// positions around its anchor on growing rings (E, W, NE, SE, NW, SW, N, S)
// and takes the first that stays on the slide, clears the labels already
// placed and covers no other anchor. Most crowded anchors choose first.
// Labels moved off the first ring get a leader line.
export const LABELS = {
  rings: [14, 40, 80, 130, 190, 260],
  pad: 6, // min gap between label boxes
  anchorPad: 10, // min gap between a label box and any anchor
  halo: 5, // white halo behind label text
  crowdRadius: 160, // neighbourhood for the crowding order
  edge: 20, // keep labels this far inside the slide
};

const DIRECTIONS = [
  [1, 0], [-1, 0], [0.7, -0.7], [0.7, 0.7],
  [-0.7, -0.7], [-0.7, 0.7], [0, -1], [0, 1],
];

function boxAt([ax, ay], [dx, dy], dist, w, h) {
  // nearest edge of the box sits `dist` away from the anchor along (dx, dy)
  const x = dx > 0 ? ax + dx * dist : dx < 0 ? ax + dx * dist - w : ax - w / 2;
  const y = dy > 0 ? ay + dy * dist : dy < 0 ? ay + dy * dist - h : ay - h / 2;
  return { x, y, w, h };
}

const overlaps = (a, b, pad) =>
  a.x < b.x + b.w + pad &&
  b.x < a.x + a.w + pad &&
  a.y < b.y + b.h + pad &&
  b.y < a.y + a.h + pad;

// `fixed` (optional): { ISO3: { dir: [dx, dy], dist } } places those labels
// first, by hand (a leader line unless dist is the first ring); the greedy
// search then places the others around them.
export function layoutLabels(labels, tag = "slide 2", fixed = {}) {
  const anchors = labels.map((l) => l.anchor);
  const crowd = (l) =>
    anchors.filter(
      (a) => Math.hypot(a[0] - l.anchor[0], a[1] - l.anchor[1]) < LABELS.crowdRadius,
    ).length;
  const order = [...labels]
    .filter((l) => !fixed[l.iso3])
    .sort((a, b) => crowd(b) - crowd(a) || a.iso3.localeCompare(b.iso3));
  const placed = labels
    .filter((l) => fixed[l.iso3])
    .map((l) => {
      const { dir, dist } = fixed[l.iso3];
      return {
        ...l,
        box: boxAt(l.anchor, dir, dist, l.w, l.h),
        ring: dist > LABELS.rings[0] ? 1 : 0,
      };
    });
  for (const l of order) {
    let best = null;
    search: for (const [ring, dist] of LABELS.rings.entries()) {
      for (const dir of DIRECTIONS) {
        const b = boxAt(l.anchor, dir, dist, l.w, l.h);
        const inside =
          b.x >= LABELS.edge &&
          b.y >= LABELS.edge &&
          b.x + b.w <= SLIDE.width - LABELS.edge &&
          b.y + b.h <= SLIDE.height - LABELS.edge;
        if (!inside) continue;
        if (placed.some((p) => overlaps(b, p.box, LABELS.pad))) continue;
        const pt = (a) => ({ x: a[0], y: a[1], w: 0, h: 0 });
        if (anchors.some((a) => overlaps(b, pt(a), LABELS.anchorPad))) continue;
        best = { box: b, ring };
        break search;
      }
    }
    if (!best) {
      console.warn(`${tag}: no free label position for ${l.iso3}`);
      best = { box: boxAt(l.anchor, DIRECTIONS[0], LABELS.rings[0], l.w, l.h), ring: 0 };
    }
    placed.push({ ...l, ...best });
  }
  return placed;
}

// Point on the box outline closest to p (leader line end)
export function nearestOnBox([px, py], b) {
  return [
    Math.max(b.x, Math.min(px, b.x + b.w)),
    Math.max(b.y, Math.min(py, b.y + b.h)),
  ];
}

/**
 * Slide 2: historical change, only the largest increases and decreases
 * coloured (mapTotalD3 highlightTop), labelled with name + signed change
 */
export function slideWorldTopChange(world, coast, dfiCardinal, n = 5) {
  const svg = slideSvg();
  const avail = mapAvail();
  const { svg: mapSvg, box } = fitMap(world, coast, dfiCardinal, avail, {
    mode: "historical",
    highlightTop: n,
  });
  const { y: top, toSlide } = placeMap(svg, mapSvg, box, avail);

  const anchorGroup = mapSvg.querySelector(".highlight-anchors");
  const note = anchorGroup.dataset.note;
  const rows = [...anchorGroup.querySelectorAll("circle")].map((c) => ({
    iso3: c.dataset.iso3,
    name: c.dataset.name,
    change: +c.dataset.change,
    anchor: toSlide([+c.getAttribute("cx"), +c.getAttribute("cy")]),
  }));

  measure(svg.node(), () => {
    const layer = svg.append("g").attr("class", "slide-labels");
    const leaders = layer.append("g").attr("class", "slide-leaders");
    const texts = layer.append("g").attr("class", "slide-label-texts");

    // Text first, to measure it
    const labels = rows.map((r) => {
      const text = texts
        .append("text")
        .attr("dominant-baseline", "central")
        .attr("fill", ink)
        .attr("stroke", SLIDE.background)
        .attr("stroke-width", LABELS.halo)
        .attr("stroke-linejoin", "round")
        .attr("paint-order", "stroke")
        .call(setFont, TYPE.label);
      text.append("tspan").text(r.name).call(setFont, TYPE.label, 700);
      text
        .append("tspan")
        .attr("dx", 8)
        .text(formatChange(r.change))
        .call(setFont, TYPE.label, 400);
      const bb = text.node().getBBox();
      return { ...r, text, w: bb.width, h: bb.height };
    });

    for (const l of layoutLabels(labels)) {
      l.text
        .attr("x", l.box.x)
        .attr("y", l.box.y + l.box.h / 2);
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

    const row = swatchRow(svg, [
      { label: "▼ Decrease", color: decline },
      { label: "▲ Increase", color: bins.leading },
      { label: "Other countries", color: noData },
      { label: note, note: true },
    ]);
    row.g.attr(
      "transform",
      `translate(${(SLIDE.width - row.width) / 2}, ${top + box.height + LEGEND.gapAbove})`,
    );
  });

  return svg.node();
}
