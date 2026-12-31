// test helper: N fake phones report a speed on the given road keys. node seed.mjs URL VERSION KPH keys.json
import WebSocket from 'ws'; import { readFileSync } from 'node:fs'; const [, , u, v, kph, f] = process.argv, K = JSON.parse(readFileSync(f, 'utf8'));
const W = await Promise.all([1, 2, 3].map(() => new Promise(r => { const w = new WebSocket(`${u.replace('http', 'ws')}/live/IQ-BG?v=${v}`); w.on('open', () => r(w)); })));
for (const w of W) for (let i = 0; i < K.length; i += 20) w.send(JSON.stringify({ t: 'spd', s: K.slice(i, i + 20).map(k => [k, +kph + Math.round(Math.random() * 3)]) })); setTimeout(() => process.exit(), 1500);
