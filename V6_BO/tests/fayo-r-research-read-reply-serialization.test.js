'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createResearchReadReply}=require('../src/server/research-read-reply');
const {revokeNoticeAuthority}=require('../src/research/shortline-notice-scheduler');
function output(){const out={writes:0},res={writeHead:(status,headers)=>{out.writes++;out.status=status;out.headers=headers;},end:raw=>{out.raw=raw;out.body=JSON.parse(raw);}};return {out,res};}
test('serialization cannot commit a private result after either permission or role changes',()=>{
 for(const roleChange of [false,true]){
  let authorized=true;const {out,res}=output(),reply=createResearchReadReply(res,()=>authorized);
  const value={toJSON(){if(roleChange)revokeNoticeAuthority();else authorized=false;return {privateEvidence:'isolated-private-body'};}};
  reply(200,value);assert.equal(out.status,403);assert.equal(out.body.locked,true);assert.ok(!out.raw.includes('isolated-private-body'));
  assert.equal(out.headers['Cache-Control'],'private, no-store');
 }
});
test('closed response never serializes a result or performs a second write',()=>{
 for(const field of ['destroyed','writableEnded']){
  const {out,res}=output();res[field]=true;let projected=false;
  const reply=createResearchReadReply(res,()=>true);
  assert.equal(reply(200,{toJSON(){projected=true;return {};}}),false);
  assert.equal(out.writes,0);assert.equal(projected,false);
 }
});
test('unserializable results reveal no private exception and authorization denial takes precedence',()=>{
 for(const revoke of [false,true]){
  let allowed=true;const {out,res}=output(),reply=createResearchReadReply(res,()=>allowed);
  reply(200,{toJSON(){if(revoke)allowed=false;throw Error('private-fixture-diagnostic');}});
  assert.equal(out.status,revoke?403:503);assert.ok(!out.raw.includes('private-fixture-diagnostic'));assert.equal(out.body.result,undefined);
 }
});
