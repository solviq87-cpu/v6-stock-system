'use strict';
// Exercise the original cache, read projections and simulated ledger in isolation.
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),vm=require('node:vm');
const {createRequire}=require('node:module');
const server=require.resolve('../server'),source=fs.readFileSync(server,'utf8');
const {dashboardView,projectDashboardFocus,detailFocusRow}=require('../src/core/dashboard-view');
const {quoteNumbers}=require('../src/core/stock-measurements');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const day='2026-12-29',now=Date.parse(day+'T10:02:00+08:00'),code='600000',session=d=>d===day;
const original={code,tradeDate:day,quoteSource:'tencent',price:10,priceBasis:'unadjusted',canTrade:true,canNotify:true,
 pct:0,preClose:10,volume:20,volumeUnit:'lots',turnover:0.02,amount:20000,amountUnit:'CNY',amountMethod:'reported',
 quoteAt:now-5000,receivedAt:now-4800};
const recent={...original,quoteAt:now-1200,receivedAt:now-1000,price:10.4,pct:4,volume:300,turnover:0.03,amount:312000};
function section(a,b){
 const i=source.indexOf(a),j=source.indexOf(b,i);
 assert.ok(i>=0&&j>i);return source.slice(i,j);
}
const cache=new vm.Script('function limitPctOfCode(){return 10;}'+section('function ingestPx(rows)','function paperPrices()')+
 section('function collectPaperQuotes(includeGaps)','refreshPaperAuthority();'));
function setup(base,...ticks){
 const state={lastPx:new Map(),stocks:[base],stocksAt:base.receivedAt,stocksVersion:'b'.repeat(64),
  candidatePool:[{...base,focused:true}],measureSession:session};
 const writer=vm.createContext({S:state,require:createRequire(server),Date:class extends Date{static now(){return now;}}});
 cache.runInContext(writer);
 for(const row of ticks)writer.ingestPx([row]);
 const packet={...dashboardView(state,null,now,{measureSession:session}),trading:true};
 const card=projectDashboardFocus(packet,state,now,session).rows[0];
 const detail=detailFocusRow(state,{meta:{trading:true},state},code,now,session);
 return {card,detail,wire:state.lastPx.get(code)?.wireQuote,automatic:()=>writer.collectPaperQuotes(false)[code]};
}
const fields=['pct','volumeShares','amountYuan','turnover'];
const declarations=[
 ['pct','f3','pctConflict','pctStatus'],['volumeShares','f5','volumeConflict','volumeStatus'],
 ['amountYuan','f6','amountConflict','amountStatus'],['turnover','f8','turnoverConflict','turnoverStatus']
];
const values=q=>fields.map(k=>q[k]);
test('C03 ACT15 unchanged provider numbers support an independent price, a 30000-share capacity and a zero change',()=>{
 const a=setup(original,recent);
 assert.equal(a.card.baseQuote.pct,0);
 assert.deepEqual(values(a.card.currentQuote),[4,30000,312000,0.03]);
 assert.equal(a.automatic().inputProvenance.volume.value,30000);
});
for(const [name,key,conflict,status] of declarations){
 test('C03 POOL10 '+name+' veto survives publication, focus cache and security detail',()=>{
  for(const annotation of [{fieldIssues:{[key]:'invalid'}},{[conflict]:true},{[status]:'estimated'},
    {provenance:{quality:{fieldIssues:{[key]:'invalid'}}}},{sourceReceipt:{feed:{[conflict]:true}}}]){
   const row={...recent,...annotation},a=setup(original,row),b=setup(row);
   const expected=[4,30000,312000,0.03];
   expected[fields.indexOf(name)]=null;
   for(const q of [b.card.currentQuote,b.card.baseQuote,a.card.currentQuote,quoteNumbers(a.detail)]){
    assert.equal(q.price,10.4);
    assert.deepEqual(values(q),expected,JSON.stringify(annotation));
    assert.ok(['invalid','estimated','estimate','conflict'].includes(q[status]));
   }
   assert.equal(b.card.pct,expected[0]);
   assert.equal(a.wire.fieldIssues,undefined);
   if(name==='volumeShares')assert.ok(!a.automatic());
   else assert.equal(a.automatic().inputProvenance.volume.value,30000);
  }
 });
}
const manual={symbol:code,tradeDate:day,timestamp:now,quoteAt:now,receivedAt:now,source:'simulated',quoteSource:'offline',
 priceBasis:'unadjusted',suspended:false,tradable:true,volumeUnit:'shares',volume:30000,price:10.4,lowerLimit:9,upperLimit:11};
const order={orderId:'trial',tradeDate:day,symbol:code,quantity:300,priceBasis:'unadjusted',limitPrice:10.60,side:'buy'};
function book(t){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'act15-measure-'));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const file=path.join(tmp,'simulated.json');
 const svc=createPaperApplicationService({file,clock:()=>now,calendar:{isOpen:session}});
 svc.initialize(100000);svc.submit(order);
 return {svc,raw:()=>fs.readFileSync(file)};
}
test('ACT15 coherent nested provenance and explicit equivalent lots remain usable',t=>{
 const {svc}=book(t);
 const evidence={feed:{provenance:{quality:{sourceReceipt:{price:10.4,volume:300,volumeUnit:'lots'}}}}};
 svc.fill('trial','strike',{...manual,...evidence});
 assert.equal(svc.read().orders.trial.state.filledQuantity,300);
 assert.equal(setup(original,{...recent,...evidence}).automatic().inputProvenance.volume.value,30000);
});
const denials=[
 {fieldIssues:{f5:'invalid'}},{quality:{fieldIssues:{f5:'invalid'}}},{fieldIssues:{f2:'invalid'}},
 {quality:{priceConflict:true}},
 {provenance:{volumeConflict:true}},{provenance:{price:10.6}},
 {quality:{feed:{price:10.6}}},{sourceReceipt:{feed:{price:10.6}}},
 {provenance:{volume:30200}},{quality:{quality:{upperLimit:11.1}}},
 {quality:{provenance:{preClose:10.5}}},{quality:{feed:{sourceReceipt:{provenance:{currentPrice:10.6}}}}},
 {provenance:{feed:{quality:{sourceReceipt:{quality:{}}}}}},{quality:{provenance:[]}}
];
for(const extra of denials)test('ACT15 both new fills must refuse '+JSON.stringify(extra),t=>{
 const {svc,raw}=book(t),before=raw();
 assert.throws(()=>svc.fill('trial','strike',{...manual,...extra}));
 assert.deepEqual(raw(),before);
 assert.equal(svc.read().orders.trial.state.filledQuantity,0);
 assert.ok(!setup(original,{...recent,...extra}).automatic());
});
test('ACT15 nested source observation may not postdate its own enclosing receipt',t=>{
 const {svc,raw}=book(t),before=raw();
 const originalAt=now-100;
 assert.throws(()=>svc.fill('trial','strike',{...manual,timestamp:originalAt,quoteAt:originalAt,
   quality:{receivedAt:now-50,provenance:{feed:{sourceObservedAt:now-10}}}}));
 assert.deepEqual(raw(),before);
});

test('ACT15 same-source withdrawal excludes older live data in either arrival order, and only a later observation recovers',()=>{
 const next={...recent,quoteAt:now-50,receivedAt:now-20};
 for(const declaration of [{sourceReceipt:{withdrawn:true}},{feed:{quality:{withdrawn:true}}},{provenance:{suspended:true}},
   {quality:{feed:{price:10.6}}},{fieldIssues:{f2:'invalid'}},{quality:{priceConflict:true}}]){
  const stop={...recent,...declaration};
  for(const seq of [[stop],[original,stop],[stop,original],[stop,recent]]){
   const denied=setup(original,...seq),restored=setup(original,...seq,next);
   assert.ok(!denied.automatic());
   assert.equal(denied.card.currentQuote,null);assert.equal(denied.card.baseQuote,null);
   assert.equal(denied.card.price,10);assert.equal(denied.card.quoteReview.quoteAt,recent.quoteAt);
   assert.equal(restored.automatic().price,10.4);
   assert.equal(restored.card.currentQuote.quoteAt,next.quoteAt);
  }
 }
 for(const declaration of [{quoteSource:'sina'},{feed:{code:'000001'}},{receivedAt:now+1},{quoteAt:now+1,receivedAt:now+1}]){
  const row={...recent,...declaration};
  row.feed={...row.feed,quality:{withdrawn:true}};
  assert.equal(setup(original,row).automatic().price,10);
 }
});
