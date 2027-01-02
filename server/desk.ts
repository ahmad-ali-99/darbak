import { DurableObject } from 'cloudflare:workers';
/** The management desk: how many people use the app, who has an account, who may review, and the adverts.
 *  Use is counted by a random number each phone makes for itself. It is never stored beside a name, an address or a position. */
export interface Ad { id: string; on: boolean; /** building: colours a building on the map; near: a card for whoever passes by */ b: boolean; near: boolean; t: string; s: string; col: string; logo: string; ph: string; url: string; x: number; y: number; g: string; r: number; from: number; to: number; poly: [number, number][]; h: number; /** the solid figure on its roof */ m: string; /** kind of business */ k: string; made: number }
interface Day { o: number; dau: number; neu: number; acc: number; ev: Record<string, number>; gov: Record<string, number>; plat: Record<string, number>; ad: Record<string, number[]>; /** kept when the day is over */ w?: number; m?: number; x1?: number; x7?: number; x30?: number; wa?: number; ma?: number; an?: number; ac?: number }
const NAME = /^[a-z]{2,12}$/, DAY = 86400_000, EV = new Set(['open', 'nav', 'arrive', 'km', 'find', 'report', 'call', 'pack', 'share', 'place']), PL = new Set(['android', 'ios', 'web', 'site']);
/** days turn over at midnight in Baghdad */
export const today = (t = Date.now()) => Math.floor((t + 3 * 3600_000) / DAY);
const num = (v: unknown, a: number, b: number, d = NaN) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b ? v : d;
const text = (v: unknown, n: number) => typeof v === 'string' ? v.replace(/[\u0000-\u001f<>\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, n) : '';
const empty = (): Day => ({ o: 0, dau: 0, neu: 0, acc: 0, ev: {}, gov: {}, plat: {}, ad: {} });
export class Desk extends DurableObject<unknown> {
  private fresh = new Map<string, number>(); private freshDay = 0; private ads?: Ad[]; private held?: [number, object];
  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env); const q = ctx.storage.sql; q.exec('CREATE TABLE IF NOT EXISTS k(k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID; CREATE TABLE IF NOT EXISTS u(id TEXT PRIMARY KEY, f INTEGER NOT NULL, l INTEGER NOT NULL, a INTEGER NOT NULL) WITHOUT ROWID; CREATE TABLE IF NOT EXISTS d(d INTEGER PRIMARY KEY, j TEXT NOT NULL); CREATE TABLE IF NOT EXISTS p(u TEXT PRIMARY KEY, made INTEGER NOT NULL, seen INTEGER NOT NULL, off INTEGER NOT NULL DEFAULT 0, role TEXT NOT NULL DEFAULT \'\') WITHOUT ROWID; CREATE TABLE IF NOT EXISTS a(id TEXT PRIMARY KEY, j TEXT NOT NULL); CREATE TABLE IF NOT EXISTS log(at INTEGER NOT NULL, who TEXT NOT NULL, what TEXT NOT NULL)');
  }
  private q<T = any>(s: string, ...a: unknown[]) { return this.ctx.storage.sql.exec(s, ...a).toArray() as unknown as T[]; }
  private n(s: string, ...a: unknown[]) { return (this.q<{ n: number }>(s, ...a)[0]?.n ?? 0); }
  private get<T>(k: string): T | undefined { const r = this.q('SELECT v FROM k WHERE k = ?', k)[0]; return r ? JSON.parse(r.v) : undefined; }
  private set(k: string, v: unknown) { this.q('INSERT OR REPLACE INTO k VALUES(?,?)', k, JSON.stringify(v)); }
  private day(d: number): Day { const r = this.q('SELECT j FROM d WHERE d = ?', d)[0]; return r ? JSON.parse(r.j) : empty(); }
  private put(d: number, j: Day) { this.q('INSERT OR REPLACE INTO d VALUES(?,?)', d, JSON.stringify(j)); }
  /** numbers that can only be taken while nobody has been seen on a later day */
  private sum(d: number) {
    const r = this.q(`SELECT sum(l > ?1 - 7) w, sum(l > ?1 - 30) m, sum(l = ?1 - 1) x1, sum(l <= ?1 - 7 AND l > ?1 - 14) x7, sum(l <= ?1 - 30 AND l > ?1 - 60) x30, sum(a = 1 AND l > ?1 - 7) wa, sum(a = 1 AND l > ?1 - 30) ma, count(*) an FROM u`, d)[0];
    return { ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, (v as number) ?? 0])), ac: this.n('SELECT count(*) n FROM p') } as Required<Pick<Day, 'w' | 'm' | 'x1' | 'x7' | 'x30' | 'wa' | 'ma' | 'an' | 'ac'>>;
  }
  private turn(d: number) { const was = this.get<number>('day'); if (was === d) return; if (was !== undefined && was < d) { for (let k = Math.max(was, d - 60); k < d; k++) this.put(k, { ...this.day(k), ...this.sum(k) }); this.q('DELETE FROM u WHERE l < ?', d - 395); this.q('DELETE FROM d WHERE d < ?', d - 800); } this.set('day', d); }
  private list() { return this.ads ??= this.q('SELECT j FROM a').map(r => JSON.parse(r.j) as Ad); }
  /** a phone says it is in use, hands over its counters, and asks for the adverts of its governorate */
  hello(m: any, from: string): { k: string; ads?: object[] } {
    const now = Date.now(), d = today(now); this.turn(d); const g = typeof m.g === 'string' && /^IQ-[A-Z]{2}$/.test(m.g) ? m.g : '';
    if (typeof m.id === 'string' && /^[0-9a-f]{24}$/.test(m.id)) {
      const u = this.q<{ f: number; l: number; a: number }>('SELECT f, l, a FROM u WHERE id = ?', m.id)[0], a = m.acc ? 1 : 0; let count = true;
      if (!u) { if (this.freshDay !== d) { this.fresh.clear(); this.freshDay = d; } const c = (this.fresh.get(from) ?? 0) + 1; this.fresh.set(from, c); count = c <= 400; /* whole neighbourhoods share one address here, but not this many new phones a day */ }
      if (count) {
        const j = this.day(d); if (!u || u.l < d) { j.dau++; if (!u) j.neu++; if (a) j.acc++; if (g) j.gov[g] = (j.gov[g] ?? 0) + 1; const p = PL.has(m.p) ? m.p : 'site'; j.plat[p] = (j.plat[p] ?? 0) + 1; }
        if (!u || u.l < d || u.a !== a) this.q('INSERT OR REPLACE INTO u VALUES(?,?,?,?)', m.id, u?.f ?? d, d, a);
        for (const [k, v] of Object.entries(m.ev && typeof m.ev === 'object' ? m.ev : {}).slice(0, 20)) if (EV.has(k)) { const c = Math.round(num(v, 0, k === 'km' ? 1500 : 200, 0)); if (k === 'open') j.o += c; else if (c) j.ev[k] = (j.ev[k] ?? 0) + c; }
        for (const [k, v] of Object.entries(m.ad && typeof m.ad === 'object' ? m.ad : {}).slice(0, 40)) if (Array.isArray(v) && this.list().some(q => q.id === k)) { const o = j.ad[k] ?? [0, 0, 0]; j.ad[k] = [0, 1, 2].map(i => o[i] + Math.min(i ? 20 : 1, Math.round(num(v[i], 0, 1e4, 0)))); }
        this.put(d, j);
      }
    }
    const k = `${this.get<number>('rev') ?? 0}/${g}`; if (m.k === k) return { k }; return { k, ads: this.list().filter(q => q.on && q.to > now && q.g === g && (q.b || q.near)).slice(0, 120).map(({ made: _m, on: _o, g: _g, ...q }) => q) };
  }
  // ---------- accounts ----------
  seen(u: string, made: number) { this.q('INSERT INTO p(u, made, seen) VALUES(?,?,?) ON CONFLICT(u) DO UPDATE SET made = excluded.made, seen = excluded.seen', u, made, Date.now()); }
  gone(u: string) { this.q('DELETE FROM p WHERE u = ?', u); }
  /** a role belongs to the person, not the name: a deleted and re-taken name starts with nothing */
  role(u: string, made: number): '' | 'owner' | 'reviewer' { const r = this.q('SELECT made, role, off FROM p WHERE u = ?', u)[0]; return r && r.made === made && !r.off ? r.role : ''; }
  people(s: string, skip: number) { const l = `%${s.replace(/[%_\\]/g, '\\$&')}%`, f = s ? "WHERE u LIKE ? ESCAPE '\\'" : 'WHERE ? IS NOT NULL'; return { n: this.n(`SELECT count(*) n FROM p ${f}`, l), l: this.q(`SELECT u, made, seen, off, role FROM p ${f} ORDER BY role DESC, seen DESC LIMIT 50 OFFSET ?`, l, skip) }; }
  who(u: string) { return this.q<{ made: number; off: number; role: string }>('SELECT made, off, role FROM p WHERE u = ?', u)[0] ?? null; }
  mark(u: string, c: { off?: boolean; role?: string }) { if (c.off !== undefined) this.q('UPDATE p SET off = ? WHERE u = ?', c.off ? 1 : 0, u); if (c.role !== undefined) this.q('UPDATE p SET role = ? WHERE u = ?', c.role, u); }
  // ---------- the first owner: a code that works once ----------
  invite(h: string) { this.set('claim', [h, Date.now() + 7 * DAY]); }
  claim(h: string, u: string, made: number) { const c = this.get<[string, number]>('claim'); if (!c || c[1] < Date.now() || c[0] !== h) return false; this.set('claim', ['', 0]); this.seen(u, made); this.mark(u, { role: 'owner' }); this.note(u, 'أصبح مديرًا'); return true; }
  note(who: string, what: string) { this.q('INSERT INTO log VALUES(?,?,?)', Date.now(), who, what); this.q('DELETE FROM log WHERE rowid <= (SELECT max(rowid) FROM log) - 1000'); }
  log(): [number, string, string][] { return this.q('SELECT at, who, what FROM log ORDER BY rowid DESC LIMIT 100').map(r => [r.at, r.who, r.what]); }
  // ---------- numbers ----------
  stats() {
    const now = Date.now(), d = today(now); this.turn(d); if (this.held && now - this.held[0] < 60_000) return this.held[1];
    const cur = { ...this.day(d), ...this.sum(d) }, rows = this.q<{ d: number; j: string }>('SELECT d, j FROM d WHERE d < ? AND d > ? ORDER BY d', d, d - 400).map(r => [r.d, JSON.parse(r.j)] as [number, Day]); rows.push([d, cur]);
    const add = (n: number, k: 'ev' | 'gov' | 'plat') => { const o: Record<string, number> = {}; for (const [q, j] of rows) if (q > d - n) for (const [a, v] of Object.entries(j[k])) o[a] = (o[a] ?? 0) + v; return o; };
    const made = (n: number, skip = 0) => { const a = (d - n * (skip + 1) + 1) * DAY - 3 * 3600_000; return this.n('SELECT count(*) n FROM p WHERE made >= ? AND made < ?', a, a + n * DAY); };
    const o = { d, since: rows[0][0], days: rows.map(([q, j]) => [q, j.dau, j.neu, j.w ?? 0, j.m ?? 0, j.x1 ?? 0, j.x7 ?? 0, j.x30 ?? 0, j.acc, j.wa ?? 0, j.ma ?? 0, j.o, j.an ?? 0, j.ac ?? 0]), by: Object.fromEntries([1, 7, 30].map(n => [n, { ev: add(n, 'ev'), gov: add(n, 'gov'), plat: add(n, 'plat'), made: made(n), was: made(n, 1) }])) };
    this.held = [now, o]; return o;
  }
  // ---------- adverts ----------
  adverts() { const s: Record<string, number[]> = {}, w: Record<string, number[]> = {}, d = today(); for (const r of this.q('SELECT d, j FROM d')) for (const [k, v] of Object.entries((JSON.parse(r.j) as Day).ad)) { s[k] = (s[k] ?? [0, 0, 0]).map((q, i) => q + v[i]); if (r.d > d - 7) w[k] = (w[k] ?? [0, 0, 0]).map((q, i) => q + v[i]); } return this.list().map(a => ({ ...a, sum: s[a.id] ?? [0, 0, 0], week: w[a.id] ?? [0, 0, 0] })).sort((a, b) => b.made - a.made); }
  save(m: any): { id?: string; error?: string } {
    const x = num(m.x, 38.7, 48.8), y = num(m.y, 29, 37.5), t = text(m.t, 40), old = this.list().find(a => a.id === m.id), url = text(m.url, 300), logo = typeof m.logo === 'string' ? m.logo : ''; if (!(x && y) || t.length < 2 || !/^IQ-[A-Z]{2}$/.test(m.g) || !(m.b || m.near)) return { error: 'bad' };
    if (logo && !/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]{20,40000}$/.test(logo)) return { error: 'logo' }; if (url && !/^https:\/\/[^\s"'<>]+$/.test(url)) return { error: 'url' }; if (!old && this.list().length >= 500) return { error: 'wait' };
    const poly = Array.isArray(m.poly) ? m.poly.slice(0, 80).filter((p: any) => Array.isArray(p) && Math.abs(p[0] - x) < .01 && Math.abs(p[1] - y) < .01).map((p: any) => [+p[0].toFixed(6), +p[1].toFixed(6)]) : []; if (m.b && poly.length < 4) return { error: 'poly' };
    const from = num(m.from, 0, 1e14, 0), to = num(m.to, 0, 1e14, 0); if (!(to > from)) return { error: 'dates' };
    const a: Ad = { id: old?.id ?? crypto.randomUUID().slice(0, 8), on: m.on !== false, b: !!m.b, near: !!m.near, t, s: text(m.s, 90), col: /^#[0-9a-f]{6}$/i.test(m.col) ? m.col : '#0a7f8c', logo, ph: text(m.ph, 20).replace(/[^+\d]/g, ''), url, x: +x.toFixed(6), y: +y.toFixed(6), g: m.g, r: Math.round(num(m.r, 50, 1500, 300)), from, to, poly, h: Math.round(num(m.h, 3, 500, 10)), m: NAME.test(m.m) ? m.m : 'coin', k: NAME.test(m.k) ? m.k : 'other', made: old?.made ?? Date.now() };
    this.q('INSERT OR REPLACE INTO a VALUES(?,?)', a.id, JSON.stringify(a)); this.bump(); return { id: a.id };
  }
  drop(id: string) { const a = this.list().find(q => q.id === id); this.q('DELETE FROM a WHERE id = ?', id); this.bump(); return a?.t ?? ''; }
  private bump() { this.ads = undefined; this.set('rev', (this.get<number>('rev') ?? 0) + 1); }
}
