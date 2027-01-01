/** Family and trip groups. Your place goes out only while "share" is on, and only to this group's open phones. */
import { base } from './live';
import { S, save } from './store';
import { level } from './art';
export interface Person { id: string; n: string; c: number; a: number; l: number; on: boolean; share: boolean; p?: [number, number, number, number, number] }
export interface Saved { code: string; kind: 'family' | 'trip'; name: string; k: string; share: boolean }
export class Circle {
  people = new Map<string, Person>(); you = ''; owner = ''; exp = 0; open = false; private ws?: WebSocket; private tries = 0; private dead = false; private timer = 0; private ping = 0; private last = 0;
  constructor(public g: Saved) { this.connect(); }
  private connect = () => {
    if (this.dead || !base()) return; clearTimeout(this.timer); const ws = this.ws = new WebSocket(`${base().replace(/^http/, 'ws')}/group/${this.g.code}?k=${this.g.k}`); let was = false;
    ws.onopen = () => { was = true; this.tries = 0; this.open = true; this.hello(); clearInterval(this.ping); this.ping = window.setInterval(() => ws.send('ping'), 25000); };
    ws.onmessage = e => { if (e.data === 'pong') return; const m = JSON.parse(e.data);
      if (m.t === 'g') { this.you = m.you; this.owner = m.owner; this.exp = m.exp; this.people = new Map(m.m.map((q: Person) => [q.id, q])); if (this.g.name !== m.name || this.g.kind !== m.kind) { this.g.name = m.name; this.g.kind = m.kind; save(); } on.ready(); }
      else if (m.t === 'm') { const fresh = !this.people.has(m.m.id); this.people.set(m.m.id, m.m); if (fresh) on.joined(this, m.m); } else if (m.t === 'p') { const q = this.people.get(m.id); if (q) { on.moved(this, q, m.p); q.p = m.p; q.on = q.share = true; } } else if (m.t === 'l') this.people.delete(m.id); else if (m.t === 'o') this.owner = m.owner; on.change(); };
    ws.onclose = async e => { if (this.ws !== ws || this.dead) return; this.open = false; clearInterval(this.ping); on.change(); if (e.code === 4000 || e.code === 4001) return forget(this, e.code === 4001 ? 'kicked' : 'ended'); this.tries++;
      if (!was && this.tries % 3 === 0 && navigator.onLine) { const r = await fetch(`${base()}/api/peek`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: this.g.code }) }).catch(() => null); if (r?.status === 404) return forget(this, 'ended'); }
      this.timer = window.setTimeout(this.connect, Math.min(30000, 1000 * 2 ** this.tries)); };
  };
  private send(o: object) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }
  hello() { this.send({ t: 'hello', n: S.prof.n, c: S.prof.c, a: S.prof.a, l: level(S.pts), share: this.g.share }); this.last = 0; }
  share(v: boolean) { this.g.share = v; save(); this.send({ t: 'share', on: v }); this.last = 0; const q = this.people.get(this.you); if (q) q.share = v; }
  pos(x: number, y: number, h: number, v: number) { const now = Date.now(); if (!this.g.share || !this.open || now - this.last < (v > 1 ? 4000 : 30000)) return; this.last = now; this.send({ t: 'pos', x, y, h: Math.max(0, h), v: v * 3.6 }); }
  kick(id: string) { this.send({ t: 'kick', id }); }
  leave() { this.send({ t: 'leave' }); this.close(); }
  close() { this.dead = true; clearTimeout(this.timer); clearInterval(this.ping); this.ws?.close(); }
  wake() { if (!this.open && !this.dead) { this.tries = 0; this.connect(); } }
}
export const circles = new Map<string, Circle>(), on = { /** connected: send where we are at once */ ready() {}, change() {}, joined(_c: Circle, _p: Person) {}, moved(_c: Circle, _p: Person, _n: Person['p']) {}, over(_c: Circle, _why: 'kicked' | 'ended') {} };
function forget(c: Circle, why: 'kicked' | 'ended') { c.close(); circles.delete(c.g.code); S.groups = S.groups.filter(g => g.code !== c.g.code); save(); on.over(c, why); on.change(); }
/** keep open connections in step with the saved list (also after a sync from another phone) */
export function sync() { for (const [k, c] of circles) if (!S.groups.some(g => g.code === k)) { c.close(); circles.delete(k); } for (const g of S.groups) if (!circles.has(g.code)) circles.set(g.code, new Circle(g)); on.change(); }
export function add(code: string, kind: 'family' | 'trip', name: string) { if (!S.groups.some(g => g.code === code)) { const k = [...crypto.getRandomValues(new Uint8Array(24))].map(x => x.toString(16).padStart(2, '0')).join(''); S.groups.push({ code, kind, name, k, share: true }); save(); } sync(); }
export function leave(code: string) { circles.get(code)?.leave(); circles.delete(code); S.groups = S.groups.filter(g => g.code !== code); save(); on.change(); }
export const sharing = () => [...circles.values()].filter(c => c.g.share);
addEventListener('online', () => circles.forEach(c => c.wake())); document.addEventListener('visibilitychange', () => { if (!document.hidden) circles.forEach(c => c.wake()); });
