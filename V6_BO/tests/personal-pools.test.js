'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {publication}=require('../src/selection/publication');
const {directory}=require('../src/selection/directory');
const {scan}=require('../src/selection/scan');
const {createPools}=require('../src/server/personal-pools');
const {fixture,day,now}=require('./fixtures/personal-relay.cjs');
const {clock,writeBatch,write}=require('./fixtures/personal-inputs.cjs');
function isolated(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-view-'));
 fs.mkdirSync(path.join(root,'data'),{mode:0o700});
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 return root;
}
const byId=(view,id)=>view.pools.find(p=>p.id===id);
test('directory kept in sync with the original owner pool list',()=>{
 const shell=fs.readFileSync(path.join(__dirname,'../public/nova/muse-wiring-shell.mjs'),'utf8');
 const definitions=shell.split('export const POOL_DEFS = [')[1].split('];')[0];
 const pairs=[...definitions.matchAll(/id: "([^"]+)", pool: "([^"]+)"/g)].map(m=>m.slice(1));
 assert.equal(pairs.length,22);
 assert.deepEqual(directory.map(p=>[p.id,p.label]),pairs);
});
test('one validated generation drives the four relay views without independent reranking or grants',()=>{
 const failures=[],S=fixture();
 const {view}=publication(S,now,{},(...args)=>failures.push(args));
 assert.deepEqual(failures,[]);
 assert.equal(view.status,'partial');
 assert.equal(byId(view,'limits').count,8);
 const first=byId(view,'relay-first'),second=byId(view,'relay-second'),next=byId(view,'relay-next');
 assert.deepEqual([first.items.length,second.items.length,next.items.length],[3,3,4]);
 assert.ok(second.items.every(row=>next.items.find(x=>x.code===row.code)?.signalId===row.signalId));
 assert.ok([...first.items,...next.items].every(x=>Number.isFinite(x.score)&&x.scoreBasis.length>0&&
  x.reasons.length&&x.risks.length&&x.invalidation.length&&x.canNotify===false&&x.canRecommend===false));
 assert.equal(next.count,null);
 assert.equal(byId(publication({...S,ztDayProbed:false},now).view,'relay-next').count,null);
 assert.equal(byId(publication({...S,imported:true},now).view,'relay-next').items.length,0);
});
test('no live source gives 22 unknown counts, separate historical day for a retained relay receipt',t=>{
 const root=isolated(t),next=Date.parse('2026-12-28T16:00:00+08:00');
 const r=scan(root,next).view;
 assert.equal(r.status,'unavailable');
 assert.ok(r.pools.length===22&&r.pools.every(p=>p.count===null&&p.missing.length));
 const {results}=require('../src/selection/engine').runProducers(fixture(),now);
 write(root,'strategy_cards.json',{at:now,yierAsOf:'20261225',lianbanAsOf:'20261225',
  yierList:results['relay-first'].items,lianbanList:results['relay-next'].items});
 const archive=scan(root,next).view;
 const second=byId(archive,'relay-second');
 assert.equal(second.status,'retained');
 assert.equal(second.count,null);
 assert.equal(second.day,day);
 assert.equal(second.items.length,3);
 assert.equal(archive.plans,null);
 assert.ok(second.items.every(x=>x.day===day&&!x.canNotify&&!x.learningEligible));
});
test('private original -> scheduler -> projection -> same observation in delivery, expiry, restart and withdrawal',async t=>{
 const root=isolated(t),file=path.join(root,'data/personal-daily.json');
 let at=clock('09:25:30'),runs=0;
 const sent=[],primary=()=>true;
 const start=()=>createPools({file,engine:'isolated',clock:()=>at,consume:msg=>sent.push(msg),
  read:async q=>{runs++;return {status:200,result:scan(root,q.now)};}});
 const poll=p=>p.poll(primary,()=>{});
 writeBatch(root,at);
 const a=start();t.after(()=>a.close());await poll(a);
 const first=a.view(primary);
 assert.equal(first.status,'partial');
 assert.equal(byId(first,'auction').items.length,20);
 assert.equal(sent.length,1);
 assert.deepEqual(sent[0].pools,first.pools);
 assert.equal(sent[0].kind,'observation');
 assert.ok(byId(first,'auction').items.every(r=>r.sourceAt<r.selectedAt&&!r.canNotify&&r.reasons.length));
 await poll(a);a.close();
 const b=start();t.after(()=>b.close());await poll(b);
 assert.equal(runs,1);assert.equal(sent.length,1);
 assert.deepEqual(b.view(primary),first);
 at+=16000;
 assert.equal(b.view(primary).status,'expired');
 at=clock('10:00:00');writeBatch(root,at);
 await poll(b);
 const second=b.view(primary);
 assert.equal(byId(second,'intraday').items.length,20);
 assert.notEqual(first.version,second.version);
 assert.ok(second.pools.every(p=>p.count===null));
 writeBatch(root,at,{withdrawn:true});
 assert.equal(b.view(primary).status,'expired');
 await poll(b);
 assert.equal(byId(b.view(primary),'intraday').items.length,0);
 assert.equal(sent.length,2);
 assert.equal(b.view(()=>false).status,'idle');
});
