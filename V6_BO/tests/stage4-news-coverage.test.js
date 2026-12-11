'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createTracker,MAX_ATTEMPTS,MAX_BYTES}=require('../src/core/news-retrieval-coverage');
const digest=require('../src/core/research-workspace-store').digest;
const resign=a=>{const{id,...body}=a;a.id=digest(body);};
const NOW=Date.parse('2026-12-03T03:00:00Z');
const input=(patch={})=>({column:101,pageSize:100,sortEnd:'',context:{operationMode:'refresh-latest',pageOrdinal:0},requestedAt:NOW-100,finishedAt:NOW,result:{data:{fastNewsList:[],sortEnd:''}},...patch});
test('H07 typed logical feed scope never records cursor/error/body secrets or invents physical HTTP acceptance',()=>{
 const t=createTracker({now:()=>NOW});t.record(input({sortEnd:'cursor-secret?token=NEVER_STORE',context:{operationMode:'seed-limited-pagination',pageOrdinal:0,seenCursors:new Set(['repeat'])},result:{data:{fastNewsList:[{showTime:'2026-12-03T02:59:00Z',title:'NEVER_STORE'}],sortEnd:'repeat'}}}));
 const p=t.project();assert.equal(p.attempts[0].paginationEnd,'repeated-cursor');assert.match(p.attempts[0].cursor.sha256,/^[a-f0-9]{64}$/);assert.equal(p.attempts[0].requestedDateRange,null);assert.equal(p.attempts[0].httpStatus,null);assert.equal(p.physicalAttemptCount,null);
 assert.equal(p.completeWebsiteCoverage,false);assert.equal(p.historicalCoverageCertified,false);assert.equal(p.absenceClaim,null);assert.ok(!JSON.stringify(p).includes('NEVER_STORE'));assert.ok(!JSON.stringify(p).includes('cursor-secret'));
});
test('H07 all failed source pages keep rows unknown and sanitize fixed restriction/queue/network failure classes',()=>{
 const t=createTracker({now:()=>NOW});for(const error of [Object.assign(Error('/private/NEVER_STORE'),{code:'ECONNRESET'}),Object.assign(Error('/private/NEVER_STORE'),{code:'MARKET_RESTRICTED',statusCode:429}),Object.assign(Error('/private/NEVER_STORE'),{code:'MARKET_QUEUE_FULL'}),Object.assign(Error('/private/NEVER_STORE'),{stateUnavailable:true})])t.record(input({result:undefined,error}));
 const p=t.project();assert.equal(p.counts.visible,4);assert.equal(p.counts.failedPages,4);assert.equal(p.counts.returnedRows,null);assert.equal(p.absenceClaim,null);assert.ok(p.attempts.some(a=>a.httpStatus===429));assert.ok(!JSON.stringify(p).includes('NEVER_STORE'));assert.ok(!JSON.stringify(p).includes('/private/'));
});
test('H07 bounded snapshots, old unknown, historical cutoff and unsuccessful persistence remain separate',()=>{
 const t=createTracker({now:()=>NOW});assert.equal(t.project().counts.visible,null);t.restore(undefined);assert.equal(t.project().status,'unknown');
 for(let i=0;i<100;i++)assert.equal(t.record(input({requestedAt:NOW-1000+i,finishedAt:NOW-900+i})),true);
 const snap=t.snapshot();assert.ok(snap.attempts.length<=MAX_ATTEMPTS);assert.ok(Buffer.byteLength(JSON.stringify(snap))<=MAX_BYTES);assert.equal(snap.droppedAttempts,100-snap.attempts.length);assert.equal(t.project().persistence.status,'memory-not-confirmed');t.markPersisted();assert.equal(t.project().persistence.status,'snapshot-confirmed');
 const restored=createTracker({now:()=>NOW});restored.restore(snap);assert.equal(restored.project().persistence.restoredDiagnosticSnapshot,true);assert.equal(restored.project({asOf:NOW-950,now:NOW}).counts.visible,0);assert.equal(restored.project({asOf:NOW-950,now:NOW}).counts.returnedRows,null);assert.equal(restored.project().retention.notCompleteHistory,true);
 const x=restored.project();x.attempts[0].status='tampered';assert.notEqual(restored.project().attempts[0].status,'tampered');
});
test('H07 malformed diagnostic structures cannot turn an empty array into unknown rows or claim contradictory source counts',()=>{
 const original=createTracker({now:()=>NOW});original.record(input());const snapshot=original.snapshot();
 for(const mutate of [s=>s.attempts[0].returnedRows=null,s=>s.attempts[0].cursor.raw='NEVER_STORE',s=>s.attempts[0].sourcePublicationSpan.min=NOW+1,s=>s.completeWebsiteCoverage=true]){
  const bad=structuredClone(snapshot);mutate(bad);for(const a of bad.attempts)resign(a);const t=createTracker({now:()=>NOW});t.restore(bad);assert.equal(t.project().status,'invalid-snapshot');assert.equal(t.project().counts.visible,null);assert.equal(t.project().absenceClaim,null);assert.ok(!JSON.stringify(t.project()).includes('NEVER_STORE'));
 }
});
test('H07 original fetchNewsPage keeps original transport outcome and counts one logical call despite transport internals',async()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8'),start=source.indexOf('async function fetchNewsPage('),end=source.indexOf('// 启动播种',start);assert.ok(start>=0&&end>start);
 let calls=0;const t=createTracker({now:()=>NOW}),body={data:{fastNewsList:[{showTime:'2026-12-03T02:59:00Z'}],sortEnd:'opaque-next'}};
 class Clock extends Date{static now(){return NOW;}}
 const c=vm.createContext({Date:Clock,Math,encodeURIComponent,newsRetrievalCoverage:t,em:{get:async(url,timeout)=>{calls++;assert.equal(timeout,8000);const p=new URL(url).searchParams;assert.equal(p.get('fastColumn'),'101');assert.equal(p.get('pageSize'),'100');return body;}}});vm.runInContext(source.slice(start,end),c);
 assert.equal(await c.fetchNewsPage(101,'',100,{operationMode:'seed-limited-pagination',pageOrdinal:2,seenCursors:new Set()}),body);assert.equal(calls,1);assert.equal(t.project().attempts[0].paginationEnd,'page-budget');assert.equal(t.project().physicalAttemptCount,null);
});

test('H07 self-consistent metadata checksums cannot certify contradictory known spans or truncated rows',()=>{
 const make=rows=>{const t=createTracker({now:()=>NOW});assert.equal(t.record(input({result:{data:{fastNewsList:rows}}})),true);return t.snapshot();};
 const known=make([{showTime:'2026-12-03T02:59:00Z'}]),unknown=make([{showTime:null}]),large=make(Array.from({length:2001},()=>({showTime:null})));
 const cases=[
  [known,a=>a.sourcePublicationSpan.unknownCount=1],
  [unknown,a=>a.sourcePublicationSpan.unknownCount=0],
  [large,a=>a.sourcePublicationSpan.truncated=false],
  [large,a=>{a.sourcePublicationSpan.unknownCount=0;a.sourcePublicationSpan.min=NOW-1000;a.sourcePublicationSpan.max=NOW-1000;}]
 ];
 for(const[base,mutate]of cases){const bad=structuredClone(base);mutate(bad.attempts[0]);resign(bad.attempts[0]);const t=createTracker({now:()=>NOW});t.restore(bad);assert.equal(t.project().status,'invalid-snapshot');assert.equal(t.project().absenceClaim,null);}
 const valid=createTracker({now:()=>NOW});assert.equal(valid.record(input({result:{data:{fastNewsList:Array.from({length:101},()=>({showTime:null}))}}})),true);assert.equal(valid.project().counts.returnedRows,101,'actual returned rows are not capped at requested pageSize');
});
