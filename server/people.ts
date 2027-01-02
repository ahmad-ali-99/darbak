import { DurableObject } from 'cloudflare:workers';
import { Limit, type Report } from './logic';
import type { Desk } from './desk';
const enc = new TextEncoder(), hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map(x => x.toString(16).padStart(2, '0')).join('');
export const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const rnd = (n = 24) => hex(crypto.getRandomValues(new Uint8Array(n)));
const same = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const J = (o: unknown, status = 200) => Response.json(o, { status }), H64 = /^[0-9a-f]{64}$/;
const text = (v: unknown, n: number) => typeof v === 'string' ? v.replace(/[\u0000-\u001f<>\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, n) : '';
export const userKey = (u: unknown) => { const s = typeof u === 'string' ? u.normalize('NFKC').toLowerCase().trim() : ''; return /^[a-z0-9_.\u0621-\u064a\u0660-\u0669]{3,20}$/.test(s) ? s : ''; };
/** signed in for half a year after the last use */
const AGE = 180 * 86400_000; type Tok = [hash: string, at: number, /** 1 = came from the recovery code: may set a new password, for a few minutes */ kind?: number];
abstract class KV<E> extends DurableObject<E> {
  constructor(ctx: DurableObjectState, env: E) { super(ctx, env); ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS k(k TEXT PRIMARY KEY, v TEXT NOT NULL)'); }
  protected get<T>(k: string): T | undefined { const r = this.ctx.storage.sql.exec('SELECT v FROM k WHERE k = ?', k).toArray()[0]; return r ? JSON.parse(r.v as string) : undefined; }
  protected set(k: string, v: unknown) { this.ctx.storage.sql.exec('INSERT OR REPLACE INTO k VALUES(?,?)', k, JSON.stringify(v)); }
}
/** One account. The phone turns the password into two keys: one proves who you are, the other locks the data.
 *  Only a hash of the first and the locked data reach us, so places and settings cannot be read here. */
interface Acc { u: string; salt: string; h: string; r: string; wp: string; wr: string; data: string; rev: number; made: number }
export class Account extends KV<unknown> {
  /** wrong tries today: eight in ten minutes stop one address, twenty from anywhere stop everybody, and so do two hundred in a day */
  private bad() { const now = Date.now(); return (this.get<[number, string][]>('wrong') ?? []).filter(q => now - q[0] < 86400_000); }
  private tokens() { const now = Date.now(); return (this.get<Tok[]>('tok') ?? []).filter(t => now - t[1] < AGE); }
  private async token(kind = 0) { const t = rnd(), l = this.tokens(); l.push([await sha(t), Date.now(), kind]); this.set('tok', l.slice(-8)); return t; }
  /** once a day the desk hears that this account is in use: only the name and the time */
  async op(op: string, m: any, from = ''): Promise<Response> {
    const r = await this.run(op, m, from), d = Math.floor(Date.now() / 86400_000); if (!r.ok || op === 'delete' || op === 'logout' || this.get('sd') === d) return r;
    this.set('sd', d); const h = new Headers(r.headers); h.set('x-seen', String(this.born())); return new Response(r.body, { status: r.status, headers: h });
  }
  /** stopped by the desk: cannot sign in or act, but may still delete itself */
  block(off: boolean) { if (this.get('acc')) this.set('off', off); }
  private async run(op: string, m: any, from: string): Promise<Response> {
    if (op !== 'signup' && op !== 'delete' && this.get('off')) return J({ error: 'off' }, 403);
    const a = this.get<Acc>('acc'), blob = (v: unknown, n: number) => typeof v === 'string' && v.length > 0 && v.length <= n;
    if (op === 'signup') {
      if (a) return J({ error: 'taken' }, 409); if (!H64.test(m.a) || !H64.test(m.r) || !blob(m.wp, 400) || !blob(m.wr, 400) || !blob(m.data, 90_000)) return J({ error: 'bad' }, 400);
      const salt = rnd(16); this.set('acc', { u: m.u, salt, h: await sha(salt + m.a), r: await sha(salt + m.r), wp: m.wp, wr: m.wr, data: m.data, rev: 1, made: Date.now() } satisfies Acc); return J({ token: await this.token(), rev: 1 });
    }
    if (op === 'login' || op === 'recover') {
      const bad = this.bad(), soon = bad.filter(q => Date.now() - q[0] < 600_000); if (bad.length >= 200 || soon.length >= 20 || soon.filter(q => q[1] === from).length >= 8) return J({ error: 'wait' }, 429);
      const given = op === 'login' ? m.a : m.r, ok = a && H64.test(given) && same(await sha(a.salt + given), op === 'login' ? a.h : a.r);
      if (!a || !ok) { if (a) this.set('wrong', [...bad, [Date.now(), from]]); return J({ error: 'wrong' }, 401); }
      this.set('wrong', bad.filter(q => q[1] !== from)); return J({ token: await this.token(op === 'recover' ? 1 : 0), rev: a.rev, data: a.data, w: op === 'login' ? a.wp : a.wr });
    }
    const t = this.tokens(), th = await sha(String(m.token ?? '')), mine = t.find(x => same(x[0], th)), now = Date.now(); if (!a || !mine) return J({ error: 'signin' }, 401); const fresh = now - mine[1] < 900_000; if (!mine[2] && now - mine[1] > 86400_000) { mine[1] = now; this.set('tok', t); }
    if (op === 'pull') return J({ rev: a.rev, data: m.rev === a.rev ? undefined : a.data });
    if (op === 'push') { if (!blob(m.data, 90_000)) return J({ error: 'bad' }, 400); if (m.rev !== a.rev) return J({ error: 'newer', rev: a.rev, data: a.data }, 409); a.data = m.data; a.rev++; this.set('acc', a); return J({ rev: a.rev }); }
    // a new password needs the old one, or the recovery code a moment ago: a phone left open is not enough to take the account
    if (op === 'rekey') { if (!H64.test(m.a) || !blob(m.wp, 400)) return J({ error: 'bad' }, 400); if (!(mine[2] === 1 && fresh) && !(H64.test(m.old) && same(await sha(a.salt + m.old), a.h))) return J({ error: 'wrong' }, 401); mine[2] = 0; a.h = await sha(a.salt + m.a); a.wp = m.wp; this.set('acc', a); this.set('tok', t.filter(x => same(x[0], th))); return J({ ok: true }); }
    if (op === 'logout') { this.set('tok', t.filter(x => !same(x[0], th))); return J({ ok: true }); }
    if (op === 'delete') { if (!H64.test(m.a) || !same(await sha(a.salt + m.a), a.h)) return J({ error: 'wrong' }, 401); await this.ctx.storage.deleteAll(); this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS k(k TEXT PRIMARY KEY, v TEXT NOT NULL)'); return J({ ok: true }); }
    return J({ error: 'op' }, 404);
  }
  /** is this key signed in, and since when does the account exist: a deleted and re-taken name is not the same person */
  async who(token: string) { const a = this.get('off') ? undefined : this.get<Acc>('acc'), th = await sha(token); return a && this.tokens().some(x => same(x[0], th)) ? a.made : 0; }
  born() { return this.get<Acc>('acc')?.made ?? 0; }
  /** small counter per address, so nobody can mass-create or guess codes */
  async hit(kind: string, max: number, per: number): Promise<boolean> { if (!await this.ctx.storage.getAlarm()) await this.ctx.storage.setAlarm(Date.now() + 26 * 3600_000); const now = Date.now(), l = (this.get<number[]>(kind) ?? []).filter(t => now - t < per); if (l.length >= max) return false; l.push(now); this.set(kind, l); return true; }
  /** counters are thrown away after a day; accounts and notes never have an alarm */
  async alarm() { if (!this.get('acc') && !this.get('notes')) await this.ctx.storage.deleteAll(); }
  note(msg: string, info: string) { const l = this.get<[number, string, string][]>('notes') ?? []; l.push([Date.now(), msg, info]); this.set('notes', l.slice(-500)); }
  notes() { return this.get<[number, string, string][]>('notes') ?? []; }
}
/** A family or trip group. Where people are lives only on their open connection: never written down, gone when they leave. */
interface Info { name: string; kind: 'family' | 'trip'; exp: number; owner: string; /** nobody new may join */ lock?: boolean }
interface Member { id: string; n: string; l: number; /** short fingerprint of the photo, if any */ f?: string }
interface Link { id: string; /** said hello and is on the list. Until then a connection hears nothing: nobody watches unseen */ in?: boolean; /** can be called now */ ears?: boolean; /** the call this phone is in, and its number in it */ c?: string; s?: number; share: boolean; /** sharing stops by itself at this time; 0 = until switched off */ u?: number; p?: [x: number, y: number, h: number, v: number, at: number] }
/** from and to are member numbers; to may be everybody. live: when the second one answered, 0 while it rings */
interface Call { c: string; from: string; to: string; at: number; live: number }
export class Group extends KV<unknown> {
  private msgs = new Limit(60, 60_000); private pieces = new Limit(900, 60_000); private rings = new Limit(12, 60_000);
  /** calls going on: kept so that a nap while the phones ring forgets nothing. Who is in one lives on the connection; voices only pass through */
  private calls() { return this.get<Call[]>('calls') ?? []; }
  private inside(c: string) { return this.links().filter(q => q[1].c === c); }
  private tell(c: Call, o: object) { const s = JSON.stringify(o); for (const [w, l] of this.links()) if (l.in && (c.to === 'all' || l.id === c.from || l.id === c.to)) try { w.send(s); } catch { /* closing */ } }
  private news(c: Call) { this.tell(c, this.about(c)); }
  private about(c: Call) { return { t: 'call', c: c.c, from: c.from, to: c.to, at: c.at, live: c.live, in: this.inside(c.c).map(q => [q[1].id, q[1].s]) }; }
  private over(c: Call, why: string) { this.set('calls', this.calls().filter(q => q.c !== c.c)); for (const [w, l] of this.inside(c.c)) { delete l.c; w.serializeAttachment(l); } this.tell(c, { t: 'over', c: c.c, why }); }
  private enter(w: WebSocket, l: Link, c: Call) {
    for (const [q, o] of this.inside(c.c)) if (o.id === l.id && q !== w) { delete o.c; q.serializeAttachment(o); } const used = this.inside(c.c).map(q => q[1].s); let s = 0; while (used.includes(s)) s++; l.c = c.c; l.s = s; w.serializeAttachment(l);
    if (!c.live && new Set(this.inside(c.c).map(q => q[1].id)).size > 1) { c.live = Date.now(); this.set('calls', this.calls().map(q => q.c === c.c ? c : q)); } this.news(c);
  }
  /** hung up, refused, or taken back. In a call of two that ends it for both */
  private bye(w: WebSocket, l: Link, c: Call) {
    const was = l.c === c.c; if (was) { delete l.c; w.serializeAttachment(l); } const left = new Set(this.inside(c.c).map(q => q[1].id)).size;
    if (c.to !== 'all') return this.over(c, c.live ? 'end' : l.id === c.from ? 'missed' : 'no'); if (!was) return; if (left < (c.live ? 2 : 1)) return this.over(c, c.live ? 'end' : 'missed'); this.news(c);
  }
  constructor(ctx: DurableObjectState, env: unknown) { super(ctx, env); ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); }
  async create(name: string, kind: 'family' | 'trip') { if (this.get('info')) return false; const exp = kind === 'trip' ? Date.now() + 86400_000 : 0; this.set('info', { name: text(name, 30), kind, exp, owner: '' } satisfies Info); await this.ctx.storage.setAlarm(exp || Date.now() + 86400_000 * 2); return true; }
  peek() { const i = this.info(); return i && { name: i.name, kind: i.kind, n: this.members().length, ...(i.lock ? { lock: true } : {}) }; }
  private info() { const i = this.get<Info>('info'); return i && (!i.exp || i.exp > Date.now()) ? i : undefined; }
  private members() { return this.get<Member[]>('m') ?? []; }
  private links() { return this.ctx.getWebSockets().map(w => [w, w.deserializeAttachment() as Link] as const); }
  private view(m: Member) { const now = Date.now(), l = this.links().filter(q => q[1].id === m.id).map(q => q[1].u && q[1].u <= now ? [q[0], { ...q[1], share: false, p: undefined }] as const : q), p = l.find(q => q[1].share && q[1].p)?.[1].p; return { ...m, on: l.length > 0, ears: l.some(q => q[1].ears), share: l.some(q => q[1].share), u: l.find(q => q[1].share)?.[1].u || undefined, p }; }
  private all(o: object, not?: WebSocket) { const s = JSON.stringify(o); for (const [w, l] of this.links()) if (w !== not && l?.in) try { w.send(s); } catch { /* closing */ } }
  async fetch(req: Request) {
    const i = this.info(); if (!i) return new Response('gone', { status: 404 }); const k = new URL(req.url).searchParams.get('k') ?? ''; if (!/^[0-9a-f]{32,64}$/.test(k)) return new Response('key', { status: 400 });
    const id = (await sha('member' + k)).slice(0, 12), m = this.members(); if ((this.get<string[]>('out') ?? []).includes(id)) return new Response('removed', { status: 403 }); if (!m.some(q => q.id === id) && i.lock) return new Response('locked', { status: 423 }); if (!m.some(q => q.id === id) && m.length >= 30 || this.ctx.getWebSockets().length >= 90) return new Response('full', { status: 409 });
    const [a, b] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(b); b.serializeAttachment({ id, share: false } satisfies Link); return new Response(null, { status: 101, webSocket: a });
  }
  async webSocketMessage(w: WebSocket, d: string | ArrayBuffer) {
    if (typeof d !== 'string') return this.voice(w, d);
    if (d.length > (d.startsWith('{"t":"pic"') ? 30_000 : 1000)) return; const l = w.deserializeAttachment() as Link, now = Date.now(); if (!this.msgs.ok(l.id, now)) return; let m: any; try { m = JSON.parse(d); } catch { return; } const i = this.info(); if (!i) return;
    const ms = this.members(), num = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max ? v as number : 0;
    if (m.t === 'hello') { const me: Member = { id: l.id, n: text(m.n, 20) || 'صديق', l: num(m.l, 99) }, k = ms.findIndex(q => q.id === l.id), f = typeof m.f === 'string' && /^[0-9a-f]{12}$/.test(m.f) ? m.f : ''; if (f && k >= 0 && ms[k].f === f) me.f = f; else { this.drop(l.id); if (f) w.send('{"t":"give"}'); } if (k < 0) { if (i.lock || ms.length >= 30) return w.close(4003, 'locked'); ms.push(me); } else ms[k] = me; this.set('m', ms); if (!i.owner) { i.owner = l.id; this.set('info', i); }
      l.in = true; l.ears = m.call === true; l.share = !!m.share; l.u = until(m.u); if (!l.share) delete l.p; w.serializeAttachment(l); w.send(JSON.stringify({ t: 'g', name: i.name, kind: i.kind, exp: i.exp, owner: i.owner, lock: !!i.lock, you: l.id, m: ms.map(q => this.view(q)) })); for (const c of this.calls()) if (this.inside(c.c).length && (c.to === 'all' || c.to === l.id || c.from === l.id)) w.send(JSON.stringify(this.about(c))); return this.all({ t: 'm', m: this.view(me) }, w); }
    const me = ms.find(q => q.id === l.id); if (!me) return;
    if (m.t === 'pos') { if (!l.share || l.u && l.u <= now || ![m.x, m.y].every(Number.isFinite) || Math.abs(m.x) > 180 || Math.abs(m.y) > 90) return; l.p = [+m.x.toFixed(5), +m.y.toFixed(5), Math.round(m.h) || 0, Math.max(0, Math.min(260, Math.round(m.v) || 0)), now]; w.serializeAttachment(l); return this.all({ t: 'p', id: l.id, p: l.p }, w); }
    if (m.t === 'pic') { if (typeof m.d !== 'string' || m.d.length > 28_000 || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(m.d)) return; me.f = (await sha(m.d)).slice(0, 12); this.set('pic/' + l.id, m.d); const now2 = this.members(), at = now2.findIndex(q => q.id === l.id); if (at < 0) return this.drop(l.id); now2[at].f = me.f; this.set('m', now2); return this.all({ t: 'm', m: this.view(me) }); }
    if (m.t === 'want' && typeof m.id === 'string') { const q = ms.find(q => q.id === m.id), pic = q?.f && this.get<string>('pic/' + q.id); if (pic) w.send(JSON.stringify({ t: 'pic', f: q!.f, d: pic })); return; }
    if (m.t === 'share') { l.share = !!m.on; l.u = until(m.u); if (!l.share) delete l.p; w.serializeAttachment(l); return this.all({ t: 'm', m: this.view(me) }); }
    if (m.t === 'ears') { l.ears = !!m.on; w.serializeAttachment(l); return this.all({ t: 'm', m: this.view(me) }); }
    if (m.t === 'call' && (m.to === 'all' || ms.some(q => q.id === m.to)) && m.to !== l.id) {
      const no = (why: string) => w.send(JSON.stringify({ t: 'over', c: '', why })); if (l.c || !this.rings.ok(l.id, now)) return no('wait');
      for (const c of this.calls()) if (!this.inside(c.c).length || now - (c.live || c.at) > 3600_000) this.over(c, 'end'); // left behind
      const open = this.calls(), all = open.find(c => c.to === 'all'); if (m.to === 'all' && all) return this.enter(w, l, all); if (open.length >= 6) return no('wait');
      const can = this.links().filter(q => q[1].in && q[1].ears && q[1].id !== l.id && (m.to === 'all' || q[1].id === m.to)); if (!can.length) return no('away'); if (m.to !== 'all' && can.some(q => q[1].c)) return no('busy');
      const c: Call = { c: rnd(6), from: l.id, to: m.to, at: now, live: 0 }; this.set('calls', [...open, c]); return this.enter(w, l, c);
    }
    if ((m.t === 'join' || m.t === 'bye') && typeof m.c === 'string') { const c = this.calls().find(q => q.c === m.c); if (!c || c.to !== 'all' && l.id !== c.from && l.id !== c.to) return m.t === 'join' ? w.send(JSON.stringify({ t: 'over', c: m.c, why: 'end' })) : undefined; if (m.t === 'bye') return this.bye(w, l, c); if (l.c && l.c !== c.c) { const o = this.calls().find(q => q.c === l.c); if (o) this.bye(w, l, o); } return this.enter(w, l, c); }
    if (m.t === 'lock' && i.owner === l.id) { i.lock = !!m.on; this.set('info', i); return this.all({ t: 'lock', on: i.lock }); }
    if (m.t === 'leave') return this.remove(l.id, i);
    if (m.t === 'kick' && i.owner === l.id && typeof m.id === 'string' && m.id !== l.id) { this.set('out', [...(this.get<string[]>('out') ?? []), m.id].slice(-100)); i.lock = true; this.set('info', i); this.all({ t: 'lock', on: true }); return this.remove(m.id, i); } // the code alone must not bring them back
  }
  /** a tenth of a second of sound, on to the others in the same call and to nobody else. The fourth byte says whose it is */
  private voice(w: WebSocket, d: ArrayBuffer) {
    const l = w.deserializeAttachment() as Link; if (!l.c || d.byteLength < 8 || d.byteLength > 1100 || !this.pieces.ok(l.id, Date.now())) return; new Uint8Array(d)[3] = l.s ?? 0;
    for (const [q, o] of this.links()) if (q !== w && o.c === l.c) try { q.send(d); } catch { /* closing */ }
  }
  private drop(id: string) { this.ctx.storage.sql.exec('DELETE FROM k WHERE k = ?', 'pic/' + id); }
  private remove(id: string, i: Info) { for (const [w, l] of this.links()) if (l.id === id && l.c) { const c = this.calls().find(q => q.c === l.c); if (c) this.bye(w, l, c); } this.drop(id); const ms = this.members().filter(q => q.id !== id); this.set('m', ms); this.all({ t: 'l', id }); for (const [w, l] of this.links()) if (l.id === id) try { w.close(4001, 'removed'); } catch { /* closed */ } if (i.owner === id && ms.length) { i.owner = ms[0].id; this.set('info', i); this.all({ t: 'o', owner: i.owner }); } if (!ms.length) void this.end(); }
  private async end() { this.all({ t: 'end' }); for (const w of this.ctx.getWebSockets()) try { w.close(4000, 'end'); } catch { /* closed */ } await this.ctx.storage.deleteAlarm(); this.ctx.storage.sql.exec('DELETE FROM k'); }
  async alarm() { const i = this.get<Info>('info'); if (!i) return; if (i.exp && i.exp <= Date.now() || !this.members().length) return this.end(); if (i.exp) await this.ctx.storage.setAlarm(i.exp); }
  async webSocketClose(w: WebSocket) { const l = w.deserializeAttachment() as Link; try { w.close(); } catch { /* closed */ }
    // a lost line: the other side waits a little for it to come back, and hangs up by itself
    if (l.c) { const c = this.calls().find(q => q.c === l.c); delete l.c; w.serializeAttachment(l); if (c) { if (this.inside(c.c).length) this.news(c); else this.over(c, c.live ? 'end' : 'missed'); } } const me = this.members().find(q => q.id === l.id); if (me) { const v = this.view(me), others = this.links().some(q => q[0] !== w && q[1].id === l.id); this.all({ t: 'm', m: others ? v : { ...v, on: false, ears: false, share: false, p: undefined } }, w); } }
}
/** Places people suggest. Nothing here is shown to anyone until a reviewer publishes it. */
interface Sug { id: string; kind: 'add' | 'fix' | 'gone'; n: string; c: string; x: number; y: number; ph: string; note: string; ar: string; was: string; wx: number; wy: number; at: number; v: number }
const SECRET = /معسكر|ثكن[ةه]|عسكري|استخبارات|مخابرات|[اأ]من (وطني|قومي)|ال[أا]من الوطني|مكافح[ةه] ال[اإ]رهاب|الحشد|لواء \d|فوج |سيطر[ةه]|نقط[ةه] تفتيش|وزار[ةه] الدفاع|military|army|check ?point/i;
const flat = (s: string) => s.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase(), far = (a: { x: number; y: number }, x: number, y: number) => Math.hypot((a.x - x) * .84, a.y - y) * 111195;
/** squares of about 500 m, so looking for a double reads a few rows, not all of them */
const cell = (x: number, y: number) => Math.floor(x * 200 + 1e-6) * 100_000 + Math.floor(y * 200 + 1e-6);
export class Places extends KV<unknown> {
  constructor(ctx: DurableObjectState, env: unknown) { super(ctx, env); ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS s(id TEXT PRIMARY KEY, st INTEGER NOT NULL, rev INTEGER NOT NULL, at INTEGER NOT NULL, d TEXT NOT NULL, by TEXT NOT NULL); CREATE INDEX IF NOT EXISTS s1 ON s(st, at); CREATE INDEX IF NOT EXISTS s2 ON s(rev)');
    try { ctx.storage.sql.exec('ALTER TABLE s ADD COLUMN g INTEGER NOT NULL DEFAULT 0'); for (const r of this.rows('SELECT * FROM s')) { const d = JSON.parse(r.d) as Sug; ctx.storage.sql.exec('UPDATE s SET g = ? WHERE id = ?', cell(d.x, d.y), r.id); } } catch { /* already there */ } ctx.storage.sql.exec('CREATE INDEX IF NOT EXISTS s3 ON s(st, g)'); }
  private rows(q: string, ...a: unknown[]) { return this.ctx.storage.sql.exec(q, ...a).toArray() as unknown as { id: string; st: number; rev: number; d: string }[]; }
  private count() { return (this.ctx.storage.sql.exec('SELECT count(*) AS n FROM s WHERE st = 0').one() as { n: number }).n; }
  add(m: any): { id?: string; error?: string } {
    const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : NaN, x = num(m.x), y = num(m.y), kind = ['add', 'fix', 'gone'].includes(m.kind) ? m.kind : 'add', n = text(m.n, 80);
    if (!(x > 38.7 && x < 48.8 && y > 29 && y < 37.5) || n.length < 2) return { error: 'bad' }; if (SECRET.test(n) || SECRET.test(text(m.note, 300))) return { error: 'secret' };
    // the same suggestion from someone else is a second voice, not a second row
    const near = [-1, 0, 1].flatMap(a => [-1, 0, 1].map(b => cell(x + a * .005, y + b * .005))); for (const r of this.rows(`SELECT * FROM s WHERE st = 0 AND g IN (${near.map(() => '?').join()}) LIMIT 300`, ...near)) { const d = JSON.parse(r.d) as Sug; if (d.kind === kind && flat(d.n) === flat(n) && far(d, x, y) < 120) { d.v++; if (!d.ph) d.ph = text(m.ph, 20).replace(/[^+\d]/g, ''); this.ctx.storage.sql.exec('UPDATE s SET d = ? WHERE id = ?', JSON.stringify(d), d.id); return { id: d.id }; } }
    if (this.count() >= 20000) return { error: 'wait' };
    const s: Sug = { id: rnd(8), kind, n, c: /^[a-z]{2,15}$/.test(m.c) ? m.c : 'other', x, y, ph: text(m.ph, 20).replace(/[^+\d]/g, ''), note: text(m.note, 300), ar: text(m.ar, 60), was: text(m.was, 90), wx: num(m.wx) || 0, wy: num(m.wy) || 0, at: Date.now(), v: 1 };
    this.ctx.storage.sql.exec('INSERT INTO s(id, st, rev, at, d, by, g) VALUES(?,0,0,?,?,?,?)', s.id, s.at, JSON.stringify(s), '', cell(x, y)); return { id: s.id };
  }
  /** what changed for everyone since the phone last asked */
  since(rev: number) { const l = this.rows('SELECT * FROM s WHERE rev > ? ORDER BY rev LIMIT 5000', rev), pub = l.filter(r => r.st === 1).map(r => { const { note: _n, at: _a, v: _v, ...d } = JSON.parse(r.d) as Sug; return d; }); return { rev: l.length ? l[l.length - 1].rev : rev, add: pub, del: rev ? l.filter(r => r.st !== 1).map(r => r.id) : [] }; }
  status(ids: unknown) { return Array.isArray(ids) ? Object.fromEntries(ids.slice(0, 100).filter(i => typeof i === 'string').flatMap(i => this.rows('SELECT * FROM s WHERE id = ?', i).map(r => [r.id, r.st]))) : {}; }
  /** what was decided lately, newest first */
  done() { return (this.ctx.storage.sql.exec('SELECT st, d, by FROM s WHERE st != 0 ORDER BY rev DESC LIMIT 60').toArray() as unknown as { st: number; d: string; by: string }[]).map(r => ({ ...(JSON.parse(r.d) as Sug), st: r.st, by: r.by })); }
  queue() { return { n: this.count(), l: this.rows('SELECT * FROM s WHERE st = 0 ORDER BY at LIMIT 30').map(r => JSON.parse(r.d) as Sug) }; }
  /** st: 1 publish, 2 refuse, 0 back to waiting. The reviewer may correct it on the way */
  decide(id: string, st: number, e: any, who: string) {
    const r = this.rows('SELECT * FROM s WHERE id = ?', id)[0]; if (!r || ![0, 1, 2].includes(st)) return false; const d = JSON.parse(r.d) as Sug, x = Number(e?.x), y = Number(e?.y);
    if (e) { const n = text(e.n, 80); if (n.length > 1) d.n = n; if (/^[a-z]{2,15}$/.test(e.c)) d.c = e.c; if (x > 38.7 && x < 48.8 && y > 29 && y < 37.5) { d.x = x; d.y = y; } }
    const rev = st === 0 && r.st === 0 ? 0 : (this.get<number>('rev') ?? 0) + 1; if (rev) this.set('rev', rev); this.ctx.storage.sql.exec('UPDATE s SET st = ?, rev = ?, d = ?, by = ? WHERE id = ?', st, rev, JSON.stringify(d), who, id); return true;
  }
}
const MAPS = /^((www\.|maps\.)?google\.(com|[a-z]{2}|com?\.[a-z]{2})|goo\.gl|maps\.app\.goo\.gl|maps\.apple(\.com)?|(www\.|ul\.)?waze\.com)$/;
const until = (u: unknown) => Number.isFinite(u) && (u as number) > Date.now() ? Math.min(u as number, Date.now() + 7 * 86400_000) : 0;
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
export interface PeopleEnv { ACCOUNT: DurableObjectNamespace<Account>; GROUP: DurableObjectNamespace<Group>; PLACES: DurableObjectNamespace<Places>; ROOM: { idFromName(n: string): DurableObjectId; get(i: DurableObjectId): { erase(id: string): Promise<boolean>; now(): Promise<{ n: number; r: Report[] }> } }; DESK: DurableObjectNamespace<Desk>; ADMIN?: string; /** signs the versions phones may install */ SEAL?: string; REPO?: string; /** name@time the account was made, separated by commas */ REVIEWERS?: string }
const desk = (env: PeopleEnv) => env.DESK.getByName('iraq'), GOV = 'BG BA NI AR SU DA KI AN SD DI BB KA NA QA WA DQ MA MU HA'.split(' ').map(g => 'IQ-' + g);
export const places = (env: PeopleEnv) => env.PLACES.getByName('iraq');
export async function api(op: string, req: Request, env: PeopleEnv): Promise<Response> {
  const body = await req.text(); if (body.length > 100_000) return J({ error: 'big' }, 413); let m: any; try { m = JSON.parse(body); } catch { return J({ error: 'bad' }, 400); } if (!m || typeof m !== 'object') return J({ error: 'bad' }, 400);
  const day = new Date().toISOString().slice(0, 10), from = (await sha(day + (env.ADMIN ?? '') + (req.headers.get('CF-Connecting-IP') ?? ''))).slice(0, 24), gate = env.ACCOUNT.getByName('gate/' + from), DAY = 86400_000;
  if (['signup', 'login', 'recover', 'pull', 'push', 'rekey', 'logout', 'delete'].includes(op)) {
    const u = userKey(m.u); if (!u) return J({ error: 'name' }, 400); if (op === 'signup' && !await gate.hit('signup', 20, DAY)) return J({ error: 'wait' }, 429); if ((op === 'login' || op === 'recover') && !await gate.hit('login', 60, 3600_000)) return J({ error: 'wait' }, 429);
    const r = await env.ACCOUNT.getByName('user/' + u).op(op, { ...m, u }, from), made = Number(r.headers.get('x-seen')); if (made) await desk(env).seen(u, made).catch(() => {}); if (op === 'delete' && r.ok) await desk(env).gone(u).catch(() => {});
    const h = new Headers(r.headers); h.delete('x-seen'); return new Response(r.body, { status: r.status, headers: h });
  }
  if (op === 'group') { if (!await gate.hit('group', 30, DAY)) return J({ error: 'wait' }, 429); const kind = m.kind === 'family' ? 'family' : 'trip'; for (let i = 0; i < 5; i++) { const code = [...crypto.getRandomValues(new Uint8Array(8))].map(b => ABC[b % ABC.length]).join(''); if (await env.GROUP.getByName(code).create(text(m.name, 30), kind)) return J({ code }); } return J({ error: 'retry' }, 500); }
  if (op === 'peek') { const c = String(m.code ?? '').toUpperCase(); if (!/^[A-Z2-9]{8}$/.test(c)) return J({ error: 'none' }, 404); if (!await gate.hit('peek', 60, 3600_000)) return J({ error: 'wait' }, 429); const g = await env.GROUP.getByName(c).peek(); return g ? J(g) : J({ error: 'none' }, 404); }
  if (op === 'unshort') {
    if (!await gate.hit('unshort', 120, DAY)) return J({ error: 'wait' }, 429); let u = typeof m.url === 'string' ? m.url.slice(0, 2000) : '';
    for (let i = 0; i < 5; i++) {
      let p: URL; try { p = new URL(u); } catch { return J({ error: 'bad' }, 400); } if (p.protocol !== 'https:' || p.port || !MAPS.test(p.hostname)) return J({ error: 'bad' }, 400);
      if (i && !/(^|\.)goo\.gl$/.test(p.hostname)) return J({ url: u }); const r = await fetch(u, { redirect: 'manual', headers: { 'Accept-Language': 'ar,en;q=0.8' } }), to = r.headers.get('Location'); await r.body?.cancel(); if (!to) return J({ url: u });
      const n = new URL(to, u); u = n.hostname === 'consent.google.com' ? n.searchParams.get('continue') ?? '' : n.href;
    } return J({ error: 'bad' }, 400);
  }
  if (op === 'seal') return seal(m, env);
  if (op === 'hello') return J(await desk(env).hello(m, from));
  if (op === 'desk') return manage(m, env, gate);
  if (op === 'feedback') { const t = typeof m.text === 'string' ? m.text.trim().slice(0, 1500) : ''; if (t.length < 3) return J({ error: 'bad' }, 400); if (!await gate.hit('feedback', 10, DAY)) return J({ error: 'wait' }, 429); await env.ACCOUNT.getByName('inbox').note(t, text(m.info, 200)); return J({ ok: true }); }
  if (op === 'suggest') { if (!await gate.hit('suggest', 60, DAY)) return J({ error: 'wait' }, 429); const r = await places(env).add(m); return J(r, r.error ? r.error === 'wait' ? 429 : 400 : 200); }
  if (op === 'mine') return J(await places(env).status(m.ids));
  if (op === 'queue' || op === 'decide' || op === 'erase') {
    if (typeof m.key === 'string' && !await gate.hit('key', 60, 3600_000)) return J({ error: 'wait' }, 429); const u = userKey(m.u), boss = !!env.ADMIN && typeof m.key === 'string' && same(await sha(m.key), await sha(env.ADMIN)), made = !boss && u && typeof m.token === 'string' ? await env.ACCOUNT.getByName('user/' + u).who(m.token) : 0;
    if (!boss && !(made && ((env.REVIEWERS ?? '').split(',').includes(`${u}@${made}`) || await desk(env).role(u, made)))) return J({ error: 'no' }, 403);
    if (op === 'erase') return /^IQ-[A-Z]{2}$/.test(m.room) ? J({ ok: await env.ROOM.get(env.ROOM.idFromName(`${m.room}/k2`)).erase(String(m.id)) }) : J({ error: 'bad' }, 400);
    return op === 'queue' ? J(await places(env).queue()) : J({ ok: await places(env).decide(String(m.id), Number(m.st), m.e, boss ? 'admin' : u) });
  }
  if ((op === 'born' || op === 'inbox') && !await gate.hit('key', 60, 3600_000)) return J({ error: 'wait' }, 429);
  if (op === 'born') return env.ADMIN && typeof m.key === 'string' && same(await sha(m.key), await sha(env.ADMIN)) ? J({ made: await env.ACCOUNT.getByName('user/' + userKey(m.u)).born() }) : J({ error: 'no' }, 403);
  if (op === 'inbox') return env.ADMIN && typeof m.key === 'string' && same(await sha(m.key), await sha(env.ADMIN)) ? J(await env.ACCOUNT.getByName('inbox').notes()) : J({ error: 'no' }, 403);
  return J({ error: 'op' }, 404);
}
/** The management page. Everybody signs in with an account; the role decides. Reviewers see places and reports only */
async function manage(m: any, env: PeopleEnv, gate: { hit(k: string, n: number, p: number): Promise<boolean> }): Promise<Response> {
  const D = desk(env), no = (e = 'no', s = 403) => J({ error: e }, s), todo = String(m.do ?? '');
  if (todo === 'invite') { if (!await gate.hit('key', 60, 3600_000)) return no('wait', 429); if (!env.ADMIN || typeof m.key !== 'string' || !same(await sha(m.key), await sha(env.ADMIN))) return no(); const code = rnd(20); await D.invite(await sha(code)); return J({ code }); }
  const u = userKey(m.u), made = u && typeof m.token === 'string' ? await env.ACCOUNT.getByName('user/' + u).who(m.token) : 0; if (!made) return no('signin', 401);
  if (todo === 'claim') { if (!await gate.hit('key', 60, 3600_000)) return no('wait', 429); return typeof m.code === 'string' && /^[0-9a-f]{40}$/.test(m.code) && await D.claim(await sha(m.code), u, made) ? J({ role: 'owner' }) : no('code'); }
  const role = await D.role(u, made); if (!role) return no();
  type Now = { n: number; r: Report[] }; const room = (g: string) => env.ROOM.get(env.ROOM.idFromName(g + '/k2')) as { erase(id: string): Promise<boolean>; now(): Promise<Now> };
  if (todo === 'me') return J({ role, wait: (await places(env).queue()).n });
  if (todo === 'queue') return J(await places(env).queue());
  if (todo === 'done') return J({ l: await places(env).done() });
  if (todo === 'decide') return J({ ok: await places(env).decide(String(m.id), Number(m.st), m.e, u) });
  if (todo === 'live') { const l = await Promise.all(GOV.map(async (g): Promise<[string, Now]> => { try { return [g, await room(g).now()]; } catch { return [g, { n: 0, r: [] }]; } })); return J({ n: Object.fromEntries(l.map(([g, q]) => [g, q.n])), r: l.flatMap(([g, q]) => q.r.map(r => ({ ...r, g }))) }); }
  if (todo === 'erase') { if (!GOV.includes(m.g)) return no('bad', 400); const ok = await room(m.g).erase(String(m.id)); if (ok) await D.note(u, 'حذف بلاغًا'); return J({ ok }); }
  if (role !== 'owner') return no();
  if (todo === 'stats') return J(await D.stats());
  if (todo === 'people') return J(await D.people(text(m.s, 20).toLowerCase(), Math.max(0, Number(m.skip) | 0)));
  if (todo === 'person') {
    const w = userKey(m.who), p = w ? await D.who(w) : null; if (!p) return no('none', 404); if (p.role === 'owner') return no('owner');
    if (typeof m.off === 'boolean') { await env.ACCOUNT.getByName('user/' + w).block(m.off); await D.mark(w, { off: m.off }); await D.note(u, `${m.off ? 'أوقف' : 'أعاد'} حساب ${w}`); }
    if (m.role === '' || m.role === 'reviewer') { await D.mark(w, { role: m.role }); await D.note(u, m.role ? `جعل ${w} مراجعًا` : `ألغى مراجعة ${w}`); } return J(await D.who(w));
  }
  if (todo === 'ads') return J({ l: await D.adverts() });
  if (todo === 'ad') { const r = await D.save(m.ad ?? {}); if (r.id) await D.note(u, `حفظ إعلان ${text(m.ad.t, 40)}`); return J(r, r.error ? 400 : 200); }
  if (todo === 'undoad') { await D.note(u, `حذف إعلان ${await D.drop(String(m.id))}`); return J({ ok: true }); }
  if (todo === 'inbox') return J({ l: (await env.ACCOUNT.getByName('inbox').notes()).reverse() });
  if (todo === 'log') return J({ l: await D.log() });
  return no('op', 404);
}
/** The website's build asks for a seal on the list of its files. It proves itself with the pass GitHub signs for every run:
 *  our repository (by number, a name can be taken over), our main branch, our publishing workflow. Phones install nothing without a seal. */
async function seal(m: any, env: PeopleEnv): Promise<Response> {
  const no = J({ error: 'no' }, 403), un = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), B = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)));
  if (!env.SEAL || !env.REPO || typeof m.pass !== 'string' || m.pass.length > 6000 || !H64.test(m.d)) return no;
  try {
    const [a, b, c] = m.pass.split('.'), head = JSON.parse(new TextDecoder().decode(un(a))), say = JSON.parse(new TextDecoder().decode(un(b))), now = Date.now() / 1000, ISS = 'https://token.actions.githubusercontent.com';
    if (head.alg !== 'RS256' || say.iss !== ISS || say.aud !== 'darbak-seal' || !(say.exp > now) || say.nbf > now + 60 || say.repository_id !== env.REPO || say.ref !== 'refs/heads/main' || !/\/\.github\/workflows\/site\.yml@refs\/heads\/main$/.test(say.workflow_ref)) return no;
    const set = await (await fetch(ISS + '/.well-known/jwks')).json() as { keys: (JsonWebKey & { kid: string })[] }, k = set.keys.find(q => q.kid === head.kid); if (!k) return no;
    const pub = await crypto.subtle.importKey('jwk', k, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']); if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', pub, un(c), enc.encode(`${a}.${b}`))) return no;
    const key = await crypto.subtle.importKey('pkcs8', un(env.SEAL), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']); return J({ sig: B(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode('darbak-update\n' + m.d))) });
  } catch { return no; }
}
