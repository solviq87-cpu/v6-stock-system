'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createOpportunityRadar}=require('../src/server/opportunity-radar');
const {appendEvent}=require('../src/core/research-workspace-store');
const {readRadarStrategyCohort}=require('../src/core/radar-strategy-cohort');
const fromDay='2026-11-19',day='2026-11-20',target='2026-11-23',code='600000',now=Date.parse(target+'T16:10:00+08:00');
test('actual original public roots from two dates share verified archive read and retain exact strategy versions',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-radar-cohort-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,'signal'),workspaceRoot=path.join(dir,'research');
 for(const [i,d]of [fromDay,day].entries()){
  const at=Date.parse(d+'T10:10:00+08:00'),radar=createOpportunityRadar({root,clock:()=>at,canWrite:()=>true});
  const quote={code,name:'样本股份',price:10,quoteAt:at-500,receivedAt:at-200,quoteSource:'tencent',priceBasis:'unadjusted',quoteMode:'public-live-unverified',pct:0,canNotify:true,canTrade:true};
  const signal={...quote,ts:at,type:'趋势票',publicMarketDiscovery:true,signalId:String(i+1).repeat(64),evidenceArchiveStatus:'archived',qualityEvidence:{canNotify:true},logic:'原条件',strategyVersion:'v1',matchedStrategies:[{id:'radar/a',label:'A',family:'trend'}]};
  radar.observe({signals:[signal],quotes:[quote]});
 }
 const bars=[day,target].map(d=>({date:d,open:10,high:12,low:9,close:11,volume:9000,knownAt:now-3000,corporateAction:false,corporateActionKnownAt:now-4000}));
 appendEvent(workspaceRoot,'analysis',{asOf:now-2000,symbol:code,provider:'tencent',observationHash:'f'.repeat(64),priceBasis:'unadjusted',bars},{requestId:'radar_cohort_source1',now});
 const r=readRadarStrategyCohort({root,workspaceRoot,fromDay,day,code,now});
 a.equal(r.counts.samples,2);a.equal(r.counts.observed,2);a.equal(r.strategies.length,1);a.equal(r.strategies[0].version,'v1');a.equal(r.strategies[0].assessment.status,'insufficient-coverage');a.equal(r.performanceCertified,false);
});
test('editor cohort route does not expose private archive through viewer permission',async t=>{
 const {createFixture}=require('./helpers/v6-studio-fixture'),server=await createFixture({count:0});t.after(()=>server.close());
 const url='/api/opportunity-radar?view=strategy-cohort&fromDay='+fromDay+'&day='+day+'&code='+code;
 const viewer=await server.request(url,'GET',null,server.viewerToken);a.equal(viewer.body.ok,false);a.equal(viewer.body.result,undefined);
 const editor=await server.request(url);a.equal(editor.body.ok,true);a.equal(editor.body.result.scope,'editor-public-radar-strategy-cohort-v1');a.equal(editor.body.result.canTrade,false);
});
