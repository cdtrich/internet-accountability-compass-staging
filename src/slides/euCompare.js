// DEV ONLY: slide 3, EU27 choropleth (left) + Total score lines (right).
// Delete before release to main (see src/slides/common.js).

import * as d3 from "npm:d3";
import {
  binLabels,
  binColors,
  ink,
  inkMuted,
  formatChange,
} from "../components/tokens.js";
import { SLIDE, TYPE, slideSvg, setFont, measure, textOn } from "./common.js";
import { LEGEND, swatchRow } from "./worldMaps.js";

// EU27, ISO3 -> code shown on the map. EU convention (Interinstitutional
// Style Guide): Greece = EL. Static on purpose; kept out of shared components.
export const EU27 = {
  AUT: "AT", BEL: "BE", BGR: "BG", HRV: "HR", CYP: "CY", CZE: "CZ",
  DNK: "DK", EST: "EE", FIN: "FI", FRA: "FR", DEU: "DE", GRC: "EL",
  HUN: "HU", IRL: "IE", ITA: "IT", LVA: "LV", LTU: "LT", LUX: "LU",
  MLT: "MT", NLD: "NL", POL: "PL", PRT: "PT", ROU: "RO", SVK: "SK",
  SVN: "SI", ESP: "ES", SWE: "SE",
};

// Polygons kept: centroid inside mainland Europe + Cyprus (drops French
// overseas departments, Canaries, Azores, Madeira)
const EUROPE_BOX = { lon: [-11, 35], lat: [34, 72] };

const LAYOUT = {
  mapShare: 0.55, // of the content width
  columnGap: 40,
  iso: 26, // ISO2 code (bold)
  score: 20, // score under the code
  lineGap: 2,
  halo: 5,
  chart: {
    margin: { top: 30, right: 200, bottom: 50, left: 56 },
    yDomain: [60, 90], // EU totals 2020-2026 lie in 69-86
    yStep: 10, // grid lines and y labels: 60, 70, 80, 90
    labelLine: 24,
    labelGap: 4,
    grid: "#eee", // as indicatorHistorical.js
    strong: { width: 4, opacity: 1 },
    weak: { width: 1.5, opacity: 0.35 },
  },
};

// Labels for countries too small to hold one, or whose centroid misleads.
// Outside labels: `dir` (N, NE, E, SE, S, SW, W, NW) and `len` (px) of a
// straight leader from the anchor (largest-polygon centroid), so every leader
// is at a multiple of 45 degrees. The label sits beyond the leader's end:
// centred on it for N/E/S/W, touching it with a corner for the diagonals.
// Inside labels: `dx`/`dy` nudge in px, no leader.
// Tuned by eye on the 1920x1080 slide: non-EU land is not drawn, so the
// white areas (Channel, North Sea, Russia, Turkey) take the outside labels.
const LABEL_OFFSETS = {
  MLT: { dir: "W", len: 60 },
  CYP: { dir: "N", len: 50 },
  LUX: { dir: "W", len: 190 },
  BEL: { dir: "NW", len: 45 },
  NLD: { dir: "NW", len: 85 },
  SVN: { dir: "SW", len: 25 },
  EST: { dir: "NE", len: 55 },
  LVA: { dir: "E", len: 75 },
  LTU: { dir: "SE", len: 55 },
  DNK: { dir: "NW", len: 55 },
  ITA: { dx: -10, dy: 60 },
  SVK: { dx: 0, dy: -12 },
  HUN: { dx: 0, dy: 8 },
};
const DIRS = {
  N: [0, -1], NE: [1, -1], E: [1, 0], SE: [1, 1],
  S: [0, 1], SW: [-1, 1], W: [-1, 0], NW: [-1, -1],
};
const LEADER_GAP = 4; // px between leader end and label box

const hasValue = (d) => typeof d.value === "number" && !isNaN(d.value);
const categoryColor = (group) => binColors[binLabels.indexOf(group)];

function mainlandOnly(feature) {
  const inside = (polygon) => {
    const [lon, lat] = d3.geoCentroid({ type: "Polygon", coordinates: polygon });
    return (
      lon >= EUROPE_BOX.lon[0] && lon <= EUROPE_BOX.lon[1] &&
      lat >= EUROPE_BOX.lat[0] && lat <= EUROPE_BOX.lat[1]
    );
  };
  const { type, coordinates } = feature.geometry;
  const polygons = type === "Polygon" ? [coordinates] : coordinates;
  return {
    ...feature,
    geometry: { type: "MultiPolygon", coordinates: polygons.filter(inside) },
  };
}

function largestPolygonCentroid(feature) {
  const largest = d3.greatest(feature.geometry.coordinates, (rings) =>
    d3.geoArea({ type: "Polygon", coordinates: rings }),
  );
  return d3.geoCentroid({ type: "Polygon", coordinates: largest });
}

function drawMap(g, features, latest, width, height) {
  const geo = { type: "FeatureCollection", features };
  const projection = d3
    .geoAzimuthalEqualArea()
    .rotate([-10, -52]) // centred like ETRS89-LAEA (EPSG:3035)
    .fitSize([width, height], geo);
  const path = d3.geoPath(projection);

  g.append("g")
    .attr("class", "eu-countries")
    .selectAll("path")
    .data(features)
    .join("path")
    .attr("d", path)
    .attr("fill", (f) => categoryColor(latest.get(f.properties.ISO3_CODE)?.group_value))
    .attr("stroke", SLIDE.background)
    .attr("stroke-width", 1);

  const leaders = g.append("g").attr("class", "eu-leaders");
  const labels = g.append("g").attr("class", "eu-labels");
  features.forEach((f) => {
    const iso3 = f.properties.ISO3_CODE;
    const row = latest.get(iso3);
    const [ax, ay] = projection(largestPolygonCentroid(f));
    const offset = LABEL_OFFSETS[iso3] ?? { dx: 0, dy: 0 };
    const outside = offset.dir != null;
    const [ux, uy] = outside ? DIRS[offset.dir] : [0, 0];
    // leader end: `len` along the direction (diagonals keep length `len`)
    const k = outside ? offset.len / Math.hypot(ux, uy) : 0;
    const [ex, ey] = [ax + ux * k, ay + uy * k];
    // outside labels are built around (0,0) and moved once measured
    const [lx, ly] = outside ? [0, 0] : [ax + offset.dx, ay + offset.dy];
    const fill = categoryColor(row?.group_value);
    const color = outside ? ink : textOn(fill);

    const text = labels
      .append("text")
      .attr("text-anchor", "middle")
      .attr("fill", color);
    if (outside)
      text
        .attr("stroke", SLIDE.background)
        .attr("stroke-width", LAYOUT.halo)
        .attr("stroke-linejoin", "round")
        .attr("paint-order", "stroke");
    const blockH = LAYOUT.iso + LAYOUT.lineGap + LAYOUT.score;
    text
      .append("tspan")
      .attr("x", lx)
      .attr("y", ly - blockH / 2 + LAYOUT.iso * 0.8)
      .text(EU27[iso3])
      .call(setFont, LAYOUT.iso, 700);
    text
      .append("tspan")
      .attr("x", lx)
      .attr("y", ly + blockH / 2 - LAYOUT.score * 0.15)
      .text(hasValue(row ?? {}) ? Math.round(row.value) : "")
      .call(setFont, LAYOUT.score, 400);

    if (outside) {
      // place the label box beyond the leader end, on the leader's side
      const bb = text.node().getBBox();
      const cx = ex + ux * (bb.width / 2 + LEADER_GAP);
      const cy = ey + uy * (bb.height / 2 + LEADER_GAP);
      text.attr(
        "transform",
        `translate(${cx - (bb.x + bb.width / 2)},${cy - (bb.y + bb.height / 2)})`,
      );
      leaders
        .append("line")
        .attr("x1", ax)
        .attr("y1", ay)
        .attr("x2", ex)
        .attr("y2", ey)
        .attr("stroke", ink)
        .attr("stroke-width", 1);
    }
  });
}

// n largest risers and fallers, first available year -> latest. Ties at the
// cut-off are all included (as highlightTop in mapTotalD3); only real
// changes count, so a side can hold fewer than n.
function topMovers(series, n) {
  const byIso = (a, b) => a.iso3.localeCompare(b.iso3);
  const pick = (list, label, beyond) => {
    if (list.length <= n) return list;
    const cutoff = list[n - 1].change;
    const chosen = list.filter((d) => beyond(d.change, cutoff));
    if (chosen.length > n)
      console.info(
        `slide 3: ${chosen.length} ${label} for ${n} places; tied at ${formatChange(cutoff)}: ` +
          chosen.filter((d) => d.change === cutoff).map((d) => d.iso3).join(", "),
      );
    return chosen;
  };
  const up = series.filter((s) => s.change > 0).sort((a, b) => b.change - a.change || byIso(a, b));
  const down = series.filter((s) => s.change < 0).sort((a, b) => a.change - b.change || byIso(a, b));
  if (up.length < n) console.info(`slide 3: only ${up.length} risers (change > 0)`);
  if (down.length < n) console.info(`slide 3: only ${down.length} fallers (change < 0)`);
  return new Set([
    ...pick(up, "risers", (c, cut) => c >= cut),
    ...pick(down, "fallers", (c, cut) => c <= cut),
  ].map((s) => s.iso3));
}

function drawLines(g, series, years, width, height, highlighted) {
  const { margin, yDomain, yStep, labelLine, labelGap, grid, strong, weak } = LAYOUT.chart;
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;
  const x = d3.scaleLinear().domain(d3.extent(years)).range([0, innerW]);
  const y = d3.scaleLinear().domain(yDomain).range([innerH, 0]);
  const plot = g.append("g").attr("transform", `translate(${margin.left}, ${margin.top})`);

  // Grid and labels every yStep points across the domain
  const ticks = d3.range(yDomain[0], yDomain[1] + yStep / 2, yStep);
  plot
    .append("g")
    .selectAll("line")
    .data(ticks)
    .join("line")
    .attr("x1", 0)
    .attr("x2", innerW)
    .attr("y1", (d) => y(d))
    .attr("y2", (d) => y(d))
    .attr("stroke", grid)
    .attr("stroke-width", 1);
  plot
    .append("g")
    .attr("transform", `translate(0, ${innerH + 12})`)
    .call(d3.axisBottom(x).tickValues(years).tickFormat(d3.format("d")).tickSize(0))
    .call((a) => a.select(".domain").remove())
    .selectAll("text")
    .attr("class", "chart-axistext")
    .attr("fill", inkMuted)
    .call(setFont, TYPE.small);
  plot
    .append("g")
    .call(d3.axisLeft(y).tickValues(ticks).tickSize(0))
    .call((a) => a.select(".domain").remove())
    .selectAll("text")
    .attr("dx", -8)
    .attr("class", "chart-axistext")
    .attr("fill", inkMuted)
    .call(setFont, TYPE.small);

  // Missing years break the line (one slot per year, defined = has value)
  const line = d3
    .line()
    .defined(hasValue)
    .x((d) => x(d.year))
    .y((d) => y(d.value))
    .curve(d3.curveMonotoneX);

  const ordered = [...series].sort(
    (a, b) => highlighted.has(a.iso3) - highlighted.has(b.iso3) || a.iso3.localeCompare(b.iso3),
  );
  ordered.forEach((s) => {
    const style = highlighted.has(s.iso3) ? strong : weak;
    plot
      .append("path")
      .datum(s.slots)
      .attr("fill", "none")
      .attr("stroke", s.color)
      .attr("stroke-width", style.width)
      .attr("stroke-opacity", style.opacity)
      .attr("d", line);
  });

  // Direct labels for the highlighted lines, vertical repel
  const labels = series
    .filter((s) => highlighted.has(s.iso3))
    .map((s) => ({ ...s, yEnd: y(s.last.value), xEnd: x(s.last.year) }))
    .sort((a, b) => a.yEnd - b.yEnd || a.iso3.localeCompare(b.iso3))
    .map((s) => ({ ...s, top: s.yEnd - labelLine / 2 }));
  for (let i = 1; i < labels.length; i++) {
    const min = labels[i - 1].top + labelLine + labelGap;
    if (labels[i].top < min) labels[i].top = min;
  }
  for (let i = labels.length - 1; i >= 0; i--) {
    const max = i === labels.length - 1 ? innerH - labelLine : labels[i + 1].top - labelGap - labelLine;
    if (labels[i].top > max) labels[i].top = max;
  }
  const labelX = innerW + 26;
  labels.forEach((l) => {
    const centre = l.top + labelLine / 2;
    plot
      .append("circle")
      .attr("cx", l.xEnd)
      .attr("cy", l.yEnd)
      .attr("r", 5)
      .attr("fill", l.color);
    plot
      .append("path")
      .attr("d", `M${l.xEnd + 8},${l.yEnd} L${labelX - 12},${l.yEnd} L${labelX - 5},${centre}`)
      .attr("fill", "none")
      .attr("stroke", ink)
      .attr("stroke-width", 1);
    const text = plot
      .append("text")
      .attr("x", labelX)
      .attr("y", centre)
      .attr("dominant-baseline", "central")
      .attr("fill", ink)
      .call(setFont, TYPE.label);
    text.append("tspan").text(l.name).call(setFont, TYPE.label, 700);
    text.append("tspan").attr("dx", 6).text(formatChange(l.change)).call(setFont, TYPE.label, 400);
  });
}

/**
 * Slide 3: EU27 map (latest Total score category, ISO2 + score) and one
 * Total-score line per member state, coloured by its latest category
 */
export function slideEuCompare(world, dfiCardinal, nMovers = 3) {
  const svg = slideSvg();
  const total = dfiCardinal.filter((d) => d.pillar_txt === "Total score" && EU27[d.ISO3_CODE]);
  const latestYear = d3.max(dfiCardinal, (d) => d.year);
  const years = [...new Set(dfiCardinal.map((d) => d.year))].sort(d3.ascending);
  const latest = new Map(total.filter((d) => d.year === latestYear).map((d) => [d.ISO3_CODE, d]));

  const features = world
    .filter((f) => EU27[f.properties.ISO3_CODE])
    .map(mainlandOnly);
  if (features.length !== 27) console.error(`slide 3: ${features.length} EU features, expected 27`);

  const contentW = SLIDE.width - 2 * SLIDE.margin;
  const mapW = contentW * LAYOUT.mapShare - LAYOUT.columnGap / 2;
  const chartX = SLIDE.margin + contentW * LAYOUT.mapShare + LAYOUT.columnGap / 2;
  const chartW = SLIDE.width - SLIDE.margin - chartX;
  const legendH = LEGEND.swatch + LEGEND.gapAbove;
  const bodyH = SLIDE.height - 2 * SLIDE.margin - legendH;

  // Series: one slot per year, change = first available -> latest
  const series = d3
    .groups(total, (d) => d.ISO3_CODE)
    .map(([iso3, rows]) => {
      const byYear = new Map(rows.map((d) => [d.year, d]));
      const slots = years.map((year) => byYear.get(year) ?? { year, value: "NA" });
      const values = slots.filter(hasValue);
      const first = values[0];
      const last = values[values.length - 1];
      return {
        iso3,
        name: rows[0].NAME_ENGL,
        slots,
        first,
        last,
        change: last && first ? last.value - first.value : null,
        color: categoryColor(latest.get(iso3)?.group_value),
      };
    })
    .filter((s) => s.last);

  measure(svg.node(), () => {
    drawMap(
      svg.append("g").attr("class", "eu-map").attr("transform", `translate(${SLIDE.margin}, ${SLIDE.margin})`),
      features,
      latest,
      mapW,
      bodyH,
    );
    drawLines(
      svg.append("g").attr("class", "eu-lines").attr("transform", `translate(${chartX}, ${SLIDE.margin})`),
      series,
      years,
      chartW,
      bodyH,
      topMovers(series, nMovers),
    );
    const row = swatchRow(svg, binLabels.map((label, i) => ({ label, color: binColors[i] })));
    row.g.attr(
      "transform",
      `translate(${(SLIDE.width - row.width) / 2}, ${SLIDE.height - SLIDE.margin - LEGEND.swatch})`,
    );
  });

  return svg.node();
}
