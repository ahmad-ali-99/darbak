/** Position along a route: pure maths, unit-testable. */
import type { Route } from './brain';
const rad = Math.PI / 180;
export class Track {
  pts: [number, number][] = []; cum: number[] = [0]; stepAt: number[]; edgeAt: number[]; len: number; s = 0; private i = 0;
  constructor(public r: Route) {
    for (let i = 0; i < r.g.length; i += 2) this.pts.push([r.g[i] / 1e6, r.g[i + 1] / 1e6]);
    if (this.pts.length === 1) this.pts.push(this.pts[0]);
    for (let i = 1; i < this.pts.length; i++) this.cum.push(this.cum[i - 1] + this.dist(this.pts[i - 1], this.pts[i]));
    this.len = this.cum[this.cum.length - 1]; this.stepAt = r.s.map(s => this.cum[s.p]); this.edgeAt = r.e.map(e => this.cum[e[1]]);
  }
  dist(a: number[], b: number[]) { return Math.hypot((b[0] - a[0]) * Math.cos((a[1] + b[1]) / 2 * rad), b[1] - a[1]) * 111195; }
  /** snap a fix to the route ahead of us; returns metres off the line */
  project(x: number, y: number, h: number): number {
    let best = Infinity, bs = this.s, bi = this.i, off = Infinity; const k = Math.cos(y * rad);
    for (let i = Math.max(0, this.i - 4); i < this.pts.length - 1; i++) {
      if (this.cum[i] > this.s + 1500 && best < Infinity) break;
      const [ax, ay] = this.pts[i], [bx, by] = this.pts[i + 1], dx = (bx - ax) * k, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((x - ax) * k * dx + (y - ay) * dy) / l2)) : 0;
      const d = Math.hypot((x - ax) * k - dx * t, y - ay - dy * t) * 111195, s = this.cum[i] + (this.cum[i + 1] - this.cum[i]) * t;
      const turn = h >= 0 && l2 ? Math.abs(((h - Math.atan2(dx, dy) / rad + 540) % 360 + 360) % 360 - 180) : 0;
      // a loop or the opposite carriageway can be nearer than our own road: heading and progress decide
      const score = d + (turn > 100 ? 40 : turn > 60 ? 12 : 0) + Math.max(0, s - this.s - 250) * .02 + Math.max(0, this.s - s) * .3;
      if (score < best) { best = score; bs = s; bi = i; off = d + (turn > 120 && d > 3 ? 25 : 0); }
    }
    this.s = bs; this.i = bi; return off;
  }
  at(s: number): { x: number; y: number; b: number } {
    s = Math.max(0, Math.min(this.len, s)); let lo = 0, hi = this.cum.length - 1; while (lo < hi - 1) { const m = (lo + hi) >> 1; if (this.cum[m] <= s) lo = m; else hi = m; }
    const a = this.pts[lo], b = this.pts[hi], l = this.cum[hi] - this.cum[lo], t = l ? (s - this.cum[lo]) / l : 0; return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, b: (Math.atan2((b[0] - a[0]) * Math.cos(a[1] * rad), b[1] - a[1]) / rad + 360) % 360 };
  }
  edge(s = this.s) { let lo = 0, hi = this.edgeAt.length; while (lo < hi - 1) { const m = (lo + hi) >> 1; if (this.edgeAt[m] <= s) lo = m; else hi = m; } return lo; }
  /** seconds left */
  left() { const i = this.edge(), e = this.r.e, end = this.edgeAt[i + 1] ?? this.len, l = end - this.edgeAt[i]; let t = l > 0 ? e[i][2] * Math.max(0, end - this.s) / l : 0; const sum = e.reduce((a, q) => a + q[2], 0), turns = Math.max(0, this.r.t - sum) * (1 - this.s / this.len); for (let j = i + 1; j < e.length; j++) t += e[j][2]; return t + turns; }
  next() { const i = this.stepAt.findIndex((s, j) => j > 0 && s > this.s + 4); return i < 0 ? this.r.s.length - 1 : i; }
  slice(a: number, b: number): [number, number][] { const p = this.at(a), q = this.at(b), o: [number, number][] = [[p.x, p.y]]; for (let i = 0; i < this.pts.length; i++) if (this.cum[i] > a && this.cum[i] < b) o.push(this.pts[i]); o.push([q.x, q.y]); return o; }
}
/** which announcement distances suit this speed */
export const cues = (v: number) => v > 22 ? [2000, 800, 300] : v > 13 ? [1000, 400, 120] : [500, 200, 50];
export const level = (kph: number, free: number) => { const q = kph / Math.max(free, 5); return q >= .72 ? 0 : q >= .48 ? 1 : q >= .25 ? 2 : 3; };
