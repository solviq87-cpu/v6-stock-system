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
 const done=read(now);a.equal(done.observedCount,1);a.deepEqual(done.rows[0].ohlc,{open:10,high:12,low:9,close:11});a.equal(done.rows[0].binding.targetBarArchiveHash,e.hash);a.ok(Math.abs(done.rows[0].changePct-10)<1e-8);a.equal(done.attribution.strategies[0].observed,1);a.equal(done.netReturn,null);
 now+=4000;appendEvent(workspaceRoot,'analysis',{...data,asOf:now-2000,bars:[{...data.bars[0],close:10.5,knownAt:now-3000}]},{requestId:'radar_source_2',now});
 const conflict=read(now);a.equal(conflict.rows[0].status,'conflict');a.equal(conflict.observedCount,0);a.equal(conflict.rows[0].ohlc,null);a.equal(conflict.attribution.strategies[0].averagePriceChangePct,null);
});
test('original radar next-session read endpoint keeps the private archive outside viewer access',async t=>{
 const {createFixture}=require('./helpers/v6-studio-fixture');const server=await createFixture({count:0});t.after(()=>server.close());
 const url='/api/opportunity-radar?view=next-session-review&day='+day+'&code='+code;
 const viewer=await server.request(url,'GET',null,server.viewerToken);a.equal(viewer.body.ok,false);a.equal(viewer.body.result,undefined);
 const editor=await server.request(url);a.equal(editor.body.ok,true);a.equal(editor.body.result.scope,'editor-original-radar-next-session');a.equal(editor.body.result.canTrade,false);
});
