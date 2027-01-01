/** Vehicles as small solid models, drawn with plain canvas: they turn and tilt with the map, and cost nothing while still. */
type P3 = [number, number, number]; type Rgb = [number, number, number]; interface Face { p: P3[]; c: Rgb; bias: number; shine: number }
export const MARKS: Record<string, string> = { arrow: 'سهم', sedan: 'صالون', suv: 'دفع رباعي', taxi: 'تكسي', pickup: 'بيكب', bike: 'دراجة' };
const hex = (s: string): Rgb => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)) as Rgb, GLASS = hex('#22333f'), BLACK = hex('#1d2226'), TRIM = hex('#3a444b'), RIM = hex('#c3ccd2'), LAMP = hex('#fff6d2'), STOP = hex('#d92b2b');
class Mesh {
  f: Face[] = [];
  add(p: P3[], c: Rgb, bias = 0, shine = 0) { this.f.push({ p, c, bias, shine }); return this; }
  /** both sides of a shape that is the same left and right */
  both(p: P3[], c: Rgb, bias = 0, shine = 0) { this.add(p, c, bias, shine); return this.add(p.map(([x, y, z]) => [-x, y, z] as P3).reverse(), c, bias, shine); }
  /** skin over cross-sections from back to front; each section is the right half, bottom to top. paint(band, span) gives the colour */
  loft(s: { y: number; h: [number, number][] }[], paint: (band: number, span: number) => Rgb | null, shine = 0, bias = 0) {
    for (let i = 0; i + 1 < s.length; i++) for (let k = 0; k + 1 < s[i].h.length; k++) { const c = paint(k, i); if (!c) continue; const [a, b] = [s[i], s[i + 1]]; this.both([[a.h[k][0], a.y, a.h[k][1]], [b.h[k][0], b.y, b.h[k][1]], [b.h[k + 1][0], b.y, b.h[k + 1][1]], [a.h[k + 1][0], a.y, a.h[k + 1][1]]], c, bias, shine); }
    for (const [e, back] of [[s[0], true], [s[s.length - 1], false]] as const) { const r = e.h.map(([x, z]) => [x, e.y, z] as P3), l = e.h.map(([x, z]) => [-x, e.y, z] as P3).reverse(), all = [...r, ...l], c = paint(back ? -1 : -2, 0); if (c) this.add(back ? all : all.reverse(), c, bias, shine); } return this;
  }
  box(x: number, y: number, z: number, w: number, l: number, t: number, c: Rgb, bias = 0) { const [a, b, d, e, f, g] = [x - w / 2, x + w / 2, y - l / 2, y + l / 2, z, z + t]; return this.add([[a, d, g], [b, d, g], [b, e, g], [a, e, g]], c, bias).add([[a, d, f], [b, d, f], [b, d, g], [a, d, g]], c, bias).add([[b, e, f], [a, e, f], [a, e, g], [b, e, g]], c, bias).add([[b, d, f], [b, e, f], [b, e, g], [b, d, g]], c, bias).add([[a, e, f], [a, d, f], [a, d, g], [a, e, g]], c, bias); }
  /** wheels: the outer disc, its rim, and the tread */
  wheel(x: number, y: number, r: number, t: number, n = 14) { for (const s of x ? [1, -1] : [1]) { const X = x * s, o = X + s * t / 2, ring = (q: number, xx: number) => Array.from({ length: n }, (_, i) => { const a = i / n * 2 * Math.PI * s; return [xx, y + Math.cos(a) * q, r + Math.sin(a) * q] as P3; }); this.add(ring(r, o), BLACK, .02).add(ring(r * .62, o + s * .01), RIM, .04).add(ring(r * .2, o + s * .02), TRIM, .05); if (!x) { this.add(ring(r, -t / 2).reverse(), BLACK, .02).add(ring(r * .62, -t / 2 - .01).reverse(), RIM, .04); } const A = ring(r, o), B = ring(r, X - s * t / 2); for (let i = 0; i < n; i++) { const j = (i + 1) % n, q: P3[] = [A[i], B[i], B[j], A[j]]; this.add(s > 0 ? q : q, BLACK, 0); } } return this; }
}
interface Shape { w: number; len: number; body: [y: number, top: number, wide: number][]; cab: [y: number, z: number, wide: number][]; roof: [number, number]; base: number; wheel: [number, number, number]; paint: string; cabPaint?: string }
function car(o: Shape) {
  const m = new Mesh(), c = hex(o.paint), W = o.w / 2, rc = hex(o.cabPaint ?? o.paint); m.wheel(W - .09, o.wheel[0], o.wheel[2], .22).wheel(W - .09, o.wheel[1], o.wheel[2], .22);
  m.loft(o.body.map(([y, z, k]) => ({ y, h: [[0, o.base], [W * k * .94, o.base], [W * k, o.base + (z - o.base) * .3], [W * k, o.base + (z - o.base) * .68], [W * k * .93, z - .03], [W * k * .7, z], [0, z + .03]] as [number, number][] })), b => b === 0 ? TRIM : b === 1 ? TRIM : c, .5);
  m.loft(o.cab.map(([y, z, k], i) => ({ y, h: [[W * k, o.cab[i][1] === z && i > 0 && i < o.cab.length - 1 ? o.roof[0] : z], [W * k * (i > 0 && i < o.cab.length - 1 ? .8 : .97), z], [0, z + (i > 0 && i < o.cab.length - 1 ? .05 : .02)]] as [number, number][] })), (b, s) => b < 0 ? null : b === 0 ? GLASS : s === 0 || s === o.cab.length - 2 ? GLASS : rc, .7, .12);
  return { m, c, W };
}
/** somebody walking, in four moments of a stride; 'walk' alone is standing */
function person(t: number) {
  const m = new Mesh(), C = hex('#27d6e0'), T = hex('#41607f'), S = hex('#dca57f'), H = hex('#2a1d16'), W = hex('#f4f7f8'), sw = t < 0 ? 0 : Math.sin(t / 4 * 2 * Math.PI) * .36;
  const limb = (x: number, top: P3, foot: P3, w: number, c: Rgb, bias: number) => { const q = (p: P3, k: number): P3[] => [[p[0] - w * k, p[1] - w * k, p[2]], [p[0] + w * k, p[1] - w * k, p[2]], [p[0] + w * k, p[1] + w * k, p[2]], [p[0] - w * k, p[1] + w * k, p[2]]], a = q(foot, .8), b = q(top, 1); void x; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; m.add([a[i], a[j], b[j], b[i]], c, bias); } m.add(b, c, bias); };
  for (const s of [1, -1]) { const y = sw * s, z = Math.max(0, -Math.cos((t + (s > 0 ? 0 : 2)) / 4 * 2 * Math.PI)) * (t < 0 ? 0 : .07); limb(s, [s * .11, 0, .9], [s * .11, y, .1 + z], .105, T, 0); m.box(s * .11, y + .06, z, .17, .34, .1, W, .02); limb(s, [s * .3, 0, 1.44], [s * .34, -y * .85, .92], .075, C, .05); m.box(s * .34, -y * .85, .82, .12, .12, .11, S, .05); }
  m.loft([[-.15, .86, 1.42, .2], [-.06, .82, 1.52, .27], [.07, .82, 1.52, .27], [.16, .86, 1.4, .2]].map(([y, a, b, w]) => ({ y, h: [[0, a], [w * .8, a], [w, b - .12], [w * .6, b], [0, b + .03]] as [number, number][] })), () => C, .15, .1);
  const q = (a: number, b: number): P3 => [Math.cos(b) * Math.cos(a) * .165, .01 + Math.cos(b) * Math.sin(a) * .18, 1.74 + Math.sin(b) * .19], d = Math.PI / 6; for (let i = 0; i < 12; i++) for (let j = -2; j < 3; j++) { const a = i * d, b = j * d, f = a + d / 2; m.add([q(a, b - d / 2), q(a + d, b - d / 2), q(a + d, b + d / 2), q(a, b + d / 2)], j < 1 && f > .3 && f < 2.84 ? S : H, .25, .1); }
  m.add(Array.from({ length: 12 }, (_, i) => q(i * d, 2.5 * d)), H, .3);
  // a small pointer on the ground: from straight above, a head alone does not say which way
  m.add([[0, 1.02, .02], [-.34, .5, .02], [0, .62, .02], [.34, .5, .02]], W, -3).add([[0, .94, .03], [-.24, .56, .03], [0, .66, .03], [.24, .56, .03]], hex('#0a7f8c'), -2.9); return m;
}
function build(k: string): Mesh {
  if (k.startsWith('walk')) return person(k === 'walk' ? -1 : +k[4]);
  if (k === 'arrow') { const m = new Mesh(), T: [number, number][] = [[0, 2.5], [1.75, -2], [0, -1.15], [-1.75, -2]], z = .75, big = T.map(([x, y]) => [x * 1.2, y * 1.16 + .06] as [number, number]), W = hex('#f4fbfb'), C = hex('#12c2cc'); for (let i = 0; i < 4; i++) { const [a, b] = [big[i], big[(i + 1) % 4]]; m.add([[b[0], b[1], 0], [a[0], a[1], 0], [a[0], a[1], z], [b[0], b[1], z]], hex('#b9d3d8'), -1); } for (const s of [1, -1]) { const half: [number, number][] = s > 0 ? [big[2], big[1], big[0]] : [big[0], big[3], big[2]], in_: [number, number][] = s > 0 ? [T[2], T[1], T[0]] : [T[0], T[3], T[2]]; m.add(half.map(([x, y]) => [x, y, z] as P3), W, 1); m.add(in_.map(([x, y], i) => [x, y, x === 0 ? z + .42 : z + .05] as P3), C, 2, .3); } return m; }
  if (k === 'bike') {
    const m = new Mesh(), R = hex('#e2552b'), J = hex('#27404f'), H = hex('#f3f6f7'), S = hex('#d7a07a'); m.wheel(0, 1.02, .46, .2).wheel(0, -.95, .46, .24);
    m.loft([[-1.35, .8, .95, .1], [-.9, .62, 1.02, .2], [-.1, .45, .98, .24], [.35, .5, 1.16, .3], [.85, .7, 1.12, .22], [1.15, .85, 1, .1]].map(([y, a, b, w]) => ({ y, h: [[0, a], [w, a + .05], [w, b - .08], [0, b]] as [number, number][] })), () => R, .5, .05); m.box(0, .78, 1.12, .95, .09, .07, BLACK, .1).box(0, 1.2, .82, .2, .05, .16, LAMP, .1).box(0, -1.38, .82, .2, .05, .09, STOP, .1);
    m.loft([[-.62, .98, 1.3, .2], [-.4, .96, 1.66, .29], [-.1, 1, 1.72, .3], [.12, 1.1, 1.6, .2]].map(([y, a, b, w]) => ({ y, h: [[0, a], [w, a + .1], [w * 1.05, b - .16], [w * .5, b], [0, b + .02]] as [number, number][] })), () => J, .1, .2);
    for (const s of [1, -1]) m.box(s * .36, .32, 1.28, .13, .75, .13, J, .25).box(s * .4, .7, 1.2, .12, .12, .12, S, .3).box(s * .27, .1, .72, .17, .6, .17, J, .1).box(s * .28, .28, .36, .15, .17, .4, J, .1);
    const q = (a: number, b: number): P3 => [Math.cos(b) * Math.cos(a) * .25, -.12 + Math.cos(b) * Math.sin(a) * .29, 1.92 + Math.sin(b) * .25]; for (let i = 0; i < 12; i++) for (let j = -2; j < 3; j++) { const a = i / 12 * 2 * Math.PI, d = Math.PI / 6, b = j * d - d / 2 + d / 2, f = a + d / 2; m.add([q(a, b - d / 2), q(a + d, b - d / 2), q(a + d, b + d / 2), q(a, b + d / 2)], j > -2 && j < 1 && f > .9 && f < 2.3 ? GLASS : H, .4, .5); } return m;
  }
  const S: Record<string, Shape> = {
    sedan: { w: 1.86, len: 4.6, base: .24, paint: '#eef2f4', roof: [.96, 1.46], wheel: [1.42, -1.38, .34], body: [[-2.3, .78, .84], [-2.18, .95, .94], [-1.6, 1, 1], [-.6, .98, 1], [.6, .96, 1], [1.2, .93, 1], [1.9, .82, .95], [2.2, .68, .86], [2.3, .52, .78]], cab: [[-1.78, .99, .84], [-.92, 1.44, .9], [-.25, 1.47, .92], [.28, 1.43, .9], [1.14, .94, .88]] },
    suv: { w: 2, len: 4.8, base: .36, paint: '#2f5468', roof: [1.14, 1.84], wheel: [1.48, -1.46, .42], body: [[-2.38, .95, .88], [-2.28, 1.16, .97], [-1.4, 1.18, 1], [0, 1.17, 1], [1.1, 1.15, 1], [1.95, 1.06, .97], [2.28, .9, .9], [2.38, .66, .84]], cab: [[-2.3, 1.17, .9], [-2.02, 1.8, .9], [-.8, 1.86, .92], [.3, 1.8, .9], [1.02, 1.14, .9]] },
    pickup: { w: 1.98, len: 5.2, base: .38, paint: '#b8333a', roof: [1.1, 1.76], wheel: [1.66, -1.56, .42], body: [[-2.62, 1, .95], [-2.5, 1.1, .98], [-.55, 1.1, 1], [.6, 1.1, 1], [1.3, 1.08, 1], [2.15, 1, .96], [2.5, .84, .88], [2.6, .6, .82]], cab: [[-.72, 1.1, .9], [-.5, 1.72, .88], [.1, 1.78, .9], [.62, 1.72, .88], [1.34, 1.08, .9]] },
  }; S.taxi = { ...S.sedan, paint: '#ffc21a' };
  const o = S[k] ?? S.sedan, { m, W } = car(o), f = o.body[o.body.length - 1], r = o.body[0], fz = f[1], rz = r[1];
  m.both([[W * .42, f[0] + .02, fz - .02], [W * .36, f[0] + .02, fz - .16], [W * f[2] * .9, f[0] - .03, fz - .14], [W * f[2] * .96, f[0] - .06, fz + .02]].reverse() as P3[], LAMP, .5).both([[W * .5, r[0] - .02, rz - .05], [W * .5, r[0] - .02, rz - .19], [W * r[2] * .97, r[0] + .01, rz - .19], [W * r[2] * .97, r[0] + .01, rz - .05]] as P3[], STOP, .5);
  m.add([[W * .33, f[0] + .02, fz - .08], [-W * .33, f[0] + .02, fz - .08], [-W * .33, f[0] + .02, fz - .24], [W * .33, f[0] + .02, fz - .24]].reverse() as P3[], BLACK, .5); const mz = o.roof[0]; for (const s of [1, -1]) m.box(s * (W + .1), o.cab[o.cab.length - 1][0] - .28, mz, .18, .12, .13, hex(o.paint), .3);
  if (k === 'taxi') { m.box(0, -.3, 1.48, .78, .26, .2, hex('#fffbe8'), .9); for (const s of [1, -1]) { const q: P3[] = [[W + .012, -1, .58], [W + .012, .95, .58], [W + .012, .95, .78], [W + .012, -1, .78]]; m.add(s > 0 ? q : q.map(([x, y, z]) => [-x, y, z] as P3).reverse(), hex('#f6f6f1'), .2); } }
  if (k === 'pickup') { const d = hex('#5f1a1f'), z = 1.15; m.add([[-W * .82, -2.46, z], [W * .82, -2.46, z], [W * .82, -.85, z], [-W * .82, -.85, z]], d, .25); for (let i = -2; i < 3; i++) m.add([[i * .3 - .03, -2.42, z + .01], [i * .3 + .03, -2.42, z + .01], [i * .3 + .03, -.9, z + .01], [i * .3 - .03, -.9, z + .01]], hex('#8a2c32'), .3); }
  if (k === 'suv') for (const s of [1, -1]) m.box(s * W * .6, -.85, 1.88, .07, 1.9, .07, RIM, .9); return m;
}
const made = new Map<string, Mesh>();
/** how much larger the page is shown than it is laid out */
export const crisp = { k: 1 };
/** yaw: where it points on the screen, 0 = up. pitch: how far the map leans back. size: canvas width in CSS pixels; zoom 1 = a car about 60 px long in a 110 px canvas */
export function paint3d(cv: HTMLCanvasElement, kind: string, yaw: number, pitch: number, size: number, px = 1) {
  const man = kind.startsWith('walk'), k = kind in MARKS || man ? kind : 'arrow'; if (!made.has(k)) made.set(k, build(k)); const mesh = made.get(k)!, dpr = Math.min(3, (devicePixelRatio || 1) * crisp.k), n = Math.round(size * dpr); if (cv.width !== n) cv.width = cv.height = n; cv.style.width = cv.style.height = size + 'px'; cv.dataset.k = k;
  const g = cv.getContext('2d')!, a = -yaw * Math.PI / 180, t = Math.max(0, Math.min(75, pitch)) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), ct = Math.cos(t), st = Math.sin(t), q = size / 110 * 12.6 * px * dpr * (man ? 2.05 : k === 'bike' ? 1.35 : k === 'arrow' ? .95 : 1), o = n / 2;
  const turn = ([x, y, z]: P3): P3 => [x * ca - y * sa, x * sa + y * ca, z], see = ([x, y, z]: P3) => { const d = z * ct - y * st, s = q * (1 + d * .025); return [o + x * s, o - (y * ct + z * st) * s, d]; };
  g.clearRect(0, 0, n, n); g.lineJoin = 'round'; const hw = man ? .26 : k === 'bike' ? .45 : k === 'arrow' ? 1.7 : 1.08, hl = man ? .26 : k === 'bike' ? 1.4 : 2.35;
  g.save(); g.filter = `blur(${2.2 * dpr}px)`; g.fillStyle = '#07141b88'; g.beginPath(); const sh: [number, number][] = k === 'arrow' ? [[0, 2.9], [2.1, -2.3], [0, -1.3], [-2.1, -2.3]] : [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]]; sh.forEach(([x, y], i) => { const s = see(turn([x + .12, y - .12, 0])); i ? g.lineTo(s[0], s[1]) : g.moveTo(s[0], s[1]); }); g.fill(); g.restore();
  const L: P3 = [-.42, .32, .85], V: P3 = [0, -st, ct], out: { d: number; s: number[][]; c: string }[] = [];
  for (const f of mesh.f) {
    const p = f.p.map(turn); let nx = 0, ny = 0, nz = 0; for (let i = 0; i < p.length; i++) { const u = p[i], v = p[(i + 1) % p.length]; nx += (u[1] - v[1]) * (u[2] + v[2]); ny += (u[2] - v[2]) * (u[0] + v[0]); nz += (u[0] - v[0]) * (u[1] + v[1]); } const l = Math.hypot(nx, ny, nz); if (l < 1e-9) continue; nx /= l; ny /= l; nz /= l;
    if (ny * V[1] + nz * V[2] <= .005) continue; const lit = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]), h = Math.hypot(L[0], L[1] + V[1], L[2] + V[2]), sp = f.shine * Math.max(0, (nx * L[0] + ny * (L[1] + V[1]) + nz * (L[2] + V[2])) / h) ** 24 * 90, e = .5 + .56 * lit, s = p.map(see);
    out.push({ d: s.reduce((m, v) => m + v[2], 0) / s.length + f.bias, s, c: `rgb(${f.c.map(v => Math.min(255, v * e + sp) | 0).join()})` });
  }
  out.sort((x, y) => x.d - y.d); g.lineWidth = .7 * dpr; for (const f of out) { g.beginPath(); f.s.forEach((s, i) => i ? g.lineTo(s[0], s[1]) : g.moveTo(s[0], s[1])); g.closePath(); g.fillStyle = g.strokeStyle = f.c; g.fill(); g.stroke(); }
}
const shots = new Map<string, string>();
/** a still picture for lists */
export function shot(k: string): string { let u = shots.get(k); if (!u) { const c = document.createElement('canvas'); paint3d(c, k, 38, 56, 110, k === 'walk' ? 1.1 : 1.35); shots.set(k, u = c.toDataURL()); } return `<img alt="" width="96" height="96" src="${u}">`; }
