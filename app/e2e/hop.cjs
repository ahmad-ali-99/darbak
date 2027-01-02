// the figure on an advertised building rises, falls and turns; five pictures a third of a second apart
const { chromium } = require('playwright');
const O = process.env.SHOTS || '/tmp/shots';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const X = 44.4222, Y = 33.3084, T = Date.now(), box = (x, y) => [[x - 2e-4, y - 16e-5], [x + 2e-4, y - 16e-5], [x + 2e-4, y + 16e-5], [x - 2e-4, y + 16e-5], [x - 2e-4, y - 16e-5]];
  const ad = (id, m, t, s, col, x, y) => ({ id, m, k: 'kids', b: true, near: false, t, s, col, logo: '', ph: '', url: '', x, y, r: 300, from: T - 1e6, to: T + 1e9, poly: box(x, y), h: 20 });
  const c = await b.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  await c.route('**/api/hello', r => r.fulfill({ json: { k: '1/', ads: [ad('a', 'bear', 'عالم الألعاب', 'هدية مع كل لعبة', '#6b3fa0', X, Y - .0004), ad('b', 'plane', 'سفريات بابل', '', '#0a7f8c', X + .0007, Y + .0012)] }, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }));
  await c.addInitScript(() => localStorage.setItem('darbak', JSON.stringify({ three: true, lite: false, mode: 'day', share: false })));
  const p = await c.newPage(); let bad = 0; p.on('pageerror', e => { bad++; console.log('PE', e.message); });
  await p.goto('http://127.0.0.1:4173/'); await p.waitForSelector('.adm', { state: 'attached', timeout: 30000 });
  await p.evaluate(() => __map.jumpTo({ center: [44.4222, 33.3084], zoom: 17.1, pitch: 55 })); await p.waitForTimeout(5000);
  const ys = [], xs = new Set();
  for (let i = 0; i < 30; i++) { const [y, x] = await p.evaluate(() => { const e = document.querySelector('.adm:not(.off) .sh'); return [new DOMMatrix(getComputedStyle(e).transform).f, getComputedStyle(e.querySelector('.sx')).transform]; }); ys.push(y); xs.add(x); await p.waitForTimeout(80); }
  for (let i = 0; i < 5; i++) { await p.screenshot({ path: `${O}/h${i}.png`, clip: { x: 0, y: 60, width: 390, height: 480 } }); await p.waitForTimeout(300); }
  const rise = Math.max(...ys) - Math.min(...ys); console.log('rises', rise.toFixed(0), 'px, different sides seen', xs.size); if (rise < 20 || xs.size < 8) bad++;
  await b.close(); console.log(bad ? 'FAILED' : 'all good'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log(String(e).slice(0, 300)); process.exit(1); });
