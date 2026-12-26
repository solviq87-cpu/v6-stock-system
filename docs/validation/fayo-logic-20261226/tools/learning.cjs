const path=require('node:path'),req=require('node:module').createRequire(path.resolve('server.js'));
const T=req('./src/core/total-taskbook-closure-runtime.cjs'),root=path.resolve('..');
const L=T.learningLoop(root,T.marketFoundation(root),T.businessLoop(root)).dailyLearning;
const rows=L.dailyReport.map((r,i,a)=>{
 let expected=null,joined=null,left=null,icUp=null,icDown=null;
 if(i){
  const before=a[i-1],last=new Map(before.candidateStates.map(x=>[x.id,x.state])),cur=new Map(r.candidateStates.map(x=>[x.id,x.state]));
  if(cur.size!==r.candidateStates.length)throw Error('duplicate candidate');
  expected=Array.from(last).filter(([id,state])=>cur.has(id)&&cur.get(id)!==state).length;
  joined=Array.from(cur.keys()).filter(k=>!last.has(k)).length;
  left=Array.from(last.keys()).filter(k=>!cur.has(k)).length;
  const pairs=r.factorEffect.map(f=>[before.factorEffect.find(x=>x.id===f.id)?.ic,f.ic]).filter(p=>p.every(Number.isFinite));
  icUp=pairs.filter(([x,y])=>x<=0&&y>0).length;icDown=pairs.filter(([x,y])=>x>0&&y<=0).length;
 }
 const q=r.patternChanges;
 return {day:r.day,states:r.candidateStates,expected,actual:q.candidateStateChanges,joined,left,icUp,icDown,details:q,
  correct:q.candidateStateChanges===expected&&q.added===joined&&q.dropped===left&&q.positiveIcEntries===icUp&&q.positiveIcExits===icDown};
});
const mismatches=rows.slice(1).filter(r=>r.actual!==r.expected).length;
console.log(JSON.stringify({mismatches,pairedDays:rows.length-1,allCorrect:rows.every(x=>x.correct),formalWeightsChanged:L.productionWeightsChanged,rows},null,1));
