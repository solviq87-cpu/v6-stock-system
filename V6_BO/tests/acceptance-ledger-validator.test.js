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
