import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import journal from '../src/core/news-evidence-journal.js';
import {digest,extendNews} from '../public/nova/c19-digest.mjs';
import {newsCardReadout,policyStageRows} from '../public/nova/phoenix-card-readouts.mjs';

const at=Date.parse('2025-12-31T15:59:59Z');
function read(t) {
 const dir=mkdtempSync(join(tmpdir(),'c19-reject-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const archive=join(dir,'isolated');
 for(const eventId of ['a','b'])journal.appendBatch(archive,[{
  schemaVersion:1,source:'fixture-source',eventId,sourceRevisionId:'v1',kind:'original',
  supersedes:null,url:'https://example.test/mock',title:'隔离反例 '+eventId,body:'合成摘要 '+eventId,
  bodyScope:'provider-summary',securities:['003025'],publishedAt:null,receivedAt:at,revisedAt:null
 }],{now:at});
 return offset=>journal.queryAt(archive,{asOf:at,offset,limit:1,now:at+1000});
}
test('C19 keeps bare journal data and accepted receipts, including legacy empty policy',t=>{
 const page=read(t)(0);
 for(const value of [page,{ok:true,result:page}]) {
  assert.equal(newsCardReadout(value).items.length,1);
  assert.equal(digest(value).items[0].id,'b');
 }
 const policy={mode:'capital-policy-readout-v1',researchOnly:true,canTrade:false,canNotify:false,stages:[]};
 for(const value of [policy,{result:policy},{ok:true,result:policy}])assert.deepEqual(policyStageRows(value).issues,[]);
});
test('C19 explicitly rejected or malformed receipt hides summary and events together',t=>{
 const page=read(t)(0);
 for(const ok of [false,'false',null,0,1,'true',{},[]]) {
  for(const value of [{ok,result:page},{ok:true,result:{...page,ok}},{...page,ok}]) {
   const card=newsCardReadout(value);
   assert.equal(card.items.length,0);
   assert.ok(card.issues.length);
   assert.equal(digest(value),null);
  }
 }
 assert.equal(newsCardReadout({...page,canTrain:true}).items.length,0);
});
test('C19 rejected policy cannot appear as a verified empty archive',()=>{
 const result={mode:'capital-policy-readout-v1',researchOnly:true,canTrade:false,canNotify:false,stages:[]};
 for(const value of [{ok:false,result},{ok:true,result:{...result,ok:false}}]){
  const policy=policyStageRows(value);
  assert.ok(policy.issues.length);
  assert.doesNotMatch(JSON.stringify(policy.rows),/暂无已归档/);
 }
});
test('C19 bad page never appends to the accepted prefix, subsequent valid retry succeeds',t=>{
 const get=read(t);
 const data=digest({ok:true,result:get(0)});
 assert.equal(data.loaded,1);
 assert.equal(extendNews(data,{ok:true,result:{...get(1),ok:false}}),false);
 assert.equal(data.loaded,1);
 assert.deepEqual(data.items.map(r=>r.id),['b']);
 assert.equal(extendNews(data,{ok:true,result:get(1)}),true);
 assert.deepEqual(data.items.map(r=>r.id),['b','a']);
});
