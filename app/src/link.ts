/** Reads a place out of whatever other apps send: geo links, Google, Waze, Apple and OpenStreetMap links, plus codes, bare numbers, or plain words. */
export type Found = { x: number; y: number; n: string } | { q: string } | { short: string } | { group: string } | null;
const ok = (y: number, x: number) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(y) <= 90 && Math.abs(x) <= 180 && !(x === 0 && y === 0);
const N = '(-?\\d{1,3}(?:\\.\\d+)?)', PAIR = new RegExp(`^\\s*(?:loc:)?${N}\\s*[,،]\\s*\\+?${N}\\s*(?:\\((.*)\\))?\\s*$`), dec = (s: string) => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; } };
const pair = (s: string | null | undefined, n = '') => { const m = s ? PAIR.exec(s) : null; return m && ok(+m[1], +m[2]) ? { y: +m[1], x: +m[2], n: (m[3] || n).trim() } : null; };
const B32 = '0123456789bcdefghjkmnpqrstuvwxyz', OLC = '23456789CFGHJMPQRVWX';
function geohash(h: string) { let a = [-180, 180], b = [-90, 90], e = true; for (const c of h) { const v = B32.indexOf(c); if (v < 0) return null; for (let i = 4; i >= 0; i--) { const r = e ? a : b, m = (r[0] + r[1]) / 2; r[v >> i & 1 ? 0 : 1] = m; e = !e; } } return { x: (a[0] + a[1]) / 2, y: (b[0] + b[1]) / 2, n: '' }; }
/** "8H3F+X2 بغداد" or the full form; a short one is completed from where we are */
export function plus(s: string, near: { x: number; y: number }) {
  const m = /(?:^|\s)([2-9CFGHJMPQRVWX]{4,8})\+([2-9CFGHJMPQRVWX]{2,3})(?=$|[\s,،])/i.exec(s); if (!m) return null; let c = (m[1] + m[2]).toUpperCase(); const short = 8 - m[1].length; if (short % 2) return null;
  const size = [20, 20, 1, 1, .05, .05, .0025, .0025, .000125, .000125]; if (short) { let y = near.y + 90, x = near.x + 180, p = ''; for (let i = 0; i < short; i += 2) { const a = Math.floor(y / size[i]), b = Math.floor(x / size[i]); p += OLC[a] + OLC[b]; y -= a * size[i]; x -= b * size[i]; } c = p + c; }
  let y = -90, x = -180; for (let i = 0; i < 10; i += 2) { y += OLC.indexOf(c[i]) * size[i]; x += OLC.indexOf(c[i + 1]) * size[i]; } y += size[8] / 2; x += size[8] / 2;
  if (short) { const w = size[short - 2]; if (y - near.y > w / 2) y -= w; else if (near.y - y > w / 2) y += w; if (x - near.x > w / 2) x -= w; else if (near.x - x > w / 2) x += w; } return ok(y, x) ? { x, y, n: s.replace(m[0], ' ').replace(/^[\s,،]+|[\s,،]+$/g, '') } : null;
}
export function read(text: string, near: { x: number; y: number }): Found {
  const s = text.trim(); if (!s) return null;
  if (/^(geo|google\.navigation):/i.test(s)) {
    const [head, qs = ''] = s.replace(/^google\.navigation:(?:\/\/)?\??/i, 'geo:0,0?').replace(/^geo:(?:\/\/)?/i, '').split('?'), q = dec(/(?:^|&)q=([^&]*)/.exec(qs)?.[1] ?? ''), label = /\(([^()]*(?:\([^()]*\)[^()]*)*)\)\s*$/.exec(q)?.[1] ?? '';
    return pair(q) ?? pair(head.split(';')[0], label) ?? (q ? plus(q, near) ?? { q } : null);
  }
  // what a taxi or delivery app sends its driver to
  if (/^waze:/i.test(s)) { const P = new URLSearchParams(s.split('?')[1] ?? ''); return pair(P.get('ll') ?? P.get('to')?.replace(/^ll\./, ''), P.get('q') ?? '') ?? (P.get('q') ? { q: P.get('q')! } : null); }
  const url = /https?:\/\/[^\s<>"]+/i.exec(s)?.[0];
  if (url) {
    let u: URL; try { u = new URL(url); } catch { return null; } const h = u.hostname, P = u.searchParams, path = dec(u.pathname), before = s.slice(0, s.indexOf(url)).replace(/[\s:،,-]+$/, '').split('\n').map(v => v.trim()).filter(Boolean)[0] ?? '', name = before.length <= 80 ? before : '';
    if (/ahmad-ali-99\.github\.io$/.test(h)) { const a = /#p=(-?[\d.]+),(-?[\d.]+),?(.*)/.exec(u.hash), g = /#g=([A-Za-z0-9]{8})/.exec(u.hash); return g ? { group: g[1] } : a && ok(+a[1], +a[2]) ? { y: +a[1], x: +a[2], n: dec(a[3]) } : null; }
    if (/(^|\.)goo\.gl$/.test(h) || h === 'maps.apple') return { short: url };
    if (/(^|\.)waze\.com$/.test(h)) { const g = /\/ul\/h([0-9a-z]{6,12})/.exec(path); return pair(P.get('ll') ?? P.get('to')?.replace(/^ll\./, ''), P.get('q') ?? name) ?? (g ? geohash(g[1]) : null) ?? (P.get('q') ? { q: P.get('q')! } : null); }
    if (/openstreetmap\.org$/.test(h)) { const m = /map=[\d.]+\/(-?[\d.]+)\/(-?[\d.]+)/.exec(u.hash); return pair(`${P.get('mlat')},${P.get('mlon')}`, name) ?? (m ? pair(`${m[1]},${m[2]}`, name) : null); }
    if (/(^|\.)google\.[a-z.]{2,7}$/.test(h) || h === 'maps.apple.com') {
      const place = /\/place\/([^/@]+)/.exec(path)?.[1]?.trim() ?? '', title = place && !PAIR.test(place) ? place : name, pin = /!3d(-?[\d.]+)!4d(-?[\d.]+)/.exec(url), at = /@(-?[\d.]+),(-?[\d.]+)/.exec(path), words = P.get('daddr') ?? P.get('destination') ?? P.get('q') ?? P.get('query') ?? P.get('address') ?? /\/(?:search|dir\/[^/]*)\/([^/@]+)/.exec(path)?.[1] ?? place;
      const hit = (pin && pair(`${pin[1]},${pin[2]}`, title)) || pair(words, title) || pair(P.get('ll') ?? P.get('sll') ?? P.get('coordinate') ?? P.get('center'), P.get('q') ?? title); if (hit) return hit;
      const code = plus(words, near); if (code) return code; if (words) return { q: words.split(/[,،]/)[0].trim() || words }; return at ? pair(`${at[1]},${at[2]}`, title) : null;
    }
  }
  const bare = new RegExp(`(-?\\d{1,2}\\.\\d{3,})\\s*[,،\\s]\\s*(-?\\d{1,3}\\.\\d{3,})`).exec(s); if (bare && ok(+bare[1], +bare[2])) return { y: +bare[1], x: +bare[2], n: '' };
  const code = plus(s, near); if (code) return code; if (url) return null; const line = s.split('\n')[0].trim(); return line.length > 1 && line.length < 120 ? { q: line } : null;
}
