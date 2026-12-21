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
