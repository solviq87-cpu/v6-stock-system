'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {load,freeze,cutoffSummary}=require('../src/research/auction-cutoff');
const day='2026-12-02',at=Date.parse(day+'T09:25:00+08:00');
const indicative={day,code:'600001',name:'研究股票',quoteAt:at-60000,receivedAt:at-50000,knownAt:at-50000,price:10.5,preClose:10,openPct:5,source:'东方财富竞价分时'};
const final={day,code:'600001',name:'研究股票',quoteAt:at,knownAt:at,price:10.5,openPct:5,amountYuan:105000,lots:100,source:'腾讯逐笔成交与当日分时',printKnownAt:at};
const base=()=>({schema:1,day,cutoffAt:at,recordedAt:at+1000,firstObservedAt:at-60000,listing:null,indicative:[{...indicative}],finalEvidence:[{...final}],qualifiedCandidates:null,scope:'observed-securities-only'});
function dir(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'auction-cutoff-boundary-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;}
test('L19 invalid candidate cannot occupy immutable cutoff archive; legitimate retry succeeds',t=>{
 const root=dir(t),file=path.join(root,day+'.cutoff.json');
 assert.equal(freeze(root,{...base(),indicative:[{...indicative,knownAt:at+1}]}),null);
 assert.equal(fs.existsSync(file),false);
 const good=base();assert.deepEqual(freeze(root,good),good);const bytes=fs.readFileSync(file);
 assert.deepEqual(freeze(root,{...good,recordedAt:at+2000,indicative:[]}),good);
 assert.deepEqual(fs.readFileSync(file),bytes);assert.deepEqual(load(root,day),good);
});
test('L19 B02 rejects false date, identity, clock, source, roster and duplicate final evidence',t=>{
 const root=dir(t),file=path.join(root,day+'.cutoff.json');
 const bad=[{firstObservedAt:at+1},{recordedAt:at+86400000},{recordedAt:Number.MAX_SAFE_INTEGER},{qualifiedCandidates:1},{scope:'whole-market'},
  {indicative:[{...indicative,code:'bad'}]},{indicative:[{...indicative,symbol:'600002'}]},{indicative:[{...indicative,receivedAt:at+1}]},
  {indicative:[{...indicative,quoteAt:at-600001}]},{indicative:[{...indicative,source:'fixture'}]},{indicative:[{...indicative,simulated:true}]},
  {indicative:[{...indicative,price:99}]},{finalEvidence:[{...final,quoteAt:at-1}]},{finalEvidence:[{...final,printKnownAt:at+1}]},
  {finalEvidence:[{...final,source:'unverified'}]},{finalEvidence:[{...final},{...final}]},
  {listing:{day,listed:5000,receivedAt:at+1,sha256:'a'.repeat(64)}},{listing:{day,listed:-1,receivedAt:at-1,sha256:'a'.repeat(64)}},
  {listing:{day,listed:5000,receivedAt:at-1,sha256:'unverified'}}];
 for(const patch of bad){const record={...base(),...patch};assert.equal(freeze(root,record),null,JSON.stringify(patch));assert.equal(fs.existsSync(file),false);assert.equal(cutoffSummary(record),null);}
 const valid={...base(),listing:{day,listed:5000,receivedAt:at-1,sha256:'a'.repeat(64)}};
 assert.equal(cutoffSummary(freeze(root,valid)).expectedListed,5000);
 assert.equal(load(root,'2026-02-30'),null);assert.equal(freeze(root,{...base(),day:'../other'}),null);
});
test('B05 B33 cutoff reader rejects symlink and oversized data, without replacing the original',t=>{
 const root=dir(t),file=path.join(root,day+'.cutoff.json'),target=path.join(root,'elsewhere.json');
 fs.writeFileSync(target,JSON.stringify(base()));fs.symlinkSync(target,file);
 assert.equal(load(root,day),null);assert.equal(freeze(root,base()),null);assert.equal(fs.lstatSync(file).isSymbolicLink(),true);
 fs.unlinkSync(file);fs.writeFileSync(file,JSON.stringify({...base(),padding:'x'.repeat(4*1024*1024)}));
 assert.equal(load(root,day),null);assert.equal(freeze(root,base()),null);assert.ok(fs.statSync(file).size>4*1024*1024);
});
