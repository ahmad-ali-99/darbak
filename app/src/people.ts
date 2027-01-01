/** Places people added, after review. Kept on the phone, so they work offline too; only changes are fetched. */
import { base } from './live';
import { post, mine as me } from './account';
import { S, save } from './store';
export interface Place { id: string; kind: 'add' | 'fix' | 'gone'; n: string; c: string; x: number; y: number; ph: string; ar: string; was: string; wx: number; wy: number }
export interface Waiting extends Place { note: string; at: number; v: number }
let rev = 0, list: Place[] = []; const BOX = 'darbak-people', KEY = '/people.json';
/** a later correction replaces the entry it speaks of, also when that entry came from people */
export const all = () => list.filter(p => !list.some(o => o !== p && o.kind !== 'add' && o.was === p.n && Math.hypot((o.wx - p.x) * .84, o.wy - p.y) * 111195 < 120));
export async function start(show: () => void) { try { const r = await (await caches.open(BOX)).match(KEY); if (r) { const j = await r.json(); rev = j.rev; list = j.list; if (list.length) show(); } } catch { /* first time */ } if (await refresh()) show(); }
/** true when something changed */
export async function refresh(): Promise<boolean> {
  if (!base() || !navigator.onLine) return false;
  try { const j = await (await fetch(`${base()}/places?since=${rev}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) })).json(); if (!j.add.length && !j.del.length) return false; const out = new Set<string>([...j.del, ...j.add.map((p: Place) => p.id)]); list = [...list.filter(p => !out.has(p.id)), ...j.add]; rev = j.rev; await (await caches.open(BOX)).put(KEY, new Response(JSON.stringify({ rev, list }))); return true; } catch { return false; }
}
export async function suggest(p: object): Promise<string> { return (await post('suggest', p)).id; }
/** what became of my suggestions: returns the ones published since the last look */
export async function news() { const w = S.sug.filter(s => s.st === 0); if (!w.length) return []; const r = await post('mine', { ids: w.map(s => s.id) }), up = w.filter(s => r[s.id] && r[s.id] !== 0); for (const s of up) s.st = r[s.id]; if (up.length) save(); return up.filter(s => s.st === 1); }
/** reviewers only; anyone else gets null */
export async function queue(): Promise<{ n: number; l: Waiting[] } | null> { if (!me) return null; try { return await post('queue', { u: me.u, token: me.token }); } catch (e: any) { if (e.code === 'no') return null; throw e; } }
export const decide = (id: string, st: 0 | 1 | 2, e?: object) => post('decide', { u: me?.u, token: me?.token, id, st, e });
export const kill = (room: string, id: string) => post('erase', { u: me?.u, token: me?.token, room, id });
