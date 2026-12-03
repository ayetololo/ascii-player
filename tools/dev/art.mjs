import { createRequire } from 'node:module';
const root=new URL('../..',import.meta.url).pathname.replace(/\/$/,''); const D=process.argv[2]; const modes=(process.argv[3]||'rose,signal').split(',');
const { serve } = await import(root+'/tests/e2e/serve.js'); const { makeFixtures } = await import(root+'/tests/e2e/fixtures.js');
const { chromium } = createRequire(import.meta.url)('playwright');
// a "song" with moving bass, mids and hats so the visuals have something to follow
function song(sec){const rate=22050,n=rate*sec,b=Buffer.alloc(44+n*2);b.write('RIFF',0);b.writeUInt32LE(36+n*2,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);
for(let i=0;i<n;i++){const t=i/rate,beat=t*2%1;let v=Math.sin(2*Math.PI*60*t)*Math.exp(-beat*8)*0.6+Math.sin(2*Math.PI*(220+110*Math.floor(t%4))*t)*0.2+Math.sin(2*Math.PI*880*t)*0.12*(Math.sin(t*3)>0?1:0)+(Math.random()-0.5)*0.25*Math.exp(-((beat+0.5)%1)*20)+(Math.random()-0.5)*0.2*(0.5+0.5*Math.sin(t*1.7))+[330,440,660,1320,1980,2640,3960,5200,7000].reduce((q,f,i)=>q+Math.sin(2*Math.PI*f*t)*0.07*(0.5+0.5*Math.sin(t*(0.9+i*0.37)+i)),0);b.writeInt16LE(Math.max(-1,Math.min(1,v))*30000|0,44+i*2);}return b;}
const fx = makeFixtures({'Neon Fox - Paper Lanterns.wav':song(20)});
const s = await serve(root); const b = await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']});
for (const [n,w,h,dpr] of [['ph',390,780,3],['pc',1280,760,1]]) {
  const p = await b.newPage({viewport:{width:w,height:h},deviceScaleFactor:dpr}); p.on('pageerror',e=>console.log('ERR',e.message)); p.on('console',m=>{if(m.type()==='error')console.log('console',m.text())});
  await p.goto(s.url); await p.waitForFunction(()=>window.__app?.ready);
  await p.setInputFiles('#filePick', Object.values(fx)); await p.waitForFunction(()=>window.__app.lastReport);
  await p.click('#closeLibrary'); await p.click('#play');
  for (const m of modes) { await p.click('#modeBtn'); await p.click(`#menu button[data-m=${m}]`); await p.waitForTimeout(m==='rose'?5200:4200); await p.screenshot({path:`${D}/v2-${n}-${m}.png`}); }
  const fps = await p.evaluate(()=>new Promise(r=>{let c=0;const s=performance.now();(function k(){c++;performance.now()-s<1500?requestAnimationFrame(k):r(Math.round(c/1.5))})()}));
  console.log(n,'fps',fps); await p.close();
}
await b.close(); s.close();
