'use strict';
// Exercises native observers only in disposable paths. No new prediction is signed, no registration is backfilled.
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),cp=require('node:child_process');
const req=require('node:module').createRequire(path.resolve('server.js'));
const V=req('./src/core/taskbook-real-verification-runtime.cjs'),F=req('./src/core/forward-signal-observer'),A=req('./src/core/forward-rule-audit'),T=req('./src/core/forward-tracking-store'),D=req('./src/core/forward-daily-intake'),R=req('./src/core/forward-daily-rollup'),M=req('./src/core/model-forward-evaluation');
const read=f=>JSON.parse(fs.readFileSync(f)),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hash=f=>sha(fs.readFileSync(f));
const result={mode:'historical-reconstruction-only',protocolHash:F.FORWARD_PROTOCOL_HASH,executedAt:Date.now(),files:{}};
for(const f of ['taskbook-real-verification-runtime.cjs','forward-signal-observer.js','forward-tracking-store.js','forward-rule-audit.js','forward-daily-intake.js','forward-daily-rollup.js','model-forward-evaluation.js'])result.files[f]=hash('src/core/'+f);
const archive='../docs/validation/fayo-1149-forward-seal.json';
const sealed=read(archive),input=sealed.input,target=sealed.report;
const original='../docs/validation/fayo-wb122-real-market-input-20261225.json';
assert.equal(hash(original),read(path.join(__dirname,'plan.json')).wb122);
const {tradeDates:dates,stocks,splitDay:split}=read(original);
function refusal(fn){try{fn();}catch(e){return e.message;}throw Error('Expected guard did not fire');}
// Rebuild the *read-only* projection from the existing frozen forecast input and the existing report.
function forecast(){
 const dir=process.env.FAYO_PRIVATE,meta=read(path.join(dir,'tencent600519.meta')),file=path.join(dir,'tencent600519.json');
 assert.equal(hash(file),meta.sha256);
 const now=Date.parse(meta.knownAt),table=read(file).data.sh600519.day,wb=stocks.find(s=>s.symbol===input.symbol).bars;
 const actual=table.filter(([d])=>d>input.originDate&&d<='2026-12-25').map(([date,o,c,h,l,v])=>({date,open:+o,close:+c,high:+h,low:+l,volume:100*Number(v),knownAt:now}));
 assert.equal(actual.length,5);
 const check=b=>wb.find(x=>x.date===b.date);
 const cross=actual.filter(b=>['open','high','low','close'].every(k=>b[k]===check(b)[k]));
 const common=table.filter(([d])=>input.bars.some(b=>b.date===d));
 const matches=common.filter(([d,o,c,h,l])=>{const b=input.bars.find(v=>v.date===d);return b.open===+o&&b.high===+h&&b.low===+l&&b.close===+c;});
 const origin={kind:'analysis',hash:input.runId,recordedAt:input.inputRecordedAt,data:{...input,tradeDate:input.originDate}};
 assert.deepEqual(M.prepareInput(origin),input);
 const row=sealed.rows[0];
 assert(sealed.rows.every(r=>r.id===sealed.receipt.forecastId&&r.recordedAt===row.recordedAt&&r.inputFingerprint===input.inputFingerprint&&r.status==='pending'));
 const cleaned=M.validatePrediction(input,target,row.recordedAt);
 const stored={kind:'analysis',hash:row.id,recordedAt:row.recordedAt,data:{schemaVersion:1,mode:'frozen-model-forecast',evaluationVersion:M.VERSION,runId:input.runId,inputFingerprint:input.inputFingerprint,symbol:input.symbol,provider:input.provider,priceBasis:input.priceBasis,originDate:input.originDate,asOf:input.asOf,freezeDeadline:input.freezeDeadline,tradeDates:input.tradeDates,lastClose:row.originClose,contextRows:input.bars.length,generatedAt:target.generatedAt,...cleaned}};
 const next={kind:'analysis',hash:meta.sha256,recordedAt:now,data:{symbol:input.symbol,provider:input.provider,tradeDate:actual.at(-1).date,asOf:now,priceBasis:'unadjusted',bars:actual}};
 const atSeal=M.evaluateForecasts([stored],[origin],{asOf:row.recordedAt});
 assert.deepEqual(atSeal.rows,sealed.rows);
 const without=M.evaluateForecasts([stored],[origin,next],{asOf:now-1});
 assert(without.rows.every(r=>r.status==='missing-outcome'&&r.actual===null));
 const withPrice=M.evaluateForecasts([stored],[origin,next],{asOf:now});
 assert.equal(withPrice.rows.length,2);assert.equal(withPrice.canTrade,false);assert.equal(withPrice.canNotify,false);
 for(const value of withPrice.rows){
  assert.equal(value.status,'observed-unverified');
  assert.equal(value.actual,actual[value.horizon-1].close);
  assert.equal(value.absoluteError,Math.abs(value.actual-value.point));
  assert.equal(value.naiveError,Math.abs(value.actual-value.originClose));
  assert(Math.abs(value.driftError-value.absoluteError)<1e-7);
 }
 const late=refusal(()=>M.validatePrediction(input,target,input.freezeDeadline));
 const badTarget=structuredClone(target);badTarget.forecasts[0].targetDate=input.targets[1].targetDate;
 const rejected=refusal(()=>M.validatePrediction(input,badTarget,row.recordedAt));
 return {path:archive,archiveSha256:hash(archive),runId:input.runId,forecastId:row.id,inputFingerprint:input.inputFingerprint,
 provider:input.provider,code:input.symbol,model:target.model,origin:input.originDate,recordedAt:row.recordedAt,deadline:input.freezeDeadline,
 exactFrozenReadback:true,receipt:meta,overlap:common.length,commonOhlc:matches.length,postOriginOhlcMatchedWB122:cross.length,
 beforeArrival:without.rows.map(r=>r.status),lateRejected:late,wrongTargetRejected:rejected,afterArrival:withPrice.rows.map(r=>({h:r.horizon,day:r.targetDate,state:r.status,absoluteError:+r.absoluteError.toFixed(6),naiveError:+r.naiveError.toFixed(6),drift20Error:+r.driftError.toFixed(6),priceChangePct:+(100*(r.actual/r.originClose-1)).toFixed(6),action:r.corporateActionEvidence})),
 caution:'Reconstructed native read inputs, not the source journal. Late observation, not proof of first-receipt completeness or new production forecast.'};
}
result.forecast=forecast();
const ids=stocks.map(s=>s.symbol);const map=new Map(stocks.map(s=>[s.symbol,new Map(s.bars.map(b=>[b.date,b]))]));
const end=dates.length-1,start=end-60;
const chain=V.freezeDailyCohorts(dates,ids,map,split),cut=i=>Date.parse(dates[i]+'T16:00:00+08:00');
const refs=[1,5,20,60];assert.deepEqual(F.HORIZONS,refs);
const mk=(i,from=start)=>V.marketPayload(chain.feed,dates,ids,map,i,from);
const src=chain.cohorts.get(start).cohort,final=mk(end);
const expected=(s,h,i)=>100*(map.get(s.symbol).get(dates[i+h]).close/map.get(s.symbol).get(dates[i]).close-1);
const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-observer-'));
let cfg={'revisions':[],'idempotent':0,'arithmetic':0,'pending':0};const stateFile=path.join(dataDir,'cohort.json');
try{
 for(let i=start;i<=end;i++){
  const market=mk(i);
  const input={cohort:src,market,stateFile,now:cut(i)};
  const res=T.runOnce(input);assert(res.changed&&!res.canTrade&&!res.canNotify);
  assert.equal(res.revision,i-start+1);
  const old=hash(stateFile),again=T.runOnce(input);
  assert(!again.changed&&res.revision===again.revision&&old===hash(stateFile));cfg.idempotent++;
  const saved=T.readSnapshot(stateFile);
  assert.equal(saved.report.prospectiveCertified,false);assert.equal(saved.audit.weightsUpdated,false);
  assert.equal(saved.report.cohortFingerprint,src.fingerprint);
  for(const s of saved.report.records){
   for(const w of s.windows){
    const h=w.tradingDays;assert.equal(w.targetDate,dates[start+h]);
    if(start+h<=i){
     assert.equal(w.status,'observed');assert(Math.abs(w.priceReturnPct-expected(s,h,start))<1e-8);cfg.arithmetic++;
    }else{assert.equal(w.status,'pending');assert.equal(w.priceReturnPct,null);cfg.pending++;}
   }
  }
  if([0,1,4,5,19,20,59,60].includes(i-start))cfg.revisions.push({asOf:dates[i],revision:res.revision,sha256:old,observed:saved.audit.groups[0].windows.map(x=>x.observedCount),pending:saved.audit.groups[0].windows.map(x=>x.awaitingCount)});
 }
 const stable=hash(stateFile);const saved=T.readSnapshot(stateFile);
 const reboot=cp.spawnSync(process.execPath,['-e',`const s=require('./src/core/forward-tracking-store').readSnapshot(process.argv[1]);process.stdout.write(JSON.stringify({revision:s.revision,integrity:s.integrity}));`,stateFile],{encoding:'utf8'});
 assert.equal(reboot.status,0);cfg.restart=JSON.parse(reboot.stdout);assert.equal(cfg.restart.integrity,saved.integrity);
 const back=mk(end-1);const g={};
 g.rollback=refusal(()=>T.runOnce({cohort:src,market:back,stateFile,now:cut(end)}));
 const altered=structuredClone(final);altered.stocks[0].bars.at(-1).close+=.01;
 g.reprice=refusal(()=>T.runOnce({cohort:src,market:altered,stateFile,now:cut(end)}));
 const swapped=structuredClone(src);swapped.signals[0].signalId+=':changed';
 g.replacedId=refusal(()=>T.runOnce({cohort:swapped,market:final,stateFile,now:cut(end)}));
 const tampered=structuredClone(saved);tampered.audit.groups[0].windows[0].observedCount++;
 delete tampered.integrity;const file=path.join(dataDir,'negative.json');
 fs.writeFileSync(file,JSON.stringify(T.seal(tampered)));g.rehashedTamper=refusal(()=>T.readSnapshot(file));
 g.liveBackfill=refusal(()=>D.captureDailyCohort({market:final,now:Date.now()}));
 g.tooEarly=refusal(()=>F.evaluateForward(src,final,{now:cut(end)-1}));
 const duplicate=structuredClone(src.signals);duplicate[1].signalId=duplicate[0].signalId;
 g.duplicate=refusal(()=>F.freezeCohort({schemaVersion:1,feed:src.feed,signals:duplicate},{now:cut(start),recordProtocol:true}));
 const late=F.freezeCohort({schemaVersion:1,feed:src.feed,signals:src.signals},{now:cut(start+1),recordProtocol:true});
 const la=A.auditForwardRules(F.evaluateForward(late,final,{now:cut(end)}));
 g.lateEligibility=la.groups[0].windows.map(w=>w.preregistered.eligibleCount);
 assert.deepEqual(g.lateEligibility,[0,0,0,0]);assert.equal(hash(stateFile),stable);cfg.guards=g;
 // 60 actual target dates x four horizon lengths. Keep co-observation counts and maturity distinct.
 cfg.maturity={};cfg.currentAsOf={};
 const last=mk(end,end-119);
 for(const h of refs){
  let observed=0,positive=0,flat=0,sum=0,late=0,unavailable=0;
  for(let t=end-59;t<=end;t++){
   const i=t-h,cohort=chain.cohorts.get(i).cohort;
   const m=mk(t,i);const day=F.evaluateForward(cohort,m,{now:cut(t)});
   for(const s of day.records){
    const w=s.windows.find(w=>w.tradingDays===h);assert.equal(w.status,'observed');assert.equal(w.targetDate,dates[t]);
    assert(Math.abs(w.priceReturnPct-expected(s,h,i))<1e-8);sum+=w.priceReturnPct;
    positive+=Number(w.priceReturnPct>0);flat+=Number(w.priceReturnPct===0);observed++;
   }
  }
  cfg.maturity[h]={fromSignal:dates[end-59-h],toSignal:dates[end-h],fromTarget:dates[end-59],toTarget:dates[end],observed,positive,flat,nonPositive:observed-positive,meanPct:+(sum/observed).toFixed(6)};
 }
 const snapshots=[];
 for(let i=end-59;i<=end;i++){
  const cohort=chain.cohorts.get(i).cohort;
  const folder=path.join(dataDir,'daily-'+i);fs.mkdirSync(folder);const f=path.join(folder,'state.json');snapshots.push(f);
  const now=cut(end);T.runOnce({stateFile:f,cohort,market:last,now});
  const r=T.readSnapshot(f).report;
  for(const s of r.records)for(const w of s.windows){
   const h=w.tradingDays,dest=cfg.currentAsOf[h]??={};dest[w.status]=(dest[w.status]??0)+1;
   if(i+h>end){assert.equal(w.status,'calendar-incomplete');assert.equal(w.priceReturnPct,null);}
   else{assert.equal(w.status,'observed');assert(Math.abs(w.priceReturnPct-expected(s,h,i))<1e-8);}
  }
 }
 const rollFolder=path.join(dataDir,'rollup');fs.mkdirSync(rollFolder);const roll=path.join(rollFolder,'summary.json');const publish=()=>R.publishRollup({snapshots,stateFile:roll});
 const res=publish();assert.equal(res.totalArchivedSignals,1440);assert.equal(res.signals,500);assert(!publish().changed);
 const rollState=T.readSnapshot(roll);cfg.summary={...res,nativeProjectionObserved:rollState.audit.groups[0].windows.map(x=>x.observedCount)};
 const future=[...req('./config/research-calendar-2026.json').sessions,...req('./config/research-calendar-2027.json').sessions].filter(s=>s.open&&s.date>dates[end]).map(s=>s.date);
 const extended={...last,calendar:dates.concat(future)};const native=F.evaluateForward(chain.cohorts.get(end).cohort,extended,{now:Date.now()});
 assert(native.records[0].windows.every(w=>w.status==='pending'&&w.priceReturnPct===null));
 cfg.appendedCalendarReadOnly=native.records[0].windows;
 cfg.cohortFingerprint=src.fingerprint;cfg.snapshotSHA=stable;
}finally{fs.rmSync(dataDir,{recursive:true,force:true});}
result.mechanics=cfg;
fs.writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n');
console.log(result.forecast.afterArrival,cfg.maturity,cfg.currentAsOf,cfg.summary);
