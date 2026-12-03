'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {prepareCninfoEvidence}=require('../src/core/fayo-e3-cninfo-intake');
const now=Date.parse('2026-11-30T18:00:00+08:00'),scope={code:'000001',start:'2026-11-01',end:'2026-11-30',now};
const row=(extra={})=>({secCode:'000001',announcementId:'123',announcementTitle:'关于签署合同的公告',announcementTime:Date.parse('2026-11-29T16:00:00+08:00'),adjunctUrl:'finalpage/2026-11-29/123.pdf',...extra});
const page=(rows,extra={})=>({page:1,receivedAt:now,bytes:Buffer.from(JSON.stringify({announcements:rows,hasMore:false,totalAnnouncement:rows.length})),...extra});
const run=(rows)=>prepareCninfoEvidence([page(rows)],scope);
test('metadata not a confirmed fact, source hash and row pointer retained',()=>{const p=page([row()]),r=prepareCninfoEvidence([p],scope),d=r.documents[0];assert.equal(d.rawHash,createHash('sha256').update(p.bytes).digest('hex'));assert.equal(d.location.jsonPointer,'/announcements/0');assert.equal(d.sourceUrl,'https://static.cninfo.com.cn/finalpage/2026-11-29/123.pdf');assert.equal(d.operatingFactConfirmed,false);assert.equal(d.canTrade,false);assert.equal(d.bodyScope,'metadata-only');});
test('midnight is not a known publication instant',()=>{const d=run([row({announcementTime:Date.parse('2026-11-29T00:00:00+08:00')})]).documents[0];assert.equal(d.publishedAt,null);assert.equal(d.publicationDate,'2026-11-29');});
test('missing time stays unknown',()=>assert.equal(run([row({announcementTime:null})]).documents[0].publishedAt,null));
test('future and wrong unit timestamp rejected',()=>{for(const t of [now+1,Math.floor(now/1000),String(now)])assert.equal(run([row({announcementTime:t})]).documents.length,0);});
test('invalid calendar, absolute URLs, traversal and query rejected',()=>{for(const adjunctUrl of ['finalpage/2026-11-31/123.pdf','https://evil.example/123.pdf','finalpage/2026-11-29/../123.pdf','finalpage/2026-11-29/123.pdf?x=1'])assert.equal(run([row({adjunctUrl})]).documents.length,0);});
test('wrong security and out of range time rejected',()=>{assert.equal(run([row({secCode:'000002'})]).documents.length,0);assert.equal(run([row({announcementTime:Date.parse('2026-10-29T16:00:00+08:00')})]).documents.length,0);});
test('allow only simple highlight markup, reject script tags',()=>{assert.equal(run([row({announcementTitle:'关于<em>合同</em>的公告'})]).documents[0].title,'关于合同的公告');assert.equal(run([row({announcementTitle:'<script>x</script>'})]).documents.length,0);});
test('duplicates retain all receipts and earliest actual observation',()=>{const r=prepareCninfoEvidence([page([row()],{page:2}),page([row()],{receivedAt:now-1000})],scope);assert.equal(r.documents.length,1);assert.equal(r.documents[0].receivedAt,now-1000);assert.equal(r.documents[0].receipts.length,2);assert.equal(r.coverage.completeSourceCoverage,false);});
test('conflicting same ID blocked in either order',()=>{for(const rows of [[row(),row({announcementTitle:'合同取消'})],[row({announcementTitle:'合同取消'}),row()]]){const r=run(rows);assert.equal(r.documents.length,0);assert.equal(r.conflicts[0].reason,'CONFLICTING_EDITION');}});
test('malformed known peer cannot be hidden',()=>assert.equal(run([row(),row({adjunctUrl:'bad'})]).documents.length,0));
test('multiple IDs for one PDF are not independent documents',()=>{const r=run([row(),row({announcementId:'124'})]);assert.equal(r.documents.length,0);assert.equal(r.conflicts[0].reason,'MULTIPLE_IDS_FOR_DOCUMENT');});
test('empty data is not proof of no announcements or risks',()=>{const r=run([]);assert.equal(r.coverage.absenceClaim,null);assert.equal(r.coverage.completeSourceCoverage,false);});
test('invalid response and future receipt explicit failures',()=>{for(const p of [page([],{bytes:Buffer.from('not json')}),page([],{receivedAt:now+1}),page([],{bytes:Buffer.from([0xff])})])assert.equal(prepareCninfoEvidence([p],scope).failures.length,1);});
test('bounds and duplicate page rejection',()=>{assert.throws(()=>prepareCninfoEvidence([page([]),page([])],scope));assert.throws(()=>prepareCninfoEvidence([page([])],{...scope,end:'2026-11-31'}));assert.equal(run(Array.from({length:101},()=>row())).failures.length,1);});
test('observed CNINFO uppercase PDF path preserved, not rewritten',()=>{
 const r=prepareCninfoEvidence([page([row({secCode:'003025',announcementId:'1225664838',adjunctUrl:'finalpage/2026-11-11/1225664838.PDF',announcementTime:null})])],{...scope,code:'003025'});
 assert.equal(r.documents[0].url,'https://static.cninfo.com.cn/finalpage/2026-11-11/1225664838.PDF');assert.equal(r.documents[0].publishedAt,null);
});

test('H07 observed null catalogue response is unavailable, never no disclosure even when a known PDF exists',()=>{
 const raw=Buffer.from('{"classifiedAnnouncements":null,"totalSecurities":0,"totalAnnouncement":0,"totalRecordNum":0,"announcements":null,"categoryList":null,"hasMore":false,"totalpages":0}');
 const r=prepareCninfoEvidence([{page:1,receivedAt:now,bytes:raw}],scope);
 assert.equal(r.status,'source-response-unavailable');assert.equal(r.coverage.failedPages,1);
 assert.equal(r.coverage.absenceClaim,null);assert.equal(r.coverage.completeSourceCoverage,false);assert.equal(r.documents.length,0);
});
