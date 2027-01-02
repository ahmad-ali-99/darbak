/** Family and trip groups. Your place goes out only while "share" is on, and only to this group's open phones. */
import { base } from './live';
import { S, save } from './store';
import { level } from './art';
export interface Person { id: string; n: string; l: number; f?: string; on: boolean; /** hears voices now */ ears?: boolean; share: boolean; u?: number; p?: [number, number, number, number, number] }
export interface Saved { code: string; kind: 'family' | 'trip'; name: string; k: string; share: boolean; /** 0 or missing = until switched off */ until?: number; /** voices of this group switched off */ mute?: boolean }
/** the car's own page stays quiet: the phone already speaks through the car */
const CAR = new URLSearchParams(location.search).has('car');
export class Circle {
  people = new Map<string, Person>(); /** closed to new people; only who made the group may change it */ lock = false; you = ''; owner = ''; exp = 0; open = false; /** who is speaking now */ speaker = ''; /** the last message, kept only here */ heard: { id: string; at: number; d: ArrayBuffer[] } | null = null; private ws?: WebSocket; private tries = 0; private dead = false; private timer = 0; private ping = 0; private last = 0;
  constructor(public g: Saved) { if (g.share && g.until && g.until <= Date.now()) { g.share = false; g.until = 0; save(); } this.connect(); this.arm(); }
  private connect = () => {
    if (this.dead || !base()) return; clearTimeout(this.timer); const ws = this.ws = new WebSocket(`${base().replace(/^http/, 'ws')}/group/${this.g.code}?k=${this.g.k}`); let was = false; ws.binaryType = 'arraybuffer';
    ws.onopen = () => { was = true; this.asked.clear(); this.tries = 0; this.open = true; this.hello(); clearInterval(this.ping); this.ping = window.setInterval(() => ws.send('ping'), 25000); };
    ws.onmessage = e => { if (e.data === 'pong') return; if (typeof e.data !== 'string') { if (this.speaker && this.speaker !== this.you && this.heard) { if (this.heard.d.length < 170) this.heard.d.push(e.data); on.sound(this, e.data); } return; } const m = JSON.parse(e.data);
      if (m.t === 'talk') { const was = this.speaker; this.speaker = m.on ? m.id : ''; if (m.on && m.id !== this.you) this.heard = { id: m.id, at: Date.now(), d: [] }; return on.talk(this, m.id, m.on, was); }
      if (m.t === 'busy') return on.busy(this, m.id);
      if (m.t === 'give') { if (S.prof.pic) this.send({ t: 'pic', d: S.prof.pic }); return; }
      if (m.t === 'pic') { pics.set(m.f, m.d); return on.change(); }
      if (m.t === 'g') { this.you = m.you; this.owner = m.owner; this.lock = !!m.lock; this.exp = m.exp; this.people = new Map(m.m.map((q: Person) => [q.id, q])); if (this.g.name !== m.name || this.g.kind !== m.kind) { this.g.name = m.name; this.g.kind = m.kind; save(); } on.ready(); }
      else if (m.t === 'm') { const fresh = !this.people.has(m.m.id); this.people.set(m.m.id, m.m); if (fresh) on.joined(this, m.m); } else if (m.t === 'p') { const q = this.people.get(m.id); if (q) { on.moved(this, q, m.p); q.p = m.p; q.on = q.share = true; } } else if (m.t === 'l') this.people.delete(m.id); else if (m.t === 'o') this.owner = m.owner; else if (m.t === 'lock') this.lock = m.on;
      if (m.t === 'g' || m.t === 'm') for (const q of this.people.values()) if (q.f && q.id !== this.you && !pics.has(q.f) && !this.asked.has(q.f)) { this.asked.add(q.f); this.send({ t: 'want', id: q.id }); }
      on.change(); };
    ws.onclose = async e => { if (this.ws !== ws || this.dead) return; this.open = false; if (this.speaker) { const s = this.speaker; this.speaker = ''; on.talk(this, s, false, s); } clearInterval(this.ping); on.change(); if (e.code === 4000 || e.code === 4001 || e.code === 4003) return forget(this, e.code === 4001 ? 'kicked' : e.code === 4003 ? 'locked' : 'ended'); this.tries++;
      if (!was && this.tries % 3 === 0 && navigator.onLine) { const r = await fetch(`${base()}/api/peek`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: this.g.code }) }).catch(() => null); if (r?.status === 404) return forget(this, 'ended'); if (!this.you && r?.ok && (await r.json().catch(() => ({}))).lock) return forget(this, 'locked'); }
      this.timer = window.setTimeout(this.connect, Math.min(30000, 1000 * 2 ** this.tries)); };
  };
  private send(o: object) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }
  hello() { this.send({ t: 'hello', n: S.prof.n, f: S.prof.f, l: level(S.pts), share: this.g.share, u: this.g.until ?? 0, ears: !CAR && !this.g.mute }); this.last = 0; }
  ears(v: boolean) { this.g.mute = !v; save(); this.send({ t: 'ears', on: v }); const q = this.people.get(this.you); if (q) q.ears = v; }
  /** how many others would hear me now */
  listeners() { return [...this.people.values()].filter(q => q.id !== this.you && q.on && q.ears).length; }
  talk(v: boolean) { this.send({ t: 'talk', on: v }); }
  sound(b: ArrayBuffer) { if (this.ws?.readyState === 1 && this.ws.bufferedAmount < 60_000) this.ws.send(b); }
  /** minutes: 0 = until switched off */
  share(v: boolean, minutes = 0) { this.g.share = v; this.g.until = v && minutes ? Date.now() + minutes * 60_000 : 0; save(); clearTimeout(this.stop); this.arm(); this.send({ t: 'share', on: v, u: this.g.until }); this.last = 0; const q = this.people.get(this.you); if (q) q.share = v; }
  pos(x: number, y: number, h: number, v: number) { const now = Date.now(); if (!this.g.share || this.g.until && now >= this.g.until || !this.open || now - this.last < (v > 1 ? 4000 : 30000)) return; this.last = now; this.send({ t: 'pos', x, y, h: Math.max(0, h), v: v * 3.6 }); }
  private stop = 0; private asked = new Set<string>();
  /** the countdown runs on the phone, and the server refuses anything later too */
  private arm() { clearTimeout(this.stop); const u = this.g.until; if (this.g.share && u) this.stop = window.setTimeout(() => { if (this.g.share && this.g.until === u) { this.share(false); on.timeup(this); on.change(); } }, Math.max(0, Math.min(u - Date.now(), 2 ** 31 - 1))); }
  setLock(on: boolean) { this.send({ t: 'lock', on }); }
  kick(id: string) { this.send({ t: 'kick', id }); }
  leave() { this.send({ t: 'leave' }); this.close(); }
  close() { this.dead = true; clearTimeout(this.stop); clearTimeout(this.timer); clearInterval(this.ping); this.ws?.close(); }
  wake() { if (!this.open && !this.dead) { this.tries = 0; this.connect(); } }
}
/** photos of the people in my groups, kept in memory only */
export const pics = new Map<string, string>();
export const circles = new Map<string, Circle>(), on = { /** connected: send where we are at once */ ready() {}, change() {}, joined(_c: Circle, _p: Person) {}, moved(_c: Circle, _p: Person, _n: Person['p']) {}, timeup(_c: Circle) {}, sound(_c: Circle, _b: ArrayBuffer) {}, talk(_c: Circle, _id: string, _on: boolean, _was: string) {}, busy(_c: Circle, _id: string) {}, over(_c: Circle, _why: 'kicked' | 'ended' | 'locked') {} };
function forget(c: Circle, why: 'kicked' | 'ended' | 'locked') { c.close(); circles.delete(c.g.code); S.groups = S.groups.filter(g => g.code !== c.g.code); save(); on.over(c, why); on.change(); }
/** keep open connections in step with the saved list (also after a sync from another phone) */
export function sync() { for (const [k, c] of circles) if (!S.groups.some(g => g.code === k)) { c.close(); circles.delete(k); } for (const g of S.groups) if (!circles.has(g.code)) circles.set(g.code, new Circle(g)); on.change(); }
export function add(code: string, kind: 'family' | 'trip', name: string, share = true, until = 0) { if (!S.groups.some(g => g.code === code)) { const k = [...crypto.getRandomValues(new Uint8Array(24))].map(x => x.toString(16).padStart(2, '0')).join(''); S.groups.push({ code, kind, name, k, share, until }); save(); } sync(); }
export function leave(code: string) { circles.get(code)?.leave(); circles.delete(code); S.groups = S.groups.filter(g => g.code !== code); save(); on.change(); }
export const sharing = () => [...circles.values()].filter(c => c.g.share);
addEventListener('online', () => circles.forEach(c => c.wake())); document.addEventListener('visibilitychange', () => { if (!document.hidden) circles.forEach(c => c.wake()); });
