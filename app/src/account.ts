/** Account and sync. The password never leaves the phone: it becomes two keys, one to sign in, one to lock the data.
 *  The server keeps only locked data, so nobody there can read where your home is. */
import { base } from './live';
import { byCode, byPass, fresh, hex, lock, open, te, un, userName } from './keys';
export { userName };
import { S, save, same, onSave, type Spot } from './store';
interface Mine { u: string; token: string; dk: string; rev: number }
const KEY = 'darbak-acc'; export let mine: Mine | null = JSON.parse(localStorage.getItem(KEY) ?? 'null');
const keep = () => mine ? localStorage.setItem(KEY, JSON.stringify(mine)) : localStorage.removeItem(KEY);
export class Fail extends Error {}
const SAY: Record<string, string> = { taken: 'هذا الاسم مستخدم، اختر اسمًا آخر', wrong: 'الاسم أو كلمة المرور غير صحيحة', wait: 'محاولات كثيرة. انتظر قليلًا ثم حاول مجددًا', name: 'الاسم من 3 إلى 20 حرفًا أو رقمًا، من دون مسافات', signin: 'سجّل الدخول من جديد', none: 'لا توجد مجموعة بهذا الرمز', secret: 'لا تُضاف المواقع الأمنية والعسكرية حفاظًا على السلامة', no: 'هذه الصفحة للمراجعين فقط', off: 'هذا الحساب موقوف. راسلنا من «المساعدة والملاحظات»' };
export async function post(op: string, body: object): Promise<any> {
  if (!base()) throw new Fail('الخدمة غير متاحة حاليًا'); let r: Response; try { r = await fetch(`${base()}/api/${op}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) }); } catch { throw new Fail('يلزم الاتصال بالإنترنت'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Fail(SAY[j.error] ?? 'حدث خطأ، حاول مجددًا'), { code: j.error, j }); return j;
}
// what follows you from phone to phone
const pack = () => ({ home: S.home, work: S.work, saved: S.saved.slice(0, 300), prof: S.prof, pts: S.pts, trips: S.trips, groups: S.groups, avoid: S.avoid });
let sent = '';
function merge(d: any, join: boolean) {
  const all: Spot[] = join ? [...(d.saved ?? []), ...S.saved] : d.saved ?? S.saved; S.saved = all.filter((s, i) => all.findIndex(q => same(q, s)) === i); S.home = d.home ?? (join ? S.home : undefined); S.work = d.work ?? (join ? S.work : undefined);
  S.prof = { ...S.prof, ...d.prof }; S.pts = Math.max(S.pts, d.pts ?? 0); if ((d.trips?.m ?? 0) > S.trips.m) S.trips = d.trips; const g = [...(d.groups ?? []), ...(join ? S.groups : [])]; S.groups = g.filter((x: any, i: number) => g.findIndex((q: any) => q.code === x.code) === i); S.avoid = d.avoid ?? S.avoid; save();
}
export async function signup(u: string, p: string): Promise<string> { const text = JSON.stringify(pack()), f = await fresh(u, p, text), j = await post('signup', f.body); mine = { u: userName(u), token: j.token, dk: hex(f.dk), rev: j.rev }; sent = text; keep(); return f.code; }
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
