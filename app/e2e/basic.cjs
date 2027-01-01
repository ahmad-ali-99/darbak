const {chromium}=require('playwright');(async()=>{const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true,locale:'ar',permissions:['geolocation'],geolocation:{longitude:44.3400,latitude:33.3100,accuracy:8}});
const p=await c.newPage();p.on('console',m=>['error','warning'].includes(m.type())&&console.log(m.type(),m.text().slice(0,300)));p.on('pageerror',e=>console.log('PE',e.message));
const T=Date.now();await p.goto('http://127.0.0.1:4173/');await p.waitForFunction(()=>window.__map?.loaded(),null,{timeout:60000}).catch(e=>console.log('not loaded'));console.log('loaded',Date.now()-T);await p.waitForTimeout(2500);await p.screenshot({path:'/tmp/shots/1.png'});
await p.click('[data-a=find]');await p.fill('#q','صيدلية قرب المنصور');await p.waitForTimeout(1500);await p.screenshot({path:'/tmp/shots/2.png'});
await p.fill('#q','ساحه التحرير');await p.waitForTimeout(900);console.log(await p.$$eval('.row[data-a=hit]',r=>r.slice(0,4).map(x=>x.innerText.replace(/\n/g,' | '))));
await p.click('.row[data-a=hit]');await p.waitForTimeout(3000);await p.screenshot({path:'/tmp/shots/3.png'});
await p.click('[data-a=go]');await p.waitForSelector('.card',{timeout:20000});await p.waitForTimeout(3000);await p.screenshot({path:'/tmp/shots/4.png'});
await b.close()})().catch(e=>{console.log(e);process.exit(1)})
