/** Live channel: one socket per governorate in view. Only changes travel. */
export interface Report { id: string; k: string; x: number; y: number; key: number; at: number; exp: number; up: number; down: number }
export type Speed = [key: number, kph: number, cars: number];
let BASE = '';
export let enabled = false;
export type Driver = [id: string, x: number, y: number, h: number, v: number, a: number, c: number, l: number];
let self = '';
export const base = () => BASE;
export const configure = (u?: string) => { BASE = (u ?? '').replace(/\/$/, ''); enabled = !!BASE; };
type Ev = { report: (r: Report, fresh: boolean) => void; gone: (id: string) => void; speeds: (s: Speed[], room: string) => void; reset: (room: string) => void; fade: (room: string) => void; usual: (s: [number, number][]) => void; drivers: (room: string, d: Driver[]) => void; state: () => void };
export const on: Ev = { report() {}, gone() {}, speeds() {}, reset() {}, fade() {}, usual() {}, drivers() {}, state() {} };
export let lastMsg = 0;
class Room {
  ws?: WebSocket; tries = 0; dead = false; open = false; timer = 0; ping = 0; seen = 0; private q: string[] = [];
  constructor(public id: string) { this.connect(); }
  connect = () => {
    if (this.dead) return; clearTimeout(this.timer);
    const ws = this.ws = new WebSocket(`${BASE.replace(/^http/, 'ws')}/live/${this.id}?v=k2` /* road ids are permanent, so one room serves every map release */);
    ws.onopen = () => { this.tries = 0; this.open = true; this.seen = Date.now(); this.q.splice(0).forEach(m => ws.send(m)); on.state(); clearInterval(this.ping); this.ping = window.setInterval(() => { if (Date.now() - this.seen > 45000) return ws.close(); ws.send('ping'); }, 20000); };
    ws.onmessage = e => { this.seen = lastMsg = Date.now(); if (e.data === 'pong') return; const m = JSON.parse(e.data);
      if (m.t === 'snap') { on.reset(this.id); m.r.forEach((r: Report) => on.report(r, false)); on.speeds(m.s, this.id); on.usual(m.h ?? []); } else if (m.t === 'r') on.report(m.r, m.n); else if (m.t === 'x') on.gone(m.id); else if (m.t === 's') on.speeds(m.s, this.id); else if (m.t === 'h') on.usual(m.h); else if (m.t === 'me') self = m.id; else if (m.t === 'd') on.drivers(this.id, m.d.filter((q: Driver) => q[0] !== self)); else if (m.t === 'sr') on.fade(this.id); else if (m.t === 'err') errors(m.m); on.state(); };
    ws.onclose = () => { if (this.ws !== ws) return; this.open = false; clearInterval(this.ping); on.state(); if (!this.dead) this.timer = window.setTimeout(this.connect, Math.min(30000, 800 * 2 ** this.tries++) * (.7 + Math.random() * .6)); };
  };
  send(m: object, keep = false) { const s = JSON.stringify(m); if (this.open) this.ws!.send(s); else if (keep) this.q.push(s); }
  close() { this.dead = true; clearTimeout(this.timer); clearInterval(this.ping); this.ws?.close(); }
}
let errors: (m: string) => void = () => {}; export const onError = (f: typeof errors) => { errors = f; };
const rooms = new Map<string, Room>();
export function watch(ids: string[]) {
  if (!enabled) return; for (const [k, r] of rooms) if (!ids.includes(k)) { r.close(); rooms.delete(k); on.reset(k); }
  for (const k of ids) if (!rooms.has(k)) rooms.set(k, new Room(k)); on.state();
}
export const state = () => !enabled ? 'off' : [...rooms.values()].some(r => r.open) ? 'on' : 'down';
export const report = (room: string, r: { k: string; x: number; y: number; key: number }) => rooms.get(room)?.send({ t: 'rep', ...r }, true);
export const vote = (room: string, id: string, up: boolean) => rooms.get(room)?.send({ t: 'vote', id, up }, true);
export const speeds = (room: string, s: [number, number][]) => rooms.get(room)?.send({ t: 'spd', s });
/** null = stop being seen */
export const beSeen = (room: string, d: number[] | null) => rooms.get(room)?.send({ t: 'drv', d: d ?? [] });
export const wake = () => rooms.forEach(r => { if (!r.open) { r.tries = 0; r.connect(); } });
addEventListener('online', wake); document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
