'use strict';
// Node 22 from V6_BO. Fixed clocks, in-memory inputs. No server or outside requests.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const native=require('node:module').createRequire(path.resolve('server.js'));
const {baseQuoteEligibility,quoteUseEligibility}=native('./src/core/quote-observation-view');
const {dashboardView}=native('./src/core/dashboard-view');
const {baseCollectionSlot}=native('./src/core/refresh-cadence');
const day='2026-12-29',asMs=t=>Date.parse(day+'T'+t+'+08:00'),start=asMs('10:17:00');
const row=(age,patch={})=>({tradeDate:day,code:'600000',name:'受控样本',price:10.1,pct:1,preClose:10,volume:2000,amount:2e6,volumeUnit:'lots',priceBasis:'unadjusted',
 quoteSource:'tencent',quoteAt:start-age,receivedAt:start-100,canTrade:true,canNotify:true,priceStatus:'reported',...patch});
const ttl=[];
for(const [name,q] of [...[15000,15001,600000,600001].map(n=>[n+'ms',row(n)]),
 ['missing source clock',row(1000,{quoteAt:null})],['wrong trade date',row(1000,{tradeDate:'2026-12-28'})],
 ['previous day',row(86400000,{tradeDate:'2026-12-28'})],['future clock',row(-1)],['missing price',row(1000,{price:null})],
 ['source conflict',row(1000,{sourceConflict:true})],['expired supplier deadline',row(1000,{validUntil:start-1})]]){
 const b=baseQuoteEligibility(q,start),i=quoteUseEligibility(q,start);
 ttl.push({name,base:b.eligible,baseReason:b.missingReason,trade:i.canTrade,notify:i.canNotify,instantReason:i.missingReason});
}
const session=['09:29:59','09:30:00','09:39:59','09:40:00','11:29:59','11:30:00','12:59:59','13:00:00','14:56:59','14:57:00','15:00:00','15:00:01'].map(local=>{
 const t=asMs(local),slot=baseCollectionSlot(t,true);
 return {local,slotStart:slot&&new Date(slot+28800000).toISOString().slice(11,19),closedDay:baseCollectionSlot(t,false)};
});
const js=fs.readFileSync('server.js','utf8');
const src=js.slice(js.indexOf('function marketMood()'),js.indexOf('let _envColdCache='));
const S={stocks:[],stocksAt:start,stocksVersion:'b'.repeat(64),candidatePool:[]};
let at=start;
const context=vm.createContext({S,Date:class extends Date{static now(){return at}},require:native,
 A:native('./analysis'),sectorMktFlow:()=>null,idxRtLine:()=>null,boardQualityOf:()=>({}),todayStr:()=>day.replaceAll('-','')});
vm.runInContext(src,context);
async function main(){
 const {pulseBreadth}=await import(pathToFileURL(path.resolve('public/nova/market-evidence.js')));
 const normal=[row(1500),row(1000,{code:'600001',price:9.9,pct:-1})];
 const sample=[];
 for(const [name,delay,items] of [['both fresh',0,normal],['one stale',14000,normal],['both stale',16000,normal],
  ['five minutes',300000,normal],['expired',600001,normal],['missing price',0,[normal[0],{...normal[1],price:null}]],['empty',0,[]]]){
  at=start+delay;S.stocks=items;
  const m=context.marketMood(),dashboard=dashboardView(S,m,at,{measureSession:d=>d===day});
  const p=pulseBreadth({marketClock:{day,trading:true},trading:true,dashboard},null,at);
  sample.push({name,readDelayMs:delay,rows:items.length,base:items.filter(q=>baseQuoteEligibility(q,at).eligible).length,
   up:m.upN,down:m.downN,quoteWindowMs:m.breadthQuality.quoteWindowMs,mood:m.mood,
   homepage:p?{up:p.up,down:p.down,pct:p.pct,observed:p.scope.sample}:null});
 }
 console.log(JSON.stringify({source:'synthetic; no independent marketDistribution, flows, board quality or international indices',
  ttl,session,sample},null,2));
 assert.deepEqual(ttl.filter(r=>r.base).map(x=>x.name),['15000ms','15001ms','600000ms']);
 assert.deepEqual(ttl.filter(r=>r.trade||r.notify).map(x=>x.name),['15000ms']);
 assert.ok(session.every(s=>s.closedDay===null));
 assert.deepEqual(sample[0].homepage,{up:1,down:1,pct:50,observed:2});
 assert.equal(sample[2].base,2);assert.equal(sample.at(-1).homepage,null);
}
main().catch(e=>{console.error(e);process.exitCode=1});
