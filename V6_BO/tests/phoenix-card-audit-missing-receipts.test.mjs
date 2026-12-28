import test from 'node:test';
import assert from 'node:assert/strict';
import {buildRiskWorkbench,filterRiskWorkbench} from '../src/core/risk-workbench.js';
import {readCardEvidence} from '../public/nova/card-audit.mjs';

const code='600884',news='/api/stock-news-risk',sectors='/api/research/public-sectors',risk='/api/risk-workbench';
async function inspect(path,response){
 const calls=[];
 const api=async(url,{method})=>{
  assert.equal(method,'GET');
  if(url==='/api/state')return {sessionRole:'edit',authenticated:true,snapshotSchemaVersion:1,dashboard:{},
   marketClock:{day:'2026-12-22',trading:false,openDay:true}};
  calls.push(url);
  return response;
 };
 let attempted=false;
 await assert.rejects(readCardEvidence({api:async()=>{attempted=true;},role:'view',code,
  signal:new AbortController().signal,onlyPaths:[path]}),/请登录/);
 assert.equal(attempted,false);
 const {cards}=await readCardEvidence({api,role:'edit',code,signal:new AbortController().signal,onlyPaths:[path]});
 assert.deepEqual(calls,[path+(path===risk?'?account=pool&code='+code:path===news?'?code='+code:'')]);
 const reasons=cards.flatMap(c=>c.routes.filter(r=>r.path===path).map(r=>r.reason));
 assert.ok(reasons.length>0);
 assert.doesNotMatch(reasons.join(' '),/已读取|private-marker/);
 return reasons[0];
}

test('C26 reports both archived directory failures, not an empty board choice or a current HTTP failure',async()=>{
 const now=Date.now();
 const result={provider:'eastmoney-current-board-members',schemaVersion:1,status:'unknown',selectionRequired:true,
  catalogue:{records:[],complete:false},selection:[],current:null,archiveUsage:{observations:1},historyCoverage:{observedVersions:1},
  researchOnly:true,canTrade:false,canNotify:false,canTrain:false,verifiedLive:false,weightsChanged:false,rankingModified:false,
  directoryObservation:{snapshotHash:'a'.repeat(64),retrievedAt:now-1,recordedAt:now},
  catalogueFailures:['industry','concept'].map(category=>({category,reason:'http-error',httpStatus:503,message:'private-marker'}))};
 const read=()=>inspect(sectors,{ok:true,result});
 assert.match(await read(),/板块档案.*行业目录.*HTTP 503.*概念目录.*HTTP 503/);
 result.historyCoverage.observedVersions=2;
 assert.doesNotMatch(await read(),/HTTP 503/);
});

test('C09 separates scoped unable assessments from whole-account counts',async()=>{
 const full=buildRiskWorkbench({accountId:'pool',now:Date.now()});
 const result=filterRiskWorkbench(full,code);
 const n=result.risks.filter(x=>x.assessmentState==='unable-to-assess').length;
 assert.ok(n>0);
 assert.ok((await inspect(risk,{ok:true,result})).includes('含共享约束的标的范围有 '+n+' 项无法评估'));
 result.securitySummary.code='000001';
 assert.doesNotMatch(await inspect(risk,{ok:true,result}),/项无法评估/);
});

test('C06 and C19 distinguish missing news snapshots and expired coverage without recommending',async()=>{
 const coverage={schemaVersion:1,status:'unknown',source:'eastmoney-fast-news',checkedAt:null,validUntil:null,columnsComplete:false};
 const read=()=>inspect(news,{ok:true,code,status:'unknown',verified:false,canRecommend:false,reason:'NEWS_SNAPSHOT_UNAVAILABLE_OR_STALE',coverage});
 assert.match(await read(),/未取得.*两栏.*风险未知，不能推荐/);
 coverage.checkedAt=Date.now()-310000;
 coverage.validUntil=coverage.checkedAt+300000;
 coverage.columnsComplete=true;
 assert.match(await read(),/快照已过期.*风险未知，不能推荐/);
 coverage.validUntil+=500000;
 assert.doesNotMatch(await read(),/快照已过期/);
});
