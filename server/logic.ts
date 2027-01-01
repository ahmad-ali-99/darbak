/** Pure rules (no Cloudflare APIs) so they can be unit-tested. */
export interface Report { id: string; k: string; x: number; y: number; key: number; at: number; exp: number; up: number; down: number }
const M = 60_000;
export const TTL: Record<string, number> = { accident: 60 * M, closed: 240 * M, jam: 30 * M, checkpoint: 45 * M, hole: 7 * 1440 * M, water: 360 * M };
export const metres = (ax: number, ay: number, bx: number, by: number) => Math.hypot((bx - ax) * Math.cos((ay + by) / 2 * Math.PI / 180), by - ay) * 111195;
export function check(m: any): m is { k: string; x: number; y: number; key: number } {
  return !!m && Object.hasOwn(TTL, m.k) && Number.isFinite(m.x) && Number.isFinite(m.y) && m.x > 38.7 && m.x < 48.8 && m.y > 29 && m.y < 37.5 && Number.isInteger(m.key) && m.key >= 0 && m.key < 2 ** 32;
}
/** where the map opens when a phone does not know its place. Older apps let people report from there: dozens of "closed roads" on one innocent street */
export const nowhere = (x: number, y: number) => metres(x, y, 44.387, 33.312) < 60;
/** same thing reported nearby = a confirmation, not a second pin */
export const twin = (all: Iterable<Report>, m: { k: string; x: number; y: number }) => { for (const r of all) if (r.k === m.k && metres(r.x, r.y, m.x, m.y) < 150) return r; };
/** returns false when the report should disappear */
export function vote(r: Report, up: boolean, now: number): boolean {
  if (up) { r.up++; r.exp = Math.max(r.exp, now + TTL[r.k]); return true; }
  r.down++; if (r.down >= 2 && r.down >= r.up) return false;
  r.exp = Math.min(r.exp, now + TTL[r.k] / 3); return true;
}
/** Road speeds from phones. Published only when MIN different phones agree, and nobody can be singled out. */
export class Speeds {
  private m = new Map<number, Map<string, [kph: number, at: number, home: string]>>(); private pub = new Map<number, [number, number]>(); private dirty = new Set<number>();
  constructor(private min = 2, private keep = 5 * M) {}
  /** home: the connection the phone came through. Phones behind one connection speak with one voice, so nobody can invent a jam alone */
  add(who: string, s: unknown, now: number, home = who) {
    if (!Array.isArray(s)) return;
    for (const q of s.slice(0, 20)) {
      if (!Array.isArray(q)) continue; const [k, v] = q; if (!Number.isInteger(k) || k < 0 || k >= 2 ** 32 || !(v >= 0 && v <= 180)) continue;
      let e = this.m.get(k); if (!e) this.m.set(k, e = new Map()); const o = e.get(who); e.set(who, [o && now - o[1] < 60_000 ? o[0] * .4 + v * .6 : v, now, home]); this.dirty.add(k);
    }
  }
  private value(k: number, now: number): [number, number] | null {
    const e = this.m.get(k); if (!e) return null; for (const [w, q] of e) if (now - q[1] > this.keep) e.delete(w);
    if (!e.size) { this.m.delete(k); return null; } const by = new Map<string, number[]>(); for (const q of e.values()) { const l = by.get(q[2]); if (!l) by.set(q[2], [q[0]]); else if (l.length < 2) l.push(q[0]); } if (by.size < this.min) return null;
    const v = [...by.values()].flat().sort((a, b) => a - b), h = v.length >> 1; return [Math.round(v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2), v.length];
  }
  /** changes since the last call; kph -1 = no longer known */
  diff(now: number): [number, number, number][] {
    const o: [number, number, number][] = [];
    for (const k of new Set([...this.dirty, ...this.pub.keys()])) {
      const v = this.value(k, now), p = this.pub.get(k);
      if (!v) { if (p) { this.pub.delete(k); o.push([k, -1, 0]); } } else if (!p || Math.abs(p[0] - v[0]) >= 3 || p[1] !== v[1]) { this.pub.set(k, v); o.push([k, v[0], v[1]]); }
    }
    this.dirty.clear(); return o;
  }
  all(): [number, number, number][] { return [...this.pub].map(([k, v]) => [k, v[0], v[1]]); }
  get size() { return this.m.size; }
}
export class Limit { private m = new Map<string, number[]>(); constructor(private n: number, private per: number) {} ok(k: string, now: number) { const a = (this.m.get(k) ?? []).filter(t => now - t < this.per); if (a.length >= this.n) { this.m.set(k, a); return false; } a.push(now); this.m.set(k, a); if (this.m.size > 5000) this.m.clear(); return true; } }

/** Baghdad hour, workday or weekend (Friday, Saturday): 48 slots */
export const slot = (now: number) => { const d = new Date(now + 3 * 3600_000), w = d.getUTCDay(); return (w === 5 || w === 6 ? 24 : 0) + d.getUTCHours(); };
/** Learns the usual speed of each road for each slot, only from speeds that were already public (two phones or more). */
export class Usual {
  private add = new Map<string, [number, number, number]>();
  see(k: number, kph: number, now: number) { const s = slot(now), id = `${s}:${k}`, e = this.add.get(id); if (e) { e[1] += kph; e[2]++; } else this.add.set(id, [k, kph, 1]); }
  /** merged rows to store, then forget: [slot, key, average, weight]; weight is capped so old habits fade */
  drain(old: (slot: number, key: number) => [number, number] | undefined, cap = 60): [number, number, number, number][] {
    const o: [number, number, number, number][] = []; for (const [id, [k, sum, n]] of this.add) { const s = +id.split(':')[0], p = old(s, k) ?? [0, 0], w = Math.min(p[1], cap - 1); o.push([s, k, Math.round((p[0] * w + sum) / (w + n) * 10) / 10, Math.min(cap, w + n)]); } this.add.clear(); return o;
  }
  get size() { return this.add.size; }
}
