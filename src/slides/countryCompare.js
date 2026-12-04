// DEV ONLY: slide 4, two countries side by side. Delete before release to
// main (see src/slides/common.js).
//
// Top row per country: the country-page header (src/1countryPageTemplate.md):
// the total-score sentence, "Cardinal point breakdown:" with the four pillar
// scores, and the radial (polarCountryBarsD3, the chart the template uses).
// Bottom row: the four pillar ("cardinal") scores over time, one line per
// pillar in its pillar colour, same axes for both countries, direct labels.

import * as d3 from "npm:d3";
import colorScales from "../components/scales.js";
import { polarCountryBarsD3 } from "../components/polarBarsD3.js";
import { ink, inkMuted } from "../components/tokens.js";
import { wrapText } from "../components/wrapText.js";
import { SLIDE, TYPE, slideSvg, setFont, measure } from "./common.js";

// Display order and colours as on the country page (pillar-* classes use
// the same values as scales.js getColor)
const PILLARS = [
  "Connectivity and infrastructure",
  "Rights and freedoms",
  "Responsibility and sustainability",
  "Trust and resilience",
];

const LAYOUT = {
  gutter: 80, // between the two columns; the divider sits in its middle
  nameSize: 36,
  topRow: { y: 120, height: 430 },
  radialSize: 400,
  textGap: 30, // between header text and radial
  body: 20, // header text size
  lineHeight: 30,
  chart: {
    y: 590,
    height: 430,
    margin: { top: 16, right: 240, bottom: 44, left: 52 },
    labelChars: 18, // wrapText width for end labels, as in the radial legend
    labelLine: 22,
    labelGap: 6,
    grid: "#eee", // as indicatorHistorical.js
    divider: "#ddd",
  },
};

const hasValue = (d) => typeof d.value === "number" && !isNaN(d.value);

// Greedy word wrap of styled runs ({text, weight, style, color}) to maxWidth;
// returns lines of words. Measured with canvas in the slide font. A word
// ending in "(" and a word starting with ")" are glued to their neighbour
// (no space, never split across lines), so "points (Leading) in" keeps its
// brackets although the group name is a separate, italic run.
function wrapRuns(runs, maxWidth, size) {
  const ctx = document.createElement("canvas").getContext("2d");
  const family = getComputedStyle(document.body).getPropertyValue("--sans-serif") || "sans-serif";
  const widthOf = (w) => {
    ctx.font = `${w.style ?? "normal"} ${w.weight ?? 400} ${size}px ${family}`;
    return ctx.measureText(w.text).width;
  };
  ctx.font = `400 ${size}px ${family}`;
  const space = ctx.measureText(" ").width;
  const words = runs.flatMap((run) =>
    run.text.split(" ").filter(Boolean).map((w) => ({ ...run, text: w })),
  );
  // units = groups of glued words, laid out as one
  const units = [];
  words.forEach((w) => {
    const prev = units[units.length - 1];
    const prevWord = prev?.[prev.length - 1];
    if (prevWord && (prevWord.text.endsWith("(") || w.text.startsWith(")")))
      prev.push({ ...w, glue: true });
    else units.push([w]);
  });
  const lines = [[]];
  let x = 0;
  for (const unit of units) {
    const uWidth = d3.sum(unit, widthOf);
    const line = lines[lines.length - 1];
    if (line.length && x + space + uWidth > maxWidth) {
      lines.push([...unit]);
      x = uWidth;
    } else {
      x += (line.length ? space : 0) + uWidth;
      line.push(...unit);
    }
  }
  return lines;
}

function drawRuns(g, lines, x, y, size, lineHeight) {
  lines.forEach((line, i) => {
    const text = g
      .append("text")
      .attr("x", x)
      .attr("y", y + i * lineHeight)
      .attr("fill", ink)
      .call(setFont, size);
    line.forEach((w, j) => {
      text
        .append("tspan")
        .text((j && !w.glue ? " " : "") + w.text)
        .attr("fill", w.color ?? ink)
        .attr("font-style", w.style ?? null)
        .call(setFont, size, w.weight ?? 400);
    });
  });
  return y + lines.length * lineHeight;
}

// Header text as in the template's first card
function drawHeaderText(g, { country, total, group, latestYear, pillarRows }, width) {
  const { body, lineHeight } = LAYOUT;
  const fill = colorScales();
  let y = body;
  const intro = isNaN(total)
    ? [{ text: `There is not enough data available to generate a total score for ${latestYear}.`, style: "italic" }]
    : [
        { text: `${country} scores a` },
        { text: `total of ${total}`, weight: 700 },
        { text: "points (" },
        { text: `${group}`, style: "italic" },
        { text: `) in ${latestYear}.` },
      ];
  y = drawRuns(g, wrapRuns(intro, width, body), 0, y, body, lineHeight);
  y += lineHeight * 0.6;
  y = drawRuns(g, wrapRuns([{ text: "Cardinal point breakdown:" }], width, body), 0, y, body, lineHeight);
  y += lineHeight * 0.4;
  pillarRows.forEach((row) => {
    const score =
      row.value === "NA" ? `${row.ned}` : `${Math.round(row.value)} (${row.group_value})`;
    const runs = [
      { text: `${score} in` },
      { text: row.pillar_txt, weight: 700, color: fill.getColor(row.pillar_txt) },
    ];
    y = drawRuns(g, wrapRuns(runs, width, body), 0, y, body, lineHeight);
    y += lineHeight * 0.35; // margin-bottom: 10px on the page, scaled
  });
}

function staticRadial(node) {
  d3.select(node)
    .on("pointerover pointermove pointerout pointerdown", null)
    .attr("style", null);
  d3.selectAll("body > .polar-country-tooltip").remove();
  return node;
}

// Pillar lines for one country; xDomain/yDomain shared by both countries
function drawPillarChart(g, rows, width, height, years) {
  const { margin, labelChars, labelLine, labelGap, grid } = LAYOUT.chart;
  const fill = colorScales();
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;
  const x = d3.scaleLinear().domain(d3.extent(years)).range([0, innerW]);
  const y = d3.scaleLinear().domain([0, 100]).range([innerH, 0]);
  const plot = g.append("g").attr("transform", `translate(${margin.left}, ${margin.top})`);

  plot
    .append("g")
    .selectAll("line")
    .data([0, 25, 50, 75, 100])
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
    .call(d3.axisLeft(y).tickValues([0, 25, 50, 75, 100]).tickSize(0))
    .call((a) => a.select(".domain").remove())
    .selectAll("text")
    .attr("dx", -8)
    .attr("class", "chart-axistext")
    .attr("fill", inkMuted)
    .call(setFont, TYPE.small);

  // One slot per year so a missing year breaks the line (no interpolation)
  const line = d3
    .line()
    .defined((d) => hasValue(d))
    .x((d) => x(d.year))
    .y((d) => y(d.value))
    .curve(d3.curveMonotoneX);

  const ends = [];
  PILLARS.forEach((pillar) => {
    const color = fill.getColor(pillar);
    const byYear = new Map(rows.filter((d) => d.pillar_txt === pillar).map((d) => [d.year, d]));
    const slots = years.map((year) => byYear.get(year) ?? { year, value: "NA" });
    const values = slots.filter(hasValue);
    if (!values.length) return;
    plot
      .append("path")
      .datum(slots)
      .attr("fill", "none")
      .attr("stroke", color)
      .attr("stroke-width", 3)
      .attr("d", line);
    plot
      .append("g")
      .selectAll("circle")
      .data(values)
      .join("circle")
      .attr("cx", (d) => x(d.year))
      .attr("cy", (d) => y(d.value))
      .attr("r", 4)
      .attr("fill", color);
    const last = values[values.length - 1];
    ends.push({ pillar, color, x: x(last.year), y: y(last.value), lines: wrapText(pillar, labelChars) });
  });

  // Direct labels at the line ends; simple vertical repel (top-down push,
  // then bottom-up within the plot), leader line when a label moved
  const labels = ends
    .map((e) => ({ ...e, h: e.lines.length * labelLine, top: e.y - (e.lines.length * labelLine) / 2 }))
    .sort((a, b) => a.y - b.y || PILLARS.indexOf(a.pillar) - PILLARS.indexOf(b.pillar));
  for (let i = 1; i < labels.length; i++) {
    const min = labels[i - 1].top + labels[i - 1].h + labelGap;
    if (labels[i].top < min) labels[i].top = min;
  }
  const bottom = innerH + margin.bottom - labelLine;
  for (let i = labels.length - 1; i >= 0; i--) {
    const max = i === labels.length - 1 ? bottom - labels[i].h : labels[i + 1].top - labelGap - labels[i].h;
    if (labels[i].top > max) labels[i].top = max;
  }
  const labelX = innerW + 28;
  labels.forEach((l) => {
    const centre = l.top + l.h / 2;
    plot
      .append("path")
      .attr("d", `M${l.x + 8},${l.y} L${labelX - 12},${l.y} L${labelX - 6},${centre}`)
      .attr("fill", "none")
      .attr("stroke", l.color)
      .attr("stroke-width", 1);
    const text = plot
      .append("text")
      .attr("x", labelX)
      .attr("y", l.top)
      .attr("fill", l.color)
      .call(setFont, TYPE.small, 700);
    l.lines.forEach((ln, i) =>
      text
        .append("tspan")
        .attr("x", labelX)
        .attr("y", l.top + labelLine * (i + 0.8))
        .text(ln)
        .call(setFont, TYPE.small, 700),
    );
  });
}

/**
 * Slide 4: two countries (ISO3) side by side
 */
export function slideCountryCompare(dfiFull, dfiCardinal, isoLeft, isoRight) {
  const svg = slideSvg();
  const latestYear = d3.max(dfiFull, (d) => d.year);
  const years = [...new Set(dfiCardinal.map((d) => d.year))].sort(d3.ascending);
  const colW = (SLIDE.width - 2 * SLIDE.margin - LAYOUT.gutter) / 2;

  svg
    .append("line")
    .attr("x1", SLIDE.width / 2)
    .attr("x2", SLIDE.width / 2)
    .attr("y1", SLIDE.margin)
    .attr("y2", SLIDE.height - SLIDE.margin)
    .attr("stroke", LAYOUT.chart.divider)
    .attr("stroke-width", 1);

  measure(svg.node(), () => {
    [isoLeft, isoRight].forEach((iso, i) => {
      const x0 = SLIDE.margin + i * (colW + LAYOUT.gutter);
      const col = svg.append("g").attr("class", `slide-country slide-country-${iso}`).attr("transform", `translate(${x0}, 0)`);

      // Same lookups as the template
      const countryData = dfiFull.find((d) => d.ISO3_CODE === iso);
      const country = countryData ? countryData.NAME_ENGL : "";
      const dfiCountry = dfiFull.find((d) => d.NAME_ENGL === country && d.year === latestYear);
      const total = dfiCountry ? Math.round(dfiCountry.total) : 0;
      const group = dfiCountry ? dfiCountry.group : "";
      const pillarRows = dfiCardinal.filter((d) => d.NAME_ENGL == country && d.year == latestYear);
      // the template reads rows 0..3 by position as these four pillars
      const order = pillarRows.slice(0, 4).map((d) => d.pillar_txt);
      if (order.join("|") !== PILLARS.join("|"))
        console.error(`slide 4: unexpected pillar row order for ${iso}: ${order.join(", ")}`);

      col
        .append("text")
        .attr("y", SLIDE.margin + LAYOUT.nameSize * 0.8)
        .attr("fill", ink)
        .text(country)
        .call(setFont, LAYOUT.nameSize, 700);

      const textW = colW - LAYOUT.radialSize - LAYOUT.textGap;
      drawHeaderText(
        col.append("g").attr("transform", `translate(0, ${LAYOUT.topRow.y})`),
        { country, total, group, latestYear, pillarRows: pillarRows.slice(0, 4) },
        textW,
      );

      const radial = staticRadial(polarCountryBarsD3(dfiFull, country, { width: LAYOUT.radialSize }));
      d3.select(radial)
        .attr("x", colW - LAYOUT.radialSize)
        .attr("y", LAYOUT.topRow.y + (LAYOUT.topRow.height - LAYOUT.radialSize) / 2);
      col.node().appendChild(radial);

      drawPillarChart(
        col.append("g").attr("transform", `translate(0, ${LAYOUT.chart.y})`),
        dfiCardinal.filter((d) => d.ISO3_CODE === iso && d.pillar_txt !== "Total score"),
        colW,
        LAYOUT.chart.height,
        years,
      );
    });
  });

  return svg.node();
}
