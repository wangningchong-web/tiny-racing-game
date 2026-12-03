// The circuit: one closed loop defined by control points and baked into a dense centreline.
// Shape, clockwise from the start/finish line on the bottom straight: a long straight, a fast
// right-hand sweeper, a tight chicane across the top, then a slow hairpin on the left that
// rewards braking early. Everything else (physics, rivals, renderer) asks this module where
// the road is: nearest centreline sample, lateral offset, curvature ahead, point at progress.
import { TRACK } from './config.js';

/** Control points of the centreline, in driving order. The start/finish line sits at point 0. */
const CONTROL_POINTS = [
  [330, 592],
  [620, 592],
  [880, 592],
  [1046, 548],
  [1128, 428],
  [1072, 300],
  [928, 216],
  [792, 262],
  [664, 188],
  [520, 148],
  [348, 164],
  [224, 248],
  [178, 380],
  [212, 502],
];

/** One Catmull-Rom segment from p1 to p2, shaped by its neighbours p0 and p3. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Wrap an angle to [-PI, PI]. */
export function wrapAngle(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

/**
 * Bake the circuit: `samples` points around the loop, each with its tangent (direction of
 * travel), its left normal, and a smoothed curvature (radians of turn per pixel). Progress
 * everywhere in the game is measured in samples, so one lap is exactly `samples` long.
 */
export function buildTrack() {
  const count = TRACK.samples;
  const perSegment = Math.max(4, Math.round(count / CONTROL_POINTS.length));
  const raw = [];
  for (let s = 0; s < CONTROL_POINTS.length; s += 1) {
    const p0 = CONTROL_POINTS[(s - 1 + CONTROL_POINTS.length) % CONTROL_POINTS.length];
    const p1 = CONTROL_POINTS[s];
    const p2 = CONTROL_POINTS[(s + 1) % CONTROL_POINTS.length];
    const p3 = CONTROL_POINTS[(s + 2) % CONTROL_POINTS.length];
    for (let i = 0; i < perSegment; i += 1) raw.push(catmullRom(p0, p1, p2, p3, i / perSegment));
  }
  const n = raw.length;
  const points = new Array(n);
  let length = 0;
  for (let i = 0; i < n; i += 1) {
    const [x, y] = raw[i];
    const [nx, ny] = raw[(i + 1) % n];
    const segLen = Math.hypot(nx - x, ny - y);
    length += segLen;
    points[i] = { x, y, segLen, tx: 0, ty: 0, nx: 0, ny: 0, curvature: 0 };
  }
  for (let i = 0; i < n; i += 1) {
    const prev = points[(i - 1 + n) % n];
    const next = points[(i + 1) % n];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const d = Math.hypot(dx, dy) || 1;
    points[i].tx = dx / d;
    points[i].ty = dy / d;
    points[i].nx = -points[i].ty;
    points[i].ny = points[i].tx;
  }
  // Curvature: heading change across a short window, smoothed so corner speed targets are stable.
  const rawCurv = new Array(n);
  for (let i = 0; i < n; i += 1) {
    const a = points[(i - 3 + n) % n];
    const b = points[(i + 3) % n];
    const turn = Math.abs(wrapAngle(Math.atan2(b.ty, b.tx) - Math.atan2(a.ty, a.tx)));
    rawCurv[i] = turn / Math.max(1, a.segLen * 6);
  }
  for (let i = 0; i < n; i += 1) {
    let sum = 0;
    for (let k = -4; k <= 4; k += 1) sum += rawCurv[(i + k + n) % n];
    points[i].curvature = sum / 9;
  }
  return { points, count: n, length, halfWidth: TRACK.halfWidth, barrier: TRACK.halfWidth + TRACK.barrierMargin };
}

/**
 * The centreline sample nearest to (x, y), searched in a window around `hint` (the car's last
 * sample) and widened to the whole loop if the window misses. Returns the sample index, the
 * signed lateral offset (positive = left of travel), and the distance.
 */
export function nearestSample(track, x, y, hint) {
  const n = track.count;
  let best = -1;
  let bestDist = Infinity;
  const consider = (i) => {
    const p = track.points[i];
    const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  };
  if (hint >= 0) {
    for (let k = -40; k <= 40; k += 1) consider((hint + k + n) % n);
    if (bestDist > 160 * 160) {
      best = -1;
      bestDist = Infinity;
    }
  }
  if (best === -1) {
    for (let i = 0; i < n; i += 1) consider(i);
  }
  const p = track.points[best];
  const lateral = (x - p.x) * p.nx + (y - p.y) * p.ny;
  return { index: best, lateral, distance: Math.sqrt(bestDist) };
}

/** The point at fractional progress `prog` (in samples, wraps), offset sideways by `lateral`. */
export function pointAt(track, prog, lateral) {
  const n = track.count;
  const wrapped = ((prog % n) + n) % n;
  const i = Math.floor(wrapped);
  const frac = wrapped - i;
  const a = track.points[i];
  const b = track.points[(i + 1) % n];
  const x = a.x + (b.x - a.x) * frac + a.nx * lateral;
  const y = a.y + (b.y - a.y) * frac + a.ny * lateral;
  return { x, y, tx: a.tx, ty: a.ty, nx: a.nx, ny: a.ny };
}

/** The sharpest curvature in the next `aheadSamples` samples from `index`: what a driver brakes for. */
export function curvatureAhead(track, index, aheadSamples) {
  const n = track.count;
  let worst = 0;
  for (let k = 0; k < aheadSamples; k += 3) {
    const c = track.points[(index + k) % n].curvature;
    if (c > worst) worst = c;
  }
  return worst;
}

/** The start/finish line: sample 0's point, tangent and normal, for painting and lap checks. */
export function startLine(track) {
  const p = track.points[0];
  return { x: p.x, y: p.y, tx: p.tx, ty: p.ty, nx: p.nx, ny: p.ny };
}
