import type { Mode } from './sun';
export interface Spot { n: string; x: number; y: number; c?: string; sub?: string; ph?: string; hrs?: string }
interface S { home?: Spot; work?: Spot; saved: Spot[]; recent: Spot[]; mode: Mode; /** writing and buttons: 0 by the screen, 1 larger, 2 largest */ size: number; /** a trip that was cut short, to offer it again */ going?: { to: Spot; stops: Spot[]; foot: boolean; at: number }; three: boolean; lite: boolean | null; voice: boolean; share: boolean | null; traffic: boolean; view?: [number, number, number]; edits: any[]; /** places I suggested; st: 0 waiting, 1 published, 2 refused */ sug: { id: string; n: string; c: string; x: number; y: number; st: number; at: number }[]; avoid: number; alerts: boolean; parked?: Spot & { at: number; b?: number }; trips: { n: number; m: number; s: number }; prof: { n: string; mk: string; /** photo: small JPEG, base64, and its fingerprint */ pic?: string; f?: string }; pts: number; seen: boolean; sound: boolean; groups: { code: string; kind: 'family' | 'trip'; name: string; k: string; share: boolean; until?: number; mute?: boolean }[] }
const D: S = { saved: [], recent: [], mode: 'auto', size: 0, three: true, lite: null, voice: true, share: null, traffic: true, edits: [], sug: [], avoid: 0, alerts: true, trips: { n: 0, m: 0, s: 0 }, prof: { n: '', mk: 'arrow' }, pts: 0, seen: false, sound: true, groups: [] };
export const S: S = { ...D, ...JSON.parse(localStorage.getItem('darbak') ?? '{}') };
const hooks: (() => void)[] = []; export const onSave = (f: () => void) => { hooks.push(f); };
export const save = () => { hooks.forEach(f => f()); try { localStorage.setItem('darbak', JSON.stringify(S)); } catch { /* private mode */ } };
export const same = (a: Spot, b: Spot) => Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.y - b.y) < 1e-4;
export function visited(s: Spot) { S.recent = [s, ...S.recent.filter(r => !same(r, s))].slice(0, 12); save(); }
/** weak phones get flat buildings and no relief shading */
export const lite = () => S.lite ?? (((navigator as any).deviceMemory ?? 4) <= 2 || (navigator.hardwareConcurrency ?? 4) <= 3);
