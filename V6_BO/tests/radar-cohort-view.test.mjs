import {test} from 'node:test';
import a from 'node:assert/strict';
import backend from '../src/core/radar-strategy-cohort.js';
import {validCohortScope,cohortReadout,createCohortReader,createRadarCohortPanel} from '../public/nova/radar-cohort-view.mjs';
const fromDay='2026-11-09',day='2026-11-20',now=Date.parse('2026-11-25T16:00:00+08:00'),code='600000',req={fromDay,day,code:null};
const dates=['2026-11-09','2026-11-10','2026-11-11','2026-11-12','2026-11-16','2026-11-17','2026-11-18','2026-11-19'];
const cells=dates.flatMap(day=>['600000','600001','600002','600003'].map(code=>({day,code})));
const hash=i=>i.toString(16).padStart(64,'0');
function make({single=false,zero=false,missing=false,unavailable=false,legacy=false,splitVersion=false}={}){
 return backend.projectRadarStrategyCohort({...req,now,listCells:()=>cells,review:(d,c)=>{
  const i=cells.findIndex(x=>x.day===d&&x.code===c),id=hash(i+1),change=zero?0:d<'2026-11-15'?10:-10;
  if(unavailable&&i===0)return null;
  const x={rootSignalId:id,targetDay:'2026-11-23',calendarHash:hash(500),status:missing?'missing-bar':'observed-price-change',
   anchor:{rootSignalId:id,code:c,day:d,priceBasis:'unadjusted',price:10,source:single||['600000','600001'].includes(c)?'tencent':'eastmoney'},
   rules:legacy?null:[{id:'radar/a',version:splitVersion&&d>='2026-11-15'?'v2':'v1'}],changePct:missing?null:change,close:missing?null:10*(1+change/100),
   receivedAt:now-1,binding:missing?null:{rootSignalId:id,anchorArchiveId:hash(1000+i),targetBarArchiveHash:hash(2000),observationHash:hash(3000),calendarHash:hash(500)}};
  return {scope:'editor-original-radar-next-session',day:d,code:c,asOf:now,status:'available',rootCount:1,observedCount:missing?0:1,rows:[x],canTrade:false};
 }});
}
const output=(r=make(),q=req)=>cohortReadout(r,q).join('\n');
const unknown='跨日战绩回执待核验';
test('actual backend mixed-source cohort shows two strata, not a combined decay diagnosis',()=>{const s=output();a.ok(s.includes('多供应商混合，不给合并方向'));a.ok(s.includes('原供应商 tencent'));a.ok(s.includes('原供应商 eastmoney'));a.ok(s.includes('描述性下降观察'));a.ok(s.includes('不是实际盈亏'));});
test('single source complete cohort displays its original descriptive comparison',()=>{const s=output(make({single:true}));a.ok(s.includes('描述性下降观察'));a.ok(!s.includes('多供应商混合'));});
test('legitimate zero values and absent outcomes stay distinct',()=>{a.ok(output(make({zero:true})).includes('平均价格变化 0.00%'));const s=output(make({missing:true}));a.ok(s.includes('已观察 0/32'));a.ok(s.includes('未知 32'));a.ok(!s.includes('平均价格变化 0.00%'));});
test('partial and legacy attribution block change diagnosis',()=>{a.ok(output(make({unavailable:true})).includes('证据不完整，暂停比较'));const s=output(make({legacy:true}));a.ok(s.includes('未归属规则根 32'));a.ok(!s.includes('描述性下降观察'));});
test('version-specific cohorts remain separate with insufficient comparisons',()=>{const s=output(make({splitVersion:true}));a.ok(s.includes('radar/a · v1'));a.ok(s.includes('radar/a · v2'));a.ok(!s.includes('描述性下降观察'));});
test('capacity and absent archive never show partial or zero return',()=>{const broad=backend.projectRadarStrategyCohort({...req,now,listCells:()=>[...cells,{day,code:'600004'}],review:()=>{throw Error('no read');}});a.ok(output(broad).includes('未返回截断战绩'));const absent=backend.projectRadarStrategyCohort({...req,now,listCells:()=>{throw Error('missing');},review:()=>null});a.ok(output(absent).includes('不是零样本'));});
test('valid empty retained scope is explicitly not the entire market',()=>{const empty=backend.projectRadarStrategyCohort({...req,now,listCells:()=>[],review:()=>null});a.ok(output(empty).includes('没有公开记录'));a.ok(output(empty).includes('不代表全市场'));});
test('wrong scope or asserted probability/trade permission fails closed',()=>{for(const patch of [{day:'2026-11-21'},{code},{canTrade:true},{winRate:10},{performanceCertified:true}])a.equal(output({...make(),...patch}),unknown);});
test('broken count conservation or duplicate strategy or provider is not rendered',()=>{for(const change of [r=>r.counts.observed++,r=>r.strategies.push(r.strategies[0]),r=>r.strategies[0].providers[1].provider=r.strategies[0].providers[0].provider,r=>r.strategies[0].providers[0].samples++]){const r=make();change(r);a.equal(output(r),unknown);}});
test('mixed-provider and insufficient-data assessment cannot be relabeled as a certified decline',()=>{const r=make();r.strategies[0].assessment={status:'descriptive-decline',averageDeltaPct:-20,positiveRateDeltaPoints:-100,decayCertified:false};a.equal(output(r),unknown);const s=make({missing:true});s.strategies[0].providers[0].assessment={status:'descriptive-decline',averageDeltaPct:-20,positiveRateDeltaPoints:-100,decayCertified:false};a.equal(output(s),unknown);});
test('date and code validation limits requests to 31 days at the selected radar day',()=>{a.equal(validCohortScope(req,day),true);for(const q of [{...req,fromDay:'2026-09-01'},{...req,day:'2026-11-21'},{...req,fromDay:'2026-11-31'},{...req,code:'bad'}])a.equal(validCohortScope(q,day),false);});
test('editor alone can explicitly read the bounded GET; no automatic request',async()=>{const calls=[],states=[],ctx={role:'view',api:async(...args)=>{calls.push(args);return {ok:true,result:make()};}},reader=createCohortReader(ctx,x=>states.push(x));reader.sync(day);a.equal(await reader.load(req),false);a.equal(calls.length,0);ctx.role='edit';reader.sync(day);a.equal(calls.length,0);a.equal(await reader.load(req),true);a.equal(calls.length,1);a.equal(calls[0][0],'/api/opportunity-radar?view=strategy-cohort&fromDay='+fromDay+'&day='+day);a.equal(calls[0][1].method,'GET');a.equal(states.at(-1).status,'received');});
test('draft input or radar date change invalidates late result',async()=>{let resolve;const states=[],ctx={role:'edit',api:()=>new Promise(r=>resolve=r)},reader=createCohortReader(ctx,x=>states.push(x));reader.sync(day);let pending=reader.load(req);reader.invalidate();resolve({ok:true,result:make()});a.equal(await pending,false);a.equal(states.at(-1).status,'idle');pending=reader.load(req);reader.sync(day,true);resolve({ok:true,result:make()});a.equal(await pending,false);a.equal(states.at(-1).status,'idle');});
test('newer request supersedes old response and failure clears values',async()=>{const callbacks=[],states=[],ctx={role:'edit',api:()=>new Promise(r=>callbacks.push(r))},reader=createCohortReader(ctx,x=>states.push(x));reader.sync(day);const x=reader.load(req),y=reader.load({...req,code});callbacks[0]({ok:true,result:make()});a.equal(await x,false);callbacks[1]({ok:false});a.equal(await y,false);a.equal(states.at(-1).status,'unavailable');a.ok(!states.at(-1).lines.join('').includes('已观察'));});
test('revocation and explicit stop discard received and pending values',async()=>{let resolve;const states=[],ctx={role:'edit',api:()=>new Promise(r=>resolve=r)},reader=createCohortReader(ctx,x=>states.push(x));reader.sync(day);let pending=reader.load(req);ctx.role='view';reader.sync(day);resolve({ok:true,result:make()});a.equal(await pending,false);ctx.role='edit';reader.sync(day);pending=reader.load(req);reader.stop();resolve({ok:true,result:make()});a.equal(await pending,false);a.deepEqual(states.at(-1).lines,[]);});
