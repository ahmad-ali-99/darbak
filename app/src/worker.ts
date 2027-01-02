/** Routing (WebAssembly) + search, off the main thread. */
import wasmUrl from './engine.wasm?url';
import { plant } from './green';
let X: any, mem: WebAssembly.Memory;
const ready = WebAssembly.instantiateStreaming(fetch(wasmUrl), {}).catch(async () => WebAssembly.instantiate(await (await fetch(wasmUrl)).arrayBuffer(), {})).then(r => { X = (r as any).instance.exports; mem = X.memory; });
const out = (n: number) => new TextDecoder().decode(new Uint8Array(mem.buffer, X.out_ptr(), n).slice());

export interface Hazard { k: string; x: number; y: number; s: number }
export interface Hit { hrs?: string; in?: string; off?: number; c: number; r: number; x: number; y: number; n: string; en: string; ph: string; g: number; d?: number; near?: string; /** an entrance of the result above it */ door?: boolean; sc?: number }
interface Row extends Hit { k: string; t: string[]; a: number; p: Par; /** own name without filler words */ h: string[]; /** added by people */ u?: boolean }
interface Par { show: string; k: string }
const rows: Row[] = [], have = new Set<number>(); let cats: string[] = [];
const MAP: Record<string, string> = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ی': 'ي', 'ێ': 'ي', 'ې': 'ي', 'ئ': 'ي', 'ؤ': 'و', 'ۆ': 'و', 'ۇ': 'و', 'ة': 'ه', 'ە': 'ه', 'ہ': 'ه', 'ھ': 'ه', 'گ': 'ك', 'ک': 'ك', 'چ': 'ج', 'پ': 'ب', 'ڤ': 'ف', 'ژ': 'ز', 'ڕ': 'ر', 'ڵ': 'ل' };
export const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u064B-\u065F\u0670\u0640\u0300-\u036f\u200c-\u200f]/g, '').replace(/[أإآٱىیێېئؤۆۇةەہھگکچپڤژڕڵ]/g, c => MAP[c]).replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/(\p{L})(?=\d)|(\d)(?=\p{L})/gu, '$1$2 ').trim();
const toks = (s: string) => norm(s).split(' ').filter(Boolean).map(t => t.length > 5 && (t.startsWith('بال') || t.startsWith('وال')) ? t.slice(3) : t.length > 5 && t.startsWith('لل') ? t.slice(2) : t.length > 4 && t.startsWith('ال') ? t.slice(2) : t);
const WORDS: Record<string, string> = { food: 'مطعم مطاعم اكل كباب مسكوف restaurant', cafe: 'كافيه كوفي مقهى كهوة قهوة كافي چاي cafe coffee', fuel: 'بانزينخانة بنزينخانة بانزين بنزين وقود بنزينخانه fuel', pharmacy: 'صيدلية صيدليات دوا pharmacy', hospital: 'مستشفى مستشفيات خستخانة hospital', clinic: 'عيادة عيادات دكتور طبيب مختبر clinic', bank: 'مصرف بنك صراف صرافة bank atm', mosque: 'جامع مسجد حسينية جوامع mosque', church: 'كنيسة church', mall: 'مول مولات mall', market: 'سوبرماركت ماركت اسواق بقالة market', shop: 'محل محلات shop', hotel: 'فندق فنادق اوتيل hotel', school: 'مدرسة مدارس school', university: 'جامعة كلية university', park: 'متنزه حديقة پارك park', police: 'شرطة مركز شرطة police', car: 'فيتر ميكانيكي پنچرچي تصليح سيارات كراج غسل mechanic', bakery: 'فرن مخبز صمون حلويات bakery', gov: 'دائرة دوائر حكومي', sport: 'جم نادي قاعة رياضية ملعب gym', airport: 'مطار airport', parking: 'موقف باركنك parking', tourism: 'سياحة اثار متحف', transport: 'گراج نقليات' };
const catOf = new Map<string, string>(); for (const [c, w] of Object.entries(WORDS)) for (const t of w.split(' ')) { catOf.set(norm(t), c); const q = toks(t)[0]; if (q) catOf.set(q, c); }
for (const [p, c] of [['محطة وقود', 'fuel'], ['محطات وقود', 'fuel'], ['مركز تجاري', 'mall'], ['موقف سيارات', 'parking'], ['خدمات سيارات', 'car'], ['دائرة حكومية', 'gov'], ['سوق', 'market'], ['متجر', 'shop']]) { catOf.set(norm(p), c); catOf.set(toks(p).join(' '), c); }
const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot((bx - ax) * Math.cos((ay + by) / 2 * Math.PI / 180), by - ay) * 111195;

/** reviewed places from people sit beside the built-in ones; a correction or a closed place also hides the old entry */
interface Given { id: string; kind: string; n: string; c: string; x: number; y: number; ph: string; ar: string; was: string; wx: number; wy: number }
let given: Given[] = [], off: Row[] = [];
function weave() {
  for (let i = rows.length - 1; i >= 0; i--) if (rows[i].u) rows.splice(i, 1); for (const r of off) rows.push(r); off = [];
  const old = given.filter(p => p.kind !== 'add' && p.was); if (old.length) for (let i = rows.length - 1; i >= 0; i--) { const r = rows[i]; if (old.some(p => p.was === r.n && Math.abs(p.wy - r.y) < .002 && dist(p.wx, p.wy, r.x, r.y) < 120)) { off.push(r); rows.splice(i, 1); } }
  for (const p of given) if (p.kind !== 'gone') { const ar = toks(p.n), w = toks(p.ar); for (const t of [...ar, ...w]) vocab.add(t); rows.push({ c: Math.max(0, cats.indexOf(p.c)), r: 3, x: p.x, y: p.y, n: p.n, en: '', ph: p.ph, g: 0, k: ' ' + ar.join(' '), t: ar, a: ar.length, h: [], p: { show: p.ar, k: ' ' + w.join(' ') }, u: true }); }
}
function addRows(g: number, buf: ArrayBuffer) {
  if (have.has(g)) return; have.add(g);
  let par: Par[] = []; const none: Par = { show: '', k: '' };
  for (const l of new TextDecoder().decode(buf).split('\n')) {
    if (l[0] === '#') { par = l.slice(1).split('\t').map(v => { const [show, k] = v.split('|'); if (k === undefined) return none; const w = [...new Set(toks(k))]; for (const t of w) vocab.add(t); return { show, k: ' ' + w.join(' ') }; }); continue; }
    const a = l.split('\t'); if (a.length < 5) continue;
    if (+a[0] === gateCat) { const k = norm(a[5]), h = { c: +a[0], r: 0, x: +a[2] / 1e5, y: +a[3] / 1e5, n: a[4], en: '', ph: '', g }; (gates.get(k) ?? gates.set(k, []).get(k)!).push(h); continue; }
    const ar = toks(a[4]), t = [...ar, ...toks(a[5] ?? '')];
    for (const w of t) vocab.add(w);
    rows.push({ c: +a[0], r: +a[1], x: +a[2] / 1e5, y: +a[3] / 1e5, n: a[4], en: a[5] ?? '', ph: a[6] ?? '', hrs: a[7] || undefined, g, k: ' ' + t.join(' '), t, a: ar.length, h: +a[0] === areaCat || +a[1] >= 5 && +a[0] !== streetCat ? ar.filter(x => !SOFT.has(x) && !KIND.has(x)) : [], p: par[+a[8]] ?? none });
  }
}
function lev1(a: string, b: string) { // within one edit
  if (Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, e = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (e++) return false; if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; } }
  return e + (a.length - i) + (b.length - j) <= 1;
}
type Pt = { x: number; y: number };
// words people add or leave out freely: never a reason to hide a result
const SOFT = new Set(['حي', 'منطقه', 'مدينه', 'شارع', 'محله', 'قضاء', 'ناحيه', 'محافظه', 'بغداد', 'العراق', 'عراق', 'في', 'ب', 'مال', 'مجمع', 'طريق', 'تقاطع', 'ساحه', 'قريه', 'street', 'the', 'al', 'اريد', 'اروح', 'وين', 'الي', 'على', 'علي', 'من', 'مع', 'يم', 'قرب', 'قريب', 'عند', 'مكان', 'موقع', 'لوكيشن', 'واقع', 'خلف', 'مقابل', 'اقرب', 'هناك', 'هنا', 'احد', 'شي', 'اكو', 'اللي', 'الذي', 'التي', 'مفتوح', 'مفتوحه', 'او', 'لو', 'سمحت', 'هاي', 'هذا', 'مالت', 'بيه', 'ابي', 'خوش', 'زين', 'قريبه', 'قريبين', 'يفتح', 'هسه', 'الان', 'اليوم', 'احسن', 'افضل', 'كل']);
/** every word that occurs in the data: spelling is checked against this once, not against each of 300,000 places */
const vocab = new Set<string>(), words = () => vocab;
/** "بزيونة", "لمطعم": the little word stuck to the front comes off when what is left is a real word */
const unglue = (t: string) => { const V = words(); if (t.length < 4 || V.has(t) || catOf.has(t) || SOFT.has(t) || !/^[بلوف]/.test(t)) return t; const a = t.slice(1); return V.has(a) || catOf.has(a) || SOFT.has(a) ? a : t; };
let areaCat = -1, streetCat = -1, gateCat = -1;
/** entrances of big places, by the place's name: shown under their place, not as results of their own */
const gates = new Map<string, Hit[]>();
const KIND = new Set(['متنزه', 'منتزه', 'حديقه', 'جامعه', 'مستشفي', 'ملعب']), GATE = /(?:^|\s)(?:ال)?(?:بوابات|بوابه|بواب|ابواب|مداخل|مدخل|gates?|entrances?)(?=\s|$)/g;
const word = (k: string, t: string) => { // 10 whole word, 6 start of a word, 0 no. Numbers only match whole: 14 is not 140
  for (let i = k.indexOf(' ' + t); i >= 0; i = k.indexOf(' ' + t, i + 1)) { const e = k[i + 1 + t.length]; if (e === undefined || e === ' ') return 10; if (!/\d$/.test(t)) return 6; } return 0; };
function find(q: string, at: Pt, limit: number, radius = Infinity, cat?: number): Hit[] {
  const T = toks(q).map(unglue); if (!T.length && cat === undefined) return []; const res: [number, Row][] = [], reach = radius / 111000, hard = T.filter(t => !SOFT.has(t)).length, KC = T.map(t => { const c = catOf.get(t); return c ? cats.indexOf(c) : -1; }), near1: (Set<string> | null)[] = [], street = T.some(t => /^(شارع|زقاق|طريق|جسر|نفق|street|road)$/.test(t));
  const pass = (level: 0 | 1 | 2) => { for (const r of rows) { // 0 exact words, 1 one spelling mistake each, 2 one word may be missing
    if (cat !== undefined && r.c !== cat || Math.abs(r.y - at.y) > reach) continue;
    let s = 0, own = 0, miss = 0;
    for (let i = 0; i < T.length; i++) { const t = T[i];
      const w = word(r.k, t), soft = SOFT.has(t); if (w) { s += w; if (!soft || !hard) own++; continue; }
      if (KC[i] >= 0 && KC[i] === r.c) { s += 7; own++; continue; }
      if (r.p.k && word(r.p.k, t)) { s += soft ? 4 : 5; continue; }
      if (t.length > 2 && !/^\d+$/.test(t) && r.k.includes(t)) { s += 2; own++; continue; }
      if (soft && hard) { s -= 1; continue; }
      if (level && near1[i] && r.t.some(x => near1[i]!.has(x))) { s += 2; own++; continue; }
      if (level < 2 || ++miss > 1) { miss = 9; break; } s -= 4;
    }
    if (miss > 1 || (T.length && !own)) continue; const d = dist(at.x, at.y, r.x, r.y); if (d > radius) continue;
    // the whole name of a town or district was typed: that is what people mean, near or far
    const big = r.c !== areaCat && r.r >= 5, place = !street && (r.c === areaCat || big) && T.length > 0 && !miss && own > 0 && r.h.length > 0 && r.h.every(x => T.includes(x));
    if (T.length) s = s / T.length * 1.6 - Math.min(6, Math.max(0, Math.min(r.a, r.t.length - r.a || 99) - own) * .9) + r.r * 1.1 - Math.log2(1 + d / 1500) * (place ? .55 : 1.5) + (place ? big ? 6.5 : 6 : street && r.c === streetCat ? 7 : 0); else s = -d;
    res.push([s, r]);
  } };
  /** a whole sentence: weigh each word by how rare it is, and read "restaurant", "pharmacy"... as what is wanted */
  const sentence = () => {
    const W = [...new Set(T.filter(t => !SOFT.has(t) && t.length > 1))], kinds = W.map(t => catOf.get(t)).map(c => c ? cats.indexOf(c) : -1), df = W.map(() => 1), seen: [Row, number][] = [];
    for (const r of rows) { if (cat !== undefined && r.c !== cat || Math.abs(r.y - at.y) > reach) continue; let m = 0; for (let i = 0; i < W.length; i++) if (kinds[i] === r.c || word(r.k, W[i]) === 10) { m |= 1 << i; df[i]++; } else if (r.p.k && word(r.p.k, W[i]) === 10) m |= 1 << i; if (m) seen.push([r, m]); }
    const wt = W.map((_, i) => Math.log(rows.length / df[i])), want = kinds.find(k => k >= 0 && k !== areaCat && k !== streetCat);
    for (const [r, m] of seen) { let s = 0; for (let i = 0; i < W.length; i++) if (m >> i & 1) s += kinds[i] === r.c ? 5 : wt[i]; if (want !== undefined && r.c !== want) s -= 4; if (s <= 0) continue; const d = dist(at.x, at.y, r.x, r.y); if (d <= radius) res.push([s + r.r * .4 - Math.log2(1 + d / 1500) * 1.3, r]); }
  };
  pass(0);
  if (!res.length && T.length) { T.forEach((t, i) => { near1[i] = null; if (t.length < 4 || /^\d+$/.test(t) || SOFT.has(t)) return; const old = typo.get(t); if (old && old[0] === vocab.size) { near1[i] = old[1]; return; } const g = new Set<string>(); if (typo.size > 200) typo.clear(); typo.set(t, [vocab.size, g]); for (const x of words()) if (Math.abs(x.length - t.length) < 2 ? lev1(t, x) : x.length > t.length && lev1(t, x.slice(0, t.length))) g.add(x); near1[i] = g; }); pass(1); } if (!res.length && T.length > 1 && hard < 4) pass(2); if (!res.length && hard > 1) sentence();
  res.sort((a, b) => b[0] - a[0]); const o: Hit[] = [];
  for (const [sc, r] of res) { if (o.some(h => h.n === r.n && dist(h.x, h.y, r.x, r.y) < 700)) continue; const also = aka(r, T); o.push({ c: r.c, r: r.r, x: r.x, y: r.y, n: also ? `${also} (${r.n})` : r.n, en: r.en, ph: r.ph, hrs: r.hrs, g: r.g, in: r.p.show && r.p.show !== r.n ? r.p.show : undefined, d: dist(at.x, at.y, r.x, r.y), sc }); if (o.length >= limit) break; }
  return o;
}
/** the name that was typed, when a street or place is better known by another one: "شارع 42" for شارع محمد مهدي كبة */
function aka(r: Row, T: string[]) {
  const W = T.filter(t => !SOFT.has(t)); if (!W.length || !r.en || W.some(t => r.t.slice(0, r.a).some(x => x.startsWith(t)))) return '';
  for (const v of r.en.split(/\s*[;,،]\s*/)) if (/[\u0600-\u06ff]/.test(v)) { const k = ' ' + toks(v).join(' '); if (W.some(t => word(k, t) === 10)) return v.trim(); } return '';
}
/** put a big place's entrances right under it */
function withGates(l: Hit[], at: Pt, all: boolean): Hit[] {
  const i = l.findIndex((h, k) => k < (all ? 8 : 3) && doors(h).length > 0); if (i < 0) return l; const d = doors(l[i]).map(h => ({ ...h, n: h.n.slice(h.n.indexOf(': ') + 2), in: l[i].n, d: dist(at.x, at.y, h.x, h.y), door: true })).sort((a, b) => a.d - b.d).slice(0, all ? 12 : 4);
  // two entrances on the same side of the same street: number them as shown
  const seen = new Map<string, number>(); for (const h of d) { const b = h.n.replace(/ \(\d+\)$/, ''), k = (seen.get(b) ?? 0) + 1; seen.set(b, k); h.n = k > 1 ? `${b} (${k})` : b; }
  return all ? [l[i], ...d, ...l.filter((_, k) => k !== i)] : [...l.slice(0, i + 1), ...d, ...l.slice(i + 1)];
}
const doors = (h: Hit) => h.c === areaCat || h.c === streetCat ? [] : (gates.get(norm(h.n.replace(/^.*\((.*)\)$/, '$1'))) ?? []).filter(g => dist(g.x, g.y, h.x, h.y) < 4000);
const NEAR = /^(.*?)(?:^|\s)(يم|بالقرب من|قرب|قريبة من|قريب من|بجوار|أمام|امام|قبالة|وراء|قريب|بجانب|جنب|جوار|مقابل|كبال|گبال|بصف|ورا|خلف)\s+(.+)$/;
const FIRST = /^(?:اقرب|أقرب|وين اقرب|وين أقرب|اريد|أريد)\s+(.+)$/;
function search(q: string, at: Pt): Hit[] {
  q = q.trim(); const f = FIRST.exec(q); if (f) q = f[1];
  const ll = /^\s*(-?\d+\.\d+)[,،\s]+(-?\d+\.\d+)\s*$/.exec(q);
  if (ll) { const [a, b] = [+ll[1], +ll[2]], [y, x] = a > 38 && b < 38 ? [b, a] : [a, b]; return [{ c: 0, r: 0, x, y, n: `${y.toFixed(5)}, ${x.toFixed(5)}`, en: '', ph: '', g: 0, d: dist(at.x, at.y, x, y) }]; }
  const cat = (s: string) => { const c = catOf.get(norm(s)) ?? catOf.get(toks(s).join(' ')); const i = c ? cats.indexOf(c) : -1; return i < 0 ? undefined : i; };
  const m = NEAR.exec(q);
  if (m) {
    const mk = cat(m[3].trim()), marks = mk !== undefined ? find('', at, 6, 60000, mk) : find(m[3], at, 3).slice(0, 3), rad = /مقابل|أمام|امام|قبالة|كبال|گبال|بصف|جنب|بجانب|ورا|خلف/.test(m[2]) ? 500 : 1500, what = m[1].trim(); if (!what) return marks;
    const o: Hit[] = []; for (const k of marks) { const c = cat(what); for (const h of c !== undefined ? find('', k, 6, rad, c) : find(what, k, 6, rad)) if (!o.some(z => z.n === h.n && z.x === h.x)) o.push({ ...h, near: k.n, d: dist(at.x, at.y, h.x, h.y) }); }
    if (!o.length && what) { const all = find(q, at, 20); if (all.length) return all; }
    return (o.length ? o : marks).slice(0, many || 20);
  }
  const bare = norm(q).replace(GATE, ' ').trim(), ask = bare !== norm(q) && bare.length > 1;
  if (ask) { const l = withGates(find(bare, at, 12), at, true); if (l[1]?.door && norm(l[0].n) !== '') return l.slice(0, 25); }
  const c = cat(q), byName = withGates(find(q, at, many || 20), at, false);
  return c !== undefined ? [...find('', at, many || (f ? 20 : 12), 60000, c), ...(many && f ? [] : byName.filter(h => h.c !== c))].slice(0, many || 25) : byName;
}
/** everything that answers the sentence, nearest first. What was named outright stays on top, with its entrances */
function results(q: string, at: Pt): Hit[] {
  many = 60; let l: Hit[]; try { l = search(q, at); } finally { many = 0; } if (l.length < 2) return l;
  const lead: Hit[] = []; while (l.length && (l[0].door || !lead.length && (l[1]?.door || (l[0].sc ?? 0) - (l[1]?.sc ?? 0) > 1.5))) lead.push(l.shift()!);
  const top = Math.max(...l.map(h => h.sc ?? -Infinity)), fits = l.filter(h => h.sc === undefined || h.sc < -50 || h.sc > top - 5), rest = l.filter(h => !fits.includes(h)), far = Math.min(...l.map(h => h.d!)) > 50000, near = (a: Hit, b: Hit) => far ? 0 : a.d! - b.d!; // in another city "nearest" means nothing: best match first
  return [...lead, ...fits.sort(near), ...rest.sort(near)].slice(0, 60);
}
let many = 0;
const typo = new Map<string, [number, Set<string>]>();
/** describe a point the way people do: nearest landmark + area */
function around(at: Pt) {
  let a: Row | undefined, ad = 6000, l: Row | undefined, ls = -Infinity, town: Row | undefined, td = 40000; const area = cats.indexOf('area'), street = cats.indexOf('street');
  for (const r of rows) {
    if (Math.abs(r.y - at.y) > .4) continue; const d = dist(at.x, at.y, r.x, r.y);
    if (r.c === area) { if (d < ad && r.r <= 6) { ad = d; a = r; } if ((r.r === 7 || r.r === 9) && d < td) { td = d; town = r; } }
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
const HK = ['camera', 'bump', 'signal', 'cctv']; const hazard: { k: string; x: number; y: number }[] = [];
const api: Record<string, (...a: any[]) => any> = {
  plant,
  cats: (c: string[]) => { cats = c; areaCat = c.indexOf('area'); streetCat = c.indexOf('street'); gateCat = c.indexOf('gate'); },
  graph: (i: number, b: ArrayBuffer) => { const p = X.alloc(b.byteLength); new Uint8Array(mem.buffer, p, b.byteLength).set(new Uint8Array(b)); if (X.load(i, p, b.byteLength)) throw new Error('graph'); },
  rows: (g: number, b: ArrayBuffer) => { addRows(g, b); if (given.some(p => p.kind !== 'add')) weave(); }, people: (l: Given[]) => { given = l; weave(); },
  /** what is already known right here: helps a reviewer see a double */
  nearby: (x: number, y: number) => rows.filter(r => r.c !== areaCat && r.c !== streetCat && Math.abs(r.y - y) < .001 && dist(x, y, r.x, r.y) < 80).map(r => ({ n: r.n, d: dist(x, y, r.x, r.y) })).sort((a, b) => a.d - b.d).slice(0, 4),
  results, doors: (n: string, at: Pt, x: number, y: number) => withGates([{ c: 0, r: 0, n, en: '', ph: '', g: 0, x, y }], at, true).slice(1), search, around, avoid: (b: number) => X.avoid(b),
  hazards: (g: number, b: ArrayBuffer) => { for (const [k, x, y] of JSON.parse(new TextDecoder().decode(b))) hazard.push({ k: HK[k], x: x / 1e5, y: y / 1e5 }); },
  hazardsNear: (b: number[]) => hazard.filter(h => h.x > b[0] && h.x < b[2] && h.y > b[1] && h.y < b[3]),
  hazardsOn: (l: [number, number][]) => { // one junction has a light on every approach, one post may hold three cameras: say it once
    const o = [...onLine(l, hazard.filter(h => h.k === 'bump' || h.k === 'signal'), 14), ...onLine(l, hazard.filter(h => h.k === 'camera' || h.k === 'cctv'), 24)].sort((a, b) => a.s - b.s), last: Record<string, number> = {}; return o.filter(h => { const was = last[h.k] ?? -1e9; last[h.k] = h.s; return h.s - was > (h.k === 'bump' ? 15 : 90); }); },
  /** driving without a route: what lies straight ahead, on or right beside our line */
  hazardsAhead: (x: number, y: number, b: number, far: number) => { const a = b * Math.PI / 180, c = Math.cos(y * Math.PI / 180); return hazard.flatMap(h => { const dx = (h.x - x) * c * 111195, dy = (h.y - y) * 111195; if (Math.abs(dx) > far || Math.abs(dy) > far) return []; const d = dx * Math.sin(a) + dy * Math.cos(a), off = Math.abs(dx * Math.cos(a) - dy * Math.sin(a)); return d > 8 && d < far && off < 9 + d * .06 ? [{ ...h, d }] : []; }).sort((p, q) => p.d - q.d); },
  along: (l: [number, number][], c: string) => { const i = cats.indexOf(c), seen: Hit[] = []; for (const r of onLine(l, rows.filter(r => r.c === i), 900)) { if (seen.length >= 25) break; if (!seen.some(q => q.n === r.n && Math.abs(q.d! - r.s) < 400)) seen.push({ c: r.c, r: r.r, x: r.x, y: r.y, n: r.n, en: r.en, ph: r.ph, hrs: r.hrs, g: r.g, d: r.s, off: r.off } as Hit); } return seen; },
  route: (o: number[], d: number[], h: number, alts: number, foot = false) => { let r; X.walk(foot ? 1 : 0); try { r = JSON.parse(out(X.route(o[0], o[1], d[0], d[1], h, alts))); } finally { X.walk(0); } if (r.error) throw new Error(r.error); return r.routes; },
  match: (x: number, y: number, h: number) => { const s = out(X.matched(x, y, h)); if (!s) return null; const a = s.split('\t'); return { key: +a[0], dist: +a[1], x: +a[2], y: +a[3], b: +a[4], free: +a[5], limit: +a[6], name: a[7] }; },
  live: (v: [number, number][]) => { for (const [k, s] of v) X.live(k, s); },
  opposite: (k: number) => X.opposite(k) >>> 0,
  block: (k: number, on: boolean) => X.block(k, on ? 1 : 0), delay: (k: number, s: number) => X.delay(k, s), clear: () => X.clear_live(),
  shapes: (ks: number[]) => ks.map(k => { const s = out(X.shape(k));  if (!s) return null; const [f, c, ...p] = s.split(';'); return { k, free: +f, c: +c, g: p.map(q => q.split(',').map(v => +v / 1e6)) }; }),
};
self.onmessage = async (e: MessageEvent) => { const { id, m, a } = e.data; try { await ready; self.postMessage({ id, r: await api[m](...a) }); } catch (x: any) { self.postMessage({ id, e: String(x?.message ?? x) }); } };
