#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy>=2", "scikit-image>=0.24", "opencv-python-headless>=4.10"]
# ///
"""Turn a flat black-on-white sketch into a constructed mark.

Every contour becomes arcs and lines. Joins that look smooth are pulled tangent, to within a few
degrees once the radii are fixed (`tangentTo` makes them exact), arcs that lie on one circle share it, and every radius is a size from one ladder (the Renard series: each
size is a tenth of a decade above the last). Writes a mark file to finish by hand.

    construct_sketch.py whale.png whale.js --shapes body,near-fin,far-fin --tolerance 1.5
"""

import argparse
import json
import os
from dataclasses import dataclass, field
from pathlib import Path

# The matrices are small, and threads only fight over them. Set before numpy loads.
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

import numpy as np
from fit_outline import explain, resample, start_at_corner, tone_image
from reference_image import read_reference
from skimage import measure

RUNG = 10**0.1
SHORTEST = 4.0  # px; the engine moves joins between near-tangent arcs, so shorter edges can flip
HOLD, TURN = (
    60.0,
    900.0,
)  # weights that keep nodes on their curves and smooth joins tangent


@dataclass
class Curve:
    """A circle (cx, cy, log r) or a line (angle of its normal, offset from `origin`)."""

    values: np.ndarray
    origin: np.ndarray | None = None
    locked: bool = False

    @property
    def is_line(self) -> bool:
        return self.origin is not None

    @property
    def radius(self) -> float:
        return float(np.exp(self.values[2]))


@dataclass
class Edge:
    curve: int
    start: int
    stop: int  # sample indices along the contour; `stop` is where the next edge begins


@dataclass
class Loop:
    points: np.ndarray
    edges: list[Edge]
    smooth: list[bool] = field(default_factory=list)  # is the join at the end of each edge smooth
    nodes: np.ndarray | None = None
    hole: bool = False


def circle_through(points: np.ndarray) -> np.ndarray:
    origin = points.mean(0)
    p = points - origin
    design = np.column_stack([2 * p, np.ones(len(p))])
    cx, cy, k = np.linalg.lstsq(design, (p**2).sum(1), rcond=None)[0]
    return np.array([cx + origin[0], cy + origin[1], 0.5 * np.log(max(k + cx**2 + cy**2, 1))])


def line_through(points: np.ndarray) -> Curve:
    origin = points.mean(0)
    normal = np.linalg.svd(points - origin, full_matrices=False)[2][1]
    return Curve(np.array([np.arctan2(normal[1], normal[0]), 0.0]), origin)


def samples(loop: Loop, edge: Edge, trim: int = 0) -> np.ndarray:
    count = len(loop.points)
    length = (edge.stop - edge.start) % count or count
    trim = min(trim, max(0, (length - 6) // 2))
    return loop.points[(edge.start + np.arange(trim, length - trim + 1)) % count]


def distance(curve: Curve, points: np.ndarray) -> np.ndarray:
    if curve.is_line:
        normal = np.array([np.cos(curve.values[0]), np.sin(curve.values[0])])
        return (points - curve.origin) @ normal - curve.values[1]
    return np.hypot(*(points - curve.values[:2]).T) - curve.radius


def turning(curve: Curve, points: np.ndarray) -> int:
    """1 when the points run round a circle's centre clockwise on screen, else -1."""
    steps, out = np.diff(points, axis=0), points[:-1] - curve.values[:2]
    return 1 if (out[:, 0] * steps[:, 1] - out[:, 1] * steps[:, 0]).sum() > 0 else -1


def normal_at(curve: Curve, point: np.ndarray) -> np.ndarray:
    if curve.is_line:
        return np.array([np.cos(curve.values[0]), np.sin(curve.values[0])])
    out = point - curve.values[:2]
    return out / np.hypot(*out)


class Drawing:
    def __init__(self, loops: list[Loop], curves: list[Curve]) -> None:
        self.loops, self.curves = loops, curves

    def fit_curve(self, loop: Loop, edge: Edge) -> Curve:
        points = samples(loop, edge, 4)
        line = line_through(points)
        if np.abs(distance(line, points)).max() < 0.6:
            return line
        return Curve(circle_through(points))

    def mark_smooth(self, corner: float) -> None:
        for loop in self.loops:
            count = len(loop.edges)
            loop.nodes = np.array([loop.points[e.stop % len(loop.points)] for e in loop.edges])
            loop.smooth = []
            for i, edge in enumerate(loop.edges):
                after = loop.edges[(i + 1) % count]
                a, b = samples(loop, edge), samples(loop, after)
                reach = min(14, len(a) - 1, len(b) - 1)
                turn = (
                    self.heading(a[-1 - reach :], edge, True),
                    self.heading(b, after, False),
                )
                cross = turn[0][0] * turn[1][1] - turn[0][1] * turn[1][0]
                angle = abs(np.degrees(np.arctan2(cross, turn[0] @ turn[1])))
                loop.smooth.append(count > 1 and angle < corner)

    def heading(self, points: np.ndarray, edge: Edge, at_end: bool) -> np.ndarray:
        """Direction of travel where an edge ends or starts."""
        curve = self.curves[edge.curve]
        spot = points[-1] if at_end else points[0]
        normal = normal_at(curve, spot)
        along = np.array([-normal[1], normal[0]])
        travel = points[-1] - points[0]
        return along if along @ travel > 0 else -along

    def solve(self, rounds: int = 3) -> None:
        for _ in range(rounds):
            self.step()
            self.reassign()

    def layout(self) -> tuple[list[int], list[int], int]:
        at, starts, node_starts = 0, [], []
        for curve in self.curves:
            starts.append(at)
            at += 2 if curve.is_line or curve.locked else 3
        for loop in self.loops:
            node_starts.append(at)
            at += 2 * len(loop.edges) if len(loop.edges) > 1 else 0
        return starts, node_starts, at

    def pack(self) -> np.ndarray:
        parts = [c.values[:2] if c.is_line or c.locked else c.values for c in self.curves]
        parts += [loop.nodes.ravel() for loop in self.loops if len(loop.edges) > 1]
        return np.concatenate(parts)

    def unpack(self, x: np.ndarray) -> None:
        starts, node_starts, _ = self.layout()
        for curve, at in zip(self.curves, starts, strict=True):
            size = 2 if curve.is_line or curve.locked else 3
            curve.values = np.concatenate([x[at : at + size], curve.values[size:]])
        for loop, at in zip(self.loops, node_starts, strict=True):
            if len(loop.edges) > 1:
                loop.nodes = x[at : at + 2 * len(loop.edges)].reshape(-1, 2).copy()

    def step(self, rounds: int = 25) -> None:
        """Levenberg-Marquardt on the normal equations; each residual touches a few values."""
        data = [(e.curve, samples(loop, e, 5)[::2]) for loop in self.loops for e in loop.edges]
        x, damping = self.pack(), 1e-3
        cost, slope, bend = self.normal_equations(data)
        for _ in range(rounds):
            scale = np.diag(bend).copy() + 1e-9
            move = np.linalg.solve(bend + np.diag(damping * scale), -slope)
            self.unpack(x + move)
            trial = self.normal_equations(data)
            if trial[0] < cost:
                gain = (cost - trial[0]) / max(cost, 1e-12)
                x, (cost, slope, bend), damping = (
                    x + move,
                    trial,
                    max(damping / 5, 1e-9),
                )
                if gain < 1e-6:
                    break
            else:
                self.unpack(x)
                damping *= 8
                if damping > 1e8:
                    break
        self.unpack(x)

    def normal_equations(self, data: list) -> tuple[float, np.ndarray, np.ndarray]:
        starts, node_starts, size = self.layout()
        slope, bend = np.zeros(size), np.eye(size) * 1e-6
        cost = 0.0

        def add(at: np.ndarray, residual: np.ndarray, rows: np.ndarray) -> None:
            nonlocal cost
            cost += float(residual @ residual)
            slope[at] += rows.T @ residual
            bend[np.ix_(at, at)] += rows.T @ rows

        for index, points in data:
            _, rows = self.slopes(index, points)
            at = starts[index] + np.arange(rows.shape[1])
            add(at, distance(self.curves[index], points), rows)
        for loop, base in zip(self.loops, node_starts, strict=True):
            count = len(loop.edges)
            for i, node in enumerate(loop.nodes if count > 1 else []):
                here = np.array([base + 2 * i, base + 2 * i + 1])
                pair = loop.edges[i].curve, loop.edges[(i + 1) % count].curve
                normals = []
                for index in pair:
                    normal, rows = self.slopes(index, node[None])
                    at = np.concatenate([starts[index] + np.arange(rows.shape[1]), here])
                    miss = HOLD * distance(self.curves[index], node[None])
                    add(at, miss, HOLD * np.hstack([rows, normal]))
                    normals.append(normal[0])
                if loop.smooth[i] and pair[0] != pair[1]:
                    add(*self.tangent(pair, normals, node, here, starts))
        return cost, slope, bend

    def slopes(self, index: int, points: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """Unit normals at the points, and how distance changes with the curve's values."""
        curve = self.curves[index]
        if curve.is_line:
            angle = curve.values[0]
            normal = np.tile([np.cos(angle), np.sin(angle)], (len(points), 1))
            turn = (points - curve.origin) @ [-np.sin(angle), np.cos(angle)]
            return normal, np.column_stack([turn, -np.ones(len(points))])
        out = points - curve.values[:2]
        normal = out / np.maximum(np.hypot(*out.T), 1e-9)[:, None]
        if curve.locked:
            return normal, -normal
        return normal, np.column_stack([-normal, np.full(len(points), -curve.radius)])

    def tangent(self, pair, normals, node, here, starts) -> tuple:
        """Smooth join: the two normals at the node are parallel."""
        (ax, ay), (bx, by) = normals
        at, row = [here], [np.zeros(2)]
        for index, normal, slope in (
            (pair[0], normals[0], (by, -bx)),
            (pair[1], normals[1], (-ay, ax)),
        ):
            curve = self.curves[index]
            if curve.is_line:
                at.append([starts[index]])
                row.append([np.dot(slope, [-normal[1], normal[0]])])
                continue
            reach = np.hypot(*(node - curve.values[:2]))
            moved = (np.eye(2) - np.outer(normal, normal)) @ np.array(slope) / reach
            row[0] += moved
            at.append([starts[index], starts[index] + 1])
            row.append(-moved)
        residual = np.array([TURN * (ax * by - ay * bx)])
        return (
            np.concatenate(at).astype(int),
            residual,
            TURN * np.concatenate(row)[None],
        )

    def reassign(self) -> None:
        """Move each breakpoint to the contour sample nearest its node, keeping the order."""
        for loop in self.loops:
            count, total = len(loop.edges), len(loop.points)
            if count == 1:
                continue
            for i in range(count):
                edge, after = loop.edges[i], loop.edges[(i + 1) % count]
                back = (edge.stop - edge.start) % total
                ahead = (after.stop - after.start) % total
                window = np.arange(-min(back - 8, 40), min(ahead - 8, 40) + 1)
                if len(window) < 2:
                    continue
                spots = (edge.stop + window) % total
                gap = np.hypot(*(loop.points[spots] - loop.nodes[i]).T)
                edge.stop = after.start = int(spots[gap.argmin()])

    def worst(self) -> list[tuple[float, int, int]]:
        return sorted(
            (
                (
                    float(np.abs(distance(self.curves[e.curve], samples(loop, e, 5))).max()),
                    k,
                    i,
                )
                for k, loop in enumerate(self.loops)
                for i, e in enumerate(loop.edges)
            ),
            reverse=True,
        )

    def drawn(self, loop: Loop, i: int) -> np.ndarray:
        """Points along an edge as it will be drawn, from node to node."""
        curve, share = self.curves[loop.edges[i].curve], np.linspace(0, 1, 60)[:, None]
        start, end = loop.nodes[i - 1], loop.nodes[i]
        if curve.is_line:
            return start + (end - start) * share
        first, last = (np.arctan2(*(node - curve.values[:2])[::-1]) for node in (start, end))
        turn = turning(curve, samples(loop, loop.edges[i]))
        sweep = (last - first) * turn % (2 * np.pi) if len(loop.edges) > 1 else 2 * np.pi
        angle = first + turn * sweep * share
        return curve.values[:2] + curve.radius * np.hstack([np.cos(angle), np.sin(angle)])

    def furthest_stray(self) -> float:
        """Furthest the drawn outline gets from the sketch, or the sketch from its curves."""
        strays = [self.worst()[0][0]]
        for loop in self.loops:
            for i in range(len(loop.edges)):
                gaps = np.hypot(*(self.drawn(loop, i)[:, None] - loop.points).transpose(2, 0, 1))
                strays.append(float(gaps.min(1).max()))
        return max(strays)

    def share(self, tolerance: float) -> None:
        """Let edges that lie on one circle or line use the same curve."""
        lengths = [0] * len(self.curves)
        spans = [[] for _ in self.curves]
        for loop in self.loops:
            for edge in loop.edges:
                points = samples(loop, edge, 5)
                lengths[edge.curve] += len(points)
                spans[edge.curve].append(points)
        spans = [np.vstack(s) if s else np.empty((0, 2)) for s in spans]
        order = sorted(range(len(self.curves)), key=lambda i: -lengths[i])
        owner: dict[int, int] = {}
        for index in order:
            for host in owner.values():
                same = self.curves[host].is_line == self.curves[index].is_line
                if (
                    same
                    and len(spans[index])
                    and np.abs(distance(self.curves[host], spans[index])).max() < tolerance
                ):
                    owner[index] = host
                    break
            else:
                owner[index] = index
        kept = sorted(set(owner.values()))
        for loop in self.loops:
            for edge in loop.edges:
                edge.curve = kept.index(owner[edge.curve])
            self.join_repeats(loop)
        self.curves = [self.curves[i] for i in kept]

    @staticmethod
    def join_repeats(loop: Loop) -> None:
        """Neighbouring edges on the same curve are one edge, unless a corner parts them."""
        i = 0
        while i < len(loop.edges) and len(loop.edges) > 1:
            after = (i + 1) % len(loop.edges)
            if loop.edges[i].curve == loop.edges[after].curve and loop.smooth[i]:
                loop.edges[after].start = loop.edges[i].start
                del loop.edges[i], loop.smooth[i]
                loop.nodes = np.delete(loop.nodes, i, 0)
            else:
                i += 1

    def drop_reversed(self) -> bool:
        """Remove edges whose ends have met or crossed, which would draw the long way round."""
        dropped = False
        for loop in self.loops:
            i = 0
            while i < len(loop.edges) and len(loop.edges) > 2:
                points = samples(loop, loop.edges[i])
                travel = loop.nodes[i] - loop.nodes[i - 1]
                heading = points[-1] - points[0]
                curve = self.curves[loop.edges[i].curve]
                half_turn = not curve.is_line and len(points) > 2.6 * curve.radius
                if half_turn or travel @ heading > SHORTEST * np.hypot(*heading):
                    i += 1
                    continue
                before = loop.edges[i - 1]
                middle = points[len(points) // 2]
                spot = int(np.hypot(*(loop.points - middle).T).argmin())
                before.stop = loop.edges[(i + 1) % len(loop.edges)].start = spot
                loop.smooth[i - 1] = loop.smooth[i - 1] and loop.smooth[i]
                loop.nodes[i - 1] = middle
                del loop.edges[i], loop.smooth[i]
                loop.nodes = np.delete(loop.nodes, i, 0)
                dropped = True
        self.prune()
        return dropped

    def settle(self) -> None:
        for _ in range(4):
            if not self.drop_reversed():
                return
            self.solve(2)

    def split(self, k: int, i: int) -> None:
        loop = self.loops[k]
        edge = loop.edges[i]
        total = len(loop.points)
        middle = (edge.start + ((edge.stop - edge.start) % total or total) // 2) % total
        halves = [Edge(0, edge.start, middle), Edge(0, middle, edge.stop)]
        for half in halves:
            half.curve = len(self.curves)
            self.curves.append(self.fit_curve(loop, half))
        loop.edges[i : i + 1] = halves
        loop.smooth[i:i] = [True]
        loop.nodes = np.insert(loop.nodes, i, loop.points[middle], 0)
        self.prune()

    def prune(self) -> None:
        used = sorted({e.curve for loop in self.loops for e in loop.edges})
        for loop in self.loops:
            for edge in loop.edges:
                edge.curve = used.index(edge.curve)
        self.curves = [self.curves[i] for i in used]

    def refine(self, tolerance: float, splits: int) -> None:
        for _ in range(splits):
            total = [len(loop.points) for loop in self.loops]
            bad = [
                (k, i)
                for error, k, i in self.worst()
                if error > tolerance
                and (self.loops[k].edges[i].stop - self.loops[k].edges[i].start) % total[k] > 40
            ]
            if not bad:
                return
            for k, i in sorted(bad[:6], reverse=True):
                self.split(k, i)
            self.solve(2)

    def snap(self, unit: float, largest: float) -> None:
        """Put every radius on the ladder, nearest first, re-solving as the sizes lock."""
        for share in (0.5, 1.0):
            loose = [c for c in self.curves if not c.is_line and not c.locked]

            def miss(curve: Curve) -> float:
                step = np.log(curve.radius / unit) / np.log(RUNG)
                return abs(step - round(step))

            loose.sort(key=miss)
            for curve in loose[: int(np.ceil(len(loose) * share))]:
                step = round(np.log(min(curve.radius, largest) / unit) / np.log(RUNG))
                curve.values[2] = np.log(unit * RUNG**step)
                curve.locked = True
            self.solve(3)


def read_loops(path: Path, sigma: float, smallest: float) -> Drawing:
    tone = tone_image(read_reference(path)[..., ::-1], True)
    drawing = Drawing([], [])
    contours = measure.find_contours(np.pad(tone, 1, constant_values=255), 128)
    for contour in contours:
        contour = contour - 1
        area = 0.5 * np.sum(contour[:-1, 1] * contour[1:, 0] - contour[1:, 1] * contour[:-1, 0])
        if abs(area) < smallest:
            continue
        points = start_at_corner(resample(contour, 1.0), 8)
        spans = explain(points, np.empty((0, 3)), sigma, trim=4)
        loop = Loop(points, [], hole=area > 0)
        at = 0
        for span in spans:
            stop = int(np.hypot(*(points[at + 1 :] - span["to"]).T).argmin()) + at + 1
            if span is spans[-1]:
                stop = len(points)
            loop.edges.append(Edge(0, at, stop % len(points)))
            at = stop
        for edge in loop.edges:
            edge.curve = len(drawing.curves)
            drawing.curves.append(drawing.fit_curve(loop, edge))
        drawing.loops.append(loop)
    drawing.loops.sort(key=lambda loop: -len(loop.points))
    return drawing


def inside(point: np.ndarray, polygon: np.ndarray) -> bool:
    return bool(measure.points_in_poly(point[None], polygon)[0])


def write_mark(drawing: Drawing, path: Path, names: list[str], unit: float) -> None:
    solids = [loop for loop in drawing.loops if not loop.hole]
    names = names + [f"part{i + 1}" for i in range(len(names), len(solids))]
    if len(names) > len(solids) or len(set(names)) < len(names):
        raise SystemExit(f"--shapes needs a different name for each of the {len(solids)} shapes")
    holes_of: dict[int, list[Loop]] = {id(loop): [] for loop in solids}
    for hole in (loop for loop in drawing.loops if loop.hole):
        around = [loop for loop in solids if inside(hole.points[0], loop.points)]
        holes_of[id(min(around, key=lambda loop: np.ptp(loop.points, 0).prod()))].append(hole)
    label, counts = {}, {}
    outlines = {}
    for name, loop in zip(names, solids, strict=True):
        family = [loop, *holes_of[id(loop)]]
        for each in family:
            for edge in each.edges:
                if edge.curve not in label:
                    counts[name] = counts.get(name, 0) + 1
                    label[edge.curve] = f"{name}_{counts[name]}"
        outlines[name] = [outline_of(drawing, each, label) for each in family]
    everything = np.vstack([loop.points for loop in solids])
    low, high = everything.min(0), everything.max(0)
    side = float((high - low).max()) * 1.24
    corner = (low + high) / 2 - side / 2
    lines = [f"const step = (n) => {unit:g} * 10 ** (n / 10);", "", "export default {"]
    lines += [f'  id: "{path.stem}",', f'  title: "{path.stem}",', '  logic: "",']
    lines += [f"  view: [{corner[0]:.0f}, {corner[1]:.0f}, {side:.0f}, {side:.0f}],"]
    lines += [
        '  theme: { paper: "#fafafc", ink: "#0b0b0d", guide: "#d8432f" },',
        "  curves: {",
    ]
    for index, name in label.items():
        lines.append(f"    {json.dumps(name)}: {curve_text(drawing.curves[index], unit)},")
    lines += ["  },", "  shapes: ["]
    for name, (outer, *holes) in outlines.items():
        tail = f", holes: {json.dumps(holes)}" if holes else ""
        lines.append(f"    {{ name: {json.dumps(name)}, outline: {json.dumps(outer)}{tail} }},")
    path.write_text("\n".join([*lines, "  ],", "};", ""]))


def curve_text(curve: Curve, unit: float) -> str:
    if curve.is_line:
        angle, offset = curve.values
        normal = np.array([np.cos(angle), np.sin(angle)])
        middle, along = (
            curve.origin + normal * offset,
            np.array([-normal[1], normal[0]]),
        )
        a, b = middle - along * 20, middle + along * 20
        return f"{{ from: [{a[0]:.2f}, {a[1]:.2f}], to: [{b[0]:.2f}, {b[1]:.2f}] }}"
    rung = round(np.log(curve.radius / unit) / np.log(RUNG))
    return f"{{ centre: [{curve.values[0]:.2f}, {curve.values[1]:.2f}], r: step({rung}) }}"


def outline_of(drawing: Drawing, loop: Loop, label: dict[int, str]) -> list | str:
    if len(loop.edges) == 1 and not drawing.curves[loop.edges[0].curve].is_line:
        return label[loop.edges[0].curve]
    outline = []
    for edge, node in zip(loop.edges, loop.nodes, strict=True):
        curve, points = drawing.curves[edge.curve], samples(loop, edge)
        sign = ""
        if not curve.is_line:
            sign = "+" if turning(curve, points) > 0 else "-"
        outline.append([sign + label[edge.curve], [round(float(v), 2) for v in node]])
    return outline


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("sketch", type=Path)
    parser.add_argument("mark", type=Path, help="the .js file to write")
    parser.add_argument("--shapes", default="", help="names for the shapes, largest first")
    parser.add_argument(
        "--tolerance", type=float, default=2.0, help="how far an edge may stray, px"
    )
    parser.add_argument("--sigma", type=float, default=2.0, help="higher gives fewer, longer arcs")
    parser.add_argument(
        "--share", type=float, default=3.0, help="arcs this close share a circle, px"
    )
    parser.add_argument("--corner", type=float, default=24, help="joins turning less are smooth")
    parser.add_argument("--unit", type=float, default=10, help="radius at the foot of the ladder")
    parser.add_argument("--min-area", type=float, default=120)
    args = parser.parse_args()

    drawing = read_loops(args.sketch, args.sigma, args.min_area)
    drawing.mark_smooth(args.corner)
    drawing.solve(2)
    drawing.refine(args.tolerance, 4)
    drawing.settle()
    drawing.share(args.share)
    drawing.solve(2)
    drawing.snap(args.unit, 1000)
    drawing.refine(args.tolerance * 1.5, 2)
    drawing.snap(args.unit, 1000)
    drawing.settle()
    names = [name for name in args.shapes.split(",") if name]
    write_mark(drawing, args.mark, names, args.unit)
    circles = [c.radius for c in drawing.curves if not c.is_line]
    edges = sum(len(loop.edges) for loop in drawing.loops)
    radii = len({round(r, 3) for r in circles})
    print(
        f"{args.mark.stem}: {edges} edges on {len(drawing.curves)} curves, "
        f"{radii} radii, furthest stray {drawing.furthest_stray():.1f} px"
    )


if __name__ == "__main__":
    main()
