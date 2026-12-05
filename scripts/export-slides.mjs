#!/usr/bin/env node
/*
 * export-slides.mjs: presentation visuals (16:9) from the site's own D3 code.
 * DEV ONLY: delete before release to main (with src/slide-export.md, src/slides/).
 *
 * Run
 *   npm install
 *   npx playwright install chromium     (once; per-user, no admin rights needed)
 *   npm run export:slides                (starts `observable preview` itself)
 *   npm run export:slides -- --url http://127.0.0.1:3000/slide-export
 *                                        (use a preview server that is already running)
 *
 * Writes exports/slides/0N_<name>.png (3840x2160: 1920x1080 at
 * deviceScaleFactor 2) and exports/slides/0N_<name>.svg (the slide's <svg>,
 * computed styles inlined) for every entry in SLIDES below. Exits non-zero if
 * a slide is missing or empty, or if the page logs a console error.
 *
 * Browser: Playwright's bundled Chromium; if that is not installed, the
 * system Edge, then Chrome.
 *
 * Add a slide
 *   1. Write its builder in src/slides/ (returns one 1920x1080 <svg>, see
 *      slideSvg() in src/slides/common.js).
 *   2. In src/slide-export.md: add <div class="slide" id="slide-N"></div> and
 *      mount("slide-N", yourBuilder(...)).
 *   3. Add { n: N, name: "..." } to SLIDES below.
 */

import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const SLIDES = [
  { n: 1, name: "world_latest" },
  { n: 2, name: "world_change_top5" },
  { n: 3, name: "eu_map_lines" },
  { n: 4, name: "estonia_vs_china" },
  { n: 5, name: "world_total_top5" },
  { n: 6, name: "world_change_total_top5" },
  { n: 7, name: "world_all_totals_change_list" },
];

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "exports", "slides");
const PAGE_PATH = "/slide-export";
const TIMEOUT = 120_000;

const args = process.argv.slice(2);
const urlArg = args.includes("--url") ? args[args.indexOf("--url") + 1] : null;

const errors = [];
const fail = (msg) => errors.push(msg);

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHttp(url, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`preview server did not answer at ${url}`);
}

async function startPreview() {
  const port = await freePort();
  const bin = join(ROOT, "node_modules", "@observablehq", "framework", "dist", "bin", "observable.js");
  const child = spawn(
    process.execPath,
    [bin, "preview", "--no-open", "--host", "127.0.0.1", "--port", String(port)],
    { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] },
  );
  let log = "";
  child.stdout.on("data", (d) => (log += d));
  child.stderr.on("data", (d) => (log += d));
  const url = `http://127.0.0.1:${port}${PAGE_PATH}`;
  try {
    await waitForHttp(url, TIMEOUT);
  } catch (e) {
    child.kill();
    throw new Error(`${e.message}\n${log}`);
  }
  return { url, stop: () => child.kill() };
}

// Windows: an open image preview or an indexer can hold the previous file
// for a moment (errno UNKNOWN/EBUSY/EPERM); retry instead of failing the run
async function writeRetry(path, data, tries = 10) {
  for (let i = 1; ; i++) {
    try {
      return await writeFile(path, data);
    } catch (e) {
      if (i >= tries || !["UNKNOWN", "EBUSY", "EPERM"].includes(e.code)) throw e;
      await new Promise((r) => setTimeout(r, 500 * i));
    }
  }
}

async function launchBrowser() {
  const attempts = [{}, { channel: "msedge" }, { channel: "chrome" }];
  for (const opts of attempts) {
    try {
      const browser = await chromium.launch(opts);
      console.log(`browser: ${opts.channel ?? "playwright chromium"} ${browser.version()}`);
      return browser;
    } catch {}
  }
  throw new Error("no browser: run `npx playwright install chromium`");
}

// Runs in the page: serialises #slide-N's <svg> with the computed styles that
// matter for rendering inlined, so the file does not depend on the site CSS
function serialiseSvg(selector) {
  const PROPS = [
    "fill", "fill-opacity", "fill-rule", "stroke", "stroke-width",
    "stroke-opacity", "stroke-dasharray", "stroke-linecap", "stroke-linejoin",
    "opacity", "visibility", "display", "paint-order",
    "font-family", "font-size", "font-weight", "font-style",
    "text-anchor", "dominant-baseline", "letter-spacing",
  ];
  const TEXT_ONLY = new Set([
    "font-family", "font-size", "font-weight", "font-style",
    "text-anchor", "dominant-baseline", "letter-spacing",
  ]);
  const src = document.querySelector(selector);
  const clone = src.cloneNode(true);
  const a = [src, ...src.querySelectorAll("*")];
  const b = [clone, ...clone.querySelectorAll("*")];
  a.forEach((el, i) => {
    const target = b[i];
    if (el.namespaceURI !== "http://www.w3.org/2000/svg") return;
    const tag = el.localName;
    const isText = tag === "text" || tag === "tspan" || tag === "svg";
    const cs = getComputedStyle(el);
    const decl = PROPS.filter((p) => isText || !TEXT_ONLY.has(p))
      .map((p) => `${p}:${cs.getPropertyValue(p)}`)
      .join(";");
    target.setAttribute("style", decl);
    target.removeAttribute("class");
  });
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone) + "\n";
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const preview = urlArg ? { url: urlArg, stop() {} } : await startPreview();
  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 2,
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    // the site has no favicon; its 404 would count as a console error
    await page.route("**/favicon.ico", (route) => route.fulfill({ status: 204 }));
    page.on("console", (msg) => {
      if (msg.type() === "error") fail(`console error: ${msg.text()}`);
    });
    page.on("pageerror", (err) => fail(`page error: ${err.message}`));

    await page.goto(preview.url, { waitUntil: "load", timeout: TIMEOUT });
    await page.evaluate(() => document.fonts.ready);

    for (const { n, name } of SLIDES) {
      const sel = `#slide-${n}`;
      const base = join(OUT, `${String(n).padStart(2, "0")}_${name}`);
      try {
        await page.waitForSelector(`${sel}[data-ready="true"] > svg`, { timeout: TIMEOUT });
      } catch {
        fail(`${sel}: missing or not ready`);
        continue;
      }
      const marks = await page.$$eval(`${sel} svg path, ${sel} svg text`, (els) => els.length);
      if (marks === 0) {
        fail(`${sel}: empty`);
        continue;
      }
      await page.evaluate(() => document.fonts.ready);
      const png = await page.locator(sel).screenshot({ animations: "disabled" });
      await writeRetry(`${base}.png`, png);
      await writeRetry(`${base}.svg`, await page.evaluate(serialiseSvg, `${sel} > svg`));
      console.log(`wrote ${base}.png, .svg (${marks} marks)`);
    }
  } finally {
    await browser.close();
    preview.stop();
  }
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
