'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {validateAcceptanceLedger}=require('../src/core/acceptance-ledger-validator');
const dir=path.join(__dirname,'../docs/validation/digital-twin-20261211');
const ledger=JSON.parse(fs.readFileSync(path.join(dir,'acceptance-80.json'),'utf8'));
const remaining=JSON.parse(fs.readFileSync(path.join(dir,'MUSE_REMAINING_96_20261213.json'),'utf8'));

test('80 ledger validator reproduces inherited 42/80 and 356/452, remaining diff empty',()=>{
 const r=validateAcceptanceLedger(ledger,remaining);
 assert.equal(r.items,80);assert.equal(r.wholeAccepted,42);
 assert.equal(r.conditions,452);assert.equal(r.acceptedConditions,356);
 assert.equal(r.unacceptedConditions,96);
 assert.deepEqual(r.remainingDiff.missingFromRemaining,[]);
 assert.deepEqual(r.remainingDiff.extraInRemaining,[]);
 assert.equal(r.valid,true,JSON.stringify(r.errors));
 assert.equal(r.autoModified,false);
});

test('validator flags tampered counts without modifying ledger',()=>{
 const copy=structuredClone(ledger);
 copy.items[0].acceptanceConditions[0].verification='未验收';
 const r=validateAcceptanceLedger(copy,remaining);
 assert.equal(r.valid,false);assert.ok(r.errors.length);
});
