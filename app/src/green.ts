/** Where trees, palms and lamps stand. Nobody has mapped them one by one: they are set out from what is known, the edge of every park
 *  and the line of every street, and always in the same places. Trees grow in gardens only; nothing ever stands on a road, in water or in a house. Runs in the worker; reads the map's own tile, nothing is downloaded for it. */
export interface Planted { /** x, y (0..4096 inside the tile), size, a number of its own */ trees: Float32Array; palms: Float32Array; lamps: Float32Array }
class Pb {
  p = 0; constructor(public b: Uint8Array, public end = b.length) {}
  int() { let v = 0, m = 1, c: number; do { c = this.b[this.p++]; v += (c & 127) * m; m *= 128; } while (c > 127); return v; }
  skip(t: number) { if (t === 0) this.int(); else if (t === 1) this.p += 8; else if (t === 2) { const n = this.int(); this.p += n; } else this.p += 4; }
  sub() { const n = this.int(), r = new Pb(this.b, this.p + n); r.p = this.p; this.p += n; return r; }
}
const utf = new TextDecoder(), hash = (a: number, b: number) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
/** one layer: for each shape its wanted words and its lines, in units of 1/4096 of the tile */
export function shapes(buf: Uint8Array, name: string, want: string[], take: (w: Record<string, any>, type: number, lines: number[][]) => void) {
  const t = new Pb(buf);
  while (t.p < t.end) {
    const g = t.int(); if (g >> 3 !== 3) { t.skip(g & 7); continue; } const l = t.sub(), keys: string[] = [], vals: any[] = [], feats: number[][] = []; let nm = '', ext = 4096;
    while (l.p < l.end) { const q = l.int(), f = q >> 3; if (f === 1 || f === 3) { const n = l.int(), s = utf.decode(l.b.subarray(l.p, l.p + n)); l.p += n; if (f === 1) nm = s; else keys.push(s); } else if (f === 2) { const n = l.int(); feats.push([l.p, l.p + n]); l.p += n; } else if (f === 4) { const v = l.sub(); let o: any = null; while (v.p < v.end) { const k = v.int(), i = k >> 3; if (i === 1) { const n = v.int(); o = utf.decode(v.b.subarray(v.p, v.p + n)); v.p += n; } else if (i === 7 || i === 5 || i === 4) o = v.int(); else if (i === 6) { const n = v.int(); o = n % 2 ? -(n + 1) / 2 : n / 2; } else v.skip(k & 7); } vals.push(o); } else if (f === 5) ext = l.int(); else l.skip(q & 7); }
    if (nm !== name) continue; const k = 4096 / ext, ids = want.map(w => keys.indexOf(w));
    for (const [a, b] of feats) {
      const r = new Pb(buf, b); r.p = a; const w: Record<string, any> = {}; let type = 0, ga = 0, gb = 0;
      while (r.p < r.end) { const q = r.int(), f = q >> 3; if (f === 2) { const e = r.int() + r.p; while (r.p < e) { const i = ids.indexOf(r.int()), v = r.int(); if (i >= 0) w[want[i]] = vals[v]; } } else if (f === 3) type = r.int(); else if (f === 4) { const n = r.int(); ga = r.p; gb = r.p += n; } else r.skip(q & 7); }
      const s = new Pb(buf, gb), out: number[][] = []; s.p = ga; let x = 0, y = 0, cur: number[] = [];
      while (s.p < s.end) { const c = s.int(), op = c & 7; let n = c >> 3; if (op === 7) { cur.push(cur[0], cur[1]); continue; } while (n--) { const dx = s.int(), dy = s.int(); x += dx % 2 ? -(dx + 1) / 2 : dx / 2; y += dy % 2 ? -(dy + 1) / 2 : dy / 2; if (op === 1) out.push(cur = []); cur.push(x * k, y * k); } }
      take(w, type, out);
    }
  }
}
const inside = (rings: number[][], x: number, y: number) => { let odd = false; for (const q of rings) for (let i = 0; i + 3 < q.length; i += 2) { const a = q[i + 1], b = q[i + 3]; if (a > y !== b > y && x < q[i] + (y - a) / (b - a) * (q[i + 2] - q[i])) odd = !odd; } return odd; };
/** calls back for every point of a shaken grid that lies inside the rings */
function fill(rings: number[][], step: number, seed: number, f: (x: number, y: number, r: number) => void) {
  let y0 = 1e9, y1 = -1e9; for (const r of rings) for (let i = 1; i < r.length; i += 2) { y0 = Math.min(y0, r[i]); y1 = Math.max(y1, r[i]); }
  for (let j = Math.max(0, Math.floor(y0 / step)); j <= Math.min(Math.ceil(4096 / step) - 1, Math.ceil(y1 / step)); j++) {
    const y = (j + .5) * step, xs: number[] = []; for (const r of rings) for (let i = 0; i + 3 < r.length; i += 2) { const a = r[i + 1], b = r[i + 3]; if (a > y !== b > y) xs.push(r[i] + (y - a) / (b - a) * (r[i + 2] - r[i])); } xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(0, Math.ceil(xs[k] / step)); i < Math.min(4096, xs[k + 1]) / step; i++) { const r = hash(i + seed, j), q = hash(j + seed, i + 77), x = (i + (r - .5) * .7) * step, v = y + (q - .5) * .7 * step; if (x >= 0 && x < 4096 && v >= 0 && v < 4096 && inside(rings, x, v)) f(x, v, hash(i * 31 + seed, j * 17)); }
  }
}
/** how wide a street is, in metres from its middle to its kerb, and how far apart its lamps are */
const WIDE: Record<string, [number, number]> = { mw: [13, 48], tr: [11, 46], pr: [9.5, 42], se: [8, 40], te: [6.5, 40] };
/** every other kind of way */
const HALF: Record<string, number> = { un: 5, re: 4.5, sv: 3, tk: 2.5, ft: 1.4 };
/** what may not be built on: roads by their line and width, ponds and rivers by their shore */
class Taken {
  g = new Map<number, number[][]>(); w: { b: number[]; r: number[][] }[] = []; h = new Map<number, number[][]>();
  house(q: number[]) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < q.length; i += 2) { x0 = Math.min(x0, q[i]); x1 = Math.max(x1, q[i]); y0 = Math.min(y0, q[i + 1]); y1 = Math.max(y1, q[i + 1]); } for (let a = Math.floor(x0 / 64); a <= x1 / 64; a++) for (let b = Math.floor(y0 / 64); b <= y1 / 64; b++) { const k = a * 1000 + b, c = this.h.get(k); if (c) c.push(q); else this.h.set(k, [q]); } }
  road(l: number[], h: number) { for (let i = 0; i + 3 < l.length; i += 2) { const s = [l[i], l[i + 1], l[i + 2], l[i + 3], h], m = h + 24; for (let a = Math.floor((Math.min(s[0], s[2]) - m) / 64); a <= (Math.max(s[0], s[2]) + m) / 64; a++) for (let b = Math.floor((Math.min(s[1], s[3]) - m) / 64); b <= (Math.max(s[1], s[3]) + m) / 64; b++) { const k = a * 1000 + b, c = this.g.get(k); if (c) c.push(s); else this.g.set(k, [s]); } } }
  water(r: number[][]) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const q of r) for (let i = 0; i < q.length; i += 2) { x0 = Math.min(x0, q[i]); x1 = Math.max(x1, q[i]); y0 = Math.min(y0, q[i + 1]); y1 = Math.max(y1, q[i + 1]); } this.w.push({ b: [x0, y0, x1, y1], r }); }
  /** is this point on a road, or closer to its edge than `room`? (room stays below 24 units) */
  at(x: number, y: number, room: number) {
    for (const [a, b, c, d, h] of this.g.get(Math.floor(x / 64) * 1000 + Math.floor(y / 64)) ?? []) { const u = c - a, v = d - b, n = u * u + v * v, t = n ? Math.max(0, Math.min(1, ((x - a) * u + (y - b) * v) / n)) : 0, p = x - a - u * t, q = y - b - v * t, z = h + room; if (p * p + q * q < z * z) return true; }
    for (const q of this.h.get(Math.floor(x / 64) * 1000 + Math.floor(y / 64)) ?? []) if (inside([q], x, y)) return true;
    return this.w.some(({ b, r }) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && inside(r, x, y));
  }
}
export function plant(tile: ArrayBuffer, tx: number, ty: number, houses?: ArrayBuffer | null): Planted {
  const b = new Uint8Array(tile), u = 4096 / (40075016.7 * Math.cos(Math.atan(Math.sinh(Math.PI * (1 - 2 * (ty + .5) / 16384)))) / 16384), T: number[] = [], P: number[] = [], L: number[] = [], seed = (tx * 92821 + ty * 31) & 0xffffff, used = new Set<number>(), no = new Taken();
  shapes(b, 'road', ['c', 't'], (w, type, lines) => { if (type === 2 && w.t === undefined) for (const l of lines) no.road(l, (WIDE[w.c]?.[0] ?? HALF[w.c] ?? 3) * u); }); shapes(b, 'water', ['k'], (_, type, rings) => { if (type === 3) no.water(rings); });
  if (houses) shapes(new Uint8Array(houses), 'b', [], (_, type, rings) => { if (type === 3 && rings[0]) no.house(rings[0]); });
  /** a tree needs room for its crown beside the kerb */
  const tree = (to: number[], x: number, y: number, s: number, r: number) => { if (!no.at(x, y, 4 * u)) to.push(x, y, s, r); };
  const lamp = (x: number, y: number, s: number, r: number) => { if (x < 0 || y < 0 || x >= 4096 || y >= 4096 || no.at(x, y, .5 * u)) return; const k = Math.floor(x / (20 * u)) * 9973 + Math.floor(y / (20 * u)); if (used.has(k)) return; used.add(k); L.push(x, y, s, r); };
  /** a point every so many metres along a line, set aside from its middle */
  const along = (l: number[], gap: number, side: number, f: (x: number, y: number, n: number) => void, both = false) => { let left = gap * .5, n = 0; for (let i = 0; i + 3 < l.length; i += 2) { const dx = l[i + 2] - l[i], dy = l[i + 3] - l[i + 1], d = Math.hypot(dx, dy); if (!d) continue; let a = left; while (a < d) { const s = n % 2 ? 1 : -1, x = l[i] + dx * a / d, y = l[i + 1] + dy * a / d; f(x - dy / d * side * s, y + dx / d * side * s, n); if (both) f(x + dy / d * side * s, y - dx / d * side * s, n); n++; a += gap; } left = a - d; } };
  shapes(b, 'land', ['k'], (w, type, rings) => {
    if (type !== 3) return; if (w.k === 'park') { fill(rings, 15 * u, seed, (x, y, r) => { if (r < .40) tree(T, x, y, .8 + r * 1.1, r * 2.5); else if (r < .58) tree(P, x, y, .85 + (r - .4) * 1.9, (r - .4) * 5.5); }); fill(rings, 62 * u, seed + 5, (x, y, r) => lamp(x, y, 1, r)); }
    else if (w.k === 'pitch') fill(rings, 46 * u, seed + 9, (x, y, r) => lamp(x, y, 1.5, r)); else if (w.k === 'cem') fill(rings, 34 * u, seed, (x, y, r) => { if (r < .3) tree(P, x, y, .8 + r, r * 3); });
  });
  shapes(b, 'road', ['c', 'l', 't', 'x'], (w, type, lines) => {
    if (type !== 2 || w.t !== undefined || w.x !== undefined || w.l !== undefined) return;
    if (w.c === 'ft') { for (const l of lines) along(l, 34 * u, 2.4 * u, (x, y) => lamp(x, y, .9, hash(x | 0, y | 0))); return; } const q = WIDE[w.c]; if (!q) return;
    for (const l of lines) along(l, q[1] * u, (q[0] + 1.2) * u, (x, y) => lamp(x, y, 1.25, hash(x | 0, y | 0)), w.c === 'mw' || w.c === 'tr');
  });
  return { trees: new Float32Array(T), palms: new Float32Array(P), lamps: new Float32Array(L) };
}
