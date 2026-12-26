// Disposable test controls, deliberately separate IDs. No production archive imports.
'use strict';
const path = require('node:path'), fs=require('node:fs'), assert=require('node:assert/strict');
const app=path.resolve('V6_BO'),get=require('node:module').createRequire(path.join(app,'server.js'));
const A=get('./analysis.js'), E=get('./src/core/signal-evidence-chain'), J=get('./src/core/production-signal-journal');
const {createOpportunityRadar}=get('./src/server/opportunity-radar');
const rows=[],samples=[], root=process.argv[2];
for(const [code,name,expected] of [['002235','验证',10],['600006','验证',10],['300001','验证',20],['688001','验证',20],['920001','验证',30]]) {
  const limit=A.limitPctOf(code,name);
  assert.equal(limit,expected);
  for(const pct of [-1.36,0,limit-0.26,limit-0.25,limit-0.24,limit]) {
    const near=A.isNearLimitUp(code,name,pct,0.25);
    rows.push({code,pct,limit,near});
    assert.equal(near,pct>=expected-0.25);
  }
}
const base=1798169211553,day='2026-12-25',code='002235',type='涨停';
let now=base;
const clock=()=>now;
const radar=createOpportunityRadar({root,clock,canWrite:()=>true});
for(let i=0;i<2;i++){
  now=base+i*33000;
  const q={code,name:'隔离验证',price:7.26-i*.01,pct:i?9.85:10,quoteAt:now-(i?2000:6553),receivedAt:now-(i?54:11),quoteSource:i?'sina':'tencent',quoteMode:'public-live-unverified',volume:100};
  const conditions=[['limit-price','触及涨停区间',q.pct,9.75],['sector-or-flow','板块梯队或资金背书',1,1]].map(([id,label,value,threshold])=>({id,label,value,threshold,operator:'>=',source:'isolated-rule:'+id,updatedAt:now}));
  const risk={text:'隔离风险'+i,stopLoss:'7.04',invalidWhen:'隔离失效条件'+i};
  const strategyVersion='isolation-control-v'+i;
  const e=E.createProductionSignalEvidence({code,type,triggerAt:now,strategyVersion,recordKind:'trigger',quote:q,conditions,inputs:{metrics:{sectorCount:2,mainPct:null,limitPct:10,tolerance:0.25}},risk,supportingReasons:['隔离条件'+i]});
  const r=J.appendEvidence(root,e,{clock});
  assert.equal(r.reused,false);assert.equal(J.appendEvidence(root,e,{clock}).reused,true);
  const signal={...q,ts:now,type,publicMarketDiscovery:true,signalId:e.signalId,evidenceArchiveStatus:'archived',strategyVersion,logic:'隔离观察'+i,risk:'公开观察提示'+i,invalidWhen:'公开观察限时'+i,conditionEvidence:conditions};
  radar.observe({signals:[signal],quotes:[q]});
  const event=J.readEvidence(root,{code,date:day,id:e.signalId});
  assert.equal(event.total,1);assert.equal(event.canTrade,false);
  samples.push({code,day,id:e.signalId,ts:now,quote:q,strategyVersion,conditions,risk,status:e.status,missing:e.missingReasons,hash:event.records[0].archiveHash});
}
const observed=createOpportunityRadar({root,clock,canWrite:()=>false}).view({day,quotes:[]}).items.map(r=>({code:r.code,signalIds:r.signalIds,root:r.rootSignalId,revision:r.revision}));
process.stdout.write(JSON.stringify({source:'isolated-derived-control-not-market-evidence',rows,samples,observed}));
