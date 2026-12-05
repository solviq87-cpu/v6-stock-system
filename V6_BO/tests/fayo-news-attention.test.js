'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {projectNewsAttention}=require('../src/core/fayo-news-attention');
const row=(id,at,extra={})=>({eventHash:id,recordedAt:at,evidence:{source:'official',eventId:id,kind:'original',url:'https://example.test/'+id,body:'body',bodyHash:'a'.repeat(64),bodyScope:'declared-body',securities:['600000'],...extra}});
test('exact texts are grouped without asserting independent confirmations or reposts',()=>{const r=projectNewsAttention([row('a',10),row('b',20,{source:'other'})],{asOf:20});assert.equal(r.activeRecords,2);assert.equal(r.exactTextGroups,1);assert.equal(r.exactTextDuplicateRecords,1);assert.equal(r.rows[0].sourceCount,2);assert.equal(r.rows[0].firstArchivedAt,10);assert.equal(r.independentlyConfirmedFacts,null);assert.equal(r.confirmedReposts,null);assert.equal(r.capitalFlow,null);});
test('historical cutoff excludes future copy and retains first local receipt',()=>{const rows=[row('a',10),row('b',20,{source:'other'})];assert.equal(projectNewsAttention(rows,{asOf:15}).activeRecords,1);assert.equal(projectNewsAttention(rows,{asOf:9}).status,'no-active-archive-records');});
test('summary, full body and missing body are separated',()=>{const r=projectNewsAttention([row('a',10),row('b',11,{bodyScope:'provider-summary'}),row('c',12,{body:''})],{asOf:12});assert.equal(r.exactTextGroups,2);assert.equal(r.ungroupedRecords,1);assert.equal(r.exactTextDuplicateRecords,0);});
test('revision, withdrawal and removed security are not active copies',()=>{const rows=[row('a',10),row('b',11,{source:'other'}),row('rev',12,{eventId:'a',kind:'revised',securities:[]}),row('withdraw',13,{source:'other',eventId:'b',kind:'retracted'}),row('c',14,{source:'third'})];const r=projectNewsAttention(rows,{asOf:14,symbol:'600000'});assert.equal(r.activeRecords,1);assert.equal(r.rows[0].firstArchivedAt,10);assert.equal(r.rows[0].withdrawalConflict,true);assert.equal(projectNewsAttention(rows,{asOf:11,symbol:'600000'}).activeRecords,2);});
test('display limit never changes denominator and no trade, training or notification rights',()=>{const rows=Array.from({length:25},(_,i)=>row('id'+i,10+i,{bodyHash:i.toString(16).padStart(64,'0')}));const r=projectNewsAttention(rows,{asOf:100});assert.equal(r.activeRecords,25);assert.equal(r.exactTextGroups,25);assert.equal(r.rows.length,20);assert.equal(r.omittedGroups,5);assert.equal(r.canTrade,false);assert.equal(r.canTrain,false);assert.equal(r.canNotify,false);assert.equal(r.attentionCrowding,null);assert.equal(r.privateSocialCollection,false);});
test('original read path counts across pages and excludes later versions',t=>{
 const J=require('../src/core/news-evidence-journal'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-attention-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const root=path.join(dir,'journal'),now=Date.parse('2026-11-10T08:00:00Z');
 const input=(source,eventId,at)=>({schemaVersion:1,source,eventId,sourceRevisionId:'one',kind:'original',supersedes:null,url:'https://example.test/'+eventId,title:'公告',body:'相同正文',securities:['600000'],publishedAt:now-1,receivedAt:at,revisedAt:null});
 J.appendBatch(root,[input('source-a','a',now)],{now});
 J.appendBatch(root,[input('source-b','b',now+1)],{now:now+1});
 const old=J.queryAt(root,{asOf:now,now:now+1,limit:1,symbol:'600000'}),current=J.queryAt(root,{asOf:now+1,now:now+1,limit:1,symbol:'600000'});
 assert.equal(old.attention.activeRecords,1);assert.equal(current.rows.length,1);assert.equal(current.attention.activeRecords,2);assert.equal(current.attention.exactTextDuplicateRecords,1);assert.equal(J.query(root,{now:now+1}).attention.activeRecords,2);
});

test('reordered receipts and same-clock ambiguity cannot resurrect a withdrawn document or supply a zero attention denominator',()=>{
 const a=row('a',10),withdraw=row('w',20,{eventId:'a',kind:'retracted'}),ordered=[withdraw,a];
 assert.equal(projectNewsAttention(ordered,{asOf:20}).activeRecords,0);
 assert.equal(projectNewsAttention(ordered,{asOf:15}).activeRecords,1);
 const ambiguous=projectNewsAttention([a,row('b',10,{eventId:'a',body:'other',bodyHash:'b'.repeat(64)})],{asOf:10});
 assert.equal(ambiguous.status,'archive-conflict');assert.equal(ambiguous.ambiguousChains,1);assert.equal(ambiguous.activeRecords,0);
 const resurrected=projectNewsAttention([a,withdraw,row('r',21,{eventId:'a',kind:'revised'})],{asOf:21});
 assert.equal(resurrected.status,'archive-conflict');assert.equal(resurrected.activeRecords,0);
 assert.deepEqual(ordered,[withdraw,a]);
});
