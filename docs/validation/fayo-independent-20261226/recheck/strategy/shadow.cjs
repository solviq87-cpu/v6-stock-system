'use strict';
// Price labels and independent hit identities. All computations are retrospective. No strategy or trial registrations.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto'),z=require('node:zlib');
const req=require('node:module').createRequire(path.resolve('server.js'));
const E=req('./src/core/wb129-research-evidence.cjs'),G=req('./src/core/factor-learning-reliability.js'),R=req('./src/core/factor-redundancy.js');
const D=process.env.FAYO_PRIVATE,O=process.argv[2];
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),read=p=>fs.readFileSync(p);
const loaded=f=>JSON.parse(z.gunzipSync(read(path.join(D,f))));
const X=loaded('extended.json.gz'),F=loaded('public-factors.json.gz'),memo=JSON.parse(read(path.join(D,'memo84.json')));
assert.equal(sha(read(path.join(D,'memo84.json'))),F.summary.memo);assert.equal(JSON.parse(read(process.argv[3])).events,F.summary.memo);assert.equal(sha(read(path.join(__dirname,'ablation-plan.json'))),F.summary.plan);
const {ids}=F.summary,H=[1,3,5,10,20],span=[[0,30],[30,45],[45,60]],days=X.calendar.slice(-60),cal=X.calendar;
const obj=(keys,fn)=>Object.fromEntries(keys.map((k,j)=>[k,fn(k,j)]));
const plus=(o,k)=>o[k]=(o[k]??0)+1;
const finite=Number.isFinite,amountOnly='amihud_illiq20_rmb';
const flags=(c,i)=>{
 const r=X.prices[c][i],prev=X.prices[c][i-1];
 if(!r)return 'absent';
 if(!r[7]||!r[8])return 'suspended_or_no_amount';
 if(/ST|退/.test(r[0]))return 'flagged';
 if(!(r[3]>=Math.max(r[2],r[5])&&r[4]<=Math.min(r[2],r[5])&&r[4]>0&&r[1]>0))return 'invalid';
 if(r[3]>Math.floor((11*r[1]+5)/10)||r[4]<Math.floor((9*r[1]+5)/10))return 'outside_ordinary_limit';
 if(memo.events[cal[i]].includes(c))return 'ex_memo';
 if(prev&&prev[5]!==r[1])return 'reference_break';
 return null;
};
const mark=new Map(X.codes.map(c=>[c,cal.map((_,j)=>flags(c,j))]));
const panels=days.map((d,i)=>({day:d,rows:[],targetDates:obj(H,h=>days[i+h]??null),regime:'unknown'})),counts=obj(H,()=>({}));
for(const [c,index,...v]of F.rows){
 const i=index-24,errors=mark.get(c),p=X.prices[c];assert.ok(!errors.slice(index-20,index+1).some(Boolean));
 const labels=obj(H,h=>{
  const err=index+h>83?'unmatured':errors.slice(index+1,index+h+1).find(Boolean);
  plus(counts[h],err||'ok');return err?null:p[index+h][5]/p[index][5]-1;
 });
 panels[i].rows.push({symbol:c,values:obj(ids,(_,j)=>v[j]),labels});
}
const P=path.join(__dirname,'shadow-plan.json'),plan=JSON.parse(read(P)),digest=sha(read(P));
assert.equal(digest,'f6f056c28f73a7314cad5aa0ecc1de2aacb10d77af4f637ddac0b7822832d394');
for(const [f,v]of Object.entries(plan.inputs)){
 const src=f.startsWith('private/')?path.join(D,path.basename(f)):f.startsWith('logs/')?process.argv[3]:path.join(__dirname,path.basename(f));
 assert.equal(sha(read(src)),v);
}
const old=JSON.parse(read(path.join(__dirname,'marginal.json'))),equal=obj(ids,()=>1);
assert.deepEqual(old.ids,ids);assert.deepEqual(old.counts,counts);
const report=[],csv=[],ctls=[],data={};
const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
for(const h of H){
 const f=old.fits[h],rows=[];
 for(const [phase,[begin,end]]of Object.entries({validation:span[1],holdout:span[2]})){
  for(let i=begin;i+h<end;i++){
   const p=panels[i],y=p.rows.map(r=>r.labels[h]);
   const score=(orient,w)=>E.syntheticScores(p.rows.map(r=>({symbol:r.symbol,values:r.values})),ids,orient,w).scores;
   const base=score(f.orientation,equal),fit=score(f.orientation,f.weights),un=score(equal,equal);
   assert.ok(y.length===fit.length&&base.length===fit.length&&un.length===fit.length);
   const paired=a=>a.filter((x,j)=>finite(y[j])),target=paired(y);
   const rank=a=>R.spearman(paired(a),target);
   const rec={h,phase,day:p.day,target:days[i+h],strict:(i-begin)%(h+1)===0,atSignal:p.rows.length,paired:target.length,
    base:rank(base),fit:rank(fit),unsigned:rank(un),frozen:sha(JSON.stringify([p.rows.map(r=>r.symbol),base,fit,un]))};
   assert.ok([rec.base,rec.fit,rec.unsigned].every(finite));rows.push(rec);csv.push(Object.values(rec).join(','));
  }
 }
 data[h]=rows;
}
const rawScore=(mode,h)=>([d],given,w)=>{
 assert.deepEqual(given,ids);
 const base=ids.every(k=>w[k]===1);if(!base)assert.deepEqual(w,old.fits[h].weights);
 return {days:1,meanIC:base?d[mode]:d.fit};
};
const compare=(mode,h,a,k='assessShadowDecay')=>G[k](a,ids,equal,old.fits[h].weights,rawScore(mode,h));
function independentAlert(mode,a){
 a=a.slice(-10);if(a.length<5)return false;
 const delta=a.map(x=>x.fit-x[mode]),k=delta.length>>1;
 return avg(a.map(x=>x.fit))<-.02&&avg(delta)<=-.02&&delta.filter(n=>n<0).length>=delta.length*.8&&
 avg(delta.slice(0,k))<=-.01&&avg(delta.slice(k))<=-.01;
}
function independentRecovery(mode,a){
 const pass=v=>avg(v.map(x=>x.fit))>=.03&&avg(v.map(x=>x.fit-x[mode]))>=0&&v.filter(x=>x.fit>0).length>=3;
 return a.length>=10&&pass(a.slice(-10,-5))&&pass(a.slice(-5));
}
let calls=0,recCalls=0;
for(const h of H)for(const mode of ['base','unsigned'])for(const stride of ['daily','strict'])for(const phase of ['validation','holdout','chain']){
 const a=data[h].filter(d=>(stride==='daily'||d.strict)&&(phase==='chain'||d.phase===phase));
 if(stride==='strict')for(let j=1;j<a.length;j++)assert.ok(a[j].day>a[j-1].target);
 let onset=null,exit=null,post=0,alertCount=0,final=null;const days=[];
 for(let i=1;i<=a.length;i++){
  const prefix=a.slice(0,i),d=prefix.at(-1),gate=compare(mode,h,prefix);
  calls++;assert.ok(!gate.canTrade&&!gate.productionWeightsChanged);
  assert.equal(gate.alert,independentAlert(mode,prefix));assert.equal(gate.rollbackReviewSuggested,gate.alert);
  if(i<5)assert.equal(gate.status,'insufficient-fresh-evidence');
  if(gate.alert){alertCount++;days.push(d.target);}
  if(!onset&&gate.alert)onset={signal:d.day,knownFromLabelDate:d.target,...gate};
  else if(onset&&!exit){
   // Require fully fresh signals after the triggering label has matured.
   const fresh=prefix.filter(x=>x.day>onset.knownFromLabelDate);
   if(fresh.length){
    const r=compare(mode,h,fresh,'assessShadowRecovery');recCalls++;assert.ok(!r.canTrade&&!r.productionWeightsChanged);
    assert.equal(r.recovered,independentRecovery(mode,fresh));if(r.recovered)exit={signal:d.day,knownFromLabelDate:d.target,...r};
   }
  }else if(exit&&d.day>exit.knownFromLabelDate)post++;
  final=gate;
 }
 report.push({h,mode,stride,phase,days:a.length,totalPaired:a.reduce((n,q)=>n+q.paired,0),meanBase:avg(a.map(x=>x[mode])),meanFit:avg(a.map(x=>x.fit)),meanDelta:avg(a.map(x=>x.fit-x[mode])),
   alertCount,alertLabelDates:days,onset,exit,postRecoverySignals:post,final});
}
const samples=data[1].slice(0,10);
for(const op of ['duplicate','reversed','weight-coverage','missing-pair']){
 let err=null;
 try{
  if(op==='duplicate')compare('base',1,[...samples,samples.at(-1)]);
  if(op==='reversed')compare('base',1,[...samples].reverse());
  if(op==='weight-coverage')G.assessShadowDecay(samples,ids,equal,{[ids[0]]:2},rawScore('base',1));
  if(op==='missing-pair')G.assessShadowDecay(samples,ids,equal,old.fits[1].weights,([d],i,w)=>w[i[0]]===1?{days:0,meanIC:null}:{days:1,meanIC:d.fit});
 }catch(e){err=e.message;}
 assert.ok(err);ctls.push({op,err});
}
const t=['h,phase,day,target,strict,atSignal,paired,alignedEqualIC,fittedIC,unsignedEqualIC,orderedMembershipAndScoresSha256',...csv].join('\n')+'\n';
const result={plan:digest,sources:obj(['wb129-research-evidence.cjs','factor-learning-reliability.js','factor-redundancy.js'],f=>sha(read(path.resolve('src/core',f)))),
 csv:sha(t),calls,recoveryCalls:recCalls,distinctPairs:csv.length,controls:ctls,report,
 scope:'Fixed historical sensitivity only. Modes base = same fit orientation and equal weights, unsigned = unoriented equal weights. Holdout and validation individually purged. Availability and corporate action checks as in marginal.cjs. Earliest label date is not actual knowability. No accepted model, adjustment, execution, notification, official promotion, charge, trial or genuine forward observation.'};
fs.writeFileSync(path.join(O,'shadow.csv'),t);fs.writeFileSync(path.join(O,'shadow.json'),JSON.stringify(result,null,2)+'\n');
console.log({calls,recCalls,rows:csv.length,alerts:report.filter(x=>x.alertCount).map(({h,mode,stride,phase,days,alertCount,onset,exit})=>[h,mode,stride,phase,days,alertCount,onset.signal,exit?.signal])});
