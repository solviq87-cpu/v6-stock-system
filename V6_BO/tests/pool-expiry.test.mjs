import test from 'node:test';
import assert from 'node:assert/strict';
import {poolExpiry} from '../public/nova/market.js';
const at=Date.parse('2026-12-21T10:50:18+08:00'),until=at+20000;
for(const key of ['intraday','wash']){
 const source={stockSnapshotAt:at,asOf:at+50,items:[{code:'600884'}],status:key==='wash'?'partial':'ready',
  ...(key==='wash'?{baseResearchUntil:until}:{momentumScope:{validUntil:until,qualified:1,undetermined:3}})};
 test(key+' mixed results retain inclusive server cutoff and reject stale reads',()=>{
  assert.equal(poolExpiry(key,source,until).deadline,until+1);
  assert.throws(()=>poolExpiry(key,source,until+1));
  assert.throws(()=>poolExpiry(key,{...source,stockSnapshotAt:at-600000},until));
  assert.throws(()=>poolExpiry(key,{...source,asOf:until+1},until));
  assert.equal(poolExpiry(key,{...source,marketFrozen:true},until+1),null);
  assert.equal(poolExpiry(key,{},until),null);
 });
}

test('six-rule receipts distinguish a dated archive from a current research window',async()=>{
 const {matchSnapshotFacts}=await import('../public/nova/market.js');
 const scanCoverage={stockSnapshotAt:at,stockSnapshotVersion:'b'.repeat(64),baseResearchUntil:until,
  quoteUse:'base-research-only',canTrade:false,canNotify:false,completeForScope:false};
 const batch={asOf:at+1,scanCoverage,completeForScope:false};
 const active=matchSnapshotFacts(batch,until);
 assert.equal(active.label,'研究快照');
 assert.equal(active.expiry.deadline,until+1);
 assert.match(active.lines.join(' '),/扫描范围完整 否/);
 for(const archiveStatus of ['restored','restored-legacy']){
  const saved=matchSnapshotFacts({...batch,archiveStatus},until);
  assert.equal(saved.label,'历史快照');
  assert.equal(saved.expiry,null);
 }
 assert.equal(matchSnapshotFacts(batch,until+1).historical,true);
 const partial=matchSnapshotFacts({...batch,completeForScope:true},until);
 assert.match(partial.lines.join(' '),/扫描范围完整 待核验/);
 assert.equal(matchSnapshotFacts({...batch,asOf:until+1},until).expiry,null);
});

test('movement panel expires each original clock without withdrawing unrelated fresh observations',async()=>{
 const {fastObservationWindow}=await import('../public/nova/market.js');
 const items=[at-15001,at-15000,at-2000,at+1,null].map(quoteAt=>({quoteAt}));
 const data={checkedAt:at,items,recentItems:[{quoteAt:at-10000}]};
 const view=fastObservationWindow(data,at);
 assert.ok(view.current);
 assert.deepEqual(items.map(view.fresh),[false,true,true,false,false]);
 assert.deepEqual(view.deadlines.sort(),[at+1,at+5001,at+13001,at+15001]);
 assert.deepEqual(items.map(fastObservationWindow(data,at+1).fresh),[false,false,true,false,false]);
 assert.equal(fastObservationWindow(data,at+15001).current,false);
 assert.equal(fastObservationWindow(data,at-1).current,false);
});
