// Tests for the geometric-logos skill's construction engine. Run: node --test tests/geometric-logos.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

const site = "../modules/agents/skills/geometric-logos/site";
const { construct } = await import(`${site}/engine/construct.js`);
const geo = await import(`${site}/engine/geometry.js`);
const { renderSvg } = await import(`${site}/engine/render.js`);
const { marks } = await import(`${site}/marks/index.js`);

const near = (actual, expected, slack = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= slack, `expected ${expected}, got ${actual}`);

const markOf = (curves, outline, extra = {}) => ({
  id: "t", title: "t", view: [0, 0, 100, 100], theme: { paper: "#fff", ink: "#000", guide: "#f00" },
  curves, shapes: [{ name: "shape", outline, ...extra }],
});
const lens = {
  a: { centre: [40, 50], r: 20 },
  b: { centre: [60, 50], r: 20 },
};
const lensOutline = [["+a", [52, 68]], ["+b", [52, 31]]];

test("a rough node snaps to the exact crossing it is nearest to", () => {
  const { nodes } = construct(markOf(lens, lensOutline));
  const half = Math.sqrt(300);
  near(nodes[0][0], 50);
  near(nodes[0][1], 50 + half);
  near(nodes[1][1], 50 - half);
});

test("sweep direction decides between the short and the long way round", () => {
  const short = construct(markOf(lens, lensOutline)).segments[0];
  const long = construct(markOf(lens, [["-a", [52, 68]], ["-b", [52, 31]]])).segments[0];
  assert.deepEqual([short.large, long.large], [0, 1]);
});

test("a tangent circle touches both of its neighbours", () => {
  const { curves } = construct(markOf({ ...lens, t: { tangentTo: ["a", "b"], r: 7, near: [50, 80] } }, lensOutline));
  for (const base of ["a", "b"]) {
    const gap = geo.distance(curves.t.c, curves[base].c);
    assert.ok([27, 13].some((d) => Math.abs(gap - d) < 1e-6), `not tangent to ${base}: ${gap}`);
  }
});

test("a tangent line meets each circle at one point", () => {
  const { curves } = construct(markOf({ ...lens, t: { tangentTo: ["a", "b"], near: [50, 30] } }, lensOutline));
  for (const base of ["a", "b"]) {
    near(geo.distance(geo.project(curves.t, curves[base].c), curves[base].c), 20);
  }
});

test("derived circles follow the circle they are defined from", () => {
  const curves = { base: { centre: [50, 50], r: 10 }, halo: { concentric: "base", grow: 5 } };
  assert.equal(construct(markOf(curves, "halo")).curves.halo.r, 15);
  curves.base.r = 20;
  assert.equal(construct(markOf(curves, "halo")).curves.halo.r, 25);
});

test("rounding a corner keeps the outline continuous and smooth", () => {
  const outline = [["+a", [52, 68], { round: 3 }], ["+b", [52, 31]]];
  const { segments } = construct(markOf(lens, outline));
  const [before, round, after] = segments;
  assert.equal(round.curve.r, 3);
  assert.deepEqual([before.to, round.to], [round.from, after.from]);
  const into = geo.heading(before.curve, before.to, before.sweep);
  const outOf = geo.heading(round.curve, round.from, round.sweep);
  near(geo.dot(into, outOf), 1);
});

test("mistakes in a mark fail with the shape or curve named", () => {
  assert.throws(() => construct(markOf(lens, [["a", [0, 0]]])), /circle "a" needs a direction/);
  assert.throws(() => construct(markOf(lens, [["+c", [0, 0]]])), /shape "shape" refers to unknown curve "c"/);
  assert.throws(() => construct(markOf({ a: { radius: 3 } }, "a")), /curve "a" has no recognised definition/);
  const huge = [["+a", [52, 68], { round: 90 }], ["+b", [52, 31]]];
  assert.throws(() => construct(markOf(lens, huge)), /no fillet of radius 90/);
});

test("curves that miss each other are reported", () => {
  const apart = { a: { centre: [20, 50], r: 10 }, b: { centre: [60, 50], r: 20 } };
  const { warnings, worstGap } = construct(markOf(apart, [["+a", [30, 50]], ["+b", [40, 50]]]));
  near(worstGap, 10);
  assert.match(warnings[0], /miss each other by 10\.0/);
});

for (const mark of marks) {
  test(`${mark.id}: resolves, closes and stays on its construction`, () => {
    const built = construct(mark);
    assert.ok(built.worstGap < 1, `worst gap ${built.worstGap}`);
    assert.ok(built.shapes.every((shape) => !shape.d.includes("NaN")));
    for (const { curve, from, to } of built.segments) {
      if (!curve) continue;
      near(geo.distance(from, curve.c), curve.r, 0.51);
      near(geo.distance(to, curve.c), curve.r, 0.51);
    }
  });
}

test("the guides option only adds the construction layer", () => {
  const [bare, guided] = [false, true].map((guides) => renderSvg(marks[0], { guides }));
  assert.equal(bare.includes("data-curve"), false);
  assert.equal(guided.match(/data-curve/g).length, Object.keys(marks[0].curves).length);
  assert.ok(guided.startsWith(bare.replace("</svg>", "")));
});
