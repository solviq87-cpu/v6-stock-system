'use strict';
// Existing repository's own test data builders only, not a live or archived market record.
// No server, transport, account file or notification integration is imported here.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{createRequire}=require('node:module'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const file=path.resolve('tests/paper-plan-observer.test.js'),store=path.resolve('src/core/paper-plan-observation-store.js');
const fixture=fs.readFileSync(file,'utf8');const end=fixture.indexOf('function fullSamples(');assert.ok(end>0&&end<9000);
const hash=raw=>crypto.createHash('sha256').update(raw).digest('hex');
const {observed,day,stamp}=new Function('require',fixture.slice(0,end)+'return {observed,day:exitDay,stamp};')(createRequire(file));
const {createPaperPlanObservationStore}=require(store);
const result={sha:process.env.AUDIT_SHA,utc:new Date().toISOString(),node:process.version,fixture:hash(fixture),store:hash(fs.readFileSync(store)),scope:'temporary controlled storage fault, isolated synthetic paper-plan observations from existing repository test builder, zero notifications and no account file',samples:[]};
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'plan-log-test-'));
const forced=stamp(day,'09:40:00');
const make=(root,obj)=>createPaperPlanObservationStore({root,clock:()=>obj.t,canWrite:()=>true});
const ids=r=>r.alerts.map(x=>x.id);
function summary(d){return{n:d.records?.length??null,ids:ids(d),status:d.status,revision:d.revision};}
const quant=xs=>{const v=xs.slice().sort((a,b)=>a-b);return {n:xs.length,p50:v[Math.ceil(xs.length*.5)-1],p95:v[Math.ceil(xs.length*.95)-1],p99:v[Math.ceil(xs.length*.99)-1],maximum:v.at(-1),raw:xs};};
async function run(){
 try{
  const root=path.join(dir,'original'),now={t:forced},instance=make(root,now),last=path.join(root,day,'manifest.json');
  const batch=(t,price=9.3)=>({...observed({now:t,price}),now:t});
  const times=[];
  for(let n=1;n<=320;n++){
   now.t=forced+15000*(n-1);const input=batch(now.t),start=performance.now(),saved=await instance.append(input);
   times.push(+(performance.now()-start).toFixed(4));
   assert.equal(saved.added,1);assert.equal(saved.alerts.length,n===1?1:0);
   if([1,32,128,320].includes(n)){
    const latency=[];let data;
    for(let i=0;i<11;i++){
     const start=performance.now();data=await instance.read({day});latency.push(+(performance.now()-start).toFixed(3));assert.equal(data.records.length,n);
     assert.equal(data.alerts.length,1);
    }
    const rec=JSON.parse(fs.readFileSync(last,'utf8'));assert.equal(rec.recordCount,n);assert.equal(rec.revision,n);
    const base=path.dirname(last);
    result.samples.push({n,manifest:hash(fs.readFileSync(last)),head:rec.head.fingerprint,alerts:rec.alertIds.length,bytes:fs.readdirSync(base).reduce((s,f)=>s+fs.statSync(path.join(base,f)).size,0),read:quant(latency),tail:summary(data)});
   }
  }
  result.writes=quant(times);const store2=make(root,now);
  const restored=await store2.read({day});assert.equal(restored.records.length,320);
  assert.deepEqual(await store2.append(batch(now.t)),{added:0,duplicate:1,alerts:[]});
  const base=path.dirname(last),manifest=JSON.parse(fs.readFileSync(last,'utf8'));
  const newT=now.t+15000;now.t=newT;
  const cases={};for(const [label,which] of [['control',null],['missingOldest',fs.readdirSync(base).find(x=>x.startsWith('00000001-'))],['missingHead',manifest.head.file],['missingManifest','manifest.json']]){
   const copy=path.join(dir,label);fs.cpSync(root,copy,{recursive:true});
   if(which)fs.renameSync(path.join(copy,day,which),path.join(dir,'withheld-'+label));
   const current=make(copy,now);const state=cases[label]={};
   try{state.readBefore=summary(await current.read({day}));}catch(e){state.readError=e.message;}
   try{const r=await current.append(batch(newT));state.wrote=r.added;state.returnedIds=ids(r);state.alreadyRecorded=ids(r).filter(a=>ids(restored).includes(a));}
   catch(e){state.refused=e.message;}
   try{state.reopened=summary(await make(copy,now).read({day}));}catch(e){state.reopenError=e.message;}
   state.physicalBatches=fs.readdirSync(path.join(copy,day)).filter(x=>/^\d+-/.test(x)).length;
  }
  assert.equal(cases.control.reopened.n,321);assert.equal(cases.control.returnedIds.length,0);
  assert.ok(cases.missingHead.refused);assert.ok(cases.missingOldest.readError);
  result.faults=cases;
  const verified=await make(root,now).read({day});
  assert.deepEqual(verified,restored);result.restoration=summary(verified);
  result.finished=new Date().toISOString();
  process.stdout.write(JSON.stringify(result,null,1)+'\n');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
run().catch(e=>{console.error(e.stack);process.exitCode=1});
