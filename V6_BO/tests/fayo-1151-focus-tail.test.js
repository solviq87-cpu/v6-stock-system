'use strict';
// MD36. Keep the real scheduler, source adapters and governor. Add a
// delay only to the existing in-memory test transport. No real supplier.
const test=require('node:test'),path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const file=path.join(root,'tests/em-request-budget.test.js'),fixtureSource=fs.readFileSync(file,'utf8');
const src=fixtureSource.slice(0,fixtureSource.indexOf('\ntest('));
function one(s,left,right){assert.equal(s.split(left).length,2);return s.replace(left,()=>right);}
const anchor="      if (input.error) { req.emit('error', input.error); return; }";
const last="      callback(response); response.emit('data', Buffer.from(input.body || '{}')); response.emit('end');";
const harness=one(one(src,anchor,'      time.setTimeout(()=>{\n'+anchor),last,last+'\n      },input.delay);');
const {fixture,epoch}=Function('require','__dirname',harness+'\nreturn {fixture,epoch};')(require('node:module').createRequire(file),path.dirname(file));
const {scheduleFocus}=require(path.join(root,'src/core/refresh-cadence.js'));
const iso=t=>new Date(t+28800000).toISOString().slice(0,19).replace(/\D/g,'');
const tx=(code,tick)=>{
 const f=Array(46).fill('');
 Object.assign(f,{1:'TEST',2:code,3:'10.2',4:'10',5:'10',6:'300000',30:iso(tick),32:'2',33:'10.4',34:'9.6',37:'30000',38:'3',44:'100',45:'200'});
 return 'v_sz'+code+'="'+f.join('~')+'";';
};
const sample=(f12,tick)=>({f12,f13:0,f14:'TEST',f2:10.1,f3:1,f5:300000,f6:3e8,f8:3,
 f15:10.4,f16:9.6,f17:10,f18:10,f20:2e10,f21:1e10,f22:1,f10:1,f11:0,f124:tick/1000});
async function scenario(spec,n){
 const ids=Array.from({length:n},(_,i)=>String(i+1).padStart(6,'0'));
 const rounds=[],wire=[],errors=[];
 let last=null,busy=false,overlap=false;
 const plan=spec.latencies||[75,75,85,75];
 const h=fixture({respond:url=>{
  const q=new URL(url),em=q.hostname.endsWith('.eastmoney.com');
  const batch=(em?q.searchParams.get('secids'):q.pathname.slice(3)).split(',').map(k=>k.slice(2));
  const indices=batch.map(code=>ids.indexOf(code));
  const tick=Math.floor(h.now()/1000)*1000;
  const r=rounds.length,side=em?'eastmoney':'tencent';
  let delay=plan[r-1];
  let body;
  if(em){
   const diff=batch.map(code=>sample(code,tick));
   if(r===2&&spec.repairs){
    diff.pop();
    if(spec.repairs.length>1)diff[0].sourceReceipt={validUntil:h.now()+delay+1500};
   }else if(r===3&&spec.repeat){
    if(['first','both'].includes(spec.repeat))diff.pop();
    if(['last','both'].includes(spec.repeat))diff.shift();
   }
   body=JSON.stringify({data:{diff}});
  }else{
   const i=wire.filter(w=>w.r===r&&w.side==='tencent').length;
   delay=r===2?spec.repairs[i]:spec.spare;
   body=batch.map(code=>tx(code,tick)).join('\n');
  }
  wire.push({r,side,indices,delay,start:h.now()-epoch,tick:tick-epoch});
  return {delay,body};
 }});
 if(spec.startAt)h.stall(spec.startAt-epoch);
 let reserve;
 scheduleFocus(async note=>{
  if(busy)overlap=true;
  busy=true;
  const rec={start:h.now()-epoch};rounds.push(rec);
  try{
   const got=await h.api.fetchBatchSnapshot(ids,{monitor:true,dispatches:new WeakMap(),
    privateOnly:spec.privateOnly?[ids[0],ids.at(-1)]:[],rejected:new Map(),conflictTicks:[],noteReceipt:(...args)=>{rec.age=args;note(...args);}});
   rec.end=h.now()-epoch;rec.rows=got.map(row=>[ids.indexOf(row.code),row.quoteSource,row.quoteAt-epoch,row.receivedAt-epoch]);
   if(rounds.length===2&&spec.queued)reserve=true;
  }catch(e){errors.push(String(e.message));}
  finally{busy=false;}
 },5000,{now:h.now,later:(fn,ms)=>{
  if(rounds.length>=plan.length)return;
  if(reserve){
   reserve=false;
   const before=1000-spec.queued;
   if(ms>before)h.setTimeout(()=>{h.governor.run('https://push2.eastmoney.com/api/qt/ulist.np/get',attempt=>{attempt.start('node-https');attempt.endWire();});},ms-before);
  }
  return h.setTimeout(fn,ms);
 }});
 await h.advance(90000);
 assert(!overlap);assert.equal(rounds.length,plan.length);assert(!busy);
 assert.deepEqual(errors,[]);
 const pairs=[];
 for(let i=1;i<rounds.length;i++){
  const old=rounds[i-1],next=rounds[i];
  assert(next.start>=old.end&&next.start>=old.start+5000);
  for(const [j,src,tick,received] of next.rows){
   const prev=old.rows.find(x=>x[0]===j&&x[1]===src);
   if(!prev)continue;
   pairs.push({i:i+1,j,src,gap:received-prev[3],advance:tick-prev[2]});
  }
 }
 const gaps=pairs.map(p=>p.gap);

 return {rounds,wire,pairs,gaps};
}

function onTime(result,n){
 assert(result.rounds.every(r=>r.rows.length===n));
 assert(result.pairs.length>0);
 assert(result.pairs.every(p=>p.gap>=5000&&p.gap<=10000&&p.advance>0));
}
test('MD36 original ordinary, jittered and single backup intervals do not move',async()=>{
 const ordinary=await scenario({},22);
 assert.deepEqual(ordinary.rounds.map(r=>r.start),[5000,10075,15150,20235]);
 const variable=await scenario({latencies:[850,35,792,12,240]},22);
 assert.deepEqual(variable.rounds.map(r=>r.start),[5000,10850,15885,21677,26689]);
 const single=await scenario({repairs:[3500]},22);
 assert.deepEqual(single.rounds.map(r=>r.start),[5000,10075,18650,23735]);
 for(const r of [ordinary,variable,single])onTime(r,22);
});
for(const n of [22,220]){
 test('MD36 reserve the unchanged primary request budget after serial repairs at capacity '+n,async()=>{
  for(const queued of [0,950]){
   const r=await scenario({repairs:[3500,3500],queued},n);
   onTime(r,n);
   assert.equal(r.wire.length,6);
   assert.deepEqual(r.wire.filter(w=>w.side==='tencent').map(w=>w.indices),[[n-1],[0]]);
   assert.equal(r.rounds[1].end-r.rounds[1].start,7075);
   assert.equal(r.rounds[2].start-r.rounds[1].start,7575);
   assert.equal(r.wire.filter(w=>w.r===3)[0].start-r.rounds[2].start,queued);
   assert.equal(Math.max(...r.gaps),7585+queued);
  }
 });
}
test('MD36 a repeated late backup cannot run early and must not alter the primary clock',async()=>{
 const r=await scenario({repairs:[3500,3500],repeat:'last',spare:40},22);
 onTime(r,22);
 const tx=r.wire.filter(w=>w.side==='tencent');
 assert.deepEqual(tx.map(t=>t.indices),[[21],[0],[0]]);
 assert.equal(tx[2].start,tx[1].start+tx[1].delay+5000);
 assert.equal(r.pairs.find(p=>p.src==='tencent').gap,5040);
 assert.equal(r.wire.filter(w=>w.side==='eastmoney').length,4);
});
test('MD36 an earlier repair keeps its original window if disparate prior receipts share a new wire',async()=>{
 const r=await scenario({repairs:[3100,3600],repeat:'both',spare:2700},22);
 onTime(r,22);
 const complete=r.pairs.filter(p=>p.src==='tencent'&&p.i===3);
 assert.deepEqual(complete.map(p=>[p.j,p.gap]),[[0,6010],[21,9610]]);
 assert.equal(r.wire.filter(w=>w.r===3&&w.side==='tencent').length,1);
});
test('MD36 private-only receipts, lunch and an unfinished scheduled callback cannot advance a public deadline',async()=>{
 const hidden=await scenario({repairs:[3500,3500],privateOnly:true},22);
 assert.deepEqual(hidden.rounds.map(r=>r.start),[5000,10075,17151,22236]);
 const end=await scenario({repairs:[3500,3500],startAt:Date.parse('2026-11-13T11:29:39+08:00')},22);
 assert.equal(end.rounds.at(-1).rows.length,0);
 assert.equal(end.wire.filter(w=>w.r===4).length,0);
});
