export interface Fix { x: number; y: number; acc: number; h: number; v: number; at: number }
type Cb = (f: Fix) => void; let last: Fix | null = null; const subs = new Set<Cb>(); let id: number | null = null;
export const current = () => last;
/** native shells replace this with their own provider */
export let provider: ((cb: (p: { x: number; y: number; acc: number; h: number | null; v: number | null }) => void, err: (denied: boolean) => void, mode: 'plain' | 'nav' | 'share') => () => void) | null = null;
export const setProvider = (p: typeof provider) => { provider = p; }; let stop: (() => void) | null = null, navMode = false, shareMode = false; const mode = () => navMode ? 'nav' as const : shareMode ? 'share' as const : 'plain' as const;
const rad = Math.PI / 180, dist = (a: Fix, b: { x: number; y: number }) => Math.hypot((b.x - a.x) * Math.cos(a.y * rad), b.y - a.y) * 111195;
let anchor: Fix | null = null;
let rest: { x: number; y: number } | null = null, vari = -1, odd = 0, hist: { x: number; y: number; at: number }[] = [];
/** speed from several seconds of fixes, for phones that report none: noise averages out, real movement does not */
function pace(p: { x: number; y: number }, acc: number, now: number) {
  hist = [...hist.filter(q => now - q.at < 6500), { x: p.x, y: p.y, at: now }]; if (hist.length < 3) return 0; const n = Math.max(1, hist.length >> 1), avg = (l: typeof hist) => ({ x: l.reduce((a, q) => a + q.x, 0) / l.length, y: l.reduce((a, q) => a + q.y, 0) / l.length, at: l.reduce((a, q) => a + q.at, 0) / l.length });
  const a = avg(hist.slice(0, n)), b = avg(hist.slice(-n)), d = Math.hypot((b.x - a.x) * Math.cos(a.y * rad), b.y - a.y) * 111195; return d < acc * .75 ? 0 : d / Math.max(.5, (b.at - a.at) / 1000);
}
/** Kalman filter on position: trusts a precise fix, leans on motion when the signal is weak, and holds still when parked. */
function push(p: { x: number; y: number; acc: number; h: number | null; v: number | null }) {
  const now = Date.now(), acc = Math.max(3, p.acc || 30); let v = p.v ?? -1, h = p.h ?? -1; if (Number.isNaN(h)) h = -1; if (Number.isNaN(v)) v = -1;
  let { x, y } = p; const slow = pace(p, acc, now);
  // cell-tower fixes and impossible leaps are ignored; if they keep coming (out of a tunnel), start afresh from there
  let fresh = !last || now - last.at > 20000; if (last && !fresh) { const d = dist(last, p); if (acc > 80 && last.acc < 40 || d / Math.max(.05, (now - last.at) / 1000) > 75 && d > 60) { if (++odd < 4) { last.at = now; return; } fresh = true; } else odd = 0; }
  if (last && !fresh) {
    const dt = Math.max(.05, (now - last.at) / 1000), d = dist(last, p);
    if (v < 0) v = slow;
const parked = v < .8 && slow === 0 && d < Math.max(20, acc * 2);
    if (parked) { // standing still: average quietly in the background and leave the arrow exactly where it is
      rest = rest ? { x: rest.x + (p.x - rest.x) * .15, y: rest.y + (p.y - rest.y) * .15 } : { x: p.x, y: p.y };
      if (dist(last, rest) < Math.max(10, acc * .9)) { last = { ...last, acc, v: 0, at: now }; subs.forEach(f => f(last!)); return; }
      x = rest.x; y = rest.y; rest = null; vari = acc * acc / 4;
    } else { rest = null; const q = Math.max(2, v * .6); vari += dt * q * q; const k = vari / (vari + acc * acc); x = last.x + (p.x - last.x) * k; y = last.y + (p.y - last.y) * k; vari *= 1 - k; }
  } else { vari = acc * acc; odd = 0; hist = []; anchor = null; if (v < 0) v = 0; }
  const c = { x, y };
  // phones report nonsense headings when parked: derive one from real movement instead
  if (h < 0 || v < 1.2) { if (anchor && dist(anchor, c) > Math.max(10, Math.min(acc, 25))) h = (Math.atan2((x - anchor.x) * Math.cos(y * rad), y - anchor.y) / rad + 360) % 360; else h = last?.h ?? -1; }
  last = { x, y, acc, h, v, at: now }; if (!anchor || dist(anchor, c) > Math.max(10, Math.min(acc, 25))) anchor = last; subs.forEach(f => f(last!));
}
let onErr: (denied: boolean) => void = () => {};
function begin() {
  stop?.(); stop = null; if (provider) { stop = provider(push, d => onErr(d), mode()); return; }
  id = navigator.geolocation.watchPosition(p => push({ x: p.coords.longitude, y: p.coords.latitude, acc: p.coords.accuracy, h: p.coords.heading, v: p.coords.speed }), e => { if (e.code === 1) { end(); onErr(true); } else onErr(false); }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
  stop = () => { if (id !== null) navigator.geolocation.clearWatch(id); id = null; };
}
const end = () => { stop?.(); stop = null; };
export function start(cb: Cb, err: typeof onErr) { onErr = err; subs.add(cb); if (!stop) begin(); }
export function navigating(v: boolean) { if (v === navMode) return; navMode = v; if (stop && provider) begin(); }
/** keep positions coming with the screen off while a group is watching (Android app only) */
export function sharing(v: boolean) { if (v === shareMode) return; shareMode = v; if (stop && provider && !navMode) begin(); }
