'use strict';
// #168 SYS42. Node22, V6_BO. Import isolated original decisions into a new
// research workspace and check the exact source responsible for each hit.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const existing=fs.readFileSync(path.resolve('../docs/validation/fayo-1151-evidence/fields/matches_all.cjs'),'utf8');
const cut=existing.indexOf('async function main()');
assert.ok(cut>0);
const {days,archiveDay,archiveExperiment,S,context,at}=Function('require',existing.slice(existing.indexOf("'use strict';"),cut)+
  '\nreturn {days,archiveDay,archiveExperiment,S,context,at}')(req);
const {readStrategyMatches}=req('./src/core/strategy-match-history');
const callbacks=[],x=context({after:f=>callbacks.push(f)});
try{
 const day=days[0];
 archiveDay(x,day);
 const seed=S.readEvents(x.roots.workspaceRoot).find(r=>r.kind==='analysis');
 const base=seed.data,at=base.asOf;
 const cases=[];
 const add=(k,kind,change)=>cases.push([k,kind,change]);
 for(const [key,v] of Object.entries({canTrade:true,canNotify:true,productionWeightsChanged:true,researchOnly:false,
   withdrawn:true,revoked:true,invalidated:true,conflict:true,symbol:'600009',tradeDate:days[1],provider:'eastmoney',priceBasis:'qfq'}))
   add('report.'+key,'*',r=>r[key]=v);
 const system=(r,id)=>r.systems.find(s=>s.id===id),py=r=>system(r,'python');
 const cond=r=>r.conditions.find(c=>c.system==='python');
 const proof=r=>r.evidence.find(e=>e.id===cond(r).evidenceIds[0]);
 for(const [target,select,changes] of [
  ['system',py,{version:'other',known:1,total:30,coverageOnly:true,withdrawn:true,support:[]}],
  ['condition',cond,{status:'fail',value:'fail',version:'foreign',evidenceIds:['1'.repeat(64)],revoked:true}],
  ['evidence',proof,{symbol:'600009',receivedAt:at+1,availableAt:at+1,sourceTimestamp:at+1,value:'fail',withdrawn:true}],
  ['native',r=>r.nativeInputs.python,{symbol:'600009',knownAt:at+1,date:days[1],revoked:true}],
  ['round',r=>r.nativeInputs.python.rounds[0],{observedThrough:days[1],verdict:'fail',decisionAt:at+1}]
 ])for(const [k,v] of Object.entries(changes))add(target+'.'+k,'python',r=>select(r)[k]=v);
 add('unknown-to-pass','bazi',r=>system(r,'bazi').verdict='pass');
 add('partial-to-pass','fourteen',r=>system(r,'fourteen').verdict='pass');
 add('unknown-system','unregistered',r=>py(r).id='unregistered');
 add('withdrawn-gpt','gpt',r=>r.nativeInputs.gpt.withdrawn=true);
 add('future-gpt','gpt',r=>r.nativeInputs.gpt.knownAt=at+1);
 add('wrong-rule-id','rules',r=>r.research36.receiptHash='b'.repeat(64));
 add('revoked-rule','rules',r=>r.research36.revoked=true);
 add('rule-future','rules',r=>r.research36.publishedAt=at+1);
 const hits=[],missed=[];
 let controls=0;
 for(const [i,[name,kind,edit]] of [['original',null,()=>{}],...cases,['preserved',null,()=>{}]].entries()){
   const data=structuredClone(base);edit(data);
   const workspaceRoot=path.join(x.parent,'case-'+i);
   const saved=S.appendEvent(workspaceRoot,'analysis',data,{requestId:'independent-read',now:seed.recordedAt});
   const r=readStrategyMatches({...x.roots,workspaceRoot,tradeDate:data.tradeDate,now:Date.now(),limit:100});
   const rows=r.items.flatMap(s=>s.signals);
   const a=rows.filter(s=>s.kind==='analysis'||s.kind==='rules');
   assert.equal(S.readEvents(workspaceRoot)[0].hash,saved.hash);
   if(data.tradeDate===day)assert.ok(rows.some(s=>s.kind==='quant'));
   if(!kind){
    controls++;
    if(a.length!==3)missed.push(name);
    assert.deepEqual(a.map(s=>s.strategyId).sort(),['gpt','ma_trend','python']);
    for(const item of a){
     assert.equal(item.reference,saved.hash);
     assert.equal(item.at,at);
     assert.equal(item.basisDay,day);
     if(item.kind==='analysis'){
       assert.equal(item.version,system(base,item.strategyId).version);
       assert.deepEqual(item.conditions.map(c=>c.id),base.conditions.filter(c=>c.system===item.strategyId&&c.status==='pass').map(c=>c.id));
     }
    }
   }else if(a.some(s=>kind==='*'||s.kind===kind||s.strategyId===kind))hits.push(name);
 }
 console.log(JSON.stringify({controlled:true,dispatch:false,controls,denials:cases.length,missed,hits}));
 if(missed.length||hits.length)process.exitCode=1;
 }finally{for(const f of callbacks.reverse())f()}
