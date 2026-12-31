export interface Fix { x: number; y: number; acc: number; h: number; v: number; at: number }
type Cb = (f: Fix) => void; let last: Fix | null = null; const subs = new Set<Cb>(); let id: number | null = null;
export const current = () => last;
/** native shells replace this with their own provider */
export let provider: ((cb: (p: { x: number; y: number; acc: number; h: number | null; v: number | null }) => void, err: (denied: boolean) => void, nav: boolean) => () => void) | null = null;
export const setProvider = (p: typeof provider) => { provider = p; }; let stop: (() => void) | null = null, navMode = false;
const rad = Math.PI / 180, dist = (a: Fix, b: { x: number; y: number }) => Math.hypot((b.x - a.x) * Math.cos(a.y * rad), b.y - a.y) * 111195;
let anchor: Fix | null = null;
function push(p: { x: number; y: number; acc: number; h: number | null; v: number | null }) {
  const now = Date.now(); let v = p.v ?? -1, h = p.h ?? -1; if (Number.isNaN(h)) h = -1;
  if (last) { const dt = (now - last.at) / 1000, d = dist(last, p); if (v < 0 && dt > .2) v = d < Math.max(3, p.acc * .3) ? 0 : d / dt; }
  // phones report nonsense headings when parked: derive one from real movement instead
  if (h < 0 || v < 1.2) { if (anchor && dist(anchor, p) > Math.max(8, Math.min(p.acc, 25))) { h = (Math.atan2((p.x - anchor.x) * Math.cos(p.y * rad), p.y - anchor.y) / rad + 360) % 360; } else h = last?.h ?? -1; }
  last = { x: p.x, y: p.y, acc: p.acc, h, v: Math.max(0, v), at: now }; if (!anchor || dist(anchor, p) > Math.max(8, Math.min(p.acc, 25))) anchor = last; subs.forEach(f => f(last!));
}
let onErr: (denied: boolean) => void = () => {};
function begin() {
  stop?.(); stop = null; if (provider) { stop = provider(push, d => onErr(d), navMode); return; }
  id = navigator.geolocation.watchPosition(p => push({ x: p.coords.longitude, y: p.coords.latitude, acc: p.coords.accuracy, h: p.coords.heading, v: p.coords.speed }), e => { if (e.code === 1) { end(); onErr(true); } else onErr(false); }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
  stop = () => { if (id !== null) navigator.geolocation.clearWatch(id); id = null; };
}
const end = () => { stop?.(); stop = null; };
export function start(cb: Cb, err: typeof onErr) { onErr = err; subs.add(cb); if (!stop) begin(); }
export function navigating(v: boolean) { if (v === navMode) return; navMode = v; if (stop && provider) begin(); }
