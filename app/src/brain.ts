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
export async function allPlaces(x: number, y: number) { for (const r of [...index.regions].sort((a, b) => Math.hypot(a.c[0] - x, a.c[1] - y) - Math.hypot(b.c[0] - x, b.c[1] - y))) await places(r).catch(() => {}); }
export async function route(o: number[], d: number[], heading = -1, alts = 2): Promise<Route[]> {
  const rs = new Set([regionAt(o[0], o[1]), regionAt(d[0], d[1])]); if (rs.has(undefined)) throw new Error('outside');
  await graph(); await Promise.all([...rs].map(r => graph(r!)));
  try { return await call('route', o, d, heading, alts); }
  catch (e: any) { // a village road may only connect through a neighbouring governorate
    if (e.message !== 'noroute') throw e;
    const near = index.regions.filter(r => [o, d].some(p => p[0] > r.box[0] - .1 && p[0] < r.box[2] + .1 && p[1] > r.box[1] - .1 && p[1] < r.box[3] + .1));
    await Promise.all(near.map(r => graph(r))); return call('route', o, d, heading, alts);
  }
}
