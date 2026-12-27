import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fixture} from './helpers/account-equity-fixture.js';
import {appendBatch} from '../src/core/news-evidence-journal.js';
import {readResearchRiskCenter} from '../src/core/research-risk-center.js';
import {buildRiskWorkbench} from '../src/core/risk-workbench.js';
import {buildAccountEquityEvidence} from '../src/core/account-equity-evidence.js';
import {riskPositionEvidence as projection} from '../public/nova/risk-position-evidence.mjs';

function sample(t){
 const f=fixture(t);
 f.buy('600000',100);f.buy('600001',200);
 const now=f.now,book=f.service.read(),newsRoot=path.join(f.root,'news');
 const quotes={'600000':f.quote('600000',11,{quoteAt:now-2500}),
  '600001':f.quote('600001',10,{quoteAt:now-100})};
 const equity=buildAccountEquityEvidence({book,accountId:'pool',quotes,now});
 const alerts={schemaVersion:1,accountId:'pool',accountEpoch:equity.accountEpoch,
  revision:0,groups:[],preferences:{},canTrade:false,ledgerOwned:false};
 const event={schemaVersion:1,source:'isolated',eventId:'notice',sourceRevisionId:'one',
  kind:'original',supersedes:null,url:null,title:'隔离样本',body:'',securities:['600000'],
  publishedAt:now-9000,receivedAt:now-8000,revisedAt:null};
 const put=(patch,at)=>appendBatch(newsRoot,[{...event,...patch}],{now:at}).results[0].eventHash;
 const report=()=>buildRiskWorkbench({now,equity,alerts,includeOriginalReadFacts:true,
  research:readResearchRiskCenter({now,newsRoot,holdingSymbols:Object.keys(quotes)})});
 return {now,report,put};
}

test('C09 · concentration uses marked equity, other positions still carry news and the oldest quote bounds display',t=>{
 const {now,report,put}=sample(t);
 const hash=put({},now-7000);
 put({publishedAt:null,eventId:'no-publication'},now-6500);
 const r=report(),before=JSON.stringify(r);
 assert.equal(r.equity.equity,100000-3000-2*5+100*11+200*10);
 const value=projection(r,now);
 assert.match(value.rows[0],/最大单股 600001 占模拟权益 2\.00%.*09:59:57/);
 assert.match(value.rows[1],/1 条.*600000.*发布 2026-11-23 09:59:51.*入档 2026-11-23 09:59:53/);
 assert.ok(value.rows[1].includes(hash.slice(0,12)));
 assert.match(value.rows[2],/原持仓关联的当前版本 2 条/);
 assert.match(value.rows.at(-1),/未取得已批准的避险权重/);
 assert.equal(value.expiresAt,now+12500);
 assert.deepEqual(projection(r,now+12499),value);
 assert.equal(projection(r,now+12500),null);
 assert.equal(projection(r,now-1),null);
 assert.equal(before,JSON.stringify(r));
});

test('C09 · current correction and withdrawal replace old associations, no inferred hedge or clearance',t=>{
 const {now,report,put}=sample(t);
 const first=put({},now-7000);
 const second=put({kind:'revised',sourceRevisionId:'two',supersedes:first,securities:['600001'],receivedAt:now-6000,revisedAt:now-6000},now-5000);
 const view=projection(report(),now);
 assert.match(view.rows[1],/已修订 1 条.*600001/);
 assert.ok(!view.rows[1].includes(first.slice(0,12)));
 const withdrew=put({kind:'retracted',sourceRevisionId:'three',supersedes:second,receivedAt:now-1000,revisedAt:now-1000},now);
 const r=report();
 r.hedgeWeightPct=99;
 const rows=projection(r,now).rows;
 assert.match(rows[1],/已撤回 1 条.*600000/);
 assert.ok(rows[1].includes(withdrew.slice(0,12)));
 assert.match(rows.at(-1),/未取得已批准/);
 assert.doesNotMatch(rows.join(' '),/99%|安全|已解除/);
});

test('C09 · wrong account, incomplete valuation and contradictory clocks cannot present allocation',t=>{
 const {now,report}=sample(t);
 const r=report();
 assert.match(projection(r,now).rows[1],/待核/);
 for(const change of [x=>x.account.id='pre',x=>x.selectedCode='600001',x=>x.accountRevision++,
  x=>x.alerts.accountEpoch='0'.repeat(64),x=>x.equity.source.accountRevision++,x=>x.equity.cash+=10,
  x=>x.equity.equity+=0.01,x=>x.equity.cashMovements.expectedCash++,x=>x.equity.day='2026-11-20',
  x=>x.equity.manualHoldingsIncluded=true,x=>x.equity.coverage.pricedPositions--,
  x=>x.equity.positions[0].symbol=x.equity.positions[1].symbol,x=>x.equity.positions[0].price=null,
  x=>x.equity.positions[0].quote.receivedAt++,x=>x.equity.positions[0].quote.receivedAt=now-5000,
  x=>x.equity.positions[0].quote.tradeDate='2026-11-20',x=>x.equity.positions[0].quote.quoteAgeMs=1,
  x=>x.equity.positions[0].quote.quoteAt=now+1,x=>x.equity.positions[0].quote.quoteStatus='stale']){
   const q=structuredClone(r);change(q);
   assert.equal(projection(q,now),null,change.toString());
 }
});

test('C09 · incomplete or inconsistent event evidence cannot be projected as a count or a clearance',t=>{
 const {now,report,put}=sample(t);
 put({},now-7000);
 const r=report();
 for(const change of [(v,row,q)=>q.risks.push(row),v=>v.holdingSymbols=['600009'],v=>v.holdingSymbols.push('600000'),
  v=>v.sourceRevisionId=null,v=>v.publishedAt=now,v=>v.recordedAt=now+1,v=>v.accountEpoch='f'.repeat(64),
  (v,row)=>row.firstKnowableAt++,(v,row)=>row.canTrade=true,(v,row)=>row.canNotify=true]){
   const q=structuredClone(r),row=q.risks.find(v=>v.rootCauseId.startsWith('news/holding/'));
   change(row.references,row,q);
   const rows=projection(q,now).rows;
   assert.match(rows[0],/600001/);
   assert.match(rows[1],/持仓关联消息待核/);
   assert.doesNotMatch(rows[1],/ 0 条|凭证/);
 }
});

test('C09 · a catalogue day stays date-only and a full holding window preserves omissions',t=>{
 const {now,report,put}=sample(t);
 put({source:'cninfo-operator-pdf',bodyScope:'pdf-text-layer',publishedAt:null,
  attachment:{catalogueSha256:'c'.repeat(64),permissionRef:'test-only',pages:2,publicationDate:'2026-11-22'}},now-7000);
 const r=report(),rows=projection(r,now).rows;
 assert.match(rows[1],/披露 2026-11-22，时分未核/);
 assert.doesNotMatch(rows[1],/00:00:00/);
 const row=r.risks.find(v=>v.rootCauseId.startsWith('news/holding/'));
 for(const d of ['2026-12-01','2026-02-30',null]){
  row.references.publicationDate=d;
  assert.match(projection(r,now).rows[1],/待核/);
 }
 for(let i=0;i<50;i++)put({eventId:'n'+i},now-5000+i);
 assert.match(projection(report(),now).rows.join(' '),/50 条有逐条凭证.*51 条.*另有 1 条未展开/);
});
