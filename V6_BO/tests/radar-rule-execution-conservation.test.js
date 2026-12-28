'use strict';
const {test}=require('node:test');const a=require('node:assert/strict');
const {createRuleChecks,createRadarRuleBatch,projectRuleBatch}=require('../src/core/radar-rule-execution');
const checks=createRuleChecks();
const receipt=(received,qualified)=>({received,qualified});
const one=(mode,received=1)=>{const b=createRadarRuleBatch(received);b.record('600001',mode,checks);return b.finish();};
test('incomplete original rows cannot appear as complete rule execution',()=>{
 const v=one('evaluated',2);a.equal(projectRuleBatch(v,receipt(2,1)),null);
});
test('duplicate must consume exactly two original retained rows',()=>{
 const b=createRadarRuleBatch(1);a.throws(()=>b.record('600001','duplicate'));
 a.equal(projectRuleBatch(one('duplicate',2),receipt(2,0)).distinctSecurities,1);
 a.equal(projectRuleBatch(one('duplicate',3),receipt(3,0)),null);
});
test('mixed duplicate row budget cannot overrun raw input',()=>{
 const b=createRadarRuleBatch(2);b.record('600001','duplicate');
 a.throws(()=>b.record('600002','evaluated',checks));
 a.equal(b.finish().distinctSecurities,1);
});
test('older quote passed original qualification but did not execute rules',()=>{
 const v=one('older-quote');a.equal(projectRuleBatch(v,receipt(1,0)),null);
 const r=projectRuleBatch(v,receipt(1,1));a.equal(r.modes['older-quote'],1);a.equal(r.rules[0].notChecked,0);
});
test('qualified count must equal all eligible modes, not a lower bound',()=>{
 const b=createRadarRuleBatch(3);b.record('600001','evaluated',checks);b.record('600002','reused',checks);b.record('600003','quote-blocked');
 const v=b.finish();a.ok(projectRuleBatch(v,receipt(3,2)));a.equal(projectRuleBatch(v,receipt(3,3)),null);a.equal(projectRuleBatch(v,receipt(3,1)),null);
});
test('malformed qualification count cannot authorize a rule projection',()=>{
 const v=one('evaluated');for(const q of [undefined,null,NaN,'1',1.1,-1,2])a.equal(projectRuleBatch(v,receipt(1,q)),null);
});
test('real empty subbatch stays empty, nonempty missing receipt stays unknown',()=>{
 a.ok(projectRuleBatch(createRadarRuleBatch(0).finish(),receipt(0,0)));
 a.equal(projectRuleBatch(createRadarRuleBatch(1).finish(),receipt(1,0)),null);
});
test('multiple duplicates and eligible modes conserve exact original input',()=>{
 const b=createRadarRuleBatch(7);b.record('600001','duplicate');b.record('600002','duplicate');b.record('600003','evaluated',checks);b.record('600004','older-quote');b.record('600005','quote-blocked');
 const r=projectRuleBatch(b.finish(),receipt(7,2));a.equal(r.distinctSecurities,5);a.equal(r.modes.duplicate,2);a.equal(r.rules[0].notChecked,1);
});
test('ten minute research is accounted separately and never makes an instant qualification',()=>{
 const b=createRadarRuleBatch(3);
 b.record('600001','evaluated',checks);
 b.record('600002','reused',checks);
 b.record('600003','quote-blocked');
 const data=b.finish(),original=receipt(3,0);
 a.equal(projectRuleBatch(data,original),null);
 for(const n of [null,1,3,-1,1.5,'2'])a.equal(projectRuleBatch(data,{...original,baseOnly:n}),null);
 a.equal(projectRuleBatch(data,{...original,baseOnly:2}).baseOnly,2);
 a.equal(projectRuleBatch(data,{...original,qualified:1,baseOnly:1}).baseOnly,1);
 a.equal(original.qualified,0);
});
