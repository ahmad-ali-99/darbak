// the owner's page refreshes its numbers, lists and itself, and leaves somebody who is writing alone. Local server with ADMIN:testkey
const { chromium } = require('playwright');
const W = 'http://127.0.0.1:8787', IP = '10.3.' + (Date.now() >> 8 & 255) + '.' + (Date.now() & 255); // an address of its own: sign-ups are limited per day
(async () => {
  const b = await chromium.launch(); let bad = 0, newer = false;
  const ok = (n, v) => { console.log(v ? 'ok  ' : 'BAD ', n); if (!v) bad++; };
  const post = (op, o) => fetch(W + '/api/' + op, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://localhost', 'CF-Connecting-IP': IP }, body: JSON.stringify(o) }).then(r => r.json());
  const T = Date.now().toString(36), code = (await post('desk', { key: 'testkey', do: 'invite' })).code;
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }), p = await c.newPage();
  await c.route('**/version.json*', r => newer ? r.fulfill({ json: { id: 'newer' } }) : r.continue());
  await c.route(W + '/**', r => r.continue({ headers: { ...r.request().headers(), 'cf-connecting-ip': IP } }));
  p.on('pageerror', e => { bad++; console.log('PE', e.message); });
  await p.clock.install(); await p.goto('http://127.0.0.1:4173/admin/#k=' + code); await p.fill('#u', 'boss_' + T); await p.fill('#p', 'long-password-' + T); await p.click('.btn.k'); await p.waitForSelector('.code'); await p.click('.btn.k'); await p.waitForSelector('.now');
  const min = async () => { for (let k = 0; k < 10; k++) { await p.clock.runFor(7600); await p.waitForTimeout(110); } /* in small steps, or requests on the way time out */ };
  await p.click('nav [data-t=people]'); await p.waitForSelector('.it');
  await post('signup', { u: 'late_' + T, a: 'a'.repeat(64), r: 'b'.repeat(64), wp: 'P', wr: 'R', data: 'D' }); await min();
  ok('a new account appears by itself', (await p.innerText('main')).includes('late_' + T));
  const count = () => p.$eval('nav [data-t=review] u', e => e.hidden ? 0 : +e.textContent).catch(() => 0), w0 = await count();
  await post('suggest', { kind: 'add', n: 'مكان جديد ' + T, c: 'shop', x: 44.3 + Math.random() * .1, y: 33.3 + Math.random() * .1 }); await min();
  ok('the badge counts up', await count() === w0 + 1);
  let loads = 0; p.on('load', () => loads++); await p.fill('#s', 'نص أكتبه'); newer = true;
  for (let i = 0; i < 6; i++) await min();
  ok('nobody is interrupted while writing', loads === 0 && await p.inputValue('#s') === 'نص أكتبه');
  await p.evaluate(() => document.activeElement.blur()); await p.waitForTimeout(800);
  for (let i = 0; i < 6 && !loads; i++) await min();
  await p.waitForTimeout(2000); for (let i = 0; i < 6; i++) await min();
  ok('then takes the new page, once: ' + loads, loads === 1); ok('still signed in, clean address', !!await p.$('.now') && !p.url().includes('?v'));
  await b.close(); console.log(bad ? 'FAILED' : 'all good'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log(String(e).slice(0, 400)); process.exit(1); });
