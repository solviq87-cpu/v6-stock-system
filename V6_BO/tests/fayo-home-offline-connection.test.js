'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'../public'),source=fs.readFileSync(path.join(root,'sw.js'),'utf8');
const origin='https://fayo.invalid';
function worker(){
 const handlers={},stores=new Map(),networkCalls=[],installed=[];
 const key=r=>new URL(typeof r==='string'?r:r.url,origin).href;
 const caches={async open(name){if(!stores.has(name))stores.set(name,new Map());const store=stores.get(name);return {
  async addAll(requests){for(const u of requests){assert.equal(u.cache,'reload');const parsed=new URL(u.url);assert.equal(parsed.origin,origin);installed.push(parsed.pathname+parsed.search);const pathname=parsed.pathname;const local=path.join(root,pathname.slice(1));const body=fs.existsSync(local)&&fs.statSync(local).isFile()?fs.readFileSync(local,'utf8'):'public-shell-fixture';store.set(key(u),new Response(body));}},
  async put(r,v){store.set(key(r),v.clone());},async match(r){return store.get(key(r))?.clone();}
 };},async keys(){return [...stores.keys()]},async delete(n){return stores.delete(n)}};
 let offline=false;let skipped=0,claimed=0;
 vm.runInNewContext(source,{URL,Response,Request,caches,self:{location:{origin},addEventListener:(n,f)=>handlers[n]=f,skipWaiting:async()=>{skipped++},clients:{claim:async()=>{claimed++}}},fetch:async(r,o)=>{networkCalls.push({url:r.url,options:o});if(offline)throw Error('isolated offline');return new Response('online-fixture');}});
 return {installed,stores,caches,networkCalls,offline(){offline=true},async lifecycle(n){let p;handlers[n]({waitUntil:x=>p=x});await p;},async get(url,opts){let p;handlers.fetch({request:new Request(new URL(url,origin),opts),respondWith:x=>p=x});return p;},get skipped(){return skipped},get claimed(){return claimed}};
}
const added=['/nova/home-session.mjs','/nova/home-pick-readout.mjs'];
test('research workspace status dependency is installed once and available offline',async()=>{
 const w=worker();await w.lifecycle('install');
 const url='/nova/research-status-card.mjs';
 const view=fs.readFileSync(path.join(root,'nova/evolution-view.js'),'utf8');
 assert.ok(view.includes("from './research-status-card.mjs'"));
 assert.equal(w.installed.filter(x=>x===url).length,1);
 w.offline();const response=await w.get(url);
 assert.equal(response.status,200);
 assert.equal(await response.text(),fs.readFileSync(path.join(root,url.slice(1)),'utf8'));
});
test('installed worker covers both actual new home-layout eager imports exactly once',async()=>{
 const w=worker();await w.lifecycle('install');const layout=fs.readFileSync(path.join(root,'nova/home-layout.js'),'utf8');
 for(const u of added){assert.ok(layout.includes("from './"+u.split('/').at(-1)+"'"),'actual home-layout import: '+u);assert.equal(w.installed.filter(x=>x===u).length,1,'precache: '+u);}
 assert.equal(w.skipped,1);
});
for(const url of added)test('fresh install can read new dependency offline: '+url,async()=>{
 const w=worker();await w.lifecycle('install');w.offline();const r=await w.get(url);assert.equal(r.status,200);assert.equal(await r.text(),fs.readFileSync(path.join(root,url.slice(1)),'utf8'));
});
for(const url of ['/assets/download.js?secret=fixture','/index.html?%53eCrEt=fixture','/nova/mark.svg?credential=fixture'])test('sensitive query is network-only: '+url,async()=>{
 const w=worker();assert.equal((await w.get(url)).status,200);assert.equal(w.stores.size,0,'never cache credential URL');w.offline();const r=await w.get(url);assert.equal(r.status,503);assert.equal(r.headers.get('cache-control'),'no-store');
});
test('new shell cache purges earlier fixed-reference cache, leaves unrelated cache intact',async()=>{
 const w=worker();const prior='quant-dashboard-m-20261126ab-integration-audit-2-task5-offline-1';const old=await w.caches.open(prior);await old.put('/assets/download.js?secret=fixture',new Response('old-private-fixture'));await w.caches.open('unrelated-app');await w.lifecycle('install');await w.lifecycle('activate');assert.equal(w.claimed,1);assert.ok(!w.stores.has(prior));assert.ok(w.stores.has('unrelated-app'));assert.equal([...w.stores.keys()].filter(k=>k.startsWith('quant-dashboard-m-')).length,1);
});
test('public versioned app and CSS remain present, no API or credentials in precache',async()=>{
 const w=worker();await w.lifecycle('install');assert.ok(w.installed.includes('/nova/app.js?v=20261217ao-unified-acceptance1'));assert.ok(w.installed.includes('/nova/fayo.css?v=20261217ao-unified-acceptance1'));assert.ok(w.installed.every(x=>!/^\/(api|srcpkg)\//.test(x)));assert.ok(w.installed.every(x=>![...new URL(x,origin).searchParams.keys()].some(k=>/token|auth|password|sharecode|secret|credential/i.test(k))));
});

test('the radar receiver contract is present on first offline navigation',async()=>{
 const w=worker();await w.lifecycle('install');
 const url='/nova/radar-card-check.mjs';
 assert.match(fs.readFileSync(path.join(root,'nova/opportunity-radar.js'),'utf8'),/from '\.\/radar-card-check\.mjs'/);
 assert.equal(w.installed.filter(x=>x===url).length,1);
 w.offline();const response=await w.get(url);
 assert.equal(response.status,200);
 assert.equal(await response.text(),fs.readFileSync(path.join(root,url.slice(1)),'utf8'));
});
