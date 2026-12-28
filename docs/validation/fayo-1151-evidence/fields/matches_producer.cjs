'use strict';
// #168 SYS42. Node22, V6_BO. Reimport controlled native publications using
// the original journal writer and check the stock, rule, receipt and withdrawal.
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
 const a=S.readEvents(path.join(x.roots.dailyRoot,day)).filter(e=>e.data.type==='daily-pick-producer-freeze');
 assert.equal(a.length,2);
 const stamp=a[0].data.capturedAt;
 const changes=[
 ['origin',r=>r.originalCode='600009'],['signal',r=>r.signalId='f'.repeat(64)],
 ['authority',r=>r.canObserve=false],['status',r=>r.status='contra'],['source-day',r=>r.sourceDay=days[1]],
 ['price',r=>r.raw.price++],['risk',r=>r.raw.risk='new-risk'],
 ['condition-value',r=>r.raw.conditionEvidence[0].value=1],
 ['condition-label',r=>r.raw.conditionEvidence[0].label='new-condition'],
 ['condition-id',r=>r.raw.conditionEvidence[0].id='new-rule'],
 ['condition-threshold',r=>r.raw.conditionEvidence[0].threshold=9],
 ['source',r=>r.raw.researchEvidence.source=r.researchEvidence.source='other'],
 ['receipt',r=>r.raw.researchEvidence.receivedAt=r.researchEvidence.receivedAt=stamp-1],
 ['future',r=>r.raw.researchEvidence.receivedAt=r.researchEvidence.receivedAt=stamp+1],
 ['withdrawn',r=>r.researchEvidence.withdrawn=true],['revoked',r=>r.researchEvidence.revoked=true],
 ['unavailable',r=>r.researchEvidence.available=false],['incomplete',r=>r.researchEvidence.partial=true],
 ['provenance',r=>r.researchEvidence.quality={simulated:true}],
 ['record-after-write',(_,d)=>d.capturedAt=a[0].recordedAt+1],
 ['wrong-day',(_,d)=>d.sourceDay=days[1]],['wrong-declared',(_,d)=>d.declaredSourceDay=days[1]],
 ['not-published',(_,d)=>d.publicationStatus='withdrawn'],
 ['context',(_,d)=>d.sourceContext={day,stale:true,withdrawn:true}],
 ['fingerprint',(_,d)=>d.ruleFingerprint='c'.repeat(64)],
 ['empty-publication',(_,d)=>d.publicationStatus='published-empty-unconfirmed'],
 ['ordinal',r=>r.ordinal++],['key',(_,d)=>d.key='d'.repeat(64)],
 ['understated-selected',(_,d)=>d.coverage.selected=0],
 ['miscounted',(_,d)=>d.sourceRowCount++]
 ];
 const withdraw=[
 ['code',w=>w.code='600001'],['wrong-day',w=>w.sourceDay=days[1]],
 ['reason',w=>w.reason='unconfirmed'],['wrong-producer',(_,d)=>d.producer='other'],
 ['partial',(_,d)=>d.completePublishedList=false],['undeclared',(_,d)=>d.declaredCompletePublishedList=false],
 ['different-source',(_,d)=>d.sourceDay=days[1]],['before-publish',(_,d)=>d.capturedAt=stamp-1],
 ['inactive',(_,d)=>d.publicationStatus='withdrawn'],
 ['contradicted',(_,d)=>d.rows[0].raw.researchEvidence.withdrawn=true],
 ['wrong-signal',w=>w.signalId=a[0].data.rows[1].signalId],
 ['duplicate',(_,d)=>d.withdrawn.push({...d.withdrawn[0],code:'600001'})]
 ];

 const hits=[],missed=[],falseWithdrawals=[];
 let serial=0,controls=0;
 function probe(name,edit,both=false,valid=false){
  const dailyRoot=path.join(x.parent,'isolated-'+(++serial)),part=path.join(dailyRoot,day);
  const first=structuredClone(a[0].data),second=structuredClone(a[1].data);
  if(!both)edit(first.rows[0],first);
  const e=S.appendEvent(part,'diagnostic',first,{requestId:a[0].requestId,now:a[0].recordedAt});
  if(both){
   second.withdrawn[0].from=e.hash;
   edit(second.withdrawn[0],second);
   S.appendEvent(part,'diagnostic',second,{requestId:a[1].requestId,now:a[1].recordedAt});
  }
  const view=readStrategyMatches({...x.roots,dailyRoot,tradeDate:day,now:Date.now(),limit:100});
  const rows=view.items.flatMap(i=>i.signals);
  assert.ok(rows.some(s=>s.kind==='quant'));
  const pool=rows.filter(s=>s.kind==='pool'),entries=pool.filter(s=>s.reference===e.hash);
  if(valid){
   controls++;
   const r=entries.find(s=>s.sourceId===first.rows[0].signalId);
   if(entries.length!==2||pool.length!==(both?3:2)||r?.at!==stamp||r?.conditions?.[0].value!==0||
      r.state!==(both?'已被后续名单撤回':'原时点入选')||entries.filter(s=>s.state==='已被后续名单撤回').length!==(both?1:0))missed.push(name);
  }else if(both){
   if(entries.some(s=>s.state==='已被后续名单撤回'))falseWithdrawals.push(name);
  }else if(entries.some(s=>s.sourceId===first.rows[0].signalId))hits.push(name);
 }
 probe('native',()=>{},false,true);
 probe('replacement',()=>{},true,true);
 for(const [name,edit] of changes)probe(name,edit);
 for(const [name,edit] of withdraw)probe(name,edit,true);
 probe('restored',()=>{},true,true);
 console.log(JSON.stringify({controlled:true,dispatch:false,controls,denials:changes.length,withdrawals:withdraw.length,missed,hits,falseWithdrawals}));
 if(missed.length||hits.length||falseWithdrawals.length)process.exitCode=1;
  }finally{for(const f of callbacks.reverse())f()}
