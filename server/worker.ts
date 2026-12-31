import { DurableObject } from 'cloudflare:workers';
import { check, Limit, Speeds, TTL, twin, vote, type Report } from './logic';
interface Env { ROOM: DurableObjectNamespace<Room>; ORIGINS?: string }
const ROOMS = /^IQ-(BG|BA|NI|AR|SU|DA|KI|AN|SD|DI|BB|KA|NA|QA|WA|DQ|MA|MU|HA)$/;
export default {
  async fetch(req: Request, env: Env) {
    const u = new URL(req.url), m = /^\/live\/([A-Z-]+)$/.exec(u.pathname);
    if (u.pathname === '/health') return new Response('ok');
    if (!m || !ROOMS.test(m[1])) return new Response('not found', { status: 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    const o = req.headers.get('Origin') ?? '', ok = (env.ORIGINS ?? '').split(',').filter(Boolean);
    if (ok.length && !ok.includes(o)) return new Response('forbidden', { status: 403 });
    // road ids belong to one data version, so versions never share a room
    const v = (u.searchParams.get('v') ?? '').replace(/[^\w.-]/g, '').slice(0, 24); if (!v) return new Response('version', { status: 400 });
    return env.ROOM.get(env.ROOM.idFromName(`${m[1]}/${v}`)).fetch(req);
  },
};
/** One governorate. Reports are stored; speeds live only in memory and are never tied to a person. */
export class Room extends DurableObject<Env> {
  private reports = new Map<string, Report>(); private voted = new Map<string, string[]>(); private speeds = new Speeds(2);
  private rep = new Limit(40, 3600_000); private votes = new Limit(300, 3600_000); private mine = new Limit(6, 3600_000); private msgs = new Limit(120, 60_000);
  private who = new Map<WebSocket, { id: string; ip: string }>(); private timer?: ReturnType<typeof setInterval>; private salt = crypto.randomUUID();
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env); ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS r(id TEXT PRIMARY KEY, j TEXT NOT NULL, exp INTEGER NOT NULL)');
    for (const q of ctx.storage.sql.exec('SELECT j FROM r WHERE exp > ?', Date.now())) { const r = JSON.parse(q.j as string) as Report; this.reports.set(r.id, r); }
  }
  async fetch(req: Request) {
    if (this.who.size >= 5000) return new Response('busy', { status: 503 });
    const [a, b] = Object.values(new WebSocketPair()); b.accept();
    // salted, in memory only: limits spam without keeping addresses
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(this.salt + (req.headers.get('CF-Connecting-IP') ?? '')));
    const me = { id: crypto.randomUUID(), ip: [...new Uint8Array(h, 0, 8)].join('.') }; this.who.set(b, me);
    b.addEventListener('message', e => { try { this.got(b, me, e.data); } catch { /* bad message */ } });
    const bye = () => { this.who.delete(b); if (!this.who.size) { clearInterval(this.timer!); this.timer = undefined; } }; b.addEventListener('close', bye); b.addEventListener('error', bye);
    this.timer ??= setInterval(() => this.tick(), 1000);
    const now = Date.now(); b.send(JSON.stringify({ t: 'snap', r: [...this.reports.values()].filter(r => r.exp > now), s: this.speeds.all() }));
    return new Response(null, { status: 101, webSocket: a });
  }
  private all(m: object) { const s = JSON.stringify(m); for (const w of this.who.keys()) try { w.send(s); } catch { this.who.delete(w); } }
  private save(r: Report) { this.ctx.storage.sql.exec('INSERT OR REPLACE INTO r VALUES(?,?,?)', r.id, JSON.stringify(r), r.exp); }
  private kill(id: string) { this.reports.delete(id); this.voted.delete(id); this.ctx.storage.sql.exec('DELETE FROM r WHERE id = ?', id); this.all({ t: 'x', id }); }
  private tick() { const now = Date.now(); const d = this.speeds.diff(now); if (d.length) this.all({ t: 's', s: d }); for (const r of this.reports.values()) if (r.exp <= now) this.kill(r.id); }
  private got(w: WebSocket, me: { id: string; ip: string }, d: unknown) {
    if (typeof d !== 'string' || d.length > 2000) return; if (d === 'ping') return w.send('pong');
    const now = Date.now(); if (!this.msgs.ok(me.id, now)) return; const m = JSON.parse(d);
    if (m.t === 'spd') return this.speeds.add(me.id, m.s, now);
    if (m.t === 'vote') { const r = this.reports.get(m.id); if (r && this.votes.ok(me.ip, now)) this.cast(r, me, !!m.up, now); return; }
    if (m.t !== 'rep' || !check(m)) return;
    const t = twin(this.reports.values(), m); if (t) return this.cast(t, me, true, now);
    if (!this.mine.ok(me.id, now) || !this.rep.ok(me.ip, now)) return w.send(JSON.stringify({ t: 'err', m: 'limit' }));
    const r: Report = { id: crypto.randomUUID().slice(0, 12), k: m.k, x: +m.x.toFixed(5), y: +m.y.toFixed(5), key: m.key, at: now, exp: now + TTL[m.k], up: 1, down: 0 };
    this.reports.set(r.id, r); this.voted.set(r.id, [me.id + '+', me.ip + '+']); this.save(r); this.all({ t: 'r', r, n: true });
  }
  private cast(r: Report, me: { id: string; ip: string }, up: boolean, now: number) {
    // one "still there" and one "gone" per phone; carriers here share addresses, so allow a few per address
    const s = up ? '+' : '-'; let v = this.voted.get(r.id); if (!v) this.voted.set(r.id, v = []);
    if (v.includes(me.id + s) || v.filter(q => q === me.ip + s).length >= 3) return; v.push(me.id + s, me.ip + s);
    if (!vote(r, up, now)) return this.kill(r.id); this.save(r); this.all({ t: 'r', r, n: false });
  }
}
