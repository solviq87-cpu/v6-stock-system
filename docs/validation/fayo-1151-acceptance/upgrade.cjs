'use strict';
// Switch only the disposable server's public tree, on the same origin and
// device, then reload and verify the selected files by their original bytes.
const {fixture,start,page,mono,write,root}=require('./app.cjs');
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const git=(...args)=>cp.execFileSync('git',args,{cwd:root,maxBuffer:12*1024*1024});
const before='554b66550c9ab3e52bdbde89db7db4b74081f179';
const engine=process.argv[2]||'chromium';
(async()=>{
 const x=await fixture();let b;
 try{
  const files=git('diff','--name-only',before,'HEAD','--','public').toString().trim().split('\n');
  const backup=new Map();
  for(const f of files){
   assert(f.startsWith('V6_BO/public/'));
   const dest=path.join(x.tmp,f.slice(6));
   backup.set(dest,fs.readFileSync(dest));fs.writeFileSync(dest,git('show',before+':'+f));
  }
  b=await start(engine);
  const a=await page(x,b,390,'light',{sw:true}),{p,c}=a;
  const result={engine,version:b.version(),width:390,before,files,errors:a.errors};
  const save=()=>write('timings/upgrade-'+engine+'.json',result);
  await x.publish();await a.open();
  const sw=()=>fs.readFileSync(x.tmp+'/public/sw.js','utf8').match(/-h-([0-9a-f]+)/)[1];
  const expected=sw();
  async function inspect(hash){
   await p.waitForFunction(async h=>navigator.serviceWorker.controller&&(await caches.keys()).some(k=>k.endsWith(h)),hash,{timeout:25000});
   return p.evaluate(async()=>{
    const names=await caches.keys();
    const keys=(await Promise.all(names.map(async n=>(await (await caches.open(n)).keys()).map(q=>new URL(q.url).pathname)))).flat();
    return {names,entries:keys.length,api:keys.filter(s=>s.startsWith('/api/'))};
   })
  }
  if(!await p.evaluate(()=>!!navigator.serviceWorker)){result.unsupported=true;save();return}
  result.old=await inspect(expected);save();
  for(const [dest,data] of backup)fs.writeFileSync(dest,data);
  const hash=sw();assert.notEqual(hash,expected);
  const begin=mono();
  await p.evaluate(async()=>{
   const r=await navigator.serviceWorker.ready;
   const controlled=new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',()=>resolve('changed'),{once:true}));
   await r.update();
   return Promise.race([controlled,new Promise((_,reject)=>setTimeout(()=>reject(Error('controller did not change')),30000))]);
  });
  result.onControllerChange=await p.evaluate(()=>caches.keys());
  await p.evaluate(async hash=>{
   for(let i=0;i<100;i++){
    const r=await navigator.serviceWorker.getRegistration(),names=await caches.keys();
    if(!r?.installing&&!r?.waiting&&r?.active?.state==='activated'&&names.length===1&&names[0].endsWith(hash))return;
    await new Promise(resolve=>setTimeout(resolve,60));
   }
  },hash);
  result.new=await inspect(hash);result.upgradeMs=mono()-begin;
  await x.publish({base:3278});
  const t=mono(),res=await p.reload({waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.interactiveAt>0);
  result.reloadMs=mono()-t;
  result.controlled=res.fromServiceWorker();
  result.index=await p.locator('#indexRow .vl').first().textContent();
  result.fromReload=crypto.createHash('sha256').update(await res.body()).digest('hex');
  result.local=crypto.createHash('sha256').update(fs.readFileSync(x.tmp+'/public/nova/tianshu.html')).digest('hex');
  result.checks=[];
  for(const f of files.filter(k=>!k.endsWith('/sw.js'))){
   const uri=f.split('/public')[1],t0=mono();
   const current=await p.evaluate(async uri=>{
    const sha=async res=>res&&Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await res.arrayBuffer()))).map(n=>n.toString(16).padStart(2,'0')).join('');
    const live=await sha(await fetch(uri));const cached=await sha(await caches.match(uri));
    return {live,cached};
   },uri);
   const target=crypto.createHash('sha256').update(fs.readFileSync(x.tmp+'/public'+uri)).digest('hex');
   result.checks.push({uri,current:target===current.live,cached:target===current.cached,readMs:mono()-t0});
  }
  result.cacheReadMs=await p.evaluate(async()=>{
   const records=[];
   const cache=caches;
   for(let i=0;i<20;i++){
    const start=performance.now(),res=await cache.match('/m');if(!res)throw Error('no shell in cache');
    await res.arrayBuffer();records.push(+(performance.now()-start).toFixed(2));
   }
   return records;
  });
  result.afterReload=await inspect(hash);
  result.privateCached=await p.evaluate(async()=>!!(await caches.match('/api/state')));
  await c.setOffline(true);
  result.offline=await p.evaluate(async()=>{try{const r=await fetch('/api/state');return {status:r.status,ok:r.ok}}catch(e){return {networkError:e.name,ok:false}}});
  await c.setOffline(false);
  result.recovered=await p.evaluate(async()=>{const r=await fetch('/m');return r.status});
  save();
  assert.equal(result.fromReload,result.local);assert.ok(result.checks.every(e=>e.current));
  assert.ok(!result.offline.ok&&!result.privateCached);assert.equal(result.new.api.length,0);assert.equal(result.afterReload.names.length,1);
  console.log(engine,result.old.names,result.new.names,result.upgradeMs,result.reloadMs,result.index,result.checks.filter(e=>!e.cached),result.errors);
 }finally{await b?.close();await x.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
