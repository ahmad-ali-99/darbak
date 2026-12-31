// node load.mjs URL N : latency of a report and of a speed change across N phones
import WebSocket from 'ws'; const [u, n] = [process.argv[2], +process.argv[3]]; const room = u.replace(/^http/, 'ws') + '/live/IQ-BG?v=load' + Date.now();
const S = await Promise.all(Array.from({ length: n }, () => new Promise((r, j) => { const w = new WebSocket(room); w.once('message', () => r(w)); w.on('error', j); }))); console.log('connected', S.length);
const wait = f => { const t = Date.now(); return Promise.all(S.map(w => new Promise(r => { const h = d => { const m = JSON.parse(d); if (f(m)) { w.off('message', h); r(Date.now() - t); } }; w.on('message', h); }))).then(a => (a.sort((x, y) => x - y), `median ${a[a.length >> 1]} ms, slowest ${a[a.length - 1]} ms`)); };
let p = wait(m => m.t === 'r'); S[0].send(JSON.stringify({ t: 'rep', k: 'accident', x: 44.4, y: 33.3, key: 99 })); console.log('report  ', await p);
p = wait(m => m.t === 's'); S[1].send(JSON.stringify({ t: 'spd', s: [[2097154, 12]] })); S[2].send(JSON.stringify({ t: 'spd', s: [[2097154, 14]] })); console.log('traffic ', await p); process.exit();
