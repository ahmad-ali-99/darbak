import { defineConfig, type Plugin } from 'vite';
import { createReadStream, existsSync, statSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { facade } from './facade';
/** dev/preview: serve map data with byte ranges, like the real host */
const data = (): Plugin => { const mw = (s: any): void => { s.middlewares.use('/data', (q: any, r: any, next: any) => { const f = join(process.env.DARBAK_SITE ?? '/home/user/site-data', decodeURIComponent(q.url.split('?')[0])); if (!existsSync(f) || !statSync(f).isFile()) { r.statusCode = 404; return r.end(); } const n = statSync(f).size, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? ''); r.setHeader('Accept-Ranges', 'bytes'); if (m) { const a = +m[1], b = Math.min(n - 1, m[2] ? +m[2] : n - 1); r.statusCode = 206; r.setHeader('Content-Range', `bytes ${a}-${b}/${n}`); r.setHeader('Content-Length', b - a + 1); createReadStream(f, { start: a, end: b }).pipe(r); } else { r.setHeader('Content-Length', n); createReadStream(f).pipe(r); } }); }; return { name: 'data', configureServer: mw, configurePreviewServer(s: any) { mw(s);
  // tests talk to a server on this machine; the published page cannot
  s.middlewares.use((q: any, r: any, next: any) => { if (!/^\/(admin\/)?(index\.html)?(\?|$)/.test(q.url)) return next(); r.setHeader('content-type', 'text/html'); r.end(readFileSync(q.url.startsWith('/admin/') ? 'dist/admin/index.html' : 'dist/index.html', 'utf8').replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:* ws://127.0.0.1:* http://localhost:* ws://localhost:*")); }); } }; };
/** offline shell: precache every built file; map data is handled by the app itself */
const sw = (): Plugin => ({ name: 'sw', apply: 'build', closeBundle() { const d = 'dist', l: string[] = []; const walk = (p: string) => readdirSync(join(d, p), { withFileTypes: true }).forEach(e => e.isDirectory() ? (e.name === 'data' ? 0 : walk(p + e.name + '/')) : e.name !== 'sw.js' && !e.name.endsWith('.apk') && e.name !== 'share.jpg' && l.push(p + e.name)); walk(''); const h = createHash('sha1'); l.forEach(f => h.update(f).update(readFileSync(join(d, f))));
  // what the Android app compares itself with: level = the shell it needs
  const files = l.filter(f => f !== 'app.json').sort().map(f => { const b = readFileSync(join(d, f)); return [f, createHash('sha256').update(b).digest('hex'), b.length]; });
  writeFileSync(join(d, 'app.json'), JSON.stringify({ v: createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 16), t: +(process.env.DARBAK_T ?? Date.now()), level: 1, files }));
  writeFileSync(join(d, 'sw.js'), `const C='shell-${h.digest('hex').slice(0, 10)}',F=${JSON.stringify(['./', ...l.map(f => './' + f)])};
addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(f=>new Request(f,{cache:'reload'})))).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('shell-')&&n!==C).map(n=>caches.delete(n)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.includes('/data/')||u.pathname.includes('/admin/'))return;e.respondWith(caches.open(C).then(async c=>(await c.match(e.request,{ignoreSearch:true,ignoreVary:true}))||(e.request.mode==='navigate'&&await c.match('./'))||fetch(e.request)));});
`); } });
export default defineConfig({ base: './', define: { __BUILD__: JSON.stringify(process.env.DARBAK_T ? 'test' : new Date().toISOString().slice(5, 16).replace('T', ' ')) }, build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 2000 }, worker: { format: 'es' }, plugins: [facade(), data(), sw()], server: { host: '127.0.0.1' }, preview: { host: '127.0.0.1' } });
