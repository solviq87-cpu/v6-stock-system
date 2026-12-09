'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createOpportunityRadar}=require('../src/server/opportunity-radar');
const {appendEvent}=require('../src/core/research-workspace-store');
const {readRadarNextSessionReview}=require('../src/core/radar-next-session-review');
const day='2026-11-20',target='2026-11-23',code='600000',at=Date.parse(day+'T10:10:00+08:00'),after=Date.parse(target+'T16:10:00+08:00');
test('real public journal, explicit first price basis and original verified daily archive bind a next-session price observation',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-radar-next-session-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,'signal'),workspaceRoot=path.join(dir,'research');let now=at;
 const radar=createOpportunityRadar({root,clock:()=>now,canWrite:()=>true});
 const quote={code,name:'样本股份',price:10,quoteAt:at-500,receivedAt:at-200,quoteSource:'tencent',priceBasis:'unadjusted',quoteMode:'public-live-unverified',pct:0,canNotify:true,canTrade:true};
 const signal={...quote,ts:at,type:'趋势票',publicMarketDiscovery:true,signalId:'a'.repeat(64),evidenceArchiveStatus:'archived',qualityEvidence:{canNotify:true},logic:'原条件',strategyVersion:'v1',matchedStrategies:[{id:'radar/a',label:'A',family:'trend'}]};
 radar.observe({signals:[signal],quotes:[quote]});
 const read=now=>readRadarNextSessionReview({root,workspaceRoot,day,code,now});
 a.equal(read(at).rows[0].status,'pending-close');now=after;
 a.equal(read(now).rows[0].status,'missing-bar');
 const data={asOf:after-2000,symbol:code,provider:'tencent',observationHash:'f'.repeat(64),priceBasis:'unadjusted',bars:[{date:target,open:10,high:12,low:9,close:11,volume:9000,knownAt:after-3000,corporateAction:false,corporateActionKnownAt:after-4000}]};
 const e=appendEvent(workspaceRoot,'analysis',data,{requestId:'radar_source_1',now});
 const done=read(now);a.equal(done.observedCount,1);a.equal(done.rows[0].binding.targetBarArchiveHash,e.hash);a.ok(Math.abs(done.rows[0].changePct-10)<1e-8);a.equal(done.attribution.strategies[0].observed,1);a.equal(done.netReturn,null);
 a.deepEqual(done.rows[0].ohlc,{open:10,high:12,low:9,close:11});
 a.ok(Math.abs(done.rows[0].sessionRange.favorableExcursionPct-20)<1e-8);a.ok(Math.abs(done.rows[0].sessionRange.adverseExcursionPct-10)<1e-8);
 now+=4000;appendEvent(workspaceRoot,'analysis',{...data,asOf:now-2000,bars:[{...data.bars[0],close:10.5,knownAt:now-3000}]},{requestId:'radar_source_2',now});
 const conflict=read(now);a.equal(conflict.rows[0].status,'conflict');a.equal(conflict.observedCount,0);a.equal(conflict.attribution.strategies[0].averagePriceChangePct,null);a.equal(conflict.rows[0].ohlc,null);a.equal(conflict.rows[0].sessionRange,null);
});
test('original radar next-session read endpoint keeps the private archive outside viewer access',async t=>{
 const {createFixture}=require('./helpers/v6-studio-fixture');const server=await createFixture({count:0});t.after(()=>server.close());
 const url='/api/opportunity-radar?view=next-session-review&day='+day+'&code='+code;
 const viewer=await server.request(url,'GET',null,server.viewerToken);a.equal(viewer.body.ok,false);a.equal(viewer.body.result,undefined);
 const editor=await server.request(url);a.equal(editor.body.ok,true);a.equal(editor.body.result.scope,'editor-original-radar-next-session');a.equal(editor.body.result.canTrade,false);
});

test('original daily collector prices survive unknown company actions through real archives and the radar view',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-radar-collected-prices-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,'signal'),workspaceRoot=path.join(dir,'research');let now=after;
 t.mock.method(Date,'now',()=>now);
 const radar=createOpportunityRadar({root,clock:()=>at,canWrite:()=>true});
 const quote={code,name:'样本股份',price:10,quoteAt:at-500,receivedAt:at-200,quoteSource:'tencent',priceBasis:'unadjusted',quoteMode:'public-live-unverified',pct:0,canNotify:true,canTrade:true};
 const signal={...quote,ts:at,type:'趋势票',publicMarketDiscovery:true,signalId:'a'.repeat(64),evidenceArchiveStatus:'archived',qualityEvidence:{canNotify:true},logic:'原条件',strategyVersion:'v1',matchedStrategies:[{id:'radar/a',label:'A',family:'trend'}]};
 radar.observe({signals:[signal],quotes:[quote]});
 const {readRadarReviewDemand}=require('../src/core/radar-review-demand');
 const read=()=>readRadarNextSessionReview({root,workspaceRoot,day,code,now});
 const demand=()=>readRadarReviewDemand({root,workspaceRoot,through:target,now,cursor:{day,afterCode:''}}).needed;
 a.equal(read().rows[0].status,'missing-bar');a.deepEqual(demand(),[{symbol:code,provider:'tencent'}]);
 let requests=0;
 const history=await require('../src/core/public-stock-history').fetchPublicStockHistory({symbol:code,provider:'tencent',historyDays:120},
  {now:()=>now,requestJson:async()=>{requests++;return {raw:Buffer.from(JSON.stringify({code:0,data:{sh600000:{
   day:[[target,'10','11','12','9','90']],qt:{sh600000:['1','样本股份',code]}}}}))};}});
 const options={workspaceRoot,observationRoot:path.join(dir,'observations'),memoryRoot:path.join(dir,'memory')};
 const observation=await require('../src/core/stock-observation-research').observeStock({symbol:code,provider:'tencent',historyDays:120,
  includeContext:false,includeFinancials:false,trigger:'decision-review-history'},{...options,now:()=>now,fetchHistory:async()=>history});
 const saved=require('../src/core/research-workspace').saveObservation(observation,options);
 a.equal(requests,1);a.equal(saved.status,'saved');a.equal(observation.stock.bars[0].corporateAction,undefined);
 const reviewed=read(),x=reviewed.rows[0];a.equal(x.status,'corporate-action-unknown');a.equal(reviewed.observedCount,0);
 a.deepEqual(x.priceObservation.ohlc,{open:10,high:12,low:9,close:11});a.equal(x.priceObservation.binding.targetBarArchiveHash,saved.runId);
 for(const key of ['changePct','close','ohlc','sessionRange','binding'])a.equal(x[key],null,key);
 a.deepEqual(demand(),[],'an already collected bar must not create another missing-bar collection');
 const cohort=require('../src/core/radar-strategy-cohort').readRadarStrategyCohort({root,workspaceRoot,fromDay:day,day,code,now});
 a.equal(cohort.counts.samples,1);a.equal(cohort.counts.observed,0);a.equal(cohort.counts.unknown,1);a.equal(cohort.counts.averagePriceChangePct,null);
 a.equal(cohort.strategies[0].observed,0);a.equal(cohort.strategies[0].assessment.status,'insufficient-coverage');
 const {nextSessionReadout}=await import('../public/nova/radar-receipt-view.mjs'),lines=nextSessionReadout(reviewed,{day,code}).join('\n');
 a.ok(lines.includes('原开/高/低/收 10.00/12.00/9.00/11.00 元'));a.ok(lines.includes('公司行为证据未知'));
 a.ok(lines.includes('不计入价格变化战绩'));a.ok(lines.includes('已取得价格变化 0'));a.ok(!lines.includes('0.00%'));
 // A conflicting later original receipt still vetoes all displayed prices.
 now+=60000;
 appendEvent(workspaceRoot,'analysis',{asOf:now,symbol:code,provider:'tencent',observationHash:'e'.repeat(64),priceBasis:'unadjusted',
  bars:[{date:target,open:10,high:12,low:9,close:10.5,volume:9000,knownAt:now}]},{requestId:'radar_collected_price_conflict',now});
 const conflicted=read();a.equal(conflicted.rows[0].status,'conflict');a.equal(conflicted.rows[0].priceObservation,null);
 a.ok(!nextSessionReadout(conflicted,{day,code}).join('\n').includes('原开/高/低/收'));
});
