import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const load=name=>import(path.resolve('V6_BO/public/nova',name+'.mjs'));
const {denominatorIssuesFor,createAuthoritativeDenominator}=await load('muse-p3bc21-authority');
const {produceP3bc21Item}=await load('muse-p3bc21-producer');
const {dispatch423}=await load('muse-semantics-423');
const {RETIRED_OWNER_ITEMS,retiredOwnerItem}=await load('muse-wiring-permissions');
const {CARD_REGISTRY,FIELD_BINDINGS}=await load('muse-wiring-registry');
const dir=import.meta.dirname,src=JSON.parse(fs.readFileSync(dir+'/features.json'));
const revision=src.current.sha,fn=src.current.fn;
assert.equal(createHash('sha256').update(fs.readFileSync(src.current.file)).digest('hex'),src.current.blob);
const checks=JSON.parse(fs.readFileSync(dir+'/../ci-'+revision.slice(0,4)+'/owner/checks/retired.json'));
assert.equal(checks.filter(x=>x.retired).length,16);
assert(checks.filter(x=>x.retired).every(x=>!x.ok&&!x.credentials&&!x.restrictedData&&(!x.owned||x.http===404)));
const roster=createAuthoritativeDenominator({kind:'features',ids:Object.keys(src.reference.fn),revision,sourceRef:src.current.file+'#FN',issuedAt:src.issuedAt});
const issue=denominatorIssuesFor('REPORT11',Object.keys(fn).length,{revision,denominators:{features:roster}});
assert.deepEqual(issue.issues,[]);
const retired=Object.keys(fn).filter(retiredOwnerItem);
const capturedAt=Date.now();
const r=produceP3bc21Item('REPORT11',{revision,archiveRecord:{id:'REPORT11',revision,capturedAt,provenance:'authoritative-roster',
 data:{featuresBeforeList:roster.ids,featuresAfterList:Object.keys(fn).filter(id=>!retiredOwnerItem(id))}}});
assert(r.payload);assert.deepEqual(r.payload.removed,retired);
const originalGate=dispatch423('REPORT11',r.payload);
assert.equal(originalGate.state,'rejected');
const data={revision,retentionExit:1,denominator:roster,retired:retired.map(id=>({id,original:fn[id]})),allRetired:RETIRED_OWNER_ITEMS,originalGate,
 counts:{cardRecords:CARD_REGISTRY.length,routeRecords:new Set(CARD_REGISTRY.flatMap(x=>x.routes)).size,fieldRecords:FIELD_BINDINGS.length},
 scope:'Formal FN sources retained byte-for-byte by id and title. Candidate registry permits no more than 113 after owner retirements. A catalog comparison cannot establish end-to-end operation. Original no-removal test remains rejected. Replaced public probe or pending device authority must stay retired.',canSign:false};
fs.writeFileSync(dir+'/retirement.json',JSON.stringify(data,null,2)+'\n');
console.log(JSON.stringify({counts:data.counts,retired,gate:originalGate.state,roster:roster.count}));
