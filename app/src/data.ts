/** All map data access. One rule: look on the phone first, then the network. */
import { addProtocol } from 'maplibre-gl';
import { PMTiles, type Source, type RangeResponse } from 'pmtiles';
/** the website; the Android app keeps itself equal to it */
export const SITE = 'https://ahmad-ali-99.github.io/darbak/';
export const DATA: string = new URL((import.meta.env.VITE_DATA_URL as string) || 'data/', location.origin === 'https://localhost' ? SITE : document.baseURI).href;
export interface Region { id: string; i: number; ar: string; box: number[]; c: number[]; size: number; bsize: number }
export interface Index { v: string; date: string; regions: Region[]; own: Record<string, number[][]>; base: number; terrain: number }
export let index: Index;
const CACHE = 'darbak-maps';
export const url = (f: string) => DATA + f + '?v=' + index.v;
// Tiles are kept under a version-less key: an older downloaded map must keep working offline after a data release.
const key = (f: string) => f.endsWith('.pmtiles') ? DATA + f : url(f);
const own = new Map<number, number>();
export async function loadIndex() {
  const c = await caches.open(CACHE).catch(() => null), u = DATA + 'index.json';
  const net = fetch(u, { cache: 'no-cache' }).then(async r => { if (!r.ok) throw new Error('index ' + r.status); await c?.put(u, r.clone()); return r.json(); });
  net.catch(() => {}); // handled below; avoids an unhandled rejection while the cache is read
  const old = await c?.match(u);
  // offline or slow network: start from the copy on the phone
  if (old) { const saved: Index = await old.json(); index = await Promise.race([net.catch(() => saved), new Promise<Index>(r => setTimeout(r, 2500, saved))]); } else index = await net;
  net.catch(() => {});
  for (const [y, row] of Object.entries(index.own)) for (const [x, r] of row) own.set(x * 4096 + +y, r);
  return index;
}
/** settings that can change without a new app build (address of the live server) */
export async function config(): Promise<{ live?: string }> {
  const u = DATA + 'config.json', c = await caches.open(CACHE).catch(() => null);
  try { const r = await fetch(u, { cache: 'no-cache', signal: AbortSignal.timeout(4000) }); if (!r.ok) throw 0; await c?.put(u, r.clone()); return await r.json(); } catch { return (await c?.match(u))?.json() ?? {}; }
}
export const regionName = (i: number) => index.regions.find(r => r.i === i);
export function regionAt(lon: number, lat: number): Region | undefined {
  const n = 4096, x = Math.floor((lon + 180) / 360 * n), y = Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n);
  return regionName(own.get(x * 4096 + y) ?? -1);
}
class Blobbed implements Source {
  private blob?: Promise<Blob | null>;
  constructor(private f: string) {}
  getKey() { return url(this.f); }
  reset() { this.blob = undefined; }
  async getBytes(off: number, len: number, signal?: AbortSignal): Promise<RangeResponse> {
    this.blob ??= caches.open(CACHE).then(c => c.match(key(this.f))).then(r => r ? r.blob() : null).catch(() => null);
    const b = await this.blob;
    if (b) return { data: await b.slice(off, off + len).arrayBuffer() };
    const r = await fetch(url(this.f), { signal, headers: { Range: `bytes=${off}-${off + len - 1}` } });
    if (r.status === 206) return { data: await r.arrayBuffer() };
    if (r.ok) { const a = await r.arrayBuffer(); return { data: a.slice(off, off + len) }; }
    throw new Error('tiles ' + r.status);
  }
}
const files = new Map<string, { s: Blobbed; p: PMTiles }>();
function open(f: string) { let e = files.get(f); if (!e) { const s = new Blobbed(f); files.set(f, e = { s, p: new PMTiles(s) }); } return e.p; }
/** one tile of the map: v streets and land, b buildings, t heights */
export async function tile(k: string, Z: number, X: number, Y: number, signal?: AbortSignal): Promise<ArrayBuffer | null> {
  let f: string;
  if (k === 't') f = 'terrain.pmtiles';
  else if (Z < 12) f = 'tiles/base.pmtiles';
  else { const s = Z - 12, r = regionName(own.get((X >> s) * 4096 + (Y >> s)) ?? -1); if (!r) return null; f = `tiles/${r.id}${k === 'b' ? '-b' : ''}.pmtiles`; }
  const t = await open(f).getZxy(Z, X, Y, signal).catch(e => { if (String(e?.message).includes('404')) return undefined; throw e; }); return t?.data ?? null;
}
export function initTiles() { addProtocol('dk', async (req, ac) => { const [k, z, x, y] = req.url.slice(5).split('/'); return { data: await tile(k, +z, +x, +y, ac.signal) as any }; }); }
/** Small files (roads, search): kept automatically after first use. */
export async function blob(f: string): Promise<ArrayBuffer> {
  const c = await caches.open(CACHE).catch(() => null), u = url(f); let r = await c?.match(u);
  if (!r) { r = await fetch(u); if (!r.ok) throw new Error(f + ' ' + r.status); await c?.put(u, r.clone()).catch(() => {}); }
  const b = await r.arrayBuffer(), h = new Uint8Array(b, 0, 2);
  return h[0] === 0x1f && h[1] === 0x8b ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b;
}
export const packFiles = (r: Region, bld: boolean) => ['tiles/base.pmtiles', 'terrain.pmtiles', `tiles/${r.id}.pmtiles`, ...(bld ? [`tiles/${r.id}-b.pmtiles`] : []), 'graph/base.bin', `graph/${r.id}.bin`, `search/${r.id}.bin`, `hazard/${r.id}.bin`];
/** 0 = not on the phone, 1 = older version, 2 = current */
export async function has(f: string) { const r = await (await caches.open(CACHE)).match(key(f)); return !r ? 0 : (r.headers.get('x-v') ?? index.v) === index.v ? 2 : 1; }
export async function download(fs: string[], on: (bytes: number) => void, signal: AbortSignal) {
  const c = await caches.open(CACHE); await navigator.storage?.persist?.().catch(() => false); let done = 0;
  for (const f of fs) {
    if (await has(f) === 2) continue;
    const r = await fetch(url(f), { signal }); if (!r.ok || !r.body) throw new Error(f + ' ' + r.status);
    const want = +(r.headers.get('content-length') || 0); let got = 0;
    const s = r.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(ch, k) { got += ch.length; done += ch.length; on(done); k.enqueue(ch); } }));
    const b = await new Response(s).blob(); if (want && !r.headers.get('content-encoding') && got !== want) throw new Error('incomplete');
    await c.put(key(f), new Response(b, { headers: { 'x-v': index.v } })); files.get(f)?.s.reset(); files.delete(f);
  }
}
export async function drop(r: Region) { const c = await caches.open(CACHE); for (const f of [`tiles/${r.id}.pmtiles`, `tiles/${r.id}-b.pmtiles`]) { await c.delete(key(f)); files.delete(f); } }
/** After a data release: refetch the small files we already use, then remove their old versions. */
export async function sweep() {
  const c = await caches.open(CACHE);
  for (const q of await c.keys()) if (q.url.includes('?v=') && !q.url.endsWith('?v=' + index.v)) {
    try { await blob(q.url.slice(DATA.length).split('?')[0]); await c.delete(q); } catch { return; }
  }
}
