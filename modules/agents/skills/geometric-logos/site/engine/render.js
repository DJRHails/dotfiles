// Draws a constructed mark as an SVG string. Shared by the site, the CLI and exports.

import { construct } from "./construct.js";
import { add, scale } from "./geometry.js";

const n = (v) => String(Math.round(v * 100) / 100);

/** Guide lines run past the artwork, as they would on a drafting sheet. */
export function guideElement(name, curve, view, attributes = "") {
  if (curve.type === "circle") {
    return `<circle data-curve="${name}" cx="${n(curve.c[0])}" cy="${n(curve.c[1])}" r="${n(curve.r)}"${attributes}/>`;
  }
  const overrun = curve.extend === false ? 0 : Math.max(view[2], view[3]) * 0.08;
  const a = add(curve.from, scale(curve.along, -overrun));
  const b = add(curve.to, scale(curve.along, overrun));
  return `<line data-curve="${name}" x1="${n(a[0])}" y1="${n(a[1])}" x2="${n(b[0])}" y2="${n(b[1])}"${attributes}/>`;
}

export function shapeElement(shape, ink) {
  if (shape.stroke) {
    return `<path data-shape="${shape.name}" d="${shape.d}" fill="none" stroke="${ink}" stroke-width="${shape.stroke}" stroke-linecap="${shape.cap}" stroke-linejoin="${shape.cap === "round" ? "round" : "miter"}"/>`;
  }
  return `<path data-shape="${shape.name}" d="${shape.d}" fill="${ink}" fill-rule="evenodd"/>`;
}

/**
 * Options: ink (bool), guides (bool), nodes (bool), paper (bool).
 * scripts/compare.py drops the class="construction" groups, so they never score as ink.
 */
export function renderSvg(mark, options = {}) {
  const { ink = true, guides = false, nodes = false, paper = true } = options;
  const built = construct(mark);
  const [x, y, w, h] = mark.view;
  const hair = Math.max(w, h) / 500;
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${mark.view.join(" ")}" role="img" aria-label="${mark.title}">`];
  if (paper) parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${mark.theme.paper}"/>`);
  if (ink) parts.push(...built.shapes.map((shape) => shapeElement(shape, mark.theme.ink)));
  if (guides) {
    const lines = Object.entries(built.curves).map(([name, curve]) => guideElement(name, curve, mark.view));
    parts.push(`<g class="construction" fill="none" stroke="${mark.theme.guide}" stroke-width="${n(hair)}">${lines.join("")}</g>`);
  }
  if (nodes) {
    const dots = built.nodes.map(([cx, cy]) => `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(hair * 2)}"/>`);
    parts.push(`<g class="construction" fill="${mark.theme.paper}" stroke="${mark.theme.guide}" stroke-width="${n(hair)}">${dots.join("")}</g>`);
  }
  return `${parts.join("")}</svg>`;
}
