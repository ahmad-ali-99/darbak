/** How an advert looks, the same on people's phones and in the owner's preview. */
import './adlook.css';
import { CARRIES, figure } from './solid';
type Look = { t: string; s: string; col: string; logo: string; /** the solid figure on the roof */ m?: string };
const h = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
/** writing that stays readable on the brand's colour */
export const inkOn = (c: string) => { const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(c.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }), l = .2126 * r + .7152 * g + .0722 * b; return 1.05 / (l + .05) > (l + .05) / .0565 ? '#ffffff' : '#10202a'; };
export const logoOf = (a: Look) => a.logo ? `<img src="${h(a.logo)}" alt="">` : `<b>${h((a.t || '؟')[0])}</b>`;
const bubble = (a: Look) => `<span class="bub${a.logo && !CARRIES.has(a.m ?? 'coin') ? '' : ' bare'}"><span class="bl">${logoOf(a)}</span><span class="bt"><em>إعلان</em><b>${h(a.t || 'اسم الشركة')}</b>${a.s ? `<small>${h(a.s)}</small>` : ''}</span></span>`;
/** what stands on the building: the figure, and its bubble above it */
export function stand(e: HTMLElement, a: Look, now = true) { tint(e, a.col); e.innerHTML = bubble(a); if (now) e.append(figure(a)); return e; }
export function tint(e: HTMLElement, c: string) { e.style.setProperty('--c', c); e.style.setProperty('--on', inkOn(c)); }
/** pushed out by a hand's width on every side, so the brand's colour covers the walls and not only the roof */
export function wrap(p: [number, number][], m = .45): [number, number][] {
  const q = p.slice(0, -1), n = q.length; if (n < 3) return p; const ky = 111195, kx = ky * Math.cos(q[0][1] * Math.PI / 180), v = q.map(([x, y]) => [(x - q[0][0]) * kx, (y - q[0][1]) * ky]), area = v.reduce((s, [x, y], i) => { const [a, b] = v[(i + 1) % n]; return s + x * b - a * y; }, 0), d = area > 0 ? m : -m;
  const o = v.map(([x, y], i) => { const [ax, ay] = v[(i + n - 1) % n], [bx, by] = v[(i + 1) % n], l1 = Math.hypot(x - ax, y - ay) || 1, l2 = Math.hypot(bx - x, by - y) || 1, n1 = [(y - ay) / l1, -(x - ax) / l1], n2 = [(by - y) / l2, -(bx - x) / l2], k = Math.max(.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]); return [q[0][0] + (x + (n1[0] + n2[0]) / k * d) / kx, q[0][1] + (y + (n1[1] + n2[1]) / k * d) / ky] as [number, number]; }); return [...o, o[0]];
}
export const shape = (a: { id?: string; col: string; h: number; poly: [number, number][] }, k = 1) => ({ type: 'Feature', properties: { c: a.col, h: (a.h + .8) * k }, geometry: { type: 'Polygon', coordinates: [wrap(a.poly)] } });
