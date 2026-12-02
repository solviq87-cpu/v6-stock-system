'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {scan,compareInventories,scopes}=require('./fayo-api-inventory.cjs');
test('inventory distinguishes handler and caller candidates without exporting query values',()=>{
 const r=scan('fixture.js',"if(p==='/api/state'){};api('/api/state?token=fixture',{method:'GET'});api('/api/config',{method:'POST'});api(dynamicPath);");
 assert.ok(r.rows.some(x=>x.kind==='handler-condition-candidate'&&x.path==='/api/state'));
 assert.ok(r.rows.some(x=>x.kind==='caller-literal'&&x.path==='/api/config'&&x.method==='POST'));
 assert.equal(r.dynamic.length,1);assert.doesNotMatch(JSON.stringify(r),/token=fixture/);
});

const fixture=(sha,methods=['GET'])=>({schemaVersion:1,status:'source-inventory-only',sourceSha:sha.repeat(40),issues:[],scope:scopes,verifiedFiles:[{}],dynamicCallSites:[],routes:[{path:'/api/state',handlers:[{}],callers:methods.map(method=>({method})),references:[]}]});
test('candidate delta flags method and route changes, never certifies compatibility',()=>{const a=fixture('a'),b=fixture('b',['GET','POST',null]);b.routes.push({path:'/api/added',handlers:[],callers:[{method:'GET'}],references:[]});const d=compareInventories(a,b);assert.equal(d.changes.length,2);assert.equal(d.changes.find(r=>r.path==='/api/state').after.unknownMethodCalls,1);assert.deepEqual(d.unresolvedCallers.after,['/api/added']);assert.equal(d.runtimeCompatibilityCertified,false);});
test('candidate delta rejects incomplete and duplicate inventories',()=>{const a=fixture('a'),b=fixture('b');b.issues.push({});assert.throws(()=>compareInventories(a,b),/incomplete/);b.issues=[];b.routes.push(b.routes[0]);assert.throws(()=>compareInventories(a,b),/invalid-route/);});
