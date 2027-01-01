/** On foot or in the car? Told from speed, and from the rhythm of steps when the phone has a motion sensor. Nothing here leaves the phone. */
import type { Fix } from './geo';
let peaks: number[] = [], base = 9.8, up = false, felt = 0, listening = false;
function shake(e: DeviceMotionEvent) {
  const a = e.accelerationIncludingGravity; if (!a || a.x === null || a.y === null || a.z === null) return; const now = Date.now(), m = Math.hypot(a.x, a.y, a.z); felt = now; base += (m - base) * .04; const d = m - base;
  if (!up && d > 1.1) { up = true; if (!peaks.length || now - peaks[peaks.length - 1] > 280) peaks.push(now); if (peaks.length > 14) peaks.shift(); } else if (up && d < .3) up = false;
}
/** an even beat of 1.2 to 2.8 steps a second, still going on. Bumps in the road have no beat */
export function steps(now = Date.now()): boolean {
  const p = peaks.filter(t => now - t < 6500); if (p.length < 6 || now - p[p.length - 1] > 1600) return false; const g = p.slice(1).map((t, i) => t - p[i]), m = g.reduce((a, b) => a + b, 0) / g.length; return m > 350 && m < 850 && Math.sqrt(g.reduce((a, b) => a + (b - m) ** 2, 0) / g.length) < m * .32;
}
export interface Gait { foot: boolean; /** has really driven since the last change */ drove: number; car: { x: number; y: number } | null }
export const gait: Gait = { foot: false, drove: 0, car: null };
let fast = 0, slow = 0, since: Fix | null = null, old: Fix | null = null;
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot((b.x - a.x) * Math.cos(a.y * Math.PI / 180), b.y - a.y) * 111195;
export function begin(foot: boolean) { gait.foot = foot; if (!listening && 'DeviceMotionEvent' in window) { listening = true; addEventListener('devicemotion', shake); } }
/** returns true when it just changed. calm: in the middle of a car trip, where a jam looks like walking */
export function feel(f: Fix, calm: boolean): boolean {
  const now = Date.now(), sensor = now - felt < 4000, st = sensor && steps(now), d = old ? dist(old, f) : 0; old = f; if (f.acc > 60) return false;
  if (!gait.foot) {
    if (f.v > 2.8 && d < 400) gait.drove += d; if (!st) gait.car = { x: f.x, y: f.y };
    // with a sensor: a steady beat. Without one: a long stretch at walking pace with no stop, longer still during a trip
    if (st && f.v < 3) { if (++slow >= 3) return turn(true); } else if (sensor || f.v < .45 || f.v > 2.3) { slow = 0; since = null; }
    else { since ??= f; if (now - since.at > (calm ? 75_000 : 25_000) && dist(since, f) > 20) { gait.car = { x: since.x, y: since.y }; return turn(true); } }
  } else if (!st && f.v > 4.2 || f.v > 7) { if (++fast >= 3) return turn(false); } else if (f.v < 3) fast = 0;
  return false;
}
function turn(foot: boolean) { gait.foot = foot; fast = slow = 0; since = null; if (!foot) gait.drove = 0; return true; }
