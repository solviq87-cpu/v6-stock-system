'use strict';
// Evidence-only comparison, original modules imported in two isolated roots. No persistent write except this file.
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path'),assert=require('node:assert/strict');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const root=path.resolve(process.argv[2]),alt=path.resolve(process.argv[3]),O=__dirname;
function mod(where){return require('node:module').createRequire(path.join(where,'V6_BO/server.js'));}
const req=mod(root),file='src/core/wb129-research-evidence.cjs';
const orig=req('./'+file),fix=mod(alt)('./'+file),R=req('./src/core/factor-redundancy.js'),C=req('./src/core/total-taskbook-closure-runtime.cjs');
const A=orig.loadEvidenceArchives(root),defs=orig.factorFormulaRegistry(A),fr=orig.buildFrozenPanels(A,defs);
const ids=defs.definitions.map(d=>d.id),daily=orig.dailyCrossSectionRankIC(fr,ids),all=ids.filter(k=>daily.byFactor[k][1].evaluatedDays>0);
const fit=orig.fitTrainingOnly(daily,ids,1,fr.split,A.files.wb122.sha256),business=C.businessLoop(root);
const events=require('../action-source.json').events,client=fr.panels.slice(fr.split),vnames=['withCandidateFactor','withoutCandidateFactor'];
function evaluate(model,source,h=1){
 const r=model.ablationNetGain(source,fit,all,h,business);
 assert.ok(!r.provesIndependentGain&&!r.formalWeightsChanged);
 return Object.fromEntries(vnames.map(k=>[k,r.variants[k]]));
}
const pair=(source,h)=>[evaluate(orig,source,h),evaluate(fix,source,h)];
const compressed=res=>Object.fromEntries(vnames.map(k=>[k,{evaluatedDays:res[k].evaluatedDays,omittedSelected:res[k].missingSelectedLabelDays||[],dailyHash:hash(JSON.stringify(res[k].days)),grossArithmeticMeanPct:res[k].meanGrossReturnPct}]));
const plain=pair(fr);for(const k of vnames)assert.deepEqual(plain[0][k].days,plain[1][k].days);
const range=Object.fromEntries(vnames.map(k=>[k,{training:plain[0][k].days.filter(r=>r.day<client[0].day).length,after:plain[0][k].days.filter(r=>r.day>=client[0].day).length}]));
const top=(panel,list=all)=>{
 const s=orig.syntheticScores(panel.rows,list,fit.orientation,fit.weights);
 const pick=R.frozenTopKSelection(s.scores,3);
 return s.rows.map((r,i)=>({symbol:r.symbol,score:s.scores[i],weight:pick.weights[i],label:r.labels[1]})).sort((a,b)=>b.score-a.score||a.symbol.localeCompare(b.symbol));
};
const h1=client[0],ranked=top(h1);
const control={};
for(const [name,first]of [['deleteFirst',ranked[0]],['deleteUnselected',ranked.at(-1)]]){
 const f=structuredClone(fr),u=f.panels[fr.split].rows.find(r=>r.symbol===first.symbol);
 u.labels[1]=null;u.targetDates[1]=null;
 const [a,b]=pair(f);
 const seek=x=>x.withCandidateFactor.days.find(d=>d.day===h1.day)?.grossReturnPct??null;
 control[name]={day:h1.day,symbol:first.symbol,weight:first.weight,plain:seek(plain[0]),actualAfterDeletion:seek(a),proposedAfterDeletion:seek(b)};
 if(first.weight>0){assert.equal(seek(b),null);assert.notEqual(seek(a),null)}
 else{assert.equal(seek(a),seek(plain[0]));assert.equal(seek(b),seek(plain[0]))}
}
assert.deepEqual(plain[0],plain[1]);
{
 const f=structuredClone(fr),p=f.panels[fr.split];
 for(const t of p.rows)t.values={...p.rows[0].values};
 const weights=top(p);
 assert.equal(weights.length,24);assert.ok(weights.every(w=>w.weight===.125));
 p.rows[23].labels[1]=null;p.rows[23].targetDates[1]=null;
 const [a,b]=pair(f);
 const seek=x=>x.withCandidateFactor.days.find(d=>d.day===h1.day)?.grossReturnPct??null;
 assert.notEqual(seek(a),null);assert.equal(seek(b),null);
 control.tie={day:p.day,tied:weights.length,weight:weights[0].weight,deleted:p.rows[23].symbol,before:seek(a),proposed:seek(b)};
}
{
 const f=structuredClone(fr);
 for(const p of f.panels)for(const t of p.rows){t.labels[1]=null;t.targetDates[1]=null}
 const [a,b]=pair(f);
 const expose=q=>({days:q.evaluatedDays,gross:q.cumulativeGrossReturnPct,net:q.cumulativeNetReturnPct,mean:q.meanGrossReturnPct});
 const x=expose(a.withCandidateFactor),y=expose(b.withCandidateFactor);
 assert.deepEqual(y,{days:0,gross:null,net:null,mean:null});
 control.empty={before:x,proposed:y};
}
const diagnostics=[];
for(const h of [1,3,5,10,20]){
 const f=structuredClone(fr);let flags=0;const affected=Object.fromEntries(vnames.map(k=>[k,[]]));
 for(const p of f.panels){
  if(!p.targetDates[h])continue;
  const relevant=events.filter(e=>e.day>p.day&&e.day<=p.targetDates[h]);if(!relevant.length)continue;
  const symbols=new Set(relevant.map(e=>e.symbol));
  for(const name of vnames){
   const members=top(p,name==='withCandidateFactor'?all:all.slice(0,-1)).filter(q=>q.weight>0);
   const blocked=members.filter(q=>symbols.has(q.symbol));
   if(blocked.length)affected[name].push({day:p.day,target:p.targetDates[h],members:members.map(q=>q.symbol),
    excluded:blocked.map(q=>({symbol:q.symbol,weight:q.weight,exDay:relevant.find(e=>e.symbol===q.symbol).day}))});
  }
  for(const q of p.rows)if(symbols.has(q.symbol)){q.labels[h]=null;q.targetDates[h]=null;flags++}
 }
 const [a,b]=pair(f,h);
 const comparison={};
 for(const k of vnames){
  const dates=affected[k].map(t=>t.day);
  assert.deepEqual(b[k].missingSelectedLabelDays,dates);
  assert.deepEqual(a[k].days.filter(v=>!dates.includes(v.day)),b[k].days);
  const before=Object.fromEntries(a[k].days.map(t=>[t.day,t.grossReturnPct]));
  const matched=affected[k].filter(t=>t.day>=client[0].day);
  comparison[k]={changed:dates.length,postSplit:matched.length,examples:(matched.length?matched:affected[k]).slice(0,3).map(t=>({...t,originalAfterMask:before[t.day]}))};
 }
 diagnostics.push({horizon:h,interruptedLabels:flags,before:compressed(a),proposed:compressed(b),comparison});
}
const report={basePin:'649386b78cd12f41f0698da6368d01a2973d6f23',candidatePin:'19739e0ab5c7fef6c40ec41002877c2fe1c30e89',sha:hash(fs.readFileSync(path.join(root,'V6_BO',file))),proposed:hash(fs.readFileSync(path.join(alt,'V6_BO',file))),archive:A.files.wb122.sha256,retained:all,base:compressed(plain[0]),range,untouchedCompleteData:true,
 route:'ablationNetGain variants only. Same original H1 training weights across all horizons. Conditional redaction of observed corporate action labels is a scenario check, not an assertion that the WB122 original dropped them. Original arithmetic figures remain full period descriptive, not out-of-sample.',
 control,diagnostics};
fs.writeFileSync(path.join(O,'topk-check.json'),JSON.stringify(report,null,2)+'\n');
console.log(control,range,diagnostics.map(r=>[r.horizon,r.interruptedLabels,...vnames.map(k=>[r.comparison[k].changed,r.comparison[k].postSplit])]));
