'use strict';
// Price labels and independent hit identities. All computations are retrospective. No strategy or trial registrations.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto'),z=require('node:zlib');
const req=require('node:module').createRequire(path.resolve('server.js'));
const E=req('./src/core/wb129-research-evidence.cjs'),M=req('./src/core/factor-marginal-contribution.js'),R=req('./src/core/factor-redundancy.js');
const D=process.env.FAYO_PRIVATE,O=process.argv[2];
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),read=p=>fs.readFileSync(p);
const loaded=f=>JSON.parse(z.gunzipSync(read(path.join(D,f))));
const X=loaded('extended.json.gz'),F=loaded('public-factors.json.gz'),memo=JSON.parse(read(process.argv[3]));
assert.equal(sha(read(process.argv[3])),F.summary.memo);assert.equal(sha(read(path.join(__dirname,'ablation-plan.json'))),F.summary.plan);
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
const bySym=new Map(X.codes.map(s=>[s,new Map(days.map(d=>[d,{knownAt:F.summary.vintage}]))]));
const frame={panels,horizons:H,bySym},daily=E.dailyCrossSectionRankIC(frame,ids);
const fits={},marginal={},rows=[],proofs={},controls=[],risks={},scoreLog=[];
const fit=(data,h)=>E.fitTrainingOnly(data,ids,h,30,F.summary.archive);
const zero=obj(ids,()=>1);
const excluded=new Set(X.codes.slice(500));
const block=(f,h)=>{
 const phases=span.map(([a,b])=>{
  const all=[];
  for(let i=a;i+h<b;i+=h+1){
   const rows=panels[i].rows.filter(x=>!excluded.has(x.symbol)&&finite(x.labels[h])).map(x=>({symbol:x.symbol,signalDate:days[i],targetDate:days[i+h],returnPct:x.labels[h]*100,values:x.values}));
   assert.ok(rows.length>=8&&rows.length<=500);
   all.push({day:days[i],targetDate:days[i+h],regime:'unknown',rows});
  }
  return all;
 });
 const args={training:phases[0],validation:phases[1],holdout:phases[2],ids,acceptedWeights:zero,proposedWeights:f.weights,
 score:(cells,ids,w)=>{
   const a=cells[0],v=E.syntheticScores(a.rows,ids,f.orientation,w);
   const ic=R.spearman(v.scores,v.rows.map(r=>r.returnPct));
   assert.ok(finite(ic));
   return {days:1,meanIC:ic};
 }};
 if(h===1){
   for(const ctrl of ['duplicate','overlap','cross','empty','nonfinite']){
    const fake=structuredClone(phases);
    if(ctrl==='duplicate')fake[0][0].rows.push(fake[0][0].rows[0]);
    if(ctrl==='overlap'){const d=fake[0][0];d.targetDate=fake[0][1].day;d.rows.forEach(z=>{z.targetDate=d.targetDate});}
    if(ctrl==='cross')fake[0].at(-1).targetDate=fake[1][0].day;
    if(ctrl==='empty')fake[0][1].rows=[];
    if(ctrl==='nonfinite')fake[1][1].rows[0].values[amountOnly]=NaN;
    let refusal=null;try{M.assessFactorMarginalContribution({...args,training:fake[0],validation:fake[1],holdout:fake[2]});}catch(e){refusal=e.message}
    assert.ok(refusal,ctrl);controls.push({id:ctrl,reason:refusal});
   }
 }
 const result=M.assessFactorMarginalContribution(args);
 const limits=phases.map(a=>({days:a.length,rows:a.reduce((s,x)=>s+x.rows.length,0),start:a[0]?.day,end:a.at(-1)?.targetDate}));
 return {limits,individual:result.factors.map(t=>({id:t.factorId,status:t.status,change:t.change,training:t.training.meanDeltaIC,validation:t.validation.meanDeltaIC,holdout:t.holdout.meanDeltaIC}))};
};
for(const h of H){
 const f=fit(daily,h);assert.deepEqual(f.retainedFactorIds,ids);
 assert.ok(Object.values(f.fitDays).every(ds=>ds.every(d=>days.indexOf(d)+h<30)));
 const altered=structuredClone(daily);
 for(const id of ids)for(const v of altered.byFactor[id][h].days.slice(30-h))v.ic=55;
 assert.deepEqual(fit(altered,h),f);
 const {fitDays,...summary}=f;fits[h]=summary;
 marginal[h]=block(f,h);
 for(const id of ids)for(const d of daily.byFactor[id][h].days)rows.push([h,id,d.day,d.targetDate,d.status,d.ic,d.rows]);
}
const summary={source:F.summary,case:'Original five public formulae, retrospective and declared-unverified. Each available row is computed over a full 21-session no-event slice using official SZSE reported all-transaction CNY. Not a WB122 rewrite or time-valid historical delivery.',ids,controls,counts,fitNoPeek:'Changing all IC beginning at the purged training edge to 55 left all five fit receipts unchanged. No target reached the start of the next phase.',fits,marginal,marginalScope:'Original 500-name input bound. First 500 extension names in original hash order, only eligible observations from each day. Counterfactual on proposed positive weights versus one original weight restored to one. Range h+1 between signal days includes strict separation. No retuning or promotion.',hashOrder500:sha(JSON.stringify(X.codes.slice(0,500))),automaticPromotion:false,productionWeightChange:false,canTrade:false,realForwardDays:0};
fs.writeFileSync(path.join(O,'marginal.json'),JSON.stringify(summary,null,2)+'\n');
fs.writeFileSync(path.join(O,'marginal-daily.csv'),['h,id,day,target,status,rankIC,n',...rows.map(r=>r.join(','))].join('\n')+'\n');
console.log(marginal[1],counts);
