// drive a real route with fake GPS, 12x speed
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const c=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ar',permissions:['geolocation'],geolocation:{longitude:44.3400,latitude:33.3100,accuracy:6}});
await c.addInitScript(()=>{window.__said=[];speechSynthesis.speak=u=>window.__said.push(u.text);localStorage.setItem('darbak',JSON.stringify({saved:[],recent:[],mode:'night',three:true,lite:false,voice:true,share:true,traffic:true,edits:[]}))});
const p=await c.newPage();p.on('console',m=>m.type()==='error'&&console.log('E',m.text().slice(0,200)));p.on('pageerror',e=>console.log('PE',e.message));
await p.goto('http://127.0.0.1:4173/#p=33.3258,44.4137,'+encodeURIComponent('ساحة التحرير'));await p.waitForSelector('[data-a=go]');await p.waitForTimeout(3500);await p.screenshot({path:'/tmp/shots/5.png'});
await p.click('[data-a=go]');await p.waitForSelector('.card',{timeout:30000});
const pts=await p.evaluate(()=>window.__map.getSource('route')._data?.geojson?.features?.find(f=>f.properties.k==='main')?.geometry.coordinates||window.__map.getSource('route').serialize().data.features.find(f=>f.properties.k==='main').geometry.coordinates);console.log('route pts',pts.length);
await p.click('[data-a=go]');await p.waitForSelector('.turn');
const R=111195,d=(a,b)=>Math.hypot((b[0]-a[0])*Math.cos(a[1]*Math.PI/180),b[1]-a[1])*R;let acc=0,shot=0;const S=[];let step=70;
for(let i=1;i<pts.length;i++){const l=d(pts[i-1],pts[i]);let t=step-acc;while(t<=l){S.push([pts[i-1][0]+(pts[i][0]-pts[i-1][0])*t/l,pts[i-1][1]+(pts[i][1]-pts[i-1][1])*t/l]);t+=step}acc=(acc+l)%step}
console.log('fixes',S.length);const N=+process.argv[2]||60;for(let i=0;i<Math.min(S.length,N);i++){await c.setGeolocation({longitude:S[i][0]+(Math.random()-.5)*6e-5,latitude:S[i][1]+(Math.random()-.5)*6e-5,accuracy:8});await p.waitForTimeout(330);if(i===Math.min(14,N-1))await p.screenshot({path:'/tmp/shots/6.png'});if(i===Math.min(45,N-2))await p.screenshot({path:'/tmp/shots/7.png'})}
console.log(await p.$eval('.eta',e=>e.innerText.replace(/\n/g,' ')).catch(()=>'no eta'),'|',await p.$eval('.turn',e=>e.innerText.replace(/\n/g,' ')).catch(()=>'no turn'));console.log(await p.evaluate(()=>__said));await b.close()})().catch(e=>{console.log(String(e).slice(0,600));process.exit(1)})
