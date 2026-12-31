/** Sun position (NOAA approximation, <0.5° error) and a palette that follows it. */
const R = Math.PI / 180;
export function sun(date: Date, lon: number, lat: number) {
  const d = date.getTime() / 864e5 - 10957.5, g = (357.529 + 0.98560028 * d) * R;
  const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, e = 23.439 * R;
  const dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const H = ((280.46061837 + 360.98564736629 * d + lon) * R) - ra, p = lat * R;
  const alt = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(p) - Math.sin(p) * Math.cos(H));
  return { alt: alt / R, az: (az / R + 360) % 360, rising: Math.sin(H) < 0 };
}
export type Palette = Record<'land'|'farm'|'park'|'built'|'edu'|'med'|'ind'|'water'|'road'|'main'|'trunk'|'case'|'trunkCase'|'text'|'halo'|'waterText'|'bld'|'roof'|'sky'|'horizon'|'fog'|'light'|'shade'|'hi'|'border'|'poi'|'outside', string>;
const day: Palette = { land:'#e7ebea', farm:'#dbe5d5', park:'#bfdcb8', built:'#dfe3e4', edu:'#e6e0ea', med:'#f1dede', ind:'#dcdde4', water:'#86c5d8', road:'#ffffff', main:'#ffffff', trunk:'#ffd27a', case:'#c3ccd0', trunkCase:'#d99a34', text:'#1d2f3c', halo:'#f5f8f8', waterText:'#23657c', bld:'#d3d9dc', roof:'#eceff0', sky:'#7fbbe0', horizon:'#d9ebf2', fog:'#e3ecee', light:'#ffffff', shade:'#6c7f86', hi:'#ffffff', border:'#8b7ba6', poi:'#3f5665', outside:'#cfd6d8' };
const dusk: Palette = { land:'#57506b', farm:'#575a68', park:'#4c6a68', built:'#625975', edu:'#675a80', med:'#715671', ind:'#5a5672', water:'#e08e79', road:'#8379a0', main:'#a294b8', trunk:'#ffbe72', case:'#463f5c', trunkCase:'#9c5b52', text:'#fff1e6', halo:'#3d3654', waterText:'#5a2a37', bld:'#7a6b8c', roof:'#c98f86', sky:'#3e4a86', horizon:'#ff9d6e', fog:'#c77f7c', light:'#ffb27a', shade:'#2a2442', hi:'#ffc49a', border:'#c9a7d8', poi:'#f2ddd6', outside:'#463f5a' };
const night: Palette = { land:'#111b2b', farm:'#12212b', park:'#12302f', built:'#162236', edu:'#1c2240', med:'#2a1f35', ind:'#182238', water:'#0a3446', road:'#2a3a54', main:'#3b4e6e', trunk:'#c48b3c', case:'#0c1422', trunkCase:'#4d3718', text:'#d6e2ee', halo:'#0c1523', waterText:'#5fb0c4', bld:'#22314a', roof:'#2c3d5a', sky:'#050a16', horizon:'#1b2b48', fog:'#0f1a2c', light:'#9db8ff', shade:'#04070d', hi:'#2b3d5a', border:'#6f6496', poi:'#a9bccf', outside:'#0a111d' };
const dawn: Palette = { ...dusk, land:'#cfcfe0', farm:'#c9d3cf', park:'#aacdbb', built:'#cdc8dc', edu:'#d3c6e0', med:'#e4c9d4', ind:'#c6c6da', water:'#8fb6dc', road:'#f7f3fb', main:'#fffaf6', trunk:'#ffc58a', case:'#a7a6c2', trunkCase:'#cc8a5c', text:'#2b2c4d', halo:'#ecebf5', waterText:'#2f5684', bld:'#c1bdd6', roof:'#f3d8d2', sky:'#6f8fd0', horizon:'#ffd0b8', fog:'#e0cfdb', light:'#ffd9c2', shade:'#5c5f86', hi:'#fff3ea', border:'#8d78b0', poi:'#4a4b72', outside:'#b6b6cc' };
const hex = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => { const x = hex(a), y = hex(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const blend = (a: Palette, b: Palette, t: number) => Object.fromEntries(Object.keys(a).map(k => [k, mix((a as any)[k], (b as any)[k], t)])) as Palette;
export type Mode = 'auto' | 'day' | 'night';
export function palette(mode: Mode, lon = 44.36, lat = 33.31, now = new Date()) {
  const s = sun(now, lon, lat);
  if (mode === 'day') return { p: day, dark: false, sun: { ...s, alt: Math.max(s.alt, 35), az: s.alt > 5 ? s.az : 140 } };
  if (mode === 'night') return { p: night, dark: true, sun: { ...s, alt: 40, az: 220 } };
  const low = s.rising ? dawn : dusk, a = s.alt;
  // text flips between light and dark, so blend only while both ends agree
  const p = a > 12 ? day : a > 5 ? (s.rising ? blend(dawn, day, (a - 5) / 7) : day) : a > -5 ? low : a > -9 && !s.rising ? blend(night, dusk, (a + 9) / 4) : night;
  return { p, dark: hex(p.land)[1] < 128, sun: a > 0 ? s : { ...s, alt: 40, az: 220 } };
}
