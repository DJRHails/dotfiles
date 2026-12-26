// Cuts a finished silhouette into shards of glass, along cracks that follow its form.

import { construct, resolveCurves } from "./construct.js";
import { add, distance, intersect, line, normal, offset, dot, scale, subtract, sweepAngle } from "./geometry.js";

/** Point a share of the way along a segment, following its arc. */
function pointAt({ curve, sweep, from, to }, share) {
  if (!curve) return add(from, scale(subtract(to, from), share));
  const angle = sweepAngle(curve, from, to, sweep) * share * (sweep ? 1 : -1);
  const [x, y] = subtract(from, curve.c);
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return add(curve.c, [x * cos - y * sin, x * sin + y * cos]);
}

/** Positive on the left of a line's normal, or outside a circle. */
const side = (edge, point) =>
  edge.type === "circle" ? distance(point, edge.c) - edge.r : dot(subtract(point, edge.from), normal(edge));

/** Corners of the outline that lie exactly on a crack's edge: the notches it runs from. */
const notches = (outline, edge, own) => outline.flatMap((segment, at) => {
  const passes = Math.abs(side(edge, segment.from)) < 1e-6;
  const inRun = own && segment.name === own && outline.at(at - 1).name === own;
  return passes && !inRun ? [{ at, share: 0, point: segment.from }] : [];
});

/** Where a crack's edge meets the outline: which segment, how far along it, and the point. */
function crossings(outline, edge, own) {
  const corners = notches(outline, edge, own);
  const crossed = outline.flatMap((segment, at) => {
    if (own && segment.name === own) return [];
    const { curve, sweep, from, to } = segment;
    const chord = curve ?? line(from, to);
    const whole = curve ? sweepAngle(curve, from, to, sweep) : distance(from, to);
    const along = (point) => (curve ? sweepAngle(curve, from, point, sweep) : dot(subtract(point, from), chord.along));
    return intersect(chord, edge)
      .map((point) => ({ at, point, share: along(point) / whole }))
      .filter(({ share }) => share > 1e-9 && share < 1 - 1e-9);
  });
  return [...corners, ...crossed.filter(({ point }) => corners.every((corner) => distance(corner.point, point) > 0.01))];
}

const nearest = (list, point) =>
  list.reduce((best, each) => (best && distance(best.point, point) <= distance(each.point, point) ? best : each), null);

/** Where a crack's edge enters and leaves the shard, in order along the edge. */
function ends(outline, { edge, name, own, span }, near) {
  const found = crossings(outline, edge, own);
  if (span) {
    const [enter, leave] = span.map((point) => nearest(found, point));
    if (enter && enter !== leave) return [enter, leave];
  } else {
    const round = (point) => (edge.type === "circle" ? sweepAngle(edge, near, point, 1) : dot(subtract(point, near), edge.along));
    const sorted = found.map((each) => ({ ...each, travel: round(each.point) })).sort((a, b) => a.travel - b.travel);
    const after = Math.max(0, sorted.findIndex((each) => each.travel > 0));
    if (sorted.length > 1) return [sorted.at(after - 1), sorted[after]];
  }
  throw new Error(`crack "${name}" does not cross the shard near ${near.map(Math.round)}`);
}

/** The part of the outline from one crossing forward to another, closed along the crack. */
function walk(outline, start, stop, closing) {
  const pieces = [];
  for (let i = start.at, first = true; ; i = (i + 1) % outline.length, first = false) {
    const segment = outline[i];
    const last = i === stop.at && (!first || stop.share > start.share);
    pieces.push({ ...segment, from: first ? start.point : segment.from, to: last ? stop.point : segment.to });
    if (last) return [...pieces.filter((piece) => distance(piece.from, piece.to) > 1e-6), { ...closing, from: stop.point, to: start.point }];
  }
}

/**
 * Beside a notch, a crack's edge can cross the outline twice within a few units. The part ends at
 * the crossing it reaches first; carrying on to the other would leave a spur across the seam.
 */
function withoutSpurs(outline, { edge, name, own, reach }, [start, stop]) {
  const place = ({ at, share }) => (at + share - start.at - start.share + outline.length) % outline.length;
  const run = subtract(stop.point, start.point);
  const between = crossings(outline, edge, own)
    .filter((each) => place(each) > 1e-9 && place(each) < place(stop) - 1e-9)
    .filter(({ point }) => dot(subtract(point, start.point), run) > 0 && dot(subtract(stop.point, point), run) > 0)
    .sort((a, b) => place(a) - place(b));
  const [early, late] = [start, stop].map((end) => between.filter(({ point }) => distance(point, end.point) < reach));
  if (between.some((each) => !early.includes(each) && !late.includes(each))) {
    throw new Error(`crack "${name}" leaves the shard between its landmarks`);
  }
  return [early.at(-1) ?? start, late[0] ?? stop];
}

/** The part of a shard on one side of a crack's edge. */
function clip(outline, crackEdge, near) {
  const { edge, keep } = crackEdge;
  const name = crackEdge.own ?? crackEdge.name;
  const [enter, leave] = ends(outline, crackEdge, near);
  const closing = (sweep) => ({ name, curve: edge.type === "circle" ? edge : null, sweep });
  const forward = walk(outline, enter, leave, closing(0));
  const backward = walk(outline, leave, enter, closing(1));
  const beside = nudge(edge, pointAt(forward.at(-1), 0.5), keep);
  const onward = contains(forward, beside);
  if (!crackEdge.span) return onward ? forward : backward;
  return walk(outline, ...withoutSpurs(outline, crackEdge, onward ? [enter, leave] : [leave, enter]), closing(onward ? 0 : 1));
}

const sampled = (outline) =>
  outline.flatMap((segment) => Array.from({ length: 12 }, (_, i) => pointAt(segment, i / 12)));

function contains(outline, [x, y]) {
  const points = sampled(outline);
  return points.reduce((odd, [ax, ay], i) => {
    const [bx, by] = points[(i + 1) % points.length];
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd;
  }, false);
}

const written = (outline) => outline.map(({ name, curve, sweep, to }) =>
  [curve ? `${sweep ? "+" : "-"}${name}` : name ?? "line", to.map((v) => Math.round(v * 1000) / 1000)]);

/** Rounded corners become named circles, because a shard's outline can only follow named curves. */
function silhouettes(mark, curves) {
  let rounds = 0;
  return construct(mark).shapes.map((shape) => {
    const [outer, ...holes] = shape.outlines.map(({ segments }) => segments.map((segment) => {
      if (segment.name || !segment.curve) return segment;
      do rounds += 1; while (`round${rounds}` in curves);
      const name = `round${rounds}`;
      curves[name] = { centre: segment.curve.c, r: segment.curve.r };
      return { ...segment, name };
    }));
    return { outer, holes };
  });
}

const crackEdge = (name, keep, edge, more) => ({ name: `${name}${keep > 0 ? "Outer" : "Inner"}`, keep, edge, ...more });

/** True when the hole lies wholly in this part, clear of the crack. */
const holds = (outer, { edge, keep }, hole) => {
  const points = sampled(hole);
  const inside = points.map((point) => contains(outer, point));
  return inside.includes(true) && points.every((point, i) => inside[i] || side(edge, point) * keep > 0);
};

/** A point moved off a curve: out from a circle, or along a line's normal. */
const nudge = (curve, point, by) =>
  add(point, scale(curve.type === "circle" ? scale(subtract(point, curve.c), 1 / curve.r) : normal(curve), by));

/**
 * A crack that carries on one of the mark's curves. If this shard's outline uses that curve, it
 * stays unbroken on one side of the crack, and the whole seam comes out of the other side.
 */
function carriedOn(name, along, outline, curves, seam) {
  const middle = resolveCurves(curves)[along];
  if (!middle) throw new Error(`crack "${name}" follows unknown curve "${along}"`);
  const drawn = outline.find((segment) => segment.name === along);
  const solid = drawn && (contains(outline, nudge(middle, pointAt(drawn, 0.5), 1)) ? 1 : -1);
  return [1, -1].map((keep) => {
    if (keep === solid) return crackEdge(name, keep, middle, { own: along });
    return crackEdge(name, keep, offset(middle, keep * (solid ? seam : seam / 2)));
  });
}

/**
 * A straight crack between two landmarks. A landmark near a corner of the outline moves onto it.
 * Beside a notch only one side of the crack can meet the outline, so there the other side starts at
 * the corner itself and the seam lies wholly on the first.
 */
function between(name, landmarks, outline, seam) {
  const corners = outline.map(({ from }) => ({ point: from }));
  const span = landmarks.map((point) => {
    const corner = nearest(corners, point).point;
    return distance(corner, point) < 1.5 * seam ? corner : point;
  });
  const middle = line(...span);
  const meets = (keep) => span.map((point) => {
    const hit = nearest(crossings(outline, offset(middle, (keep * seam) / 2)), point);
    return hit !== null && distance(hit.point, point) < 3 * seam;
  });
  const [outer, inner] = [meets(1), meets(-1)];
  const shift = (keep) => span.map((point, i) => {
    const [mine, other] = keep > 0 ? [outer[i], inner[i]] : [inner[i], outer[i]];
    return nudge(middle, point, keep * (mine === other ? seam / 2 : mine ? seam : 0));
  });
  return [1, -1].map((keep) => crackEdge(name, keep, line(...shift(keep)), { span: shift(keep), reach: 3 * seam }));
}

/** Shards take their name and tone from the one plane whose point lies in them. */
function planeOf(shard, planes) {
  const names = Object.keys(planes).filter((name) => contains(shard.outer, planes[name].at));
  if (names.length === 1) return names[0];
  const where = shard.outer[0].from.map(Math.round);
  throw new Error(names.length ? `one shard holds ${names.join(" and ")}: a crack is missing` : `the shard near ${where} has no plane`);
}

/**
 * Cuts the mark's shapes into shards, a constant `seam` apart. A crack is one of
 * - `{ between: [p, q] }`: straight between two landmarks, such as an armpit and the withers;
 * - `{ along: "haunch", near: p }`: one of the mark's own circles or lines, carried on inward past `p`.
 * It cuts only the shard it passes through there, so it stops at the outline or at an earlier crack.
 * A crack that runs through a hole, or out of its shard and back, is refused.
 * `planes` names every shard: `{ shoulder: { at: [x, y], tone: 0.7 } }`.
 */
export function shatter(mark, { cracks, seam, planes }) {
  const curves = { ...mark.curves };
  let shards = silhouettes(mark, curves);
  for (const [name, crack] of Object.entries(cracks)) {
    const near = crack.near ?? scale(add(...crack.between), 0.5);
    const index = shards.findIndex((shard) => contains(shard.outer, near));
    if (index < 0) throw new Error(`crack "${name}" does not pass through a shard at ${near}`);
    const { outer: outline, holes } = shards[index];
    const edges = crack.along
      ? carriedOn(name, crack.along, outline, curves, seam)
      : between(name, crack.between, outline, seam);
    const parts = edges.map((each) => {
      const outer = clip(outline, each, near);
      const { from, to } = outer.at(-1);
      const { edge, own } = each;
      if (!own && each.name in curves) throw new Error(`crack "${name}" needs another name: the mark has a curve "${each.name}"`);
      if (!own) curves[each.name] = edge.type === "circle" ? { centre: edge.c, r: edge.r } : { from, to };
      return { outer, holes: holes.filter((hole) => holds(outer, each, hole)) };
    });
    if (parts[0].holes.length + parts[1].holes.length !== holes.length) throw new Error(`crack "${name}" runs through a hole`);
    shards = shards.toSpliced(index, 1, ...parts);
  }
  const shapes = shards.map((shard) => {
    const name = planeOf(shard, planes);
    const holes = shard.holes.length ? { holes: shard.holes.map(written) } : {};
    return { name, tone: planes[name].tone, outline: written(shard.outer), ...holes };
  });
  return { ...mark, curves, shapes };
}
