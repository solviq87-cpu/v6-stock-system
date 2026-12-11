'use strict';
// Original63/24, one seven-pass synthetic transport group. No source replacement.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const R=path.resolve(__dirname,'../../../..'),P=process.env.DTL_SOURCE_CYCLE_PRIVATE;
if(!P||!path.isAbsolute(P)||(fs.statSync(P).mode&0o777)!==0o700)throw Error('DTL_PRIVATE_ROOT_REQUIRED');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),ns=()=>process.hrtime.bigint().toString();
const save=(n,v)=>fs.writeFileSync(path.join(P,n),Buffer.isBuffer(v)||typeof v==='string'?v:JSON.stringify(v,null,2)+'\n',{flag:'wx',mode:0o600});
const {createMarketFailover}=require(path.join(R,'V6_BO/src/core/market-failover.js'));
const {createMarketRequestGovernor}=require(path.join(R,'V6_BO/src/core/market-request-governor.js'));
const E=require(path.join(R,'V6_BO/src/core/market-data-evidence.js'));
const dataDir=path.join(P,'data');fs.mkdirSync(dataDir,{mode:0o700});
const TICK=Date.parse('2025-02-10T16:00:00+08:00');let at=TICK,phase=-1,behavior={};
const classification='synthetic-injected-response-original-consumer-method-validation-not-provider-data-or-permission';
const sources=[{id:'main',provider:'dtl-synthetic-main',datasetId:'dtl-source-cycle-main-v1',url:'https://push2his.eastmoney.com/api/qt/stock/kline/get'},
 {id:'backup',provider:'dtl-synthetic-backup',datasetId:'dtl-source-cycle-backup-v1',url:'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get'}].map(s=>({...s,evidenceRoot:path.join(dataDir,s.id+'.evidence')}));
const payload=s=>({source:'imported',fixtureDeclaration:{classification,realMarketData:false,realVendorResponse:false,productionReuseAllowed:false},provider:s.provider,datasetId:s.datasetId,asOf:'2025-02-10',observedAt:TICK-1000,
 priceAdjustment:{mode:'unadjusted',provider:s.provider},factorVersion:'dtl-synthetic-raw-v1',volumeUnit:'shares',amountUnit:'CNY',amountBasis:'actual-unadjusted-turnover',
 stocks:[{symbol:'600000',bars:Array.from({length:41},(_,i)=>({date:new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10),open:10,high:11,low:9,close:10,volume:1000,amount:10000,suspended:false}))}]});
const bodies=Object.fromEntries(sources.map(s=>[s.id,Buffer.from(JSON.stringify(payload(s),null,2))]));
for(const s of sources)save('synthetic-'+s.id+'.raw',bodies[s.id]);
save('SYNTHETIC_SOURCE_DECLARATION.json',{classification,source:'human-constructed-method-fixture',realMarketData:false,realVendorResponse:false,vendorPermissionCertified:false,earlierTencent120Reused:false,nativeBarFirstKnowledgeClaim:false,scope:'two private provider identities; one synthetic code; 41 natural-calendar rows, not an A-share trading calendar certificate',routeMeaning:'Eastmoney/Tencent URLs are only original governor family classification inputs; injected fetch performs no DNS/socket/HTTP',receiptMeaning:'all original importer archives here contain constructed bytes and synthetic original-now clocks; must never be imported into production/history research as vendor evidence',virtualNowInterfaceOnly:true,ambientOrOsClockChanged:false});
const calls=[],events=[],alignments=[];
function transport(url,options){
 const s=sources.find(s=>s.url===url);if(!s)throw Error('DTL_UNDECLARED_TRANSPORT_ROUTE');
 const kind=behavior[s.id],call={phase,id:s.id,kind,startedNs:ns(),virtualAt:at,signalProvided:options.signal instanceof AbortSignal};calls.push(call);
 if(kind==='timeout')return new Promise((resolve,reject)=>{
  const aborted=()=>{call.endedNs=ns();call.abortObserved=options.signal.aborted;call.abortReason=options.signal.reason?.name??null;events.push({event:'original-signal-abort',phase,id:s.id,atNs:call.endedNs,virtualAt:at,reason:call.abortReason});reject(options.signal.reason||Object.assign(Error('original signal aborted'),{name:'AbortError'}));};
  if(options.signal.aborted)aborted();else options.signal.addEventListener('abort',aborted,{once:true});
 });
 let raw=bodies[s.id],status=200;
 if(kind==='503')status=503;
 else if(kind==='429')status=429;
 else if(kind==='bad-json')raw=Buffer.from('{DTL intentionally invalid JSON');
 else if(kind==='wrong-provider')raw=Buffer.from(JSON.stringify({...payload(s),provider:'dtl-deliberately-wrong-provider'}));
 else if(kind!=='good')throw Error('DTL_UNDECLARED_RESPONSE_KIND');
 call.endedNs=ns();call.status=status;call.responseBytes=raw.length;call.rawSha256=sha(raw);
 save('response-'+phase+'-'+s.id+'.raw',raw);
 return Promise.resolve({status,ok:status===200,url,redirected:false,headers:{get:key=>({'content-type':'application/json','content-length':String(raw.length)}[key.toLowerCase()]??null)},body:(async function*(){yield raw;})()});
}
const governor=createMarketRequestGovernor({now:()=>at,stateFile:path.join(P,'cooldown-state','cooldown.json')});
const service=createMarketFailover({sources,directory:dataDir,fetchImpl:transport,requestGovernor:governor,retries:0,clock:()=>at});
function cacheState(){return Object.fromEntries(sources.map(s=>{const file=path.join(dataDir,s.id+'.json');if(!fs.existsSync(file))return [s.id,null];const b=fs.readFileSync(file),st=fs.lstatSync(file);return [s.id,{sha256:sha(b),bytes:b.length,inode:st.ino,mode:st.mode&0o777,mtimeMs:st.mtimeMs}];}));}
function archiveState(){return Object.fromEntries(sources.map(s=>{
 if(!fs.existsSync(s.evidenceRoot))return [s.id,{events:[],asOf:{status:'not-created'}}];
 const list=E.readReceipts(s.evidenceRoot,{provider:s.provider,datasetId:s.datasetId,verifyRaw:true});
 const read=E.readMarketDataAsOf({root:s.evidenceRoot,provider:s.provider,datasetId:s.datasetId,decisionAt:at});
 return [s.id,{events:list.map(e=>({hash:e.hash,seq:e.seq,recordedAt:e.recordedAt,status:e.data.status,dataVersion:e.data.dataVersion,rawEvidence:e.data.rawEvidence,receivedAt:e.data.receivedAt,availableAt:e.data.availableAt,firstKnownAt:e.data.firstKnownAt,provider:e.data.provider,datasetId:e.data.datasetId})),asOf:{status:read.status,archiveHash:read.archiveHash??null,receivedAt:read.receivedAt??null,availableAt:read.availableAt??null,dataVersion:read.dataVersion??null,canTrade:read.canTrade??null,researchOnly:read.researchOnly??null}}];
}));}
function governance(){return Object.fromEntries(sources.map(s=>[s.id,{state:governor.state(s.url),measure:((m)=>({submitted:m.submitted,dispatched:m.dispatched,rejectedBeforeStart:m.rejectedBeforeStart,cooldownRejected:m.cooldownRejected,unobservedDispatches:m.unobservedDispatches,businessSuccessObserved:m.businessSuccessObserved}))(governor.measure(s.url))}]))}
function demand(ok,reason){if(!ok)throw Object.assign(Error('DTL_'+reason),{code:'DTL_CONTROL_DIFFERENCE'});}
const result={schemaVersion:1,classification,nodeVersion:process.version,groupCount:1,realMarketSamples:0,sourceClock:TICK,defaultTimeoutMs:12000,phases:[],calls,signalEvents:events,mtimeAlignments:alignments,inputIdentity:sources.map(s=>({id:s.id,provider:s.provider,datasetId:s.datasetId,rawSha256:sha(bodies[s.id]),bytes:bodies[s.id].length,bars:41})),startedAt:new Date().toISOString(),sourceClockOnlyNotAmbient:true,newVendorCalls:0,newStrategyOrPaperRuns:0,productionOperations:0,realNotifications:0,realAccountOperations:0,newFees:0};
let currentStage='before-first-pass';const keepAlive=setInterval(()=>{},1000);
async function pass(id,name,kinds,expectedMode,alignId=null){
 phase=id;behavior=kinds;currentStage=name;const start=ns(),beforeCalls=calls.length,before=cacheState(),beforeGovernance=governance(),beforeAt=at;
 const r=await service.sync();save('phase-'+id+'-original-result.private.json',r);
 if(alignId){
  const file=path.join(dataDir,alignId+'.json');demand(fs.existsSync(file),'SEED_FILE_MISSING');demand(!alignments.some(x=>x.id===alignId),'MTIME_ALIGN_ONLY_ONCE');fs.utimesSync(file,at/1000,at/1000);alignments.push({id:alignId,phase,alignedOnceToSyntheticClock:at,reason:'original cache age uses local mtime; align each newly seeded synthetic file exactly once, never touch failed/recovery cache'});
 }
 const after=cacheState(),archives=archiveState(),status=service.status();
 const p={id,name,startedNs:start,endedNs:ns(),virtualAtBefore:beforeAt,virtualAtAfter:at,response:{mode:r.mode,sourceId:r.sourceId??null,provider:r.provider??null,datasetId:r.datasetId??null,updated:r.updated,stale:r.stale,canTrade:r.canTrade,verifiedLive:r.verifiedLive,cacheAgeMs:r.cacheAgeMs??null,cacheAgeBasis:r.cacheAgeBasis??null,archiveEvidence:r.archiveEvidence??null,attempts:r.attempts},injectedCalls:calls.slice(beforeCalls).map(x=>({...x})),cacheBefore:before,cacheAfter:after,archives,governorBefore:beforeGovernance,governorAfter:governance(),status:{mode:status.mode,running:status.running,currentLiveCertified:status.currentLiveCertified,dataNotInStatus:status.data===undefined},expectedMode};result.phases.push(p);
 demand(r.mode===expectedMode,'PHASE_'+id+'_MODE_'+r.mode);demand(r.canTrade===false&&r.verifiedLive===false,'RESEARCH_AUTHORITY');demand(status.running===false&&status.data===undefined,'STATUS_BOUNDARY');
 if(id>=2&&id<=5)demand(JSON.stringify(before)===JSON.stringify(after),'FAILURE_CHANGED_CACHE');
 if(id===2){demand(p.injectedCalls.length===2&&p.injectedCalls.every(c=>c.kind==='timeout'&&c.abortObserved===true&&c.abortReason==='TimeoutError'),'ORIGINAL_TIMEOUT_NOT_OBSERVED');demand(p.virtualAtBefore===p.virtualAtAfter,'TIMEOUT_USED_VIRTUAL_ADVANCE');}
 if(id===3)demand(p.injectedCalls.length===2&&p.response.attempts.every(a=>a.status==='restricted'&&a.httpStatus===429),'DUAL_RESTRICTIONS_NOT_OBSERVED');
 if(id===4)demand(p.injectedCalls.length===0&&p.response.attempts.every(a=>a.status==='restricted'),'COOLDOWN_ALLOWED_TRANSPORT');
 if(id===5)demand(p.injectedCalls.length===2&&sources.every(s=>p.archives[s.id].events.at(-1).status==='quarantined'),'INVALID_BYTES_NOT_QUARANTINED');
 return p;
}
async function main(){
 await pass(0,'primary-seed',{main:'good',backup:'good'},'primary','main');at+=1000;
 await pass(1,'backup-seed-after-primary-503',{main:'503',backup:'good'},'fallback','backup');at+=1000;
 await pass(2,'both-original-12s-timeouts',{main:'timeout',backup:'timeout'},'cached-degraded');at+=1000;
 const restricted=await pass(3,'both-supplier-429',{main:'429',backup:'429'},'cached-degraded');at+=1000;
 await pass(4,'both-cooldowns-block-transport',{main:'good',backup:'good'},'cached-degraded');
 const resume=Math.max(...sources.map(s=>restricted.governorAfter[s.id].state.cooldownUntil));demand(resume>=at,'EXPECTED_FUTURE_COOLDOWN');at=resume;
 await pass(5,'expired-cooldown-but-both-invalid-bytes',{main:'bad-json',backup:'wrong-provider'},'cached-degraded');at+=1000;
 await pass(6,'valid-primary-recovery',{main:'good',backup:'good'},'primary');
 const first=result.phases[0].archives.main.events.find(e=>e.status==='admitted'),last=result.phases[6].archives.main.events.at(-1);
 demand(first.firstKnownAt===last.firstKnownAt&&last.receivedAt>=first.receivedAt,'RECOVERY_CHANGED_FIRST_KNOWLEDGE');
 demand(sources.every(s=>governor.state(s.url).active===0&&governor.state(s.url).queued===0),'UNRELEASED_RESERVATION');
 const prior=E.readMarketDataAsOf({root:sources[0].evidenceRoot,provider:sources[0].provider,datasetId:sources[0].datasetId,decisionAt:TICK-1});demand(prior.status==='unavailable-at-decision','FUTURE_RECEIPT_VISIBLE_BEFORE_GROUP');
 result.firstKnowledgePreserved={original:first.firstKnownAt,recovered:last.firstKnownAt,recoveryReceipt:last.receivedAt,decisionBeforeGroupStatus:prior.status};
 result.state='passed-limited-original-source-failure-cycle';
}
main().catch(e=>{result.state='failed-or-precondition-preserved';result.error={stage:currentStage,name:e.name,code:e.code??null,message:e.message?.startsWith('DTL_')?e.message:'original exception retained privately'};save('error.private.json',{name:e.name,code:e.code,message:e.message,stack:e.stack});process.exitCode=1;}).finally(()=>{
 clearInterval(keepAlive);result.finishedAt=new Date().toISOString();result.finishedNs=ns();
 result.moduleSources=Object.keys(require.cache).filter(p=>p.startsWith(path.join(R,'V6_BO'))&&p!==__filename).map(p=>({path:path.relative(R,p),sha256:sha(fs.readFileSync(p)),bytes:fs.statSync(p).size})).sort((a,b)=>a.path.localeCompare(b.path));
 save('complete-transport-trace.private.json',calls);console.log(JSON.stringify(result));
});
