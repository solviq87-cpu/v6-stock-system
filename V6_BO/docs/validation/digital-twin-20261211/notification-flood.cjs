'use strict';
// DTL original62: the real shared queue, explicit synthetic sink and virtual time.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const ROOT=path.resolve(__dirname,'../../../..'),HERE=__dirname;
const {createQueue}=require(path.join(ROOT,'V6_BO/feishuq'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),digest=x=>sha(JSON.stringify(x));
const START=Date.parse('2026-11-30T10:00:00+08:00');
const PROTOCOL={version:'dtl62-shared-queue-flood-v1',ordinaryMessages:5000,virtualStart:START,
 unchangedOriginalDefaults:{maxQ:200,minGap:1200,retry:2,guardMs:25000},
 transport:'in-memory synthetic callback sink; never an HTTP client or recipient',
 expiry:'explicit experimental beforeSend hook in hung case only; not a certification of production expiry policy',
 cases:[{id:'one-risk',riskMessages:1},{id:'twenty-risk',riskMessages:20},{id:'duplicate-payload',riskMessages:1,duplicatePayload:true},
 {id:'hung-active-expired-risk',riskMessages:1,hungActive:true,riskTtlMs:10000},{id:'rate-limited-active',riskMessages:1,rejectActiveAttempts:2}],
 randomSeed:'not-applicable; fixed deterministic inputs',maxVirtualTimerSteps:20000};
function runCase(spec){
 let now=START,sequence=0,maxQueued=0,steps=0;
 const timers=new Map(),receipts=[],calls=[],submitted=[],callbackCounts=new Map(),guardMessages=[];
 const later=(fn,ms)=>{assert.ok(Number.isFinite(ms)&&ms>=0);const id=++sequence;timers.set(id,{at:now+ms,fn});return id;};
 const attempts=new Map();
 const queue=createQueue((text,done)=>{
  calls.push({text,at:now,priority:text.startsWith('SIM:P0:')?'P0':'P2'});
  const n=(attempts.get(text)||0)+1;attempts.set(text,n);
  if(spec.hungActive&&text==='SIM:P2:000000')return;
  if(spec.rejectActiveAttempts&&text==='SIM:P2:000000'&&n<=spec.rejectActiveAttempts){done(false,'too many request');return;}
  done(true,'simulated sink accepted');
 },{now:()=>now,sleep:(ms,fn)=>later(fn,ms),setTimer:(fn,ms)=>later(fn,ms),clearTimer:id=>timers.delete(id)});
 function send(id,text,priority){
  submitted.push({id,text,priority});
  const options={priority};
  if(spec.riskTtlMs&&priority==='P0')options.beforeSend=()=>now<START+spec.riskTtlMs?{ok:true}:{ok:false,why:'实验有效期已过，未发送'};
  queue.send(text,(ok,info)=>{callbackCounts.set(id,(callbackCounts.get(id)||0)+1);receipts.push({id,text,ok,info,at:now});if(/超时/.test(info))guardMessages.push(info);},options);
  maxQueued=Math.max(maxQueued,queue.size);
 }
 for(let i=0;i<PROTOCOL.ordinaryMessages;i++)send('ordinary-'+i,spec.duplicatePayload?'SIM:DUPLICATE':'SIM:P2:'+String(i).padStart(6,'0'),'P2');
 for(let i=0;i<spec.riskMessages;i++)send('risk-'+i,'SIM:P0:RISK'+String(i).padStart(3,'0'),'P0');
 const afterBurst=queue.stats();
 while(timers.size){assert.ok(steps++<PROTOCOL.maxVirtualTimerSteps,'bounded virtual clock did not settle');const [id,next]=[...timers].sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];timers.delete(id);assert.ok(next.at>=now);now=next.at;next.fn();maxQueued=Math.max(maxQueued,queue.size);}
 const final=queue.stats(),riskCalls=calls.filter(r=>r.priority==='P0'),ordinaryCalls=calls.filter(r=>r.priority==='P2');
 const gaps=calls.slice(1).map((r,i)=>r.at-calls[i].at),riskReceipts=receipts.filter(r=>r.id.startsWith('risk-'));
 assert.equal(receipts.length,submitted.length);assert.equal(callbackCounts.size,submitted.length);assert.ok([...callbackCounts.values()].every(n=>n===1));
 assert.equal(final.queued,0);assert.equal(final.running,false);assert.equal(final.callbackErrors,0);assert.ok(maxQueued<=200);
 assert.ok(gaps.every(g=>g>=1200),'actual attempted starts violated the original default interval');
 if(spec.hungActive){assert.equal(final.guarded,1);assert.equal(riskCalls.length,0);assert.ok(riskReceipts.every(r=>r.ok===false));}
 else{assert.equal(riskCalls.length,spec.riskMessages);assert.ok(riskReceipts.every(r=>r.ok===true));}
 if(spec.rejectActiveAttempts)assert.equal(final.retried,spec.rejectActiveAttempts);
 if(riskCalls.length){const start=calls.indexOf(riskCalls[0]);assert.ok(calls.slice(start,start+spec.riskMessages).every(r=>r.priority==='P0'));}
 return {case:spec,state:'completed-synthetic-queue-experiment',inputFingerprint:digest(submitted),submitted:submitted.length,
  maxQueued,afterBurst,final,sinkAttempts:calls.length,ordinarySinkAttempts:ordinaryCalls.length,riskSinkAttempts:riskCalls.length,
  successfulSyntheticCallbacks:receipts.filter(r=>r.ok===true).length,rejectedOrUnknownCallbacks:receipts.filter(r=>r.ok!==true).length,
  callbackCount:receipts.length,callbacksExactlyOnce:true,minimumAttemptGapVirtualMs:gaps.length?Math.min(...gaps):null,
  firstRiskAttemptDelayVirtualMs:riskCalls[0]?riskCalls[0].at-START:null,riskCallbackDelayVirtualMs:riskReceipts.map(r=>r.at-START),
  riskReceipts,guardMessages,uniqueTransportPayloads:new Set(calls.map(c=>c.text)).size,
  elapsedVirtualMs:now-START,timerSteps:steps,attempts:calls,attemptProjectionSha256:digest(calls),receiptProjectionSha256:digest(receipts),
  externalDeliveryConfirmed:false,canNotify:false,canTrade:false};
}
if(require.main===module){
 assert.equal(process.argv[2],'--run-id','explicit --run-id is required');assert.equal(process.argv.length,4);
 const runId=process.argv[3];assert.match(runId,/^[a-zA-Z0-9][a-zA-Z0-9-]{0,39}$/);
 const output=path.join(HERE,'notification-flood-'+runId+'.json');assert.equal(fs.existsSync(output),false,'existing evidence cannot be overwritten');
 const startedAt=new Date().toISOString();const records=PROTOCOL.cases.map(runCase);
 const body={schemaVersion:'dtl62-notification-flood-v1',originalItems:[62,70,75,76],runId,
 classification:'synthetic-queue-only-virtual-time-not-real-delivery',protocol:PROTOCOL,records,
 sourceFiles:['V6_BO/feishuq.js','V6_BO/src/core/runtime-trace.js'].map(p=>({path:p,sha256:sha(fs.readFileSync(path.join(ROOT,p)))})),
 driverSha256:sha(fs.readFileSync(__filename)),startedAt,finishedAt:new Date().toISOString(),environment:{node:process.version,platform:process.platform,arch:process.arch},
 limitations:['priority cannot preempt an active slot or its original bounded retries','expiry case supplies a synthetic beforeSend hook, not the production policy','the shared queue is not the complete producer deduplication or end-to-end notification system','virtual milliseconds are modeled queue time, not measured network/device latency'],
 canNotify:false,canTrade:false,externalDeliveryConfirmed:false,productionChanged:false};
 fs.writeFileSync(output,JSON.stringify({...body,resultFingerprint:digest(body)},null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({runId,cases:records.length,resultFingerprint:digest(body),summary:records.map(r=>({id:r.case.id,submitted:r.submitted,dropped:r.final.dropped,sinkAttempts:r.sinkAttempts,riskSinkAttempts:r.riskSinkAttempts,riskDelayVirtualMs:r.firstRiskAttemptDelayVirtualMs,guarded:r.final.guarded,retried:r.final.retried}))}));
}
module.exports={runCase,PROTOCOL};
