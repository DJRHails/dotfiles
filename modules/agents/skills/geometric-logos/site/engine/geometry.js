// Exact plane geometry on circles and lines. Points are [x, y] with y pointing down, as in SVG.

const EPSILON = 1e-9;

export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const subtract = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const scale = (a, k) => [a[0] * k, a[1] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const midpoint = (a, b) => scale(add(a, b), 0.5);

export const circle = (centre, r) => ({ type: "circle", c: centre, r });

export function line(from, to) {
  const length = distance(from, to);
  if (length < EPSILON) throw new Error(`a line needs two distinct points, got ${from} twice`);
  return { type: "line", from, to, along: scale(subtract(to, from), 1 / length) };
}

export const normal = (l) => [-l.along[1], l.along[0]];

export function nearestOf(points, hint) {
  let best = null;
  for (const point of points) {
    if (!best || distance(point, hint) < distance(best, hint)) best = point;
  }
  return best;
}

/** Closest point of a curve to `point`. */
export function project(curve, point) {
  if (curve.type === "line") {
    return add(curve.from, scale(curve.along, dot(subtract(point, curve.from), curve.along)));
  }
  const out = subtract(point, curve.c);
  const length = Math.hypot(...out);
  if (length < EPSILON) return add(curve.c, [curve.r, 0]);
  return add(curve.c, scale(out, curve.r / length));
}

function intersectLines(a, b) {
  const denominator = cross(a.along, b.along);
  if (Math.abs(denominator) < EPSILON) return [];
  const t = cross(subtract(b.from, a.from), b.along) / denominator;
  return [add(a.from, scale(a.along, t))];
}

function intersectLineCircle(l, c) {
  const foot = project(l, c.c);
  const squared = c.r ** 2 - distance(foot, c.c) ** 2;
  if (squared < -1e-6) return [];
  const half = Math.sqrt(Math.max(squared, 0));
  return [add(foot, scale(l.along, half)), add(foot, scale(l.along, -half))];
}

function intersectCircles(a, b) {
  const gap = distance(a.c, b.c);
  if (gap < EPSILON) return [];
  const t = (gap ** 2 + a.r ** 2 - b.r ** 2) / (2 * gap);
  const squared = a.r ** 2 - t ** 2;
  if (squared < -1e-6) return [];
  const towards = scale(subtract(b.c, a.c), 1 / gap);
  const foot = add(a.c, scale(towards, t));
  const half = Math.sqrt(Math.max(squared, 0));
  const across = [-towards[1], towards[0]];
  return [add(foot, scale(across, half)), add(foot, scale(across, -half))];
}

export function intersect(a, b) {
  if (a.type === "line" && b.type === "line") return intersectLines(a, b);
  if (a.type === "line") return intersectLineCircle(a, b);
  if (b.type === "line") return intersectLineCircle(b, a);
  return intersectCircles(a, b);
}

/** The curve moved sideways by `by`: a parallel line, or a concentric circle. */
export function offset(curve, by) {
  if (curve.type === "circle") return circle(curve.c, curve.r + by);
  const shift = scale(normal(curve), by);
  return line(add(curve.from, shift), add(curve.to, shift));
}

function offsetsForTangency(curve, r) {
  if (curve.type === "line") return [offset(curve, r), offset(curve, -r)];
  return [circle(curve.c, curve.r + r), circle(curve.c, Math.abs(curve.r - r))];
}

/** Every circle of radius `r` tangent to both curves. */
export function tangentCircles(a, b, r) {
  const found = [];
  for (const nearA of offsetsForTangency(a, r)) {
    for (const nearB of offsetsForTangency(b, r)) {
      for (const centre of intersect(nearA, nearB)) found.push(circle(centre, r));
    }
  }
  return found;
}

/** Every common tangent line of two circles; a radius of 0 stands for a point. */
export function tangentLines(a, b) {
  const between = subtract(b.c, a.c);
  const gap = Math.hypot(...between);
  const found = [];
  for (const [side, crossing] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const cosine = (a.r - crossing * b.r) / gap;
    if (Math.abs(cosine) > 1) continue;
    const angle = Math.atan2(between[1], between[0]) + side * Math.acos(cosine);
    const out = [Math.cos(angle), Math.sin(angle)];
    const from = add(a.c, scale(out, a.r));
    const to = add(b.c, scale(out, crossing * b.r));
    if (distance(from, to) > EPSILON) found.push(line(from, to));
  }
  return found;
}

/** Unit direction of travel at `point`; `sweep` is 1 for clockwise on screen. */
export function heading(curve, point, sweep, towards) {
  if (curve.type === "line") {
    return dot(subtract(towards, point), curve.along) < 0 ? scale(curve.along, -1) : curve.along;
  }
  const out = scale(subtract(point, curve.c), 1 / curve.r);
  return sweep ? [-out[1], out[0]] : [out[1], -out[0]];
}

/** Angle in [0, 2π) travelled from one point of a circle to another. */
export function sweepAngle(c, from, to, sweep) {
  const angle = (p) => Math.atan2(p[1] - c.c[1], p[0] - c.c[0]);
  const turn = (angle(to) - angle(from)) * (sweep ? 1 : -1);
  return ((turn % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
}
