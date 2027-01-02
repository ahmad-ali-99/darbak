/** From password to keys. Shared by the app and the management page, so one account opens both. */
export const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join(''), un = (s: string) => new Uint8Array((s.match(/../g) ?? []).map(x => parseInt(x, 16))), te = new TextEncoder();
export const b64 = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); }, ub = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const userName = (u: string) => u.normalize('NFKC').toLowerCase().trim();
export async function keys(secret: string, salt: string, rounds: number) { const k = await crypto.subtle.importKey('raw', te.encode(secret.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']), b = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: te.encode(salt), iterations: rounds }, k, 512)); return { auth: hex(b.slice(0, 32)), lock: b.slice(32) }; }
export const byPass = (u: string, p: string) => keys(p, 'darbak/pass/' + userName(u), 600_000), byCode = (u: string, c: string) => keys(c.toUpperCase().replace(/[^A-Z0-9]/g, ''), 'darbak/code/' + userName(u), 100_000);
export async function lock(k: Uint8Array, d: Uint8Array) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await crypto.subtle.importKey('raw', k as BufferSource, 'AES-GCM', false, ['encrypt']), d as BufferSource); const o = new Uint8Array(12 + c.byteLength); o.set(iv); o.set(new Uint8Array(c), 12); return b64(o); }
export async function open(k: Uint8Array, s: string) { const b = ub(s); return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await crypto.subtle.importKey('raw', k as BufferSource, 'AES-GCM', false, ['decrypt']), b.slice(12))); }
/** everything a new account needs; code is the recovery code, shown once */
export async function fresh(u: string, p: string, text: string) {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', code = [...crypto.getRandomValues(new Uint8Array(20))].map((b, i) => (i && i % 5 === 0 ? '-' : '') + A[b % A.length]).join(''), dk = crypto.getRandomValues(new Uint8Array(32)), [a, r] = await Promise.all([byPass(u, p), byCode(u, code)]);
  return { code, dk, body: { u, a: a.auth, r: r.auth, wp: await lock(a.lock, dk), wr: await lock(r.lock, dk), data: await lock(dk, te.encode(text)) } };
}
