import { chromium } from 'playwright-core';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--no-proxy-server','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
const errs=[],U='http://127.0.0.1:5190/rave/vampir/index.html';
const mk=async(n,url)=>{const c=await b.newContext({viewport:{width:390,height:844},permissions:['microphone']});const p=await c.newPage();p.setDefaultTimeout(45000);p.on('pageerror',e=>errs.push(n+' '+e.message));p.on('console',m=>m.type()==='error'&&errs.push(n+' C '+m.text()));p.on('requestfailed',r=>errs.push(n+' R '+r.url()));
 await p.addInitScript(()=>{const W=WebSocket;window.__s=null;window.WebSocket=class extends W{constructor(...a){super(...a);this.addEventListener('message',e=>{try{const m=JSON.parse(e.data);if(m.t==='state')window.__s=m.s}catch{}})}};const R=RTCPeerConnection;window.__p=[];window.RTCPeerConnection=class extends R{constructor(...a){super(...a);window.__p.push(this)}}});
 await p.goto(url);await p.locator('input').first().fill(n);return p};
const st=p=>p.evaluate(()=>window.__s);const until=async(f,w,ms=120000)=>{const t=Date.now();for(;;){const v=await f();if(v)return v;if(Date.now()-t>ms)throw Error('timeout '+w);await new Promise(r=>setTimeout(r,250))}};
const click=(p,t)=>p.getByText(t,{exact:false}).locator('visible=true').first().click({force:true});
try{
const a=await mk('Ahmet',U);await click(a,'Oda Kur');const s=await until(()=>st(a),'room');console.log('room',s.room);
const c=await mk('Zeynep',U+'?oda='+s.room);console.log('link page buttons:',(await c.locator('button:visible').allInnerTexts()).join('|'));await click(c,'Katıl');
await until(async()=>(await st(a)).players.length===2,'join');
const bytes=p=>p.evaluate(async()=>{let n=0;for(const q of window.__p)if(q.connectionState==='connected')(await q.getStats()).forEach(r=>{if(r.type==='inbound-rtp')n+=r.packetsReceived});return n});
await until(async()=>await bytes(a)>50&&await bytes(c)>50,'voice',60000).catch(e=>console.log(String(e)));console.log('voice packets',await bytes(a),await bytes(c));
const d=await mk('Misafir',U+'?oda='+s.room);await click(d,'Katıl');await until(async()=>(await st(a)).players.length===3,'join3');let t=Date.now();await click(d,'Ayrıl');await d.waitForTimeout(600);for(const x of await d.locator('button:visible').allInnerTexts())if(/^(Evet|Ayrıl|Odadan)/.test(x))console.log('confirm:',x);const bt=d.locator('button:visible').filter({hasText:/Ayrıl|Evet/});await bt.last().click({force:true}).catch(()=>{});await until(async()=>(await st(a)).players.length===2,'leave',20000);console.log('leave ms',Date.now()-t);await d.close();
for(let i=0;i<4;i++){await click(a,'Bot ekle');await a.waitForTimeout(700)}
await until(async()=>(await st(a)).players.length===6,'bots');await click(a,'Oyunu Başlat');
let last='';await until(async()=>{const x=await st(a);const k=x.phase+x.round;if(k!==last){last=k;console.log(k,x.players.filter(p=>p.alive).length,'alive');if(x.round<=1)a.screenshot({path:`/tmp/play-${k}.png`}).catch(()=>{})}
 for(const p of [a,c]){const y=await st(p);if(y.phase==='vote'&&y.me.alive&&!y.votes[y.me.id]){const b=p.getByText(/Boş oy/).locator('visible=true').first();await b.click({force:true,timeout:3000}).catch(()=>{})}}
 return x.phase==='end'},'end',480000);console.log('winner',(await st(a)).winner);await a.screenshot({path:'/tmp/play-end.png'});
}catch(e){console.log('FAIL',e.message.slice(0,400));let i=0;for(const x of b.contexts())for(const p of x.pages())await p.screenshot({path:'/tmp/fail'+(i++)+'.png'}).catch(()=>{})}
console.log('errors',errs.length,errs.slice(0,8));await b.close();
