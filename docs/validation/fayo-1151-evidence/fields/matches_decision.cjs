'use strict';
// #168 SYS42. Node22, V6_BO. Copy an isolated original freeze into a new
// private daily journal. A malformed selection must not suppress other sources.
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
 const archived=S.readEvents(path.join(x.roots.dailyRoot,day));
 const e=archived.find(v=>v.data.type==='daily-pick-freeze');
 const baseline=e.data,stamp=baseline.at;
 const changes=[
 ['decisionId',s=>s.decisionId='b'.repeat(64)],['security',s=>s.code='600010'],
 ['version',(_,v)=>v.rule='other-version'],['ruleFingerprint',(_,v)=>v.ruleFingerprint='f'.repeat(64)],
 ['quoteAfterFreeze',s=>s.quoteAt=stamp+1],['quotePrevDay',s=>s.quoteAt=stamp-86400000],
 ['receivedAfterFreeze',s=>s.receivedAt=stamp+1],['receivedBeforeQuote',s=>s.receivedAt=s.quoteAt-1],
 ['risk',s=>s.opposition.push({label:'量价',vote:'反对',missing:[]})],
 ['price',s=>s.price++],['source',s=>s.source='missing'],['basis',s=>s.priceBasis='qfq'],
 ['withdrawn',s=>s.withdrawn=true],['revoked',s=>s.revoked=true],['quality',s=>s.quality={usable:false}],
 ['conflict',s=>s.sourceConflict=true],['invalidated',s=>s.invalidated=true],
 ['condition',s=>s.evidence[0].value++],['futureCondition',s=>s.evidence[0].updatedAt=stamp+1],
 ['strategy',s=>s.strategies[0].id='another'],['missingStrategy',s=>s.strategies=[]],
 ['strategyLabel',s=>s.strategies[0].label='changed'],['omittedCondition',s=>s.evidence=[]],
 ['decisionStage',s=>s.decisionStage='blocked'],['status',(_,v)=>v.status='unavailable'],
 ['archiveKey',(_,v)=>v.key='a'.repeat(64)],
 ['freezeAfterReceipt',(_,v)=>v.at=e.recordedAt+1],['wrongDay',(_,v)=>v.day=days[1]],
 ['missingId',s=>delete s.decisionId],['notSelected',s=>s.role='control']
 ];
 const hits=[],missed=[];
 let controls=0;
 for(const [i,[name,edit,valid=false]] of [['original',()=>{},true],...changes,['restored',()=>{},true]].entries()){
  const data=structuredClone(baseline);
  edit(data.selected[0],data);
  const dailyRoot=path.join(x.parent,'reimport-'+i),partition=path.join(dailyRoot,day);
  const receipt=S.appendEvent(partition,'diagnostic',data,{requestId:'isolated-freeze',now:e.recordedAt});
  const r=readStrategyMatches({...x.roots,dailyRoot,tradeDate:day,now:Date.now(),limit:100});
  const rows=r.items.flatMap(s=>s.signals);
  const decisions=rows.filter(s=>s.kind==='decision');
  assert.ok(rows.some(s=>s.kind==='quant'));
  assert.equal(S.readEvents(partition)[0].hash,receipt.hash);
  if(valid){
   controls++;
   if(decisions.length!==2)missed.push(name);
   assert.deepEqual(decisions.map(s=>s.strategyId).sort(),['trend','volume']);
   for(const d of decisions){
    assert.equal(d.reference,receipt.hash);
    assert.equal(d.at,stamp);
    assert.equal(d.quoteAt,stamp-500);
    assert.equal(d.receivedAt,stamp-200);
    assert.equal(d.conditions[0].value,0);
    assert.equal(d.conditions[0].updatedAt,stamp);
    assert.equal(d.sourceId,data.selected[0].decisionId);
    assert.equal(d.version,data.rule);
    assert.equal(JSON.stringify(d).includes('PRIVATE'),false);
   }
  }else if(decisions.length)hits.push(name);
 }
 console.log(JSON.stringify({controlled:true,external:false,controls,denials:changes.length,missed,hits}));
 if(missed.length||hits.length)process.exitCode=1;
 }finally{for(const f of callbacks.reverse())f()}
