import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAuthoritativeDenominator} from '../public/nova/muse-p3bc21-authority.mjs';
import {produceP3bc21Item} from '../public/nova/muse-p3bc21-producer.mjs';
import {dispatch423} from '../public/nova/muse-semantics-423.mjs';
import {p3bcCheck} from '../public/nova/muse-p3bc-closeout.mjs';
import {retiredOwnerItem,retiredOwnerRoute} from '../public/nova/muse-wiring-permissions.mjs';
const original=readFileSync(new URL('../../docs/validation/fayo-168-20261217/items.csv',import.meta.url),'utf8');
const ids=Array.from(original.matchAll(/^(FN\d{3}),/gm),m=>m[1]);
const disabled=['FN055','FN056','FN060','FN072'];
const active=ids.filter(id=>!disabled.includes(id));
const revision='candidate-owner-only',now=Date.now();
const roster=values=>createAuthoritativeDenominator({kind:'features',ids:values,revision,
 sourceRef:'docs/validation/fayo-168-20261217/items.csv#FN',issuedAt:now});
const options={revision,nowMs:now,denominators:{features:roster(ids)}};
const payload=(before,after)=>produceP3bc21Item('REPORT11',{revision,archiveRecord:{id:'REPORT11',
 revision,capturedAt:now,provenance:'authoritative-roster',data:{featuresBeforeList:before,featuresAfterList:after}}}).payload;
test('original 117 numbers include exactly the four owner-approved retirements and every active ID',()=>{
 assert.equal(ids.length,117);assert.equal(active.length,113);
 assert.deepEqual(ids.filter(retiredOwnerItem),disabled);
 assert.equal(retiredOwnerRoute('/api/lock/change'),false);
 for(const path of ['pending-status','pending-list','pending-approve'])assert.equal(retiredOwnerRoute('/api/lock/'+path),true);
 const p=payload(ids,active);
 assert.deepEqual(p.removed,disabled);
 const status=dispatch423('REPORT11',p);
 assert.equal(status.state,'partial',status.reason);
 const receipt=p3bcCheck('REPORT11',p,options);
 assert.equal(receipt.closeoutReady,true,receipt.reason);
 assert.equal(receipt.acceptance,'not-formally-accepted');
 assert.equal(p3bcCheck('REPORT11',payload([...ids].reverse(),[...active].reverse()),options).closeoutReady,true);
 assert.equal(p3bcCheck('REPORT11',p,{}).closeoutReady,false);
});
test('no retained function can disappear or be replaced by another name, duplicate, or restored viewer action',()=>{
 const valid=payload(ids,active);
 const reject=p=>{assert.equal(dispatch423('REPORT11',p).state,'rejected');assert.equal(p3bcCheck('REPORT11',p,options).closeoutReady,false);};
 for(const id of active){
  const reduced=active.filter(x=>x!==id);
  reject(payload(ids,reduced));
  reject({...valid,featuresAfterList:reduced.concat(reduced[0])});
  reject({...valid,featuresAfterList:reduced.concat('FN118')});
 }
 for(const id of disabled)reject(payload(ids,active.concat(id)));
 for(const patch of [{featuresBefore:113},{featuresAfter:117},{removed:[]},{removed:disabled.slice(1)},
    {removed:disabled.map(()=>disabled[0])},{featuresAfterList:undefined},{featuresBeforeList:undefined}]){
  reject({...valid,...patch});
 }
 const exchanged=roster([...ids.slice(1),'FN118']);
 assert.equal(p3bcCheck('REPORT11',valid,{...options,denominators:{features:exchanged}}).closeoutReady,false);
 assert.equal(p3bcCheck('REPORT11',{featuresBefore:117,featuresAfter:117,removed:[]},options).closeoutReady,false);
});
