/** Talking inside a group, like a walkie-talkie: one speaks, everyone who is connected hears it at once.
 *  Our own small packing (IMA ADPCM, 8 KB a second) sounds the same on every phone. Nothing is stored anywhere but the last message, in this phone's memory. */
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
let out: AudioContext | null = null, at = 0, on: AudioBufferSourceNode[] = [];
const speaker = () => { out ??= new AudioContext({ sampleRate: RATE }); if (out.state !== 'running') out.resume().catch(() => {}); return out; };
/** browsers allow sound only after a touch; any touch will do */
export const ready = () => { try { speaker(); } catch { /* no sound on this device */ } };
export const unlocked = () => out?.state === 'running';
export function play(b: ArrayBuffer) {
  const c = speaker(), d = unpack(b), q = c.createBuffer(1, d.length, RATE); q.copyToChannel(d as Float32Array<ArrayBuffer>, 0); const s = c.createBufferSource(); s.buffer = q; s.connect(c.destination);
  if (at < c.currentTime + .02) at = c.currentTime + .3; /* a little in hand, against an uneven network */ s.start(at); at += d.length / RATE; on.push(s); s.onended = () => { on = on.filter(x => x !== s); };
}
export const playing = () => !!out && at > out.currentTime;
export function silence() { for (const s of on) try { s.stop(); } catch { /* ended */ } on = []; at = 0; }
/** up = you may speak, down = finished */
export function beep(up: boolean) { try { const c = speaker(), o = c.createOscillator(), g = c.createGain(), t = c.currentTime; o.frequency.setValueAtTime(up ? 620 : 880, t); o.frequency.setValueAtTime(up ? 880 : 620, t + .07); g.gain.setValueAtTime(.12, t); g.gain.linearRampToValueAtTime(0, t + .15); o.connect(g).connect(c.destination); o.start(t); o.stop(t + .16); } catch { /* quiet */ } }

// ---------- speaking ----------
/** opens the microphone; the returned function closes it at once */
export async function listen(piece: (b: ArrayBuffer, loud: number) => void): Promise<() => void> {
  // one speaks at a time, so no echo to remove: asking for that would put the phone into call mode and spoil the car's music
  const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); let c: AudioContext | undefined;
  const close = () => { s.getTracks().forEach(t => t.stop()); c?.close().catch(() => {}); };
  try {
    c = new AudioContext(); await c.resume(); await c.audioWorklet.addModule(new URL('mic.js', document.baseURI).href); const w = new AudioWorkletNode(c, 'mic', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' }), k = new Pack();
    w.port.onmessage = e => { const a = e.data as Int16Array; let m = 0; for (let i = 0; i < a.length; i += 8) m = Math.max(m, Math.abs(a[i])); piece(k.pack(a), m / 32768); }; c.createMediaStreamSource(s).connect(w); return close;
  } catch (e) { close(); throw e; }
}
