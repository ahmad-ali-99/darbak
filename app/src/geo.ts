import { Motion, type Pose, type Raw } from './motion';
import { facing, listen, sense } from './sensors';
export interface Fix { x: number; y: number; acc: number; h: number; v: number; at: number }
type Cb = (f: Fix) => void; let last: Fix | null = null; const subs = new Set<Cb>(); let id: number | null = null;
export const current = () => last;
/** native shells replace this with their own provider */
export let provider: ((cb: (p: Raw) => void, err: (denied: boolean) => void, mode: 'plain' | 'nav' | 'share') => () => void) | null = null;
export const setProvider = (p: typeof provider) => { provider = p; }; let stop: (() => void) | null = null, navMode = false, shareMode = false; const mode = () => navMode ? 'nav' as const : shareMode ? 'share' as const : 'plain' as const;
/** the filter itself is in motion.ts; here the phone's reports are given their true time and passed on */
const m = new Motion(); m.sense = sense; let walking = () => false, skew = Infinity, foggy = 0;
/** on foot nobody turns or brakes like a car */
export const onFoot = (f: () => boolean) => { walking = f; };
/** the moment the satellites really measured it. A phone whose clock is wrong is judged by its quickest delivery */
const when = (t: number | null | undefined, now: number) => { if (!t) return now - 200; const d = now - t; if (d >= 0 && d <= 1500) return t; skew = Math.min(skew + 2, d); return now - 200 - Math.min(1300, Math.max(0, d - skew)); };
function push(p: Raw) {
  const now = heard = Date.now(), t = when(p.t, now); patience = 20_000; foggy = (p.acc || 0) > 900 ? foggy + 1 : 0; if (foggy === 3) onFog(); if (!m.fix(p, t, walking())) { if (last) last.at = t; return; }
  const q = m.pose(t), f = facing(); last = { x: q.x, y: q.y, acc: m.acc, h: f >= 0 && q.v < .7 && (q.h < 0 || walking()) ? f : q.h, v: q.v, at: t }; subs.forEach(g => g(last!));
}
/** this very moment: carried on from the last fix with its speed, its slowing down and the turn the phone feels. far: seconds without news */
export const pose = (far?: number): Pose | null => m.on ? m.pose(Date.now(), far) : null;
/** turns are felt as they happen, not once a second */
export const felt = () => !!sense.best;
/** the phone gives us only the neighbourhood, not the place: the person allowed "approximate" */
let onFog: () => void = () => {}; export const fog = (f: () => void) => { onFog = f; };
/** the phone's location service can restart under us. When places stop coming they are asked for again, each time more patiently */
let heard = 0, patience = 20_000; setInterval(() => { if (!stop || !heard || mode() === 'share' || document.hidden && !navMode || Date.now() - heard < patience) return; heard = Date.now(); patience = Math.min(300_000, patience * 3); begin(); }, 4000);
let onErr: (denied: boolean) => void = () => {};
function begin() {
  stop?.(); stop = null; if (provider) { stop = provider(push, d => onErr(d), mode()); return; }
  id = navigator.geolocation.watchPosition(p => push({ x: p.coords.longitude, y: p.coords.latitude, acc: p.coords.accuracy, h: p.coords.heading, v: p.coords.speed, t: p.timestamp }), e => { if (e.code === 1) { end(); onErr(true); } else onErr(false); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  stop = () => { if (id !== null) navigator.geolocation.clearWatch(id); id = null; };
}
const end = () => { stop?.(); stop = null; };
export function start(cb: Cb, err: typeof onErr) { onErr = err; subs.add(cb); listen(); if (!stop) begin(); }
export function navigating(v: boolean) { if (v === navMode) return; navMode = v; if (stop && provider) begin(); }
/** keep positions coming with the screen off while a group is watching (Android app only) */
export function sharing(v: boolean) { if (v === shareMode) return; shareMode = v; if (stop && provider && !navMode) begin(); }
