'use strict';
// Replays same native functions with actual late observation clocks. Stores per-symbol details only in the private path.
const fs=require('node:fs'),crypto=require('node:crypto'),z=require('node:zlib'),path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const P=req('./src/core/radar-pattern-execution.js'),M=req('./myrules.js'),R=req('./src/strategy/research36.js'),A=req('./src/strategy/a-share-patterns.js');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),read=p=>fs.readFileSync(p),O=__dirname,D=process.env.FAYO_PRIVATE;
const packed=read(path.join(D,'extended.json.gz')),plan=read(path.join(O,'panel-plan.json'));
assert.equal(sha(packed),'63e4754b6fbcdfb979b80cb241db6c5f368f24f314d5b0ffaa3cce94e0cb2112');
assert.equal(sha(plan),'03ef9bb51bcd241f6b40d3c7df4a780832e613ec277ffb26dfb605ba23ce61e0');
const X=JSON.parse(z.gunzipSync(packed)),days=X.calendar,memoBytes=read(process.argv[2]),memo=JSON.parse(memoBytes);
const sample=Number(process.argv[3])||0;
if(!sample)assert.deepEqual(memo.days,days);
const cutoff=Object.fromEntries(days.map(d=>{
 const q=X.sources.filter(x=>x.name.startsWith('quotes')&&x.name.slice(6,16)<=d&&x.name.slice(16,26)>=d);
 assert.equal(q.length,1);return [d,Date.parse(q[0].knownAt)];
}));
const rowFail=(r,prior,c,d)=>{
 if(!r)return 'absent';
 if(!(r[7]>0&&r[8]>0))return 'suspended_or_no_amount';
 if(/ST|退/i.test(r[0]))return 'flagged';
 if(!(r[1]>0&&r[3]>=Math.max(r[2],r[5])&&r[4]<=Math.min(r[2],r[5])&&r[4]>0))return 'invalid';
 if(r[3]>Math.floor((11*r[1]+5)/10)||r[4]<Math.floor((9*r[1]+5)/10))return 'outside_ordinary_limit';
 if(memo.events[d]?.includes(c))return 'ex_memo';
 if(prior&&prior[5]!==r[1])return 'reference_break';
 return null;
};
const source='szse-1815-stock-snapshot-all-trades',catalog=R.getCatalog(),mapped={six:[],fourteen:[],research36:[],scan:[]};
const fields={},record=(o,k)=>o[k]=(o[k]??0)+1,flags={},rows=[],earliestCheck=[],checks={known:0,missing:0,exposure:0,positiveBeforeOriginalCutoff:0};
const codeStatus=(r)=>({pass:'p',fail:'f',unknown:'?',matched:'p',not_matched:'f',insufficient_data:'?',disabled:'?',research_candidate:'p'})[r.status];
const types={six:6,fourteen:14,research36:36,scan:17};
const versions=Object.fromEntries(['src/core/radar-pattern-execution.js','myrules.js','src/strategy/research36.js','src/strategy/a-share-patterns.js'].map(f=>[f,sha(read(f))]));
const shape=(key,list)=>{
 assert.equal(list.length,types[key]);
 if(!mapped[key].length)mapped[key]=list.map(q=>({ref:String(q.id||q.i),name:q.name||q.label||q.kind,version:q.version??versions[key==='fourteen'?'myrules.js':'src/strategy/a-share-patterns.js']}));
 return list.map((q,j)=>{assert.equal(mapped[key][j].ref,String(q.id||q.i));return key==='fourteen'?(q.unknown?'?':q.ok?'p':'f'):codeStatus(q)}).join('');
};
const maxClock=Math.max(...Object.values(cutoff)),bench=performance.now();
let i=0;
for(const code of X.codes.slice(0,sample||undefined)){
 let prefix=[];
 const all=X.prices[code];
 for(let j=0;j<days.length;j++){
  const day=days[j],r=all[j],fail=rowFail(r,all[j-1],code,day);
  if(fail)prefix=[];
  else{
   const at=cutoff[day];assert.ok(at>Date.parse(day+'T16:00:00+08:00'));
   prefix.push({code,date:day,open:r[2]/100,high:r[3]/100,low:r[4]/100,close:r[5]/100,pct:r[6]/100,volume:r[7],amount:r[8],
    observedAt:at,availableAt:at,recordedAt:at,final:true,priceBasis:'unadjusted',source});
  }
  if(j<24)continue;
  record(flags,fail??'valid');
  let o={code,day,prefix:prefix.length,fail,six:'?'.repeat(6),fourteen:'?'.repeat(14),research36:'?'.repeat(36),scan:'?'.repeat(17),families:null};
  if(prefix.length){
   const stock={code,name:r[0],price:r[5]/100},radar={};
   P.capturePatternChecks(radar,{stock,rows:prefix});
   o.six=shape('six',radar.patternChecks);
   const ev=M.evaluateOne({stock,rows:prefix},M.DEFAULTS,{includePatternEvidence:true,includeComparisons:true});
   o.fourteen=shape('fourteen',ev.items);
   const set={code,bars:prefix},z=R.evaluateResearch36({stock:set,asOf:maxClock});
   assert.ok(z.researchOnly&&!z.canTrade&&!z.canNotify&&!z.productionWeightsChanged);
   o.research36=shape('research36',z.evaluations);
   o.families=z.families.filter(f=>f.selected).length;
   for(const [k,p] of z.evaluations.entries()){
     const t=catalog.strategies[k];
     assert.equal(p.id,t.id);assert.equal(p.checks.length,t.rules.length);
     assert.ok(!p.productionEnabled&&p.experimental&&p.predictionProbability===null);
     let need=false,no=false;
     for(let q=0;q<p.checks.length;q++){
      const a=p.checks[q],b=t.rules[q];assert.equal(a.field,b.field);assert.equal(a.op,b.op);assert.equal(a.unit,b.unit);
      const flag=a.missing?'unknown':a.pass?'pass':'fail';
      const key=p.id+'|'+a.field;fields[key]??={};record(fields[key],flag);
      if(a.missing){checks.missing++;need=true;assert.equal(a.pass,null)}
      else{
       checks.known++;assert.equal(a.evidence.code,code);assert.ok(a.evidence.recordedAt<=maxClock);
       if(a.evidence.observedAt<=Date.parse(day+'T16:00:00+08:00'))checks.positiveBeforeOriginalCutoff++;
       if(a.pass===false)no=true;
      }
     }
     assert.equal(p.status,!t.enabled?'disabled':need?'insufficient_data':no?'not_matched':'research_candidate');
   }
   if(prefix.length>=3){
    const y=A.detectPatterns({symbol:code,bars:prefix});assert.equal(y.usable,true,[code,day,y.reason].join('|'));
    o.scan=shape('scan',y.checks);
   }
   if(j===83&&prefix.length>=27){
    const before=R.evaluateResearch36({stock:set,asOf:Date.parse(day+'T16:00:00+08:00')});
    assert.equal(before.matched,0);checks.exposure++;
   }
  }
  for(const k in types)assert.equal(o[k].length,types[k]);
  rows.push(o);
 }
 if(++i%100===0)console.log(i,Math.round((performance.now()-bench)/1000));
}
assert.equal(checks.positiveBeforeOriginalCutoff,0);
const summary={version:process.version,plan:sha(plan),archive:sha(packed),memo:sha(memoBytes),versions,calendar:[days[24],days.at(-1)],firstReceipt:new Date(Math.min(...Object.values(cutoff))).toISOString(),lastReceipt:new Date(maxClock).toISOString(),catalogVersion:catalog.version,symbols:i,days:60,cells:rows.length,flags,checks,mapped,fields};
const name=sample?'panel-pilot.json.gz':'panel.json.gz';
const blob=z.gzipSync(JSON.stringify({summary,rows}));
fs.writeFileSync(path.join(D,name),blob);
console.log({elapsedS:(performance.now()-bench)/1000,checks,flags,hash:sha(blob),last:rows.at(-1)});
