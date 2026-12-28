import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import Journal from '../src/core/news-evidence-journal.js';
import {newsEditionTime} from '../src/core/news-edition-time.js';
import * as UI from '../public/nova/event-research.mjs';

// C19 / C40 / FN084. The first local version can already be a publisher's
// correction. Use the original local journal with synthetic material only.
const symbol='600000',other='000001',now=Date.parse('2026-11-03T15:30:00+08:00');
const source={schemaVersion:1,source:'publication-local',eventId:'sample',kind:'original',supersedes:null,
 sourceRevisionId:'v1',title:'事件版本留档',body:'证券代码：600000，隔离文本。',url:'https://example.test/story',
 bodyScope:'declared-body',securities:[symbol],publishedAt:now-90000,firstObservedEditionRevisedAt:now-12000,
 revisedAt:null,receivedAt:now-11000};
function records(t,patch={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'news-workspace-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const row={...source,...patch};
 const first=Journal.appendBatch(root,[row],{now:now-10000}).results[0];
 const read=(asOf=now,query={})=>Journal.queryAt(root,{asOf,now,symbol,...query});
 return {root,row,first,read};
}
test('first-seen corrected editions retain all four source and receipt clocks, including an unknown original time',t=>{
 for(const publishedAt of [source.publishedAt,null]){
  const {read}=records(t,{publishedAt});
  const rows=read().rows,before=JSON.stringify(rows),e=rows[0].evidence;
  const p=UI.projectNewsEvents(rows,now,now,{symbol}).rows[0];
  assert.match(p.revisionStatus,/首次收录.*修订/);
  const clock=newsEditionTime(e,rows[0].recordedAt);
  assert.equal(p.revisionAt,clock.revisionAt);assert.equal(p.editionAt,clock.editionAt);
  assert.equal(p.row.evidence.publishedAt,publishedAt);assert.equal(p.row.evidence.receivedAt,source.receivedAt);
  assert.equal(p.knownAt,now-10000);
  assert.equal(UI.projectNewsEvents(rows,now-10001,now,{symbol}).rows.length,0);
  assert.equal(JSON.stringify(rows),before);
 }
});
test('a conflicting edition is not shown as an original and a substituted stock cannot enter this query',t=>{
 const {read}=records(t);
 for(const patch of [{firstObservedEditionRevisedAt:now+1},{firstObservedEditionRevisedAt:source.receivedAt+1},
  {firstObservedEditionRevisedAt:null},{firstObservedEditionRevisedAt:source.publishedAt-1},
  {revisedAt:source.firstObservedEditionRevisedAt},{securities:[other]}]){
  const rows=read().rows;Object.assign(rows[0].evidence,patch);
  assert.equal(UI.projectNewsEvents(rows,now,now,{symbol}).rows.length,0,JSON.stringify(patch));
 }
 assert.equal(UI.projectNewsEvents(read().rows,now,now,{symbol:other}).rows.length,0);
});
test('an older clock cannot be used as a later revision or bring the previous supported edition back',t=>{
 const {read,root,first,row}=records(t);
 const {firstObservedEditionRevisedAt,...parent}=row;
 Journal.appendBatch(root,[{...parent,sourceRevisionId:'v2',kind:'revised',supersedes:first.eventHash,receivedAt:now-1000,
  revisedAt:now-2000}],{now});
 const rows=read().rows;
 assert.equal(UI.projectNewsEvents(rows,now,now,{symbol}).rows[0].chainComplete,true);
 const earlier=structuredClone(rows);earlier[0].evidence.revisedAt=firstObservedEditionRevisedAt-1;
 const [item]=UI.projectNewsEvents(earlier,now,now,{symbol}).rows;
 assert.equal(item.chainComplete,false);assert.equal(item.securityIdentity.status,'inactive');
 const wrong=structuredClone(rows);wrong[0].evidence.firstObservedEditionRevisedAt=now-3300;
 assert.equal(UI.projectNewsEvents(wrong,now,now,{symbol}).rows.length,0);
 const historical=read(now-2);
 assert.equal(UI.projectNewsEvents(historical.rows,now-2,now,{symbol}).rows[0].row.eventHash,first.eventHash);
});
test('a correction removing the queried stock remains an inactive history on both full and paged journal reads',t=>{
 const {read,root,first,row}=records(t);
 const {firstObservedEditionRevisedAt,...parent}=row;
 Journal.appendBatch(root,[{...parent,sourceRevisionId:'v2',kind:'revised',supersedes:first.eventHash,
  securities:[other],revisedAt:now-2000,receivedAt:now-1000}],{now});
 for(const limit of [1,50]){
  const reply=read(now,{limit});
  const item=UI.projectNewsEvents(reply.rows,now,now,{symbol}).rows[0];
  assert.equal(item.revisionStatus,'证券关联已移除');assert.equal(item.revisionAt,now-2000);
  assert.equal(item.securityIdentity.status,'inactive');assert.equal(item.chainComplete,limit===50);
  assert.equal(item.row.eligibleForResearchSupport,false);
 }
});
test('the original page contract checks mode, security, private rights, date, and page length before showing even an empty result',t=>{
 const {read}=records(t);
 const check=reply=>UI.projectNewsPage(reply,{asOf:now,now,symbol,offset:0,limit:50});
 assert.equal(check(read()).rows.length,1);
 const empty=read(now-10001);assert.equal(UI.projectNewsPage(empty,{asOf:empty.asOf,now,symbol,offset:0,limit:50}).rows.length,0);
 for(const change of [x=>x.mode='other',x=>x.asOf++,x=>x.canTrade=true,x=>x.readonly=false,x=>x.limit=20,
  x=>x.rows=[],x=>x.total=0,x=>x.offset=1,x=>x.nextOffset=1,x=>x.attention.symbol=other,x=>x.attention.asOf++,
  x=>x.rows[0].canNotify=true,x=>x.rows[0].associated=false,x=>x.rows[0].evidence.securities=[other]]){
  const reply=read();change(reply);assert.throws(()=>check(reply));
 }
});
test('a filtered catalog can skip other stocks but cannot join pages across an archive head change',t=>{
 const {read,root}=records(t);
 const append=(eventId,at,securities)=>Journal.appendBatch(root,[{...source,eventId,securities}],{now:at});
 append('another',now-6000,[symbol]);append('outside',now-5000,[other]);
 const query={asOf:now,now,symbol,offset:0,limit:1},one=read(now,{limit:1});
 assert.notEqual(one.rows[0].eventHash,one.headHash);
 assert.equal(UI.projectNewsPage(one,query).rows.length,1);
 const next={...query,offset:1,expectedHead:one.headHash};
 assert.equal(UI.projectNewsPage(read(now,next),next).rows.length,1);
 append('late-at-same-cutoff',now,[symbol]);
 assert.throws(()=>UI.projectNewsPage(read(now,next),next));
 const entire=read(now,{symbol:null});
 assert.equal(UI.projectNewsPage(entire,{now,asOf:now}).rows.length,4);
});
test('an explicit unknown revision is historical only, and an unreadable edition is never a verified empty page',t=>{
 const {read,root,first,row}=records(t);
 const malformed=read();malformed.rows[0].evidence.firstObservedEditionRevisedAt=now+1;
 const unavailable=UI.projectNewsPage(malformed,{asOf:now,now,symbol});
 assert.equal(unavailable.status,'unknown');assert.equal(unavailable.rows.length,0);
 const {firstObservedEditionRevisedAt,...parent}=row;
 Journal.appendBatch(root,[{...parent,kind:'revised',supersedes:first.eventHash,sourceRevisionId:'v2',
  revisedAt:null,receivedAt:now-1000}],{now});
 const [entry]=UI.projectNewsPage(read(),{asOf:now,now,symbol}).rows;
 assert.equal(entry.revisionAt,null);assert.equal(entry.editionAt,null);assert.equal(entry.knownAt,now);
 assert.equal(entry.securityIdentity.status,'inactive');assert.equal(entry.row.eligibleForResearchSupport,false);
 assert.match(entry.missing.join(''),/修订或撤稿时间未知/);
});
