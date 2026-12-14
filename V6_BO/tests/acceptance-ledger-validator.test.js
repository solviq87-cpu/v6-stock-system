'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {remainingLedgerDiff}=require('../src/core/acceptance-ledger-validator');
const dir=path.join(__dirname,'../docs/validation/digital-twin-20261211');
const ledger=JSON.parse(fs.readFileSync(path.join(dir,'acceptance-80.json'),'utf8'));
const remaining=JSON.parse(fs.readFileSync(path.join(dir,'MUSE_REMAINING_96_20261213.json'),'utf8'));
// 不固定阶段性进度数字：只断言两份台账互相一致（进度推进后仍成立）。
test('remaining list matches ledger unaccepted set (no fixed progress counts)',()=>{
 const r=remainingLedgerDiff(ledger,remaining);
 assert.equal(r.consistent,true,JSON.stringify(r));
 assert.equal(r.unacceptedConditions,r.remainingRows);
 assert.equal(r.autoModified,false);
 assert.match(r.canonicalValidator,/check_acceptance_80\.py$/);
});
test('diff flags drift in either direction without modifying inputs',()=>{
 const copy=structuredClone(remaining);copy.rows=copy.rows.slice(1);
 const r=remainingLedgerDiff(ledger,copy);
 assert.equal(r.consistent,false);assert.equal(r.missingFromRemaining.length,1);
 const copy2=structuredClone(remaining);copy2.rows.push({id:'99.z'});
 assert.deepEqual(remainingLedgerDiff(ledger,copy2).extraInRemaining,['99.z']);
});
test('empty or malformed ledgers fail closed, never consistent',()=>{
 // Two empty inputs agreeing proves nothing (the original fail-open).
 for(const [led,rem] of [[null,null],[{},{}],[{items:[]},{rows:[]}],
   [{items:[{acceptanceConditions:[]}]},{rows:[]}],
   [ledger,null],[null,remaining],[ledger,{rows:'x'}]]){
  const r=remainingLedgerDiff(led,rem);
  assert.equal(r.consistent,false,JSON.stringify(r));
  assert.ok(r.issues.length>0,JSON.stringify(r));
 }
});
test('duplicate or malformed ids cannot mask drift',()=>{
 const dup=structuredClone(remaining);dup.rows.push({...dup.rows[0]});
 const r1=remainingLedgerDiff(ledger,dup);
 assert.equal(r1.consistent,false);
 assert.ok(r1.issues.some(i=>i.startsWith('remaining-row-duplicate-id:')));
 const badRow=structuredClone(remaining);badRow.rows.push({});
 assert.equal(remainingLedgerDiff(ledger,badRow).consistent,false);
 const dupLed=structuredClone(ledger);
 dupLed.items[0].acceptanceConditions.push({...dupLed.items[0].acceptanceConditions[0]});
 const r2=remainingLedgerDiff(dupLed,remaining);
 assert.equal(r2.consistent,false);
 assert.ok(r2.issues.some(i=>i.startsWith('ledger-condition-duplicate-id:')));
 const noVer=structuredClone(ledger);
 delete noVer.items[0].acceptanceConditions[0].verification;
 assert.equal(remainingLedgerDiff(noVer,remaining).consistent,false);
});
test('all-accepted non-empty ledger with empty remaining is consistent',()=>{
 const done={items:[{acceptanceConditions:[{id:'01.a',verification:'已验收'}]}]};
 const r=remainingLedgerDiff(done,{rows:[]});
 assert.equal(r.consistent,true,JSON.stringify(r));
 assert.equal(r.totalConditions,1);assert.deepEqual(r.issues,[]);
});
test('readLedgerProjection consumes original ledger files read-only, fail-closed on missing',()=>{
 const {readLedgerProjection}=require('../src/core/acceptance-ledger-validator');
 const r=readLedgerProjection();
 assert.equal(r.consistent,true,JSON.stringify(r.issues));
 assert.ok(r.totalConditions>0);assert.equal(r.unacceptedConditions,r.remainingRows);
 assert.equal(r.autoModified,false);
 const bad=readLedgerProjection('/nonexistent-ledger-dir');
 assert.equal(bad.consistent,false);assert.ok(bad.issues.length>=1);
});

test('current remainder keeps original sentences, owners and whole items distinct from accepted individual rows',()=>{
 const individual = ledger.items.flatMap(row=>row.acceptanceConditions).filter(c=>c.verification!=='已验收');
 assert.equal(remaining.remainingConditions,individual.length);
 assert.deepEqual(remaining.remainingWholeItemNumbers,ledger.items.filter(row=>!row.wholeItemAccepted).map(row=>row.originalNumber));
 assert.deepEqual(remaining.rows.map(row=>[row.id,row.originalRequirement]),individual.map(c=>[c.id,c.requirement]));
 for(const row of remaining.rows) {
  assert.ok(row.owner?.trim(),row.id);
  assert.ok(row.releaseCondition?.trim(),row.id);
 }
 const text=fs.readFileSync(path.join(dir,'MUSE_REMAINING_96_20261213.md'),'utf8');
 assert.deepEqual(Array.from(text.matchAll(/^## (\d{2}\.[a-z])｜/gm),m=>m[1]),individual.map(c=>c.id));
});
