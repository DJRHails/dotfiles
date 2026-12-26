// Draws a constructed mark as an SVG string. Shared by the site, the CLI and exports.

import { construct } from "./construct.js";
import { add, heading, line, scale } from "./geometry.js";

/** Line weights are in hairlines: 1/500 of the longer side of the view. */
export const LINE_WEIGHT = 3;
export const hairline = ([, , w, h]) => Math.max(w, h) / 500;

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

function strokeElement(shape, colour, width) {
  return `<path data-shape="${shape.name}" d="${shape.d}" fill="none" stroke="${colour}" stroke-width="${n(width)}" stroke-linecap="${shape.cap}" stroke-linejoin="${shape.cap === "round" ? "round" : "miter"}"/>`;
}

function filledElement(shape, ink) {
  const drawn = shape.stroke
    ? strokeElement(shape, ink, shape.stroke)
    : `<path data-shape="${shape.name}" d="${shape.d}" fill="${ink}" fill-rule="evenodd"/>`;
  return shape.tone === 1 ? drawn : `<g opacity="${shape.tone}">${drawn}</g>`;
}

/** Short extensions past the square ends of a stroke, so its outline closes there. */
function endCaps(shape, width) {
  if (shape.cap === "round") return "";
  const { segments } = shape.outlines[0];
  const [first, last] = [segments[0], segments.at(-1)];
  const along = ({ curve, from, to, sweep }, at) =>
    curve ? heading(curve, at, sweep) : line(from, to).along;
  const cap = (at, direction) => {
    const end = add(at, scale(direction, width));
    return `<path d="M${n(at[0])} ${n(at[1])}L${n(end[0])} ${n(end[1])}" stroke="#fff" stroke-width="${n(shape.stroke + width)}"/>`;
  };
  return cap(first.from, scale(along(first, first.from), -1)) + cap(last.to, along(last, last.to));
}

/** Outlines strokes as one silhouette: a wider copy with a narrower copy masked out of it. */
function bandElements(bands, ink, width, mark) {
  const id = `bands-${mark.id}`;
  const [x, y, w, h] = mark.view;
  const area = `x="${x - w / 2}" y="${y - h / 2}" width="${w * 2}" height="${h * 2}"`;
  const outer = bands.map((shape) => strokeElement(shape, "#fff", shape.stroke + width) + endCaps(shape, width));
  const inner = bands.map((shape) => strokeElement(shape, "#000", Math.max(0, shape.stroke - width)));
  return `<mask id="${id}" maskUnits="userSpaceOnUse" ${area}>${outer.join("")}${inner.join("")}</mask>`
    + `<rect ${area} fill="${ink}" mask="url(#${id})"/>`;
}

/** The mark itself: solid, or traced as lines when `lineWeight` is above zero. */
export function inkElements(mark, built, ink, lineWeight = 0) {
  const shown = built.shapes.filter(({ tone }) => tone !== 0);
  if (!lineWeight) return shown.map((shape) => filledElement(shape, ink)).join("");
  const width = lineWeight * hairline(mark.view);
  const [bands, solids] = [true, false].map((band) => shown.filter((shape) => Boolean(shape.stroke) === band));
  const edges = solids.map((shape) => strokeElement(shape, ink, width)).join("");
  return edges + (bands.length ? bandElements(bands, ink, width, mark) : "");
}

/**
 * Options: ink, guides, nodes, paper (bools), and lineWeight (0 fills the mark, above 0 outlines it).
 * scripts/compare.py drops the class="construction" groups, so they never score as ink.
 */
export function renderSvg(mark, options = {}) {
  const { ink = true, guides = false, nodes = false, paper = true, lineWeight = 0 } = options;
  const built = construct(mark);
  const [x, y, w, h] = mark.view;
  const hair = hairline(mark.view);
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${mark.view.join(" ")}" role="img" aria-label="${mark.title}">`];
  if (paper) parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${mark.theme.paper}"/>`);
  if (ink) parts.push(inkElements(mark, built, mark.theme.ink, lineWeight));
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
