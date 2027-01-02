/** Where we are, how fast and which way: between the fixes as well as at them.
 *  Place and velocity are kept together, so a moving car is not drawn behind itself. The speed the satellites measure is trusted more than
 *  the difference of two places, and a turn is felt by the phone before the next fix arrives. Arithmetic only; measured by e2e/motion.mjs. */
export interface Raw { x: number; y: number; acc: number; /** course in degrees, speed in m/s; null when the phone does not say */ h: number | null; v: number | null; /** when it was measured, by the phone's clock */ t?: number | null }
export interface Pose { x: number; y: number; h: number; v: number }
const WN = 2.6, TH = .45, SP = .7, rad = Math.PI / 180, M = 111195; export const wrap = (a: number) => ((a + 540) % 360 + 360) % 360 - 180;
/** how far the phone has turned to the right, remembered for a few seconds */
class Turned {
  private l: [number, number][] = []; private sum = 0;
  add(t: number, d: number) { this.sum += d; this.l.push([t, this.sum]); if (this.l.length > 700) this.l.splice(0, 200); }
  private at(t: number) { const l = this.l; if (!l.length || t <= l[0][0]) return l[0]?.[1] ?? 0; if (t >= l[l.length - 1][0]) return this.sum; let a = 0, b = l.length - 1; while (b - a > 1) { const m = a + b >> 1; if (l[m][0] <= t) a = m; else b = m; } return l[a][1] + (l[b][1] - l[a][1]) * (t - l[a][0]) / Math.max(1, l[b][0] - l[a][0]); }
  since(a: number, b: number) { return this.at(b) - this.at(a); }
  /** still being fed? */
  live(t: number) { const q = this.l[this.l.length - 1]; return !!q && t - q[0] < 400; }
}
/** Phones disagree about the signs and the order of their axes, and a phone in the hand turns without the car. So nothing is believed at first:
 *  each way of reading the sensor is compared with the turns the satellites see, and used only once it has agreed with them. */
export class Sense {
  n: number; ways: Turned[]; private xy: number[]; private xx: number[]; private yy: number[];
  constructor(n: number, was?: number[][]) { this.n = n; this.ways = Array.from({ length: n }, () => new Turned()); this.xy = was?.[0] ?? Array(n).fill(0); this.xx = was?.[1] ?? Array(n).fill(0); this.yy = was?.[2] ?? Array(n).fill(0); }
  add(t: number, d: number[]) { d.forEach((v, i) => this.ways[i].add(t, v)); }
  /** the satellites saw a turn of d degrees between two moments */
  learn(a: number, b: number, d: number) { for (let i = 0; i < this.n; i++) { const g = this.ways[i].since(a, b), keep = .97; if (Math.abs(g) < 3 && Math.abs(d) < 3) continue; this.xy[i] = this.xy[i] * keep + g * d; this.xx[i] = this.xx[i] * keep + g * g; this.yy[i] = this.yy[i] * keep + d * d; } }
  /** which way of reading is right, and its sign; null while unsure */
  get best(): { i: number; s: number } | null { let o: { i: number; s: number } | null = null, top = .93; for (let i = 0; i < this.n; i++) { if (this.xx[i] < 900) continue; const r = this.xy[i] / Math.sqrt(this.xx[i] * this.yy[i] + 1e-9), g = this.xy[i] / this.xx[i]; if (Math.abs(r) > top && Math.abs(g) > .7 && Math.abs(g) < 1.4) { top = Math.abs(r); o = { i, s: Math.sign(g) }; } } return o; }
  turned(a: number, b: number) { const q = this.best; return q && this.ways[q.i].live(b) ? this.ways[q.i].since(a, b) * q.s : 0; }
  get memory() { return [this.xy, this.xx, this.yy].map(l => l.map(v => Math.round(v))); }
}
export class Motion {
  private x0 = 0; private y0 = 0; private k = 1; private e = 0; private n = 0; private ve = 0; private vn = 0;
  /** how unsure we are: of the place, of both together, of the velocity */
  private pp = 0; private pv = 0; private vv = 0; private rest: [number, number] | null = null; private odd: { x: number; y: number; t: number }[] = []; private last: { h: number; t: number; v: number } | null = null; private acc_ = 0; private seen: { e: number; n: number; t: number }[] = [];
  private spin = 0; private stir = 0; t = 0; h = -1; still = true; acc = 999; on = false; sense: Sense | null = null;
  private set(p: Raw, t: number, acc: number) { this.x0 = p.x; this.y0 = p.y; this.k = Math.cos(p.y * rad); this.e = this.n = this.ve = this.vn = 0; this.pp = acc * acc; this.pv = 0; this.vv = 25; this.rest = null; this.odd = []; this.acc_ = 0; this.seen = []; this.t = t; this.on = true; this.acc = acc; const v = p.v ?? 0; if (v > .8 && p.h !== null && p.h >= 0) { this.ve = v * Math.sin(p.h * rad); this.vn = v * Math.cos(p.h * rad); this.vv = .3; this.h = p.h; this.still = false; } else this.still = true; }
  private turn(d: number) { if (!d) return; const c = Math.cos(d * rad), s = Math.sin(d * rad), e = this.ve; this.ve = e * c + this.vn * s; this.vn = this.vn * c - e * s; }
  /** speed from the last seconds of places, for phones that report none: noise averages out, real movement does not */
  private pace(acc: number) { const l = this.seen; if (l.length < 3) return 0; const n = Math.max(1, l.length >> 1), avg = (q: typeof l) => ({ e: q.reduce((a, r) => a + r.e, 0) / q.length, n: q.reduce((a, r) => a + r.n, 0) / q.length, t: q.reduce((a, r) => a + r.t, 0) / q.length }), a = avg(l.slice(0, n)), b = avg(l.slice(-n)), d = Math.hypot(b.e - a.e, b.n - a.n); return d < acc * .75 ? 0 : d / Math.max(.5, (b.t - a.t) / 1000); }
  /** a new fix. Returns false when it was not believable */
  fix(p: Raw, t: number, foot = false): boolean {
    const acc = Math.max(3, p.acc || 30); let v = p.v ?? -1, h = p.h ?? -1; if (Number.isNaN(v)) v = -1; if (Number.isNaN(h)) h = -1;
    if (!this.on || t - this.t > 20000) { this.set(p, t, acc); return true; }
    const e = (p.x - this.x0) * this.k * M, n = (p.y - this.y0) * M, dt = Math.max(.02, (t - this.t) / 1000); this.seen = [...this.seen.filter(q => t - q.t < 6500), { e, n, t }]; const slow = this.pace(acc);
    // standing: average quietly in the background and leave the arrow exactly where it is
    const d = Math.hypot(e - this.e, n - this.n), calm = v >= 0 ? v < .6 && (slow === 0 || v < .25) : slow === 0; this.stir = calm ? 0 : this.stir + 1;
    // a phone that reports no speed may only seem to move: it has to seem so three times running
    const quiet = calm || v < 0 && this.still && this.stir < 3 && d < Math.max(20, acc * 1.5);
    if (quiet && d < Math.max(20, acc * 2)) {
      this.ve = this.vn = 0; this.vv = .25; this.pv = 0; this.acc_ = 0; this.t = t; this.acc = acc; this.odd = []; this.last = null; this.still = true;
      this.rest = this.rest ? [this.rest[0] + (e - this.rest[0]) * .15, this.rest[1] + (n - this.rest[1]) * .15] : [e, n]; if (Math.hypot(this.rest[0] - this.e, this.rest[1] - this.n) > Math.max(10, acc * .9)) { [this.e, this.n] = this.rest; this.rest = null; this.pp = acc * acc / 4; } return true;
    }
    if (this.still) { this.still = false; this.pp = Math.max(this.pp, acc * acc * (v < 0 ? .3 : .6)); this.vv = 9; if (this.rest) this.rest = null; }
    // forward to the moment of this fix, round the bend if the phone felt one
    const felt = foot ? 0 : this.sense?.turned(this.t, t) ?? 0, e0 = this.ve, n0 = this.vn, q = foot ? .8 : 12; this.turn(felt); this.e += (e0 + this.ve) / 2 * dt; this.n += (n0 + this.vn) / 2 * dt; this.pp += 2 * dt * this.pv + dt * dt * this.vv + q * dt ** 3 / 3; this.pv += dt * this.vv + q * dt * dt / 2; this.vv += q * dt;
    // cell-tower fixes and impossible leaps are left out. If they keep coming and agree with each other (out of a tunnel), we start afresh from there, already moving the way they move
    const off = Math.hypot(e - this.e, n - this.n); if (off > 60 && off > 5 * Math.sqrt(this.pp + acc * acc / 2) || acc > 80 && this.acc < 40) {
      this.t = t; const l = this.odd = [...this.odd.slice(-4), { x: p.x, y: p.y, t }], a = l[0], dx = (p.x - a.x) * this.k * M, dy = (p.y - a.y) * M, s = Math.max(.1, (t - a.t) / 1000), run = Math.hypot(dx, dy); if (l.length < (acc < 30 && run / s < 60 ? 3 : 4)) return false;
      this.set(p, t, acc); if (v < 0 && run > acc * 1.5 && run / s < 60) { this.ve = dx / s; this.vn = dy / s; this.vv = 6; this.still = false; this.h = (Math.atan2(dx, dy) / rad + 360) % 360; } return true;
    } this.odd = [];
    const was = Math.hypot(this.ve, this.vn);
    if (v >= 0 && (h >= 0 || v < .6)) { const s = .3 + .012 * v + Math.max(0, acc - 12) / 50, de = v * Math.sin(Math.max(0, h) * rad) - this.ve, dn = v * Math.cos(Math.max(0, h) * rad) - this.vn;
      // a difference no larger than the satellites' own trembling moves us a little; a real change moves us at once
      const w = Math.min(1, Math.max(.3, (Math.hypot(de, dn) / (WN * s)) ** 2)), R = s * s, S = this.vv + R, a = this.pv / S * w, b = this.vv / S * w; this.e += a * de; this.n += a * dn; this.ve += b * de; this.vn += b * dn; this.pp -= a * this.pv; this.pv -= b * this.pv; this.vv -= b * this.vv; }
    { const R = acc * acc * (v >= 0 ? .8 : .25), S = this.pp + R, a = this.pp / S, b = this.pv / S, de = e - this.e, dn = n - this.n; this.e += a * de; this.n += a * dn; this.ve += b * de; this.vn += b * dn; this.vv -= b * this.pv; this.pv -= a * this.pv; this.pp -= a * this.pp; }
    const s = Math.hypot(this.ve, this.vn); if (v >= 0) { const g = Math.max(-5, Math.min(4, (s - was) / dt)); this.acc_ += (g - this.acc_) * .8; } else this.acc_ = 0;
    if (s > (foot ? .5 : 1.1)) this.h = (Math.atan2(this.ve, this.vn) / rad + 360) % 360;
    // teach the turning sense what really happened
    if (this.sense && h >= 0 && v > 3.5 && acc < 25) { if (this.last && t - this.last.t < 2600) this.sense.learn(this.last.t, t, wrap(h - this.last.h)); }
    // without that sense a bend is carried on for a moment as it began
    if (h >= 0 && v > 3 && acc < 30) { const d = this.last ? wrap(h - this.last.h) / Math.max(.2, (t - this.last.t) / 1000) : 0; this.spin = Math.abs(d) > 5 && Math.abs(d) < 60 ? d : 0; this.last = { h, t, v }; } else { this.last = null; this.spin = 0; }
    this.t = t; this.acc = acc; return true;
  }
  /** this very moment. far: how many seconds we may go on without news */
  pose(t: number, far = 1.8): Pose {
    const age = Math.max(0, Math.min(far, (t - this.t) / 1000)), th = TH + .018 * Math.hypot(this.ve, this.vn), push = this.acc_ * Math.min(1, Math.max(0, Math.abs(this.acc_) / th - 1)), felt = this.still ? 0 : this.sense?.best ? this.sense.turned(this.t, Math.min(t, this.t + far * 1000)) : this.spin * Math.min(age, 1) * SP, v0 = Math.hypot(this.ve, this.vn); if (this.still || v0 < .05) return { x: this.x0 + this.e / M / this.k, y: this.y0 + this.n / M, h: this.h, v: 0 };
    const v = Math.max(0, v0 + push * Math.min(age, 1.2)), a = Math.atan2(this.ve, this.vn) + felt / 2 * rad, d = (v0 + v) / 2 * age; return { x: this.x0 + (this.e + Math.sin(a) * d) / M / this.k, y: this.y0 + (this.n + Math.cos(a) * d) / M, h: this.h < 0 ? -1 : (this.h + felt + 720) % 360, v };
  }
}
