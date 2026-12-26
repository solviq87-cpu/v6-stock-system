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
test('capacity and absent archive never show partial or zero return',()=>{const broad=backend.projectRadarStrategyCohort({...req,now,listCells:()=>Array.from({length:513},(_,i)=>({day,code:String(600000+i)})),review:()=>{throw Error('no read');}});a.ok(output(broad).includes('未返回截断战绩'));const absent=backend.projectRadarStrategyCohort({...req,now,listCells:()=>{throw Error('missing');},review:()=>null});a.ok(output(absent).includes('不是零样本'));});
test('valid empty retained scope is explicitly not the entire market',()=>{const empty=backend.projectRadarStrategyCohort({...req,now,listCells:()=>[],review:()=>null});a.ok(output(empty).includes('没有公开记录'));a.ok(output(empty).includes('不代表全市场'));});
test('wrong scope or asserted probability/trade permission fails closed',()=>{for(const patch of [{day:'2026-11-21'},{code},{canTrade:true},{winRate:10},{performanceCertified:true}])a.equal(output({...make(),...patch}),unknown);});
test('broken count conservation or duplicate strategy or provider is not rendered',()=>{for(const change of [r=>r.counts.observed++,r=>r.strategies.push(r.strategies[0]),r=>r.strategies[0].providers[1].provider=r.strategies[0].providers[0].provider,r=>r.strategies[0].providers[0].samples++]){const r=make();change(r);a.equal(output(r),unknown);}});
test('mixed-provider and insufficient-data assessment cannot be relabeled as a certified decline',()=>{const r=make();r.strategies[0].assessment={status:'descriptive-decline',averageDeltaPct:-20,positiveRateDeltaPoints:-100,decayCertified:false};a.equal(output(r),unknown);const s=make({missing:true});s.strategies[0].providers[0].assessment={status:'descriptive-decline',averageDeltaPct:-20,positiveRateDeltaPoints:-100,decayCertified:false};a.equal(output(s),unknown);});
test('date and code validation limits requests to 31 days at the selected radar day',()=>{a.equal(validCohortScope(req,day),true);for(const q of [{...req,fromDay:'2026-09-01'},{...req,day:'2026-11-21'},{...req,fromDay:'2026-11-31'},{...req,code:'bad'}])a.equal(validCohortScope(q,day),false);});
test('editor alone can explicitly read the bounded GET; no automatic request',async()=>{const calls=[],states=[],ctx={role:'view',api:async(...args)=>{calls.push(args);return {ok:true,result:make()};}},reader=createCohortReader(ctx,x=>states.push(x));reader.sync(day);a.equal(await reader.load(req),false);a.equal(calls.length,0);ctx.role='edit';reader.sync(day);a.equal(calls.length,0);a.equal(await reader.load(req),true);a.equal(calls.length,1);a.equal(calls[0][0],'/api/opportunity-radar?view=strategy-cohort&fromDay='+fromDay+'&day='+day);a.equal(calls[0][1].method,'GET');a.equal(states.at(-1).status,'received');});
test('draft input or radar date change invalidates late result',async()=>{let resolve;const states=[],ctx={role:'edit',api:()=>new Promise(r=>resolve=r)},reader=createCohortReader(ctx,x=>states.push(x));reader.sync(day);let pending=reader.load(req);reader.invalidate();resolve({ok:true,result:make()});a.equal(await pending,false);a.equal(states.at(-1).status,'idle');pending=reader.load(req);reader.sync(day,true);resolve({ok:true,result:make()});a.equal(await pending,false);a.equal(states.at(-1).status,'idle');});
test('newer request supersedes old response and failure clears values',async()=>{const callbacks=[],states=[],ctx={role:'edit',api:()=>new Promise(r=>callbacks.push(r))},reader=createCohortReader(ctx,x=>states.push(x));reader.sync(day);const x=reader.load(req),y=reader.load({...req,code});callbacks[0]({ok:true,result:make()});a.equal(await x,false);callbacks[1]({ok:false});a.equal(await y,false);a.equal(states.at(-1).status,'unavailable');a.ok(!states.at(-1).lines.join('').includes('已观察'));});
test('revocation and explicit stop discard received and pending values',async()=>{let resolve;const states=[],ctx={role:'edit',api:()=>new Promise(r=>resolve=r)},reader=createCohortReader(ctx,x=>states.push(x));reader.sync(day);let pending=reader.load(req);ctx.role='view';reader.sync(day);resolve({ok:true,result:make()});a.equal(await pending,false);ctx.role='edit';reader.sync(day);pending=reader.load(req);reader.stop();resolve({ok:true,result:make()});a.equal(await pending,false);a.deepEqual(states.at(-1).lines,[]);});

function rankedReceipt({same=false,sourceSplit=false,partial=false,short=false,versionOnly=false,wide=false,unattributed=false}={}){
 return backend.projectRadarStrategyCohort({...req,now,listCells:()=>cells,review:(d,c)=>{
  const i=cells.findIndex(x=>x.day===d&&x.code===c),id=hash(i+1),high=['600002','600003'].includes(c);
  if(partial&&i===0)return null;
  const missing=short&&high,change=same?0:high?12:-3;
  const rules=unattributed&&i===0?null:wide?Array.from({length:14},(_,j)=>({id:'radar/'+(high?'z':'a')+String(j).padStart(2,'0'),version:'v1'})):
   [{id:versionOnly?'radar/rank':high?'radar/rank-high':'radar/rank-low',version:versionOnly&&high?'v2':'v1'}];
  const target=new Date(Date.parse(d+'T00:00:00Z')+86400000).toISOString().slice(0,10);
  const x={rootSignalId:id,targetDay:target,calendarHash:hash(500),status:missing?'missing-bar':'observed-price-change',
   anchor:{rootSignalId:id,code:c,day:d,priceBasis:'unadjusted',price:10,source:sourceSplit&&high?'eastmoney':'tencent'},
   rules,changePct:missing?null:change,close:missing?null:10*(1+change/100),receivedAt:now-1,
   binding:missing?null:{rootSignalId:id,anchorArchiveId:hash(1000+i),targetBarArchiveHash:hash(2000+i),observationHash:hash(3000+i),calendarHash:hash(500)}};
  return {scope:'editor-original-radar-next-session',day:d,code:c,asOf:now,status:'available',rootCount:1,observedCount:missing?0:1,rows:[x],canTrade:false};
 }});
}
const rankLines=r=>cohortReadout(r,req).filter(x=>/^第[0-9]+名 · /.test(x));
test('historical order uses full original same-source qualified rule-version observations, not live ranking',()=>{
 const r=rankedReceipt(),lines=rankLines(r);
 a.equal(lines.length,2);a.ok(lines[0].startsWith('第1名 · radar/rank-high · v1'));a.ok(lines[0].includes('+12.00%'));a.ok(lines[1].startsWith('第2名 · radar/rank-low · v1'));
 a.ok(lines.every(x=>x.includes('已观察 16/16')));a.equal(r.rankingModified,false);a.equal(r.performanceCertified,false);a.equal(r.canTrade,false);
 a.ok(output(r).includes('不是可比收益认证、买卖建议或实时选股权重'));
});
test('valid equal zero historical observations share a displayed rank',()=>{
 const lines=rankLines(rankedReceipt({same:true}));a.equal(lines.length,2);a.ok(lines.every(x=>x.startsWith('第1名')&&x.includes('平均价格变化 0.00%')));
});
test('separate providers cannot compete and singleton cohorts are not assigned ranks',()=>{
 const r=rankedReceipt({sourceSplit:true}),s=output(r);a.deepEqual(rankLines(r),[]);
 a.ok(s.includes('排序来源 eastmoney：符合门槛 1 个'));a.ok(s.includes('排序来源 tencent：符合门槛 1 个'));a.ok(s.includes('不足2个，不产生名次'));
});
test('missing outcomes and insufficient two-window coverage are excluded, not ranked last or as zero',()=>{
 const r=rankedReceipt({short:true}),s=output(r);a.deepEqual(rankLines(r),[]);
 a.ok(s.includes('符合门槛 1 个规则版本 · 未进入排序 1 个'));a.ok(s.includes('不足2个，不产生名次'));
});
test('missing cells and legacy unattributed roots block all historical ordering',()=>{
 for(const r of [rankedReceipt({partial:true}),rankedReceipt({unattributed:true})]){
  a.deepEqual(rankLines(r),[]);a.ok(output(r).includes('档案或规则归属不完整，暂停历史排序'));
 }
});
test('two versions of a rule retain distinct visible identities and are never merged',()=>{
 const lines=rankLines(rankedReceipt({versionOnly:true}));a.equal(lines.length,2);
 a.ok(lines[0].startsWith('第1名 · radar/rank · v2'));a.ok(lines[1].startsWith('第2名 · radar/rank · v1'));
});
test('ordering examines all validated rule versions before display limit and discloses truncation',()=>{
 const r=rankedReceipt({wide:true}),lines=rankLines(r);a.equal(r.strategies.length,28);a.equal(lines.length,24);
 a.ok(lines[0].startsWith('第1名 · radar/z00'));a.ok(lines[13].startsWith('第1名 · radar/z13'));a.ok(lines[14].startsWith('第15名 · radar/a00'));
 a.ok(output(r).includes('符合门槛共 28 个，仅展示前24个排序结果，可能省略并列项'));
});
test('invalid cohort receipts do not expose any rank or retain an old result',()=>{
 const r=rankedReceipt();r.strategies[1].providers[0].assessment.status='insufficient-coverage';
 a.equal(output(r),unknown);a.deepEqual(rankLines(r),[]);
});

test('daily readout displays original dates, complete totals and no missing date as a zero',()=>{const s=output();a.ok(s.includes('每日信号战绩（按原发现日期归集）'));a.ok(s.includes('2026-11-09 · 已读证券日单元 4/4'));a.ok(s.includes('2026-11-19 · 已读证券日单元 4/4'));a.ok(!s.includes('2026-11-15 · 已读'));});
test('daily partial and missing outcomes cannot be displayed as zero return',()=>{a.ok(output(make({unavailable:true})).includes('仅可核验子集'));a.ok(output(make({missing:true})).includes('未知 4'));const r=backend.projectRadarStrategyCohort({...req,now,listCells:()=>[cells[0]],review:()=>null});a.ok(output(r).includes('当日战绩未知（档案不可用）'));});
test('daily duplicate dates, count drift, impossible observation days and missing rows fail closed',()=>{for(const mutate of [r=>r.daily.push(r.daily[0]),r=>r.daily[0].retainedCells++,r=>r.daily[0].observedDays=2,r=>r.daily.pop(),r=>r.daily[0].averagePriceChangePct=99,r=>r.daily[0].day='2026-11-30']){const r=make();mutate(r);a.equal(output(r),unknown);}});
test('legacy backend may show existing aggregate but never reconstruct daily history',()=>{const r=make();delete r.daily;const s=output(r);a.ok(s.includes('每日战绩未知'));a.ok(s.includes('原根描述统计'));a.ok(!s.includes('2026-11-09 · 已读证券日单元'));});

test('new larger daily scopes render exact retained totals without dropping cells',()=>{const large=Array.from({length:148},(_,i)=>({day,code:String(600000+i)}));const r=backend.projectRadarStrategyCohort({...req,now,listCells:()=>large,review:(d,c)=>({scope:'editor-original-radar-next-session',day:d,code:c,asOf:now,status:'no-public-records',rootCount:0,observedCount:0,rows:[],canTrade:false})});const s=output(r);a.ok(s.includes('留存证券日单元 148/148'));a.ok(s.includes(day+' · 已读证券日单元 148/148'));a.equal(r.counts.samples,0);});
test('old limits remain readable but new or fabricated capacity must match the complete contract',()=>{const legacy=make();legacy.limits={calendarDays:31,securityDayCells:32,roots:1024,ruleVersions:512};a.ok(output(legacy).includes('留存证券日单元 32/32'));for(const mutate of [r=>delete r.limits.journalBytes,r=>r.limits.journalRecords=9999,r=>r.limits.securityDayCells=513,r=>r.daily[0].retainedCells=513]){const r=make();mutate(r);a.equal(output(r),unknown);}});

test('R18 R20 unknown reasons are visible and conserved across days and providers',()=>{
 const r=make({missing:true});
 const lines=cohortReadout(r,req).join('\n');
 a.match(lines,/未判定原因 缺日线/);
 const day=r.daily.find(x=>x.unknown);
 day.unknownByReason={'corporate-action-unknown':day.unknown};
 a.deepEqual(cohortReadout(r,req),['跨日战绩回执待核验']);
});
