'use strict';
// Isolated worker inputs only. Never call a supplier or register a signal.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {digest,readCheckpoint,targetFor}=require('../src/selection/checkpoint');
const {evaluate}=require('../src/selection/risk-tracking');
const {createFastStockWatch}=require('../src/core/fast-stock-watch');
const {priceBook}=require('../src/selection/prices');
const {empty,restrictions}=require('../src/selection/directory');
const {rememberFirst}=require('../src/selection/learning-observations');
const day='2026-12-25',start=Date.parse(day+'T10:00:00+08:00');
const code='600007',name='中国国贸';
test('same generation observes a departed signal and private watch, keeps its veto through a restart and never learns a warning as a hit',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-watch-')),dir=path.join(root,'data');
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const watch=createFastStockWatch(path.join(dir,'fast-stock-watch.json'));
 watch.set(code,true,name,{direction:'below',price:10,approachDistance:0,expiresAt:start+60000});
 const signalId=digest([day,code,'original']);
 const item={day,code,name,score:99,signalId,selectedAt:start,sourceAt:start-2000,receivedAt:start-1000,
  entry:{price:10},strategyVersion:'f70ee237/ranked',reasons:['原始入选依据'],scoreBasis:['隔离校验'],
  risks:[],invalidation:['证据撤回'],...restrictions};
 const run=(now,price,previous,shown)=>{
  const stock={code,name,price,pct:Math.round((price-10)*10),preClose:10,amount:price===10?8e6:1e6,
   amountUnit:'CNY',tradeDate:day,quoteSource:'tencent',quoteAt:now-2000,receivedAt:now-1000,priceBasis:'unadjusted'};
  const state={day,stocks:[stock],stocksAt:now,klines:new Map(),inputWarnings:[]};
  const view={...empty(day,'partial'),completedAt:now,prices:priceBook(state,now)};
  const pool=view.pools.find(p=>p.id==='ranked');
  if(shown)Object.assign(pool,{items:[structuredClone(item)],status:'partial'});
  const alerts=evaluate({root,state,view,now,previous,results:{ranked:{items:[item]}},check:()=>null,registered:[]});
  rememberFirst(view,previous,now);
  assert.deepEqual(alerts,[]);
  return view;
 };
 const initial=run(start,10,null,true);
 assert.equal(initial.riskMonitors.length,2);
 assert.equal(initial.riskMonitors.find(r=>r.poolId==='watch').levels[0].price,10);
 const next=run(start+5000,9.8,initial,false);
 const veto=next.riskMonitors.find(r=>r.signalId===signalId);
 assert.equal(veto.score,99);assert.equal(veto.level,'high');assert.equal(veto.blocked,true);
 assert.equal(veto.entry.price,10);assert.equal(veto.price,9.8);
 const event=next.riskChanges.find(c=>c.signalId===signalId&&c.reason.includes('流动性'));
 assert.equal(event.changePct,-2);assert.deepEqual(event.originalReasons,item.reasons);
 assert(next.riskChanges.every(c=>c.learningEligible===false));
 const file=targetFor(dir,day),body={view:next,quotes:[]};
 fs.mkdirSync(path.dirname(file),{mode:0o700});
 fs.writeFileSync(file,JSON.stringify({...body,sha256:digest(body)}),{mode:0o600});
 const again=run(start+10000,9.8,readCheckpoint(dir,day).view,false);
 assert.deepEqual(again.riskChanges,next.riskChanges);
 watch.set(code,false);
 const after=run(start+15000,9.8,again,false);
 assert.equal(after.riskMonitors.length,1);
 assert.equal(after.riskMonitors[0].signalId,signalId);
});
