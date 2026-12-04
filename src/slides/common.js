// DEV ONLY: slide export helpers (used by src/slide-export.md, a draft page).
// Delete before release to main, together with src/slide-export.md,
// src/slides/ and scripts/export-slides.mjs.

import * as d3 from "npm:d3";
import { ink } from "../components/tokens.js";

// Slide frame and type sizes. The only literals of this task live here.
export const SLIDE = {
  width: 1920,
  height: 1080,
  margin: 60,
  background: "#fff",
};

export const TYPE = {
  legend: 22, // legend labels (px at 1920 wide)
  label: 20, // data labels
  small: 18, // floor for any text on a slide
};

// One SVG per slide: everything a slide shows goes in here, so the SVG
// export is a single self-contained file
export function slideSvg() {
  const svg = d3
    .create("svg")
    .attr("xmlns", "http://www.w3.org/2000/svg")
    .attr("class", "slide-svg")
    .attr("width", SLIDE.width)
    .attr("height", SLIDE.height)
    .attr("viewBox", [0, 0, SLIDE.width, SLIDE.height]);
  svg
    .append("rect")
    .attr("class", "slide-background")
    .attr("width", SLIDE.width)
    .attr("height", SLIDE.height)
    .attr("fill", SLIDE.background);
  return svg;
}

// style.css forces `svg text` to 16px !important; an inline !important wins
export function setFont(selection, size, weight) {
  return selection.each(function () {
    this.style.setProperty("font-size", `${size}px`, "important");
    if (weight != null)
      this.style.setProperty("font-weight", String(weight), "important");
  });
}

// Measuring (getBBox, getComputedTextLength) needs the node in the
// document. Mount off-screen, run fn, detach again.
export function measure(node, fn) {
  const host = document.createElement("div");
  host.style.cssText =
    "position:absolute;left:-100000px;top:0;visibility:hidden;";
  host.appendChild(node);
  document.body.appendChild(host);
  try {
    return fn(node);
  } finally {
    host.remove();
  }
}

// Union of the bounding boxes of several SVG graphics elements, in the
// user space of their (untransformed) parent SVG
export function unionBBox(elements) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const el of elements) {
    if (!el) continue;
    const b = el.getBBox();
    if (b.width === 0 && b.height === 0) continue;
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.width);
    y1 = Math.max(y1, b.y + b.height);
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

// Turns the container returned by mapTotalD3 into a static map SVG:
// no zoom, wheel, click or hover handlers, no zoom buttons, no tooltip,
// no scroll hint, no built-in legend (the slide draws its own). The
// component itself is not changed.
export function staticMapSvg(container) {
  const svg = d3.select(container.querySelector("svg"));
  svg.on(".zoom", null).on("wheel", null);
  svg
    .selectAll("path")
    .on("click mouseenter touchstart mouseleave touchend", null)
    .style("cursor", null);
  svg.selectAll(".zoom-controls, .map-legend").remove();
  d3.selectAll("body > .map-tooltip").remove();
  svg.attr("style", null).attr("data-tour", null);
  return svg.node();
}

// Text colour with the higher WCAG contrast against `fill`: ink or the
// slide background (white text on the darkest bin)
export function textOn(fill) {
  const lum = (c) => {
    const { r, g, b } = d3.rgb(c);
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const contrast = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  return contrast(ink, fill) >= contrast(SLIDE.background, fill) ? ink : SLIDE.background;
}
