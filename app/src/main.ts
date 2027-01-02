import 'maplibre-gl/dist/maplibre-gl.css';
import './app.css';
import { Map as GL, Marker, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import glWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { makeStyle } from './style';
import { palette } from './sun';
import { CATC, HAZC, RC, icon, sprite } from './icons';
import { config, download, drop, has, index, initTiles, loadIndex, packFiles, regionAt, sweep, tile as mapTile, type Region, SITE } from './data';
import { allPlaces, call, graph, route, type Hit, type Route } from './brain';
import * as geo from './geo';
import * as live from './live';
import { S, lite, same, save, soft, visited, type Spot } from './store';
import { Track, cues, level } from './nav';
import { Deco } from './deco';
import { canLinks, follow as followSite, handed, initNative, native, openLinks, openSettings, phone } from './native';
import { avatar, level as rank, toNext } from './art';
import { MARKS, crisp, paint3d, shot } from './car3d';
import { begin as senseSteps, feel, gait } from './gait';
import { ask as askSensors, facing } from './sensors';
import * as acc from './account';
import * as fr from './friends';
import * as ppl from './people';
import * as snd from './talk';
import * as use from './use';
import { logoOf, shape, stand, tint } from './adlook';
import { KINDS as BIZ, figure } from './solid';
import { read as readLink } from './link';
import { CAT, KIND, count, hours, people, km, kmt, mins, road, speak, step, setSpeaker } from './say';

// nobody may show this page inside theirs and steal taps
if (self !== top) { document.documentElement.remove(); throw new Error('framed'); }
const $ = (q: string, r: ParentNode = document) => r.querySelector(q) as HTMLElement;
const ui = $('#ui'), h = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
/** Android Auto shows this same page; its buttons live in the car's own templates */
const CAR = new URLSearchParams(location.search).has('car'), host = (m: object) => (window as any).CarHost?.post(JSON.stringify(m));
if (CAR) document.documentElement.classList.add('car');
const FC = (f: any[]) => ({ type: 'FeatureCollection' as const, features: f }), LINE = (c: any, p: any = {}) => ({ type: 'Feature', properties: p, geometry: { type: 'LineString', coordinates: c } });
const kept: Record<string, any> = {}, sent: Record<string, string> = {};
/** update a map layer only when its content changed; remembered so a new theme starts with it instead of blinking empty */
const put = (n: string, f: any[]) => { const k = JSON.stringify(f); if (sent[n] === k) return; sent[n] = k; kept[n] = FC(f); (map?.getSource(n) as GeoJSONSource | undefined)?.setData(kept[n]); };
const html = (e: HTMLElement | null, h: string) => { if (e && (e as any).__h !== h) { (e as any).__h = h; e.innerHTML = h; } };
let cats: string[] = [], map: GL, me: geo.Fix | null = null, follow = false, wantLocate = false;
declare const __BUILD__: string;
type Screen = 'home' | 'place' | 'routes' | 'nav' | 'over'; let screen: Screen = 'home';

function toast(t: string, act?: [string, () => void], ms = 4200) {
  if (CAR) { host({ t: 'toast', m: t }); if (act?.[0] === 'تغيير الطريق') act[1](); return; }
  $('.toast')?.remove(); const e = document.createElement('div'); e.className = 'toast'; e.setAttribute('role', 'status'); e.textContent = t;
  if (act) { const b = document.createElement('button'); b.textContent = act[0]; b.onclick = () => { e.remove(); act[1](); }; e.append(b); } e.style.bottom = rise(!!$('.sheet.full', ui)); document.body.append(e); setTimeout(() => e.remove(), ms);
}
/** render a panel; data-a attributes are the actions */
/** how high a message has to stand: above the panel, and above the speed and the buttons that stand on it */
const rise = (full: boolean) => { const o = full ? null : document.querySelector<HTMLElement>('.ov, .free:not([hidden])'); return (full ? 0 : dockH) + (document.body.classList.contains('tabs') ? $('#tabs').offsetHeight : 0) + 14 + (o ? o.offsetHeight + 10 : 0) + 'px'; };
let pins: Marker[] = [], drawn = '', dockH = 0, leave: (() => void) | null = null, tabAt: Tab = 'map'; type Tab = 'map' | 'crew' | 'rep' | 'me';
const still = matchMedia('(prefers-reduced-motion: reduce)'), EASE = 'cubic-bezier(.3,.7,.2,1)';
/** What is under the thumb never moves: one bar of tabs, and one surface above it that reshapes. Only what changed is animated, and nothing appears twice. */
function panel(markup: string, acts: Record<string, (el: HTMLElement) => void>, s: Screen) {
  const was = $('.sheet', ui), wasFull = !!was?.classList.contains('full'), full = markup.includes('sheet full'), h0 = was && !wasFull ? was.getBoundingClientRect().height : 0, list = was && $('.list', was), y0 = list?.scrollTop ?? 0;
  const key = s + (/<h2[^>]*>([^<]*)/.exec(markup)?.[1] ?? '') + (/data-v="(\w*)/.exec(markup)?.[1] ?? '') + full, same = key === drawn, deep = markup.includes('hd pg sub'), wasDeep = !!was && !!$('.pg.sub', was); drawn = key; screen = s; document.body.dataset.s = s; const out = acts.x ?? acts.back; leave = out ? () => out(ui) : null;
  tabs(track || !WIDE.matches && (s === 'routes' || s === 'nav' || markup.includes('id="q"') || full && !markup.includes('list page')) ? '' : s === 'home' || s === 'place' ? 'map' : markup.includes('class="grid"') ? 'rep' : full ? tabAt : 'map');
  if (wasFull && !full && !still.matches) { was!.remove(); was!.classList.add('ghost'); document.body.append(was!); if (list) list.scrollTop = y0; was!.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(14px)' }], { duration: 200, easing: 'ease-in', fill: 'forwards' }).onfinish = () => was!.remove(); }
  if (!markup.includes('id="res"')) { pins.forEach(m => m.remove()); pins = []; }
  ui.innerHTML = markup; dockH = $('.dock', ui)?.offsetHeight ?? 0; const now = $('.sheet', ui), msg = $('.toast'); if (msg) msg.style.bottom = rise(full); // a message stays above the panel, whatever its size
  if (now && !same && !still.matches) {
    const inner = [...now.children] as HTMLElement[], from = (o: Keyframe, ms = 220) => inner.forEach(e => e.animate([o, {}], { duration: ms, easing: EASE }));
    if (full && wasFull) from(deep !== wasDeep ? { opacity: 0, transform: `translateX(${deep ? -26 : 26}px)` } : { opacity: 0 });
    else if (full) now.animate([{ opacity: 0, transform: 'translateY(22px)' }, {}], { duration: 230, easing: EASE });
    else if (h0 && WIDE.matches) from({ opacity: 0 }, 200); // the panel keeps its size there, and the list above must know its room at once
    else if (h0) { const h1 = now.getBoundingClientRect().height; if (Math.abs(h1 - h0) > 2) now.animate([{ height: h0 + 'px', overflow: 'hidden' }, { height: h1 + 'px', overflow: 'hidden' }], { duration: 280, easing: EASE }); from({ opacity: 0 }, 260); }
    else now.animate([{ opacity: 0 }, {}], { duration: 200 });
  }
  const go = (e: Event) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]'); if (b && ui.contains(b)) { tap0(); acts[b.dataset.a!]?.(b); } };
  ui.onclick = go; if (map) { unpin(); hands(); } liveTag(); requestAnimationFrame(pad);
}
/** the bar of tabs. It is drawn once; afterwards only the lit one changes */
function tabs(t: Tab | '') {
  const bar = $('#tabs'); document.body.classList.toggle('tabs', !!t); bar.hidden = !t; if (!t) return;
  const T = (k: Tab, a: string, i: string, n: string) => `<button data-a="${a}" data-t="${k}" class="${k === 'rep' ? 'rep' : ''}">${i}<span>${n}</span></button>`;
  html(bar, T('map', 'tmap', icon('tmap'), 'الخريطة') + T('crew', 'crew', icon('crew'), 'أصدقائي') + T('rep', 'rep', icon('report'), 'إبلاغ') + T('me', 'me', avatar(S.prof.n, S.prof.pic, 26), 'القائمة'));
  for (const b of bar.querySelectorAll<HTMLElement>('button')) { if (b.dataset.t === t) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); b.classList.toggle('busy', b.dataset.t === 'crew' && fr.sharing().length > 0); }
  bar.onclick = e => { const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return; tap0(); ({ tmap: home, crew, rep: reportSheet, me: profile } as Record<string, () => void>)[b.dataset.a!](); };
}
/** the phone's own back button or gesture: one step back inside the app, and out of it only from the map */
function backKey() {
  history.replaceState({ base: 1 }, ''); history.pushState({ in: 1 }, '');
  addEventListener('popstate', e => {
    if (!e.state) return; // an opened link, not the back button
    if (e.state.base) { if (screen === 'home') return history.back(); history.pushState({ in: 1 }, ''); } // otherwise we are back from a link's own entry, and already where we should be
    if (screen === 'nav' && !leave) toast('الملاحة مستمرة', ['إنهاء', () => stopNav()]); else if (screen !== 'home') leave?.();
  });
}
/** how low on the screen we stand, so that more of the road ahead is seen: little when looking straight down */
const low = (k: number) => track ? k * [.55, 1, 1.1][S.cam] : roaming ? k * .75 : 0;
const padding = () => { const s = dockH + (document.body.classList.contains('tabs') ? $('#tabs').offsetHeight : 0); if (area) return { left: area[0], top: area[1] + (area[3] - area[1]) * low(.4), right: innerWidth - area[2], bottom: innerHeight - area[3] }; if (WIDE.matches) return { left: 0, right: 0, bottom: 0, top: screen === 'nav' || roaming ? innerHeight * low(.36) : 0 }; return innerWidth >= 760 ? { left: 0, right: 420, top: 0, bottom: 0 } : { bottom: Math.min(s, innerHeight * .6), top: screen === 'nav' || roaming ? innerHeight * low(.35) : 0, left: 0, right: 0 }; };
/** setPadding cancels a running camera move, so wait for it to finish */
/** while the map is with us its edges change gently, so that the arrow glides to its new place instead of jumping there */
let edges = false; const slide = (k: number) => { const P = map.getPadding() as any, Q = padding() as any, o: any = {}; edges = false; for (const i in Q) { const p = P[i] ?? 0, d = Q[i] - p; if (Math.abs(d) < .7) o[i] = Q[i]; else { o[i] = p + d * k; edges = true; } } return o; };
const pad = () => { if (!map) return; if (follow && me && pos && (track ? screen === 'nav' : screen === 'home') && performance.now() > flying) { wake(); return; } if (map.isMoving()) map.once('moveend', () => requestAnimationFrame(pad)); else { const a = map.getPadding(), b = padding(); if (Object.keys(b).some(k => Math.abs((a as any)[k] - (b as any)[k]) > 1)) map.setPadding(b); } };
/** slow in, slow out: the eye can follow where the map is going */
const SOFT = (t: number) => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const fly = (o: any) => { o = { duration: 1500, easing: SOFT, ...o }; flying = performance.now() + o.duration + 120; unpin(); requestAnimationFrame(() => requestAnimationFrame(() => map.easeTo({ ...o, padding: padding() }))); };
const fab = (a: string, i: string, l: string, on = false) => `<button class="fab ${on ? 'on' : ''}" data-a="${a}" aria-label="${l}">${icon(i)}</button>`;
const row = (o: { ic: string; c?: string; t: string; s?: string; d?: string; a: string; i?: number }) => `<button class="row" data-a="${o.a}" data-i="${o.i ?? ''}"><span class="b" style="--c:${o.c ?? '#0a7f8c'}">${icon(o.ic)}</span><span class="m"><b>${h(o.t)}</b><small>${h(o.s ?? '')}</small></span><span class="d">${h(o.d ?? '')}</span></button>`;

// ---------- sized for the screen ----------
/** A phone is read from a hand away, a car's screen from an arm away. The page is laid out with fewer points and shown larger:
 *  words, buttons, icons and the map's own names grow together and stay sharp. Wide screens get a fixed frame: buttons, panel, map. */
const WIDE = matchMedia('(orientation: landscape) and (min-width: 600px) and (max-height: 640px)'), SIZES = [1, 1.18, 1.38], canSize = !CAR && (native ? !!phone : matchMedia('(pointer: coarse)').matches); // some car units say they have a mouse, so the app does not ask
/** how much larger than laid out. In a car the shell has already done it, and says how much */
let K = CAR ? +(new URLSearchParams(location.search).get('k') ?? 1) || 1 : 1, width0 = 0, unit = localStorage.getItem('darbak-unit') === '1';
const ratio = () => Math.min(devicePixelRatio * (CAR ? 1 : K), lite() ? 1.5 : soft() ? 1.75 : 2.5), names = () => CAR ? 1.12 : WIDE.matches && unit ? 1.08 : 1;
/** larger writing must not mean a closer map: look from a little higher, so the same stretch of road stays in view */
const higher = () => Math.log2(Math.max(1, K)) * .8;
function fit(force = false) {
  const v = window.visualViewport; if (!canSize || !v) return; const W = Math.round(v.width * v.scale), H = v.height * v.scale; if (W < 200 || !force && Math.abs(W - width0) < 9) return; width0 = W; // the keyboard changes only the height
  const short = Math.min(W, Math.max(H, 300)), auto = unit ? Math.max(1, Math.min(1.9, short / 430)) : short < 480 ? 1 : Math.min(1.15, Math.sqrt(short / 430)), k = Math.round(auto * SIZES[S.size] * 100) / 100; if (k === K) return; K = k; crisp.k = k;
  ($('meta[name=viewport]') as HTMLMetaElement).content = `width=${k === 1 ? 'device-width,initial-scale=1' : Math.round(W / k)},viewport-fit=cover,user-scalable=no`; if (map) { map.setPixelRatio(ratio()); paint(); } remark(); carK = ''; for (const d of dots.values()) d.now = '';
}
/** the frame itself changed (turned, or resized): put the current page into the new one */
WIDE.addEventListener('change', () => { if (!map) return; paint(); if (track && screen === 'nav') navUI(); else if (screen === 'home') home(); else tabs(track ? '' : tabAt); requestAnimationFrame(pad); });
const tap0 = () => { phone?.tick({}).catch(() => {}); };
// ---------- theme ----------
let theme = { key: '', dark: false }, carDark: boolean | null = CAR && new URLSearchParams(location.search).has('dark') ? new URLSearchParams(location.search).get('dark') === '1' : null, later = false; // the car decides day or night on its own screen
function paint(force = false) {
  const c = map?.getCenter(), t = palette(carDark === null ? S.mode : carDark ? 'night' : 'day', c?.lng, c?.lat), key = JSON.stringify(t.p) + t.lamp + S.three + lite() + soft() + !!track + names(); document.documentElement.classList.toggle('dark', t.dark); bars(t.dark);
  if (!force && key === theme.key) return; if (map && !map.style?._loaded) { if (!later) { later = true; map.once('style.load', () => { later = false; paint(); }); } return; } // the first style is still on its way
  const flip = t.dark !== theme.dark; theme = { key, dark: t.dark };
  const st = makeStyle(t.p, t.sun, { three: S.three && !lite(), lite: lite(), soft: soft(), dark: t.dark, lamp: t.lamp, k: names(), nav: !!track, data: kept });
  const L = t.lamp, V = (a: string, b: string) => [1, 3, 5].map(i => (parseInt(a.slice(i, i + 2), 16) * (1 - L) + parseInt(b.slice(i, i + 2), 16) * L) / 255);
  deco.lamp = L; deco.colors.set([...V('#5f9a52', '#1d4a3a'), ...V('#86b45f', '#2a5b42'), ...V('#8a7256', '#3a3436'), ...V('#8e9aa0', '#46566e'), 1, .9, .7, 1, .62, .28]);
  if (!map) return st; if (flip) for (const i of map.listImages()) map.removeImage(i); map.setStyle(st, { diff: true }); terrainOn = null; map.once('styledata', () => { relief(); plantAll(); }); return st;
}
/** Phones differ. While the map moves its pictures are timed; when they come slowly for a while, the map gives up its finest things, and then the third dimension. A choice made by hand in the settings is never touched */
let beatAt = 0, beating = false, beats: number[] = [], strikes = 0;
function pulse() {
  const t = performance.now(), d = t - beatAt, on = map.isMoving() || follow && !!me && me.v > 2, both = on && beating; beatAt = t; beating = on; if (!both || d > 3000 || t < 7000 || document.hidden || S.lite !== null || S.q > 1 || lite()) return; /* the pauses between movements do not count */
  beats.push(d); const sum = beats.reduce((a, b) => a + b, 0), crawl = sum / beats.length > 200; if (beats.length < 4 || sum < (crawl ? 1600 : 2500)) return; const m = [...beats].sort((a, b) => a - b)[beats.length >> 1]; beats = []; strikes = m > 200 ? 2 : m > 48 ? strikes + 1 : 0; if (strikes < 2) return;
  strikes = 0; S.q++; S.qAt = Date.now(); save(); map.setPixelRatio(ratio()); paint(true); plantAll();
}
/** trees and lamps: they stand in front of or behind the houses, and under every name */
const deco = new Deco(async (x, y) => { const [v, b] = await Promise.all([mapTile('v', 14, x, y), mapTile('b', 14, x, y).catch(() => null)]); return v ? call('plant', v, x, y, b) : null; });
function plantAll() { if (soft()) { if (map.getLayer('deco')) map.removeLayer('deco'); return; } if (!map.getLayer('deco') && map.getLayer('road-n')) map.addLayer(deco, 'road-n'); }
/** clock and battery of the phone stay readable on our colours */
let barsAre: boolean | null = null; function bars(dark: boolean) { if (!native || CAR || barsAre === dark) return; barsAre = dark; (window as any).Capacitor?.Plugins?.SystemBars?.setStyle?.({ style: dark ? 'DARK' : 'LIGHT' })?.catch?.(() => {}); }
function redraw() { drawHaz(); drawRoutes(); drawTraffic(); drawAcc(); relief(); }
/** real relief only where there are mountains, and never under a moving arrow: it makes the camera bob */
let terrainOn: boolean | null = null; const HILLS = ['IQ-AR', 'IQ-DA', 'IQ-SU', 'IQ-HA'];
function relief() { const c = map.getCenter(), want = S.three && !lite() && !track && !follow && HILLS.includes(regionAt(c.lng, c.lat)?.id ?? ''); if (want === terrainOn) return; terrainOn = want; try { map.setTerrain(want ? { source: 'dem3', exaggeration: 1.15 } : null); } catch { terrainOn = null; } }

// ---------- home ----------
const QUICK = ['fuel', 'food', 'pharmacy', 'hospital', 'cafe', 'market', 'mosque', 'bank', 'parking', 'car'], ONWAY = ['fuel', 'food', 'cafe', 'pharmacy', 'mosque', 'market', 'car', 'bank'];
const apart = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot((a.x - b.x) * Math.cos(a.y * Math.PI / 180), a.y - b.y) * 111195;
const tile = (a: string, k: string, i: string, n: string, c = '') => `<button class="tile" data-a="${a}" data-k="${k}"${c ? ` style="--c:${c}"` : ''}>${icon(i)}<span>${n}</span></button>`, BRIEF: Record<string, string> = { fuel: 'وقود', food: 'مطاعم', parking: 'موقف' };
/** one question and a few even answers. Everything else waits behind "more" */
function home(all: unknown = false) {
  const open = all === true; showCar(); sel = null; stops = []; stopMarks(); selMark?.remove(); routes = []; drawRoutes();
  const mine1 = (k: 'home' | 'work', n: string) => tile('spot', k, k, n + (S[k] ? '' : '<small>إضافة</small>')), top = [S.parked ? tile('spot', 'parked', 'car', 'سيارتي') : '', mine1('home', 'المنزل'), mine1('work', 'العمل')].filter(Boolean);
  const l = open ? [...top, ...S.saved.slice(0, 8).map((q, k) => tile('kept', String(k), 'star', h(q.n))), tile('addr', '', 'plus', 'إضافة عنوان'), '<h3>أماكن قريبة</h3>', ...QUICK.map(c => tile('cat', c, c, BRIEF[c] ?? CAT[c], CATC[c])), tile('less', '', 'less', 'أقل')] : [...top, tile('more', '', 'more', 'المزيد')];
  tabAt = 'map'; panel(`<div class="dock"><div class="sheet home" data-v="${open}"><div class="free" hidden></div><div class="go1"><button class="bar" data-a="find">${icon('search')}<span><b>إلى أين؟</b><small class="live"></small></span></button><button class="sq ${follow ? 'on' : ''}" data-a="locate" aria-label="${follow ? CAM[S.cam] + '. اضغط لتغييره' : 'موقعي'}" aria-pressed="${follow}">${icon(follow ? 'v' + S.cam : 'locate')}</button></div>
  <div class="tiles"${open ? '' : ` style="grid-template-columns:repeat(${l.length},1fr)"`}>${l.join('')}</div></div></div>`,
  { find: () => find(''), cat: b => found('أقرب ' + CAT[b.dataset.k!]), spot: b => { const k = b.dataset.k as 'home' | 'work' | 'parked', q = S[k]; if (!q) address(k as 'home'); else pick(k === 'parked' ? q : { ...q, n: k === 'home' ? 'المنزل' : 'العمل', sub: q.n }); }, kept: b => pick(S.saved[+b.dataset.k!]), addr: () => address('new'), locate: eye, more: () => home(true), less: () => home() }, 'home'); cruise();
}
/** an address of my own: looked up, where I stand, or put on the map by hand. The pin can be moved to the door before saving */
type Own = 'home' | 'work' | 'new'; const OWN: Record<Own, string> = { home: 'عنوان المنزل', work: 'عنوان العمل', new: 'إضافة عنوان' };
function address(k: Own) {
  const at = (s: Spot) => place1(k, s), c = () => ({ n: '', x: map.getCenter().lng, y: map.getCenter().lat });
  panel(`<div class="dock"><div class="sheet"><div class="hd"><div><h2>${OWN[k]}</h2></div><button class="cl" data-a="x" aria-label="إغلاق">${icon('x')}</button></div><div class="tiles three">${tile('find', '', 'search', 'بحث')}${tile('here', '', 'locate', 'موقعي الحالي')}${tile('map', '', 'pin', 'على الخريطة')}</div></div></div>`,
    { x: home, find: () => find('', at, OWN[k]), here: () => { if (!me) { toast('يلزم تحديد موقعك'); return locate(); } at({ n: '', x: me.x, y: me.y }); }, map: () => at(c()) }, 'over');
}
function place1(k: Own, s: Spot) {
  sel = null; follow = false; flag(s); selMark!.setDraggable(true); fly({ center: [s.x, s.y], zoom: Math.max(map.getZoom(), 17), pitch: 0, duration: 900 });
  const put1 = (e: any) => { if ($('#own', ui)) selMark?.setLngLat(e.lngLat); else off1(); }, off1 = () => map.off('click', put1); map.on('click', put1);
  panel(`<div class="dock"><div class="sheet slim" id="own"><div class="hd"><div><h2>${OWN[k]}</h2><p class="one">اضغط على الخريطة أو اسحب الدبوس إلى الباب</p></div><button class="cl" data-a="x" aria-label="إغلاق">${icon('x')}</button></div>${k === 'new' ? `<input id="an" class="in" style="margin-top:10px" maxlength="40" aria-label="اسم العنوان" placeholder="اسم العنوان، مثل: بيت أهلي" value="${h(s.n)}">` : ''}<div class="acts"><button class="btn go" data-a="ok">${icon('check')}حفظ</button></div></div></div>`,
    { x: () => { off1(); home(); }, ok: async () => {
      const p = selMark!.getLngLat(), n = k === 'new' ? val('#an') : s.n; if (k === 'new' && n.length < 2) return toast('اكتب اسمًا للعنوان'); if (!regionAt(p.lng, p.lat)) return toast('الموقع خارج العراق'); off1();
      const a = await call('around', { x: p.lng, y: p.lat }).catch(() => ({})), where = [a.mark ? `قرب ${a.mark}` : '', a.area, a.town].filter((v, i, l) => v && l.indexOf(v) === i).join('، '), q: Spot = { n: n || where || 'مكان على الخريطة', x: p.lng, y: p.lat, ...(k === 'new' && where ? { sub: where } : {}) };
      if (k === 'new') S.saved = [q, ...S.saved.filter(o => !same(o, q))]; else S[k] = q; save(); home(); toast(k === 'new' ? `حُفظ «${q.n}»` : k === 'home' ? 'حُفظ عنوان المنزل' : 'حُفظ عنوان العمل'); } }, 'over');
}
function liveTag() {
  const e = $('.live', ui); if (!e) return; const s = live.state(); e.classList.toggle('on', s === 'on');
  const n = seenN; html(e, `<i></i>${s === 'on' ? `${n ? count(n) + ' قربك' : 'مباشر'}` : s === 'off' ? 'دون بلاغات' : !navigator.onLine ? 'دون اتصال' : live.lastMsg ? `آخر تحديث منذ ${mins((Date.now() - live.lastMsg) / 1000, true)}` : 'جارٍ الاتصال'}`);
}
/** the ways the map can follow us; pressing the button again goes to the next */
const CAM = ['عرض ثنائي الأبعاد', 'عرض ثلاثي الأبعاد', 'عرض واسع'];
/** zoom and lean chosen with the fingers stay until the button is pressed */
let held: number | null = null, tilt: number | null = null;
const camZoom = () => held ?? (onFoot || gait.foot ? [17.8, 18.2, 17.2][S.cam] : S.cam === 2 ? 16 - Math.min(1.3, speed / 18) : (S.cam ? 17.4 : 16.9) - Math.min(1.8, speed / 14)) - higher(), camPitch = () => tilt ?? [0, S.three ? 54 : 40, 63][S.cam];
/** driving about without a route, the map still looks where we are going */
const roam = () => !track && follow && screen === 'home' && !!me && !gait.foot && me.h >= 0 && speed > 2.2;
function recam(ms = 900) { if (!me) return; zoomTo = Math.min(19.2, camZoom()); const b = track ? bear : S.cam ? me.h >= 0 && me.v > 1 ? me.h : map.getBearing() : 0; if (!track) bear = b; fly({ center: [me.x, me.y], zoom: track ? zoomTo : Math.max(zoomTo, S.cam === 2 ? 15 : 15.8), pitch: camPitch(), bearing: b, duration: ms }); }
/** the button itself: back to us, or the next way of looking */
const eye = () => { askSensors(); locate(true); };
geo.onFoot(() => gait.foot || onFoot);
function locate(pressed = false) {
  const here = pressed && follow && !!me && (track ? screen === 'nav' : screen === 'home'), own = held !== null || tilt !== null; held = null; tilt = null;
  if (here && own && (Math.abs(map.getZoom() - camZoom()) > .5 || Math.abs(map.getPitch() - camPitch()) > 6)) return recam(); // the size was changed by hand: first back to the usual one
  if (here && performance.now() > flying - 300) { S.cam = (S.cam + 1) % 3; save(); recam(); document.body.dataset.cam = String(S.cam); if (track) navUI(); else home(); toast(CAM[S.cam], undefined, 1500); host({ t: 'cam', k: S.cam }); return; }
  if (track) { follow = true; navUI(); recam(1000); return; }
  wantLocate = true; follow = true; geo.start(onFix, denied => { if (denied) { follow = false; wantLocate = false; toast('الوصول إلى الموقع غير مسموح. فعّل إذن الموقع من الإعدادات'); } else if (!me) toast('لم تصل إشارة GPS بعد. انتقل إلى مكان مكشوف'); });
  if (me) fly({ center: [me.x, me.y], zoom: Math.max(map.getZoom(), 15.5) }); if (screen === 'home') home();
}

/** while the map is with us, two fingers and the wheel change the size around us; otherwise around the fingers */
let round = false; function hands() { if (!map || round === follow) return; round = follow; const o: any = follow ? { around: 'center' } : {}; for (const k of ['touchZoomRotate', 'scrollZoom'] as const) { const q = map[k] as any; if (q.isEnabled()) { q.disable(); q.enable(o); } } }
// ---------- search ----------
let hits: Hit[] = [], ask = 0;
const Rec = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition, mic = phone ? true : !!Rec && !native;
function listen(done: (t: string) => void) { if (phone) { phone.hear().then(r => { if (r.text) done(r.text); }).catch(e => { if (/none/.test(String(e?.message))) toast('البحث بالصوت يحتاج تطبيق Google على هاتفك'); }); return; } const q = new Rec(); q.lang = 'ar-IQ'; q.onresult = (e: any) => done(e.results[0][0].transcript); q.onerror = (e: any) => toast(e.error === 'not-allowed' ? 'إذن الميكروفون غير مفعّل' : 'لم نسمعك جيدًا، حاول مجددًا'); q.start(); toast('تحدّث الآن'); }
function find(q: string, then: (s: Spot) => void = pick, hint = 'مكان، شارع، أو «صيدلية قرب جامع»') {
  const back = () => track ? tripPlan() : then === pick ? home() : routes.length ? showRoutes(false) : home();
  panel(`<div class="sheet full"><label class="bar">${icon('search')}<input id="q" type="search" enterkeyhint="search" autocomplete="off" aria-label="بحث" placeholder="${hint}">${mic ? `<button data-a="mic" aria-label="بحث بالصوت">${icon('mic')}</button>` : ''}<button data-a="back" aria-label="رجوع">${icon('x')}</button></label><div class="list" aria-live="polite"></div></div>`,
    { back, mic: () => listen(t => { i.value = t; submit(); }), hit: b => { const r = hits[+b.dataset.i!]; use.hit('find'); then({ n: r.door ? `${r.in}، ${r.n}` : r.n, x: r.x, y: r.y, c: cats[r.c], ph: r.ph, hrs: r.hrs }); }, old: b => then([...S.saved, ...S.recent][+b.dataset.i!]), all: () => submit() }, 'over');
  const i = $('#q') as HTMLInputElement, l = $('.list', ui); i.value = q; i.focus();
  const submit = () => { if (i.value.trim()) { i.blur(); found(i.value.trim(), then, hint); } }; i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } };
  const run = async () => {
    const n = ++ask, v = i.value.trim(), at = me ?? { x: map.getCenter().lng, y: map.getCenter().lat };
    if (!v) { const o = [...S.saved, ...S.recent]; l.innerHTML = o.length ? o.map((s, k) => row({ ic: k < S.saved.length ? 'star' : 'clock', t: s.n, s: s.sub || (s.c ? CAT[s.c] : ''), a: 'old', i: k, c: '#5f7080' })).join('') : '<p style="padding:16px 6px">اكتب اسم مكان، أو جرّب: «مقهى قرب المنصور»</p>'; return; }
    hits = await call('search', v, { x: at.x, y: at.y }); if (n !== ask || !l.isConnected) return;
    l.innerHTML = (hits.length ? `<button class="row all" data-a="all"><span class="b">${icon('tmap')}</span><span class="m"><b>عرض كل النتائج على الخريطة</b><small>الأقرب إليك أولًا</small></span>${icon('back')}</button>` : '') + hits.map((r, k) => { const c = cats[r.c]; return (r.door ? '<div class="door">' : '') + row({ ic: c, c: CATC[c], t: r.n, s: r.door ? '' : [CAT[c], r.near ? 'قرب ' + r.near : '', r.in ?? '', index.regions.find(g => g.i === r.g)?.ar].filter((v, i, l) => l.indexOf(v) === i).filter(Boolean).join(' · '), d: kmt(r.d!), a: 'hit', i: k }) + (r.door ? '</div>' : ''); }).join('') || `<p style="padding:16px 6px">لم نجد «${h(v)}». جرّب اسم المنطقة أو أقرب معلم، أو اضغط مطولاً على الخريطة لتحديد المكان.</p>`;
  };
  let t = 0; i.oninput = () => { clearTimeout(t); t = window.setTimeout(run, 90); }; run(); loading.then(run);
}
let loading: Promise<void> = Promise.resolve();
/** the answers page: what was asked for, nearest first, as a list and as numbered pins on the map above it */
async function found(q: string, then?: (s: Spot) => void, hint?: string, keep?: Hit[]) { if (!keep) use.hit('find');
  const choose = then ?? pick, close = () => track ? tripPlan() : choose === pick ? home() : routes.length ? showRoutes(false) : home(), at = me ?? { x: map.getCenter().lng, y: map.getCenter().lat };
  const draw = (l: Hit[] | null) => panel(`<div class="dock"><div class="sheet" id="res"><div class="hd"><button class="to" data-a="edit"><h2>${h(q)}</h2><p class="one">${!l ? 'جارٍ البحث' : l.length ? `${l.length === 1 ? 'نتيجة واحدة' : l.length === 2 ? 'نتيجتان' : l.length < 11 ? l.length + ' نتائج' : l.length + ' نتيجة'}، الأقرب أولًا` : 'لا توجد نتائج'}</p></button><button class="tool" data-a="edit">${icon('edit')}تعديل</button><button class="cl" data-a="x" aria-label="إغلاق">${icon('x')}</button></div>
    <div class="list">${(l ?? []).map((r, k) => { const c = cats[r.c]; return `<button class="row" data-a="hit" data-i="${k}"><span class="b no" style="--c:${CATC[c] ?? '#0a7f8c'}">${k + 1}</span><span class="m"><b>${h(r.door ? `${r.in}، ${r.n}` : r.n)}</b><small>${h([CAT[c], r.near ? 'قرب ' + r.near : '', r.door ? '' : r.in ?? '', index.regions.find(g => g.i === r.g)?.ar].filter((v, i, a) => v && a.indexOf(v) === i).join(' · '))}</small></span><span class="d">${kmt(r.d!)}</span></button>`; }).join('') || (l ? `<p style="padding:10px 0 16px">لم نجد «${h(q)}». جرّب اسم المنطقة أو أقرب معلم، أو اضغط مطولًا على الخريطة لتحديد المكان.</p>` : '')}${l && !track && choose === pick ? `<button class="row all" data-a="new"><span class="b">${icon('plus')}</span><span class="m"><b>المكان غير موجود؟ أضفه</b><small>نراجعه ثم يظهر للجميع</small></span></button>` : ''}</div></div></div>`,
    { x: close, new: () => addHere(q.replace(/^أقرب /, '')), edit: () => find(q, choose, hint), hit: b => open(+b.dataset.i!) }, 'over');
  const open = (k: number) => { const r = l[k], s: Spot = { n: r.door ? `${r.in}، ${r.n}` : r.n, x: r.x, y: r.y, c: cats[r.c], ph: r.ph, hrs: r.hrs }; if (choose === pick) pick(s, () => found(q, then, hint, l)); else choose(s); };
  let l: Hit[] = keep ?? []; selMark?.remove(); sel = track ? sel : null; draw(keep ?? null); const mine = $('#res', ui); if (!keep) { await loading; l = await call('results', q, { x: at.x, y: at.y }); if (!mine.isConnected) return; draw(l); }
  pins.forEach(m => m.remove()); pins = l.slice(0, 30).map((r, k) => { const e = document.createElement('button'); e.className = 'rs'; e.style.setProperty('--c', CATC[cats[r.c]] ?? '#0a7f8c'); e.textContent = String(k + 1); e.setAttribute('aria-label', r.n); e.onclick = ev => { ev.stopPropagation(); open(k); }; e.style.zIndex = String(40 - k); return new Marker({ element: e, anchor: 'bottom', opacityWhenCovered: '1' }).setLngLat([r.x, r.y]).addTo(map); });
  if (!l.length || track) return; follow = false; const near = l.filter(r => r.d! < Math.max(3000, l[0].d! * 2.2)).slice(0, 10), P = [...(near.length ? near : l.slice(0, 1))], X = P.map(p => p.x), Y = P.map(p => p.y); if (me && l[0].d! < 60000) { X.push(me.x); Y.push(me.y); }
  requestAnimationFrame(() => map.fitBounds([[Math.min(...X), Math.min(...Y)], [Math.max(...X), Math.max(...Y)]], { padding: { top: 60, left: 40, right: 40, bottom: 24 }, maxZoom: 16, pitch: 0, bearing: 0, duration: 1100, easing: SOFT }));
}

// ---------- place ----------
let sel: Spot | null = null, selMark: Marker | null = null;
function flag(s: Spot) { selMark?.remove(); if (S.parked && same(s, S.parked)) { showCar(); return; } // the car itself is the mark
  const e = document.createElement('div'); e.className = 'dest'; e.innerHTML = icon('pin'); selMark = new Marker({ element: e, anchor: 'bottom', opacityWhenCovered: '1' }).setLngLat([s.x, s.y]).addTo(map); }
async function pick(s: Spot, from?: () => void) {
  sel = s; follow = false; flag(s); fly({ center: [s.x, s.y], zoom: Math.max(map.getZoom(), 15.5), pitch: S.three ? 45 : 0 });
  let more = false, doors: Hit[] = []; const draw = () => { const k = S.saved.some(q => same(q, s)), own: Own | '' = s.n === 'المنزل' && S.home && same(S.home, s) ? 'home' : s.n === 'العمل' && S.work && same(S.work, s) ? 'work' : '', car = !!S.parked && same(s, S.parked); panel(`<div class="dock"><div class="sheet slim"><div class="hd"><div><h2>${h(s.n)}</h2><p class="one">${h([car ? `ركنتها منذ ${mins((Date.now() - S.parked!.at) / 1000, true)}` : s.c && CAT[s.c], s.sub, s.hrs && hours(s.hrs), me && kmt(Math.hypot((s.x - me.x) * .84, s.y - me.y) * 111195) + ' منك'].filter(Boolean).join(' · '))}</p></div><button class="cl" data-a="x" aria-label="إغلاق">${icon('x')}</button></div>
    <div class="tools">${car ? `<button class="btn go" data-a="foot">${icon('walk')}امشِ إلى سيارتي</button>` : `<button class="btn go" data-a="go">${icon('go')}الاتجاهات</button><button class="tool ${k ? 'on' : ''}" data-a="save" aria-pressed="${k}">${icon('star')}${k ? 'محفوظ' : 'حفظ'}</button>`}<button class="tool ${more ? 'on' : ''}" data-a="more" aria-expanded="${more}">${icon(more ? 'less' : 'more')}${more ? 'أقل' : 'المزيد'}</button></div>
    ${spot0(s) ? `<div class="chips"><button class="chip" data-a="fix">${icon('plus')}إضافة مكان هنا</button></div>` : ''}${doors.length ? `<div class="chips" aria-label="المداخل">${doors.map((d, i) => `<button class="chip" style="--c:${CATC.gate}" data-a="door" data-i="${i}">${icon('gate')}${h(d.n)}</button>`).join('')}</div>` : ''}${more ? `<div class="chips wrap"><button class="chip" data-a="share">${icon('share')}مشاركة</button>${car ? `<button class="chip" data-a="carhere">${icon('pin')}نقلها إلى هنا</button><button class="chip" data-a="carno">${icon('x')}إزالة</button>` : ''}${s.ph ? `<a class="chip" style="color:inherit;text-decoration:none" href="tel:${h(s.ph.replace(/[^+\d]/g, ''))}">${icon('phone')}اتصال</a>` : ''}${own ? `<button class="chip" data-a="chg">${icon('edit')}تغيير العنوان</button><button class="chip" data-a="rmv">${icon('del')}إزالة</button>` : car ? '' : `<button class="chip" data-a="home">${icon('home')}هذا منزلي</button><button class="chip" data-a="work">${icon('work')}هذا عملي</button><button class="chip" data-a="fix">${icon('edit')}اقتراح تعديل</button>`}</div>` : ''}</div></div>`,
    { x: from ?? home, door: b => { const d = doors[+b.dataset.i!]; pick({ n: `${s.n}، ${d.n}`, x: d.x, y: d.y, c: 'gate' }, from); }, chg: () => address(own as Own), rmv: () => { delete S[own as 'home']; save(); home(); }, foot: () => walkTo(s), carhere: () => { if (!me) return toast('يلزم تحديد موقعك'); park(me, me.h); pick(S.parked!); toast('حفظنا مكان سيارتك هنا'); }, carno: () => { delete S.parked; save(); home(); }, go: () => plan(), more: () => { more = !more; draw(); }, save: () => { S.saved = k ? S.saved.filter(q => !same(q, s)) : [s, ...S.saved]; save(); draw(); }, home: () => { S.home = s; save(); toast('تم حفظ المنزل'); }, work: () => { S.work = s; save(); toast('تم حفظ مكان العمل'); }, share: () => share(s), fix: () => correct(s) }, 'place'); };
  draw(); if (s.c !== 'gate') call('doors', s.n, me ?? s, s.x, s.y).then((d: Hit[]) => { if (d.length && sel === s && screen === 'place') { doors = d.slice(0, 8); draw(); } });
  if (!s.sub) { const a = await call('around', { x: s.x, y: s.y }); s.sub = [a.mark && a.mark !== s.n ? `قرب ${a.mark}` : '', a.area !== s.n ? a.area : '', a.town].filter((v, i, l) => v && l.indexOf(v) === i).join('، '); if (sel === s && screen === 'place') draw(); }
}
/** a place handed over by another app */
async function arrived(text: string) {
  const own = /^darbak:(home|work|car|search|report|answer)$/.exec(text); if (own?.[1] === 'answer') return answer(); if (own) { await loading; const a = own[1], s = a === 'home' ? S.home : a === 'work' ? S.work : a === 'car' ? S.parked : undefined; if (a === 'search') return find(''); if (a === 'report') return reportSheet(); return s ? pick(a === 'car' ? s : { ...s, n: a === 'home' ? 'المنزل' : 'العمل', sub: s.n }) : a === 'car' ? toast('لا يوجد مكان محفوظ لسيارتك') : address(a as Own); }
  let c: { x: number; y: number } = me ?? { x: map.getCenter().lng, y: map.getCenter().lat }, f = readLink(text, c);
  if (f && 'short' in f) { toast('جارٍ فتح الموقع'); try { const { url } = await acc.post('unshort', { url: f.short }); f = readLink(url, c); } catch (e: any) { return toast(e.message); } $('.toast')?.remove(); }
  if (!f || 'short' in f) return toast('لم نجد موقعًا في هذا الرابط'); if ('group' in f) return ask2(f.group);
  if (CAR) { if ('q' in f) { const [h0] = await call<Hit[]>('search', f.q, { x: c.x, y: c.y }); return h0 ? carGo({ n: h0.n, x: h0.x, y: h0.y }) : toast(`لم نجد «${f.q}»`); } return carGo({ n: f.n || 'موقع مرسل إليك', x: f.x, y: f.y }); }
  if ('q' in f) return track ? toast(`وصلك: ${f.q}`, ['بحث', () => found(f.q, setDest)], 12000) : found(f.q);
  if (!regionAt(f.x, f.y)) return toast('هذا الموقع خارج العراق، ودربك يغطي العراق فقط'); const s: Spot = { n: f.n || 'موقع مرسل إليك', x: f.x, y: f.y };
  if (track) toast(`وصلك موقع: ${s.n}`, ['اذهب إليه', () => setDest(s)], 15000); else pick(s);
}
async function share(s: Spot) { const u = `${native ? SITE : location.origin + location.pathname}#p=${s.y.toFixed(5)},${s.x.toFixed(5)},${encodeURIComponent(s.n)}`; if (navigator.share) await navigator.share({ title: s.n, url: u }).catch(() => {}); else { await navigator.clipboard.writeText(u); toast('تم نسخ الرابط'); } }
const KINDS = Object.keys(CAT).filter(k => !['area', 'street', 'building', 'gate', 'police', 'other'].includes(k)).concat('other');
const choice = (id: string, v?: string) => `<select id="${id}" class="in" aria-label="نوع المكان">${v && KINDS.includes(v) ? '' : '<option value="">اختر النوع</option>'}${KINDS.map(k => `<option value="${k}" ${k === v ? 'selected' : ''}>${k === 'other' ? 'غير ذلك' : CAT[k]}</option>`).join('')}</select>`;
const spot0 = (s: Spot) => s.n === 'مكان على الخريطة' || s.n === 'مكانك الحالي';
/** suggest a new place, a correction, or that a place has closed. Reviewers decide; nobody else sees it before that */
function correct(s: Spot, name = '') {
  const fresh = spot0(s) || !!name, back = () => name ? home() : pick(s); follow = false; flag(s); selMark!.setDraggable(true); let gone = false;
  const send = async (b: HTMLElement) => {
    const n = gone ? s.n : val('#nm'), c = gone ? s.c ?? 'other' : ($('#kd', ui) as HTMLSelectElement).value, p = selMark!.getLngLat(); if (n.length < 2) return toast('اكتب اسم المكان'); if (!c) return toast('اختر نوع المكان'); (b as HTMLButtonElement).disabled = true;
    try { const a = await call('around', { x: p.lng, y: p.lat }), id = await ppl.suggest({ kind: gone ? 'gone' : fresh ? 'add' : 'fix', n, c, x: p.lng, y: p.lat, ph: gone ? '' : val('#ph2'), note: val('#nt'), ar: [a.area, a.town].filter((v: string, i: number, l: string[]) => v && l.indexOf(v) === i).join('، '), was: fresh ? '' : s.n, wx: s.x, wy: s.y });
      if (!S.sug.some(q => q.id === id)) S.sug.unshift({ id, n: gone ? `${n} (مغلق)` : n, c, x: p.lng, y: p.lat, st: 0, at: Date.now() }); S.sug = S.sug.slice(0, 200); save(); home(); toast('وصل اقتراحك، ويظهر للجميع بعد المراجعة. شكرًا لك'); } catch (e: any) { (b as HTMLButtonElement).disabled = false; toast(e.message); }
  };
  panel(`<div class="dock"><div class="sheet add"><div class="hd"><div><h2>${fresh ? 'إضافة مكان' : 'اقتراح تعديل'}</h2><p class="one">اسحب الدبوس إلى موضع الباب بالضبط</p></div><button class="cl" data-a="x" aria-label="إغلاق">${icon('x')}</button></div><div class="two"><input id="nm" class="in" maxlength="80" aria-label="اسم المكان" placeholder="اسم المكان" value="${h(name || (fresh ? '' : s.n))}">${choice('kd', s.c)}</div><div class="two"><input id="ph2" class="in" type="tel" inputmode="tel" maxlength="20" dir="rtl" aria-label="الهاتف" placeholder="الهاتف (اختياري)" value="${h(s.ph ?? '')}"><input id="nt" class="in" maxlength="300" aria-label="ملاحظة للمراجع" placeholder="ملاحظة (اختياري)"></div><div class="acts">${fresh ? '' : '<button class="btn" data-a="gone">مغلق نهائيًا</button>'}<button class="btn go" data-a="ok">إرسال للمراجعة</button></div></div></div>`,
    { x: back, ok: send, gone: b => { gone = true; send(b); } }, 'over'); fly({ center: [s.x, s.y], zoom: Math.max(map.getZoom(), 17), pitch: 0, duration: 900 });
}
const here = (): Spot => me ? { n: 'مكانك الحالي', x: me.x, y: me.y } : { n: 'مكان على الخريطة', x: map.getCenter().lng, y: map.getCenter().lat };
function addHere(name = ' ') { if (regionAt(here().x, here().y)) correct(here(), name); else toast('الموقع خارج العراق'); }
function mySpots() {
  const ST = ['قيد المراجعة', 'منشور للجميع', 'لم يُقبل']; page('الأماكن التي أضفتها', `<p>أضف المحلات والأماكن التي تعرفها. نراجع كل اقتراح قبل ظهوره للجميع، ولك 20 نقطة عن كل مكان يُنشر. لا تضف بيوت الأشخاص.</p><div class="acts"><button class="btn go" data-a="new">${icon('plus')}إضافة مكان هنا</button></div>${S.sug.length ? `<div class="box">${S.sug.map((q, i) => `<button class="link" data-a="see" data-i="${i}"><span class="b" style="background:${CATC[q.c] ?? '#0a7f8c'};color:#fff">${icon(q.c)}</span><span class="m"><b>${h(q.n)}</b><small class="st${q.st}">${ST[q.st]}</small></span></button>`).join('')}</div>` : ''}`, { new: () => addHere(), see: b => { const q = S.sug[+b.dataset.i!]; pick({ n: q.n, x: q.x, y: q.y, c: q.c }, mySpots); } }, profile);
  checkMine().then(c => { if (c && screen === 'over' && $('.ttl', ui)?.textContent === 'الأماكن التي أضفتها') mySpots(); });
}
async function checkMine() { const was = JSON.stringify(S.sug.map(q => q.st)); try { const l = await ppl.news(); if (l.length) { earn(20 * l.length); toast(l.length === 1 ? `نُشر «${l[0].n}» للجميع، شكرًا لك` : `نُشرت ${l.length} من أماكنك للجميع، شكرًا لك`); } } catch { /* offline */ } return was !== JSON.stringify(S.sug.map(q => q.st)); }
const showPeople = () => { const l = ppl.all(); call('people', l); put('ppl', l.filter(p => p.kind !== 'gone').map(p => ({ type: 'Feature', properties: { n: p.n, c: p.c }, geometry: { type: 'Point', coordinates: [p.x, p.y] } }))); };
// ---------- review ----------
let waiting = 0, reviewer = false;
async function peekQueue() { try { const q = await ppl.queue(); reviewer = !!q; waiting = q?.n ?? 0; if (reviewer && $('.ttl', ui)?.textContent === 'القائمة') profile(); } catch { /* offline */ } }
/** one suggestion at a time, on the map, with everything needed to decide */
async function review(list?: ppl.Waiting[], k = 0) {
  if (!list || k >= list.length) { const q = await ppl.queue().catch(e => { toast(e.message); return null; }); if (!q) return profile(); waiting = q.n; list = q.l; k = 0; if (!list.length) { profile(); return toast('لا توجد أماكن بانتظار المراجعة'); } }
  const l = list, p = l[k], s: Spot = { n: p.n, x: p.x, y: p.y, c: p.c }; sel = null; follow = false; flag(s); selMark!.setDraggable(true); const near: { n: string; d: number }[] = await call('nearby', p.x, p.y), age = mins((Date.now() - p.at) / 1000, true), next = () => review(l, k + 1);
  const act = (st: 1 | 2) => async (b: HTMLElement) => { const n = val('#nm'), c = ($('#kd', ui) as HTMLSelectElement).value || 'other', q = selMark!.getLngLat(); (b as HTMLButtonElement).disabled = true;
    try { await ppl.decide(p.id, st, { n, c, x: q.lng, y: q.lat }); waiting = Math.max(0, waiting - 1); await next(); if (st === 1) ppl.refresh().then(showPeople); toast(st === 1 ? `نُشر «${n}»` : `رُفض «${n}»`, ['تراجع', async () => { await ppl.decide(p.id, 0).catch(e => toast(e.message)); ppl.refresh().then(showPeople); review(); }], 7000); } catch (e: any) { (b as HTMLButtonElement).disabled = false; toast(e.message); } };
  panel(`<div class="dock"><div class="sheet add"><div class="hd"><div><h2>${p.kind === 'add' ? 'مكان جديد' : p.kind === 'fix' ? 'تعديل' : 'مكان مغلق'}</h2><p class="one">بقي ${waiting} · ${h([p.ar, 'منذ ' + age, p.v > 1 ? `اقترحه ${people(p.v)}` : ''].filter(Boolean).join(' · '))}</p></div><button class="cl" data-a="x" aria-label="إغلاق">${icon('x')}</button></div><div class="two"><input id="nm" class="in" maxlength="80" aria-label="اسم المكان" value="${h(p.n)}">${choice('kd', p.c)}</div>
    <p class="facts">${[p.kind !== 'add' ? `الاسم الحالي: ${h(p.was)}` : '', p.ph ? `الهاتف: <a dir="ltr" href="tel:${h(p.ph)}">${h(p.ph)}</a>` : '', p.note ? `ملاحظة: ${h(p.note)}` : '', near.length ? `موجود قربه: ${near.map(q => `${h(q.n)} (${kmt(q.d)})`).join('، ')}` : 'لا يوجد مكان مسجّل قربه'].filter(Boolean).join('<br>')}</p>
    <div class="acts"><button class="btn warn" data-a="no">رفض</button><button class="btn" data-a="skip">لاحقًا</button><button class="btn go" data-a="yes">${icon('check')}نشر</button></div></div></div>`, { x: profile, yes: act(1), no: act(2), skip: next }, 'over');
  const now = $('#nm', ui); if (now) now.dataset.id = p.id; fly({ center: [p.x, p.y], zoom: 17.2, pitch: 0, duration: 900 });
}

// ---------- routes ----------
let routes: Route[] = [], chosen = 0, stops: Spot[] = [], stopM: Marker[] = [];
function stopMarks() { stopM.forEach(m => m.remove()); stopM = stops.map((s, i) => { const e = document.createElement('div'); e.className = 'stopm'; e.textContent = String(i + 1); return new Marker({ element: e, opacityWhenCovered: '1' }).setLngLat([s.x, s.y]).addTo(map); }); }
async function addStop(s: Spot) { stops.push(s); stopMarks(); await replan(`أضيف توقف: ${s.n}`, () => { stops = stops.filter(q => q !== s); }); }
/** recalculate after the trip itself changed; if no road works, put things back and say so */
async function replan(done: string, undo: () => void) {
  if (!track) return plan(); for (let i = 0; i < 60 && busy; i++) await new Promise(r => setTimeout(r, 100));
  const ok = await reroute('off', true); if (!ok) { undo(); stopMarks(); if (sel) flag(sel); } navUI(); toast(ok ? done : 'لا يوجد طريق مناسب، بقيت الرحلة كما هي');
}
async function setDest(s: Spot) { const old = sel; sel = s; flag(s); visited(s); if (track) await replan(`الوجهة الجديدة: ${s.n}`, () => { sel = old; }); else { routes = []; await plan(); } }
/** every point of the trip in order: change, add, remove, or make any of them the final destination */
function tripPlan() {
  if (!sel) return; dropPassed(); const all = [...stops, sel], last = all.length - 1, back = () => track ? navUI() : showRoutes(false);
  const apply = (l: Spot[], msg: string) => { const os = stops, od = sel; stops = l.slice(0, -1); sel = l[l.length - 1]; stopMarks(); flag(sel); replan(msg, () => { stops = os; sel = od; }); };
  panel(`<div class="dock"><div class="sheet slim"><div class="hd"><div><h2>خطة الرحلة</h2></div><button class="cl" data-a="x" aria-label="رجوع">${icon('x')}</button></div><div class="pts">${all.map((q, i) => `<div class="pt"><i class="${i === last ? 'end' : ''}">${i === last ? icon('pin') : i + 1}</i><span><b>${h(q.n)}</b><small>${i === last ? 'الوجهة' : 'توقف'}</small></span>${i === last ? `<button class="tool" data-a="dest">${icon('edit')}تغيير</button>` : `<button class="tool" data-a="up" data-i="${i}" aria-label="اجعل ${h(q.n)} الوجهة الأخيرة">${icon('pin')}وجهة</button><button class="tool" data-a="del" data-i="${i}" aria-label="حذف ${h(q.n)}">${icon('del')}حذف</button>`}</div>`).join('')}</div><div class="acts"><button class="btn" data-a="add">${icon('plus')}إضافة توقف</button><button class="btn" data-a="way">${icon('fuel')}على الطريق</button></div></div></div>`,
    { x: back, dest: () => find('', setDest, 'إلى أين تريد تغيير الوجهة؟'), add: () => find('', addStop, 'ابحث عن مكان التوقف'), way: () => onWay(), del: b => apply(all.filter((_, i) => i !== +b.dataset.i!), 'حُذف التوقف'), up: b => { const i = +b.dataset.i!; apply([...all.filter((_, k) => k !== i), all[i]], `الوجهة الأخيرة: ${all[i].n}`); } }, 'over');
}
/** places of one kind along the way, nearest to the road first */
async function onWay(c = 'fuel') {
  const nav = !!track, line = track ? track.slice(track.s, track.len) : new Track(routes[chosen]).pts, back = () => nav ? navUI() : showRoutes(false); let l: Hit[] = [];
  const draw = () => panel(`<div class="${nav ? 'dock"><div class="sheet' : 'sheet full'}"><div class="hd"><div><h2>على الطريق</h2></div><button class="cl" data-a="x" aria-label="إغلاق">${icon('x')}</button></div><div class="chips">${ONWAY.map(k => `<button class="chip" style="--c:${CATC[k] ?? ''}" aria-pressed="${k === c}" data-a="c" data-k="${k}">${icon(k)}${CAT[k]}</button>`).join('')}</div><div class="list">${l.slice(0, nav ? 4 : 25).map((h, i) => row({ ic: c, c: CATC[c], t: h.n, s: `بعد ${kmt(h.d!)} · يبعد ${kmt(Math.max(30, h.off!))} عن الطريق`, a: 'add', i })).join('') || `<p style="padding:16px 6px">لا يوجد «${CAT[c]}» قريب من هذا الطريق في البيانات.</p>`}</div></div>${nav ? '</div>' : ''}`, { x: back, c: b => onWay(b.dataset.k!), add: b => { const h = l[+b.dataset.i!]; addStop({ n: h.n, x: h.x, y: h.y, c }); } }, 'over');
  l = await call('along', line, c); draw();
}
function options() {
  const sw = (b: number, t: string, s: string) => `<div class="set"><div class="m">${t}<small>${s}</small></div><button class="sw" role="switch" aria-checked="${!!(S.avoid & b)}" aria-label="${t}" data-a="t" data-b="${b}"></button></div>`;
  panel(`<div class="dock"><div class="sheet"><div class="hd"><div><h2>خيارات الطريق</h2></div></div>${sw(1, 'تجنّب الطرق السريعة', 'يفضّل الشوارع داخل المدينة')}${sw(2, 'تجنّب الأزقة الضيقة', 'يفضّل الشوارع الواسعة')}<div class="acts"><button class="btn go" data-a="ok">تم</button></div></div></div>`, { t: b => { S.avoid ^= +b.dataset.b!; save(); call('avoid', S.avoid); options(); }, ok: () => plan(false) }, 'over');
}
const typical = new Map<number, number>(); // usual speed of a road at this hour, learned from past trips
const speedOf = new Map<number, [number, number]>(); // live road speeds: key -> [kph, cars]
function segs(r: Route, t = new Track(r), from = 0, to = Infinity) { // colour stretches with live slowdowns
  const o: any[] = []; r.e.forEach((e, i) => { const v = speedOf.get(e[0]); if (!v || !r.free) return; const len = (t.edgeAt[i + 1] ?? t.len) - t.edgeAt[i], l = level(v[0], (freeOf.get(e[0]) ?? e[3])), a = Math.max(from, t.edgeAt[i]), b = Math.min(to, t.edgeAt[i] + len); if (l && b - a > 1) o.push(LINE(t.slice(a, b), { k: 'seg', l })); }); return o;
}
function drawRoutes() {
  if (track) return drawNav(true); const r = routes; put('near', []); put('route', [...r.flatMap((q, i) => i === chosen ? [] : [LINE(new Track(q).pts, { k: 'alt', i })]), ...(r[chosen] ? [LINE(new Track(r[chosen]).pts, { k: 'main' }), ...segs(r[chosen])] : [])]);
}
/** straight to walking: no list to choose from first */
async function walkTo(s: Spot) { sel = s; stops = []; await plan(true); if (sel === s && routes.length && screen === 'routes') begin(); }
let onFoot = false, byFoot = false;
async function plan(foot = byFoot && !!sel) {
  byFoot = foot; if (!sel) return; const s = sel; if (!me) { toast('يلزم تحديد موقعك لحساب الطريق'); locate(); const t0 = Date.now(); while (!me && Date.now() - t0 < 15000 && wantLocate) await new Promise(r => setTimeout(r, 200)); if (!me) return toast('تعذّر تحديد موقعك. تأكد من تفعيل GPS وحاول مجددًا'); }
  follow = false; panel(`<div class="dock"><div class="sheet"><h2>${foot ? 'جارٍ حساب طريق المشي' : 'جارٍ حساب أفضل طريق'} إلى ${h(s.n)}</h2></div></div>`, {}, 'over');
  try { routes = await route([me.x, me.y], [s.x, s.y], !foot && me.v > 3 ? me.h : -1, foot ? 1 : 2, stops, foot); } catch (e: any) {
    const m: Record<string, string> = { outside: 'الموقع خارج العراق، والملاحة تغطي العراق فقط', noroute: 'لا يوجد طريق سيارات يصل إلى هذا المكان في البيانات الحالية', origin: 'أنت بعيد عن أقرب شارع معروف', destination: 'المكان بعيد عن أقرب شارع معروف' };
    toast(m[e.message] ?? (navigator.onLine ? 'حدث خطأ أثناء حساب الطريق. حاول مجددًا' : 'طرق هذه المحافظة غير محفوظة على هاتفك. اتصل بالإنترنت مرة واحدة لتنزيلها')); return pick(s); }
  if (sel !== s) return; $('.toast')?.remove(); chosen = 0; visited(s); showRoutes(true);
}
function bar(r: Route) { const t = new Track(r); let k = 0; const o = r.e.map((e, i) => { const v = speedOf.get(e[0]), len = (t.edgeAt[i + 1] ?? t.len) - t.edgeAt[i]; if (v) k += len; return [len, v ? level(v[0], freeOf.get(e[0]) ?? e[3]) : -1]; }); const C = ['#1fb56f', '#ffb020', '#f2503b', '#8f1230'], m: number[][] = []; for (const q of o) { const l = m[m.length - 1]; if (l && l[1] === q[1]) l[0] += q[0]; else m.push([...q]); } return { html: `<span class="tl">${m.map(q => `<i style="flex:${Math.max(1, q[0])};background:${C[q[1]] ?? 'var(--line)'}"></i>`).join('')}</span>`, known: t.len ? k / t.len : 0 }; }
let extras = false;
function showRoutes(fit: boolean) {
  if (fit) extras = false; const s = sel!; if (!routes.length) return;
  const cur = routes[chosen], cb = bar(cur), rep = reportsOn(cur), learned = cur.e.some(e => typical.has(e[0]) && !speedOf.has(e[0])), why = [byFoot ? '' : cb.known > .05 ? `مرور مباشر على ${Math.round(cb.known * 100)}% من الطريق` : learned ? 'حسب زحمة هذه الساعة المعتادة' : '', rep && !byFoot ? `${count(rep)} على الطريق` : ''].filter(Boolean).join(' · ');
  panel(`<div class="dock"><div class="sheet slim" data-v="${extras}"><div class="hd"><button class="to" data-a="plan"><h2>${h(s.n)}</h2>${stops.length ? `<p class="one">مرورًا بـ ${stops.map(q => h(q.n)).join('، ')}</p>` : ''}</button><div class="how" role="radiogroup" aria-label="طريقة التنقل"><button role="radio" aria-checked="${!byFoot}" aria-label="بالسيارة" data-a="bycar">${icon('car')}</button><button role="radio" aria-checked="${byFoot}" aria-label="مشيًا" data-a="byfoot">${icon('walk')}</button></div><button class="cl" data-a="x" aria-label="إغلاق">${icon('x')}</button></div>
  <div class="cards" role="radiogroup" aria-label="الطرق">${routes.map((r, i) => { const via = [...r.s].filter(q => q.n && q.k !== 'stop').sort((a, b) => b.d - a.d)[0]; return `<button class="card" role="radio" aria-checked="${i === chosen}" data-a="opt" data-i="${i}"><b>${mins(r.t)}</b><span>${kmt(r.d)}${i === 0 && routes.length > 1 ? byFoot ? ' · الأقصر' : ' · الأسرع' : ''}</span><small>${h(via ? `عبر ${via.n.split('\t').filter(Boolean)[0]}` : '')}</small></button>`; }).join('')}</div>
  ${why ? `<p class="note">${h(why)}</p>` : ''}
  <div class="tools"><button class="btn go" data-a="go">${icon('follow')}ابدأ</button><button class="tool ${extras ? 'on' : ''}" data-a="extras" aria-expanded="${extras}">${icon(extras ? 'less' : 'more')}${extras ? 'أقل' : 'خيارات'}</button></div>${extras ? `<div class="chips wrap"><button class="chip" data-a="plan">${icon('plus')}إضافة توقف</button>${byFoot ? '' : `<button class="chip" data-a="way">${icon('fuel')}على الطريق</button>`}<button class="chip" data-a="steps">${icon('layers')}الخطوات</button>${byFoot ? '' : `<button class="chip" aria-pressed="${!!S.avoid}" data-a="opt2">${icon('edit')}تجنّب</button>`}</div>` : ''}</div></div></div>`,
    { x: () => { byFoot = false; pick(s); }, bycar: () => { if (byFoot) plan(false); }, byfoot: () => { if (!byFoot) plan(true); }, opt: b => { chosen = +b.dataset.i!; showRoutes(false); }, go: begin, extras: () => { extras = !extras; showRoutes(false); }, plan: tripPlan, way: () => onWay(), opt2: options, steps: () => steps(routes[chosen]) }, 'routes');
  drawRoutes(); if (fit) requestAnimationFrame(() => { if (!routes.length) return; const a = routes.flatMap(r => new Track(r).pts), X = a.map(p => p[0]), Y = a.map(p => p[1]); map.fitBounds([[Math.min(...X), Math.min(...Y)], [Math.max(...X), Math.max(...Y)]], { padding: { top: 80, left: 36, right: 36, bottom: 30 }, pitch: 0, bearing: 0, duration: 1600, easing: SOFT, maxZoom: 16 }); });
}
const MI = (k: string) => 'm-' + k;
function steps(r: Route) { panel(`<div class="sheet full"><div class="hd"><div><h2>خطوات الطريق</h2></div><button class="cl" data-a="x" aria-label="رجوع">${icon('x')}</button></div><div class="list">${r.s.slice(track && r === track.r ? track.next() : 0).map(s => `<div class="row"><span class="b">${icon(MI(s.k))}</span><span class="m"><b style="white-space:normal">${h(step(s, track ? onFoot : byFoot))}</b></span><span class="d">${s.d ? kmt(s.d) : ''}</span></div>`).join('')}</div></div>`, { x: () => track ? navUI() : showRoutes(false) }, 'over'); }

// ---------- navigation ----------
let track: Track | null = null, off = 0, said = new Set<string>(), shown = 0, raf = 0, lastFrame = 0, bear = 0, busy = false, lock: any = null, limit = 0, asked = 0, haz: { k: string; s: number; x: number; y: number }[] = [], over = 0, stray = 0, turned = 0, trip = { t0: 0, m: 0, max: 0, last: null as geo.Fix | null };
const lookAhead = async () => { const t = track; if (!t) return; haz = await call('hazardsOn', t.pts).catch(() => []); };
async function begin() {
  const r = routes[chosen]; if (!r || !me) return; track = new Track(r); onFoot = byFoot; byFoot = false; document.body.classList.toggle('onfoot', onFoot); document.body.classList.add('drive'); if (onFoot) { senseSteps(true); remark(); } routes = []; follow = true; off = 0; said.clear(); shown = 0; bear = track.at(5).b; trip = { t0: Date.now(), m: 0, max: 0, last: null }; over = 0; if (onFoot) haz = []; else lookAhead(); geo.navigating(true); use.hit('nav'); sight(); S.going = { to: sel!, stops: [...stops], foot: onFoot, at: Date.now() }; save(); paint(); phone?.allow().catch(() => {}); voiceCheck();
  if (S.share === null && live.enabled && !CAR && !onFoot) consent(); else navUI(); if (S.voice) speak(step(r.s[0], onFoot)); keepAwake(); drawNav(); chunk = -1; held = null; tilt = null; zoomTo = camZoom(); trail = []; trailAt = 0; relief(); fly({ center: [me.x, me.y], zoom: zoomTo, bearing: bear, pitch: camPitch(), duration: 2000 }); wake(); onFix(me);
}
function consent() {
  panel(`<div class="dock"><div class="sheet"><h2>هل تشارك سرعتك لتحسين بيانات المرور؟</h2><p>نرسل سرعة السير على الشارع فقط، من دون اسمك أو رقمك، ولا نرسل أول 300 متر وآخر 300 متر من رحلتك. يمكنك إيقافها من الإعدادات.</p><div class="acts"><button class="btn go" data-a="y">موافق</button><button class="btn" data-a="n">لا</button></div></div></div>`, { y: () => { S.share = true; save(); navUI(); }, n: () => { S.share = false; save(); navUI(); } }, 'nav');
}
async function keepAwake() { if (phone) return void phone.awake({ on: true }).catch(() => {}); try { lock = await (navigator as any).wakeLock?.request('screen'); } catch { /* unsupported or battery saver */ } }
document.addEventListener('visibilitychange', () => { if (!document.hidden && track) keepAwake(); });
function stopNav(done = false) {
  const walked = onFoot, toCar = walked && !!sel && !!S.parked && same(sel, S.parked); onFoot = false; tools = false; document.body.classList.remove('onfoot', 'drive');
  const far = trip.m > 150 && !walked, end = sel; if (far) { use.hit('km', trip.m / 1000); if (done) use.hit('arrive'); S.trips.n++; S.trips.m += trip.m; S.trips.s += (Date.now() - trip.t0) / 1000; earn(trip.m / 1000); if (me && done) park(me, me.h); save(); }
  if (S.seen) { const g = regionAt(me?.x ?? 0, me?.y ?? 0); if (g) live.beSeen(g.id, null); } track = null; haz = []; watchOut(); delete S.going; save(); paint(); told = ''; phone?.trip({ on: false }).catch(() => {}); phone?.awake({ on: false }).catch(() => {}); host({ t: 'end' }); put('near', []); put('flow', []); put('bend', []); chunk = -1; lock?.release?.(); lock = null; geo.navigating(false); follow = false; meMark?.getElement().classList.remove('nav'); if (map.getPitch() > 40 || done) map.easeTo({ pitch: S.three ? 40 : 0, bearing: 0, zoom: 15, duration: 1800, easing: SOFT }); home(); wake();
  if (!done) return; const sec = (Date.now() - trip.t0) / 1000;
  if (CAR || !far) return toast(toCar ? 'وصلت إلى سيارتك' : `وصلت${end ? ' إلى ' + end.n : ' إلى وجهتك'}`);
  panel(`<div class="dock"><div class="sheet"><div class="hd"><div><h2>وصلت إلى وجهتك</h2><p>${h(end?.n ?? '')}</p></div></div><div class="kept">${shot(S.prof.mk === 'arrow' ? 'sedan' : S.prof.mk)}<span><b>حفظنا مكان سيارتك</b><small>عندما تريد الرجوع إليها، اضغط «سيارتي» في الشاشة الرئيسية</small></span></div><div class="sum"><div><b>${mins(sec)}</b><small>المدة</small></div><div><b>${kmt(trip.m)}</b><small>المسافة</small></div><div><b>${Math.round(trip.m / sec * 3.6)}</b><small>متوسط السرعة كم/س</small></div><div><b>${Math.round(trip.max * 3.6)}</b><small>أعلى سرعة كم/س</small></div></div><div class="acts"><button class="btn go" data-a="ok">تم</button></div></div></div>`, { ok: home }, 'over');
}
let tools = false, toolsT = 0, toolsAt = 0;
/** guidance needs an Arabic voice; some phones come without one, and would stay silent without a word */
async function voiceCheck() { if (!phone || !S.voice) return; const i = await phone.info().catch(() => null); if (i?.arabic === false) toast('لا يوجد صوت عربي على هاتفك، فلن تسمع التوجيه', ['تثبيته', () => phone!.voices()], 12000); }
/** where each road of this trip begins, to find what has been reported on it */
const places0 = new WeakMap<Track, Map<number, number>>(), startsAt = (t: Track) => { let m = places0.get(t); if (!m) { m = new Map(); t.r.e.forEach((e, i) => { if (!m!.has(e[0])) m!.set(e[0], t.edgeAt[i]); }); places0.set(t, m); } return m; };
/** the road ahead as a short list beside the map: turns, cameras, bumps, reports and stops, nearest first */
function ahead() {
  const e = $('.ahead', ui), t = track; if (!e || !t || !WIDE.matches) return; const room = Math.floor((e.clientHeight - 6) / (innerHeight <= 400 ? 50 : 56)), at = startsAt(t), l: { s: number; i: string; c: string; n: string }[] = [], n = t.next();
  for (let i = n + 1; i < t.r.s.length && i < n + 5; i++) { const q = t.r.s[i]; l.push({ s: t.stepAt[i], i: MI(q.k), c: q.k === 'arrive' ? '#d8323f' : q.k === 'stop' ? '#b97700' : '#0a7f8c', n: q.k === 'arrive' ? sel?.n ?? 'الوجهة' : step(q, onFoot) }); }
  for (const z of haz) if (wants(z.k) && z.k !== 'signal' && z.s > t.s + 15 && z.s < t.s + 6000) l.push({ s: z.s, i: z.k, c: z.k === 'bump' ? '#b97700' : HAZC[z.k], n: HAZ[z.k] });
  for (const r of reports.values()) { const s = at.get(r.key) ?? at.get(r.opp ?? -1); if (s !== undefined && s > t.s) l.push({ s, i: r.k, c: RC[r.k], n: KIND[r.k] }); }
  html(e, l.sort((a, b) => a.s - b.s).slice(0, Math.max(0, Math.min(3, room))).map(q => `<div class="ah"><i style="--c:${q.c}">${icon(q.i)}</i><b>${h(q.n)}</b><em>${kmt(q.s - t.s)}</em></div>`).join(''));
}
/** speed, limit and street while simply driving around */
let street = '', hudE: HTMLElement | null = null;
/** the number follows the car between the fixes too, and does not flicker between two numbers */
let kmhN = 0; const kmh = () => { const v = !me || Date.now() - me.at > 15_000 ? 0 : (raf ? speed : me.v) * 3.6; if (v < 1.6) kmhN = 0; else if (Math.abs(v - kmhN) > .62) kmhN = Math.round(v); return kmhN; };
const dial = (e: HTMLElement) => { const v = kmh(), b = $('b', e), l = $('.lim', e), q = String(limit || ''); if (b.textContent !== String(v)) b.textContent = String(v); e.classList.toggle('over', limit > 0 && v > limit + 5); if (l.hidden === !!limit) l.hidden = !limit; if (l.textContent !== q) l.textContent = q; }, DIAL = '<div class="lim" hidden></div><div class="kn"><b>0</b><small>كم/س</small></div>';
setInterval(() => { if (document.hidden) return; for (const e of document.querySelectorAll<HTMLElement>('.spd')) if (e.offsetParent) dial(e); }, 200);
function cruise() {
  const e = $('.free', ui); if (e && (WIDE.matches || roaming || !e.hidden)) { e.hidden = !me || me.v < 1.5 || !WIDE.matches && !roaming; if (!e.hidden) { if (!e.firstChild) e.innerHTML = `<b class="st"></b><div class="spd">${DIAL}</div>`; dial($('.spd', e)); $('.st', e).textContent = street; } }
  if (!CAR || !area) return; // the car's own templates show the turn and the arrival; what belongs on the map is the speed, the street, and what to watch for
  if (!hudE) { hudE = document.createElement('div'); hudE.id = 'hud'; hudE.innerHTML = `<div class="ha" hidden></div><div class="hb"><div class="spd" hidden>${DIAL}</div><div class="hn" hidden></div></div>`; document.body.append(hudE); }
  $('.credit').style.left = area[0] + 8 + 'px'; Object.assign(hudE.style, { left: area[0] + 'px', top: area[1] + 'px', width: area[2] - area[0] + 'px', height: area[3] - area[1] + 'px' }); const s = $('.spd', hudE); s.hidden = !me; dial(s); const n = $('.hn', hudE); n.hidden = !street; n.textContent = street;
  const z = now0, a = $('.ha', hudE); a.hidden = !z; if (z) { a.className = `ha ${z.k}`; html(a, `${icon(z.k)}<b>${HAZ[z.k]}</b><em>${kmt(Math.max(30, z.d))}</em>`); }
}
/** the next turn in the phone's notification, readable on a locked screen */
let told = '', toldAt = 0;
function note(title: string, text: string, k: string, short: string) { if (!phone || !track) return; const m = title + text, now = Date.now(); if (m === told || now - toldAt < 900) return; told = m; toldAt = now; if (S.going && now - S.going.at > 60_000) { S.going.at = now; S.going.stops = [...stops]; if (sel) S.going.to = sel; save(); } phone.trip({ on: true, title, text, icon: k, short, at: Math.round(track.s / Math.max(1, track.len) * 100) }).catch(() => {}); }
/** the details stay open until they are closed by hand, or until a whole minute has passed without a touch. Whatever else redraws the screen leaves them as they are */
const drawer = () => { clearTimeout(toolsT); if (tools) toolsT = window.setTimeout(() => { if (track && tools && screen === 'nav') navUI(false); }, Math.max(300, 60_000 - (Date.now() - toolsAt))); };
function navUI(open?: boolean) {
  if (open) toolsAt = Date.now(); tools = open ?? (tools && screen === 'nav'); drawer();
  const T = (a: string, i: string, n: string, c = '') => `<button class="tool ${c}" data-a="${a}">${icon(i)}${n}</button>`, flip = tools ? 'less' : 'more';
  document.body.dataset.cam = String(S.cam); wayK = '';
  panel(`<div class="turn" aria-live="off"></div><div class="ahead" aria-label="أمامك على الطريق" ${tools ? 'hidden' : ''}></div><div class="dock"><div class="ov"><button class="eye ${follow ? '' : 'lost'}" data-a="eye" aria-label="${follow ? CAM[S.cam] + '. اضغط لتغييره' : 'العودة إلى موقعي'}">${icon(follow ? 'v' + S.cam : 'locate')}${follow ? '' : '<span>العودة إلى موقعي</span>'}</button>${onFoot ? '' : `<div class="spd">${DIAL}</div>`}</div><div class="sheet home nv" data-v="${tools}${follow}"><div class="way" aria-hidden="true"><i></i></div>
  <div class="eta"><button class="m" data-a="${flip}" aria-expanded="${tools}"><b></b><p></p></button>${onFoot ? '' : `<button class="al" data-a="rep" aria-label="إبلاغ">${icon('report')}<span>إبلاغ</span></button>`}<button class="up" data-a="${flip}" aria-label="${tools ? 'إخفاء الأدوات' : 'أدوات الرحلة'}">${icon(tools ? 'open' : 'less')}</button></div>
  ${tools ? `<div class="ntools">${T('voice', S.voice ? 'voice' : 'mute', S.voice ? 'الصوت' : 'صامت', S.voice ? '' : 'off')}${onFoot ? '' : T('way', 'fuel', 'بالطريق')}${T('plan', 'edit', 'الوجهة')}${fr.circles.size ? T('dial', 'phone', 'اتصال') : T('steps', 'layers', 'الخطوات')}</div><button class="btn warn" data-a="end">إنهاء الملاحة</button>` : ''}</div></div>`,
    { end: () => stopNav(), more: () => navUI(true), less: () => navUI(false), plan: tripPlan, way: () => onWay(), rep: reportSheet, steps: () => steps(track!.r), dial: callSheet, eye, voice: () => { S.voice = !S.voice; save(); if (!S.voice) { phone?.hush().catch(() => {}); if ('speechSynthesis' in window) speechSynthesis.cancel(); } navUI(true); } }, 'nav'); tick();
}
/** only the kilometre under the wheels is redrawn as we move; the rest of the route stays still.
 *  The road already driven (the real one, wrong turns included) stays behind us in a quieter colour. */
let chunk = -1, trail: [number, number][] = [], trailAt = 0; const CH = 1000;
function tread() { if (!pos || !track) return; const l = trail[trail.length - 1]; if (!l || Math.hypot((pos.x - l[0]) * .84, pos.y - l[1]) * 111195 > 6) trail.push([pos.x, pos.y]); }
function drawNav(all = false) {
  if (!track) return; tread(); const t = track, from = Math.max(0, Math.min(t.s, shown || t.s)), c = Math.floor(t.s / CH), edge = Math.min(t.len, (c + 1) * CH), done = (l: [number, number][]) => l.length > 1 ? [LINE(l, { k: 'done' })] : [];
  if (all || c !== chunk) { chunk = c; trailAt = Math.max(0, trail.length - 1); put('route', [...done(trail.slice(0, trailAt + 1)), ...(edge < t.len ? [LINE(t.slice(edge, t.len), { k: 'main' }), ...segs(t.r, t, edge)] : [])]); }
  put('near', [...done([...trail.slice(trailAt), ...(pos ? [[pos.x, pos.y] as [number, number]] : [])]), LINE(t.slice(from, edge), { k: 'main' }), ...segs(t.r, t, from, edge)]); put('flow', [LINE(t.slice(from, edge).reverse(), { k: 'n' }), ...(edge < t.len ? [LINE(t.slice(edge, Math.min(t.len, edge + 2500)).reverse(), { k: 'n' })] : [])]);
  const n = t.next(), q = t.r.s[n], s = t.stepAt[n]; if (!q || q.k === 'arrive' || q.k === 'depart' || q.k === 'stop' || q.k === 'straight' || s - t.s > 1200 || s - t.s < -5) return put('bend', []); const a = Math.max(0, s - 30), b = Math.min(t.len, s + 27), tip = t.at(b); put('bend', [LINE(t.slice(a, b), { k: 'l' }), { type: 'Feature', properties: { k: 'h', b: Math.round(tip.b) }, geometry: { type: 'Point', coordinates: [tip.x, tip.y] } }]);
}
function tick() {
  const t = track; if (!t || screen !== 'nav' || !$('.turn', ui)) return; const n = t.next(), s = t.r.s[n], d = t.stepAt[n] - t.s, [a, u] = km(d), after = t.r.s[n + 1], where = s.k === 'arrive' && onFoot && S.parked && sel && same(sel, S.parked) ? 'سيارتك أمامك' : step(s, onFoot);
  const T0 = $('.turn', ui), run = Math.min(700, Math.max(60, t.stepAt[n] - (t.stepAt[n - 1] ?? 0))), part = Math.max(0, Math.min(1, 1 - d / run)); T0.classList.toggle('near', d < Math.max(70, (me?.v ?? 0) * 7)); T0.style.setProperty('--p', part.toFixed(3));
  html(T0, `<span class="tw">${icon(MI(s.k))}</span><div class="m"><div class="n">${a} <small>${u}</small></div><div class="w">${h(where)}</div></div>${after && after.k !== 'arrive' && s.d < 180 ? `<div class="then"><span>ثم</span>${icon(MI(after.k))}</div>` : ''}<i class="gone"></i>`); way();
  const left = t.left(), e = new Date(Date.now() + left * 1000); $('.eta .m b', ui).textContent = mins(left); $('.eta p', ui).textContent = `${kmt(t.len - t.s)} · الوصول ${e.toLocaleTimeString('ar-IQ-u-nu-latn', { hour: 'numeric', minute: '2-digit' })}`;
  note(`${d < 30 ? '' : a + ' ' + u + ' · '}${where}`, $('.eta p', ui).textContent!, s.k, d < 30 ? 'الآن' : `${a} ${u}`); ahead(); if (CAR) host({ t: 'nav', k: s.k, x: s.x, d, s: step(s), left: Math.round(left), rem: t.len - t.s, to: sel?.n ?? '' });
  cruise();
}
/** the whole trip as one thin line above the numbers: what is behind us, what is ahead, and where it is slow */
let wayK = ''; function way() {
  const e = $('.way', ui), t = track; if (!e || !t) return; const at = Math.round(t.s / Math.max(1, t.len) * 200) / 2, k = at + ',' + speedOf.size + ',' + Math.round(t.len); if (k === wayK) return; wayK = k; const C = ['', '#ffb020', '#f2503b', '#8f1230'], g: string[] = []; let end = 0;
  t.r.e.forEach((q, i) => { const v = speedOf.get(q[0]); if (!v || !t.r.free) return; const l = level(v[0], freeOf.get(q[0]) ?? q[3]); if (!l) return; const a = Math.max(at, t.edgeAt[i] / t.len * 100), b = (t.edgeAt[i + 1] ?? t.len) / t.len * 100; if (b <= a) return; if (a > end) g.push(`var(--tile) ${end.toFixed(1)}% ${a.toFixed(1)}%`); g.push(`${C[l]} ${a.toFixed(1)}% ${b.toFixed(1)}%`); end = b; }); if (end < 100) g.push(`var(--tile) ${end.toFixed(1)}% 100%`);
  e.style.setProperty('--at', at + '%'); e.style.setProperty('--g', `linear-gradient(to left, ${g.join(', ')})`);
}
const HAZ: Record<string, string> = { camera: 'كاميرا سرعة', cctv: 'كاميرا مراقبة', signal: 'إشارة مرور', bump: 'مطب' };
const wants = (k: string) => k === 'signal' ? S.lights : k === 'bump' ? S.bumps : S.alerts;
/** what we are driving towards now: shown once on its own card and lit on the map, and told once, the way each person chose */
let now0: { k: string; d: number; x: number; y: number } | null = null, litM: Marker | null = null; const toldAt0 = new Map<string, number>();
async function watchOut() {
  const t = track, v = me?.v ?? 0, reach = (k: string) => k === 'camera' ? Math.max(300, v * 14) : k === 'cctv' ? Math.max(200, v * 10) : k === 'signal' ? Math.max(130, v * 9) : Math.max(80, v * 7);
  let l: { k: string; d: number; x: number; y: number }[] = []; if (me && !onFoot && !gait.foot) { if (t) l = haz.flatMap(q => q.s > t.s - 4 && q.s - t.s < 700 ? [{ ...q, d: q.s - t.s }] : []); else if (v > 3 && me.h >= 0 && me.acc < 45) { l = await call('hazardsAhead', me.x, me.y, me.h, 700).catch(() => []); if (track !== t) return; } else if (now0 && v < 1.5 && apart(me, now0) < 200) l = [{ ...now0, d: apart(me, now0) }]; /* waiting at the light: it stays */ }
  const z = l.find(q => wants(q.k) && q.d < reach(q.k) && (q.k !== 'bump' || v > 9)) ?? null; now0 = z; const e = $('#warn');
  if (!z) { e.hidden = true; litM?.remove(); litM = null; return; }
  if (!CAR) { html(e, `<span class="b">${icon(z.k)}</span><b>${HAZ[z.k]}</b><em>${z.d < 30 ? 'الآن' : kmt(z.d)}</em>`); e.style.setProperty('--c', HAZC[z.k]); e.dataset.k = z.k; e.hidden = false; place(); }
  const at = litM?.getLngLat(); if (!at || Math.abs(at.lng - z.x) + Math.abs(at.lat - z.y) > 1e-7) { litM?.remove(); const m = document.createElement('div'); m.className = 'lit'; m.style.setProperty('--c', HAZC[z.k]); m.innerHTML = `<i></i><span>${icon(z.k)}</span>`; litM = new Marker({ element: m, opacityWhenCovered: '1' }).setLngLat([z.x, z.y]).addTo(map); }
  const id = `${z.k}${z.x.toFixed(4)},${z.y.toFixed(4)}`, n = Date.now(), was = toldAt0.get(id) ?? 0; toldAt0.set(id, n); if (n - was < 180_000 || z.d < 12) return; if (toldAt0.size > 300) toldAt0.clear();
  if (S.tone === 'say') speak(z.k === 'bump' ? 'مطب أمامك' : z.k === 'signal' ? `إشارة مرور بعد ${kmt(z.d)}` : `${HAZ[z.k]} بعد ${kmt(z.d)}`); else if (S.tone === 'bell') bell(z.k);
}
/** too fast for this road, said at most once a minute */
function warn() { const v = me?.v ?? 0; if (S.voice && limit && v * 3.6 > limit + 10 && Date.now() - over > 60000) { over = Date.now(); speak(`خفّف السرعة، الحد ${limit}`); } }
function announce() {
  const t = track!; const n = t.next(), s = t.r.s[n], d = t.stepAt[n] - t.s; if (s.k === 'depart' || s.k === 'arrive' && d < 60) return; const v = me?.v ?? 0;
  // each manoeuvre has three moments: early, near, now. Never repeat one, never go back to an earlier one.
  const c = cues(v); for (let b = 2; b >= 0; b--) if (d <= c[b]) { const id = `${t.stepAt[n] | 0}:`; if (said.has(id + b)) return; for (let k = 0; k <= b; k++) said.add(id + k); if (S.voice) speak(d < 40 ? step(s, onFoot) : s.k === 'arrive' ? `تصل إلى وجهتك بعد ${kmt(d)}` : `بعد ${kmt(d)}، ${step(s, onFoot)}`); return; }
}
/** forget stops we have already driven past */
function dropPassed() { if (!track) return; const t = track, st = t.r.s.map((q, i) => [q, t.stepAt[i]] as const).filter(q => q[0].k === 'stop'), had = st.length, ahead = st.filter(q => q[1] > t.s + 30).length; if (had > ahead && had === stops.length) { stops.splice(0, had - ahead); stopMarks(); } else if (had > ahead) { const gone = new Set(st.filter(q => q[1] <= t.s + 30).map(q => q[0].n)); stops = stops.filter(q => !gone.has(q.n)); stopMarks(); } }
async function reroute(why: 'off' | 'live', quiet = false): Promise<boolean> {
  if (why === 'live' && onFoot) return false; if (busy || !me || !sel || !track) return false; busy = true; dropPassed(); const old = track, dest = sel;
  try {
    const f = me, [r] = await route([f.x, f.y], [dest.x, dest.y], onFoot ? -1 : f.h, 0, stops, onFoot); if (track !== old) return false;
    if (why === 'off') { turned = performance.now(); stray = 0; track = new Track(r); off = 0; said.clear(); track.project(f.x, f.y, f.h); shown = track.s; if (!quiet) { if (S.voice) speak('حوّلناك إلى أقرب طريق'); toast('حوّلناك إلى أقرب طريق'); } if (!onFoot) lookAhead(); drawNav(true); tick(); }
    else {
      // what the current plan costs with today's speeds, against the new one
      const now = old.left(), gain = now - r.t, blocked = [...reports.values()].some(q => q.k === 'closed' && q.up >= 2 && old.r.e.some((e, i) => (e[0] === q.key || e[0] === q.opp) && (old.edgeAt[i + 1] ?? old.len) > old.s));
      if ((blocked || (gain > 120 && gain > now * .1)) && Date.now() - asked > 60000) { asked = Date.now(); if (S.voice) speak(blocked ? 'الطريق أمامك مغلق. وجدنا طريقًا بديلًا' : 'وجدنا طريقًا أسرع'); toast(blocked ? 'الطريق أمامك مغلق' : `يوجد طريق أسرع بـ ${mins(gain, true)}`, ['تغيير الطريق', () => { if (track === old) { track = new Track(r); shown = 0; said.clear(); if (!onFoot) lookAhead(); drawNav(); tick(); } }], 15000); }
    }
    return true;
  } catch { if (why === 'off') off = -4; return false; } finally { busy = false; }
}
/** One loop moves the arrow and the camera together, every frame, towards the latest fix. Nothing else may move either. */
let roaming = false, pos: { x: number; y: number; b: number } | null = null, speed = 0, zoomTo = 17, camera = false, flying = 0;
const wake = () => { if (!raf) { lastFrame = 0; raf = requestAnimationFrame(frame); } };
const turnTo = (a: number, b: number, k: number) => a + (((b - a + 540) % 360 + 360) % 360 - 180) * k;
function frame(now: number) {
  raf = 0; if (!me) return; const dt = lastFrame ? Math.min(.25, Math.max(.001, (now - lastFrame) / 1000)) : .016, ease = (k: number) => 1 - Math.exp(-dt * k); lastFrame = now; const f = me, t = track, on = !!t && off < 1, age = (Date.now() - f.at) / 1000, g = geo.pose(on ? 12 : 1.8) ?? f; speed += (g.v - speed) * ease(8);
  // gb: where the arrow points, view: where the map looks. On foot, or before the first movement, the phone itself knows which way it faces
  const face = g.v < .7 && (gait.foot || onFoot || g.h < 0) ? facing() : -1; let gx = g.x, gy = g.y, gb = face >= 0 ? face : g.h, view = gb;
  const cs = Math.cos(f.y * Math.PI / 180), was = pos ?? { x: gx, y: gy, b: gb }; let far = 0, k = 1;
  if (t && on) {
    // glide along the road itself: GPS noise sideways cannot shake the arrow. We are where the car is now, not where the last fix was; when the signal goes (a tunnel) we go on along the road for a while
    const go = f.v > 1 ? speed * dt : 0, want = Math.min(t.len, t.s + (f.v > 1 ? (f.v + speed) / 2 * Math.min(age, f.v > 6 ? 12 : 1.8) : 0)), gap = want - shown - go; shown = Math.abs(gap) > 150 ? want : Math.min(t.len, shown + (gap < 0 ? go * Math.max(0, 1 + gap / 12) : go + gap * ease(2)));
    const p = t.at(shown), q = t.at(shown + 22 + speed * 1.8); gx = p.x; gy = p.y; gb = t.at(Math.min(t.len - .5, shown + 3)).b; view = t.len - shown > 5 ? Math.atan2((q.x - p.x) * cs, q.y - p.y) * 180 / Math.PI : bear; if (Math.abs(turnTo(0, view - gb, 1)) > 75) view = gb; /* a U-turn ahead: do not swing round early */
    far = Math.hypot((gx - was.x) * cs, gy - was.y) * 111195; k = far > 200 ? 1 : ease(9); pos = { x: was.x + (gx - was.x) * k, y: was.y + (gy - was.y) * k, b: 0 };
  } else {
    // free: our own speed carries us on, and what is left over is made good gently. A late or noisy fix may slow the arrow, never pull it backwards
    const a = g.h * Math.PI / 180, go = g.v > .3 && g.h >= 0 ? g.v * dt / 111195 : 0, sx = Math.sin(a), sy = Math.cos(a), dx = (gx - was.x) * cs - sx * go, dy = gy - was.y - sy * go; far = Math.hypot(dx, dy) * 111195; k = far > 200 ? 1 : ease(2.5); const back = far < 200 && go ? Math.min(0, (dx * sx + dy * sy) * k + go * .85) : 0; pos = { x: was.x + (sx * go + dx * k - sx * back) / cs, y: was.y + sy * go + dy * k - sy * back, b: 0 };
  }
  pos.b = gb < 0 ? was.b : turnTo(was.b, gb, ease(on ? 5 : geo.felt() || face >= 0 ? 10 : 3.5)); const still = far * (1 - k) < .15;
  if (follow && now > flying && !(map as any).__touching) {
    camera = true; // our own move: listeners that react to the user's moves ignore it
    if (t) { bear = turnTo(bear, view, ease(1.15)); const z = Math.min(19.2, camZoom()); if (Math.abs(z - zoomTo) > .45) zoomTo = z; const c = map.getCenter(), dz = (zoomTo - map.getZoom()) * ease(.5), dp = (camPitch() - map.getPitch()) * ease(.9), padding = slide(ease(4));
      if (edges || Math.abs(dz) > 1e-4 || Math.abs(dp) > .01 || Math.abs(turnTo(0, bear - map.getBearing(), 1)) > .05 || Math.abs(c.lng - pos.x) + Math.abs(c.lat - pos.y) > 2e-7) map.jumpTo({ center: [pos.x, pos.y], bearing: bear, zoom: map.getZoom() + dz, pitch: map.getPitch() + dp, padding }); }
    else if (screen === 'home') { const padding = slide(ease(3)); if (roam()) { roaming = true; bear = S.cam ? turnTo(map.getBearing(), pos.b, ease(1.6)) : turnTo(map.getBearing(), 0, ease(1.6)); const z = Math.min(19.2, camZoom()); if (Math.abs(z - zoomTo) > .45) zoomTo = z; map.jumpTo({ center: [pos.x, pos.y], bearing: bear, zoom: map.getZoom() + (zoomTo - map.getZoom()) * ease(.4), pitch: map.getPitch() + (camPitch() - map.getPitch()) * ease(.8), padding }); } else { const c = map.getCenter(); if (edges || Math.abs(c.lng - pos.x) + Math.abs(c.lat - pos.y) > 2e-7) map.jumpTo({ center: [pos.x, pos.y], padding }); /* a trembling compass turns us, not the map */ } if (roaming !== (document.body.dataset.roam === '1')) document.body.dataset.roam = roaming ? '1' : ''; }
    camera = false;
  }
  setMe(pos.x, pos.y, t || roaming || solid() ? pos.b : 0, !!t || roaming);
  if (t || !still || edges || now < flying || f.v > .5 && age < 3 || face >= 0 && Math.abs(turnTo(0, gb - pos.b, 1)) > 2) raf = requestAnimationFrame(frame);
}

/** the phone was turned without moving: the walker, or the beam of the dot, turns with it */
let beamK = ''; setInterval(() => {
  if (document.hidden || !meMark || !glass || !me || !map) return; const f = facing(), dot = !track && !roaming && !solid(), lit = dot && f >= 0 && me.v < 1.5;
  if (!dot && f >= 0 && pos && !raf && me.v < .7 && (gait.foot || onFoot) && Math.abs(turnTo(0, f - pos.b, 1)) > 3) return wake();
  const a = (f - map.getBearing()) * Math.PI / 180, b = lit ? Math.round(Math.atan2(Math.sin(a), Math.cos(a) * Math.cos(map.getPitch() * Math.PI / 180)) * 60 / Math.PI) * 3 : -999, k = String(b); if (k === beamK) return; beamK = k;
  for (const e of [glass.firstElementChild as HTMLElement, meMark.getElement()]) { e.classList.toggle('beam', lit); if (lit) e.style.setProperty('--f', b + 'deg'); }
}, 90);
geo.fog(() => { if (native || /Android|iPhone|iPad/.test(navigator.userAgent)) toast('موقعك تقريبي فقط. فعّل «الموقع الدقيق» لدربك من إعدادات الهاتف', native ? ['الإعدادات', () => openSettings()] : undefined, 12000); });

// ---------- me ----------
let meMark: Marker | null = null, lastSpd: { key: number; at: number } | null = null, spd: [number, number][] = [], began = 0;
/** the moment the map stops following, hand the arrow back to its real place on the map */
const unpin = () => { if (pos) { setMe(pos.x, pos.y, track || roaming || solid() ? pos.b : 0, !!track || roaming); wake(); } };
/** While the map follows us the arrow is a fixed picture on the glass and only the map moves under it.
 *  A map-bound marker would be re-projected every frame, which shimmers on some phone GPUs. */
let glass: HTMLElement | null = null, gkey = '';
const BIG = 124, skin = (e: HTMLElement | null, yaw: number, t: number) => { const c = e?.firstElementChild as HTMLCanvasElement | null; if (c) paint3d(c, who(), yaw, t, BIG, 1.12); };
/** the walker moves their legs only while really moving */
const who = () => !gait.foot && !onFoot ? S.prof.mk : me && me.v > .35 && Date.now() - me.at < 2500 ? 'walk' + (Math.floor(performance.now() / 170) % 4) : 'walk';
const solid = () => gait.foot || S.prof.mk !== 'arrow';
/** the chosen vehicle changed: draw it again */
const remark = () => { gkey = mkey = ''; };
/** off the glass it is a marker: it has to turn and lean when the map does */
let mkey = '', myB = 0; function lean() { const e = meMark?.getElement(); if (!e?.classList.contains('nav') || e.classList.contains('off')) return; const t = Math.round(map.getPitch() / 2) * 2, y = Math.round((myB - map.getBearing()) / 2) * 2, k = `${y},${t},${who()}`; if (k !== mkey) { mkey = k; skin(e, y, t); } }
function setMe(x: number, y: number, b: number, nav = false) {
  if (!meMark) { const e = document.createElement('div'); e.className = 'me'; e.innerHTML = '<canvas></canvas>'; meMark = new Marker({ element: e, subpixelPositioning: true, opacityWhenCovered: '1' }).setLngLat([x, y]).addTo(map); glass = document.createElement('div'); glass.className = 'glass'; glass.innerHTML = '<div class="gi"><canvas></canvas></div>'; map.getContainer().append(glass); const again = () => { if (gkey && pos) setMe(pos.x, pos.y, pos.b, !!track || roaming); else lean(); }; map.on('rotate', again); map.on('pitch', again); remark(); }
  const el = meMark.getElement(), fixed = follow && performance.now() > flying && !(map as any).__touching && (nav || screen === 'home'), veh = solid(); if (veh) nav = true;
  if (el.classList.contains('nav') !== nav) el.classList.toggle('nav', nav); if (el.classList.contains('off') !== fixed) el.classList.toggle('off', fixed);
  if (fixed) { const c = map.project(map.getCenter()), k = `${Math.round(c.x)},${Math.round(c.y)},${nav ? Math.round((b - map.getBearing()) / 2) * 2 : 0},${nav},${nav ? Math.round(map.getPitch() / 2) * 2 : 0},${nav ? who() : ''}`; if (k !== gkey) { gkey = k; const [gx, gy, r, , t] = k.split(','); glass!.className = `glass on ${nav ? 'nav' : ''}`; glass!.style.transform = `translate(${gx}px,${gy}px)`; if (nav) skin(glass!.firstChild as HTMLElement, +r, +t); } }
  else { if (gkey) { gkey = ''; glass!.className = 'glass'; } meMark.setLngLat([x, y]); myB = b; lean(); }
}
let accAt = { x: 0, y: 0, r: 0 };
/** the halo matters only when the signal is poor; small changes are ignored so it does not shimmer */
function drawAcc() {
  if (!me || track || me.acc < 25) { accAt.r = 0; return put('acc', []); } const f = me, m = Math.min(f.acc, 800); if (Math.hypot((f.x - accAt.x) * .84, f.y - accAt.y) * 111195 < m * .25 && Math.abs(m - accAt.r) < m * .3) return; accAt = { x: f.x, y: f.y, r: m };
  const r = m / 111195, k = Math.cos(f.y * Math.PI / 180); put('acc', [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [Array.from({ length: 41 }, (_, i) => [f.x + r / k * Math.cos(i * Math.PI / 20), f.y + r * Math.sin(i * Math.PI / 20)])] } }]);
}
// ---------- where the car is ----------
let leaving = false;
function park(p: { x: number; y: number }, b?: number) { S.parked = { n: 'سيارتي', x: p.x, y: p.y, c: 'parking', at: Date.now(), ...(b !== undefined && b >= 0 ? { b } : {}) }; leaving = false; save(); showCar(); }
let carM: Marker | null = null, carK = '';
/** the parked car stays drawn where it was left, until it is driven away */
function showCar() {
  const p = S.parked, near = !!p && !!me && apart(me, p) < 25 && !gait.foot && !onFoot; if (!map || !p || near || track && !onFoot) { carM?.remove(); carM = null; carK = ''; return; }
  if (!carM) { const e = document.createElement('button'); e.className = 'pkd'; e.setAttribute('aria-label', 'سيارتي'); e.innerHTML = '<canvas></canvas><span>سيارتي</span>'; e.onclick = v => { v.stopPropagation(); if (!track && S.parked) pick(S.parked); }; carM = new Marker({ element: e, subpixelPositioning: true, opacityWhenCovered: '1' }).setLngLat([p.x, p.y]).addTo(map); carK = ''; }
  carM.setLngLat([p.x, p.y]); const t = Math.round(map.getPitch() / 5) * 5, y = Math.round(((p.b ?? 35) - map.getBearing()) / 5) * 5, mk = S.prof.mk === 'arrow' ? 'sedan' : S.prof.mk, k = `${t},${y},${mk}`; if (k !== carK) { carK = k; paint3d(carM.getElement().firstElementChild as HTMLCanvasElement, mk, y, t, 96, 1.1); }
}
/** driving or walking, noticed by itself: the marker changes, and the car's place is kept the moment you get out */
function sense(f: geo.Fix, first: boolean) {
  const p = S.parked, gap = p ? apart(f, p) : 0;
  if (first) senseSteps(!!p && gap > 25 && f.v < 3 && Date.now() - p.at < 12 * 3600_000); // opened again away from the car: on foot
  if (p && !gait.foot && !onFoot) { if (f.v > 4.2 && gap < 150) leaving = true; if (leaving && gap > 300) { delete S.parked; leaving = false; save(); } }
  const left = track && !onFoot ? track.len - track.s : 0, flip = feel(f, left > 250); if (flip || first) { remark(); if (screen === 'home') home(); } showCar(); if (!flip) return;
  if (gait.foot) {
    // a taxi or a friend's car must not move our own: an older parked place stays
    const q = S.parked; if (gait.drove > 250 && gait.car && (!q || Date.now() - q.at < 600_000 && apart(q, gait.car) < 400)) { park(gait.car, q?.b ?? f.h); if (!q && !track) { toast('حفظنا مكان سيارتك'); if (screen === 'home') home(); } } leaving = false;
    if (track && !onFoot && left < 600) { if (!S.parked) park(gait.car ?? f, f.h); onFoot = true; document.body.classList.add('onfoot'); haz = []; zoomTo = camZoom(); navUI(); reroute('off', true); const m = 'ركنت سيارتك. تابع سيرًا إلى وجهتك'; toast(m); if (S.voice) speak(m); }
  } else { if (p && gap < 150) leaving = true; if (track && onFoot) { stopNav(); toast('توقفت ملاحة المشي لأنك تقود الآن'); } }
}
async function onFix(f: geo.Fix) {
  const first = !me; me = f; if (!CAR) sense(f, first); sight(); passing(); fr.circles.forEach(c => c.pos(f.x, f.y, f.h, f.v));
  if (!track) { watchOut(); if (CAR || WIDE.matches || roaming) { if (f.v > 2 && f.acc < 40) call('match', f.x, f.y, f.h).then(m => { if (track) return; limit = m?.dist < 25 ? m.limit : 0; street = m?.dist < 25 ? road(m.name ?? '') : ''; cruise(); }).catch(() => {}); else cruise(); } drawAcc(); if (first && follow && wantLocate && screen === 'home') fly({ center: [f.x, f.y], zoom: 15.8, duration: 2000 }); wake(); if (first) { rooms(); loadNear(); } return; }
  if (trip.last && f.acc < 40) { const m = Math.hypot((f.x - trip.last.x) * Math.cos(f.y * Math.PI / 180), f.y - trip.last.y) * 111195; if (m > 4) { if (m < 500) trip.m += m; trip.last = f; } } else trip.last = f; if (f.acc < 25 && f.v < 70) trip.max = Math.max(trip.max, f.v);
  const t = track, d = t.project(f.x, f.y, f.h), bad = d > (onFoot ? Math.max(40, Math.min(f.acc * 1.6, 80)) : Math.max(32, Math.min(f.acc * 1.3, 70))); off = bad ? off + 1 : Math.min(off, 0);
  wake(); if (off >= (onFoot ? 5 : 3)) reroute('off', onFoot); drawNav(); announce(); warn(); tick(); watchOut();
  const end = t.at(t.len), rem = t.len - t.s; if (onFoot ? rem < 14 || rem < 30 && apart(f, end) < 16 : !bad && (rem < 25 || rem < 55 && f.v < 1.5)) { if (S.voice) speak(onFoot && S.parked && sel && same(sel, S.parked) ? 'وصلت إلى سيارتك' : 'وصلت إلى وجهتك'); return stopNav(true); }
  if (onFoot) { limit = 0; return; } // nothing about a walk is ever shared
  const m = await call('match', f.x, f.y, f.v > 2 ? f.h : -1).catch(() => null); if (track !== t) return; limit = m?.limit ?? 0; street = m && m.dist < 25 ? road(m.name ?? '') : ''; if (CAR) cruise();
  if (m && m.dist < 22 && f.acc < 35 && f.v > 2.5 && f.h >= 0 && t.s > 20 && performance.now() - turned > 5000) { // on a real road that is not ours, and leaving our line
    let ours = false; for (let i = t.edge(Math.max(0, t.s - 120)); i < t.r.e.length && t.edgeAt[i] < t.s + 500; i++) if (t.r.e[i][0] === m.key) { ours = true; break; }
    const away = Math.abs(((f.h - t.at(t.s).b + 540) % 360 + 360) % 360 - 180); stray = !ours && (d > 16 || away > 50) ? stray + 1 : 0; if (stray >= 2) { stray = 0; off = Math.max(off, 1); reroute('off'); }
  }
  // share road speed only: never the first or last 300 m of a trip, never identity
  if (!began) began = t.s; const ok = S.share && !gait.foot && m && m.dist < 25 && f.acc < 40 && t.s > 300 && t.len - t.s > 300;
  if (S.seen && !gait.foot && Date.now() - seenSent > 4000) { const g = regionAt(f.x, f.y); seenSent = Date.now(); if (g) live.beSeen(g.id, t.s > 300 && t.len - t.s > 300 && f.acc < 40 ? [f.x, f.y, Math.max(0, f.h), f.v * 3.6, Math.max(0, Object.keys(MARKS).indexOf(S.prof.mk)), 0, rank(S.pts)] : null); }
  if (ok) spd.push([m.key, Math.round(f.v * 3.6)]); const now = Date.now();
  if (spd.length && (!lastSpd || now - lastSpd.at > 5000)) { const g = regionAt(f.x, f.y); if (g) live.speeds(g.id, spd.slice(-20)); lastSpd = { key: 0, at: now }; spd = []; }
}

// ---------- live ----------
const reports = new Map<string, live.Report & { room: string; m: Marker; opp?: number }>(), shapes = new Map<number, any>(), freeOf = new Map<number, number>(); let trafficTimer = 0, liveTimer = 0;
const reportsOn = (r: Route) => { const k = new Set(r.e.map(e => e[0])); return [...reports.values()].filter(q => k.has(q.key) || k.has(q.opp ?? 0)).length; };
// ---------- adverts ----------
/** a building in its owner's colours with a sign above it, and a quiet card for whoever passes by. Never on car screens, never with a sound, always marked */
let adM: { a: use.Ad; m: Marker; /** how far the colour has climbed the building, 0 to 1 */ k: number; on: boolean }[] = [], adAt = 0, climbing = 0;
function drawAds() {
  if (CAR) return; const had = new Map(adM.map(q => [q.a.id, q.k])); adM.forEach(q => q.m.remove());
  adM = use.ads().filter(a => a.b).map(a => { const e = document.createElement('button'); e.className = 'adm off'; stand(e, a, false); e.setAttribute('aria-label', `إعلان: ${a.t}`); e.onclick = ev => { ev.stopPropagation(); if (!track && screen !== 'over') openAd(a); }; return { a, k: had.get(a.id) ?? 0, on: false, m: new Marker({ element: e, anchor: 'bottom', opacityWhenCovered: '1' }).setLngLat([a.x, a.y]).addTo(map) }; }); colour(); liftAds();
}
const colour = () => put('ads', adM.filter(q => q.k > 0).map(q => shape(q.a, q.k)));
/** the first time a building comes into view its colour climbs from the ground to the roof */
function climb() { const t0 = performance.now(); cancelAnimationFrame(climbing); const from = new Map(adM.map(q => [q.a.id, q.k])), go = (t: number) => { const p = still.matches ? 1 : Math.min(1, (t - t0) / 1100), e = 1 - (1 - p) ** 3; for (const q of adM) if (q.on) q.k = Math.max(q.k, (from.get(q.a.id) ?? 0) + (1 - (from.get(q.a.id) ?? 0)) * e); colour(); if (p < 1) climbing = requestAnimationFrame(go); }; climbing = requestAnimationFrame(go); }
/** the bubble stands on the roof, whatever the tilt. Words only where there is room, and never while navigating: then it is just the logo */
function liftAds() {
  if (!adM.length) return; const z = map.getZoom(), up = S.three && !lite() ? Math.sin(map.getPitch() * Math.PI / 180) * Math.min(1, Math.max(0, z - 14.6)) / (40075016 * Math.cos(map.getCenter().lat * Math.PI / 180) / 512 / 2 ** z) : 0, b = map.getBounds(), c = map.project(map.getCenter()), open: { x: number; y: number }[] = []; let fresh = false;
  for (const { q, p } of adM.map(q => ({ q, p: map.project([q.a.x, q.a.y]) })).sort((i, j) => Math.hypot(i.p.x - c.x, i.p.y - c.y) - Math.hypot(j.p.x - c.x, j.p.y - c.y))) {
    const on = z > 14.9 && b.contains([q.a.x, q.a.y]), y = p.y - q.a.h * up, full = on && z > 15.4 && !track && open.length < 3 && !open.some(o => Math.abs(o.x - p.x) < 235 && Math.abs(o.y - y) < 185); if (full) open.push({ x: p.x, y }); q.m.setOffset([0, -q.a.h * up]); const e = q.m.getElement(); e.classList.toggle('off', !on); e.classList.toggle('mini', !full); e.style.zIndex = full ? '2' : '1';
    q.on = on; if (on) { if (!$('.sol', e)) e.append(figure(q.a, 92, !lite())); // drawn only once its building is in view
       if (q.k < 1) fresh = true; if (!document.hidden) use.adHit(q.a.id, 0); }
  } if (fresh && !adRise) { adRise = true; climb(); setTimeout(() => { adRise = false; }, 1200); }
}
let adRise = false;
/** its bubble is already in plain sight: no second card */
const spoken = (id: string) => { const q = adM.find(o => o.a.id === id); if (!q?.on || q.m.getElement().classList.contains('mini')) return false; const r = $('.bub', q.m.getElement()).getBoundingClientRect(); return r.left > 0 && r.right < innerWidth && r.top > 0 && r.bottom < innerHeight - dockH - 60; };
function openAd(a: use.Ad) {
  use.adHit(a.id, 1); sel = null; follow = false; fly({ center: [a.x, a.y], zoom: Math.max(map.getZoom(), 16.6), duration: 900 }); const s: Spot = { n: a.t, x: a.x, y: a.y, sub: a.s, ph: a.ph || undefined };
  panel(`<div class="dock"><div class="sheet"><div class="hd adh" style="--c:${a.col}"><span class="lg">${logoOf(a)}</span><div><h2>${h(a.t)}</h2><p>${h(a.s)}</p><p class="tag">إعلان${a.k && BIZ[a.k] && a.k !== 'other' ? ' · ' + BIZ[a.k][0] : ''}</p></div><button class="cl" data-a="x" aria-label="إغلاق">${icon('x')}</button></div><div class="acts"><button class="btn go" data-a="go">${icon('go')}الاتجاهات</button>${a.ph ? `<button class="tool" data-a="tel">${icon('phone')}<span>اتصال</span></button>` : ''}${a.url ? `<button class="tool" data-a="web">${icon('share')}<span>الصفحة</span></button>` : ''}</div></div></div>`,
    { x: home, go: () => { use.adHit(a.id, 2); sel = s; flag(s); plan(); }, tel: () => { use.adHit(a.id, 2); location.href = 'tel:' + a.ph; }, web: () => window.open(a.url, '_blank', 'noopener') }, 'place');
  $('.adh .lg', ui).replaceWith(figure(a, 76));
}
/** passing by: one card at a time, ten minutes apart, each place once a day, and not near a turn or a warning */
const offered: Record<string, number> = JSON.parse(sessionStorage.getItem('ads') ?? '{}');
function passing() {
  if (CAR || !me || Date.now() - adAt < 600_000 || $('#ad') || !$('#warn').hidden || cur || inc || (screen !== 'home' && screen !== 'nav')) return; const t = track; if (t) { const n = t.next(); if (t.stepAt[n] - t.s < 250) return; }
  const a = use.ads().filter(q => q.near && !offered[q.id] && !spoken(q.id)).map(q => ({ q, d: apart(me!, q) })).filter(o => o.d < o.q.r).sort((p, q) => p.d - q.d)[0]; if (!a) return; adAt = Date.now(); offered[a.q.id] = adAt; sessionStorage.setItem('ads', JSON.stringify(offered)); use.adHit(a.q.id, 0);
  const e = document.createElement('div'); e.id = 'ad'; tint(e, a.q.col); e.style.bottom = rise(false); e.innerHTML = `<button class="in1"><span class="lg">${logoOf(a.q)}</span><span class="m"><b>${h(a.q.t)}</b><small>${h(a.q.s)}</small></span><em>إعلان<br>${kmt(a.d)}</em></button><button class="cl" aria-label="إغلاق">${icon('x')}</button>`;
  const off1 = () => e.remove(); ($('.cl', e) as HTMLElement).onclick = off1; ($('.in1', e) as HTMLElement).onclick = () => { off1(); if (!track) return openAd(a.q); use.adHit(a.q.id, 1); toast(a.q.t, ['إضافة محطة', () => { use.adHit(a.q.id, 2); addStop({ n: a.q.t, x: a.q.x, y: a.q.y }); }], 9000); }; const f = figure(a.q, 84); f.classList.add('on2'); $('.lg', e).replaceWith(f); document.body.append(e); setTimeout(off1, 12_000);
}
const greet = () => { const c = me ?? { x: map.getCenter().lng, y: map.getCenter().lat }; if (!CAR && !document.hidden) use.hello(regionAt(c.x, c.y)?.id ?? '', drawAds); };
function rooms() { const c = map.getCenter(), ids = new Set([map.getZoom() > 7 ? regionAt(c.lng, c.lat)?.id : undefined, me ? regionAt(me.x, me.y)?.id : undefined]); ids.delete(undefined); live.watch([...ids] as string[]); }
const roomAt = (x: number, y: number) => regionAt(x, y)?.id ?? '';
async function effect(r: live.Report & { opp?: number }, on: boolean) { // a closure needs two people before it changes anyone's route
  await graph().catch(() => {}); const g = regionAt(r.x, r.y); if (g) await graph(g).catch(() => {}); if (r.opp === undefined) r.opp = await call('opposite', r.key).catch(() => 0);
  if (r.k === 'closed') { const b = on && r.up >= 2; await call('block', r.key, b); } else if (r.k === 'accident' || r.k === 'checkpoint' || r.k === 'jam' || r.k === 'water') await call('delay', r.key, on ? Math.min(r.up, 4) * (r.k === 'accident' ? 90 : 60) : 0);
  touched([r.key, r.opp ?? 0]);
}
function touched(keys: number[]) { if (track) { const t = track, k = new Set(keys); if (t.r.e.some((e, i) => k.has(e[0]) && (t.edgeAt[i + 1] ?? t.len) > t.s)) { clearTimeout(liveTimer); liveTimer = window.setTimeout(() => reroute('live'), 800); } } else if (screen === 'routes') { clearTimeout(liveTimer); liveTimer = window.setTimeout(async () => { if (screen !== 'routes' || !me || !sel) return; const s = sel, r = await route([me.x, me.y], [s.x, s.y], -1, byFoot ? 1 : 2, stops, byFoot).catch(() => null); if (r && screen === 'routes' && sel === s) { routes = r; chosen = Math.min(chosen, r.length - 1); showRoutes(false); } }, 1500); } }
/** A report is on the map only when it matters to me: close by, ahead on my route, or in the direction I am moving. The rest stay known (routes avoid them) but out of sight */
let seenN = 0; const ahead2 = new Set<string>();
function sight() {
  const t = track, at = t && startsAt(t); let n = 0;
  for (const r of reports.values()) {
    let on = false; if (me) { const d = apart(me, r), s = at?.get(r.key) ?? at?.get(r.opp ?? -1), was = ahead2.has(r.id), turn = Math.abs(((Math.atan2((r.x - me.x) * Math.cos(me.y * Math.PI / 180), r.y - me.y) * 180 / Math.PI - me.h + 540) % 360 + 360) % 360 - 180);
      on = d < (was ? 650 : 500) || (s !== undefined ? s > t!.s - 30 && s - t!.s < 4000 : me.v > 1.5 && me.h >= 0 && d < (was ? 2800 : 2500) && turn < (was ? 40 : 30)); }
    if (on) { ahead2.add(r.id); n++; } else ahead2.delete(r.id); r.m.getElement().classList.toggle('away', !on);
  }
  if (n !== seenN) { seenN = n; liveTag(); }
}
live.on.report = (r, fresh) => {
  reports.get(r.id)?.m.remove(); const e = document.createElement('button'); e.className = `rp ${r.up < 2 ? 'un' : ''} ${fresh ? 'new' : ''}`; e.style.setProperty('--c', RC[r.k]); e.innerHTML = icon(r.k); e.setAttribute('aria-label', KIND[r.k]); e.onclick = v => { v.stopPropagation(); showReport(r.id); };
  reports.set(r.id, { ...r, room: roomAt(r.x, r.y), m: new Marker({ element: e, opacityWhenCovered: '1' }).setLngLat([r.x, r.y]).addTo(map) }); const mine = reports.get(r.id)!; sight(); liveTag();
  if (fresh && S.sound && me && Math.hypot((r.x - me.x) * .84, r.y - me.y) * 111195 < 2500) chime();
  effect(mine, true).then(() => { if (fresh && track) { const t = track, i = t.r.e.findIndex((q, j) => (q[0] === r.key || q[0] === mine.opp) && t.edgeAt[j] > t.s); if (i >= 0) { const m = `${KIND[r.k]} أمامك بعد ${kmt(t.edgeAt[i] - t.s)}`; toast(m); if (S.voice) speak(m); } } });
};
live.on.gone = id => { const r = reports.get(id); if (!r) return; r.m.remove(); reports.delete(id); ahead2.delete(id); effect(r, false); sight(); liveTag(); };
live.on.fade = room => { const ks = [...speedOf.keys()].filter(k => roomOf.get(k) === room); if (ks.length) live.on.speeds(ks.map(k => [k, -1, 0]), room); };
live.on.reset = room => { for (const r of [...reports.values()]) if (r.room === room) live.on.gone(r.id); live.on.fade(room); };
live.on.usual = l => { if (!l.length) return; for (const [k, v] of l) typical.set(k, Math.max(v, 3)); call('live', l.filter(q => !speedOf.has(q[0])).map(q => [q[0], Math.max(q[1], 3)])); touched(l.map(q => q[0])); };
live.on.state = liveTag; const roomOf = new Map<number, string>();
live.on.speeds = async (s, room) => {
  if (!s.length) return; await graph().catch(() => {}); { const r = index.regions.find(q => q.id === room); if (r) await graph(r).catch(() => {}); for (const q of s) roomOf.set(q[0], room); }
  const need = s.filter(q => q[1] >= 0 && !shapes.has(q[0])).map(q => q[0]); if (need.length) for (const g of await call('shapes', need)) if (g) { shapes.set(g.k, g); freeOf.set(g.k, g.free); }
  for (const [k, v, n] of s) if (v < 0) speedOf.delete(k); else speedOf.set(k, [v, n]); call('live', s.map(q => [q[0], q[1] < 0 ? typical.get(q[0]) ?? 0 : Math.max(q[1], 3)]));
  clearTimeout(trafficTimer); trafficTimer = window.setTimeout(() => { drawTraffic(); drawRoutes(); }, 120); touched(s.map(q => q[0]));
};
let hazT = 0;
async function drawHaz() { const b = map.getBounds(), l: { k: string; x: number; y: number }[] = map.getZoom() > 14 ? (await call('hazardsNear', [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()])).filter((q: any) => wants(q.k) && (q.k !== 'signal' || map.getZoom() > 15.5)) : []; put('haz', l.map(q => ({ type: 'Feature', properties: { k: q.k }, geometry: { type: 'Point', coordinates: [q.x, q.y] } }))); }
function drawTraffic() { put('traffic', S.traffic ? [...speedOf].flatMap(([k, [v]]) => { const g = shapes.get(k); return g ? [LINE(g.g, { l: level(v, g.free) })] : []; }) : []); }
live.onError(m => { if (m === 'limit') toast('بلغت الحد الأقصى للبلاغات في هذه الساعة. شكرًا لمساعدتك'); });
const back = () => { if (track) navUI(); else home(); };
function reportSheet() {
  if (!live.enabled) return toast('البلاغات المباشرة غير مفعّلة في هذه النسخة بعد');
  // a report belongs to the place where you are. Without one it would land on a street nobody complained about
  if (!me || Date.now() - me.at > 120_000) { toast('يلزم تحديد موقعك أولًا، ليصل البلاغ إلى مكانه الصحيح'); return locate(); } if (me.acc > 150) return toast('إشارة الموقع ضعيفة الآن. حاول بعد لحظات');
  const p = me;
  panel(`<div class="dock"><div class="sheet"><div class="hd"><div><h2>ماذا يوجد أمامك؟</h2></div><button class="cl" data-a="x" aria-label="إغلاق">${icon('x')}</button></div><div class="grid">${Object.keys(KIND).map(k => `<button class="kind" data-a="k" data-k="${k}"><span style="--c:${RC[k]}">${icon(k)}</span>${KIND[k]}</button>`).join('')}</div></div></div>`,
    { x: back, k: async b => { const g = regionAt(p.x, p.y); if (!g) return toast('الموقع خارج العراق'); await graph(); await graph(g); const m = await call('match', p.x, p.y, me && me.v > 2 ? me.h : -1); if (!m) return toast('لا يوجد شارع قريب من هذا المكان'); if (apart(p, m) > 80) return toast('لا يوجد شارع قريب من هذا المكان'); use.hit('report'); live.report(g.id, { k: b.dataset.k!, x: m.x, y: m.y, key: m.key }); earn(10); back(); toast(live.state() === 'on' ? 'وصل بلاغك، شكرًا لك' : 'لا يوجد اتصال حاليًا. سيُرسل البلاغ عند عودة الإنترنت'); } }, track ? 'nav' : 'over');
}
function showReport(id: string) {
  const r = reports.get(id); if (!r) return; const v = (u: boolean) => () => { live.vote(r.room, id, u); earn(3); back(); toast(u ? 'شكرًا على التأكيد' : 'شكرًا، سجّلنا أنه زال'); };
  panel(`<div class="dock"><div class="sheet"><div class="hd"><div><h2>${KIND[r.k]}</h2><p>منذ ${mins((Date.now() - r.at) / 1000, true)} · ${r.up < 2 ? 'أبلغ عنه شخص واحد، ولم يتأكد بعد' : `أكّده ${people(r.up)}`}</p></div><button class="cl" data-a="x" aria-label="إغلاق">${icon('x')}</button></div><div class="acts"><button class="btn go" data-a="y">${icon('like')}ما زال موجودًا</button><button class="btn" data-a="n">زال</button></div>${reviewer ? '<div class="acts"><button class="btn warn" data-a="kill">حذف البلاغ الخاطئ</button></div>' : ''}</div></div>`, { x: back, kill: async () => { try { await ppl.kill(r.room, id); back(); toast('حُذف البلاغ'); } catch (e: any) { toast(e.message); } }, y: v(true), n: v(false) }, track ? 'nav' : 'over');
}

// ---------- settings + offline maps ----------
const jobs = new Map<string, { ac: AbortController; got: number; all: number }>();
const mb = (b: number) => (b / 1e6).toFixed(b < 1e7 ? 1 : 0) + ' MB';
const earn = (n: number) => { const a = rank(S.pts); S.pts += n; save(); if (rank(S.pts) > a) toast(`مبارك! وصلت إلى المستوى ${rank(S.pts)}`); };
let ac: AudioContext | null = null;
/** two soft notes; made here, no sound file */
function chime() { try { ac ??= new AudioContext(); if (ac.state === 'suspended') ac.resume(); [[660, 0], [880, .14]].forEach(([f, t]) => { const o = ac!.createOscillator(), g = ac!.createGain(), at = ac!.currentTime + t; o.frequency.value = f; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(.16, at + .02); g.gain.exponentialRampToValueAtTime(.0008, at + .5); o.connect(g).connect(ac!.destination); o.start(at); o.stop(at + .55); }); } catch { /* sound not allowed yet */ } }
/** small bells, each kind its own: two clear ones for a camera, one soft one for a light, a low pair for a bump */
function bell(k: string) { try { ac ??= new AudioContext(); if (ac.state === 'suspended') ac.resume(); const N: [number, number][] = k === 'signal' ? [[784, 0]] : k === 'bump' ? [[330, 0], [294, .16]] : [[1047, 0], [1319, .17]]; for (const [f, t] of N) for (const [m, g0] of [[1, .22], [2.76, .07], [5.4, .025]]) { const o = ac.createOscillator(), g = ac.createGain(), at = ac.currentTime + .01 + t; o.frequency.value = f * m; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(g0, at + .008); g.gain.exponentialRampToValueAtTime(.0006, at + 1.1 / m ** .5); o.connect(g).connect(ac.destination); o.start(at); o.stop(at + 1.15); } } catch { /* sound not allowed yet */ } }
const sw = (a: string, t: string, s: string, on: boolean) => `<div class="set"><div class="m">${t}${s ? `<small>${s}</small>` : ''}</div><button class="sw" role="switch" aria-checked="${on}" aria-label="${t}" data-a="${a}"></button></div>`;
const go = (a: string, i: string, t: string, s: string) => `<button class="link" data-a="${a}"><span class="b">${i.startsWith('<') ? i : icon(i)}</span><span class="m"><b>${t}</b>${s ? `<small>${s}</small>` : ''}</span>${icon('back')}</button>`;
/** a full page: title, scrolling body, way back. Keeps its scroll when redrawn */
function page(title: string, body: string, acts: Record<string, (el: HTMLElement) => void>, back: () => void) { const y = $('.page .ttl', ui)?.textContent === title ? $('.page', ui).scrollTop : 0; panel(`<div class="sheet full"><div class="hd pg ${back === home ? '' : 'sub'}">${back === home ? '' : `<button class="cl" data-a="x" aria-label="رجوع">${icon('next')}</button>`}<div><h2 class="ttl0">${title}</h2></div></div><div class="list page"><span class="ttl" hidden>${title}</span>${body}</div></div>`, { x: back, ...acts }, 'over'); $('.page', ui).scrollTop = y; }
const val = (q: string) => ($(q, ui) as HTMLInputElement | null)?.value.trim() ?? '';
const flipS = (k: 'three' | 'traffic' | 'voice' | 'alerts' | 'sound', again: () => void, then?: () => void) => () => { (S as any)[k] = !S[k]; save(); then?.(); again(); };
const seg = (a: string, l: string, o: [string, string][], now: string) => `<div class="seg3" role="radiogroup" aria-label="${l}">${o.map(([k, n]) => `<button role="radio" aria-checked="${k === now}" data-a="${a}" data-k="${k}">${n}</button>`).join('')}</div>`;
function look() {
  page('المظهر', `<h3>الإضاءة</h3>${seg('mode', 'الإضاءة', [['auto', 'حسب الشمس'], ['day', 'نهار'], ['night', 'ليل']], S.mode)}${canSize ? `<h3>حجم الكتابة والأزرار</h3>${seg('size', 'حجم الكتابة والأزرار', [['0', 'حسب الشاشة'], ['1', 'كبير'], ['2', 'أكبر']], String(S.size))}` : ''}<h3>الخريطة</h3><div class="box">${sw('three', 'مبانٍ ثلاثية الأبعاد', '', S.three)}${sw('traffic', 'حركة المرور', 'تظهر عند مرور أكثر من سيارة في الشارع', S.traffic)}${sw('lite', 'الوضع الخفيف', 'أسرع وأوفر للبطارية', lite())}</div>`,
    { mode: b => { S.mode = b.dataset.k as any; save(); paint(); look(); }, size: b => { S.size = +b.dataset.k!; save(); fit(true); look(); }, three: flipS('three', look, paint), traffic: flipS('traffic', look, drawTraffic), lite: () => { S.lite = !lite(); save(); paint(); look(); } }, profile);
}
function sounds() {
  const flip = (k: 'lights' | 'bumps') => () => { S[k] = !S[k]; save(); drawHaz(); watchOut(); sounds(); };
  page('الصوت والتنبيهات', `<h3>نبّهني عند الاقتراب من</h3><div class="box">${sw('alerts', 'كاميرات السرعة والمراقبة', '', S.alerts)}${sw('lights', 'إشارات المرور', '', S.lights)}${sw('bumps', 'المطبات', '', S.bumps)}</div><h3>طريقة التنبيه</h3>${seg('tone', 'طريقة التنبيه', [['bell', 'جرس'], ['say', 'صوت'], ['show', 'بطاقة فقط']], S.tone)}<p class="hint" style="margin-top:8px">تظهر بطاقة على الشاشة دائمًا. البيانات مفتوحة المصدر وقد تنقصها مواقع، فانتبه للطريق.</p><h3>أصوات أخرى</h3><div class="box">${sw('voice', 'صوت الملاحة', '', S.voice)}${sw('sound', 'نغمة البلاغات', 'عند بلاغ جديد قريب منك', S.sound)}</div>`,
    { voice: flipS('voice', sounds), alerts: flipS('alerts', sounds, () => { drawHaz(); watchOut(); }), lights: flip('lights'), bumps: flip('bumps'), tone: b => { S.tone = b.dataset.k as any; save(); if (S.tone === 'bell') bell('camera'); else if (S.tone === 'say') speak('كاميرا سرعة بعد 300 متر'); sounds(); }, sound: flipS('sound', sounds, () => { if (S.sound) chime(); }) }, profile);
}
function mark() {
  page('علامتي على الطريق', `<div class="marks" role="radiogroup" aria-label="علامتي على الطريق">${Object.entries(MARKS).map(([k, n]) => `<button role="radio" aria-checked="${S.prof.mk === k}" data-a="mk" data-k="${k}">${shot(k)}<span>${n}</span></button>`).join('')}</div><div class="box">${sw('seen', 'إظهارها للسائقين الآخرين', 'أثناء الملاحة فقط، من دون اسمك ووجهتك', S.seen)}</div>`,
    { mk: b => { S.prof.mk = b.dataset.k!; save(); remark(); if (pos) setMe(pos.x, pos.y, pos.b, !!track); mark(); }, seen: () => { S.seen = !S.seen; save(); if (!S.seen && me) { const g = regionAt(me.x, me.y); if (g) live.beSeen(g.id, null); } mark(); } }, profile);
}
function privacy() {
  page('الخصوصية', `<div class="box">${sw('share', 'مشاركة سرعة السير', 'لحساب الزحمة، من دون اسمك وأول الرحلة وآخرها', !!S.share)}${sw('use', 'إحصاءات الاستخدام', 'أرقام مجهولة تساعدنا على تحسين دربك', S.use)}</div><div class="box">${go('priv', 'key', 'سياسة الخصوصية', '')}</div>`, { share: () => { S.share = !S.share; save(); privacy(); }, use: () => { S.use = !S.use; if (!S.use) use.forget(); save(); privacy(); }, priv: () => window.open((native ? SITE : new URL('./', document.baseURI).href) + 'privacy.html', '_blank') }, profile);
}
function offline() {
  page('خرائط دون اتصال', `<p>يُحفظ البحث وحساب الطرق تلقائيًا. من هنا تنزّل خريطة المحافظة كاملة.</p><div class="packs"></div>`, { get: b => get(index.regions[+b.dataset.i!]), stop: b => jobs.get(index.regions[+b.dataset.i!].id)?.ac.abort(), del: async b => { await drop(index.regions[+b.dataset.i!]); packs(); } }, profile); packs();
}
function help() {
  page('المساعدة والملاحظات', `<p>اكتب ما يعجبك أو ما ينقصك أو مشكلة واجهتك. لا نرسل معها موقعك.</p><textarea id="fb" class="in" rows="6" maxlength="1500" aria-label="ملاحظتك" placeholder="ملاحظتك"></textarea><div class="acts"><button class="btn go" data-a="send">إرسال</button></div>`, { send: async b => { const t = val('#fb'); if (t.length < 3) return toast('اكتب ملاحظتك أولًا'); (b as HTMLButtonElement).disabled = true; try { await acc.post('feedback', { text: t, info: `${__BUILD__} ${native ? 'android' : 'web'} ${navigator.userAgent.slice(0, 120)}` }); profile(); toast('وصلت ملاحظتك، شكرًا لك'); } catch (e: any) { (b as HTMLButtonElement).disabled = false; toast(e.message); } } }, profile);
}
// ---------- me ----------
function profile() { tabAt = 'me'; const m = acc.mine, up = S.sug.filter(q => q.st === 1).length, wait = S.sug.filter(q => !q.st).length;
  page('القائمة', `<button class="id" data-a="face">${avatar(S.prof.n, S.prof.pic, 58)}<span class="m"><b>${h(S.prof.n || (m ? m.u : 'أضف اسمك وصورتك'))}</b><small>المستوى ${rank(S.pts)}${S.trips.n ? ` · ${kmt(S.trips.m)} مع دربك` : ''}</small></span>${icon('back')}</button>
  <div class="box">${m ? go('acct', 'check', 'حسابي', h(m.u)) : go('sign', 'key', 'تسجيل الدخول', '')}${go('mine', 'pin', 'أماكن أضفتها', [up && `${up} منشور`, wait && `${wait} قيد المراجعة`].filter(Boolean).join('، '))}${reviewer ? go('rev', 'check', 'مراجعة الأماكن', waiting ? `${waiting} بانتظار قرارك` : '') : ''}</div>
  <div class="box">${go('look', 'sun', 'المظهر', '')}${go('sounds', 'voice', 'الصوت والتنبيهات', '')}${go('mark', 'car', 'علامتي على الطريق', '')}${go('packs', 'down', 'خرائط دون اتصال', '')}</div>
  <div class="box">${canLinks ? go('links', 'share', 'فتح روابط الخرائط في دربك', '') : ''}${go('priv0', 'key', 'الخصوصية', '')}${go('help', 'chat', 'المساعدة والملاحظات', '')}</div>
  <p class="foot">نسخة ${__BUILD__} · الشوارع حتى ${h(index.date)} · © OpenStreetMap contributors, Overture Maps Foundation, Foursquare Labs, GeoNames (CC BY 4.0), UN OCHA</p>`,
  { mine: mySpots, rev: () => review(), sign: () => sign('new'), acct: account, face: faces, look, sounds, mark, packs: offline, links: () => openLinks(), priv0: privacy, help }, home);
}
function faces() {
  const n = toNext(S.pts), done = () => { S.prof.n = val('#pn').slice(0, 20); save(); };
  page('شخصيتي', `<div class="who mid"><label class="shot" for="ph">${avatar(S.prof.n, S.prof.pic, 148)}<span>${icon('cam')}</span></label></div><input id="ph" type="file" accept="image/*" class="vh" aria-label="اختيار صورة"><div class="acts"><label class="btn go" for="ph">${S.prof.pic ? 'تغيير الصورة' : 'إضافة صورتك'}</label>${S.prof.pic ? '<button class="btn" data-a="rm">إزالتها</button>' : ''}</div><label class="lb" for="pn">اسمك</label><input id="pn" class="in" maxlength="20" value="${h(S.prof.n)}" placeholder="كما يراه أصدقاؤك" autocomplete="off"><p class="hint" style="margin-top:10px">يراهما من معك في المجموعات فقط.</p><h3>المستوى ${rank(S.pts)}</h3><div class="box lvl"><span class="prog"><i style="width:${Math.round(n.at * 100)}%"></i></span><p>بقي ${n.left} نقطة للمستوى التالي. البلاغ 10 نقاط، والتأكيد 3، وكل كيلومتر نقطة.</p></div>`,
    { rm: () => { done(); delete S.prof.pic; delete S.prof.f; save(); faces(); } }, () => { done(); fr.circles.forEach(c => c.hello()); profile(); });
  const f = $('#ph', ui) as HTMLInputElement; f.onchange = async () => { const x = f.files?.[0]; if (!x) return; done(); try { crop(await createImageBitmap(x, { imageOrientation: 'from-image' })); } catch { toast('تعذّر فتح هذه الصورة، اختر صورة أخرى'); } };
}
/** place the photo inside the circle: drag and zoom. Only the small square that is kept ever leaves this screen */
function crop(img: ImageBitmap) {
  page('ضبط الصورة', `<canvas id="cr" width="600" height="600" aria-label="حرّك الصورة لضبطها"></canvas><label class="lb" for="zm">التكبير</label><input id="zm" type="range" min="1" max="4" step="0.01" value="1"><p class="hint">حرّك الصورة بإصبعك حتى يظهر وجهك داخل الدائرة.</p><div class="acts"><button class="btn go" data-a="ok">حفظ</button></div>`, { ok: async () => {
    const o = document.createElement('canvas'); o.width = o.height = 192; const g = o.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, 192, 192); g.imageSmoothingQuality = 'high'; put(g, 192); let d = ''; for (const q of [.82, .7, .55, .4]) { d = o.toDataURL('image/jpeg', q).split(',')[1]; if (d.length < 20_000) break; }
    S.prof.pic = d; S.prof.f = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(d)))].slice(0, 6).map(x => x.toString(16).padStart(2, '0')).join(''); save(); fr.circles.forEach(c => c.hello()); faces(); } }, faces);
  const c = $('#cr', ui) as HTMLCanvasElement, z = $('#zm', ui) as HTMLInputElement, g = c.getContext('2d')!, base = Math.min(img.width, img.height); let x = img.width / 2, y = img.height > img.width ? base / 2 + (img.height - base) * .3 : img.height / 2;
  const side = () => base / +z.value, put = (q: CanvasRenderingContext2D, n: number) => { const s = side(); x = Math.max(s / 2, Math.min(img.width - s / 2, x)); y = Math.max(s / 2, Math.min(img.height - s / 2, y)); q.drawImage(img, x - s / 2, y - s / 2, s, s, 0, 0, n, n); };
  const draw = () => { g.clearRect(0, 0, 600, 600); put(g, 600); g.fillStyle = '#0b2b36aa'; g.beginPath(); g.rect(0, 0, 600, 600); g.arc(300, 300, 292, 0, Math.PI * 2, true); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.arc(300, 300, 292, 0, Math.PI * 2); g.stroke(); };
  const at = new Map<number, [number, number]>(); let gap = 0; const span = () => { const [a, b] = [...at.values()]; return b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0; };
  c.onpointerdown = e => { c.setPointerCapture(e.pointerId); at.set(e.pointerId, [e.clientX, e.clientY]); gap = span(); }; c.onpointerup = c.onpointercancel = e => { at.delete(e.pointerId); gap = span(); };
  c.onpointermove = e => { const p = at.get(e.pointerId); if (!p) return; const k = side() / c.clientWidth / at.size; x -= (e.clientX - p[0]) * k; y -= (e.clientY - p[1]) * k; at.set(e.pointerId, [e.clientX, e.clientY]); const n = span(); if (gap && n) z.value = String(+z.value * n / gap); gap = n; draw(); }; z.oninput = draw; draw();
}
// ---------- sign in ----------
function sign(t: 'new' | 'in' | 'lost', u = '') {
  const F = (id: string, l: string, type: string, ac: string, v = '') => `<label class="lb" for="${id}">${l}</label><input id="${id}" class="in" type="${type}" autocomplete="${ac}" autocapitalize="none" spellcheck="false" value="${h(v)}">`;
  page(t === 'new' ? 'إنشاء حساب' : t === 'in' ? 'تسجيل الدخول' : 'استرداد الحساب', `${t === 'lost' ? '' : `<div class="seg2" role="tablist"><button role="tab" aria-selected="${t === 'new'}" data-a="new">حساب جديد</button><button role="tab" aria-selected="${t === 'in'}" data-a="in">لدي حساب</button></div>`}<form id="sf">${F('u', 'اسم المستخدم', 'text', 'username', u)}${t === 'lost' ? F('rc', 'رمز الاسترداد', 'text', 'off') : ''}${F('p1', t === 'lost' ? 'كلمة مرور جديدة' : 'كلمة المرور', 'password', t === 'in' ? 'current-password' : 'new-password')}<div class="acts"><button class="btn go" type="submit">${t === 'new' ? 'إنشاء الحساب' : t === 'in' ? 'دخول' : 'تغيير كلمة المرور'}</button></div></form>${t === 'in' ? '<button class="txt" data-a="lost">نسيت كلمة المرور؟</button>' : ''}<p class="foot">${t === 'new' ? 'لا نطلب رقم هاتف ولا بريدًا. أماكنك تُقفل على هاتفك قبل إرسالها، فلا يستطيع أحد قراءتها، ولا نحن.' : t === 'lost' ? 'الرمز المكوّن من 20 حرفًا الذي ظهر عند إنشاء الحساب.' : ''} الدخول اختياري، ويعمل دربك كاملًا من دونه.</p>`,
  { new: () => sign('new', val('#u')), in: () => sign('in', val('#u')), lost: () => sign('lost', val('#u')) }, t === 'lost' ? () => sign('in', val('#u')) : profile);
  ($('#sf', ui) as HTMLFormElement).onsubmit = async e => {
    e.preventDefault(); const u = val('#u'), p = ($('#p1', ui) as HTMLInputElement).value, b = $('#sf button', ui) as HTMLButtonElement, was = b.textContent; if (!/^[a-z0-9_.\u0621-\u064a\u0660-\u0669]{3,20}$/.test(acc.userName(u))) return toast('الاسم من 3 إلى 20 حرفًا أو رقمًا، من دون مسافات'); if (p.length < 8) return toast('كلمة المرور 8 أحرف على الأقل'); if (t !== 'in' && weak(p, u)) return toast('كلمة المرور سهلة التخمين. أضف إليها كلمة أو أرقامًا أخرى'); b.disabled = true; b.textContent = 'لحظة من فضلك';
    try { if (t === 'new') { const code = await acc.signup(u, p); if (!S.prof.n) { S.prof.n = u.slice(0, 20); save(); } return rescue(code); } if (t === 'in') await acc.login(u, p); else await acc.recover(u, val('#rc'), p); fr.sync(); peekQueue(); remark(); profile(); toast('أهلًا بك مجددًا'); } catch (x: any) { toast(x instanceof acc.Fail ? x.message : 'حدث خطأ، حاول مجددًا'); b.disabled = false; b.textContent = was; }
  };
}
/** what people try first when guessing */
const weak = (p: string, u: string) => { const s = p.toLowerCase(), n = acc.userName(u); return /^(.)\1+$/.test(s) || /^(..|...|....)\1+$/.test(s) || '01234567890123456789 98765432109876543210 qwertyuiopasdfghjkl'.includes(s) || /^(password|iloveyou|baghdad|iraq|admin|darbak|qwerty|abcd)\d{0,6}$/.test(s) || n.length > 2 && s.replace(n, '').length < 4; };
function rescue(code: string) { page('احفظ رمز الاسترداد', `<p>إذا نسيت كلمة المرور فهذا الرمز وحده يعيد حسابك. لا نحتفظ بنسخة منه.</p><div class="code" dir="ltr">${code}</div><div class="acts"><button class="btn" data-a="copy">${icon('share')}نسخ أو مشاركة</button><button class="btn go" data-a="ok">حفظته</button></div>`, { copy: () => give('رمز استرداد حساب دربك', code), ok: profile }, profile); }
async function give(title: string, text: string, url?: string) { if (navigator.share) await navigator.share({ title, text, ...(url ? { url } : {}) }).catch(() => {}); else { await navigator.clipboard.writeText([text, url].filter(Boolean).join('\n')).catch(() => {}); toast('تم النسخ'); } }
function account() {
  page('الحساب', `<div class="box"><div class="set"><div class="m">${h(acc.mine!.u)}<small>تتم المزامنة تلقائيًا بين هواتفك</small></div></div></div><div class="acts"><button class="btn" data-a="out">تسجيل الخروج</button></div><h3>حذف الحساب</h3><p>يُحذف كل ما حُفظ على الخادم نهائيًا، ويبقى ما على هذا الهاتف.</p><label class="lb" for="dp">كلمة المرور للتأكيد</label><input id="dp" class="in" type="password" autocomplete="current-password"><div class="acts"><button class="btn warn" data-a="del">حذف الحساب</button></div>`,
  { out: async () => { await acc.logout(); reviewer = false; profile(); toast('تم تسجيل الخروج'); }, del: async b => { const p = ($('#dp', ui) as HTMLInputElement).value; if (!p) return toast('اكتب كلمة المرور'); (b as HTMLButtonElement).disabled = true; try { await acc.erase(p); profile(); toast('حُذف الحساب'); } catch (e: any) { (b as HTMLButtonElement).disabled = false; toast(e.message); } } }, profile);
}
// ---------- family and friends ----------
let tab: 'family' | 'trip' = 'family';
const SPANS: [number, string][] = [[0, 'دائمًا'], [15, '15 دقيقة'], [60, 'ساعة'], [180, '3 ساعات'], [480, '8 ساعات']];
/** how long to keep sharing; picking a time starts a fresh countdown */
const spans = (g?: fr.Saved, now = 0) => { const left = g?.until ? (g.until - Date.now()) / 60000 : 0, on = g ? (g.until ? [...SPANS].slice(1).find(q => left <= q[0] + .01)?.[0] ?? 480 : 0) : now; return `<div class="spans" role="radiogroup" aria-label="مدة المشاركة">${SPANS.map(([m, n]) => `<button class="chip" role="radio" aria-checked="${m === on}" aria-pressed="${m === on}" data-a="span" data-m="${m}" data-k="${g?.code ?? ''}">${n}</button>`).join('')}</div>`; };
const link = (c: string) => `${native ? SITE : location.origin + location.pathname}#g=${c}`;
const named0 = (g: fr.Saved) => g.name || (g.kind === 'family' ? 'العائلة' : 'مجموعة السفر');
/** which group's page is open; '' = the list */
let crewAt = '', gMore = false;
function crew(at: unknown = '') { tabAt = 'crew'; const g = S.groups.find(q => q.code === at); if (g) return group(g); crewAt = '';
  const one = (g: fr.Saved) => { const n = fr.circles.get(g.code)?.people.size ?? 0; return `<button class="link" data-a="open" data-k="${g.code}"><span class="b">${icon(g.kind === 'family' ? 'home' : 'car')}</span><span class="m"><b>${h(named0(g))}</b><small>${[n ? people(n) : 'جارٍ الاتصال', g.share ? 'تشارك موقعك' : 'لا تشارك موقعك'].join(' · ')}</small></span>${icon('back')}</button>`; };
  page('أصدقائي', `${S.groups.length ? `<div class="box crew">${S.groups.map(one).join('')}</div>` : `<div class="hero crew"><div class="trio">${avatar('س', undefined, 54)}${avatar('أ', undefined, 72)}${avatar('ع', undefined, 54)}</div><h2>اعرف أين وصل أهلك وأصدقاؤك</h2><p>تشارك موقعك مع من تختار، وللمدة التي تختارها.</p></div>`}<div class="acts"><button class="btn go" data-a="make">${S.groups.length ? 'مجموعة جديدة' : 'إنشاء مجموعة'}</button><button class="btn" data-a="code">لديّ رمز</button></div>`,
    { open: b => { gMore = false; crew(b.dataset.k!); }, make, code: enter }, home);
}
function make() { const t = (k: 'family' | 'trip') => () => { const a = val('#gt'), b = val('#gn'); tab = k; make(); ($('#gt', ui) as HTMLInputElement).value = a; const e = $('#gn', ui) as HTMLInputElement | null; if (e) e.value = b; };
  page('مجموعة جديدة', `<div class="seg2" role="tablist"><button role="tab" aria-selected="${tab === 'family'}" data-a="t1">العائلة</button><button role="tab" aria-selected="${tab === 'trip'}" data-a="t2">رحلة</button></div><p>${tab === 'family' ? 'مجموعة دائمة لمن تثق بهم.' : 'تنتهي بعد 24 ساعة، ويصلكم خبر إذا توقف أحدكم.'}</p><label class="lb" for="gt">اسم المجموعة (اختياري)</label><input id="gt" class="in" maxlength="30" placeholder="${tab === 'family' ? 'بيت أبو علي' : 'سفرة البصرة'}">${S.prof.n ? '' : '<label class="lb" for="gn">اسمك</label><input id="gn" class="in" maxlength="20">'}<div class="acts"><button class="btn go" data-a="mkg">إنشاء</button></div>`, { t1: t('family'), t2: t('trip'), mkg: b => create(b as HTMLButtonElement) }, () => crew());
}
function enter() { page('لديّ رمز', `<label class="lb" for="gc">رمز الدعوة</label><input id="gc" class="in cd" dir="ltr" maxlength="8" autocomplete="off" autocapitalize="characters"><div class="acts"><button class="btn go" data-a="join">متابعة</button></div>`, { join: () => ask2(val('#gc')) }, () => crew()); }
function group(g: fr.Saved) { crewAt = g.code; const c = fr.circles.get(g.code), me0 = c?.you, boss = !!c?.open && c.owner === me0, ppl = [...c?.people.values() ?? []].sort((a, b) => +(b.id === me0) - +(a.id === me0) || +b.on - +a.on), again = () => crew(g.code);
  page(h(named0(g)), `<div class="crew"></div><div class="box"><div class="set"><div class="m">مشاركة موقعي<small>${!g.share ? 'لا يرون مكانك الآن' : g.until ? `تتوقف وحدها بعد ${mins((g.until - Date.now()) / 1000, true)}` : 'حتى توقفها أنت'}</small></div><button class="sw" role="switch" aria-checked="${g.share}" aria-label="مشاركة موقعي" data-a="shr"></button></div>${g.share ? spans(g) : ''}</div>
  <div class="box">${ppl.map(q => `<div class="pr"><button class="in2" data-a="see" data-i="${q.id}">${avatar(q.n, q.id === me0 ? S.prof.pic : fr.pics.get(q.f ?? ''), 42)}<span class="m"><b>${h(q.n)}${q.id === me0 ? ' (أنت)' : ''}</b><small>${q.id === me0 ? (g.share ? 'تشارك موقعك' : 'لا تشارك موقعك') : !q.on ? 'غير متصل' : !q.share ? 'لا يشارك موقعه' : q.p ? [me ? `${kmt(apart(me, { x: q.p[0], y: q.p[1] }))} منك` : '', q.p[3] > 4 ? `${q.p[3]} كم/س` : ''].filter(Boolean).join(' · ') : 'بانتظار الموقع'}</small></span></button>${!gMore && q.on && q.ears && q.id !== me0 ? `<button class="ring1" data-a="ring" data-i="${q.id}" aria-label="اتصال بـ ${h(q.n)}">${icon('phone')}</button>` : ''}${gMore && boss && q.id !== me0 ? `<button class="tool" data-a="kick" data-i="${q.id}" aria-label="إزالة ${h(q.n)}">${icon('x')}إزالة</button>` : ''}</div>`).join('') || `<p>${c?.open ? '' : 'جارٍ الاتصال'}</p>`}</div>
  <div class="acts"><button class="btn go" data-a="callall">${icon('phone')}${[...c?.calls.values() ?? []].some(k => k.to === 'all') ? 'انضمام إلى المكالمة' : 'اتصال بالجميع'}</button></div><div class="acts"><button class="btn" data-a="map">${icon('tmap')}على الخريطة</button><button class="btn" data-a="inv">${icon('share')}دعوة</button></div>
  ${gMore ? `<h3>خيارات المجموعة</h3><div class="box"><div class="set"><div class="m">رمز الدعوة<small>${c?.exp ? `تنتهي المجموعة بعد ${mins((c.exp - Date.now()) / 1000, true)}` : 'أعطه لمن تثق به فقط'}</small></div><bdi class="cd">${g.code}</bdi></div>${sw('ears', 'استقبال المكالمات', 'من هذه المجموعة على هذا الهاتف', !g.mute)}${boss ? sw('door', 'السماح بأعضاء جدد', c!.lock ? 'مقفلة: الرمز وحده لا يكفي' : 'كل من لديه الرمز يستطيع الدخول', !c!.lock) : ''}</div><div class="acts"><button class="btn warn" data-a="quit">مغادرة المجموعة</button></div>` : '<button class="txt" data-a="gm">خيارات المجموعة</button>'}`,
  { callall: () => { if (c) ringUp(c, 'all'); }, ring: b => { if (c) ringUp(c, b.dataset.i!); }, ears: () => { c?.ears(!!g.mute); again(); }, gm: () => { gMore = true; again(); }, inv: () => give('دربك', `انضم إلى مجموعتي في دربك. الرمز: ${g.code}`, link(g.code)), quit: () => toast('مغادرة المجموعة؟', ['مغادرة', () => { fr.leave(g.code); crew(); }], 7000), span: b => { c?.share(true, +b.dataset.m!); ping(); again(); }, shr: () => { if (c) { c.share(!c.g.share); if (c.g.share) ping(); again(); } },
    door: () => c?.setLock(!c.lock), kick: b => { const q = c?.people.get(b.dataset.i!); if (q) toast(`إزالة ${q.n} من المجموعة؟`, ['إزالة', () => c!.kick(q.id)], 7000); }, see: b => { const q = c?.people.get(b.dataset.i!); if (q?.p && q.share) { home(); follow = false; fly({ center: [q.p[0], q.p[1]], zoom: 15.5 }); } }, map: () => showAll(g.code) }, () => crew());
}
// ---------- calls ----------
/** one slim bar above the map for everything about a call: it rings, it is answered, it runs, it ends */
interface Mine { c: fr.Circle; to: string; id: string; live: number; mute: boolean; close?: () => void; gone: boolean; wait: number; alone: number }
let cur: Mine | null = null, inc: { c: fr.Circle; k: fr.Call; quiet: boolean; t: number } | null = null, micOk = !native; const passed = new Set<string>();
const whoIs = (c: fr.Circle, id: string) => c.people.get(id)?.n ?? 'صديق', clock = (t: number) => { const s = Math.max(0, Math.floor((Date.now() - t) / 1000)), p = (n: number) => String(n).padStart(2, '0'); return `${s >= 3600 ? Math.floor(s / 3600) + ':' : ''}${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`; };
const faceOf = (c: fr.Circle, id: string) => { const q = c.people.get(id); return avatar(q?.n ?? '؟', fr.pics.get(q?.f ?? ''), 42); };
function callBar() {
  if ((cur || inc) && $('#call').hidden) $('.toast')?.remove(); // an older message has nothing to say about this call
  const e = $('#call'), on = !!(cur || inc); e.hidden = !on; document.body.classList.toggle('incall', on); if (!on) { html(e, ''); return; }
  const B = (a: string, i: string, l: string, k = '') => `<button class="${k}" data-a="${a}" aria-label="${l}">${icon(i)}</button>`; let who = '', sub = '', face = '', acts = '';
  if (cur) { const m = cur, k = m.c.calls.get(m.id), others = [...new Set((k?.in ?? []).map(q => q[0]).filter(q => q !== m.c.you))]; who = m.to === 'all' ? named0(m.c.g) : whoIs(m.c, m.to); face = m.to === 'all' ? `<span class="b">${icon('crew')}</span>` : faceOf(m.c, m.to); sub = !m.close ? 'لحظة' : !m.live ? 'يرن الآن' : !others.length ? 'انقطع الطرف الآخر، ننتظر عودته' : `<bdi class="ck">${clock(m.live)}</bdi>${m.to === 'all' ? ' · ' + h(others.map(q => whoIs(m.c, q)).join('، ')) : ''}`; acts = (m.live ? B('mute', m.mute ? 'micoff' : 'mic', m.mute ? 'تشغيل الميكروفون' : 'كتم الميكروفون', m.mute ? 'on' : '') : '') + B('hang', 'phone', 'إنهاء المكالمة', 'no'); }
  else { const { c, k, quiet } = inc!; who = k.to === 'all' ? named0(c.g) : whoIs(c, k.from); face = faceOf(c, k.from); sub = k.to === 'all' ? quiet ? `مكالمة جارية · ${people(new Set(k.in.map(q => q[0])).size)}` : `مكالمة جماعية من ${h(whoIs(c, k.from))}` : 'مكالمة واردة'; acts = B('no', 'phone', quiet ? 'إخفاء' : 'رفض', 'no') + B('yes', 'phone', quiet ? 'انضمام' : 'رد', 'yes'); }
  html(e, `${face}<div><b>${h(who)}</b><small>${sub}</small></div>${acts}`); e.classList.toggle('ringing', !!inc && !inc.quiet && !cur); place();
  e.onclick = v => { const a = (v.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a; if (a) tap0(); if (a === 'hang') hangUp(); else if (a === 'mute' && cur) { cur.mute = !cur.mute; callBar(); } else if (a === 'yes') answer(); else if (a === 'no') decline(); };
}
/** under the next turn while driving, at the top otherwise */
const place = () => { const t = $('.turn', ui), e = $('#call'), w = $('#warn'), y = (q: HTMLElement) => q.getBoundingClientRect().bottom + 8 + 'px'; e.style.top = t && !WIDE.matches ? y(t) : ''; w.style.top = !e.hidden ? y(e) : t && !WIDE.matches ? y(t) : ''; document.body.classList.toggle('warned', !w.hidden); };
setInterval(() => { if (cur?.live) { const e = $('#call .ck'); if (e) e.textContent = clock(cur.live); } if (cur || inc) place(); }, 1000);
/** the microphone first: nobody's phone should ring for a call that cannot speak */
async function openMic(m: Mine): Promise<boolean> {
  try { const close = await snd.listen(b => { if (m.live && !m.mute && !m.gone) m.c.sound(b); }); if (m.gone) { close(); return false; } m.close = close; return true; }
  catch (e: any) { if (cur === m) finish(''); toast(e?.name === 'NotAllowedError' ? 'الميكروفون غير مسموح. فعّله من إعدادات الهاتف' : 'تعذّر تشغيل الميكروفون', undefined, 6000); return false; }
}
async function ringUp(c: fr.Circle, to: string) { use.hit('call');
  if (cur) return toast('أنت في مكالمة الآن'); if (!micOk) return toast('يلزم تثبيت النسخة الجديدة من التطبيق لإجراء المكالمات', undefined, 7000); if (!c.open) return toast('لا يوجد اتصال بالإنترنت الآن');
  const k = to === 'all' ? [...c.calls.values()].find(q => q.to === 'all') : undefined; if (k) { stopRing(); inc = { c, k, quiet: true, t: 0 }; return answer(); }
  if (!c.reachable().some(q => to === 'all' || q.id === to)) return toast(to === 'all' ? 'لا أحد متصل الآن' : `لا يمكن الوصول إلى ${whoIs(c, to)} الآن`);
  snd.ready(); if (inc) decline(); const m: Mine = cur = { c, to, id: '', live: 0, mute: false, gone: false, wait: 0, alone: 0 }; callBar(); if (!await openMic(m) || cur !== m) return; c.call(to); snd.ring('out'); callBar(); m.wait = window.setTimeout(() => { if (cur === m && !m.live) { hangUp(); toast('لم يرد أحد'); } }, 45_000);
}
async function answer() {
  const i = inc; if (!i) return; if (!micOk) return toast('يلزم تثبيت النسخة الجديدة من التطبيق للرد على المكالمات', undefined, 7000); stopRing(); inc = null; snd.ready(); if (cur) hangUp(); const m: Mine = cur = { c: i.c, to: i.k.to === 'all' ? 'all' : i.k.from, id: i.k.c, live: 0, mute: false, gone: false, wait: 0, alone: 0 }; callBar(); if (!await openMic(m)) { i.c.bye(i.k.c); return; } if (cur === m) i.c.join(i.k.c);
}
function decline() { const i = inc; if (!i) return; passed.add(i.k.c); stopRing(); inc = null; if (i.k.to !== 'all') i.c.bye(i.k.c); callBar(); }
function hangUp() { const m = cur; if (!m) return; if (m.id) m.c.bye(m.id); passed.add(m.id); finish(''); }
function finish(say: string) { const m = cur; if (!m) return; cur = null; m.gone = true; clearTimeout(m.wait); clearTimeout(m.alone); m.close?.(); snd.ring(''); snd.clear(); shell(''); callBar(); if (say) toast(say); if (crewAt && $('.crew', ui)) crew(crewAt); }
function stopRing() { if (inc) clearTimeout(inc.t); snd.ring(''); if (!cur) shell(''); }
const shell = (state: '' | 'ring' | 'live', name = '') => { phone?.call?.({ state, name }).catch(() => {}); };
/** out of sight, the phone itself rings and shows the answer button; in sight, we do */
function startRing() { if (!inc || inc.quiet) return; const n = inc.k.to === 'all' ? `مكالمة ${named0(inc.c.g)} من ${whoIs(inc.c, inc.k.from)}` : `مكالمة من ${whoIs(inc.c, inc.k.from)}`; if (document.hidden && native) { snd.ring(''); shell('ring', n); } else { shell(''); snd.ring('in'); } }
fr.on.call = (c, k) => {
  const here = k.in.some(q => q[0] === c.you), m = cur;
  if (m && m.c === c && (m.id === k.c || !m.id && m.close && here)) {
    if (!here) { if (m.close) c.join(k.c); return; } m.id = k.c; const others = k.in.some(q => q[0] !== c.you); clearTimeout(m.alone);
    if (k.live && !m.live) { m.live = Date.now(); clearTimeout(m.wait); snd.ring(''); shell('live', m.to === 'all' ? named0(c.g) : whoIs(c, m.to)); } if (m.live && !others) m.alone = window.setTimeout(() => { if (cur === m) { hangUp(); toast('انقطع الاتصال'); } }, 20_000); return callBar();
  }
  if (here) { if (inc?.k.c === k.c) { stopRing(); inc = null; callBar(); } return; } // answered on my other phone
  if (c.g.mute || CAR || passed.has(k.c)) return; if (inc && inc.k.c !== k.c) return;
  if (inc) { inc.k = k; return callBar(); } if (k.to !== 'all' && (k.live || Date.now() - k.at > 90_000)) return;
  if (m) { passed.add(k.c); toast(`مكالمة ${k.to === 'all' ? named0(c.g) + ' ' : ''}من ${whoIs(c, k.from)}`, ['رد', () => { const q = c.calls.get(k.c); if (q) { inc = { c, k: q, quiet: false, t: 0 }; answer(); } }], 15_000); return; }
  const late = k.to === 'all' && Date.now() - k.at > 60_000; inc = { c, k, quiet: late, t: window.setTimeout(() => { if (inc?.k.c !== k.c) return; stopRing(); if (k.to === 'all') inc.quiet = true; else inc = null; callBar(); }, 45_000) }; callBar(); startRing();
};
const WHY: Record<string, string> = { end: 'انتهت المكالمة', no: 'لم تُقبل المكالمة', busy: 'الخط مشغول بمكالمة أخرى', away: 'لا يمكن الوصول الآن', wait: 'تعذّر الاتصال، حاول بعد قليل' };
fr.on.hung = (c, id, why) => {
  if (cur && cur.c === c && cur.id === id) finish(WHY[why] ?? ''); if (inc && inc.c === c && inc.k.c === id) { const k = inc.k; stopRing(); inc = null; callBar(); if (why === 'missed') toast(`مكالمة فائتة من ${whoIs(c, k.from)}`, ['اتصال', () => ringUp(c, k.to === 'all' ? 'all' : k.from)], 12_000); }
};
fr.on.sound = (c, b) => { if (cur?.live && cur.c === c) snd.play(b); };
/** whom to call, two touches away while driving */
function callSheet() {
  const l = [...fr.circles.values()].flatMap(c => { const r = c.reachable(); return [...(r.length > 1 ? [{ c, to: 'all', n: named0(c.g), f: `<span class="b">${icon('crew')}</span>` }] : []), ...r.map(q => ({ c, to: q.id, n: q.n, f: faceOf(c, q.id) }))]; }), back = () => track ? navUI() : home();
  panel(`<div class="dock"><div class="sheet"><div class="hd"><div><h2>${l.length ? 'اتصال' : 'لا أحد متصل الآن'}</h2></div><button class="cl" data-a="x" aria-label="إغلاق">${icon('x')}</button></div>${l.length ? `<div class="callees">${l.map((q, i) => `<button data-a="c" data-i="${i}">${q.f}<span>${h(q.n)}</span></button>`).join('')}</div>` : ''}</div></div>`, { x: back, c: b => { const q = l[+b.dataset.i!]; back(); ringUp(q.c, q.to); } }, 'over');
}
addEventListener('pointerdown', () => { if (fr.circles.size && !snd.unlocked()) snd.ready(); }, { passive: true }); document.addEventListener('visibilitychange', () => { if (inc) startRing(); });
/** tell the groups where we are right now, instead of at the next GPS fix */
const ping = () => { if (me) fr.circles.forEach(c => c.pos(me!.x, me!.y, me!.h, me!.v)); else locate(); };
function named() { const n = val('#gn') || S.prof.n; if (!n) { toast('اكتب اسمك أولًا'); return false; } S.prof.n = n.slice(0, 20); save(); return true; }
async function create(b: HTMLButtonElement) { if (!named()) return; const name = val('#gt'), kind = tab; b.disabled = true; try { const j = await acc.post('group', { kind, name }); fr.add(j.code, kind, name); ping(); gMore = false; crew(j.code); give('دربك', `انضم إلى مجموعتي في دربك. الرمز: ${j.code}`, link(j.code)); } catch (e: any) { b.disabled = false; toast(e.message); } }
/** before joining: say who will see you, and let them say no */
async function ask2(code: string) {
  code = code.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (S.groups.some(g => g.code === code)) return crew(code); let g: any; try { g = await acc.post('peek', { code }); } catch (e: any) { return toast(e.message); } if (g.lock) return toast('هذه المجموعة مقفلة أمام الأعضاء الجدد. اطلب من منشئها فتحها', undefined, 7000);
  joining(code, g, 0);
}
function joining(code: string, g: any, dur: number) { tabAt = 'crew';
  const all = g.kind === 'family' ? 'العائلة' : 'مجموعة السفر'; page('الانضمام إلى مجموعة', `<h2>${h(g.name || all)}</h2><p>${all} · ${g.n ? people(g.n) : 'لا أحد بعد'}. ترى من يشارك موقعه منهم، ويرون موقعك وسرعتك للمدة التي تختارها. يمكنك إيقافها أو المغادرة في أي وقت.</p><label class="lb">أشارك موقعي</label>${spans(undefined, dur)}<label class="lb" for="gn">اسمك في المجموعة</label><input id="gn" class="in" maxlength="20" value="${h(S.prof.n)}"><div class="acts"><button class="btn go" data-a="y">انضمام</button><button class="btn" data-a="x">لا</button></div>`, { span: b => { const n = val('#gn'); if (n) S.prof.n = n.slice(0, 20); joining(code, g, +b.dataset.m!); }, y: () => { if (!named()) return; fr.add(code, g.kind, g.name, true, dur ? Date.now() + dur * 60000 : 0); ping(); gMore = false; crew(code); } }, home);
}
function showAll(code: string) { const ps = [...fr.circles.get(code)?.people.values() ?? []].filter(q => q.share && q.p).map(q => q.p!); if (me) ps.push([me.x, me.y, 0, 0, 0]); if (!ps.length) return toast('لا أحد يشارك موقعه الآن'); home(); follow = false; const X = ps.map(q => q[0]), Y = ps.map(q => q[1]); requestAnimationFrame(() => map.fitBounds([[Math.min(...X), Math.min(...Y)], [Math.max(...X), Math.max(...Y)]], { padding: 70, maxZoom: 15.5, pitch: 0, duration: 1600, easing: SOFT })); }
// people on the map: friends with names, other drivers without
interface Dot { /** heading, and what is drawn now */ b?: number; kind?: string; now?: string; m: Marker; x: number; y: number; tx: number; ty: number; key: string }
const dots = new Map<string, Dot>(); let dotRaf = 0, seenSent = 0; const quiet = new Map<string, { since: number; moved: boolean; told: boolean }>(), drivers = new Map<string, { room: string; d: live.Driver }>();
function dot(id: string, x: number, y: number, key: string, draw: () => string, cls: string, label: string) { let d = dots.get(id); if (!d) { const e = document.createElement('div'); e.className = cls; d = { m: new Marker({ element: e, anchor: cls === 'pal' ? 'bottom' : 'center', subpixelPositioning: true, opacityWhenCovered: '1' }).setLngLat([x, y]).addTo(map), x, y, tx: x, ty: y, key: '' }; dots.set(id, d); } if (d.key !== key) { d.key = key; const e = d.m.getElement(); e.innerHTML = draw(); e.setAttribute('aria-label', label); } d.tx = x; d.ty = y; if (!dotRaf) dotRaf = requestAnimationFrame(glide); }
function glide() { dotRaf = 0; let more = false; for (const d of dots.values()) { const dx = d.tx - d.x, dy = d.ty - d.y, far = Math.hypot(dx, dy); if (far < 1e-6) continue; const k = far > .02 ? 1 : .035; d.x += dx * k; d.y += dy * k; d.m.setLngLat([d.x, d.y]); more = true; } if (more) dotRaf = requestAnimationFrame(glide); }
const turnAll = () => { const t = Math.round(map.getPitch() / 5) * 5, mb = map.getBearing(); for (const d of dots.values()) if (d.kind) { const y = Math.round((d.b! - mb) / 5) * 5, k = `${d.kind},${y},${t}`; if (k !== d.now) { d.now = k; const c = d.m.getElement().firstElementChild as HTMLCanvasElement; if (c) paint3d(c, d.kind, y, t, 74, 1.1); } } };
function drawPeople() {
  if (!map) return; const live0 = new Set<string>();
  for (const c of fr.circles.values()) for (const q of c.people.values()) { if (q.id === c.you || !q.share || !q.p || q.u && q.u <= Date.now()) continue; const id = 'p' + c.g.code + q.id, v = Math.round(q.p[3] / 5) * 5; live0.add(id); dot(id, q.p[0], q.p[1], `${fr.pics.has(q.f ?? '') ? q.f : ''},${q.n},${v}`, () => `${avatar(q.n, fr.pics.get(q.f ?? ''), 44)}<span>${h(q.n)}${v ? ` · ${v}` : ''}</span>`, 'pal', q.n); }
  if (map.getZoom() > 11.5) for (const [k, { d }] of drivers) { const id = 'd' + k; live0.add(id); const k2 = Object.keys(MARKS)[d[5]] ?? 'arrow'; dot(id, d[1], d[2], k2, () => '<canvas></canvas>', 'drv', 'سائق'); const q = dots.get(id)!; q.b = d[3]; q.kind = k2; } turnAll();
  for (const [k, d] of dots) if (!live0.has(k)) { d.m.remove(); dots.delete(k); }
}
live.on.drivers = (room, l) => { for (const [k, v] of drivers) if (v.room === room) drivers.delete(k); for (const d of l) drivers.set(d[0], { room, d }); drawPeople(); };
/** a page redrawn between finger down and finger up would swallow the press: wait for the finger */
let finger = false, owed = false; addEventListener('pointerdown', e => { finger = true; if (tools && ui.contains(e.target as Node)) { toolsAt = Date.now(); drawer(); } }, true); for (const k of ['pointerup', 'pointercancel'] as const) addEventListener(k, () => { finger = false; if (owed) setTimeout(() => { if (finger) return; owed = false; fr.on.change(); }, 80); }, true);
fr.on.change = () => { geo.sharing(fr.sharing().length > 0); drawPeople(); if (screen === 'over' && $('.crew', ui) && !['INPUT'].includes(document.activeElement?.tagName ?? '')) { if (finger) owed = true; else crew(crewAt); } else $('#tabs [data-t=crew]')?.classList.toggle('busy', fr.sharing().length > 0); };
fr.on.ready = () => { const m = cur; if (m?.id) setTimeout(() => { if (cur === m && !m.c.calls.has(m.id)) finish(WHY.end); }, 3000); // the line came back, but the call was over
  if (me && fr.sharing().length) ping(); else if (fr.sharing().length && !me) geo.start(onFix, () => {}); };
setInterval(() => { if (me && Date.now() - me.at < 120_000) fr.circles.forEach(c => c.pos(me!.x, me!.y, me!.h, me!.v)); }, 30000);
fr.on.joined = (c, q) => toast(`${q.n} الآن في ${c.g.name || 'المجموعة'}`);
fr.on.timeup = c => toast(`انتهت مدة مشاركة موقعك مع ${c.g.name || 'المجموعة'}`);
setInterval(() => { drawPeople(); if (screen === 'over' && $('.crew', ui) && S.groups.some(g => g.until) && document.activeElement?.tagName !== 'INPUT' && !finger) crew(crewAt); }, 30000);
fr.on.over = (c, why) => toast(why === 'locked' ? `${c.g.name || 'المجموعة'} مقفلة أمام الأعضاء الجدد` : why === 'kicked' ? `تمت إزالتك من ${c.g.name || 'المجموعة'}` : `انتهت ${c.g.name || 'المجموعة'}`);
// a friend on the same trip who was driving and has now stood still for three minutes
fr.on.moved = (c, q, n) => { if (c.g.kind !== 'trip' || !n || q.id === c.you) return; const k = c.g.code + q.id, s = quiet.get(k) ?? { since: 0, moved: false, told: false }; if (n[3] > 15) { s.moved = true; s.since = 0; s.told = false; } else if (n[3] < 4) { s.since ||= Date.now(); if (s.moved && !s.told && Date.now() - s.since > 180_000) { s.told = true; const m = `توقّف ${q.n}${me ? ` على بعد ${kmt(Math.hypot((n[0] - me.x) * .84, n[1] - me.y) * 111195)} منك` : ''}`; toast(m, ['عرض', () => { follow = false; if (track) navUI(); fly({ center: [n[0], n[1]], zoom: 15.5 }); }], 9000); if (S.voice) speak(m); } } quiet.set(k, s); };
async function packs() {
  const e = $('.packs', ui); if (!e) return; const bld = S.three && !lite(), base = (await has('tiles/base.pmtiles')) === 2 ? 0 : index.base + index.terrain;
  const near = me ? regionAt(me.x, me.y)?.id : ''; const l = await Promise.all(index.regions.map(async (r, i) => { const j = jobs.get(r.id), st = await has(`tiles/${r.id}.pmtiles`), size = r.size + (bld ? r.bsize : 0) + base; return { r, o: r.id === near ? -1 : i, h: `<div class="pk"><div class="m"><b>${r.ar}</b><small>${j ? `${mb(j.got)} من ${mb(j.all)}` : st === 2 ? 'محفوظة على هاتفك' : st === 1 ? 'تتوفر نسخة أحدث · ' + mb(size) : mb(size)}</small>${j ? `<div class="pr"><i style="width:${Math.min(100, j.got / j.all * 100)}%"></i></div>` : ''}</div>${j ? `<button class="btn" data-a="stop" data-i="${i}">إيقاف</button>` : st === 2 ? `<button class="btn" data-a="del" data-i="${i}" aria-label="حذف خريطة ${r.ar}">${icon('del')}</button>` : `<button class="btn" data-a="get" data-i="${i}">${icon('down')}${st ? 'تحديث' : 'تنزيل'}</button>`}</div>` }; }));
  if (e.isConnected) e.innerHTML = l.sort((a, b) => a.o - b.o).map(q => q.h).join('');
}
async function get(r: Region) {
  const bld = S.three && !lite(), fs = packFiles(r, bld), ac = new AbortController(), base = (await has('tiles/base.pmtiles')) === 2 ? 0 : index.base + index.terrain, j = { ac, got: 0, all: r.size + (bld ? r.bsize : 0) + base }; jobs.set(r.id, j); packs(); let t = 0;
  try { await download(fs, b => { j.got = b; if (Date.now() - t > 250) { t = Date.now(); packs(); } }, ac.signal); use.hit('pack'); toast(`تم تنزيل خريطة ${r.ar}`); }
  catch (e: any) { if (e.name !== 'AbortError') toast(e.name === 'QuotaExceededError' ? 'لا توجد مساحة كافية على الهاتف' : 'توقف التنزيل. تحقق من الاتصال ثم حاول مجددًا'); }
  jobs.delete(r.id); packs();
}

// ---------- car ----------
let area: number[] | null = null;
function initCar() {
  // the newer shell brings its own GPS and voice: a page inside a car screen has neither for certain
  const own = new URLSearchParams(location.search).get('car') === '2'; let give: ((p: any) => void) | null = null, held: any = null;
  if (own) { geo.setProvider(cb => { give = cb; if (held) cb(held); return () => { give = null; }; }); setSpeaker(t => host({ t: 'say', m: t })); }
  let list: Spot[] = []; const show = (k = '') => { const c = me ?? { x: map.getCenter().lng, y: map.getCenter().lat }; host({ t: 'hits', k, h: list.map(s => ({ n: s.n, s: s.sub ?? '', d: Math.round(apart(c, s)) })) }); };
  (window as any).Car = {
    area: (l: number, t: number, r: number, b: number) => { area = [l, t, r, b]; map.setPadding(padding()); cruise(); }, pan: (x: number, y: number) => { follow = false; map.panBy([x, y], { duration: 0 }); }, zoom: (f: number) => { const z = Math.log2(f); if (follow && (track || roaming)) zoomTo = held = Math.max(11, Math.min(19.2, map.getZoom() + z)); map.zoomTo(map.getZoom() + z, { duration: 0 }); },
    fix: (x: number, y: number, acc: number, h: number, v: number) => { const p = { x, y, acc, h: h < 0 ? null : h, v: v < 0 ? null : v }; held = p; give?.(p); }, dark: (v: boolean) => { if (carDark !== v) { carDark = v; paint(); } }, open: (t: string) => arrived(t),
    locate: eye, stop: () => stopNav(), search: async (q: string) => { const c = me ?? { x: map.getCenter().lng, y: map.getCenter().lat }; if (!q) list = [S.home && { ...S.home, n: 'المنزل', sub: S.home.n }, S.work && { ...S.work, n: 'العمل', sub: S.work.n }, ...S.saved, ...S.recent].filter(Boolean).slice(0, 6) as Spot[]; else list = (await call<Hit[]>('search', q, { x: c.x, y: c.y })).slice(0, 6).map(r => ({ n: r.n, x: r.x, y: r.y, c: cats[r.c], sub: `${CAT[cats[r.c]]} · ${kmt(r.d!)}` })); show(); },
    go: (i: number) => carGo(list[i]),
    /** the nearest places of one kind */
    near: async (c: string) => { await loading; const p = me ?? { x: map.getCenter().lng, y: map.getCenter().lat }; list = (await call<Hit[]>('results', 'أقرب ' + CAT[c], { x: p.x, y: p.y })).slice(0, 6).map(r => ({ n: r.n, x: r.x, y: r.y, c: cats[r.c], sub: r.in || r.near || '' })); show(c); },
    report: (k: string) => { reportSheet(); ($(`[data-k="${k}"]`, ui) as HTMLElement | null)?.click(); },
  };
  host({ t: 'ready' }); locate();
}

/** in the car there is one step from a place to driving there */
async function carGo(s?: Spot) { if (track) stopNav(); if (!s) return; sel = s; flag(s); await plan(false); if (routes.length) begin(); }
/** On some screens (a car's window above all) the first drawing surface is dead: everything runs and nothing shows.
 *  Look at what was really drawn; when it is nothing, a changed size makes the browser give us a new surface. */
function alive(left = 10) {
  let done = false; const again = (ms: number) => { if (!done && left > 0) { done = true; setTimeout(() => alive(left - 1), ms); } };
  map.once('render', () => {
    const c = map.getCanvas(), g = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null; if (!g || !map.style?._loaded) return again(1500); const b = new Uint8Array(4); let drawn = false;
    for (let i = 1; i < 6 && !drawn; i++) { g.readPixels(c.width * i / 6 | 0, c.height * i / 6 | 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, b); drawn = b[3] > 0; }
    if (drawn) return again(left > 7 ? 2500 : 20000); // still fine a little later?
    const e = map.getContainer(); e.style.height = e.clientHeight - 24 + 'px'; map.resize(); setTimeout(() => { e.style.height = ''; map.resize(); pad(); }, 250); again(1800);
  }); map.triggerRepaint(); setTimeout(() => again(1500), 4000);
}
// ---------- boot ----------
async function loadNear() { const p = me ?? { x: map.getCenter().lng, y: map.getCenter().lat }, r = regionAt(p.x, p.y); await graph().catch(() => {}); if (r) await graph(r).catch(() => {}); }
async function boot() {
  // an Android page can open before its window has a size: measure again until there is one
  if (!CAR) initNative(); let tries = 0; const measure = () => { fit(); if (canSize && !width0 && tries++ < 60) setTimeout(measure, 150); }; measure(); window.visualViewport?.addEventListener('resize', () => fit()); phone?.info().then(i => { micOk = !!i.mic; if (i.unit !== unit) { unit = i.unit; localStorage.setItem('darbak-unit', unit ? '1' : '0'); fit(true); } }).catch(() => {}); initTiles(); setWorkerUrl(glWorker);
  // the first start needs the network once. It may come up a moment after we do: wait for it, and carry on by ourselves
  for (let k = 0; ; k++) try { await loadIndex(); $('#first')?.remove(); break; } catch { if (k === 2) { const e = document.createElement('div'); e.id = 'first'; e.innerHTML = '<div class="sheet full"><h2>يلزم الاتصال بالإنترنت عند أول استخدام</h2><p>اتصل بالإنترنت وافتح «دربك» مجددًا، وبعدها يعمل من دونه.</p><div class="acts"><button class="btn go">حاول مجددًا</button></div></div>'; $('button', e).onclick = () => location.reload(); document.body.append(e); } await new Promise(r => { const t = setTimeout(r, Math.min(8000, 700 * 2 ** k)); addEventListener('online', () => { clearTimeout(t); setTimeout(r, 300); }, { once: true }); }); }
  live.configure((await config()).live ?? import.meta.env.VITE_LIVE_URL);
  cats = await (await fetch(new URL('cats.json', document.baseURI))).json(); await call('cats', cats); call('avoid', S.avoid);
  const m = /#p=([\d.]+),([\d.]+),?(.*)/.exec(location.hash), v = S.view ?? [44.387, 33.312, 13.6];
  const st = paint(true)!; map = new GL({ container: 'map', style: st, center: m ? [+m[2], +m[1]] : [v[0], v[1]], zoom: m ? 15.5 : v[2], pitch: S.three && !lite() ? 48 : 0, maxPitch: 70, minZoom: 5, maxZoom: 19.5, maxBounds: [[36.5, 27.6], [51, 39.2]], attributionControl: false, pixelRatio: ratio(), fadeDuration: 320, canvasContextAttributes: { antialias: !lite() } as any });
  (window as any).__map = map; (window as any).__deco = deco; (window as any).__at = () => pos && { ...pos, v: speed }; (window as any).__felt = geo.felt;
  map.on('render', pulse);
  map.setMissingStyleImageResolver(id => { if (map.hasImage(id)) return; const [k, n] = id === 'arrow' || id === 'tuft' || id === 'flow' || id === 'tip' || id === 'tipc' ? [id, ''] as const : id.startsWith('h-') ? ['haz', id.slice(2)] as const : ['cat', id.slice(2)] as const; map.addImage(id, sprite(k, n, theme.dark), { pixelRatio: 2 }); });
  // pins shrink as you zoom out (a small dot over a whole governorate) and never grow past their full size
  let size = ''; const shrink = () => { const z = map.getZoom(), k = z >= 14 ? 1 : z <= 7 ? .28 : .28 + (z - 7) / 7 * .72, v = (Math.round(k * 20) / 20).toFixed(2); if (v + (z < 12.5) === size) return; size = v + (z < 12.5); const c = map.getContainer(); c.style.setProperty('--ms', v); c.classList.toggle('far', k < .62); c.classList.toggle('high', z < 12.5); }; map.on('zoom', shrink); shrink();
  map.once('load', () => { plantAll(); redraw(); phone?.up().catch(() => {}); }); setTimeout(alive, CAR ? 1000 : 2500);
  // the data licence asks for a visible credit: plain small text, not something that looks like a warning
  const cr = document.createElement('a'); cr.className = 'credit'; cr.href = 'https://www.openstreetmap.org/copyright'; cr.target = '_blank'; cr.rel = 'noopener'; cr.dir = 'ltr'; cr.textContent = '© OpenStreetMap'; $('#map').after(cr);
  // one finger drawn well across the map lets go of us. Two fingers change the size, and a small slip changes nothing: the map stays with us
  const loose = () => { if (!follow) return; follow = false; wantLocate = false; roaming = false; document.body.dataset.roam = ''; hands(); unpin(); if (track) { if (screen === 'nav') navUI(); } else if (screen === 'home') home(); }; let grab: { x: number; y: number } | null = null;
  map.on('dragstart', (e: any) => { const t = e.originalEvent?.touches; grab = null; if (!follow) return; if (!t) return loose(); if (t.length === 1) grab = { x: t[0].clientX, y: t[0].clientY }; });
  map.on('drag', (e: any) => { const t = e.originalEvent?.touches; if (!grab || !follow || !t) return; if (t.length > 1) grab = null; else if (Math.hypot(t[0].clientX - grab.x, t[0].clientY - grab.y) > 30) { grab = null; loose(); } });
  map.on('rotate', turnAll); map.on('pitch', turnAll); map.on('rotate', showCar); map.on('pitch', showCar);
  map.on('moveend', () => { if (camera) return; relief(); drawPeople(); clearTimeout(hazT); hazT = window.setTimeout(drawHaz, 250); if (track) return; const c = map.getCenter(); S.view = [c.lng, c.lat, map.getZoom()]; save(); rooms(); });
  const tap = (p: any, ll: any, long: boolean) => { if (track) return; if (screen === 'routes') { const r = map.queryRenderedFeatures([[p.x - 12, p.y - 12], [p.x + 12, p.y + 12]], { layers: ['alt'] })[0]; if (r) { chosen = r.properties.i; showRoutes(false); } return; }
    const f = map.queryRenderedFeatures([[p.x - 8, p.y - 8], [p.x + 8, p.y + 8]], { layers: ['ppl', 'poi', 'hood', 'town', 'village'].filter(l => map.getLayer(l)) })[0]; if (f && !long) { const g = (f.geometry as any).coordinates; return pick({ n: f.properties.n, x: g[0], y: g[1], c: f.properties.c ?? 'area' }); } if (long) pick({ n: 'مكان على الخريطة', x: ll.lng, y: ll.lat }); else if (screen === 'place') home(); };
  map.on('click', e => tap(e.point, e.lngLat, false)); map.on('contextmenu', e => tap(e.point, e.lngLat, true));
  let hold = 0; map.on('touchstart', e => { clearTimeout(hold); if (e.points.length === 1) hold = window.setTimeout(() => tap(e.point, e.lngLat, true), 550); }); for (const k of ['touchmove', 'touchend', 'touchcancel', 'movestart'] as const) map.on(k, () => { if (!camera) clearTimeout(hold); }); let z0 = 0, p0 = 0; const touch = (v: boolean) => () => { const was = (map as any).__touching, z = map.getZoom(), p = map.getPitch(); (map as any).__touching = v; if (v) { hands(); if (!was) { z0 = z; p0 = p; } } else if (was && follow && (track || roaming)) { if (Math.abs(z - z0) > .07) zoomTo = held = z; if (Math.abs(p - p0) > 4) tilt = p; } unpin(); }; for (const k of ['zoomstart', 'rotatestart', 'pitchstart'] as const) map.on(k, (e: any) => { if (e.originalEvent) touch(true)(); }); for (const k of ['zoomend', 'rotateend', 'pitchend'] as const) map.on(k, (e: any) => { if (e.originalEvent || (map as any).__touching && !camera) touch(false)(); });
  backKey(); home(); acc.pull().then(() => { remark(); fr.sync(); if (!$('#tabs').hidden) tabs($('#tabs [aria-current]').dataset.t as Tab); }); fr.sync(); const inv = /#g=([A-Za-z0-9]{8})/.exec(location.hash); if (inv) { history.replaceState(history.state, '', location.pathname); ask2(inv[1]); } addEventListener('hashchange', () => { const q = /#g=([A-Za-z0-9]{8})/.exec(location.hash); if (q) { history.replaceState(history.state, '', location.pathname); ask2(q[1]); } });
  if (m) pick({ n: decodeURIComponent(m[3] || '') || 'مكان على الخريطة', x: +m[2], y: +m[1] });
  loading = (async () => { const c = map.getCenter(); await allPlaces(c.lng, c.lat); })(); rooms(); drawAds(); greet(); setInterval(greet, 300_000); document.addEventListener('visibilitychange', greet); map.on('move', liftAds); ppl.start(showPeople).then(() => { checkMine(); peekQueue(); setInterval(() => { if (!document.hidden) ppl.refresh().then(c => c && showPeople()); }, 1800000); }); loading.then(drawHaz).then(loadNear).then(sweep).catch(() => {});
  if (CAR) return initCar();
  const Q = new URLSearchParams(location.search), sent = [Q.get('text'), Q.get('url')].filter(Boolean).join('\n') || Q.get('title'); if (sent) { history.replaceState(history.state, '', location.pathname); arrived(sent); } handed(arrived);
  followSite(() => !track && !cur && !inc && screen === 'home' && !fr.sharing().length, (m, a, f) => toast(m, [a, f], 12000));
  if ((await navigator.permissions?.query({ name: 'geolocation' as any }).catch(() => null))?.state === 'granted' && !m) locate();
  setInterval(() => { if (!document.hidden) { if (!track) paint(); else if (speedOf.size || typical.size || reports.size) reroute('live'); drawHaz(); rooms(); } }, 180000); setInterval(liveTag, 10000); addEventListener('offline', liveTag); addEventListener('resize', () => { fit(); pad(); }); phone?.addListener('act', o => { if (o.a === 'hangup') hangUp(); if (o.a === 'decline') decline(); if (o.a === 'stop' && track) stopNav(); });
  // the trip was cut short (the phone closed us, or ran out of memory): offer to go on
  const g = S.going; if (g && Date.now() - g.at < 45 * 60_000) toast(`هل تتابع الرحلة إلى ${g.to.n}؟`, ['متابعة', async () => { sel = g.to; stops = g.stops; stopMarks(); flag(g.to); await plan(g.foot); if (routes.length && screen === 'routes') begin(); }], 15000); else if (g) { delete S.going; save(); }
  if ('serviceWorker' in navigator && import.meta.env.PROD && !(window as any).Capacitor?.isNativePlatform?.()) { const r = await navigator.serviceWorker.register('./sw.js'); let had = !!navigator.serviceWorker.controller; const born = Date.now(); navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !track && !cur && !inc && Date.now() - born < 20000 && screen === 'home') return location.reload(); /* just opened: switch to the new version by itself */ if (had && !track) toast('تتوفر نسخة أحدث', ['فتحها', () => location.reload()], 12000); had = true; }); setInterval(() => r.update().catch(() => {}), 1800000); }
}
boot();
