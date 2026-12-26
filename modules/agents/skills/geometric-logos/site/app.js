import { pageColours, parseHex } from "./colour.js";
import { construct } from "./engine/construct.js";
import { distance } from "./engine/geometry.js";
import { guideElement, inkElements, LINE_WEIGHT, renderSvg } from "./engine/render.js";
import { marks, originals, studies } from "./marks/index.js";

const $ = (id) => document.getElementById(id);
const drawing = $("drawing");
const BUILD_SECONDS = 5;
/** The narrow layout in style.css, where the page scrolls instead of the logo strip. */
const stacked = matchMedia("(max-width: 56rem)");

const state = { mark: null, built: null, selected: null, hovered: null, progress: 1, linkEqual: true, colours: null };
let playing = 0;

const words = (name) => name.replace(/([A-Z])/g, " $1").replace(/(\d+)$/, " $1").toLowerCase();
const tidy = (value) => String(Math.round(value * 10) / 10);
const clamp = (value) => Math.min(1, Math.max(0, value));

// ---- drawing -------------------------------------------------------------

/** Screen pixels to drawing units, so hairlines stay hairlines at any size. */
function pixel() {
  const matrix = drawing.getScreenCTM();
  return matrix ? 1 / matrix.a : 1;
}

function traceElement({ curve, sweep, large, from, to }) {
  const start = `M${from.join(" ")}`;
  const d = curve ? `${start}A${curve.r} ${curve.r} 0 ${large} ${sweep} ${to.join(" ")}` : `${start}L${to.join(" ")}`;
  return `<path class="trace" d="${d}" pathLength="1"/>`;
}

/** Zero while the mark is filled. */
const lineWeight = () => ($("draw-lines").checked ? $("weight").valueAsNumber : 0);

function draw() {
  const { mark, built } = state;
  drawing.setAttribute("viewBox", mark.view.join(" "));
  const px = pixel();
  const guides = Object.entries(built.curves);
  const nodes = built.nodes.map(([x, y]) => `<circle class="node" cx="${x}" cy="${y}" r="${3 * px}"/>`);
  drawing.innerHTML = [
    `<g class="ink">${inkElements(mark, built, "var(--ink)", lineWeight())}</g>`,
    `<g class="guides" stroke-width="${px}">${guides.map(([name, curve]) => guideElement(name, curve, mark.view, ' class="guide" pathLength="1"')).join("")}</g>`,
    `<g class="traces" stroke-width="${2.5 * px}">${built.segments.map(traceElement).join("")}</g>`,
    `<g class="nodes" stroke-width="${1.25 * px}">${nodes.join("")}</g>`,
    `<g class="hits" stroke-width="${14 * px}">${guides.map(([name, curve]) => guideElement(name, curve, mark.view, ' class="hit"')).join("")}</g>`,
    `<g class="focus-layer"></g>`,
  ].join("");
  drawFocus();
  applyProgress();
}

function drawFocus() {
  const layer = drawing.querySelector(".focus-layer");
  const px = pixel();
  const names = new Set([state.selected, state.hovered].filter(Boolean));
  layer.innerHTML = [...names].map((name) =>
    guideElement(name, state.built.curves[name], state.mark.view, ` class="focus" stroke-width="${2.5 * px}"`)).join("");
  const centre = state.selected && state.mark.curves[state.selected].centre;
  if (centre) {
    layer.innerHTML += `<circle class="handle" data-handle="${state.selected}" cx="${centre[0]}" cy="${centre[1]}" r="${7 * px}" stroke-width="${2 * px}"/>`;
  }
}

/** Share of a staggered animation finished by item i of n at time t. */
const stagger = (t, i, n, spread = 3) => clamp((t * (n + spread) - i) / spread);

function dashIn(elements, t) {
  elements.forEach((element, i) => {
    const done = stagger(t, i, elements.length);
    element.style.strokeDasharray = done >= 1 ? "" : `${done} 2`;
    element.style.visibility = done > 0 ? "" : "hidden";
  });
}

/** The build runs guides, then the outline walking along them, then ink. */
function applyProgress() {
  const t = state.progress;
  const whole = t >= 1;
  const group = (name) => drawing.querySelector(`.${name}`);
  const showGuides = $("show-guides").checked;
  dashIn([...group("guides").children], clamp(t / 0.5));
  dashIn([...group("traces").children], clamp((t - 0.45) / 0.4));
  group("guides").style.opacity = whole && !showGuides ? 0 : 1;
  group("hits").style.display = whole && showGuides ? "" : "none";
  group("focus-layer").style.display = whole && showGuides ? "" : "none";
  group("traces").style.opacity = whole ? 0 : 1 - clamp((t - 0.9) / 0.1);
  group("ink").style.opacity = whole ? Number($("show-ink").checked) : clamp((t - 0.85) / 0.12);
  group("nodes").style.display = whole && $("show-nodes").checked ? "" : "none";
  $("progress").value = Math.round(t * 1000);
}

// ---- build playback ------------------------------------------------------

function stop() {
  cancelAnimationFrame(playing);
  playing = 0;
  $("play").textContent = "Play build";
}

function play() {
  if (playing) return stop();
  const from = state.progress >= 1 ? 0 : state.progress;
  const started = performance.now();
  $("play").textContent = "Pause";
  const step = (now) => {
    state.progress = clamp(from + (now - started) / 1000 / BUILD_SECONDS);
    applyProgress();
    if (state.progress >= 1) stop();
    else playing = requestAnimationFrame(step);
  };
  playing = requestAnimationFrame(step);
}

function showFinished() {
  stop();
  state.progress = 1;
}

// ---- editing -------------------------------------------------------------

const sizeKey = (definition) => ("r" in definition ? "r" : "grow" in definition ? "grow" : null);

/** Curves that share this one's radius, which the designer meant to be one size. */
function equals(name) {
  const { curves } = state.mark;
  const key = sizeKey(curves[name]);
  return Object.keys(curves).filter((other) => key in curves[other] && curves[other][key] === curves[name][key]);
}

/** Try an edit on a copy. Keep it only if every outline still closes. */
function edit(change) {
  const candidate = structuredClone(state.mark);
  change(candidate.curves);
  try {
    const built = construct(candidate);
    const limit = Math.max(...candidate.view.slice(2)) * 0.02;
    if (built.worstGap > limit) throw new Error("gap");
    followHints(candidate, built);
    Object.assign(state, { mark: candidate, built });
    $("notice").textContent = "";
  } catch {
    $("notice").textContent = "The outline can’t close past this point.";
    return;
  }
  $("reset").hidden = false;
  draw();
  listRadii();
  inspect();
}

/** Nodes are hints near a crossing, so move them along as the crossing moves. */
function followHints(mark, built) {
  mark.shapes.forEach((shape, i) => {
    [shape.outline, ...(shape.holes ?? [])].forEach((outline, j) => {
      const { hints } = built.shapes[i].outlines[j];
      if (hints) outline.forEach((edge, k) => (edge[1] = hints[k]));
    });
  });
}

function resize(name, radius) {
  if (!(radius > 0)) return;
  const definition = state.mark.curves[name];
  const key = sizeKey(definition);
  if (!key) return;
  const change = radius - state.built.curves[name].r;
  const value = Math.round((definition[key] + change) * 100) / 100;
  const names = state.linkEqual ? equals(name) : [name];
  edit((curves) => names.forEach((each) => (curves[each][key] = value)));
}

const moveTo = (name, centre) => edit((curves) => (curves[name].centre = centre));

function slide(name, by) {
  edit((curves) => {
    for (const end of ["from", "to"]) curves[name][end] = curves[name][end].map((v, i) => v + by[i]);
  });
}

function pointer(event) {
  const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(drawing.getScreenCTM().inverse());
  return [p.x, p.y];
}

function startDrag(event) {
  const { handle, curve: name = handle } = event.target.dataset;
  if (!name) return select(null);
  event.preventDefault();
  if (name !== state.selected) select(name);
  let last = pointer(event);
  const definition = state.mark.curves[name];
  const curve = state.built.curves[name];
  const grip = curve.type === "circle" ? distance(last, curve.c) - curve.r : 0;
  const move = (e) => {
    const at = pointer(e);
    if (handle) moveTo(name, at.map((v) => Math.round(v * 10) / 10));
    else if (curve.type === "circle") resize(name, distance(at, state.built.curves[name].c) - grip);
    else if (definition.from) slide(name, [at[0] - last[0], at[1] - last[1]]);
    last = at;
  };
  const end = () => {
    removeEventListener("pointermove", move);
    $("notice").textContent = "";
  };
  addEventListener("pointermove", move);
  addEventListener("pointerup", end, { once: true });
  addEventListener("pointercancel", end, { once: true });
}

// ---- panel ---------------------------------------------------------------

function describe(definition, curve) {
  const named = (ref) => (Array.isArray(ref) ? "a fixed point" : words(ref));
  if (definition.tangentTo) return `Tangent to ${definition.tangentTo.map(named).join(" and ")}.`;
  if (definition.concentric) return `Shares its centre with ${named(definition.concentric)}.`;
  if (definition.through) return "Passes through two fixed points.";
  if (definition.parallel) return `Parallel to ${named(definition.parallel)}.`;
  return curve.type === "circle" ? "Drag the edge to resize it, or the dot to move it." : "Drag it to slide it.";
}

function inspect() {
  const box = $("selected");
  const name = state.selected;
  if (!name) {
    box.innerHTML = "<h2>Edit the geometry</h2><p>Pick a circle or line on the drawing. The outline follows as you drag.</p>";
    return;
  }
  const definition = state.mark.curves[name];
  const curve = state.built.curves[name];
  const field = (key, label, value) => `<label>${label}<input type="number" step="0.1" data-field="${key}" value="${tidy(value)}"></label>`;
  const fields = [];
  if (sizeKey(definition)) fields.push(field("r", "Radius", curve.r));
  if (definition.centre) fields.push(field("x", "Centre x", curve.c[0]), field("y", "Centre y", curve.c[1]));
  const twins = sizeKey(definition) ? equals(name).length : 1;
  const linked = twins > 1
    ? `<label class="linked"><input type="checkbox" id="link-equal"${state.linkEqual ? " checked" : ""}>Resize all ${twins} matching circles</label>` : "";
  box.innerHTML = `<h2>${words(name)}</h2><p>${describe(definition, curve)}</p><div class="fields">${fields.join("")}</div>${linked}`;
}

function listRadii() {
  const groups = new Map();
  const lines = [];
  for (const [name, curve] of Object.entries(state.built.curves)) {
    if (curve.type === "line") lines.push(name);
    else groups.set(tidy(curve.r), [...(groups.get(tidy(curve.r)) ?? []), name]);
  }
  const row = (size, names) => `<li><span class="size">${size}</span><span class="names">${names.map((name) =>
    `<button type="button" data-curve="${name}" aria-pressed="${name === state.selected}">${words(name)}</button>`).join("")}</span></li>`;
  const sorted = [...groups].sort((a, b) => b[0] - a[0]).map(([size, names]) => row(size, names));
  $("radii").innerHTML = sorted.join("") + (lines.length ? row("Lines", lines) : "");
}

function select(name) {
  state.selected = name;
  if (name && !$("show-guides").checked) $("show-guides").checked = true;
  if (name) state.progress = 1;
  inspect();
  for (const button of $("radii").querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.curve === name));
  }
  drawFocus();
  applyProgress();
}

function hover(name) {
  if (name === state.hovered) return;
  state.hovered = name;
  drawFocus();
}

// ---- colours --------------------------------------------------------------

function paint(theme) {
  state.mark.theme = { ...theme };
  const root = document.documentElement;
  const { dark, text, accent } = pageColours(theme);
  const values = { ...theme, "ink-text": text, accent };
  for (const [name, value] of Object.entries(values)) root.style.setProperty(`--${name}`, value);
  root.style.colorScheme = dark ? "dark" : "light";
  for (const input of $("colours").querySelectorAll("input")) input.value = theme[input.dataset.colour];
  $("reset-colours").hidden = !state.colours;
}

/** Chosen colours stay on from logo to logo until they are reset. */
function onColour(event) {
  const { colour } = event.target.dataset;
  const value = parseHex(event.target.value);
  if (value) state.colours = { ...state.mark.theme, [colour]: value };
  paint(state.colours ?? state.mark.theme);
}

function resetColours() {
  state.colours = null;
  paint(marks.find((mark) => mark.id === state.mark.id).theme);
}

// ---- marks and routing ---------------------------------------------------

function open(id) {
  stop();
  const mark = marks.find((each) => each.id === id) ?? marks[0];
  Object.assign(state, { mark: structuredClone(mark), built: construct(mark), selected: null, hovered: null, progress: 1 });
  paint(state.colours ?? mark.theme);
  $("mark-title").textContent = mark.title;
  $("mark-logic").textContent = mark.logic;
  $("notice").textContent = "";
  $("reset").hidden = true;
  for (const link of $("rail").querySelectorAll("a")) {
    const current = link.dataset.id === mark.id;
    link.toggleAttribute("aria-current", current);
    if (current && !stacked.matches) link.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  draw();
  listRadii();
  inspect();
}

/** Rail thumbnails take the page's text colour, so they read on any paper. */
function fillRail() {
  const thumbnail = (mark) => renderSvg({ ...mark, theme: { ...mark.theme, ink: "var(--ink-text)" } }, { paper: false });
  const link = (mark) => `<a href="#${mark.id}" data-id="${mark.id}" title="${mark.title}">${thumbnail(mark)}</a>`;
  const group = (name, list) => `<section style="--count:${list.length}"><h2>${name}</h2><div>${list.map(link).join("")}</div></section>`;
  $("rail").innerHTML = group("Originals", originals) + group("Studies", studies);
}

function step(by) {
  const index = marks.findIndex((mark) => mark.id === state.mark.id);
  location.hash = marks[(index + by + marks.length) % marks.length].id;
}

// ---- export --------------------------------------------------------------

function download() {
  const svg = renderSvg(state.mark, {
    ink: $("show-ink").checked,
    guides: $("show-guides").checked,
    nodes: $("show-nodes").checked,
    paper: $("with-paper").checked,
    lineWeight: lineWeight(),
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  link.download = `${state.mark.id}.svg`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

async function copyMark(event) {
  const button = event.currentTarget;
  try {
    await navigator.clipboard.writeText(JSON.stringify(state.mark, null, 2));
    button.textContent = "Copied";
  } catch {
    button.textContent = "Copy blocked by browser";
  }
  setTimeout(() => (button.textContent = "Copy definition"), 1600);
}

// ---- events --------------------------------------------------------------

function onKey(event) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.target.matches("input:not([type=checkbox], [type=radio])")) return;
  const toggles = { l: "show-guides", i: "show-ink", p: "show-nodes" };
  const key = event.key.toLowerCase();
  if (toggles[key]) $(toggles[key]).click();
  else if (key === "f") $($("draw-lines").checked ? "draw-fill" : "draw-lines").click();
  else if (event.target.matches("input[type=radio]")) return;
  else if (key === "arrowright") step(1);
  else if (key === "arrowleft") step(-1);
  else if (key === "escape") select(null);
  else if (key === " " && !event.target.closest("button, a, input")) {
    event.preventDefault();
    play();
  }
}

function onField(event) {
  if (event.target.id === "link-equal") {
    state.linkEqual = event.target.checked;
    return;
  }
  const { field } = event.target.dataset;
  const value = event.target.valueAsNumber;
  if (!field || Number.isNaN(value)) return;
  const [x, y] = state.built.curves[state.selected].c;
  if (field === "r") resize(state.selected, value);
  else moveTo(state.selected, field === "x" ? [value, y] : [x, value]);
}

for (const id of ["show-guides", "show-ink", "show-nodes"]) {
  $(id).addEventListener("change", () => {
    showFinished();
    applyProgress();
  });
}
$("weight").value = LINE_WEIGHT;
$("weight").addEventListener("input", draw);
for (const id of ["draw-fill", "draw-lines"]) {
  $(id).addEventListener("change", () => {
    $("weight-row").hidden = !$("draw-lines").checked;
    showFinished();
    draw();
  });
}
// A text field commits on Enter or blur; the colour picker repaints as it moves.
$("colours").addEventListener("change", onColour);
$("colours").addEventListener("input", (event) => event.target.type === "color" && onColour(event));
$("reset-colours").addEventListener("click", resetColours);
$("play").addEventListener("click", play);
$("progress").addEventListener("input", (event) => {
  stop();
  state.progress = event.target.value / 1000;
  applyProgress();
});
$("selected").addEventListener("change", onField);
$("radii").addEventListener("click", (event) => event.target.dataset.curve && select(event.target.dataset.curve));
$("radii").addEventListener("pointerover", (event) => hover(event.target.dataset.curve ?? null));
$("radii").addEventListener("pointerleave", () => hover(null));
drawing.closest(".stage").addEventListener("pointerdown", (event) => {
  if (!event.target.closest(".build")) startDrag(event);
});
drawing.addEventListener("pointerover", (event) => hover(event.target.dataset.curve ?? null));
$("download").addEventListener("click", download);
$("copy-mark").addEventListener("click", copyMark);
$("reset").addEventListener("click", () => open(state.mark.id));
addEventListener("keydown", onKey);
addEventListener("hashchange", () => open(location.hash.slice(1)));
new ResizeObserver(() => state.mark && draw()).observe(drawing);

fillRail();
open(location.hash.slice(1));
