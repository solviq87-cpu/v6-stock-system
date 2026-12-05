'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const J=require('../src/core/news-evidence-journal');
const {trackEventCandidates}=require('../src/core/event-candidate-tracking');
const T=Date.parse('2026-11-12T10:00:00+08:00');
function fixture(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'event-track-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const root=path.join(dir,'news');const base={schemaVersion:1,source:'public-docs',eventId:'e1',sourceRevisionId:'r1',kind:'original',supersedes:null,url:'https://example.org/original',title:'原始消息',body:'原文',securities:['600000','600001'],publishedAt:T-1000,receivedAt:T,revisedAt:null};
 const append=(patch={},now=T)=>J.appendBatch(root,[{...base,...patch}],{now}).results[0];const read=()=>J.readJournal(root,{now:T+10000});return {append,read};}
function screen(stamp=T+2000,rows=[{symbol:'600000',status:'selected'},{symbol:'600001',status:'rejected'}],patch={}){const flags={researchOnly:true,canTrade:false,canNotify:false,productionWeightsChanged:false};const payload={schemaVersion:1,kind:'screen',sequence:1,recordedAt:stamp,...flags,data:{...flags,asOf:stamp,provenance:'original-screen-receipt',codeVersion:{fingerprint:'a'.repeat(64)},total:rows.length,rows},...patch};return {...payload,hash:J.hash(payload)};}
test('F14.2 original source+event ID tracks revisions; candidate association is separate from news dependency',t=>{const f=fixture(t),a=f.append();const b=f.append({kind:'revised',sourceRevisionId:'r2',supersedes:a.eventHash,title:'澄清消息',body:'澄清原文',securities:['600001','600002'],revisedAt:T+1000,receivedAt:T+1000},T+1000);
 const r=trackEventCandidates({journalRows:f.read(),workspaceEvents:[screen()],asOf:T+3000}),e=r.rows[0];assert.equal(e.original.eventHash,a.eventHash);assert.equal(e.current.eventHash,b.eventHash);assert.equal(e.current.title,'澄清消息');assert.equal(e.revisionCount,2);assert.deepEqual(e.removedSecurities,['600000']);assert.deepEqual(e.candidates.map(x=>[x.symbol,x.screenStatus]),[['600001','rejected']]);assert.deepEqual(e.unresolvedCandidates.map(x=>[x.symbol,x.reason]),[['600002','SECURITY_NOT_EVALUATED_IN_SCREEN']]);assert.equal(e.newsDependencyVerified,false);assert.equal(e.canNotify,false);
 const old=trackEventCandidates({journalRows:f.read(),workspaceEvents:[screen(T)],asOf:T});assert.equal(old.rows[0].current.eventHash,a.eventHash);assert.equal(old.rows[0].revisionCount,1);assert.deepEqual(old.rows[0].candidates.map(x=>x.symbol),['600000','600001']);});
test('withdrawal, screen older than correction and yesterday screen cannot present current candidates',t=>{const f=fixture(t),a=f.append();const b=f.append({kind:'revised',sourceRevisionId:'r2',supersedes:a.eventHash,revisedAt:T+2000,receivedAt:T+2000},T+2000);let r=trackEventCandidates({journalRows:f.read(),workspaceEvents:[screen(T+1000)],asOf:T+3000});assert.equal(r.rows[0].candidateStatus,'needs-new-screen-after-revision');assert.deepEqual(r.rows[0].candidates,[]);
 r=trackEventCandidates({journalRows:f.read(),workspaceEvents:[screen(T-86400000)],asOf:T+3000});assert.equal(r.screen.status,'historical-screen-not-current');assert.deepEqual(r.rows[0].candidates,[]);
 f.append({kind:'retracted',sourceRevisionId:'r3',supersedes:b.eventHash,revisedAt:T+4000,receivedAt:T+4000},T+4000);r=trackEventCandidates({journalRows:f.read(),workspaceEvents:[screen(T+5000)],asOf:T+6000});assert.equal(r.rows[0].status,'retracted');assert.deepEqual(r.rows[0].candidates,[]);assert.deepEqual(r.rows[0].removedSecurities,['600000','600001']);});
test('same event ID at another source stays separate, and tampered latest records never fall back',t=>{const f=fixture(t);f.append();f.append({source:'other-docs',title:'另一消息'},T+1000);const rows=f.read(),s=screen();let r=trackEventCandidates({journalRows:rows,workspaceEvents:[s],asOf:T+3000});assert.equal(r.totalEvents,2);assert.equal(new Set(r.rows.map(e=>e.source)).size,2);
 const bad=structuredClone(rows);bad[0].evidence.body='tampered';assert.equal(trackEventCandidates({journalRows:bad,workspaceEvents:[s],asOf:T+3000}).status,'unknown');
 const later=screen(T+2500);later.data.rows[0].status='rejected';r=trackEventCandidates({journalRows:rows,workspaceEvents:[s,later],asOf:T+3000});assert.equal(r.screen.status,'unavailable');assert.ok(r.rows.every(e=>e.candidates.length===0));});
test('unknown original time or summary cannot become current event support; explicit empty scope is not proof of no risk',t=>{const f=fixture(t);f.append({publishedAt:null,bodyScope:'provider-summary'});const r=trackEventCandidates({journalRows:f.read(),workspaceEvents:[screen()],asOf:T+3000});assert.equal(r.rows[0].status,'source-evidence-unknown');assert.deepEqual(r.rows[0].candidates,[]);assert.equal(trackEventCandidates({asOf:T}).status,'no-visible-event-records');});

test('late saving an old rationale cannot turn it into a candidate judgement after a news correction',t=>{
 const f=fixture(t),original=f.append();f.append({kind:'revised',sourceRevisionId:'r2',supersedes:original.eventHash,revisedAt:T+1000,receivedAt:T+1000},T+1000);
 const rows=[{symbol:'600000',status:'selected',researchContext:{status:'recorded',sourceAsOf:T,signalId:'original-signal-1'}},
  {symbol:'600001',status:'rejected',researchContext:{status:'unknown',sourceAsOf:null,signalId:'original-signal-2'}}];
 const stale=trackEventCandidates({journalRows:f.read(),workspaceEvents:[screen(T+2000,rows)],asOf:T+3000}).rows[0];
 assert.equal(stale.candidateStatus,'needs-new-screen-after-revision');assert.deepEqual(stale.candidates,[]);assert.equal(stale.unresolvedCandidates.length,2);
 assert.equal(stale.unresolvedCandidates[0].signalId,'original-signal-1');assert.equal(stale.unresolvedCandidates[0].reason,'RATIONALE_NOT_KNOWN_AFTER_EVENT_VERSION');
 rows[0].researchContext.sourceAsOf=T+1500;
 const current=trackEventCandidates({journalRows:f.read(),workspaceEvents:[screen(T+2000,rows)],asOf:T+3000}).rows[0];
 assert.equal(current.candidates.length,1);assert.equal(current.candidates[0].signalId,'original-signal-1');assert.equal(current.candidates[0].sourceAsOf,T+1500);
 assert.equal(current.candidates[0].association,'same-security-only');assert.equal(current.newsDependencyVerified,false);assert.equal(current.canNotify,false);
 const prior=trackEventCandidates({journalRows:f.read(),workspaceEvents:[screen(T)],asOf:T}).rows[0];assert.equal(prior.revisionCount,1);assert.equal(prior.current.eventHash,original.eventHash);
});

test('source-linked screening refuses wrong-security or disputed rationale even when its clock is current',t=>{
 const f=fixture(t);f.append();
 for(const patch of [{symbol:'000001'},{sourceConflict:true},{withdrawn:'false'}]){
  const rows=[{symbol:'600000',status:'selected',researchContext:{status:'recorded',sourceAsOf:T+1500,...patch}}];
  const v=trackEventCandidates({journalRows:f.read(),workspaceEvents:[screen(T+2000,rows)],asOf:T+3000}).rows[0];
  assert.equal(v.candidates.length,0);assert.equal(v.unresolvedCandidates.find(x=>x.symbol==='600000').reason,'RATIONALE_IDENTITY_OR_SOURCE_CONFLICT');
 }
});
