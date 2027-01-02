/** What the phone feels: how fast it is being turned, and which way it faces. Nothing here leaves the phone. */
import { Sense } from './motion';
const KEY = 'darbak-sense', rad = Math.PI / 180; let was: number[][] | undefined; try { was = JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? undefined; } catch { /* learn again */ }
/** two orders of the axes: the standard's, and the one iPhones use */
export const sense = new Sense(2, was);
let up: number[] | null = null, at = 0, handled = -1e9, saved = Date.now(), on = false;
function shake(e: DeviceMotionEvent) {
  const g = e.accelerationIncludingGravity, r = e.rotationRate; if (!g || g.x === null || g.y === null || g.z === null) return; const dt = at ? Math.min(.25, Math.max(0, (e.timeStamp - at) / 1000)) : 0; at = e.timeStamp; const q = [g.x, g.y, g.z]; up = up ? up.map((v, i) => v + (q[i] - v) * Math.min(1, dt / .8)) : q;
  if (!r || r.alpha === null || !dt) return; const a = r.alpha, b = r.beta ?? 0, c = r.gamma ?? 0, n = Math.hypot(...up) || 1, u = up.map(v => v / n), d1 = b * u[0] + c * u[1] + a * u[2], d2 = a * u[0] + b * u[1] + c * u[2], all = Math.hypot(a, b, c), now = Date.now();
  // picked up, or turned in the hand: that is not the car turning
  if (all > 110 || all > 30 && Math.max(Math.abs(d1), Math.abs(d2)) < all * .75) handled = now; sense.add(now, now - handled > 1200 ? [-d1 * dt, -d2 * dt] : [0, 0]);
  if (now - saved > 60_000) { saved = now; if (sense.best) try { localStorage.setItem(KEY, JSON.stringify(sense.memory)); } catch { /* full */ } }
}
/** the compass: a direction that is smoothed as an arrow, so that north is no special case. Iraq's magnetic north lies about 4.8 degrees east of the true one */
let e_ = 0, n_ = 0, faceAt = 0, faceT = 0; const EAST = 4.8;
function face(o: DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number }) {
  const turn = screen.orientation?.angle ?? (window as any).orientation ?? 0; let h: number;
  if (typeof o.webkitCompassHeading === 'number') { const s = o.webkitCompassAccuracy ?? 0; if (s < 0 || s > 55) return; h = o.webkitCompassHeading + turn; }
  else {
    if (!o.absolute && o.type !== 'deviceorientationabsolute' || o.alpha === null || o.beta === null || o.gamma === null) return; const a = o.alpha * rad, b = o.beta * rad, c = o.gamma * rad, t = turn * rad, [sa, ca, sb, cb, sc, cc] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(c), Math.cos(c)];
    // the top of the screen when it lies flat, the back of the phone when it is held up; leaning between the two they agree
    const X = [ca * cc - sa * sb * sc, cc * sa + ca * sb * sc], Y = [-cb * sa, ca * cb], Z = [cc * sa * sb + ca * sc, sa * sc - ca * cc * sb], top = [Y[0] * Math.cos(t) + X[0] * Math.sin(t), Y[1] * Math.cos(t) + X[1] * Math.sin(t)], east = top[0] - Z[0], north = top[1] - Z[1]; if (Math.hypot(east, north) < .15) return; h = Math.atan2(east, north) / rad;
  }
  const now = o.timeStamp, k = faceT ? 1 - Math.exp(-Math.max(0, now - faceT) / 130) : 1, q = (h + EAST) * rad; faceT = now; faceAt = Date.now(); e_ += (Math.sin(q) - e_) * k; n_ += (Math.cos(q) - n_) * k;
}
/** which way the phone faces, in degrees from true north; -1 when it does not know */
export const facing = () => Date.now() - faceAt < 1500 && Math.hypot(e_, n_) > .5 ? (Math.atan2(e_, n_) / rad + 360) % 360 : -1;
export function listen() { if (on) return; on = true; addEventListener('devicemotion', shake, { passive: true }); addEventListener('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' as 'deviceorientation' : 'deviceorientation', face as EventListener, { passive: true }); }
/** iPhones let a page feel movement only after a touch and a question of their own; asked once */
let asked = false; export async function ask() { const M = (window as any).DeviceMotionEvent, O = (window as any).DeviceOrientationEvent; if (asked || typeof M?.requestPermission !== 'function') return; asked = true; try { await Promise.all([M.requestPermission(), O?.requestPermission?.()]); } catch { /* refused: everything works without it */ } }
