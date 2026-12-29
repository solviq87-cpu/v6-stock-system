'use strict';
// In-memory arithmetic fixtures. No provider, model writes, publication,
// delivery authorization or historical learning enrollment.
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,day,now,stamp,codes}=require('./fixtures/personal-relay.cjs');
const {catalogView,researchSummary}=require('../src/selection/research');
const {publication}=require('../src/selection/publication');
const {settings,evaluateResearch36}=require('../src/strategy/research36-evaluation');
const {archiveBook,security}=require('../src/server/personal-daily-store');
const code=codes[0],name=security(code).name,dates=archiveBook(now).dates.slice(-95);
const hashes={rawHash:'b'.repeat(64),evidenceHash:'a'.repeat(64)};
function series(){
 const rows=dates.map((date,i)=>{
  const close=i===94?11:10,volume=i===94?2e6:1e6;
  const at=t=>Date.parse(date+'T'+t+':00+08:00');
  return {date,open:10,high:close+0.1,low:9.95,close,volume,amount:close*volume,pct:i===94?10:0,
    priceBasis:'unadjusted',source:'eastmoney',observedAt:at('15:12'),availableAt:at('15:14'),
    recordedAt:at('15:15'),final:true};
 });
 return {code,name,rows,source:'eastmoney',sourceAt:stamp('15:00'),receivedAt:stamp('15:18'),
  priceBasis:'unadjusted',volumeUnit:'shares',amountUnit:'CNY'};
}
function batch(){
 const S=fixture();
 S.klines.set(code,series());
 Object.assign(S.ztPoolSourceStatus,hashes);
 for(const z of S.ztPool)Object.assign(z.poolEvidence,hashes,{archiveRecordedAt:stamp('15:15')});
 const {view}=publication(S,now);
 return {S,view};
}
const ids=summary=>summary.matches.find(x=>x.code===code)?.ids??[];

test('catalog reproduces all original rules, versions, invalidation and research weights without mutable aliases',()=>{
 const snapshot=settings(),list=catalogView();
 assert.equal(list.length,36);
 assert.deepEqual(list.map(({familyLabel,researchOnly,...s})=>s),snapshot);
 assert.ok(list.every(s=>s.researchOnly&&s.experimental&&!s.productionEnabled&&s.familyLabel));
 list[0].rules[0].value=123;
 assert.deepEqual(settings(),snapshot);
});

test('one evidence pass across parent pools, with no score or source mutation',()=>{
 const {S,view}=batch(),before=structuredClone({S,view});
 const summary=researchSummary(S,view,now);
 assert.deepEqual({S,view},before);
 assert.equal(summary.evaluated+summary.insufficient,36*codes.length);
 assert.ok(summary.insufficient>0);
 const expected=evaluateResearch36({stock:{code,bars:S.klines.get(code).rows},asOf:now});
 const matched=expected.evaluations.filter(e=>e.status==='research_candidate').map(e=>e.id);
 assert.ok(matched.includes('platform'));
 assert.deepEqual(ids(summary),[...matched,'first_board']);
 assert.deepEqual(summary.matches.filter(r=>r.ids.includes('first_board')).map(r=>r.code),
  S.ztPool.filter(z=>z.limitUpCount===1).map(z=>z.code));
 assert.equal(summary.matches.filter(r=>r.code===code).length,1);
});

test('no retained, imported, expired or future observation becomes a present match',()=>{
 const {S,view}=batch();
 for(const change of [
   k=>k.imported=true,k=>k.priceBasis='qfq',k=>k.receivedAt=now+1,
   k=>k.rows.splice(8,1),k=>k.rows[8].source='tencent',k=>k.rows[8].withdrawn=true,
   k=>k.rows[8].recordedAt=now+1,k=>k.rows[8].availableAt=null,k=>k.rows[8].final=false
 ]){
  const copy=structuredClone(S);change(copy.klines.get(code));
  assert.deepEqual(ids(researchSummary(copy,view,now)),['first_board'],change.toString());
 }
 for(const change of [
  p=>p.status='retained',p=>p.validUntil=now,p=>p.day='2026-12-24',
  p=>p.items.forEach(r=>r.newsStatus='blocked'),p=>p.items.forEach(r=>r.selectedAt=now+1)
 ]){
  const copy=structuredClone(view);copy.pools.forEach(change);
  assert.deepEqual(researchSummary(S,copy,now),{evaluated:0,matches:[],insufficient:0});
 }
 const untrusted=structuredClone(S);
 untrusted.ztPool[0].poolEvidence.archiveRecordedAt=now+1;
 assert.equal(ids(researchSummary(untrusted,view,now)).includes('first_board'),false);
});

test('five original dated fund buckets are required, zero breaks the positive streak',()=>{
 const {S,view}=batch();
 const rows=dates.slice(-5).map(date=>({code,date,main:10,source:'eastmoney',unit:'CNY',
  fundsMethod:'vendor-order-size-estimate',retrievedAt:stamp('15:13'),...hashes,
  archiveRecordedAt:stamp('15:14'),researchOnly:true,verifiedLive:false,canTrain:false,canNotify:false}));
 S.fundDays=new Map([[code,rows]]);
 const matched=()=>ids(researchSummary(S,view,now)).includes('fund_persistence');
 assert.equal(matched(),true);
 rows[2].main=0;assert.equal(matched(),false);rows[2].main=10;
 rows[1].rawHash='c'.repeat(64);assert.equal(matched(),false);rows[1].rawHash=hashes.rawHash;
 rows.shift();assert.equal(matched(),false);
});
