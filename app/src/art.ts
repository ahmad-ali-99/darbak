/** People's circles. Vehicles are seen from above and point up, so they can turn with the road. */
export const COLORS = ['#a8323a', '#b85a24', '#a87a1c', '#3d7a4a', '#0a7f8c', '#28589e', '#5d4a9c', '#9c3a66', '#6e4a34', '#33495a'];
const esc = (t: string) => t.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
/** a person: their photo in a circle, or the first letter of their name on a colour of its own */
export function avatar(n: string, pic: string | undefined, s = 48) {
  if (pic) return `<img class="av" alt="" width="${s}" height="${s}" src="data:image/jpeg;base64,${pic}">`;
  const t = n.trim(), c = COLORS[[...t].reduce((a, x) => a + x.charCodeAt(0), 4) % COLORS.length], ch = [...t.replace(/^ال(?=..)/, '')][0];
  return `<svg class="av" viewBox="0 0 48 48" width="${s}" height="${s}" aria-hidden="true"><circle cx="24" cy="24" r="24" fill="${t ? c : '#5d747e'}"/>${ch ? `<text x="24" y="24" dy=".34em" text-anchor="middle" font-size="23" font-weight="700" fill="#fff">${esc(ch)}</text>` : '<circle cx="24" cy="18.500" r="7.500" fill="#fff"/><path d="M9.500 40c1.500-8.500 7-12 14.500-12s13 3.500 14.500 12a24 24 0 0 1-29 0z" fill="#fff"/>'}</svg>`;
}
export const level = (pts: number) => Math.min(99, Math.floor(Math.sqrt(Math.max(0, pts) / 50)) + 1), toNext = (pts: number) => { const l = level(pts), a = (l - 1) ** 2 * 50, b = l ** 2 * 50; return { at: (pts - a) / (b - a), left: Math.ceil(b - pts) }; };
