/** The sound of a call. Our own small packing (IMA ADPCM, 8 KB a second, nothing while silent) sounds the same on every phone. Nothing is recorded. */
const STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767], TURN = [-1, -1, -1, -1, 2, 4, 6, 8];
const RATE = 16000, clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
const next = (code: number, p: number, i: number): [number, number] => { const s = STEP[i]; let d = s >> 3; if (code & 4) d += s; if (code & 2) d += s >> 1; if (code & 1) d += s >> 2; return [clamp(code & 8 ? p - d : p + d, -32768, 32767), clamp(i + TURN[code & 7], 0, 88)]; };
/** every piece starts with its own state, so a lost one spoils nothing after it */
export class Pack {
  private p = 0; private i = 0;
  pack(a: Int16Array): ArrayBuffer {
    const o = new ArrayBuffer(4 + (a.length >> 1)), v = new DataView(o); v.setInt16(0, this.p); v.setUint8(2, this.i);
    for (let k = 0; k < a.length; k++) { let d = a[k] - this.p, c = 0, s = STEP[this.i]; if (d < 0) { c = 8; d = -d; } if (d >= s) { c |= 4; d -= s; } s >>= 1; if (d >= s) { c |= 2; d -= s; } s >>= 1; if (d >= s) c |= 1; [this.p, this.i] = next(c, this.p, this.i); const at = 4 + (k >> 1); v.setUint8(at, v.getUint8(at) | (k & 1 ? c << 4 : c)); }
    return o;
  }
}
export function unpack(b: ArrayBuffer): Float32Array { const v = new DataView(b); let p = v.getInt16(0), i = clamp(v.getUint8(2), 0, 88); const o = new Float32Array((b.byteLength - 4) * 2); for (let k = 0; k < o.length; k++) { const x = v.getUint8(4 + (k >> 1)); [p, i] = next(k & 1 ? x >> 4 : x & 15, p, i); o[k] = p / 32768; } return o; }

// ---------- hearing ----------
let out: AudioContext | null = null; const line = new Map<number, { at: number; lead: number; last: number }>();
const speaker = () => { out ??= new AudioContext({ sampleRate: RATE }); if (out.state !== 'running') out.resume().catch(() => {}); return out; };
/** browsers allow sound only after a touch; any touch will do */
export const ready = () => { try { speaker(); } catch { /* no sound on this device */ } };
export const unlocked = () => out?.state === 'running';
/** each person has their own line, so two may speak together. The reserve grows on an uneven network, and what comes far too late is skipped */
export function play(b: ArrayBuffer) {
  const c = speaker(), who = new DataView(b).getUint8(3), now = c.currentTime; let l = line.get(who); if (!l) line.set(who, l = { at: 0, lead: .14, last: 0 });
  if (l.at < now + .01) { l.lead = now - l.last < .6 ? Math.min(.45, l.lead + .05) : Math.max(.12, l.lead - .01); l.at = now + l.lead; } l.last = now; if (l.at - now > l.lead + .5) return;
  const d = unpack(b), q = c.createBuffer(1, d.length, RATE); q.copyToChannel(d as Float32Array<ArrayBuffer>, 0); const s = c.createBufferSource(); s.buffer = q; s.connect(c.destination); s.start(l.at); l.at += d.length / RATE;
}
export const clear = () => line.clear();
/** two soft notes, again and again: in = somebody calls me, out = I am calling */
let bell = 0; export function ring(kind: '' | 'in' | 'out') {
  clearInterval(bell); bell = 0; if (!kind) return; const once = () => { try { const c = speaker(); for (const [f, t] of kind === 'in' ? [[659, 0], [784, .18], [988, .36], [784, .54]] : [[440, 0]]) { const o = c.createOscillator(), g = c.createGain(), a = c.currentTime + .02 + t, n = kind === 'in' ? .3 : .9, v = kind === 'in' ? .26 : .07; o.frequency.value = f; g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(v, a + .03); g.gain.setValueAtTime(v, a + n * .6); g.gain.linearRampToValueAtTime(0, a + n); o.connect(g).connect(c.destination); o.start(a); o.stop(a + n); } if (kind === 'in') navigator.vibrate?.([300, 150, 300]); } catch { /* quiet */ } };
  once(); bell = window.setInterval(once, kind === 'in' ? 1900 : 3200);
}
// ---------- speaking ----------
/** opens the microphone; the returned function closes it */
export async function listen(piece: (b: ArrayBuffer) => void): Promise<() => void> {
  const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); let c: AudioContext | undefined;
  const close = () => { s.getTracks().forEach(t => t.stop()); c?.close().catch(() => {}); };
  try {
    c = new AudioContext(); await c.resume(); await c.audioWorklet.addModule(new URL('mic.js', document.baseURI).href); const w = new AudioWorkletNode(c, 'mic', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' }), k = new Pack(); let floor = .004, hold = 0, before: ArrayBuffer | null = null;
    w.port.onmessage = e => { // silence is not sent. The quietest level heard lately is what silence sounds like here; a second more is sent after the last word
      const a = e.data as Int16Array; let q = 0; for (let i = 0; i < a.length; i += 2) q += a[i] * a[i]; const v = Math.sqrt(q / (a.length / 2)) / 32768; floor = v < floor ? v : Math.min(.03, floor * 1.006 + 1e-6); const b = k.pack(a), on = v > Math.max(.0035, floor * 2); if (on) { if (!hold && before) piece(before); hold = 10; } else if (hold) hold--; if (hold) { piece(b); before = null; } else before = b; };
    c.createMediaStreamSource(s).connect(w); return close;
  } catch (e) { close(); throw e; }
}
