'use strict';
// Compare display counts only on the existing, hash-bound projection.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const sha=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
const old=require('../next-original-relay-20261215/result.json');
const prior=require('../next-original-relay-20261215/receipt.json');
const [file,digest]=Object.entries(old.hashes)[0];
const bytes=fs.readFileSync(path.join(process.argv[2],file));
assert.equal(sha(bytes),digest);
const {rows,sourceFileSha256}=JSON.parse(bytes),copy=JSON.stringify(rows);
assert.equal(sourceFileSha256,old.sourceFileSha256);
process.env.V6_TRADING_CALENDAR_FILE=path.resolve(__dirname,'../../../../config/research-calendar-2026.json');
assert.equal(sha(fs.readFileSync(process.env.V6_TRADING_CALENDAR_FILE)),old.calendar);
const I=require('../../../../src/core/learning-outcome-integrity');
assert.deepEqual(old.status,prior.unchangedStatus);
assert.deepEqual([old.status.posthoc,old.status.matured,old.status.pending],[57,18,3]);
for(const r of rows){
 assert.equal(I.validNext(r),r.originalIntegrity.validNext);
 assert.equal(I.validSameDay(r),r.originalIntegrity.validSameDay);
}
const report=I.status(rows,{},Date.parse(old.asOf));
assert.deepEqual(report.evidenceReview.relayBase,prior.relay);
assert.deepEqual(report.counts,{...old.status,live:78,matured:75,posthoc:0});
const count=f=>rows.filter(f).length;
const totals={
 nextSealed:count(r=>I.validNext(r)&&r.nd.limitUp===true),
 nextNotSealed:count(r=>I.validNext(r)&&r.nd.limitUp===false),
 up:count(r=>I.validNext(r)&&r.nd.nextPct>0),down:count(r=>I.validNext(r)&&r.nd.nextPct<0),
 failedWithBaseConflict:count(r=>I.validSameDay(r)&&!r.resolved.limitUp&&I.validNext(r)&&!r.nd.limitUp&&
  I.statusCategory(r,Date.parse(old.asOf))==='matured')
};
assert.deepEqual(totals,{nextSealed:old.all.nextSealed,nextNotSealed:old.all.nextValid-old.all.nextSealed,
 up:old.all.nextUp,down:old.all.nextDown,failedWithBaseConflict:prior.failedNextSealRetained});
assert.equal(JSON.stringify(rows),copy);
console.log(JSON.stringify({sourceFileSha256,projectionSha256:digest,asOf:old.asOf,calendar:old.calendar,
 before:old.status,after:report.counts,byType:report.byType,relayBase:report.evidenceReview.relayBase,
 retained:totals,changedOriginals:0,trainingAdmissionEvaluated:false},null,2));
