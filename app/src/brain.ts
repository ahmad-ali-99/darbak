import type { Hit } from './worker';
import { blob, index, regionAt, type Region } from './data';
export type { Hit };
export interface Step { k: string; p: number; d: number; x: number; n: string }
export interface Route { t: number; free: number; d: number; g: number[]; e: [number, number, number, number][]; s: Step[] }
const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), wait = new Map<number, [(v: any) => void, (e: any) => void]>(); let n = 0;
w.onmessage = e => { const { id, r, e: err } = e.data, p = wait.get(id); wait.delete(id); if (p) err ? p[1](new Error(err)) : p[0](r); };
export const call = <T = any>(m: string, ...a: any[]): Promise<T> => new Promise((s, j) => { wait.set(++n, [s, j]); w.postMessage({ id: n, m, a }); });
const once = new Map<string, Promise<any>>();
const lazy = (k: string, f: () => Promise<any>) => { let p = once.get(k); if (!p) { p = f(); once.set(k, p); p.catch(() => once.delete(k)); } return p; };
export const graph = (r?: Region) => lazy('g' + (r?.i ?? 0), async () => call('graph', r?.i ?? 0, await blob(`graph/${r?.id ?? 'base'}.bin`)));
export const places = (r: Region) => lazy('s' + r.i, async () => call('rows', r.i, await blob(`search/${r.id}.bin`)));
/** nearest governorates first, so results appear before the whole country is loaded */
export async function allPlaces(x: number, y: number) { for (const r of [...index.regions].sort((a, b) => Math.hypot(a.c[0] - x, a.c[1] - y) - Math.hypot(b.c[0] - x, b.c[1] - y))) { await places(r).catch(() => {}); await hazards(r).catch(() => {}); } }
async function leg(o: number[], d: number[], heading = -1, alts = 2, foot = false): Promise<Route[]> {
  const rs = new Set([regionAt(o[0], o[1]), regionAt(d[0], d[1])]); if (rs.has(undefined)) throw new Error('outside');
  await graph(); await Promise.all([...rs].map(r => graph(r!)));
  try { return await call('route', o, d, heading, alts, foot); }
  catch (e: any) { // a village road may only connect through a neighbouring governorate
    if (e.message !== 'noroute') throw e;
    const near = index.regions.filter(r => [o, d].some(p => p[0] > r.box[0] - .1 && p[0] < r.box[2] + .1 && p[1] > r.box[1] - .1 && p[1] < r.box[3] + .1));
    await Promise.all(near.map(r => graph(r))); return call('route', o, d, heading, alts, foot);
  }
}
/** through any number of stops: legs are joined into one route, with a 'stop' step at each */
export async function route(o: number[], d: number[], heading = -1, alts = 2, stops: { x: number; y: number; n: string }[] = [], foot = false): Promise<Route[]> {
  if (!stops.length) return leg(o, d, heading, alts, foot);
  const pts = [o, ...stops.map(s => [s.x, s.y]), d]; let out: Route | null = null;
  for (let i = 1; i < pts.length; i++) {
    const [r] = await leg(pts[i - 1], pts[i], i === 1 ? heading : -1, 0, foot); if (!out) { out = r; continue; }
    const base = out.g.length / 2, last = out.s[out.s.length - 1]; out.s[out.s.length - 1] = { ...last, k: 'stop', n: stops[i - 2].n, d: r.s[0].d };
    out.g.push(...r.g); out.e.push(...r.e.map(e => [e[0], e[1] + base, e[2], e[3]] as Route['e'][0])); out.s.push(...r.s.slice(1).map(q => ({ ...q, p: q.p + base }))); out.t += r.t; out.free += r.free; out.d += r.d;
  }
  return [out!];
}
export const hazards = (r: Region) => lazy('h' + r.i, async () => { await call('hazards', r.i, await blob(`hazard/${r.id}.bin`)); await blob(`hazard/${r.id}-s.bin`).then(b => call('hazards', r.i, b)).catch(() => { /* maps of an earlier build */ }); });
