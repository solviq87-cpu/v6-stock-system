'use strict';
// Fixed independent security sample. Use supplied source receipts only. No data fetching here.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const F=req('./src/research/public-history-fallback.js');
const P=req('./src/core/radar-pattern-execution.js');
const M=req('./myrules.js'),R=req('./src/strategy/research36.js');
const raw=fs.readFileSync(path.join(process.env.FAYO_PRIVATE,'sina-24.json.gz'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
assert.equal(sha(raw),'7fa7915c36d5b92440e9453d4007989a0f3f543a6f1e0f7dbf7a959f1d3540f5');
const data=JSON.parse(z.gunzipSync(raw));
const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'selection-codes.json')));
assert.deepEqual(data.map(p=>p.meta.symbol),manifest.selection);
const root='../docs/validation/';
const id=req(root+'fayo-data-capability-20261211/real-intake-20261212/securities.json').rows;
const cal=req('./config/research-calendar-2026.json').sessions.filter(r=>r.open&&r.date<='2026-12-25').map(r=>r.date);
const days=cal.slice(-60);
const cutoff=d=>Date.parse(d+'T16:00:00+08:00');
const rows=[],details=[],registry={};
const cmp=(val,op,threshold)=>({
 gt:()=>val>threshold,gte:()=>val>=threshold,lt:()=>val<threshold,lte:()=>val<=threshold,
 eq:()=>val===threshold,between:()=>val>=threshold[0]&&val<=threshold[1],
 '>':()=>val>threshold,'>=':()=>val>=threshold,'<':()=>val<threshold,'<=':()=>val<=threshold,
}[op])();
const checks={known:0,unknown:0,total:0,raw:0,sourceNegatives:0,technicalComparisons:0};
const layout=R.getCatalog();
assert.equal(layout.strategies.length,36);
assert.equal(layout.strategies.reduce((n,s)=>n+s.rules.length,0),100);
const short=(x)=>({pass:'p',fail:'f',unknown:'?',disabled:'d',insufficient_data:'?',not_matched:'f',research_candidate:'p'})[x];
const register=(group,ref,name,version)=>{registry[group]??={};registry[group][ref]={name,version};};
function knownClock(p,code) {
 const b=Buffer.from(p.raw);
 assert.equal(sha(b),p.meta.rawHash);
 const bars=F.archivedSinaRows(code,p.meta,b);
 assert.equal(bars.size,180);
 assert.throws(()=>F.archivedSinaRows(code,{...p.meta,rawHash:'0'.repeat(64)},b));
 checks.sourceNegatives++;
 return bars;
}
for(const p of data){
 const code=p.meta.symbol;
 const bars=knownClock(p,code);
 const roster=id.find(i=>i.symbol===code),at=p.meta.retrievedAt;
 assert.equal(roster.reportedStatus,'listed');
 checks.raw+=bars.size;
 for(const day of days){
   const i=cal.indexOf(day),prev=cal.slice(0,i+1);let prefix=[];
   for(const d of prev){
      const b=bars.get(d);if(!b||!(b.volume>0)){prefix=[];continue;}
      const pct=prefix.length?(b.close/prefix.at(-1).close-1)*100:null;
      prefix.push({...b,pct,code,observedAt:at,availableAt:at,recordedAt:at,final:true,priceBasis:'unadjusted',source:'sina'});
   }
   const stock={code,price:prefix.at(-1)?.close,...(roster.firstKnownAt<=cutoff(day)?{name:roster.nameAtObservation}:{})};
   let radar={};
   // The first bar's daily change is unknown, so no rule requiring its pct can use it.
   P.capturePatternChecks(radar,{stock,rows:prefix});
   assert.equal(radar.patternChecks.length,6);
   const shapes=radar.patternChecks.map(r=>{ register('six',r.id,r.kind,r.version); return short(r.status);}).join('');
   const fourteen=M.evaluateOne({stock,rows:prefix},M.DEFAULTS,{includePatternEvidence:true,includeComparisons:true});
   assert.equal(fourteen.items.length,14);
   const rules14=fourteen.items.map(r=>{
       register('fourteen',String(r.i),r.name,'myrules.js');
       return r.unknown?'?':r.ok?'p':'f';
   }).join('');
   if(prefix.length>=21){
     const last=prefix.at(-1);
     assert.equal(rules14[1],last.close<40?'p':'f');
     assert.equal(rules14[9],last.close>Math.max(...prefix.slice(-21,-1).map(b=>b.high))?'p':'f');
     checks.technicalComparisons+=2;
   }
   const r36=R.evaluateResearch36({stock:{code,bars:prefix},asOf:at});
   assert.ok(!r36.canTrade&&!r36.canNotify&&!r36.productionWeightsChanged&&r36.researchOnly);
   const rules36=r36.evaluations.map((r,k)=>{
     const spec=layout.strategies[k];
     register('research36',r.id,r.name,r.version);
     assert.equal(spec.id,r.id);
     assert.ok(r.experimental&&!r.productionEnabled&&r.predictionProbability===null);
     const seq=r.checks.map((c,m)=>{
       checks.total++;
       const t=spec.rules[m];
       assert.deepEqual([t.field,t.unit,t.op,t.value],[c.field,c.unit,c.op,c.threshold]);
       if(c.missing){assert.equal(c.pass,null);checks.unknown++;return null;}
       assert.equal(c.evidence.code,code);assert.equal(c.evidence.recordedAt,at);
       assert.equal(c.pass,cmp(c.value,c.op,c.threshold));checks.known++;
       if(c.field==='closeOver20'){
         const a=prefix.slice(-20),v=a.at(-1).close/(a.reduce((s,b)=>s+b.close,0)/20);
         assert.ok(Math.abs(c.value-v)<1e-9);checks.technicalComparisons++;
       }
       return c.pass;
     });
     const state=!spec.enabled?'disabled':seq.includes(null)?'insufficient_data':seq.includes(false)?'not_matched':'research_candidate';
     assert.equal(r.status,state);
     return short(r.status);
   }).join('');
   assert.deepEqual([shapes.length,rules14.length,rules36.length],[6,14,36]);
   rows.push({code,day,prefix:prefix.length,six:shapes,fourteen:rules14,research36:rules36,ruleHits:r36.matched,families:r36.families.filter(x=>x.selected).length});
   if(code===manifest.selection[0]&&day===days.at(-1)){
     const early=R.evaluateResearch36({stock:{code,bars:prefix},asOf:at-1});
     assert.equal(early.matched,0);
     details.push({day,asOf:at,catalogVersion:r36.catalogVersion,inputHash:r36.inputHash,configHash:r36.configHash,
       six:radar.patternChecks,fourteen:fourteen.items.map(({i,name,ok,unknown,note})=>({i,name,ok,unknown:!!unknown,note})),
       research36:r36.evaluations.map(r=>({id:r.id,status:r.status,checks:r.checks.map(c=>[c.field,c.op,c.threshold,c.value,c.pass,c.missing])})),
       firstKnownMinus1ms:early.evaluations.map(x=>x.status)});
   }
 }
}
const output={checks,registry,details,rows};
fs.writeFileSync(process.argv[2],JSON.stringify(output));
console.log(checks,rows.at(-1));
