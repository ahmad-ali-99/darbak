// runs beside the page, on the sound thread: turns the microphone into 16 kHz pieces of a fifth of a second
registerProcessor('mic', class extends AudioWorkletProcessor {
  constructor() { super(); this.r = sampleRate / 16000; this.sum = 0; this.w = 0; this.o = new Int16Array(3200); this.n = 0; }
  process(i) {
    const c = i[0][0]; if (!c) return true;
    for (let k = 0; k < c.length; k++) { let left = 1; while (left > 0) { const t = Math.min(left, this.r - this.w); this.sum += c[k] * t; this.w += t; left -= t; if (this.r - this.w < 1e-9) { const v = this.sum / this.r; this.sum = 0; this.w = 0; this.o[this.n++] = Math.max(-1, Math.min(1, v)) * 32767; if (this.n === 3200) { this.port.postMessage(this.o.slice()); this.n = 0; } } } }
    return true;
  }
});
