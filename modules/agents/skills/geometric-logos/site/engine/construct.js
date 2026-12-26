// Turns a mark (named curves plus outlines that walk along them) into exact SVG paths.
//
// An outline is a list of edges [curve, node, options?]. "+name" follows a circle clockwise
// on screen, "-name" anticlockwise, "name" follows a named line, and "line" is a plain
// straight segment. The node says roughly where the edge ends. The engine moves it to the
// exact intersection with the next edge's curve, so nodes only need to be near enough to
// pick the right crossing.

import * as geo from "./geometry.js";

const TWO_PI = 2 * Math.PI;

function lookup(curves, name, user) {
  const curve = curves[name];
  if (!curve) throw new Error(`${user} refers to unknown curve "${name}" (define it earlier)`);
  return curve;
}

const pick = (options, near, describe) => {
  if (!options.length) throw new Error(`${describe}: no such curve exists`);
  const middle = (curve) => (curve.type === "circle" ? curve.c : geo.midpoint(curve.from, curve.to));
  return options.reduce((best, option) =>
    geo.distance(middle(option), near) < geo.distance(middle(best), near) ? option : best);
};

/** Resolve one curve definition. Earlier curves may be referred to by name. */
export function resolveCurve(name, definition, curves) {
  const d = definition;
  const on = (ref) => (Array.isArray(ref) ? geo.circle(ref, 0) : lookup(curves, ref, `curve "${name}"`));
  if (d.centre) return geo.circle(d.centre, d.r);
  if (d.concentric) {
    const base = on(d.concentric);
    return geo.circle(base.c, d.r ?? base.r + d.grow);
  }
  if (d.tangentTo && d.r) {
    const [a, b] = d.tangentTo.map(on);
    return pick(geo.tangentCircles(a, b, d.r), d.near, `curve "${name}"`);
  }
  if (d.tangentTo) {
    const [a, b] = d.tangentTo.map(on);
    return pick(geo.tangentLines(a, b), d.near, `curve "${name}"`);
  }
  if (d.through) {
    const [p, q] = d.through.map((point) => geo.circle(point, d.r));
    return pick(geo.intersect(p, q).map((c) => geo.circle(c, d.r)), d.near, `curve "${name}"`);
  }
  if (d.parallel) return geo.offset(on(d.parallel), d.by);
  if (d.from) return geo.line(d.from, d.to);
  throw new Error(`curve "${name}" has no recognised definition: ${JSON.stringify(d)}`);
}

/** A missing or misspelt size resolves to NaN, which would otherwise reach the path unnoticed. */
function requireDrawable(name, definition, curve) {
  const numbers = curve.type === "circle" ? [...curve.c, curve.r] : [...curve.from, ...curve.to];
  if (numbers.every(Number.isFinite) && !(curve.r <= 0)) return curve;
  throw new Error(`curve "${name}" has no usable size or position: ${JSON.stringify(definition)}`);
}

export function resolveCurves(definitions) {
  const curves = {};
  for (const [name, definition] of Object.entries(definitions)) {
    curves[name] = requireDrawable(name, definition, resolveCurve(name, definition, curves));
  }
  return curves;
}

function parseEdge([ref, node, options = {}], curves, shape) {
  if (ref === "line") return { ref, node, options, curve: null, sweep: 0 };
  const name = ref.replace(/^[+-]/, "");
  const curve = lookup(curves, name, `shape "${shape}"`);
  if (curve.type === "circle" && name === ref) {
    throw new Error(`shape "${shape}": circle "${name}" needs a direction, "+${name}" or "-${name}"`);
  }
  return { ref, name, node, options, curve, sweep: ref[0] === "+" ? 1 : 0 };
}

/** Exact node between two consecutive edges, plus how far apart the curves are there. */
function meet(before, after, hint) {
  const [a, b] = [before.curve, after?.curve];
  if (!a && !b) return { point: hint, gap: 0 };
  if (!a || !b || a === b) return { point: geo.project(a ?? b, hint), gap: 0 };
  const crossing = geo.nearestOf(geo.intersect(a, b), hint);
  if (crossing) return { point: crossing, gap: 0 };
  // The curves miss each other: walk to their closest approach and join half-way.
  let point = hint;
  for (let i = 0; i < 60; i++) point = geo.project(a, geo.project(b, point));
  const across = geo.project(b, point);
  return { point: geo.midpoint(point, across), gap: geo.distance(point, across) };
}

/** Replace a corner by an arc of radius r tangent to both edges. */
function fillet(before, after, corner, r, start, end) {
  const a = before.curve ?? geo.line(start, corner);
  const b = after.curve ?? geo.line(corner, end);
  const onward = geo.subtract(geo.scale(corner, 2), start);
  const arriving = geo.heading(a, corner, before.sweep, onward);
  const leaving = geo.heading(b, corner, after.sweep, end);
  const sweep = geo.cross(arriving, leaving) > 0 ? 1 : 0;
  let best = null;
  for (const round of geo.tangentCircles(a, b, r)) {
    const [from, to] = [geo.project(a, round.c), geo.project(b, round.c)];
    const inward = geo.dot(geo.heading(round, from, sweep), geo.heading(a, from, before.sweep, geo.add(from, arriving)));
    const outward = geo.dot(geo.heading(round, to, sweep), geo.heading(b, to, after.sweep, geo.add(to, leaving)));
    if (inward < 0.999 || outward < 0.999) continue;
    const reach = geo.distance(round.c, corner);
    if (!best || reach < best.reach) best = { circle: round, from, to, sweep, reach };
  }
  if (!best) throw new Error(`no fillet of radius ${r} fits the corner near ${corner.map((v) => v.toFixed(1))}`);
  return best;
}

function segment(curve, name, sweep, from, to) {
  const isArc = curve?.type === "circle";
  const angle = isArc ? geo.sweepAngle(curve, from, to, sweep) : 0;
  return { name, curve: isArc ? curve : null, sweep, from, to, large: angle > Math.PI ? 1 : 0 };
}

/** True when rounding both ends of an edge has eaten past its whole length. */
function reversed({ curve, sweep }, [start, end], [from, to]) {
  if (curve?.type !== "circle") return geo.dot(geo.subtract(to, from), geo.subtract(end, start)) < -1e-9;
  return geo.sweepAngle(curve, from, to, sweep) > geo.sweepAngle(curve, start, end, sweep) + 1e-6;
}

function walk(shape, edges, open, start) {
  if (!open && edges.length === 1) {
    throw new Error(`shape "${shape}": one edge cannot close; for a whole circle use just its name`);
  }
  const warnings = [];
  let worst = 0;
  const count = edges.length;
  const nodes = edges.map((edge, i) => {
    const next = open && i === count - 1 ? null : edges[(i + 1) % count];
    const { point, gap } = meet(edge, next, edge.node);
    worst = Math.max(worst, gap);
    if (gap > 0.6) warnings.push(`${shape}: ${edge.ref} and ${next.ref} miss each other by ${gap.toFixed(1)}`);
    return point;
  });
  const first = open ? (edges[0].curve ? geo.project(edges[0].curve, start) : start) : nodes[count - 1];
  const before = (i) => (i === 0 ? first : nodes[i - 1]);
  const rounds = edges.map((edge, i) => {
    if (!edge.options.round) return null;
    const next = edges[(i + 1) % count];
    return fillet(edge, next, nodes[i], edge.options.round, before(i), nodes[(i + 1) % count]);
  });
  const segments = [];
  edges.forEach((edge, i) => {
    const previous = i === 0 && open ? null : rounds[(i - 1 + count) % count];
    const [from, to] = [previous?.to ?? before(i), rounds[i]?.from ?? nodes[i]];
    if ((previous || rounds[i]) && reversed(edge, [before(i), nodes[i]], [from, to])) {
      throw new Error(`shape "${shape}": rounding is longer than edge ${i + 1} ("${edge.ref}"), use a smaller radius`);
    }
    segments.push(segment(edge.curve, edge.name ?? null, edge.sweep, from, to));
    if (rounds[i]) {
      const { circle, sweep } = rounds[i];
      segments.push({ ...segment(circle, null, sweep, rounds[i].from, rounds[i].to), fillet: true });
    }
  });
  const shown = nodes.flatMap((node, i) => (rounds[i] ? [rounds[i].from, rounds[i].to] : [node]));
  return { segments, nodes: open ? [first, ...shown] : shown, hints: nodes, warnings, gap: worst };
}

const number = (v) => String(Math.round(v * 1000) / 1000);
const pair = (p) => `${number(p[0])} ${number(p[1])}`;

function pathData(segments, open) {
  const steps = segments.map(({ curve, sweep, large, to }) =>
    curve ? `A${number(curve.r)} ${number(curve.r)} 0 ${large} ${sweep} ${pair(to)}` : `L${pair(to)}`);
  return `M${pair(segments[0].from)}${steps.join("")}${open ? "" : "Z"}`;
}

function fullCircle(name, curve) {
  const [left, right] = [geo.add(curve.c, [-curve.r, 0]), geo.add(curve.c, [curve.r, 0])];
  const half = (from, to) => ({ name, curve, sweep: 1, from, to, large: 0 });
  return { segments: [half(left, right), half(right, left)], nodes: [], hints: null, warnings: [], gap: 0 };
}

function traceOutline(shape, outline, curves, { open = false, start } = {}) {
  const traced = typeof outline === "string"
    ? fullCircle(outline, lookup(curves, outline, `shape "${shape}"`))
    : walk(shape, outline.map((edge) => parseEdge(edge, curves, shape)), open, start);
  return { ...traced, d: pathData(traced.segments, open) };
}

/** Resolve a whole mark into curves and path data. Pure: the mark is not modified. */
export function construct(mark) {
  const curves = resolveCurves(mark.curves);
  const shapes = mark.shapes.map((shape) => {
    const outlines = [shape.outline, ...(shape.holes ?? [])];
    const traced = outlines.map((outline) => traceOutline(shape.name, outline, curves, shape));
    return {
      name: shape.name,
      lettering: shape.lettering ?? false,
      stroke: shape.stroke ?? 0,
      tone: shape.tone ?? 1,
      cap: shape.cap ?? "round",
      d: traced.map((t) => t.d).join(""),
      outlines: traced,
    };
  });
  const outlines = shapes.flatMap((shape) => shape.outlines);
  const used = new Set(outlines.flatMap((o) => o.segments.map((s) => s.name)).filter(Boolean));
  return {
    curves,
    shapes,
    used,
    segments: outlines.flatMap((o) => o.segments),
    nodes: shapes.filter((s) => !s.lettering).flatMap((s) => s.outlines.flatMap((o) => o.nodes)),
    worstGap: Math.max(0, ...outlines.map((o) => o.gap)),
    warnings: outlines.flatMap((o) => o.warnings),
  };
}

/** Rotate a curve definition or an outline by `degrees` about `centre`. */
export function rotated(points, degrees, centre) {
  const [sin, cos] = [Math.sin((degrees * TWO_PI) / 360), Math.cos((degrees * TWO_PI) / 360)];
  const turn = ([x, y]) => {
    const [dx, dy] = [x - centre[0], y - centre[1]];
    return [centre[0] + dx * cos - dy * sin, centre[1] + dx * sin + dy * cos];
  };
  return Array.isArray(points[0]) ? points.map(turn) : turn(points);
}
