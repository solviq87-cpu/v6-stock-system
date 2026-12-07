'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createOpportunityRadar}=require('../src/server/opportunity-radar');
const {appendEvent}=require('../src/core/research-workspace-store');
const {readRadarReviewDemand}=require('../src/core/radar-review-demand');
const day='2026-11-20',target='2026-11-23',code='600000',at=Date.parse(day+'T10:10:00+08:00'),after=Date.parse(target+'T16:10:00+08:00');
test('actual public journal missing next-close demand disappears when original analysis archive contains the observed price',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-radar-demand-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,'signal'),workspaceRoot=path.join(dir,'research');let now=at;
 const radar=createOpportunityRadar({root,clock:()=>now,canWrite:()=>true});
 const quote={code,name:'样本股份',price:10,quoteAt:at-500,receivedAt:at-200,quoteSource:'tencent',priceBasis:'unadjusted',quoteMode:'public-live-unverified',pct:0,canNotify:true,canTrade:true};
 const signal={...quote,ts:at,type:'趋势票',publicMarketDiscovery:true,signalId:'a'.repeat(64),evidenceArchiveStatus:'archived',qualityEvidence:{canNotify:true},logic:'原条件',strategyVersion:'v1',matchedStrategies:[{id:'radar/a',label:'A',family:'trend'}]};
 radar.observe({signals:[signal],quotes:[quote]});now=after;
 const read=()=>readRadarReviewDemand({root,workspaceRoot,through:target,now,cursor:{day,afterCode:''}});
 a.deepEqual(read().needed,[{symbol:code,provider:'tencent'}]);
 appendEvent(workspaceRoot,'analysis',{asOf:after-2000,symbol:code,provider:'tencent',observationHash:'f'.repeat(64),priceBasis:'unadjusted',bars:[{date:target,open:10,high:12,low:9,close:11,volume:9000,knownAt:after-3000,corporateAction:false,corporateActionKnownAt:after-4000}]},{requestId:'radar_demand_source_1',now});
 a.deepEqual(read().needed,[]);a.equal(read().scanned,1);
});
