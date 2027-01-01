/** Account and sync. The password never leaves the phone: it becomes two keys, one to sign in, one to lock the data.
 *  The server keeps only locked data, so nobody there can read where your home is. */
import { base } from './live';
import { S, save, same, onSave, type Spot } from './store';
interface Mine { u: string; token: string; dk: string; rev: number }
const KEY = 'darbak-acc'; export let mine: Mine | null = JSON.parse(localStorage.getItem(KEY) ?? 'null');
const keep = () => mine ? localStorage.setItem(KEY, JSON.stringify(mine)) : localStorage.removeItem(KEY);
const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join(''), un = (s: string) => new Uint8Array((s.match(/../g) ?? []).map(x => parseInt(x, 16))), te = new TextEncoder();
const b64 = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); }, ub = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export class Fail extends Error {}
const SAY: Record<string, string> = { taken: 'هذا الاسم مستخدم، اختر اسمًا آخر', wrong: 'الاسم أو كلمة المرور غير صحيحة', wait: 'محاولات كثيرة. انتظر قليلًا ثم حاول مجددًا', name: 'الاسم من 3 إلى 20 حرفًا أو رقمًا، من دون مسافات', signin: 'سجّل الدخول من جديد', none: 'لا توجد مجموعة بهذا الرمز', secret: 'لا تُضاف المواقع الأمنية والعسكرية حفاظًا على السلامة', no: 'هذه الصفحة للمراجعين فقط' };
export async function post(op: string, body: object): Promise<any> {
  if (!base()) throw new Fail('الخدمة غير متاحة حاليًا'); let r: Response; try { r = await fetch(`${base()}/api/${op}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) }); } catch { throw new Fail('يلزم الاتصال بالإنترنت'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Fail(SAY[j.error] ?? 'حدث خطأ، حاول مجددًا'), { code: j.error, j }); return j;
}
export const userName = (u: string) => u.normalize('NFKC').toLowerCase().trim();
async function keys(secret: string, salt: string, rounds: number) { const k = await crypto.subtle.importKey('raw', te.encode(secret.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']), b = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: te.encode(salt), iterations: rounds }, k, 512)); return { auth: hex(b.slice(0, 32)), lock: b.slice(32) }; }
const byPass = (u: string, p: string) => keys(p, 'darbak/pass/' + userName(u), 600_000), byCode = (u: string, c: string) => keys(c.toUpperCase().replace(/[^A-Z0-9]/g, ''), 'darbak/code/' + userName(u), 100_000);
async function lock(k: Uint8Array, d: Uint8Array) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await crypto.subtle.importKey('raw', k as BufferSource, 'AES-GCM', false, ['encrypt']), d as BufferSource); const o = new Uint8Array(12 + c.byteLength); o.set(iv); o.set(new Uint8Array(c), 12); return b64(o); }
async function open(k: Uint8Array, s: string) { const b = ub(s); return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await crypto.subtle.importKey('raw', k as BufferSource, 'AES-GCM', false, ['decrypt']), b.slice(12))); }
// what follows you from phone to phone
const pack = () => ({ home: S.home, work: S.work, saved: S.saved.slice(0, 300), prof: S.prof, pts: S.pts, trips: S.trips, groups: S.groups, avoid: S.avoid });
let sent = '';
function merge(d: any, join: boolean) {
  const all: Spot[] = join ? [...(d.saved ?? []), ...S.saved] : d.saved ?? S.saved; S.saved = all.filter((s, i) => all.findIndex(q => same(q, s)) === i); S.home = d.home ?? (join ? S.home : undefined); S.work = d.work ?? (join ? S.work : undefined);
  S.prof = { ...S.prof, ...d.prof }; S.pts = Math.max(S.pts, d.pts ?? 0); if ((d.trips?.m ?? 0) > S.trips.m) S.trips = d.trips; const g = [...(d.groups ?? []), ...(join ? S.groups : [])]; S.groups = g.filter((x: any, i: number) => g.findIndex((q: any) => q.code === x.code) === i); S.avoid = d.avoid ?? S.avoid; save();
}
export async function signup(u: string, p: string): Promise<string> {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', code = [...crypto.getRandomValues(new Uint8Array(20))].map((b, i) => (i && i % 5 === 0 ? '-' : '') + A[b % A.length]).join(''), dk = crypto.getRandomValues(new Uint8Array(32)), [a, r] = await Promise.all([byPass(u, p), byCode(u, code)]), text = JSON.stringify(pack());
  const j = await post('signup', { u, a: a.auth, r: r.auth, wp: await lock(a.lock, dk), wr: await lock(r.lock, dk), data: await lock(dk, te.encode(text)) }); mine = { u: userName(u), token: j.token, dk: hex(dk), rev: j.rev }; sent = text; keep(); return code;
}
export async function login(u: string, p: string) { const a = await byPass(u, p), j = await post('login', { u, a: a.auth }), dk = await open(a.lock, j.w); mine = { u: userName(u), token: j.token, dk: hex(dk), rev: j.rev }; keep(); merge(JSON.parse(new TextDecoder().decode(await open(dk, j.data))), true); await push(); }
export async function recover(u: string, code: string, p: string) { const r = await byCode(u, code); let j; try { j = await post('recover', { u, r: r.auth }); } catch (e: any) { throw e.code === 'wrong' ? new Fail('الاسم أو رمز الاسترداد غير صحيح') : e; } const dk = await open(r.lock, j.w), a = await byPass(u, p); await post('rekey', { u, token: j.token, a: a.auth, wp: await lock(a.lock, dk) }); mine = { u: userName(u), token: j.token, dk: hex(dk), rev: j.rev }; keep(); merge(JSON.parse(new TextDecoder().decode(await open(dk, j.data))), true); await push(); }
async function push(again = true): Promise<void> {
  if (!mine) return; const text = JSON.stringify(pack()); if (text === sent) return;
  try { const j = await post('push', { u: mine.u, token: mine.token, rev: mine.rev, data: await lock(un(mine.dk), te.encode(text)) }); mine.rev = j.rev; sent = text; keep(); }
  catch (e: any) { if (e.code === 'newer' && again && mine) { mine.rev = e.j.rev; merge(JSON.parse(new TextDecoder().decode(await open(un(mine.dk), e.j.data))), true); return push(false); } if (e.code === 'signin') { mine = null; keep(); } }
}
export async function pull() { if (!mine) return; try { const j = await post('pull', { u: mine.u, token: mine.token, rev: mine.rev }); if (j.data && mine) { mine.rev = j.rev; merge(JSON.parse(new TextDecoder().decode(await open(un(mine.dk), j.data))), false); sent = JSON.stringify(pack()); keep(); } else await push(); } catch (e: any) { if (e.code === 'signin') { mine = null; keep(); } } }
export async function logout() { const m = mine; mine = null; sent = ''; keep(); if (m) await post('logout', { u: m.u, token: m.token }).catch(() => {}); }
export async function erase(p: string) { if (!mine) return; const a = await byPass(mine.u, p); await post('delete', { u: mine.u, token: mine.token, a: a.auth }); mine = null; sent = ''; keep(); }
let t = 0; onSave(() => { if (mine) { clearTimeout(t); t = window.setTimeout(push, 4000); } });
