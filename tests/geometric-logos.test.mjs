// Tests for the geometric-logos skill's construction engine. Run: node --test tests/geometric-logos.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const site = "../modules/agents/skills/geometric-logos/site";
const { construct } = await import(`${site}/engine/construct.js`);
const geo = await import(`${site}/engine/geometry.js`);
const { renderSvg } = await import(`${site}/engine/render.js`);
const { marks } = await import(`${site}/marks/index.js`);
const { shatter } = await import(`${site}/engine/shatter.js`);
const { contrast, pageColours, parseHex } = await import(`${site}/colour.js`);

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

test("a curve without a usable size fails instead of drawing NaN", () => {
  const base = { centre: [50, 50], r: 5 };
  const broken = [{ centre: [50, 50] }, { concentric: "base" }, { concentric: "base", grow: -9 }];
  for (const definition of broken) {
    assert.throws(() => construct(markOf({ base, bad: definition }, "base")), /curve "bad" has no usable size/);
  }
  const lines = { l: { from: [0, 0], to: [10, 0] }, bad: { parallel: "l" } };
  assert.throws(() => construct(markOf({ base, ...lines }, "base")), /curve "bad" has no usable size/);
});

test("outlines that would draw nothing or fold back fail", () => {
  assert.throws(() => construct(markOf(lens, [["+a", [40, 30]]])), /shape "shape": one edge cannot close/);
  const square = (round) => [[10, 0], [10, 10], [0, 10], [0, 0]].map((corner) => ["line", corner, { round }]);
  assert.doesNotThrow(() => construct(markOf({}, square(4))));
  assert.throws(() => construct(markOf({}, square(8))), /rounding is longer than edge 1/);
  // A post 10 wide under a circular cap: two radii of 6 cannot both fit along the cap.
  const post = {
    cap: { centre: [50, 50], r: 20 },
    left: { from: [45, 0], to: [45, 80] },
    right: { from: [55, 0], to: [55, 80] },
  };
  const capped = (round) =>
    [["left", [45, 31], { round }], ["+cap", [55, 31], { round }], ["right", [55, 70]], ["line", [45, 70]]];
  assert.doesNotThrow(() => construct(markOf(post, capped(3))));
  assert.throws(() => construct(markOf(post, capped(6))), /rounding is longer than edge 2 \("\+cap"\)/);
});

test("path data follows the arcs, cuts the holes and leaves open strokes open", () => {
  const box = { a: { centre: [50, 50], r: 20 }, hole: { centre: [50, 50], r: 5 } };
  const drawn = (curves, outline, extra) => construct(markOf(curves, outline, extra)).shapes[0].d;
  assert.equal(drawn(lens, lensOutline), "M50 32.679A20 20 0 0 1 50 67.321A20 20 0 0 1 50 32.679Z");
  assert.equal(drawn(box, "a", { holes: ["hole"] }),
    "M30 50A20 20 0 0 1 70 50A20 20 0 0 1 30 50ZM45 50A5 5 0 0 1 55 50A5 5 0 0 1 45 50Z");
  assert.equal(drawn(box, [["-a", [50, 70]]], { open: true, start: [50, 30], stroke: 2 }),
    "M50 30A20 20 0 0 0 50 70");
});

test("the renderer exits 1 when a join misses, so a broken mark is not published", () => {
  const folder = mkdtempSync(join(tmpdir(), "geometric-logos-"));
  const apart = { a: { centre: [20, 50], r: 10 }, b: { centre: [60, 50], r: 20 } };
  const file = join(folder, "apart.mjs");
  writeFileSync(file, `export default ${JSON.stringify(markOf(apart, [["+a", [30, 50]], ["+b", [40, 50]]]))}`);
  const script = fileURLToPath(new URL(`${site}/../scripts/render.mjs`, import.meta.url));
  const { status, stderr } = spawnSync(process.execPath, [script, "--out", folder, file], { encoding: "utf8" });
  rmSync(folder, { recursive: true });
  assert.match(stderr, /miss each other/);
  assert.equal(status, 1);
});

test("lines mode traces every edge and fills nothing", () => {
  const box = markOf({ a: { centre: [50, 50], r: 20 }, hole: { centre: [50, 50], r: 5 } }, "a", { holes: ["hole"] });
  const svg = renderSvg(box, { paper: false, lineWeight: 5 });
  assert.match(svg, /fill="none" stroke="#000" stroke-width="1"/);
  assert.equal(svg.includes('fill="#000"'), false);
});

test("lines mode outlines a stroke's band, closing square ends", () => {
  const bar = { open: true, start: [10, 50], stroke: 8 };
  const outlined = (cap) => renderSvg(markOf({}, [["line", [90, 50]]], { ...bar, cap }), { paper: false, lineWeight: 5 });
  const square = outlined("butt");
  assert.match(square, /stroke="#fff" stroke-width="9"/);
  assert.match(square, /stroke="#000" stroke-width="7"/);
  assert.ok(square.includes("M10 50L9 50") && square.includes("M90 50L91 50"));
  assert.equal(outlined("round").includes("M10 50L9 50"), false);
});

test("a shape's tone sets its opacity", () => {
  const toned = (tone) => renderSvg(markOf(lens, lensOutline, { tone }));
  assert.match(toned(0.4), /<g opacity="0.4"><path/);
  assert.equal(toned(undefined).includes("opacity"), false);
});

const disc = markOf({ rim: { centre: [50, 50], r: 30 }, eye: { centre: [40, 40], r: 2 }, inner: { centre: [80, 50], r: 30 } }, "rim", {
  holes: ["eye"],
});
const across = { between: [[20, 50], [80, 50]] };
const [top, bottom] = [{ at: [50, 30], tone: 1 }, { at: [50, 70], tone: 0.5 }];

test("a crack parts a shape into named shards that keep its arcs, a seam apart", () => {
  const cut = shatter(disc, { seam: 4, cracks: { level: across }, planes: { top, bottom } });
  const { shapes, curves, worstGap } = construct(cut);
  assert.deepEqual(shapes.map(({ name, tone }) => [name, tone]).sort(), [["bottom", 0.5], ["top", 1]]);
  near(worstGap, 0);
  near(Math.abs(curves.levelOuter.from[1] - curves.levelInner.from[1]), 4);
  assert.ok(shapes.every(({ d }) => d.includes("A30 30")));
  assert.deepEqual(cut.shapes.map(({ name, holes }) => [name, holes?.length ?? 0]).sort(), [["bottom", 0], ["top", 1]], "the eye stays in its shard");
});

test("a crack can carry on one of the mark's own circles", () => {
  const planes = { left: { at: [30, 50], tone: 1 }, right: { at: [65, 50], tone: 1 } };
  const { curves, shapes } = construct(shatter(disc, { seam: 4, cracks: { cut: { along: "inner", near: [50, 50] } }, planes }));
  assert.deepEqual([curves.cutInner.r, curves.cutOuter.r], [28, 32]);
  assert.ok(shapes.find(({ name }) => name === "left").d.includes("A32 32"));
  assert.ok(shapes.find(({ name }) => name === "right").d.includes("A28 28"));
});

test("a crack along a circle the outline uses takes its whole seam from the other side", () => {
  const corners = [[42, 10], [98, 10], [98, 90], [42, 90], [42, 74]].map((corner) => ["line", corner]);
  const bulging = markOf({ bulge: { centre: [60, 50], r: 30 } }, [...corners, ["+bulge", [42, 26]]]);
  const planes = { round: { at: [60, 50], tone: 1 }, frame: { at: [95, 50], tone: 1 } };
  const { curves, shapes } = shatter(bulging, { seam: 4, cracks: { ring: { along: "bulge", near: [89, 50] } }, planes });
  assert.deepEqual([curves.ringInner, curves.ringOuter.r], [undefined, 34]);
  assert.ok(shapes.find(({ name }) => name === "round").outline.every(([edge]) => edge === "+bulge"));
});

test("a crack from a notch leaves no spur past the corner", () => {
  const corners = [[50, 40], [20, 52], [20, 10], [90, 10], [90, 90], [38, 90], [38, 70]];
  const notched = markOf({}, corners.map((corner) => ["line", corner]));
  const planes = { upper: { at: [70, 30], tone: 1 }, lower: { at: [50, 75], tone: 1 } };
  const { shapes } = shatter(notched, { seam: 4, cracks: { fold: { between: [[50, 40], [90, 90]] } }, planes });
  const lower = shapes.find(({ name }) => name === "lower").outline.map(([, node]) => node);
  assert.ok(lower.every((node) => geo.distance(node, [50, 40]) > 3), JSON.stringify(lower));
});

test("a crack is refused when it would spoil the mark", () => {
  const cut = (mark, cracks) => () => shatter(mark, { seam: 4, cracks, planes: { top, bottom } });
  const eyeAt = (centre) => ({ ...disc, curves: { ...disc.curves, eye: { centre, r: 6 } } });
  assert.throws(cut(eyeAt([50, 47]), { level: across }), /"level" runs through a hole/);
  assert.throws(cut(eyeAt([44, 50]), { level: across }), /"level" runs through a hole/);
  assert.throws(cut({ ...disc, curves: { ...disc.curves, levelOuter: { centre: [9, 9], r: 2 } } }, { level: across }), /needs another name/);
  const legs = markOf({}, [[10, 10], [90, 10], [90, 90], [70, 90], [70, 40], [30, 40], [30, 90], [10, 90]].map((p) => ["line", p]));
  assert.throws(cut(legs, { knees: { between: [[10, 70], [90, 70]], near: [20, 70] } }), /leaves the shard/);
});

test("a pane with no tone is left out of the fill and the lines", () => {
  const blank = markOf(lens, lensOutline, { tone: 0 });
  for (const lineWeight of [0, 5]) assert.equal(renderSvg(blank, { paper: false, lineWeight }).includes("<path"), false);
});

test("a crack stops at an earlier one, and every shard needs its own plane", () => {
  const cracks = { level: across, drop: { between: [[60, 52], [60, 78]] } };
  const [left, right] = [{ at: [45, 65], tone: 1 }, { at: [70, 60], tone: 1 }];
  assert.equal(shatter(disc, { seam: 2, cracks, planes: { top, left, right } }).shapes.length, 3);
  assert.throws(() => shatter(disc, { seam: 2, cracks, planes: { top, left } }), /has no plane/);
  assert.throws(() => shatter(disc, { seam: 2, cracks: {}, planes: { top, bottom } }), /holds top and bottom/);
  assert.throws(() => shatter(disc, { seam: 2, cracks: { out: { between: [[0, 0], [9, 0]] } }, planes: {} }), /crack "out"/);
});

test("typed colours are normalised or refused", () => {
  assert.deepEqual(["#ABC", " 1a2b3c ", "#12", "red", ""].map(parseHex), ["#aabbcc", "#1a2b3c", null, null, null]);
});

test("the page stays readable on any choice of colours", () => {
  const values = ["#000000", "#777777", "#ffffff", "#ffe000", "#1030d0"];
  for (const paper of values) for (const ink of values) for (const guide of values) {
    const { text, accent } = pageColours({ paper, ink, guide });
    assert.ok(contrast(text, paper) >= 4.5, `text ${text} on ${paper}`);
    assert.ok(contrast(accent, paper) >= 2.5, `accent ${accent} on ${paper}`);
  }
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
    assert.ok(Object.values(mark.theme).every((colour) => parseHex(colour) === colour), "theme needs #rrggbb");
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
