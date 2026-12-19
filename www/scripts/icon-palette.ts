#!/usr/bin/env node
/**
 * The plot-icon palette: every mode and SOLO / HIGHLIGHT icon (`src/series-icons.ts`, the shapes the app draws), in
 * mock toolbars and at 4×, in dark and light, monochrome and colored, as one HTML page (published as an artifact, to
 * iterate on the icons).
 *
 * Usage: node scripts/icon-palette.ts > ../tmp/icon-palette/index.html
 */
import { ICON_COLORS, type IconMode, type IconSeries, type IconShow, iconShapes, iconSvg } from "../src/series-icons.ts"

const MODES: { mode: IconMode, label: string }[] = [
  { mode: "stack", label: "Stacked bars" },
  { mode: "group", label: "Grouped bars" },
  { mode: "lines", label: "Lines" },
]
const SHOWS: { show: IconShow, label: string }[] = [
  { show: "all", label: "Mode" },
  { show: "solo", label: "Solo" },
  { show: "highlight", label: "Highlight" },
]
type Ink = "mono" | "color"
const fill = (ink: Ink) => (s: IconSeries) => ink === "mono" ? "currentColor" : ICON_COLORS[s]
const icon = (mode: IconMode, show: IconShow, ink: Ink, scale = 1) => iconSvg(iconShapes(mode, show), fill(ink), scale)

const button = (svg: string, on: boolean, title: string) => `<span class="tb${on ? " on" : ""}" aria-label="${title}">${svg}</span>`
const group = (buttons: string[]) => `<span class="tg">${buttons.join("")}</span>`

/** A plot's controls row in `mode`: its mode toggle, then SOLO / HIGHLIGHT as a pair or as one toggle. */
function toolbar(mode: IconMode, ink: Ink, legend: "pair" | "toggle", highlight: boolean): string {
  const modes = group(MODES.map(m => button(icon(m.mode, "all", ink), m.mode === mode, m.label)))
  const legendCtl = legend === "pair"
    ? group([button(icon(mode, "solo", ink), !highlight, "Solo"), button(icon(mode, "highlight", ink), highlight, "Highlight")])
    : group([button(icon(mode, "highlight", ink), highlight, highlight ? "Highlight on (fade others)" : "Highlight off (solo: hide others)")])
  return `<div class="bar">${modes}${legendCtl}</div>`
}

const VARIANTS: { key: string, name: string, ink: Ink, legend: "pair" | "toggle" }[] = [
  { key: "A", name: "Pair, monochrome", ink: "mono", legend: "pair" },
  { key: "B", name: "Pair, colored", ink: "color", legend: "pair" },
  { key: "C", name: "One toggle, monochrome", ink: "mono", legend: "toggle" },
  { key: "D", name: "One toggle, colored", ink: "color", legend: "toggle" },
]

function toolbars(): string {
  return VARIANTS.map(({ key, name, ink, legend }) => `
    <section class="variant">
      <h3><b>${key}</b> ${name}</h3>
      ${["dark", "light"].map(theme => `
        <div class="panel ${theme}">
          ${MODES.map(({ mode, label }) => `
            <div class="row"><span class="lbl">${label}</span>
              ${toolbar(mode, ink, legend, false)}${toolbar(mode, ink, legend, true)}
            </div>`).join("")}
        </div>`).join("")}
    </section>`).join("")
}

function sheet(): string {
  return ["dark", "light"].map(theme => `
    <div class="panel ${theme} sheet">
      <table>
        <tr><th></th>${(["mono", "color"] as Ink[]).flatMap(ink => SHOWS.map(({ label }) => `<th>${label}<small>${ink === "mono" ? "mono" : "colored"}</small></th>`)).join("")}</tr>
        ${MODES.map(({ mode, label }) => `
          <tr><th>${label}</th>${(["mono", "color"] as Ink[]).flatMap(ink => SHOWS.map(({ show }) => `<td>${icon(mode, show, ink, 4)}<div class="one">${icon(mode, show, ink)}</div></td>`)).join("")}</tr>`).join("")}
      </table>
    </div>`).join("")
}

// The icons as of 35f22a6, for comparison.
const OLD_SVG = (body: string) => `<svg width="18" height="14" viewBox="0 0 18 14" aria-hidden="true">${body}</svg>`
const oldRows = (rows: [number, number][]) => `<g stroke="currentColor" stroke-linecap="round">${rows.map(([y, o]) =>
  `<g opacity="${o}"><line x1="1.5" y1="${y}" x2="5.5" y2="${y}" stroke-width="2.6"/><line x1="8.5" y1="${y}" x2="16.5" y2="${y}" stroke-width="1.4"/></g>`).join("")}</g>`
const OLD = {
  stack: OLD_SVG(`<g fill="currentColor">${[[1, 7, 4], [7, 4, 6], [13, 6, 3]].map(([x, lo, hi]) => `<rect x="${x}" y="${14 - lo}" width="4" height="${lo}"/><rect x="${x}" y="${14 - lo - hi - 1}" width="4" height="${hi}" opacity="0.5"/>`).join("")}</g>`),
  lines: OLD_SVG(`<polyline points="1,11 5,6 9,8 13,3 17,5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/><polyline points="1,13 5,10 9,11 13,8 17,9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" opacity="0.5"/>`),
  solo: OLD_SVG(oldRows([[7, 1]])),
  highlight: OLD_SVG(oldRows([[2.5, 0.3], [7, 1], [11.5, 0.3]])),
}
const before = () => ["dark", "light"].map(theme => `
  <div class="panel ${theme}"><div class="row"><span class="lbl">Before</span>
    <div class="bar">${group([button(OLD.stack, true, "Stacked bars"), button(OLD.lines, false, "Lines")])}${group([button(OLD.solo, true, "Solo"), button(OLD.highlight, false, "Highlight")])}</div>
  </div></div>`).join("")

process.stdout.write(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>PATH plot icons</title>
<meta name="claude:search" content="A palette of small toolbar icons for a ridership plot: mode icons (stacked bars, grouped bars, lines) and solo / highlight icons drawn for each mode. Shows each in mock toggle-button toolbars and enlarged 4x, on dark and light backgrounds, monochrome and colored. Used to compare icon variants side by side.">
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&display=swap" rel="stylesheet">
<style>
:root{color-scheme:light dark;--bg:light-dark(#f4f4f8,#12121f);--ink:light-dark(#1a1a2e,#e4e4e4);--mute:light-dark(#555,#aaa);--accent:#7b83ff}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 Roboto,system-ui,sans-serif;overflow-x:clip}
main{max-width:1240px;margin:0 auto;padding:24px 16px 64px}
h1{font-size:40px;line-height:1.05;margin:0 0 8px;color:var(--accent)}
h2{font-size:24px;margin:40px 0 4px}
h3{font-size:16px;font-weight:500;margin:0 0 8px}h3 b{color:var(--accent);margin-right:6px}
p{max-width:70ch;margin:4px 0 12px;color:var(--mute)}
code{font-size:14px}
.variants{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,520px),1fr));gap:20px}
.variant{display:grid;gap:8px}
.panel{border-radius:8px;padding:12px 14px;display:grid;gap:10px}
.dark{background:#1a1a2e;color:#e4e4e4}.light{background:#fff;color:#212529;box-shadow:0 0 0 1px #0002}
.row{display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px}
.lbl{width:100px;font-size:13px;opacity:.75}
.bar{display:flex;gap:6px}
.tg{display:inline-flex}
.tb{display:inline-flex;align-items:center;justify-content:center;padding:3px 6px;border:1px solid;margin-left:-1px;cursor:default}
.tg .tb:first-child{border-radius:4px 0 0 4px;margin-left:0}.tg .tb:last-child{border-radius:0 4px 4px 0}.tg .tb:only-child{border-radius:4px}
.dark .tb{background:#2a2a3e;color:#aaa;border-color:#555}.dark .tb.on{background:#3a3a5a;color:#e4e4e4}
.light .tb{background:#fff;color:rgba(0,0,0,.54);border-color:rgba(0,0,0,.12)}.light .tb.on{background:rgba(0,0,0,.08);color:rgba(0,0,0,.87)}
.tb:not(.on) svg{opacity:.75}
.sheets{display:grid;gap:20px}
.sheet{overflow-x:auto}
table{border-collapse:collapse}
th{font-size:13px;font-weight:500;text-align:left;padding:4px 8px;vertical-align:bottom;white-space:nowrap}
th small{display:block;opacity:.6;font-weight:400}
td{padding:6px 8px;text-align:center}
.one{margin-top:4px}
</style></head><body><main>
<h1>PATH plot icons</h1>
<p>Each plot's mode icons, and SOLO / HIGHLIGHT drawn for the plot's current mode: SOLO shows the clicked series alone, HIGHLIGHT shows it with the others faded. Every toolbar appears twice, once with SOLO selected and once with HIGHLIGHT. Generated from <code>www/src/series-icons.ts</code> by <code>www/scripts/icon-palette.ts</code>.</p>
<h2>In the toolbar</h2>
<p>Actual size (20×16), on the app's button styles. A and B keep two buttons; C and D are one toggle, off for SOLO and on for HIGHLIGHT.</p>
<div class="variants">${toolbars()}</div>
<h2>Icon sheet</h2>
<p>At 4×, with actual size underneath.</p>
<div class="sheets">${sheet()}</div>
<h2>Before</h2>
<p>The icons as of <code>35f22a6</code>.</p>
<div class="variants">${before()}</div>
</main></body></html>
`)
