// In life every phone has its own address, and the server counts addresses, not windows. Ports 8801 to 8809 stand before the local server, each with its own
const http=require('http'),net=require('net');const up=[];for(let i=1;i<=9;i++){const ip='10.20.0.'+i,s=http.createServer((q,r)=>{const o=http.request({host:'127.0.0.1',port:8787,path:q.url,method:q.method,headers:{...q.headers,'cf-connecting-ip':ip}},a=>{r.writeHead(a.statusCode,a.headers);a.pipe(r)});o.on('error',()=>{r.statusCode=502;r.end()});q.pipe(o)});
s.on('upgrade',(q,k,h)=>{const c=net.connect(8787,'127.0.0.1',()=>{c.write(`${q.method} ${q.url} HTTP/1.1\r\n`+Object.entries({...q.headers,'cf-connecting-ip':ip}).map(([a,b])=>`${a}: ${b}`).join('\r\n')+'\r\n\r\n');c.write(h);c.pipe(k);k.pipe(c)});c.on('error',()=>k.destroy());k.on('error',()=>c.destroy())});s.on('error',e=>{if(e.code!=='EADDRINUSE')throw e});s.listen(8800+i,'127.0.0.1');s.unref();up.push(s)}
let n=0;
/** give this browser context the next address */
module.exports=async c=>{const k=n++%9+1;await c.route('**/data/config.json',r=>r.fulfill({json:{live:'http://127.0.0.1:880'+k}}));return c};
