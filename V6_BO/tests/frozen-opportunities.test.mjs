import test from 'node:test';
import assert from 'node:assert/strict';
import {frozenOpportunities} from '../public/nova/frozen-opportunities.mjs';
import {frozenReviewCounts} from '../public/nova/daily-pick-review.mjs';
import {PRODUCER_LABELS} from '../public/nova/producer-review-contract.mjs';
const day='2026-11-20',at=Date.parse(day+'T10:00:00+08:00'),asOf=at+1000;
const hash=c=>c.repeat(64);
const central={role:'selected',decisionId:hash('1'),freezeHash:hash('2'),at,price:10,code:'600000',
 name:'原名',strategies:[{label:'原策略'}]};
const published={code:'600000',name:'研究记录',producer:'yier',signalId:hash('3'),firstFreezeHash:hash('4'),firstCapturedAt:at-20,
 firstRecordedAt:at+5,price:10.1,status:'selected',currentStatus:'withdrawn',canObserve:true,sourceDay:day};
const newer={...published,signalId:hash('5'),currentStatus:'selected',price:10.2};
const data={day,asOf,rows:[central,{...central,role:'contrast',code:'600001'}],
 status:'selected',counts:{selected:1,observed:0,up:0,down:0,flat:0,unknown:0,pending:1},
 producerReview:{scope:'independent-dated-producers',status:'recorded',centralCoverageCertified:false,performanceCertified:false,
 freezeCount:1,sourceHashes:[hash('4')],taskCount:10,rows:[published,newer],
 producerCounts:Object.fromEntries(Object.keys(PRODUCER_LABELS).map(k=>[k,{status:k==='yier'?'observed-publications':'unobserved',
  publications:k==='yier'?1:0,sourceRowCount:2,uniqueSignalVersions:k==='yier'?2:0,selected:2,missing:0,withdrawn:1,incomplete:0,contra:0}]))}};
const read=d=>frozenOpportunities(d,frozenReviewCounts(d));

test('one stock keeps its original decisions and independent versions without importing controls or changing counts',()=>{
 const before=structuredClone(data),m=read(data);
 assert.deepEqual([m.rows.length,m.selected,m.shared,m.publicationVersions],[1,1,1,2]);
 const group=m.rows[0];
 assert.deepEqual(group.records.map(r=>r.price),[10,10.1,10.2]);
 assert.deepEqual(group.records.map(r=>r.status),['原策略','原发布已撤回','原发布可观察']);
 assert.deepEqual(group.names,['原名','研究记录']);
 assert.equal(m.sources.filter(p=>p.state==='matched').length,1);
 assert.equal(m.sources.filter(p=>p.state==='unobserved').length,6);
 assert.deepEqual(data,before);
});
test('future, duplicate, mismatched source dates and unbound receipts cannot be reconciled as same-day observations',()=>{
 for(const patch of [{sourceDay:'2026-11-19'},{firstRecordedAt:asOf+1},{firstCapturedAt:at+10},
  {signalId:published.signalId},{firstFreezeHash:hash('6')},{code:600000}]){
  const m=read({...data,producerReview:{...data.producerReview,rows:[published,{...newer,...patch}]}});
  assert.equal(m.excluded,1);assert.equal(m.publicationVersions,1);
  assert.equal(m.sources.find(p=>p.label==='一进二').state,'partial');
 }
});
test('unknown or contradictory decisions never become official picks and absence is not a screened empty result',()=>{
 for(const patch of [{at:asOf+1},{freezeHash:null},{decisionId:'missing'},{at:at-86400000}]){
  const m=read({...data,rows:[{...central,...patch}]});
  assert.equal(m.selected,null);assert.equal(m.rows[0].central,false);
 }
 assert.equal(read({...data,rows:[],status:'no-freeze',counts:null}).selected,null);
 assert.equal(read({...data,rows:[],status:'screened-empty',counts:{...data.counts,selected:0,pending:0}}).selected,0);
 assert.equal(read({...data,producerReview:null}).publicationVersions,null);
 assert.equal(read({...data,asOf:undefined}),null);
});
