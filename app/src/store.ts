import type { Mode } from './sun';
export interface Spot { n: string; x: number; y: number; c?: string; sub?: string; ph?: string; hrs?: string }
interface S { home?: Spot; work?: Spot; saved: Spot[]; recent: Spot[]; mode: Mode; /** writing and buttons: 0 by the screen, 1 larger, 2 largest */ size: number; /** a trip that was cut short, to offer it again */ going?: { to: Spot; stops: Spot[]; foot: boolean; at: number }; three: boolean; /** how the map follows: 0 flat, 1 behind the car, 2 wide */ cam: number; lite: boolean | null; /** what this phone was found able to draw: 0 everything, 1 without the finest things, 2 the light map; and when that was found */ q: number; qAt: number; voice: boolean; share: boolean | null; /** counted in the usage numbers */ use: boolean; traffic: boolean; view?: [number, number, number]; edits: any[]; /** places I suggested; st: 0 waiting, 1 published, 2 refused */ sug: { id: string; n: string; c: string; x: number; y: number; st: number; at: number }[]; avoid: number; alerts: boolean; /** also traffic lights, and bumps */ lights: boolean; bumps: boolean; /** how: spoken, a bell, or only shown */ tone: 'say' | 'bell' | 'show'; parked?: Spot & { at: number; b?: number }; trips: { n: number; m: number; s: number }; prof: { n: string; mk: string; /** photo: small JPEG, base64, and its fingerprint */ pic?: string; f?: string }; pts: number; seen: boolean; sound: boolean; groups: { code: string; kind: 'family' | 'trip'; name: string; k: string; share: boolean; until?: number; mute?: boolean }[] }
const D: S = { saved: [], recent: [], mode: 'auto', size: 0, three: true, cam: 1, lite: null, q: 0, qAt: 0, voice: true, share: null, use: true, traffic: true, edits: [], sug: [], avoid: 0, alerts: true, lights: true, bumps: true, tone: 'bell', trips: { n: 0, m: 0, s: 0 }, prof: { n: '', mk: 'arrow' }, pts: 0, seen: false, sound: true, groups: [] };
export const S: S = { ...D, ...JSON.parse(localStorage.getItem('darbak') ?? '{}') };
const hooks: (() => void)[] = []; export const onSave = (f: () => void) => { hooks.push(f); };
export const save = () => { hooks.forEach(f => f()); try { localStorage.setItem('darbak', JSON.stringify(S)); } catch { /* private mode */ } };
export const same = (a: Spot, b: Spot) => Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.y - b.y) < 1e-4;
export function visited(s: Spot) { S.recent = [s, ...S.recent.filter(r => !same(r, s))].slice(0, 12); save(); }
/** weak phones get flat buildings and no relief shading */
export const lite = () => S.lite ?? (S.q > 1 || ((navigator as any).deviceMemory ?? 4) <= 2 || (navigator.hardwareConcurrency ?? 4) <= 3);
/** in between: no trees and lamps, houses only from nearer, a little less sharp */
export const soft = () => lite() || S.lite === null && S.q > 0;
// a phone may have been hot or busy that day: after a week it is asked again
if (S.q && Date.now() - S.qAt > 7 * 864e5) { S.q--; S.qAt = Date.now(); }
