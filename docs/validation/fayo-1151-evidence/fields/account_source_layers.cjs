#!/usr/bin/env node
'use strict';
// #168 ACT15 FN043. Extend the same two isolated test fixtures with
// semantically equivalent named source receipts and canonical clock aliases.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
function helper(script,result) {
 const body=fs.readFileSync(path.join(__dirname,script+'.cjs'),'utf8');
 const first=body.indexOf("'use strict'"),end=body.indexOf('const controls=');
 assert.ok(first>0&&end>first);
 return Function('require',body.slice(first,end)+'\nreturn {'+result+'}')(require);
}
const {execute}=helper('manual_source','execute'),{settle,now}=helper('settlement_source','settle,now');
const controls=[
 at=>({asOf:at,observedAt:at}),
 at=>({feed:{quality:{complete:true,withdrawn:false,receivedAt:at}}}),
 at=>({sourceReceipt:{knownAt:at,quality:{valid:true,revoked:false}}})
];
const cases={
 asOf:at=>({asOf:at+1}),observedAt:at=>({observedAt:at+1}),
 feedRevoked:()=>({feed:{quality:{revoked:true}}}),
 feedTime:at=>({feed:{quality:{knownAt:at+1}}}),
 receiptWithdrawn:()=>({sourceReceipt:{withdrawn:true}}),
 receiptQualityRevoked:()=>({sourceReceipt:{quality:{revoked:true}}}),
 receiptLate:at=>({sourceReceipt:{knownAt:at+1}}),
 receiptExpiry:at=>({sourceReceipt:{validUntil:at-1}})
};
const hits={},targets={settle:f=>settle(f(now)),manual:f=>execute('imported',f)};
for(const [name,run]of Object.entries(targets)){
 for(const f of controls)assert.equal(run(f),true,name);
 hits[name]=Object.keys(cases).filter(k=>run(cases[k]));
}
console.log(JSON.stringify({isolated:true,controls:controls.length*2,negative:Object.keys(cases).length*2,hits}));
assert.deepEqual(hits,{settle:[],manual:[]});
