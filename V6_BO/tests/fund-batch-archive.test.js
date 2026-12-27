'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {archiveFundBatch,readFundBatches}=require('../src/core/fund-batch-archive');
const {readEvents}=require('../src/core/research-workspace-store');
const day='2026-12-10',at=Date.parse(day+'T10:00:00+08:00');
const codes=Array.from({length:422},(_,i)=>String(i+1).padStart(6,'0'));
const consumers=[{id:'required',codes:codes.slice(0,2),required:true},{id:'optional',codes:codes.slice(1,3),required:false}];
const source=fs.readFileSync(require.resolve('../em.js'),'utf8');
function capture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dat-funds-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 let tick=at;
 t.mock.method(Date,'now',()=>tick);
 class Clock extends Date{static now(){return tick;}}
 // Exercise the actual normalizer and batching functions. No transport
 // implementation is loaded into this context.
 const context=vm.createContext({
  require(name){assert.equal(name,'./src/core/fund-batch-coverage');return require('../src/core/fund-batch-coverage');},
  Date:Clock,EM:'https://eastmoney.invalid',delay:async()=>{},_srcWarn(){},
  curlGet:async()=>assert.fail('unexpected fallback'),dedup:async(k,run)=>run()});
 for(const name of ['pool','observedFlowNumber','uniqueFlowRows','flowProvenance','orderSizeFields','fetchBatchFlowEM']){
  const start=source.indexOf('function '+name+'('),end=source.indexOf('\n}\n',start);
  assert.ok(start>=0&&end>start);
  vm.runInContext(source.slice(source.slice(start-6,start)==='async '?start-6:start,end+2),context);
 }
 async function getRows(mode,eligible=codes){
  context.get=async url=>{
   const members=new URL(url).searchParams.get('secids').split(',').map(id=>id.split('.')[1]);
   if(mode==='down'||mode==='partial'&&members[0]==='000101')throw Error('private-failure');
   return {data:{diff:members.map(f12=>({f12,f62:0,f184:mode==='incomplete'?'-':0}))}};
  };
  return context.fetchBatchFlowEM(eligible);
 }
 return {root,advance:()=>tick+=1000,getRows};
}

test('the original 422-code adapter preserves a failed batch, partial recovery and valid zeroes without inventing time',async t=>{
 const {root,getRows,advance}=capture(t),input={root,eligible:codes,consumers};
 let coverage;
 await assert.rejects(getRows('down'),e=>{coverage=e.fundsCoverage;return e.code==='FUNDS_SOURCE_UNAVAILABLE';});
 const a=archiveFundBatch({...input,rows:[],coverage});
 assert.deepEqual(a.total,{N:null,E:422,P:422,A:422,R:0,V:0,T:0,zeroEstimates:0});
 assert.equal(a.cases['not-returned'],422);assert.equal(a.impact[0].requiredUnknown,2);
 assert.equal(a.impact[1].optionalUnknown,2);assert.equal(a.impact[1].requiredUnknown,0);
 advance();
 const rows=await getRows('partial');
 assert.equal(JSON.parse(JSON.stringify(rows)).fundsCoverage,undefined);
 assert.throws(()=>archiveFundBatch({...input,rows:rows.slice()}));
 const b=archiveFundBatch({...input,rows});
 assert.equal(b.total.R,322);assert.equal(b.total.zeroEstimates,322);assert.equal(b.total.T,0);
 assert.equal(b.cases['missing-funds-time'],322);assert.equal(b.cases['not-returned'],100);
 assert.equal(b.priorBatchHash,a.archiveHash);
 advance();
 const c=archiveFundBatch({...input,rows:await getRows('up')});
 assert.equal(c.total.V,422);assert.equal(c.total.T,0);assert.equal(c.impact[0].requiredUnknown,2);
 assert.equal(c.priorBatchHash,b.archiveHash);
 assert.equal(archiveFundBatch({...input,rows}).reused,true);
 assert.equal(readFundBatches({root,day,asOf:at-1}).status,'not-observed');
 const read=asOf=>readFundBatches({root,day,asOf}).rows.map(x=>x.total.V);
 assert.deepEqual(read(at),[0]);assert.deepEqual(read(at+2000),[0,322,422]);
 assert.equal(readFundBatches({root,day,asOf:at,archiveHash:b.archiveHash}).status,'not-observed');
 const stock=readFundBatches({root,day,asOf:at+2000,symbol:'000101'}).rows.map(x=>x.observation);
 assert.deepEqual(stock.map(x=>x.estimateCNY),[null,null,0]);
 assert.deepEqual(stock.map(x=>x.reason),['not-returned','not-returned','missing-funds-time']);
 const one=readFundBatches({root,day,asOf:at+2000,symbol:'000002',archiveHash:c.archiveHash});
 assert.deepEqual(one.rows[0].observation.dependencies,consumers.map(({id,required})=>({id,required})));
 assert.equal(one.rows[0].observation.sourceTimestamp,null);
 assert.equal(readFundBatches({root,day,asOf:at,symbol:'600000'}).rows[0].observation.reason,'outside-supplied-scope');
 assert.doesNotMatch(JSON.stringify(readEvents(root)),/private-failure|eastmoney.invalid/);
 fs.appendFileSync(path.join(root,'000001.json'),'!');
 assert.throws(()=>readFundBatches({root,day,asOf:at+2000}));
});
test('no same-day roster fallback, made-up clocks, credentials, hidden-receipt conflict or missing-row substitution',async t=>{
 const {root,getRows}=capture(t);
 const rows=await getRows('incomplete'),input={root,rows,eligible:codes};
 assert.throws(()=>archiveFundBatch({...input,rosterRoot:path.join(root,'absent')}),/名册/);
 assert.throws(()=>archiveFundBatch({...input,coverage:{...rows.fundsCoverage,status:'observed'}}),/冲突/);
 const ok=archiveFundBatch(input);
 assert.equal(ok.cases['missing-fields'],422);assert.equal(ok.total.zeroEstimates,0);
 for(const change of [x=>x.rows[0].sourceTimestamp=at,x=>x.rows[0].apiKey='secret',x=>x.coverage.observedMetricRows=0,
  x=>x.coverage.batches[0].reasonCode=null,x=>x.coverage.currentUseCertified=true,x=>x.rows.pop(),
  x=>x.coverage.startedAt-=86400000,x=>x.coverage.batches[0].attempts=0]){
  const changed=structuredClone({...input,coverage:rows.fundsCoverage});change(changed);
  assert.throws(()=>archiveFundBatch(changed));
 }
 assert.equal(readEvents(root).length,1);
});
test('private file import and cutoff CLI preserve the original commit clock',async t=>{
 const {root,getRows}=capture(t),rows=await getRows('up',['600000']);
 const file=path.join(root,'inbox.json'),dir=path.join(root,'events');
 fs.writeFileSync(file,JSON.stringify({eligible:['600000'],rows,coverage:rows.fundsCoverage}),{mode:0o600});
 const run=(...args)=>spawnSync(process.execPath,[require.resolve('../scripts/audit-archived-funds'),dir,...args],{encoding:'utf8'});
 fs.chmodSync(file,0o644);assert.notEqual(run('--import',file).status,0);fs.chmodSync(file,0o600);
 const imported=run('--import',file);assert.equal(imported.status,0,imported.stderr);
 const commit=JSON.parse(imported.stdout);
 assert.equal(commit.total.T,0);assert.equal(commit.currentUseCertified,false);
 assert.equal(JSON.parse(run('--day',day,String(commit.recordedAt-1)).stdout).status,'not-observed');
 assert.equal(JSON.parse(run('--day',day).stdout).rows[0].archiveHash,commit.archiveHash);
});
test('an overflowing staging file blocks new funds batches but not a verified read or idempotent acknowledgment',async t=>{
 const {root,getRows,advance}=capture(t),rows=await getRows('up',['600000']);
 const original={root,eligible:['600000'],rows};
 const saved=archiveFundBatch(original);
 const staged=path.join(root,'.stage-'+'f'.repeat(24));
 fs.writeFileSync(staged,'x',{mode:0o600});fs.truncateSync(staged,2*1024*1024+1);
 assert.equal(archiveFundBatch(original).reused,true);
 advance();
 const next=await getRows('up',['600000']);
 assert.throws(()=>archiveFundBatch({...original,rows:next}),/暂存/);
 assert.equal(readFundBatches({root,day,asOf:at}).rows[0].archiveHash,saved.archiveHash);
 assert.equal(fs.statSync(staged).size,2*1024*1024+1);
});

test('fund archive applies live authorization before allocation, after fsync and to immutable retries',async t=>{
 const f=capture(t),eligible=codes.slice(0,3),rows=await f.getRows('up',eligible),input={root:f.root,eligible,rows};
 for(const beforeCommit of [()=>false,()=>{throw Error('private-revocation-detail');}]){
  assert.throws(()=>archiveFundBatch({...input,beforeCommit}));
  assert.equal(fs.readdirSync(f.root).filter(n=>n.endsWith('.json')).length,0);
 }
 let checks=0;
 assert.throws(()=>archiveFundBatch({...input,beforeCommit:()=>++checks<3}));
 assert.equal(checks,3,'the final check occurs after the private stage has been flushed');
 assert.equal(fs.readdirSync(f.root).filter(n=>n.endsWith('.json')||n.startsWith('.stage-')).length,0);
 const saved=archiveFundBatch({...input,beforeCommit:()=>true});
 assert.throws(()=>archiveFundBatch({...input,beforeCommit:()=>false}));
 assert.equal(readEvents(f.root).length,1);assert.equal(readEvents(f.root)[0].hash,saved.archiveHash);
});

test('the real fund archive worker requires current authority and exposes only a bounded summary',async t=>{
 const f=capture(t),eligible=codes.slice(0,3),rows=await f.getRows('up',eligible);
 // The adapter uses the frozen collection clock; the real worker records
 // its current commit clock in a separate thread.
 t.mock.restoreAll();
 const {runWorkspaceJob}=require('../src/server/research-workspace-job');
 const payload={action:'fund-batch-archive',root:path.join(f.root,'private-path-sentinel'),replica:false,
  eligible,rows:[...rows],coverage:rows.fundsCoverage,consumers:[]};
 const denied=await runWorkspaceJob(payload);
 assert.equal(denied.httpStatus,403);assert.equal(fs.existsSync(payload.root),false);
 const replica=await runWorkspaceJob({...payload,replica:true},{authorize:()=>true});assert.equal(replica.httpStatus,403);
 let calls=0;
 const revoked=await runWorkspaceJob(payload,{authorize:()=>++calls<5});
 assert.equal(revoked.httpStatus,403);assert.equal(calls,5);
 assert.equal(fs.readdirSync(payload.root).filter(n=>n.endsWith('.json')).length,0);
 const first=await runWorkspaceJob(payload,{authorize:()=>true});assert.equal(first.ok,true,JSON.stringify(first));
 assert.deepEqual(Object.keys(first.result).sort(),['status','archiveHash','priorBatchHash','recordedAt','reused','day','asOf','adapterStatus','total'].sort());
 assert.equal(first.result.status,'archived');assert.equal(first.result.total.T,0);assert.equal(first.result.total.zeroEstimates,3);
 const retry=await runWorkspaceJob(payload,{authorize:()=>true});assert.equal(retry.result.archiveHash,first.result.archiveHash);assert.equal(retry.result.reused,true);
 const malformed=structuredClone(payload);malformed.coverage.requested=100;
 const failed=await runWorkspaceJob(malformed,{authorize:()=>true});assert.equal(failed.ok,false);assert.equal(failed.httpStatus,422);
 fs.writeFileSync(path.join(f.root,'native-private-path'),'not-directory');
 const native=await runWorkspaceJob({...payload,root:path.join(f.root,'native-private-path','forbidden')},{authorize:()=>true});
 assert.equal(native.ok,false);assert.equal(native.httpStatus,422);
 const conflictRoot=path.join(f.root,'concurrent-receipt');let conflictChecks=0,other;
 const conflict=await runWorkspaceJob({...payload,root:conflictRoot},{authorize:()=>{
  // The real commit permit pauses the worker after its initial revision read.
  // Another original local writer commits before it receives that permit.
  if(++conflictChecks===3)other=archiveFundBatch({root:conflictRoot,eligible,rows,consumers:[{id:'other-consumer',codes:eligible,required:true}]});
  return true;
 }});
 assert.equal(conflict.httpStatus,409);assert.equal(readEvents(conflictRoot).length,1);
 assert.equal(readEvents(conflictRoot)[0].hash,other.archiveHash);
 for(const r of [denied,replica,revoked,first,retry,failed,native,conflict])assert.doesNotMatch(JSON.stringify(r),/private-path-sentinel|native-private-path|private-revocation-detail|fundsCoverage|fundsMethod|codes|eligible|rows/);
 assert.equal(readEvents(payload.root,{asOf:first.result.recordedAt}).length,1);
 let roleChecks=0;
 const roleRoot=path.join(f.root,'revoked-role');
 const roleChanged=await runWorkspaceJob({...payload,root:roleRoot},{authorize:()=>{
  if(++roleChecks===4)require('../src/research/shortline-notice-scheduler').revokeNoticeAuthority();
  return true;
 }});
 assert.equal(roleChanged.httpStatus,403);assert.equal(roleChecks,4);
 assert.equal(fs.readdirSync(roleRoot).filter(n=>n.endsWith('.json')).length,0);
});
