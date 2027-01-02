import { DurableObject } from 'cloudflare:workers';
import { Account, api, Group, Places, places, type PeopleEnv } from './people';
import { Desk } from './desk';
export { Account, Desk, Group, Places };
import { check, Limit, nowhere, slot, Speeds, Usual, TTL, twin, vote, type Report } from './logic';
interface Env extends PeopleEnv { ROOM: DurableObjectNamespace<Room>; ORIGINS?: string; /** shorter timers, for tests only */ TICK_MS?: string; KEEP_MS?: string; /** how often one address may call in a minute; CODES is for anything that could be guessed */ CALLS?: RateLimit; CODES?: RateLimit }
const ROOMS = /^IQ-(BG|BA|NI|AR|SU|DA|KI|AN|SD|DI|BB|KA|NA|QA|WA|DQ|MA|MU|HA)$/;
const SAFE: Record<string, string> = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Strict-Transport-Security': 'max-age=31536000', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" };
const calm = async (l: RateLimit | undefined, key: string) => !l || (await l.limit({ key })).success, slow = () => new Response('{"error":"wait"}', { status: 429, headers: { ...SAFE, 'content-type': 'application/json', 'Retry-After': '60' } });
export default {
  async fetch(req: Request, env: Env) {
    const from = req.headers.get('CF-Connecting-IP') ?? '';
    const u = new URL(req.url), m = /^\/live\/([A-Z-]+)$/.exec(u.pathname), o = req.headers.get('Origin') ?? '', ok = (env.ORIGINS ?? '').split(',').filter(Boolean), good = !ok.length || ok.includes(o);
    if (u.pathname === '/health') return new Response('ok');
    if (u.pathname === '/places' && req.method === 'GET') return !await calm(env.CALLS, from) ? slow() : Response.json(await places(env).since(Math.max(0, Number(u.searchParams.get('since')) || 0)), { headers: { ...SAFE, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=60' } }); const a = /^\/api\/([a-z]{3,10})$/.exec(u.pathname), g = /^\/group\/([A-Z2-9]{8})$/.exec(u.pathname);
    if (a) {
      const cors: Record<string, string> = good && o ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Max-Age': '86400', Vary: 'Origin' } : {};
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors }); if (req.method !== 'POST' || !good) return new Response('forbidden', { status: 403 });
      // refuse before reading: nothing we accept is bigger
      const size = Number(req.headers.get('Content-Length') ?? NaN), r = !await calm(env.CALLS, from) ? slow() : !(size <= 100_000) ? new Response('{"error":"big"}', { status: 413, headers: { 'content-type': 'application/json' } }) : await api(a[1], req, env), h = new Headers(r.headers); for (const [k, v] of Object.entries({ ...SAFE, ...cors })) h.set(k, v); h.set('Cache-Control', 'no-store'); return new Response(r.body, { status: r.status, headers: h });
    }
    if (!g && (!m || !ROOMS.test(m[1]))) return new Response('not found', { status: 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 }); if (!good) return new Response('forbidden', { status: 403 });
    if (!await calm(g ? env.CODES : env.CALLS, from)) return slow(); if (g) return env.GROUP.getByName(g[1]).fetch(req);
    // one known version only (it changes if the way road ids are made ever changes): otherwise anybody could open endless rooms. Tests use their own
    const v = (u.searchParams.get('v') ?? '').replace(/[^\w.-]/g, '').slice(0, 24); if (v !== 'k2' && !env.TICK_MS) return new Response('version', { status: 400 });
    return env.ROOM.get(env.ROOM.idFromName(`${m![1]}/${v}`)).fetch(req);
  },
};
/** One governorate. Sleeps between messages (hibernation), so quiet rooms cost nothing.
 *  Reports are stored; speeds live only in memory and are never tied to a person. */
type Me = { id: string; ip: string; /** own last road speeds: rides on the socket, so it survives a nap without being stored */ s?: [key: number, kph: number, at: number][]; /** only if this driver chose to be seen: x, y, heading, km/h, vehicle, colour, level, time */ d?: number[] };
export class Room extends DurableObject<Env> {
  private reports = new Map<string, Report>(); private voted = new Map<string, string[]>(); private tick: number; private keep: number; private speeds: Speeds; private usual = new Usual(); private slotSent = -1;
  private rep = new Limit(40, 3600_000); private votes = new Limit(300, 3600_000); private mine = new Limit(6, 3600_000); private msgs = new Limit(120, 60_000); private flood = new Limit(300, 60_000); private roads = new Map<string, [number, Set<number>]>();
  private salt = ''; private last = 0; private due = false; private seenAt = 0; private seenDue = false; private alarmAt = 0; private stale = false; private marked = false; /** addresses whose reports others keep calling false, today */ private bad: Record<string, number> = {};
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env); this.tick = +(env.TICK_MS ?? 60_000); this.keep = +(env.KEEP_MS ?? 300_000); this.speeds = new Speeds(2, this.keep); const q = ctx.storage.sql; q.exec('CREATE TABLE IF NOT EXISTS r(id TEXT PRIMARY KEY, j TEXT NOT NULL, exp INTEGER NOT NULL)'); q.exec('CREATE TABLE IF NOT EXISTS u(s INTEGER, k INTEGER, v REAL, n INTEGER, PRIMARY KEY(s, k)) WITHOUT ROWID'); q.exec('CREATE TABLE IF NOT EXISTS k(k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    for (const x of q.exec('SELECT j FROM r')) { const { v, ...r } = JSON.parse(x.j as string); this.reports.set(r.id, r); this.voted.set(r.id, v ?? []); }
    // address hashes use a secret that changes daily, so they cannot be followed over time
    const day = new Date().toISOString().slice(0, 10), old = this.get('salt'); if (old?.startsWith(day)) this.salt = old; else { this.salt = day + crypto.randomUUID(); this.set('salt', this.salt); this.set('bad', '{}'); } this.bad = JSON.parse(this.get('bad') ?? '{}');
    this.stale = this.get('speeds') === '1'; // we slept while roads were coloured: that memory is gone, tell the phones
    const now = Date.now(); for (const w of ctx.getWebSockets()) { const me = w.deserializeAttachment() as Me | null; for (const [k, v, at] of me?.s ?? []) if (now - at < this.keep) this.speeds.add(me!.id, [[k, v]], at, me!.ip); }
    ctx.blockConcurrencyWhile(async () => { this.alarmAt = (await ctx.storage.getAlarm()) ?? 0; });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // answered without waking up
  }
  private get(k: string) { return this.ctx.storage.sql.exec('SELECT v FROM k WHERE k = ?', k).toArray()[0]?.v as string | undefined; }
  private set(k: string, v: string) { this.ctx.storage.sql.exec('INSERT OR REPLACE INTO k VALUES(?,?)', k, v); }
  async fetch(req: Request) {
    if (this.ctx.getWebSockets().length >= 5000) return new Response('busy', { status: 503 });
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(this.salt + (req.headers.get('CF-Connecting-IP') ?? '')));
    const ip = [...new Uint8Array(h, 0, 8)].join('.'); if (this.ctx.getWebSockets(ip).length >= 80) return new Response('busy', { status: 429 }); // one address cannot fill the room
    this.wake(); const [a, b] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(b, [ip]); b.serializeAttachment({ id: crypto.randomUUID(), ip } satisfies Me);
    const now = Date.now(); b.send(JSON.stringify({ t: 'snap', r: [...this.reports.values()].filter(r => r.exp > now), s: this.speeds.all(), h: this.habits(now) }));
    return new Response(null, { status: 101, webSocket: a });
  }
  /** what this hour usually looks like, once a road has been seen often enough */
  private habits(now: number) { return this.ctx.storage.sql.exec('SELECT k, v FROM u WHERE s = ? AND n >= 5 ORDER BY n DESC LIMIT 4000', slot(now)).toArray().map(q => [q.k, Math.round(q.v as number)]); }
  private learn() {
    if (this.usual.size) { const sql = this.ctx.storage.sql; for (const q of this.usual.drain((s, k) => { const o = sql.exec('SELECT v, n FROM u WHERE s = ? AND k = ?', s, k).toArray()[0]; return o && [o.v as number, o.n as number]; }).slice(0, 400)) sql.exec('INSERT OR REPLACE INTO u VALUES(?,?,?,?)', ...q); }
    const n = Date.now(), s = slot(n); if (this.slotSent !== s) { if (this.slotSent >= 0) this.all({ t: 'h', h: this.habits(n) }); this.slotSent = s; }
  }
  /** after a sleep, clear road colours nobody is refreshing any more */
  private wake() { if (!this.stale) return; this.stale = false; this.all({ t: 'sr' }); this.marked = true; this.flush(); }
  private all(m: object) { const s = JSON.stringify(m); for (const w of this.ctx.getWebSockets()) try { w.send(s); } catch { /* closing */ } }
  private save(r: Report) { this.ctx.storage.sql.exec('INSERT OR REPLACE INTO r VALUES(?,?,?)', r.id, JSON.stringify({ ...r, v: this.voted.get(r.id) }), r.exp); this.plan(); }
  /** for the desk: phones connected right now, and what they reported */
  now() { const t = Date.now(); return { n: this.ctx.getWebSockets().length, r: [...this.reports.values()].filter(r => r.exp > t) }; }
  /** a reviewer removes a false report */
  erase(id: string) { const had = this.reports.has(id); if (had) this.kill(id); return had; }
  private kill(id: string) { this.reports.delete(id); this.voted.delete(id); this.ctx.storage.sql.exec('DELETE FROM r WHERE id = ?', id); this.all({ t: 'x', id }); }
  /** one alarm: the next report to expire, or a minute from now while roads carry speeds */
  private plan() { let t = this.speeds.size ? Date.now() + this.tick : Infinity; for (const r of this.reports.values()) t = Math.min(t, r.exp); if (t === Infinity || (this.alarmAt > Date.now() && this.alarmAt <= t)) return; this.alarmAt = t; void this.ctx.storage.setAlarm(t); }
  async alarm() { this.alarmAt = 0; this.wake(); const now = Date.now(); for (const r of [...this.reports.values()]) if (r.exp <= now) this.kill(r.id); this.flush(); for (const [k, v] of this.speeds.all()) this.usual.see(k, v, now); this.learn(); this.plan(); }
  private flush() { this.last = Date.now(); this.due = false; const d = this.speeds.diff(this.last); if (d.length) this.all({ t: 's', s: d }); const on = this.speeds.all().length > 0; if (on !== this.marked) { this.marked = on; this.set('speeds', on ? '1' : '0'); } }
  /** at most one traffic update a second, and only when something changed */
  private soon() { if (this.due) return; const w = this.last + 1000 - Date.now(); if (w <= 0) return this.flush(); this.due = true; setTimeout(() => this.flush(), w); }
  async webSocketMessage(w: WebSocket, d: string | ArrayBuffer) { this.wake(); try { this.got(w, w.deserializeAttachment() as Me, d); } catch { /* bad message */ } }
  async webSocketClose(w: WebSocket) { const seen = !!(w.deserializeAttachment() as Me | null)?.d; try { w.close(); } catch { /* already closed */ } if (seen) { w.serializeAttachment(null); this.show(); } }
  private got(w: WebSocket, me: Me, d: unknown) {
    if (typeof d !== 'string' || d.length > 2000) return; const now = Date.now(); if (!this.msgs.ok(me.id, now)) { if (!this.flood.ok(me.id, now)) w.close(1008, 'too much'); return; } const m = JSON.parse(d);
    if (m.t === 'spd') { if (!Array.isArray(m.s)) return; m.s = this.passable(me.id, m.s, now); this.speeds.add(me.id, m.s, now, me.ip); this.remember(w, me, m.s, now); this.soon(); this.plan(); return; }
    if (m.t === 'drv') { const ok = Array.isArray(m.d) && m.d.length === 7 && m.d.every(Number.isFinite) && m.d[0] > 38.7 && m.d[0] < 48.8 && m.d[1] > 29 && m.d[1] < 37.5; if (ok && !me.d) w.send(JSON.stringify({ t: 'me', id: me.id.slice(0, 8) })); if (ok) me.d = [+m.d[0].toFixed(4), +m.d[1].toFixed(4), Math.round(m.d[2] / 10) * 10, Math.max(0, Math.min(220, Math.round(m.d[3]))), m.d[4] & 15, m.d[5] & 15, Math.min(99, m.d[6] | 0), now]; else delete me.d; w.serializeAttachment(me); return this.show(); }
    if (m.t === 'vote') { const r = this.reports.get(m.id); if (r && this.votes.ok(me.ip, now)) this.cast(r, me, !!m.up, now); return; }
    if (m.t !== 'rep' || !check(m)) return; if (nowhere(m.x, m.y)) return w.send(JSON.stringify({ t: 'err', m: 'place' }));
    const t = twin(this.reports.values(), m); if (t) return this.cast(t, me, true, now);
    if ((this.bad[me.ip] ?? 0) >= 4 || !this.mine.ok(me.id, now) || !this.rep.ok(me.ip, now)) return w.send(JSON.stringify({ t: 'err', m: 'limit' }));
    const r: Report = { id: crypto.randomUUID().slice(0, 12), k: m.k, x: +m.x.toFixed(5), y: +m.y.toFixed(5), key: m.key, at: now, exp: now + TTL[m.k], up: 1, down: 0 };
    this.reports.set(r.id, r); this.voted.set(r.id, [me.id + '+', me.ip + '+']); this.save(r); this.all({ t: 'r', r, n: true });
  }
  /** a car meets a few dozen roads in a minute, not hundreds: nobody paints a whole city */
  private passable(id: string, s: unknown[], now: number) { let e = this.roads.get(id); if (!e || now - e[0] > 60_000) { if (this.roads.size > 5000) this.roads.clear(); this.roads.set(id, e = [now, new Set()]); } const seen = e[1]; return s.slice(0, 20).filter(q => { const k = Array.isArray(q) ? q[0] : NaN; if (!Number.isInteger(k)) return false; if (!seen.has(k) && seen.size >= 45) return false; seen.add(k); return true; }); }
  /** who chose to be seen, at most every 3 seconds. The id is this connection's only: it cannot be followed from one trip to the next */
  private show() { if (this.seenDue) return; const w = this.seenAt + 3000 - Date.now(), go = () => { this.seenDue = false; this.seenAt = Date.now(); const d: unknown[] = [], per: Record<string, number> = {}; for (const s of this.ctx.getWebSockets()) { const m = s.deserializeAttachment() as Me | null; if (m?.d && Date.now() - m.d[7] < 20_000 && d.length < 300 && (per[m.ip] = (per[m.ip] ?? 0) + 1) <= 8) d.push([m.id.slice(0, 8), ...m.d.slice(0, 7)]); } this.all({ t: 'd', d }); }; if (w <= 0) return go(); this.seenDue = true; setTimeout(go, w); }
  private remember(w: WebSocket, me: Me, s: unknown, now: number) {
    if (!Array.isArray(s)) return; const m = new Map((me.s ?? []).filter(q => now - q[2] < this.keep).map(q => [q[0], q])); for (const q of s.slice(0, 20)) if (Array.isArray(q) && Number.isInteger(q[0]) && q[1] >= 0 && q[1] <= 180) { m.delete(q[0]); m.set(q[0], [q[0], Math.round(q[1]), now]); }
    w.serializeAttachment({ ...me, s: [...m.values()].slice(-40) } satisfies Me);
  }
  private cast(r: Report, me: Me, up: boolean, now: number) {
    if (up && nowhere(r.x, r.y)) return; // what was put there before this rule runs out by itself
    // one "still there" and one "gone" per person. People behind one connection count once: nobody confirms or removes a report alone from several windows
    const s = up ? '+' : '-'; let v = this.voted.get(r.id); if (!v) this.voted.set(r.id, v = []);
    if (!up && r.up === 1 && v[0] === me.id + '+') return this.kill(r.id); // whoever sent it by mistake takes it back
    if (v.includes(me.id + s) || v.includes(me.ip + s)) return; v.push(me.id + s, me.ip + s);
    if (!vote(r, up, now)) { if (r.up === 1 && v[1]) { const who = v[1].slice(0, -1); this.bad[who] = (this.bad[who] ?? 0) + 1; this.set('bad', JSON.stringify(this.bad)); } return this.kill(r.id); } this.save(r); this.all({ t: 'r', r, n: false });
  }
}
