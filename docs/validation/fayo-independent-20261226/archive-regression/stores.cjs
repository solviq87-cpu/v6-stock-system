'use strict';
// Offline contention and recovery. Synthetic inputs are never copied to a checkout.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{spawnSync,spawn}=require('node:child_process');
if(process.argv.length!==2&&!(['mixed','restart','locked'].includes(process.argv[2])&&process.argv.length===4))throw Error('no parameters allowed');
const root=process.argv[3]||fs.mkdtempSync(path.join(os.tmpdir(),'audit-io-')),load=s=>require(path.resolve('src/core',s+'.js'));
const R=load('research-workspace-store'),O=load('paper-order-store'),K=load('stock-observation-store'),S=load('forward-tracking-store'),F=load('forward-signal-observer');
const sr=path.join(root,'research'),ord=path.join(root,'orders'),quote=path.join(root,'obs'),stateFile=path.join(root,'track','state.json');
const digest=b=>crypto.createHash('sha256').update(JSON.stringify(b)).digest('hex');
const input=(kind,i)=>({index:i,fixture:'no transport',kind});
const write=(kind,i,locked)=>R.appendEvent(sr,'diagnostic',input(kind,i),{requestId:'audit_'+kind+'_'+String(i).padStart(5,'0'),beforeCommitLocked:locked});
const day=d=>Date.parse(d+'T16:00:00+08:00'),dates=['2026-11-02','2026-11-03','2026-11-04','2026-11-05','2026-11-06','2026-11-09','2026-11-10'];
const identity={provider:'isolated-example',priceBasis:'forward-adjusted'};
const order=id=>({orderId:'audit_'+String(id).padStart(6,'0'),symbol:'600000',side:'buy',quantity:200});
const fill=n=>({eventId:'test'+n,sequence:n,type:'fill',quantity:100,price:9+n});
const history=i=>({symbol:'600001',name:'隔离样本',source:'test-only',...identity,bars:[{date:'2026-11-02',open:10,high:18,low:9,close:10+i/100,volume:100+i}]});
const feed={source:'imported',provider:'offline-unit-test-not-certified',datasetId:'trace-test',priceBasis:'unadjusted'};
const frozen=F.freezeCohort({schemaVersion:1,feed,signals:[{signalId:'audit-trigger-1',symbol:'600001',system:'fourteen',cohort:'A',provenance:'offline-test-only',signalDate:dates[0],signalAt:day(dates[0]),baselineClose:10}]},{now:day(dates[0])+1000});
const market=n=>({schemaVersion:1,feed,asOf:dates[n],observedAt:day(dates[n]),calendar:dates,stocks:[{symbol:'600001',corporateActions:[],bars:dates.slice(0,n+1).map((date,i)=>({date,close:10+i,volume:100+i,suspended:false}))}]});
const save=n=>S.runOnce({cohort:frozen,market:market(n),stateFile,now:day(dates[n])+1000});
function reopen(){
 const rows=R.readEvents(sr),order1=O.createPaperOrderStore(ord).get(order(1).orderId),snap=S.readSnapshot(stateFile),stock=K.readObservedStock(quote,'600001',identity);
 return {history:rows.length,tail:rows.at(-1).hash,partialReplayed:order1.events.length,state:order1.state.status,average:order1.state.averageFillPrice,trackRev:snap.revision,windows:snap.report.records[0].windows.map(w=>w.status),obs:stock.revision,obsHash:stock.observations.at(-1).observationHash,obsView:digest(stock.stock),synthetic:true};
}
function time(f,count=31){
 const v=[];for(let i=0;i<count;i++){const t=performance.now();f();v.push(+(performance.now()-t).toFixed(3));}
 const ordered=v.slice().sort((a,b)=>a-b),p=x=>ordered[Math.ceil(x*v.length)-1];return{n:v.length,p50:p(.50),p95:p(.95),p99:p(.99),ms:v};
}
const spawnReader=mode=>spawnSync(process.execPath,[__filename,mode,root],{encoding:'utf8',timeout:15000});
function held(){
 const activity=()=>{const hit={};for(const [k,f]of Object.entries({read:()=>R.readEvents(sr).length,write:()=>write('second',1).sequence,
   order:()=>O.createPaperOrderStore(ord).get(order(1).orderId).events.length,observation:()=>K.readObservedStock(quote,'600001',identity).revision,snapshot:()=>S.readSnapshot(stateFile).revision})){
    const t=performance.now();try{hit[k]={value:f()};}catch(e){hit[k]={refused:true,kind:e.code||e.name,reason:e.message.split('/')[0].slice(0,100)};}
    hit[k].elapsedMs=+(performance.now()-t).toFixed(3);
   }return hit;};
 return activity();
}
function count(dir){
 const a=fs.readdirSync(dir,{recursive:true}).map(x=>path.join(dir,x)).filter(x=>fs.statSync(x).isFile());
 return{files:a.length,bytes:a.reduce((n,f)=>n+fs.statSync(f).size,0)};
}
function mixed(){
 let seen=0,refused=0,regressed=0;const errors={};let closed=0;
 const t=performance.now(),limit=t+1800;
 const timing={};const jobs={research:()=>{const x=R.readEvents(sr);if(seen>x.length)regressed++;seen=x.length;},order:()=>O.createPaperOrderStore(ord).get(order(1).orderId),observation:()=>K.readObservedStock(quote,'600001',identity),track:()=>S.readSnapshot(stateFile)};
 const samples={};for(const k in jobs)samples[k]=[];
 while(performance.now()<limit){
  for(const [k,action] of Object.entries(jobs)){
   const at=performance.now();try{action();samples[k].push(+(performance.now()-at).toFixed(3));}catch(e){refused++;const key=k+':'+(e.code||e.message.split('/')[0].slice(0,74));errors[key]=(errors[key]||0)+1;}
  }
  closed++;
 }
 for(const [k,a]of Object.entries(samples)){a.sort((a,b)=>a-b);const p=q=>a[Math.ceil(q*a.length)-1];timing[k]={n:a.length,p50:p(.5),p95:p(.95),p99:p(.99),max:a.at(-1)};}
 return {durationMs:+(performance.now()-t).toFixed(3),seen,refused,errors,regressed,closed,timing};
}
async function application(){
 const outcome={sha:process.env.AUDIT_SHA,node:process.version,utc:new Date().toISOString(),scope:'4 isolated stores, original APIs and actual filesystem. Synthetic non-account records.',trials:[]};
 const L=O.createPaperOrderStore(ord);let prev;
 for(let i=1;i<=128;i++){
   write('base',i);
   const a=order(i);L.create(a);L.append(a.orderId,fill(1));L.append(a.orderId,fill(1));
   const stock=K.retainStockObservation(quote,{stock:history(i),observedAt:Date.now()});
   assert.equal(stock.revision,i);
   if(i===1)save(1);if(i===32)save(3);if(i===128)save(5);
   if([1,32,128].includes(i)){
    const readback=reopen();
    const timings={
      research:time(()=>assert.equal(R.readEvents(sr).length,i)),
      paper:time(()=>assert.equal(L.get(order(1).orderId).events.length,1)),
      obs:time(()=>assert.equal(K.readObservedStock(quote,'600001',identity).revision,i)),
      forward:time(()=>assert.equal(S.readSnapshot(stateFile).revision,readback.trackRev))
    };
    outcome.trials.push({size:i,readback,timings,storage:{research:count(sr),orders:count(ord),observations:count(quote),tracking:count(path.dirname(stateFile))}});
   }
 }
 assert.equal(save(5).changed,false);
 let cross;
 write('parent',1,()=>{const f=spawnReader('locked');if(f.status!==0)throw Error('worker refused '+f.status+f.stderr);cross=JSON.parse(f.stdout);return true;});
 outcome.inLock=cross;assert.equal(cross.write.refused,true);
 const after=write('second',1);assert.equal(after.sequence,130);assert.equal(write('second',1).reused,true);
 outcome.sameRequest=after.sequence;
 const id=order(1).orderId;L.append(id,fill(2));L.append(id,fill(2));
 let buf='';const child=spawn(process.execPath,[__filename,'mixed',root]);child.stdout.on('data',chunk=>buf+=String(chunk));
 const completion=new Promise((resolve,reject)=>child.on('exit',status=>status?reject(Error('reader failed')):resolve()));
 let start=performance.now();let writes=0;const wt=[];
 for(let i=1;i<=40;i++){const t=performance.now();const received=write('more',i);assert.equal(received.sequence,130+i);wt.push(+(performance.now()-t).toFixed(3));writes++;}
 outcome.writer={writes,elapsedMs:+(performance.now()-start).toFixed(3),samples:wt};
 await completion;outcome.mixed=JSON.parse(buf);assert.equal(outcome.mixed.regressed,0);
 const expected=reopen();const follow=spawnReader('restart');assert.equal(follow.status,0);assert.deepEqual(expected,JSON.parse(follow.stdout));
 assert.match(expected.obsHash,/^[0-9a-f]{64}$/);assert.equal(expected.history,170);assert.equal(expected.partialReplayed,2);assert.equal(expected.average,10.5);assert.equal(expected.trackRev,3);
 outcome.reopened=expected;outcome.reopenedDigest=digest(expected);
 const file=path.join(sr,'000012.json'),original=fs.readFileSync(file);
 try{fs.writeFileSync(file,original.subarray(0,original.length-3));assert.throws(()=>R.readEvents(sr));outcome.truncationRefused=true;}
 finally{fs.writeFileSync(file,original);}
 assert.equal(reopen().tail,expected.tail);outcome.recoveredSameChain=true;
 console.log(JSON.stringify(outcome,null,1));
}
if(process.argv[2]==='locked')console.log(JSON.stringify(held()));
else if(process.argv[2]==='restart')console.log(JSON.stringify(reopen()));
else if(process.argv[2]==='mixed')console.log(JSON.stringify(mixed()));
else application().finally(()=>fs.rmSync(root,{recursive:true,force:true})).catch(e=>{console.error(e);process.exitCode=1;});
