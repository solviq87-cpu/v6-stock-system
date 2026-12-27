'use strict';
// Exhaustively test one delayed member at a time over the post-fit dates.
// Re-use genuine later retrievals solely as alternate clocks on the same OHLCV.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const O=__dirname,P=process.env.BUSINESS_WEB,sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hash=x=>sha(JSON.stringify(x)),H=f=>sha(fs.readFileSync(f));
const req=p=>require('node:module').createRequire(path.resolve(p,'server.js'));
const mod='src/core/wb129-research-evidence.cjs',E=req('.')('./'+mod),F=req(process.argv[2])('./'+mod);
const a=E.loadEvidenceArchives(path.resolve('..')),defs=E.factorFormulaRegistry(a),input=a.wb122;
const x=E.buildFrozenPanels(a,defs),y=F.buildFrozenPanels(a,defs),n=x.syms.length,dates=x.dates;
assert.deepEqual(x.panels,y.panels);assert.deepEqual(x.regimeBasis,y.regimeBasis);assert.equal(n,24);
const p=x.panels,base=require('./label.json');
assert.equal(H(mod),base.sourceHashes[mod]);assert.equal(a.files.wb122.sha256,base.archive);
const meta={pin:base.pin,base:H(mod),proposed:H(path.resolve(process.argv[2],mod)),archive:base.archive,allOriginalPanelsUnchanged:true,proxy:x.regimeBasis,source:[],
  comparisons:0,singleChanges:0,impactedScores:0,changedClasses:0,switchCounts:{},case:null,guard:{}};
const reclass=v=>v<x.regimeBasis.low?'down':v>x.regimeBasis.high?'up':'flat';
const mean=x=>x.reduce((s,v)=>s+v,0)/x.length;
const stockReturns=dates.map((d,i)=>x.syms.map(s=>!i?null:x.bySym.get(s).get(d).close/x.bySym.get(s).get(dates[i-1]).close-1));
const replacements=[];let chosen;
for(const [j,s]of x.syms.entries()){
 const file=path.join(P,'review-'+s+'.raw'),m=JSON.parse(fs.readFileSync(file+'.json'));assert.equal(m.sha256,H(file));assert.equal(m.status,200);
 const q=JSON.parse(fs.readFileSync(file)).result.data,rows=new Map(q.map(r=>[r.day,r]));assert.equal(rows.size,q.length);
 for(const d of dates.slice(x.split)){
  const b=x.bySym.get(s).get(d),r=rows.get(d);
  for(const key of ['open','high','low','close','volume'])assert.equal(b[key],Number(r[key]));
  assert(Date.parse(m.receivedAt)>Date.parse(b.observedAt));meta.comparisons++;
 }
 meta.source.push({s,digest:m.sha256,time:m.receivedAt,url:m.url});
}
for(let i=x.split;i<dates.length;i++)for(let j=0;j<n;j++){
 const s=x.syms[j],changes=[];
 // With a missing close both the day and the following day's equal-weight proxy lose one member.
 const shortened=k=>mean(stockReturns[k].filter((_,t)=>t!==j));meta.singleChanges++;
 for(let v=i;v<=Math.min(i+5,dates.length-1);v++){
  const substitute=Array.from({length:5},(_,r)=>v+r-4).map(k=>k===i||k===i+1?shortened(k):p[k].marketProxyReturn);
  const score=substitute.reduce((a,b)=>a+b,0),regime=reclass(score);meta.impactedScores++;
  if(regime!==p[v].regime){
   const key=p[v].regime+'->'+regime;meta.changedClasses++;meta.switchCounts[key]=(meta.switchCounts[key]||0)+1;
   changes.push({v,day:dates[v],initial:p[v].regime,candidate:regime,baseScore:p[v].regimeScore,candidateScore:score});
  }
 }
 if(changes.length){
  replacements.push([s,dates[i],changes.map(k=>k.day)]);
  if(!chosen)chosen={s,i,j,changes};
 }
}
meta.changedScenarios=replacements.length;meta.changedScenarioHash=hash(replacements);
assert(chosen);const {s,i,j,changes}=chosen;
const alternate=structuredClone(input),bar=alternate.stocks.find(v=>v.symbol===s).bars.find(r=>r.date===dates[i]);
const later=new Date(meta.source[j].time).toISOString();Object.assign(bar,{knownAt:later,observedAt:later});
const bad=E.buildFrozenPanels({wb122:alternate},defs),patch=F.buildFrozenPanels({wb122:alternate},defs);
for(const [k,b]of bad.panels.entries()){
 const f=patch.panels[k];assert.deepEqual(b.rows,f.rows);
 if(k<i||k>i+5){assert.equal(b.regime,f.regime);assert.equal(b.regimeScore,f.regimeScore);}
 else{assert.equal(f.regime,'unknown');assert.equal(f.regimeScore,null);}
}
for(const q of changes){
 assert.equal(bad.panels[q.v].regime,q.candidate);assert(Math.abs(bad.panels[q.v].regimeScore-q.candidateScore)<1e-12);
}
meta.case={symbol:s,day:dates[i],received:meta.source[j].time,clockUsed:later,changes,
 declared:bad.regimeBasis.proxy,observationsAfterChange:[i,i+1].map(k=>stockReturns[k]?.length-1),
 patchedRegime:changes.map(c=>patch.panels[c.v].regime),allCandidateFeaturesAndLabelsEqualToPatched:true};
for(const [id,mutate]of Object.entries({duplicateSecurity:a=>a.stocks[3]=structuredClone(a.stocks[2]),duplicateSession:a=>a.tradeDates[21]=a.tradeDates[20],reverseDates:a=>[a.tradeDates[20],a.tradeDates[21]]=[a.tradeDates[21],a.tradeDates[20]]})){
 const v=structuredClone(input);v.tradeDates=v.tradeDates.slice(0,42);v.splitDay=20;v.stocks.forEach(k=>k.bars=k.bars.slice(0,42));mutate(v);
 const run=e=>{try{const frame=e.buildFrozenPanels({wb122:v},defs);return {readable:true,n:frame.syms.length,distinct:new Set(frame.syms).size};}catch(x){return {readable:false,reason:x.message};}};
 meta.guard[id]={before:run(E),after:run(F)};assert(!meta.guard[id].after.readable);
}
meta.scope='First changed case in original date and security order. Alternate receipt clocks are later genuine copies, not proof of original late deliveries. Six correlated proxy windows per missing close at most.';
fs.writeFileSync(path.join(O,'proxy.json'),JSON.stringify(meta,null,2)+'\n');console.log(meta.singleChanges,meta.changedScenarios,meta.impactedScores,meta.changedClasses,meta.case);
