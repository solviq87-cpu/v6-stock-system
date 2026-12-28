'use strict';
// Private exchange archives remain local. Output only counts, hashes and clock boundaries.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const load=require('node:module').createRequire(path.resolve('V6_BO/server.js'));
const {policyNames,readRoster}=load('./src/server/exchange-roster');
const {isJunkName}=load('./analysis');
const [root,day,prior]=process.argv.slice(2);
const json=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const membership=v=>hash(JSON.stringify(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0)));
const roster=readRoster(root,day);
assert.ok(roster?.identity.verifiedMembership);
const data=json(path.resolve(root,day,'roster.json')),previous=json(prior);
assert.equal(previous.digest,membership(previous.members));
assert.equal(membership(data.securities),data.securitiesSha256);
assert.equal(previous.digest,json('V6_BO/config/close-membership-receipts.json')[previous.asOf].membershipSha256);
const at=roster.receivedAt,before=policyNames(roster,at-1),current=policyNames(roster,at);
const counts={common:0,nameChanges:0,policyStatusChanges:0,fromCleanToWarning:0,marked:0,controls:0};
for(const [code,name] of roster.names){
 const row=Object.freeze({code,name});
 assert.equal(current(row),name);
 const past=previous.members[code];
 if(past){
  counts.common++;counts.nameChanges+=Number(past[1]!==name);
  counts.policyStatusChanges+=Number(isJunkName(past[1])!==isJunkName(name));
  counts.fromCleanToWarning+=Number(!isJunkName(past[1])&&isJunkName(name));
 }
 if(isJunkName(name)){
  counts.marked++;
  const conflict=Object.freeze({code,name:'隔离对照'});
  assert.equal(before(conflict),conflict.name);
  assert.equal(current(conflict),name);
  counts.controls++;
 }
}
const report={scope:'Official roster replay, no new requests or real prices. Conflicting vendor labels are synthetic controls only.',day,
 previousDay:previous.asOf,receivedAt:at,checkedAt:Date.now(),previousDigest:previous.digest,membership:data.securitiesSha256,
 total:roster.names.size,identity:roster.identity,counts,
 files:Object.fromEntries(['V6_BO/src/server/exchange-roster.js','V6_BO/server.js','V6_BO/analysis.js'].map(f=>[f,hash(fs.readFileSync(f))]))};
console.log(JSON.stringify(report,null,2));
