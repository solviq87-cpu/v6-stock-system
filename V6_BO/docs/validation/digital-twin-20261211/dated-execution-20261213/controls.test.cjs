'use strict';
// Prepared controls, not executed. All fabricated inputs retain source=fixture
// and sampleSet=test. No control removes those markers to reach a backtest.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {inspectDeclaredRules,inspectPriceAvailability,runDatedExecution,runFile}=require('./consumer.cjs');
const start='2025-01-01',known='2000-01-01T00:00:00Z';
const date=(begin,i)=>new Date(Date.parse(begin+'T00:00:00Z')+i*86400000).toISOString().slice(0,10);
const open=d=>Date.parse(d+'T09:30:00+08:00');
function memberships(h){
 const s=h.stocks[0],out=[];
 for(const b of s.bars){
  const key=[b.limitPct,b.isST,b.suspended,b.corporateAction?.actionId??'none'].join(':');
  if(out.at(-1)?._key===key){out.at(-1).through=b.date;continue;}
  const action=b.corporateAction||null,at=action?.publishedAt??known;
  out.push({_key:key,symbol:s.symbol,from:b.date,through:b.date,eligible:true,source:'fixture-membership',knownAt:at,
   securityMaster:{source:'fixture-master',dataVersion:'fixture-v1',knownAt:at,availableAt:at,
    listedOn:'1995-01-01',delistedOn:null,board:s.market,isST:b.isST,suspended:b.suspended,limitPct:b.limitPct,
    priceBasis:'unadjusted',corporateActionStatus:action?'recorded':'none',actionIds:action?[action.actionId]:[],
    feeVersion:'fixture-fee-v1',evidenceHash:'a'.repeat(64)}});
 }
 h.universeHistory=out.map(({_key,...r})=>r);return h;
}
function fixture({begin=start,code='600001',market='main',st=false,rate=()=>10}={}){
 const bars=Array.from({length:40},(_,i)=>{
  const d=date(begin,i),pct=rate(d);
  return {date:d,open:10,high:10.1,low:9.9,close:10,volume:100000,amount:1000000,
   isST:st,suspended:false,tradable:true,priceBasis:'unadjusted',limitPct:pct,noPriceLimit:false,ipoNoLimit:false,
   limitReferencePrice:10,limitUpPrice:10+pct/10,corporateAction:false,
   statusKnownAt:open(d)-60000,limitKnownAt:open(d)-60000,corporateActionKnownAt:open(d)-60000,
   knownAt:Date.parse(d+'T16:00:00+08:00')};
 });
 return memberships({source:'fixture',sampleSet:'test',provider:'fixture-provider',datasetId:'fixture-only-dated-controls',
  asOf:bars.at(-1).date,requirePointInTime:true,priceBasis:'unadjusted',
  feeSchedules:[{version:'fixture-fee-v1',source:'fixture-fees',knownAt:known,effectiveFrom:'2000-01-01',feeBps:1,minFee:0,sellTaxBps:5}],
  stocks:[{symbol:code,market,bars}]});
}
const rejects=(h,code)=>assert.throws(()=>inspectDeclaredRules(h),e=>e.code===code);

test('pure diagnostic retains explicit fixture purpose, pending table and real OHLC receipt clocks',()=>{
 const h=fixture(),before=JSON.stringify(h),r=inspectDeclaredRules(h);
 assert.equal(r.status,'declared-rule-consistent');assert.equal(r.checkedBars,40);
 assert.equal(r.ruleEvidenceStatus,'baseline-table-pending-2026-audit');
 assert.equal(r.admissionChecked,false);assert.equal(r.backtestInvoked,false);
 for(const k of ['verifiedExternal','pointInTimeCertified','executionCertified','releaseEligible','canTrade','canTrain'])assert.equal(r[k],false);
 assert.equal(JSON.stringify(h),before);assert.ok(h.stocks[0].bars[0].knownAt>open(start));
 assert.equal(h.source,'fixture');assert.equal(h.sampleSet,'test');
});
test('pure dated consistency covers real repository transition dates without stock ST fallback',()=>{
 const chi=fixture({begin:'2020-07-27',code:'300001',market:'chinext',rate:d=>d<'2020-08-24'?10:20});
 const c=inspectDeclaredRules(chi);assert.equal(c.regimes.length,2);
 const st=fixture({begin:'2026-06-20',st:true,rate:d=>d<'2026-07-06'?5:10});
 const r=inspectDeclaredRules(st);assert.equal(r.regimes.length,2);
 assert.equal(st.stocks[0].bars.find(b=>b.date==='2026-07-06').limitPct,10);
});
test('missing explicit PIT or daily states never borrows current stock status',()=>{
 const old=fixture();old.requirePointInTime=false;rejects(old,'DATED_EXPLICIT_PIT_REQUIRED');
 const h=fixture();h.stocks[0].isST=false;delete h.stocks[0].bars[10].isST;
 rejects(h,'DATED_ORIGINAL_DATASET_GATE');
});
test('wrong dated percentage, unsupported historical board and code-board mismatch reject',()=>{
 const wrong=fixture({begin:'2026-07-07',st:true,rate:()=>5});rejects(wrong,'DATED_RATE_CONFLICT');
 const bse=fixture({begin:'2020-01-01',code:'920001',market:'bse',rate:()=>30});rejects(bse,'DATED_BASELINE_RULE_UNAVAILABLE');
 const identity=fixture({code:'300001'});rejects(identity,'DATED_BOARD_IDENTITY_CONFLICT');
});
test('each state/limit/action clock must be available by open, while price receipt is not backfilled',()=>{
 for(const key of ['statusKnownAt','limitKnownAt','corporateActionKnownAt']){
  const h=fixture();h.stocks[0].bars[20][key]=open(h.stocks[0].bars[20].date)+1;
  rejects(h,'DATED_OPEN_KNOWLEDGE_REQUIRED');
  const missing=fixture();delete missing.stocks[0].bars[20][key];rejects(missing,'DATED_OPEN_KNOWLEDGE_REQUIRED');
 }
 const h=fixture();h.stocks[0].bars[0].knownAt=open(start)-1;rejects(h,'DATED_ORIGINAL_PRICE_RECEIPT_REQUIRED');
});
test('late historical acquisition is rejected at the next-open dependency without backfilling receipt time',()=>{
 const h=fixture(),now=Date.parse('2026-12-13T00:00:00Z'),before=JSON.stringify(h);
 assert.equal(inspectPriceAvailability(h,{now}).checkedDecisionEdges,39);
 assert.ok(h.stocks[0].bars[0].knownAt>open(h.stocks[0].bars[0].date));
 h.stocks[0].bars[0].knownAt=Date.parse('2026-12-12T00:00:00Z');const receipt=h.stocks[0].bars[0].knownAt;
 assert.throws(()=>inspectPriceAvailability(h,{now}),e=>e.code==='DATED_PRIOR_BAR_LATE_AT_OPEN');
 assert.equal(h.stocks[0].bars[0].knownAt,receipt);assert.equal(h.source,'fixture');assert.equal(h.sampleSet,'test');
 assert.notEqual(JSON.stringify(h),before,'only the explicit control mutation occurred; consumer did not repair it');
});
test('future price receipts and future asOf are separately refused using the actual-now bound',()=>{
 const now=Date.parse('2025-02-10T00:00:00Z'),future=fixture();future.stocks[0].bars.at(-1).knownAt=now+1;
 assert.throws(()=>inspectPriceAvailability(future,{now}),e=>e.code==='DATED_FUTURE_PRICE_RECEIPT');
 const cutoff=fixture();cutoff.asOf='2025-02-11';assert.throws(()=>inspectPriceAvailability(cutoff,{now}),e=>e.code==='DATED_FUTURE_ASOF');
 assert.equal(cutoff.source,'fixture');assert.equal(cutoff.sampleSet,'test');
});
test('reference matches prior close or original corporate-action reference without editing the input',()=>{
 const bad=fixture();bad.stocks[0].bars[10].limitReferencePrice=9;rejects(bad,'DATED_ENGINE_REFERENCE_CONFLICT');
 const h=fixture(),s=h.stocks[0],event=s.bars[20];
 for(const b of s.bars.slice(20))Object.assign(b,{open:9,high:9.1,low:8.9,close:9,amount:900000,limitReferencePrice:9,limitUpPrice:9.9});
 event.corporateAction={type:'cash-and-shares',actionId:'fixture-action-1',source:'fixture-action',
  netCashPerShare:1,shareMultiplier:1,referenceClose:9,publishedAt:event.date+'T00:00:00Z',cashDate:event.date,sharesAvailableDate:event.date};
 memberships(h);const before=JSON.stringify(h);assert.equal(inspectDeclaredRules(h).status,'declared-rule-consistent');assert.equal(JSON.stringify(h),before);
});
test('exact tick helper rejects a one-cent conflicting supplied lower boundary',()=>{
 const h=fixture();for(const b of h.stocks[0].bars)Object.assign(b,{open:2.65,high:2.66,low:2.64,close:2.65,amount:265000,
  limitReferencePrice:2.65,limitUpPrice:2.92,upperLimit:2.92,lowerLimit:2.39});
 assert.equal(inspectDeclaredRules(h).status,'declared-rule-consistent');
 h.stocks[0].bars[10].lowerLimit=2.38;rejects(h,'DATED_ENGINE_BOUNDARY_CONFLICT');
});
test('explicit IPO/no-limit sessions and unknown no-limit declarations are not simulated',()=>{
 for(const key of ['noPriceLimit','ipoNoLimit','noLimit']){
  const h=fixture();h.stocks[0].bars[10][key]=true;rejects(h,'DATED_UNLIMITED_SESSION_UNSUPPORTED');
 }
 const h=fixture();delete h.stocks[0].bars[10].ipoNoLimit;rejects(h,'DATED_LIMIT_STATE_UNKNOWN');
});
test('full consumer preserves and rejects adverse declarations and explicit test purpose',()=>{
 for(const [level,key] of [['dataset','sourceConflict'],['stock','withdrawn'],['bar','fixture'],['bar','synthetic'],['bar','complete']]){
  const h=fixture(),row=level==='dataset'?h:level==='stock'?h.stocks[0]:h.stocks[0].bars[10];row[key]=key==='complete'?false:true;
  const before=JSON.stringify(h),r=runDatedExecution(h);assert.equal(r.code,'DATED_ORIGINAL_NEGATIVE_EVIDENCE_GATE');
  assert.equal(r.backtestInvoked,false);assert.equal(JSON.stringify(h),before);
 }
 const h=fixture(),r=runDatedExecution(h);assert.equal(r.code,'DATED_TEST_PURPOSE_NOT_ADMITTED');
 assert.equal(r.status,'needs-data');assert.equal(r.backtestInvoked,false);assert.equal(h.source,'fixture');assert.equal(h.sampleSet,'test');
});
test('private file entry saves only a unique needs-data report and refuses unsafe paths without overwrite',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-dated-prepared-'));fs.chmodSync(dir,0o700);t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const input=path.join(dir,'input.json'),report=path.join(dir,'report.json');fs.writeFileSync(input,JSON.stringify(fixture()),{mode:0o600});
 const absent=path.join(dir,'absent');assert.throws(()=>runFile(input,path.join(absent,'report.json')),e=>e.code==='DATED_EXISTING_PRIVATE_DIRECTORY_REQUIRED');
 assert.equal(fs.existsSync(absent),false,'the file entry must not create a missing output parent');
 assert.equal(runFile(input,report).status,'needs-data');const first=fs.readFileSync(report);
 assert.equal(fs.statSync(report).mode&0o777,0o600);assert.throws(()=>runFile(input,report),e=>e.code==='DATED_REPORT_ALREADY_EXISTS');
 assert.deepEqual(fs.readFileSync(report),first);
 const link=path.join(dir,'link.json');fs.symlinkSync(input,link);assert.throws(()=>runFile(link,path.join(dir,'not-written.json')));
 assert.equal(fs.existsSync(path.join(dir,'not-written.json')),false);
 fs.chmodSync(input,0o644);assert.throws(()=>runFile(input,path.join(dir,'also-not-written.json')));
});

// Only the exact reviewed launcher supplies these variables. With no approved
// output this hook has no effect; it never changes any fixture or admission gate.
test.after(()=>{
 const output=process.env.DTL_DATED_CONTROL_OUTPUT;
 if(output===undefined)return;
 const crypto=require('node:crypto'),repo=path.resolve(__dirname,'../../../../..');
 assert.equal(process.env.DTL_DATED_CONTROL_AUTHORIZED,'reviewed-once');
 assert.match(process.env.DTL_DATED_CONTROL_PLAN_SHA256||'',/^[a-f0-9]{64}$/);
 assert.ok(path.isAbsolute(output));assert.equal(path.basename(output),'loaded-sources.json');
 assert.equal(path.dirname(output),path.dirname(process.env.TMPDIR||''));
 assert.ok(!output.startsWith(repo+path.sep));
 let at=path.parse(output).root;
 for(const part of output.slice(at.length).split(path.sep).slice(0,-1)){
  at=path.join(at,part);const st=fs.lstatSync(at);assert.equal(st.isSymbolicLink(),false);assert.ok(st.isDirectory());
 }
 assert.equal(fs.statSync(path.dirname(output)).mode&0o777,0o700);
 const loadedSources=Object.keys(require.cache).sort().map(file=>{
  const relative=path.relative(repo,file);assert.ok(relative&&!relative.startsWith('..')&&!path.isAbsolute(relative));
  const st=fs.lstatSync(file);assert.ok(st.isFile());assert.equal(st.isSymbolicLink(),false);assert.ok(st.size<=2*1024*1024);
  const raw=fs.readFileSync(file);return {path:relative,bytes:raw.length,sha256:crypto.createHash('sha256').update(raw).digest('hex')};
 });
 const body=JSON.stringify({schemaVersion:1,classification:'actual-require-cache-of-synthetic-contract-controls-only',
  planSha256:process.env.DTL_DATED_CONTROL_PLAN_SHA256,nodeVersion:process.version,loadedSources,
  controlsExpected:12,fullQualifiedBacktestPositiveExecuted:false,fixtureMarkersRemoved:false,canTrade:false,canTrain:false},null,2)+'\n';
 assert.ok(Buffer.byteLength(body)<=2*1024*1024);
 const fd=fs.openSync(output,'wx',0o600);try{fs.writeFileSync(fd,body);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 const parent=fs.openSync(path.dirname(output),'r');try{fs.fsyncSync(parent);}finally{fs.closeSync(parent);}
});
