'use strict';
// Private, disposable capacity exercise for SYS16. No HTTP, external feed, broker or online clock changes.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const from=k=>require(path.resolve('src/core/'+k+'.js'));
const track=from('forward-tracking-store'),{freezeCohort}=from('forward-signal-observer'),{createCloudRecordsCasStore,digest}=from('cloud-records-cas-store');
const report={sha:process.env.AUDIT_SHA,node:process.version,utc:new Date().toISOString(),scope:'isolated synthetic stress only, not history, actual user data or formal evidence of prospective outcomes',files:{},storage:[],cloud:[],negative:{}};
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
for(const file of ['src/core/forward-tracking-store.js','src/core/forward-signal-observer.js','src/core/forward-rule-audit.js','src/core/cloud-records-cas-store.js','config/research-calendar-2026.json'])report.files[file]=hash(fs.readFileSync(file));
const days=require(path.resolve('config/research-calendar-2026.json')).sessions.filter(s=>s.open&&s.date<='2026-12-25').map(s=>s.date);
const stamp=d=>Date.parse(d+'T16:00:00+08:00');
const root=process.argv.length===3?process.argv[2]:fs.mkdtempSync(path.join(os.tmpdir(),'history-bench-'));
const target=path.join(root,'forward','current.json'),dir=path.join(root,'forward','forward-tracking-history'),cr=path.join(root,'cas');
const restarted=process.argv.length===3;
if(!restarted)fs.mkdirSync(cr,{mode:0o700});
const cas=createCloudRecordsCasStore(cr);
const feed={source:'imported',provider:'offline-unit-test-not-certified',datasetId:'isolated-SYS16-never-for-trading',priceBasis:'unadjusted'};
const cohort=freezeCohort({schemaVersion:1,feed,signals:[{signalId:'audit-forward-1',symbol:'600001',system:'research',cohort:'isolated-test',provenance:'synthetic-capacity-exercise',signalDate:days[0],signalAt:stamp(days[0]),baselineClose:10}]},{now:stamp(days[0])+100});
const bar=(date,i)=>({date,close:(1000+(i%50))/100,volume:1000+i,suspended:false});
const input=(n,ticker='600001')=>({schemaVersion:1,feed,asOf:days[n],observedAt:stamp(days[n]),calendar:days,stocks:[{symbol:ticker,corporateActions:[],bars:days.slice(0,n+1).map(bar)}]});
const save=n=>track.runOnce({cohort,market:input(n),stateFile:target,now:stamp(days[n])+1000});
const error=(what,f)=>{
 try{f();return null;}catch(e){return report.negative[what]=String(e.code||e.message).split(root).join('[temp]').slice(0,110);}
};
const fullRead=()=>{
 const names=fs.readdirSync(dir).filter(v=>v.endsWith('.json')).sort();
 const fields=names.map((name,i)=>{
  const r=track.readSnapshot(path.join(dir,name));assert.equal(r.revision,i+1);assert.equal(r.report.asOf,days[i+1]);
  assert.equal(r.report.records.length,1);assert.equal(r.report.records[0].signalId,'audit-forward-1');assert.equal(r.report.canTrade,false);
  return r.integrity;
 });
 const last=track.readSnapshot(target);assert.equal(last.integrity,fields.at(-1));
 return {n:names.length,tip:last.integrity,full:digest(fields),at:last.report.asOf};
};
const q=ms=>{const s=[...ms].sort((a,b)=>a-b),p=t=>s[Math.ceil(s.length*t)-1];return {n:ms.length,p50:p(.5),p95:p(.95),p99:p(.99),maximum:s.at(-1),raw:ms};};
function time(f,n=21){const ts=[];for(let i=0;i<n;i++){const b=performance.now();f();ts.push(+(performance.now()-b).toFixed(4));}return q(ts);}
function tree(p){const names=fs.readdirSync(p,{recursive:true}).map(x=>path.join(p,x)).filter(x=>fs.statSync(x).isFile());return {n:names.length,bytes:names.reduce((s,v)=>s+fs.statSync(v).size,0)};}
const ledger=(revision=0)=>({name:'v6.app.state',title:'隔离负载样本',content:JSON.stringify({revision,cash:100000-revision,positions:[],orders:[],risk:{},picks:{}}),author:'V6'});
const change=n=>({expectedRevision:n-1,requestId:'history_bench_'+String(n).padStart(4,'0'),record:ledger(n-1)});
const read=()=>{const a=cas.read();return {revision:a.revision,proof:a.proof,events:a.events,status:a.status,offlineOnly:a.offlineOnly};};
if(restarted){
 const final=fullRead(),tail=read(),dupe=cas.upsert(change(tail.revision)),again=save(final.n);
 assert.equal(dupe.reused,true);assert.equal(again.changed,false);assert.deepEqual(read(),tail);assert.deepEqual(fullRead(),final);
 console.log(JSON.stringify({final,tail}));
}else{
 try{
  const records=[ledger()];cas.bootstrap({records,expectedSourceHash:digest({records}),operatorApproved:true,requestId:'test_bootstrap_0001'});
  const steps=new Set([1,5,20,60,120,days.length-1]),writes=[],casWrites=[];
  for(let n=1;n<days.length;n++){
   let start=performance.now();const a=save(n);writes.push(+(performance.now()-start).toFixed(3));assert.equal(a.revision,n);assert(a.changed);
   if(n>1){start=performance.now();assert.equal(cas.upsert(change(n)).appliedRevision,n);casWrites.push(+(performance.now()-start).toFixed(3));}
   if(steps.has(n)){
    const state=fullRead();assert.equal(state.n,n);
    const res={n,tree:tree(dir),tail:state,current:time(()=>assert.equal(track.readSnapshot(target).revision,n),41),verifyAll:time(()=>assert.deepEqual(fullRead(),state),11),idempotent:time(()=>assert.equal(save(n).changed,false),21)};
    report.storage.push(res);
    const proof=read();assert.equal(proof.revision,n);assert(proof.offlineOnly);report.cloud.push({n,tree:tree(cr),state:proof,full:time(()=>assert.deepEqual(read(),proof),41)});
   }
  }
  report.writes=q(writes);report.cloudWrites=q(casWrites);
  const rev=days.length-1;
  assert(error('olderTracking',()=>save(rev-1)));
  assert.equal(error('olderCas',()=>cas.upsert({...change(rev),requestId:'stale_test_0021'})),'REVISION_CONFLICT');
  const holds=track.withForwardPublication(target,()=>{
   const sb=spawnSync(process.execPath,['-e',`const a=require('./src/core/forward-tracking-store');try{a.withForwardPublication(process.argv[1],()=>{});process.exit(10);}catch(e){process.stdout.write(JSON.stringify({code:e.lockCode,denied:/追踪归档锁未取得/.test(e.message)}));}`,target],{encoding:'utf8',timeout:10000});
   assert.equal(sb.status,0);const blocked=JSON.parse(sb.stdout);assert(blocked.denied);return blocked;
  });
  report.negative.busy=holds;
  const old=path.join(dir,fs.readdirSync(dir).sort()[1]);const raw=fs.readFileSync(old);
  try{fs.writeFileSync(old,raw.subarray(0,raw.length-2));assert(error('brokenHistory',fullRead));report.negative.currentWhenOldBroken=track.readSnapshot(target).revision;}
  finally{fs.writeFileSync(old,raw);}
  const restart=spawnSync(process.execPath,[__filename,root],{timeout:30000,encoding:'utf8'});
  assert.equal(restart.status,0,restart.stderr);report.restart=JSON.parse(restart.stdout);
  assert.deepEqual(report.restart.final,report.storage.at(-1).tail);
  assert.deepEqual(report.restart.tail,report.cloud.at(-1).state);
  report.resources={rss:process.memoryUsage().rss,cpu:process.cpuUsage(),maxRSS:process.resourceUsage().maxRSS};
  report.ended=new Date().toISOString();console.log(JSON.stringify(report,null,1));
 }finally{fs.rmSync(root,{recursive:true,force:true});}
}
