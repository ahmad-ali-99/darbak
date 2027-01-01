// test helper: N fake phones report a speed on the given road keys. node seed.mjs URL VERSION KPH keys.json
import WebSocket from 'ws'; import { readFileSync } from 'node:fs'; const [, , u, v, kph, f] = process.argv, K = JSON.parse(readFileSync(f, 'utf8'));
// like real cars: three on each stretch, every one from its own address and on no more than 40 roads
const W = await Promise.all(Array.from({ length: Math.ceil(K.length / 40) * 3 }, (_, n) => new Promise(r => { const w = new WebSocket(`${u.replace('http', 'ws')}/live/IQ-BG?v=${v}`, { headers: { 'CF-Connecting-IP': `10.30.${n >> 7}.${n & 127}` } }); w.on('open', () => r([w, Math.floor(n / 3) * 40])); })));
for (const [w, from] of W) for (let i = from; i < Math.min(K.length, from + 40); i += 20) w.send(JSON.stringify({ t: 'spd', s: K.slice(i, i + 20).map(k => [k, +kph + Math.round(Math.random() * 3)]) })); setTimeout(() => process.exit(), 1500);
