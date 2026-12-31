/** Routing (WebAssembly) + search, off the main thread. */
import wasmUrl from './engine.wasm?url';
let X: any, mem: WebAssembly.Memory;
const ready = WebAssembly.instantiateStreaming(fetch(wasmUrl), {}).catch(async () => WebAssembly.instantiate(await (await fetch(wasmUrl)).arrayBuffer(), {})).then(r => { X = (r as any).instance.exports; mem = X.memory; });
const out = (n: number) => new TextDecoder().decode(new Uint8Array(mem.buffer, X.out_ptr(), n).slice());

export interface Hazard { k: string; x: number; y: number; s: number }
export interface Hit { hrs?: string; off?: number; c: number; r: number; x: number; y: number; n: string; en: string; ph: string; g: number; d?: number; near?: string }
interface Row extends Hit { k: string; t: string[]; a: number }
const rows: Row[] = [], have = new Set<number>(); let cats: string[] = [];
const MAP: Record<string, string> = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ی': 'ي', 'ێ': 'ي', 'ې': 'ي', 'ئ': 'ي', 'ؤ': 'و', 'ۆ': 'و', 'ۇ': 'و', 'ة': 'ه', 'ە': 'ه', 'ہ': 'ه', 'ھ': 'ه', 'گ': 'ك', 'ک': 'ك', 'چ': 'ج', 'پ': 'ب', 'ڤ': 'ف', 'ژ': 'ز', 'ڕ': 'ر', 'ڵ': 'ل' };
export const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u064B-\u065F\u0670\u0640\u0300-\u036f\u200c-\u200f]/g, '').replace(/[أإآٱىیێېئؤۆۇةەہھگکچپڤژڕڵ]/g, c => MAP[c]).replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const toks = (s: string) => norm(s).split(' ').filter(Boolean).map(t => t.length > 4 && t.startsWith('ال') ? t.slice(2) : t);
const WORDS: Record<string, string> = { food: 'مطعم مطاعم اكل كباب مسكوف restaurant', cafe: 'كافيه كوفي مقهى كهوة قهوة كافي چاي cafe coffee', fuel: 'بانزينخانة بنزينخانة بانزين بنزين وقود بنزينخانه fuel', pharmacy: 'صيدلية صيدليات دوا pharmacy', hospital: 'مستشفى مستشفيات خستخانة hospital', clinic: 'عيادة عيادات دكتور طبيب مختبر clinic', bank: 'مصرف بنك صراف صرافة bank atm', mosque: 'جامع مسجد حسينية جوامع mosque', church: 'كنيسة church', mall: 'مول مولات mall', market: 'سوبرماركت ماركت اسواق بقالة market', shop: 'محل محلات shop', hotel: 'فندق فنادق اوتيل hotel', school: 'مدرسة مدارس school', university: 'جامعة كلية university', park: 'متنزه حديقة پارك park', police: 'شرطة مركز شرطة police', car: 'فيتر ميكانيكي پنچرچي تصليح سيارات كراج غسل mechanic', bakery: 'فرن مخبز صمون حلويات bakery', gov: 'دائرة دوائر حكومي', sport: 'جم نادي قاعة رياضية ملعب gym', airport: 'مطار airport', parking: 'موقف باركنك parking', tourism: 'سياحة اثار متحف', transport: 'گراج نقليات' };
const catOf = new Map<string, string>(); for (const [c, w] of Object.entries(WORDS)) for (const t of w.split(' ')) { catOf.set(norm(t), c); const q = toks(t)[0]; if (q) catOf.set(q, c); }
for (const [p, c] of [['محطة وقود', 'fuel'], ['محطات وقود', 'fuel'], ['مركز تجاري', 'mall'], ['موقف سيارات', 'parking'], ['خدمات سيارات', 'car'], ['دائرة حكومية', 'gov'], ['سوق', 'market'], ['متجر', 'shop']]) { catOf.set(norm(p), c); catOf.set(toks(p).join(' '), c); }
const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot((bx - ax) * Math.cos((ay + by) / 2 * Math.PI / 180), by - ay) * 111195;

function addRows(g: number, buf: ArrayBuffer) {
  if (have.has(g)) return; have.add(g);
  for (const l of new TextDecoder().decode(buf).split('\n')) {
    const a = l.split('\t'); if (a.length < 5) continue; const ar = toks(a[4]), t = [...ar, ...toks(a[5] ?? '')];
    rows.push({ c: +a[0], r: +a[1], x: +a[2] / 1e5, y: +a[3] / 1e5, n: a[4], en: a[5] ?? '', ph: a[6] ?? '', hrs: a[7] || undefined, g, k: ' ' + t.join(' '), t, a: ar.length });
  }
}
function lev1(a: string, b: string) { // within one edit
  if (Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, e = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (e++) return false; if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; } }
  return e + (a.length - i) + (b.length - j) <= 1;
}
type Pt = { x: number; y: number };
function find(q: string, at: Pt, limit: number, radius = Infinity, cat?: number): Hit[] {
  const T = toks(q); if (!T.length && cat === undefined) return []; const res: [number, Row][] = [];
  const pass = (fuzzy: boolean) => { for (const r of rows) {
    if (cat !== undefined && r.c !== cat) continue;
    let s = 0, ok = true;
    for (const t of T) {
      const i = r.k.indexOf(' ' + t);
      if (i >= 0) { const e = r.k[i + 1 + t.length]; s += e === undefined || e === ' ' ? 10 : 6; }
      else if (t.length > 2 && r.k.includes(t)) s += 2;
      else if (fuzzy && t.length > 3 && r.t.some(w => lev1(t, w) || (w.length > t.length && lev1(t, w.slice(0, t.length))))) s += 2;
      else { ok = false; break; }
    }
    if (!ok) continue; const d = dist(at.x, at.y, r.x, r.y); if (d > radius) continue;
    if (T.length) { s = s / T.length * 1.6 - Math.min(6, Math.max(0, Math.min(r.a, r.t.length - r.a || 99) - T.length) * .9) + r.r * 1.1 - Math.log2(1 + d / 1500) * 1.5; } else s = -d;
    res.push([s, r]);
  } };
  pass(false); if (!res.length && T.length) pass(true);
  res.sort((a, b) => b[0] - a[0]); const o: Hit[] = [];
  for (const [, r] of res) { if (o.some(h => h.n === r.n && dist(h.x, h.y, r.x, r.y) < 700)) continue; o.push({ c: r.c, r: r.r, x: r.x, y: r.y, n: r.n, en: r.en, ph: r.ph, hrs: r.hrs, g: r.g, d: dist(at.x, at.y, r.x, r.y) }); if (o.length >= limit) break; }
  return o;
}
const NEAR = /^(.*?)(?:^|\s)(يم|بالقرب من|قرب|قريبة من|قريب من|بجوار|أمام|امام|قبالة|وراء|قريب|بجانب|جنب|جوار|مقابل|كبال|گبال|بصف|ورا|خلف)\s+(.+)$/;
const FIRST = /^(?:اقرب|أقرب|وين اقرب|وين أقرب|اريد|أريد)\s+(.+)$/;
function search(q: string, at: Pt): Hit[] {
  q = q.trim(); const f = FIRST.exec(q); if (f) q = f[1];
  const ll = /^\s*(-?\d+\.\d+)[,،\s]+(-?\d+\.\d+)\s*$/.exec(q);
  if (ll) { const [a, b] = [+ll[1], +ll[2]], [y, x] = a > 38 && b < 38 ? [b, a] : [a, b]; return [{ c: 0, r: 0, x, y, n: `${y.toFixed(5)}, ${x.toFixed(5)}`, en: '', ph: '', g: 0, d: dist(at.x, at.y, x, y) }]; }
  const cat = (s: string) => { const c = catOf.get(norm(s)) ?? catOf.get(toks(s).join(' ')); const i = c ? cats.indexOf(c) : -1; return i < 0 ? undefined : i; };
  const m = NEAR.exec(q);
  if (m) {
    const marks = find(m[3], at, 3), rad = /مقابل|أمام|امام|قبالة|كبال|گبال|بصف|جنب|بجانب|ورا|خلف/.test(m[2]) ? 500 : 1500, what = m[1].trim(); if (!what) return marks;
    const o: Hit[] = []; for (const k of marks) { const c = cat(what); for (const h of c !== undefined ? find('', k, 6, rad, c) : find(what, k, 6, rad)) if (!o.some(z => z.n === h.n && z.x === h.x)) o.push({ ...h, near: k.n, d: dist(at.x, at.y, h.x, h.y) }); }
    return (o.length ? o : marks).slice(0, 20);
  }
  const c = cat(q), byName = find(q, at, 20);
  return c !== undefined ? [...find('', at, f ? 20 : 12, 60000, c), ...byName.filter(h => h.c !== c)].slice(0, 25) : byName;
}
/** describe a point the way people do: nearest landmark + area */
function around(at: Pt) {
  let a: Row | undefined, ad = 6000, l: Row | undefined, ls = -Infinity, town: Row | undefined, td = 40000; const area = cats.indexOf('area'), street = cats.indexOf('street');
  for (const r of rows) {
    if (Math.abs(r.y - at.y) > .4) continue; const d = dist(at.x, at.y, r.x, r.y);
    if (r.c === area) { if (d < ad && r.r <= 5) { ad = d; a = r; } if (r.r === 6 && d < td) { td = d; town = r; } }
    else if (r.c !== street && d > 30 && d < 450 && r.r >= 2) { const s = r.r * 90 - d - (/[\u0600-\u06ff]/.test(r.n) ? 0 : 200); if (s > ls) { ls = s; l = r; } }
  }
  return { area: a?.n, mark: l?.n, md: l && dist(at.x, at.y, l.x, l.y), town: town?.n };
}
/** walk a route once and report what lies within `width` metres of it, with the distance along it */
function onLine<T extends Pt>(line: [number, number][], things: T[], width: number): (T & { s: number; off: number })[] {
  const cell = .01, grid = new Map<string, T[]>(); for (const t of things) { const k = `${Math.floor(t.x / cell)},${Math.floor(t.y / cell)}`; (grid.get(k) ?? grid.set(k, []).get(k)!).push(t); }
  const best = new Map<T, { s: number; off: number }>(); let s = 0; const r = Math.ceil(width / 111195 / cell / .82);
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i], k = Math.cos(ay * Math.PI / 180), dx = (bx - ax) * k, dy = by - ay, l2 = dx * dx + dy * dy, len = Math.sqrt(l2) * 111195;
    for (let cx = Math.floor(Math.min(ax, bx) / cell) - r; cx <= Math.floor(Math.max(ax, bx) / cell) + r; cx++) for (let cy = Math.floor(Math.min(ay, by) / cell) - r; cy <= Math.floor(Math.max(ay, by) / cell) + r; cy++) for (const t of grid.get(`${cx},${cy}`) ?? []) {
      const u = l2 ? Math.max(0, Math.min(1, ((t.x - ax) * k * dx + (t.y - ay) * dy) / l2)) : 0, off = Math.hypot((t.x - ax) * k - dx * u, t.y - ay - dy * u) * 111195;
      if (off <= width) { const b = best.get(t); if (!b || off < b.off) best.set(t, { s: s + len * u, off }); }
    }
    s += len;
  }
  return [...best].map(([t, b]) => ({ ...t, ...b })).sort((a, b) => a.s - b.s);
}
const HK = ['camera', 'bump']; const hazard: { k: string; x: number; y: number }[] = [], hz = new Set<number>();
const api: Record<string, (...a: any[]) => any> = {
  cats: (c: string[]) => { cats = c; },
  graph: (i: number, b: ArrayBuffer) => { const p = X.alloc(b.byteLength); new Uint8Array(mem.buffer, p, b.byteLength).set(new Uint8Array(b)); if (X.load(i, p, b.byteLength)) throw new Error('graph'); },
  rows: addRows, search, around, avoid: (b: number) => X.avoid(b),
  hazards: (g: number, b: ArrayBuffer) => { if (hz.has(g)) return; hz.add(g); for (const [k, x, y] of JSON.parse(new TextDecoder().decode(b))) hazard.push({ k: HK[k], x: x / 1e5, y: y / 1e5 }); },
  hazardsNear: (b: number[]) => hazard.filter(h => h.x > b[0] && h.x < b[2] && h.y > b[1] && h.y < b[3]),
  hazardsOn: (l: [number, number][]) => onLine(l, hazard, 14),
  along: (l: [number, number][], c: string) => { const i = cats.indexOf(c), seen: Hit[] = []; for (const r of onLine(l, rows.filter(r => r.c === i), 900)) { if (seen.length >= 25) break; if (!seen.some(q => q.n === r.n && Math.abs(q.d! - r.s) < 400)) seen.push({ c: r.c, r: r.r, x: r.x, y: r.y, n: r.n, en: r.en, ph: r.ph, hrs: r.hrs, g: r.g, d: r.s, off: r.off } as Hit); } return seen; },
  route: (o: number[], d: number[], h: number, alts: number) => { const r = JSON.parse(out(X.route(o[0], o[1], d[0], d[1], h, alts))); if (r.error) throw new Error(r.error); return r.routes; },
  match: (x: number, y: number, h: number) => { const s = out(X.matched(x, y, h)); if (!s) return null; const a = s.split('\t'); return { key: +a[0], dist: +a[1], x: +a[2], y: +a[3], b: +a[4], free: +a[5], limit: +a[6], name: a[7] }; },
  live: (v: [number, number][]) => { for (const [k, s] of v) X.live(k, s); },
  opposite: (k: number) => X.opposite(k) >>> 0,
  block: (k: number, on: boolean) => X.block(k, on ? 1 : 0), delay: (k: number, s: number) => X.delay(k, s), clear: () => X.clear_live(),
  shapes: (ks: number[]) => ks.map(k => { const s = out(X.shape(k));  if (!s) return null; const [f, c, ...p] = s.split(';'); return { k, free: +f, c: +c, g: p.map(q => q.split(',').map(v => +v / 1e6)) }; }),
};
self.onmessage = async (e: MessageEvent) => { const { id, m, a } = e.data; try { await ready; self.postMessage({ id, r: await api[m](...a) }); } catch (x: any) { self.postMessage({ id, e: String(x?.message ?? x) }); } };
