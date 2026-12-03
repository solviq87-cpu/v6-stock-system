'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {snapshot}=require('../src/core/research-json-value');
test('research JSON preflight never invokes an accessor and rejects custom, proxy or sparse values',()=>{
 let invoked=0;const v={get value(){invoked++;return 1;}};
 assert.throws(()=>snapshot(v));assert.equal(invoked,0);
 class Custom{constructor(){this.value=1;}}assert.throws(()=>snapshot(new Custom()));
 assert.throws(()=>snapshot(new Array(1)));assert.throws(()=>snapshot(new Proxy({},{})));
});
test('research JSON snapshots preserve bounded plain data independently and freeze nested values',()=>{
 const original={a:[1,null,{b:'x'}]},copy=snapshot(original);original.a[2].b='changed';assert.equal(copy.a[2].b,'x');
 assert.throws(()=>{copy.a[2].b='changed';});assert.throws(()=>snapshot({value:Infinity}));
 assert.throws(()=>snapshot({value:'x'.repeat(65537)}));
});
