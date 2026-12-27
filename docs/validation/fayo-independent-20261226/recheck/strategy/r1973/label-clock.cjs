'use strict';
// One new genuine late receipt and segregated timing controls. Never alter source files.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),H=f=>sha(fs.readFileSync(f));
const mod='src/core/wb129-research-evidence.cjs',ver='src/core/taskbook-real-verification-runtime.cjs';
const V=req('./'+ver),E=req('./'+mod),C=req('./src/core/total-taskbook-closure-runtime.cjs');
const root=path.resolve('..'),F=path.join(process.env.BUSINESS_WEB,'review-600030.raw'),source=JSON.parse(fs.readFileSync(F+'.json'));
assert.equal(H(F),source.sha256);assert.equal(source.status,200);
const A=E.loadEvidenceArchives(root),D=E.factorFormulaRegistry(A),id=D.definitions.map(x=>x.id),business=C.businessLoop(root);
const EVIDENCE=A.files.wb122.sha256,asOf=A.wb122.tradeDates,split=A.wb122.splitDay,symbol='600030',target=asOf[split+1],day=asOf[split];
assert.equal(target,'2026-07-21');
const original=A.wb122.stocks.find(s=>s.symbol===symbol).bars[split+1];
const late=JSON.parse(fs.readFileSync(F)).result.data.find(r=>r.day===target);
for(const k of ['open','high','low','close','volume'])assert.equal(original[k],Number(late[k]));
const obs=new Date(source.receivedAt).toISOString();assert(Date.parse(obs)>Date.parse(target+'T15:10:01+08:00'));
const g=(label,simple=false)=>{const wb122=structuredClone(A.wb122);const b=wb122.stocks.find(s=>s.symbol===symbol).bars[split+1];
 if(label)Object.assign(b,label);
 const x=E.buildFrozenPanels({...A,wb122},D),daily=E.dailyCrossSectionRankIC(x,id);
 const fit=E.fitTrainingOnly(daily,id,1,split,EVIDENCE),ids=fit.retainedFactorIds;
 const row=x.panels[split].rows.find(r=>r.symbol===symbol);
 const targetFeatureRejected=x.panels[split+1].rows.find(r=>r.symbol===symbol).values===null;
 const scope=daily.byFactor[ids[0]][1].days[split];
 let variant=null;
 if(!simple){
  const v=E.ablationNetGain(x,fit,ids,1,business).variants.withCandidateFactor;
  variant={visible:v.days.some(z=>z.day===day),selectedLabelMissing:v.missingSelectedLabelDays?.includes(day)??false,returnPct:v.days.find(z=>z.day===day)?.grossReturnPct??null};
 }
 const d={targetFeatureRejected,trainingFingerprint:fit.fingerprint,labelUsed:row.labels[1]!==null,reportedTargetDate:row.targetDates[1],pairs:scope.rows,labelKnownAt:scope.labelKnownAt,
    proxyUsed:x.panels[split+1].marketProxyReturn!==null,targetRegime:x.panels[split+1].regime,variant};
 return{d,...(!label?{daily,x}:{})};
};
const base=g(null),out={pin:'19739e0ab5c7fef6c40ec41002877c2fe1c30e89',clockRunAt:new Date().toISOString(),sourceHashes:{[mod]:H(mod),[ver]:H(ver)},archive:EVIDENCE,day,symbol,target,sameFields:5,
 receipt:{url:source.url,sha256:source.sha256,receivedAt:source.receivedAt},original:{knownAt:original.knownAt,observedAt:original.observedAt},cases:{baseline:base.d},purge:[]};
for(const h of base.x.horizons){
 const before=E.fitTrainingOnly(base.daily,id,h,split,EVIDENCE);let mutated=0;
 const altered={byFactor:{}};
 for(const k of id){
  const r=base.daily.byFactor[k][h];
  const days=r.days.map((v,i)=>{
   if(i+h<split)return v;mutated++;return {...v,status:'evaluated',ic:v.ic<0?1:-1};
  });
  altered.byFactor[k]={[h]:{...r,days}};
 }
 const after=E.fitTrainingOnly(altered,id,h,split,EVIDENCE);
 assert.deepEqual(after,before);
 const trainDates=[...new Set(Object.values(before.fitDays).flat())].sort(),last=trainDates.at(-1),lastTarget=asOf[asOf.indexOf(last)+h];
 assert(lastTarget<day);
 out.purge.push({h,forcedCrossBoundaryOrFuture:mutated,trainingSignalDays:trainDates.length,last,lastTarget,hadNoEffect:true});
}
for(const [k,delta]of Object.entries({laterReceipt:{knownAt:obs,observedAt:obs},partial:{knownAt:target+'T15:00:00.500+08:00',observedAt:target+'T15:00:00.500+08:00'},notFinal:{closed:false},halted:{halt:true},adjusted:{priceBasis:'qfq'}})){
 const d=g(delta,k!=='laterReceipt').d;
 assert.equal(d.trainingFingerprint,base.d.trainingFingerprint);
 out.cases[k]=d;
}
const fixed=process.argv[3]==='proposed';
for(const k of ['laterReceipt','notFinal','halted','adjusted']){
 const d=out.cases[k];assert.equal(d.targetFeatureRejected,true);assert.equal(d.labelUsed,!fixed);assert.equal(d.proxyUsed,!fixed);
 assert.equal(d.pairs,base.d.pairs-(fixed?1:0));
}
assert.equal(out.cases.laterReceipt.variant.visible,!fixed);assert.equal(out.cases.laterReceipt.variant.selectedLabelMissing,fixed);
assert.equal(Date.parse(out.cases.partial.labelKnownAt)-Date.parse(base.d.labelKnownAt),fixed?500:0);
out.run=fixed?'isolated-proposal':'candidate';
fs.writeFileSync(process.argv[2],JSON.stringify(out,null,2)+'\n');console.log(out.cases);
