/** How the app is used: counters under a random number this phone made for itself, with no name and no position. Can be switched off.
 *  The same call brings the adverts of this governorate. */
import { post, mine } from './account';
import { S } from './store';
import { native } from './native';
export interface Ad { id: string; b: boolean; near: boolean; t: string; s: string; col: string; logo: string; ph: string; url: string; x: number; y: number; r: number; from: number; to: number; poly: [number, number][]; h: number; m?: string; /** kind of business */ k?: string }
interface Box { id: string; at: number; ev: Record<string, number>; ad: Record<string, number[]>; /** advert -> day it was last counted as seen */ saw: Record<string, number>; k: string; ads: Ad[] }
const KEY = 'darbak-use', B: Box = { id: '', at: 0, ev: {}, ad: {}, saw: {}, k: '', ads: [], ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }, keep = () => { try { localStorage.setItem(KEY, JSON.stringify(B)); } catch { /* private mode */ } };
const day = () => Math.floor((Date.now() + 3 * 3600_000) / 86400_000);
export const hit = (k: string, n = 1) => { if (S.use) { B.ev[k] = (B.ev[k] ?? 0) + n; keep(); } };
/** i: 0 shown (once a day), 1 opened, 2 asked for directions or a call */
export function adHit(id: string, i: 0 | 1 | 2) { if (!i && B.saw[id] === day()) return; if (!i) B.saw[id] = day(); if (S.use) { const a = B.ad[id] ??= [0, 0, 0]; a[i]++; } keep(); }
export const ads = () => { const n = Date.now(); return B.ads.filter(a => a.from <= n && a.to > n); };
const where = () => native ? 'android' : !matchMedia('(display-mode: standalone)').matches && !(navigator as any).standalone ? 'site' : /iPhone|iPad|Mac/.test(navigator.userAgent) ? 'ios' : 'web';
let busy = false, last = 0;
/** at most every half hour, or when the governorate changes */
export async function hello(g: string, show: () => void) {
  const now = Date.now(), moved = !!g && B.k.split('/')[1] !== g; if (busy || !navigator.onLine || (now - B.at < 1800_000 && !moved) || now - last < 20_000) return; busy = true; last = now;
  const ev = B.ev, ad = B.ad; if (S.use) { if (!B.id) B.id = [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join(''); if (now - B.at > 1800_000) ev.open = (ev.open ?? 0) + 1; }
  try { const km = ev.km === undefined ? {} : { km: Math.round(ev.km) }, r = await post('hello', { g, k: B.k, ...(S.use ? { id: B.id, p: where(), acc: !!mine, ev: { ...ev, ...km }, ad } : {}) }); B.at = now; B.ev = {}; B.ad = {}; B.k = r.k; if (r.ads) { B.ads = r.ads; for (const k of Object.keys(B.saw)) if (B.saw[k] < day() - 2) delete B.saw[k]; show(); } } catch { if (ev.open) ev.open--; } finally { busy = false; keep(); }
}
/** switched off: the number is forgotten, a later one is a new number */
export function forget() { B.id = ''; B.ev = {}; B.ad = {}; keep(); }
