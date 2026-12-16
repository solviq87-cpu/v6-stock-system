'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto');
const {digest}=require('../src/core/research-workspace-store');
const {executeDtlIncrementalRerun:execute}=require('../src/core/dtl-data-receipt-readiness');
const {prepareDtlRerun,settleDtlRerun,dtlPerception,readState}=require('../src/core/dtl-rerun-schedule');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const hash=x=>sha(JSON.stringify(x));
const date='2026-12-01',days=[date,'2026-12-02','2026-12-03','2026-12-04','2026-12-07'];
const clock=(day,hhmm='16:00:00')=>Date.parse(day+'T'+hhmm+'+08:00');
const asOf=clock('2026-12-18');
const id=i=>'60000'+i;
function base(key,fields={}){
 return {source:'fixture-source',datasetId:'fixture-v1',receiptHash:sha(key),knownAt:asOf-2000,recordedAt:asOf-1000,
  coverageStart:date,coverageEnd:date,denominator:1,observedCount:1,...fields};
}
function snapshot(tradeDate,over={}){
 return {tradeDate,source:'fixture-source',licenseScope:'historical-research',snapshotScope:'close',
  receiptHash:sha(tradeDate),knownAt:clock(tradeDate),recordedAt:clock(tradeDate),
  priceBasis:'unadjusted',universeBasis:'sample',indexId:'index',indexChangePct:1,
  advancers:40,decliners:50,flat:10,universeCount:100,turnoverAmount:1000000,turnoverScope:'sample',turnoverUnit:'CNY',
  ...over};
}
function archivedWindow(row,{target=days[1],last=9,sequence=1,previousHash=null,recordedAt=clock(target),withdrawn=false}={}){
 const ohlc={open:10,high:12,low:8,close:last},observationHash=sha(row.code+target+recordedAt);
 const data={symbol:row.code,provider:row.source,priceBasis:'unadjusted',asOf:recordedAt,observationHash,
  bars:[{...ohlc,date:target,volume:100,knownAt:recordedAt,corporateAction:false,corporateActionKnownAt:recordedAt}],
  ...(withdrawn?{withdrawn:true}:{})};
 const body={schemaVersion:1,sequence,revision:sequence,previousHash,requestId:'analysis_'+sequence,
  kind:'analysis',data,recordedAt,researchOnly:true,canTrade:false,
  canNotify:false,productionWeightsChanged:false,inputHash:digest({kind:'analysis',data})};
 const archiveHash=digest(body),text=JSON.stringify({...body,hash:archiveHash});
 return {archive:{text,sha256:sha(text)},window:{days:1,target,status:'observed',source:row.source,receivedAt:recordedAt,
  archiveHash,observationHash,changePct:100*(last/row.price-1),ohlc}};
}
function fixtures(){
 const scopes={};
 const use=(key,fields,payload,observationCount)=>{scopes[key]={receipt:base(key,fields),payload,observationCount};};
 const document='Held source rights scope for fixture';
 use('source-scope-receipt',{source:'eastmoney',licenseScope:'historical-research',priceBasis:'unadjusted'},{
  calendar:[date],snapshots:[snapshot(date,{source:'eastmoney'})],licenseDocument:document,
  commercialLedger:{schemaVersion:1,mode:'operator-declared-source-commercial-evidence',records:[
   {routeId:'eastmoney',licenses:[{status:'declared-permitted',scope:'historical-research',observedAt:clock(date),
    effectiveAt:clock(date),expiresAt:null,documentSha256:sha(document)}],costs:[]}]}
 },1);
 const method={id:'original-method',version:'v1',thresholds:{fadePct:1,volumeSpikeMultiple:2}};
 const bars=[565,570,571].map((minute,i)=>({source:'fixture-source',symbol:id(1),date,minute,
  knownAt:clock(date,'00:00:00')+minute*60000,price:[10,11,10][i],prevClose:9,volume:100,volumeUnit:'shares',
  priceBasis:'unadjusted',phase:['auction','open','minute'][i]}));
 use('auction-minute-method-receipt',{methodId:method.id,methodVersion:method.version,methodHash:hash(method)},{method,bars},1);
 const root='policy-original';
 const documents=[root,'policy-correction'].map((name,i)=>({id:name,subject:'policy',type:i?'correction':'original',
  supersedes:i?root:null,revision:i+1,source:'fixture-source',date,knownAt:clock(date)+i,
  publishedAt:clock(date)-1000+i,originalDocument:name,originalDocumentSha256:sha(name)}));
 use('event-original-receipt',{eventId:root,revision:2},{subject:'policy',licenseScope:'historical-research',documents},2);
 const breed='breadth',declaration='Held original declared extreme end for fixture';
 const recoveryDays=days.slice(0,3);
 const contract={id:'recovery-original',version:'v1',dimensions:[breed],thresholds:{breadth:{direction:'at-or-above',value:.5}}};
 use('recovery-contract-receipt',{contractId:contract.id,contractVersion:contract.version,dimensions:contract.dimensions,coverageEnd:recoveryDays.at(-1)},{
  contract,anchor:{kind:'extreme-end',date,source:'fixture-source',knownAt:clock(date),originalDeclaration:declaration,receiptHash:sha(declaration)},
  tradeDates:recoveryDays,dimensions:{breadth:recoveryDays.map((date,i)=>({date,source:'fixture-source',scope:'sample',unit:'ratio',
   version:'v1',receiptHash:sha(date+'-recovery'),knownAt:clock(date),value:[.2,.6,.7][i]}))}
 },1);
 const quote={code:id(1),date,open:10,priceBasis:'unadjusted',isST:false,suspended:false,tradable:true,
  statusKnownAt:clock(date,'09:15:00'),limitKnownAt:clock(date,'09:15:00')};
 use('trading-rule-contract-receipt',{ruleVersion:'dated-a-share-v1',boardTypes:['main'],stHandling:'historical'},{
  ruleVersion:'dated-a-share-v1',stHandling:'historical',sessions:[{date,source:'fixture-source',knownAt:clock(date),
   stock:{code:id(1),market:'main'},bar:quote,prior:{code:id(1),date:'2026-11-30',close:10,priceBasis:'unadjusted',
    knownAt:clock('2026-11-30')}}]
 },1);
 const at=clock(date,'10:00:00'),receiptAt=at-1000,decisionId=sha('decision');
 const frozen={code:id(1),role:'selected',decisionId,price:10,quoteAt:receiptAt,receivedAt:receiptAt+100,
  source:'fixture-source',priceBasis:'unadjusted',score:75};
 const frozenData={type:'daily-pick-freeze',day:date,at,selected:[frozen],controls:[]};
 const body={schemaVersion:1,sequence:1,kind:'diagnostic',data:frozenData,recordedAt:at+1,researchOnly:true,canTrade:false,
  canNotify:false,productionWeightsChanged:false,inputHash:digest({kind:'diagnostic',data:frozenData})};
 const freezeHash=digest(body);
 const control={...frozen,code:id(2),role:'blocked',exclusionKind:'weather-position-cap',
  decisionStage:'decision-board-control',reason:'Current weather limits positions',frozenWeather:{day:date,cap:'空仓'}};
 delete control.decisionId;
 const controlData={...frozenData,status:'unavailable',rule:'original-v1',ruleFingerprint:sha('original-rules'),selected:[],controls:[control]};
 const controlBody={...body,data:controlData,inputHash:digest({kind:'diagnostic',data:controlData})};
 const controlJson=JSON.stringify({...controlBody,hash:digest(controlBody)});
 use('producer-exclusion-receipt',{symbol:control.code,controlIndex:0,exclusionKind:control.exclusionKind,
  freezeEventFileSha256:sha(controlJson)},{freezeEvent:{text:controlJson,sha256:sha(controlJson)}},1);
 const calendar={source:'calendar',tradeDates:days,hash:hash(days)};
 const observed=archivedWindow(frozen,{last:11});
 scopes['frozen-cohort-maturity']={receipt:{calendar,frozen:[{signalDate:date,freezeHash,horizons:[1]}]},
  payload:{calendar,freezeEvents:[{...body,hash:freezeHash}],archiveEvents:[observed.archive],
   reviews:[{day:date,rows:[{...frozen,freezeHash,at,freezeRecordedAt:at+1,windows:[observed.window]}]}]},
  observationCount:1};
 const snapshots=days.map(d=>snapshot(d));
 use('long-window-regime-accumulation',{scope:'sample',indexId:'index',coverageEnd:days.at(-1),denominator:5,observedCount:5,
  rows:snapshots.map(s=>({date:s.tradeDate,advancers:s.advancers,decliners:s.decliners,turnover:s.turnoverAmount}))},
  {calendar:days,snapshots,regimeRows:days.map(d=>({date:d,source:'fixture-source',knownAt:clock(d),
   definitionFingerprint:sha('regime-definition'),regime:'unknown'}))},5);
 const eventAt=clock(date,'09:30:00')+1000;
 const minuteRows=[{date,minute:570,source:'fixture-source',knownAt:eventAt,recordedAt:eventAt+1000,receiptHash:sha('minute')}];
 use('intraday-minute-clock',{rows:minuteRows,expectedMinutesPerDay:1},{
  minuteRows,events:[{eventId:'response',eventAt,detectedAt:eventAt+100,minuteReceiptHash:minuteRows[0].receiptHash,
   eventReceiptHash:sha('response')}]
 },1);
 const styleRows=Array.from({length:6},(_,i)=>({symbol:id(i),signalAt:at,freezeHash:sha('style-freeze'),
  sizeEvidence:{symbol:id(i),tradeDate:date,source:'fixture-source',datasetId:'fixture-v1',evidenceId:'cap-'+i,
   basis:'total-market-cap',unit:'CNY',valueYuan:1000000+i*100,observedAt:at-10,knownAt:at-5}}));
 use('style-membership-pit',{styleBasis:'total-market-cap'},
  {cohorts:[{day:date,freezeHash:sha('style-freeze'),rows:styleRows}]},6);
 const secondDates=['2026-12-08','2026-12-09','2026-12-10','2026-12-11','2026-12-14'];
 const pairPeriod=(dates,offset)=>({scope:{periodStart:dates[0],periodEnd:dates.at(-1),
  symbols:[id(offset),id(offset+1)],receiptHash:sha('ablation-'+offset)},
  pairs:dates.map((d,i)=>({day:d,knownAt:clock(d),symbol:id(offset+i%2),baseline:2+i/100,ablated:1,
   baselineReceiptHash:sha(d+'base'),ablatedReceiptHash:sha(d+'ablated')}))});
 const periods=[pairPeriod(days,0),pairPeriod(secondDates,2)];
 const ablation={kind:'factor',subjectId:'quality',benchmarkId:'same-bench',executionBasis:'paper',costBasis:'fixed',minSample:5};
 scopes['ablation-independent-sample']={receipt:{reference:periods[0].scope,independent:periods[1].scope},
  payload:{periods,method:{...ablation,definitionHash:hash(ablation)}},observationCount:10};
 return scopes;
}
function setup(t,entries){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-remaining-'));
 t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
 const evidence={},files={};
 for(const [key,data] of Object.entries(entries)){
  const file=path.join(dir,key+'.json');
  const raw=JSON.stringify({schemaVersion:1,mode:'v6-dtl-original-research-rerun-input',originalKey:key,
   researchOnly:true,canTrade:false,originalReceipt:data.receipt,payload:data.payload});
  fs.writeFileSync(file,raw,{mode:0o600});
  files[key]=file;
  evidence[key]={...data.receipt,originalEvidenceFile:file,originalFileSha256:sha(raw)};
 }
 const section={evidenceFile:path.join(dir,'config-evidence.json'),journalDir:path.join(dir,'journal')};
 const schedule=rows=>fs.writeFileSync(section.evidenceFile,
  JSON.stringify({schemaVersion:1,mode:'v6-dtl-rerun-evidence',evidence:rows}),{mode:0o600});
 schedule(evidence);
 return {section,evidence,files,schedule};
}

test('bounded inputs run through their original research adapters and seal measured dispatch',async t=>{
 const examples=fixtures(),f=setup(t,examples),prepared=prepareDtlRerun(f.section,{now:asOf});
 for(const key of Object.keys(examples))assert.equal(prepared.current.rows.find(r=>r.key===key).status,'ready-to-consume',key);
 const observed={};
 const consumers=Object.fromEntries(Object.entries(prepared.arg.consumers).map(([key,entry])=>[key,{
  ...entry,consume(args){const result=entry.consume(args);observed[key]=result.projection;return result;}
 }]));
 prepared.arg.consumers=consumers;
 const dispatch=await execute(prepared.arg);
 assert.equal(dispatch.status,'completed',JSON.stringify(dispatch.results));
 assert.equal(dispatch.results.length,Object.keys(examples).length);
 for(const r of dispatch.results){
  assert.equal(r.status,'completed',r.key);
  assert.equal(r.originalProjection.observations,examples[r.key].observationCount,r.key);
  assert.equal(r.originalProjection.originalFileSha256,f.evidence[r.key].originalFileSha256);
  assert.equal(r.originalProjection.projectionSha256,hash(observed[r.key]));
 }
 assert.equal(observed['source-scope-receipt'].license.currentDeclaredStatus,'declared-permitted');
 assert.equal(observed['source-scope-receipt'].sourceLicenceCertified,false);
 assert.equal(observed['producer-exclusion-receipt'].identity.decisionId,null);
 assert.equal(observed['producer-exclusion-receipt'].identity.controlIndex,0);
 assert.equal(observed['producer-exclusion-receipt'].observedOutcome,false);
 assert.equal(observed['auction-minute-method-receipt'].symbols[0].openPrice,11);
 assert.equal(observed['event-original-receipt'].effectiveId,'policy-correction');
 assert.equal(observed['recovery-contract-receipt'].order[0].recoveredDate,days[1]);
 assert.deepEqual(observed['trading-rule-contract-receipt'].map(row=>[row.buy.boundary,row.sell.boundary,row.actualFillVerified]),[[11,9,false]]);
 assert.equal(observed['frozen-cohort-maturity'][0].returnBasis,'gross-price-change-not-net-return');
 assert.equal(observed['frozen-cohort-maturity'][0].denominator.eligibleRows,1);
 assert.equal(observed['long-window-regime-accumulation'].direction.knownSessions,5);
 assert.equal(observed['long-window-regime-accumulation'].regimes.unknownSessions,5);
 assert.equal(observed['intraday-minute-clock'].segmentSummary['eventAt->detectedAt'].medianMs,100);
 assert.deepEqual(observed['style-membership-pit'][0].groups.map(g=>g.members.length),[3,3]);
 assert.deepEqual(observed['ablation-independent-sample'].map(result=>result.assessment.status),['descriptive-only','descriptive-only']);
 const file=path.join(f.section.journalDir,'dtl-rerun-result-'+dispatch.planFingerprint+'.json');
 assert.deepEqual(JSON.parse(fs.readFileSync(file)).results,dispatch.results);
 assert.equal(settleDtlRerun(f.section,{now:asOf,prepared,dtlDispatch:dispatch}).dtlStateAdvanced,true);
 f.schedule({});
 const next=prepareDtlRerun(f.section,{now:asOf}),withdraw=await execute(next.arg);
 assert.equal(withdraw.status,'completed');
 assert.equal(withdraw.results.length,Object.keys(examples).length);
 assert.ok(withdraw.results.every(r=>r.action==='withdraw'&&r.consumerStatus==='original-readonly-projection-withdrawn'));
 assert.equal(settleDtlRerun(f.section,{now:asOf,prepared:next,dtlDispatch:withdraw}).dtlStateAdvanced,true);
 assert.ok(fs.existsSync(file));
 for(const [key,file] of Object.entries(f.files))assert.equal(sha(fs.readFileSync(file)),f.evidence[key].originalFileSha256,key);
});

test('unmatched or replaced original cannot advance a ready key',async t=>{
 const key='event-original-receipt',example=fixtures()[key];
 const f=setup(t,{[key]:example}),prepared=prepareDtlRerun(f.section,{now:asOf});
 const before=dtlPerception(f.section);
 const dispatch=await execute(prepared.arg);
 assert.equal(dispatch.status,'completed');
 fs.appendFileSync(f.files[key],'\n');
 assert.notDeepEqual(dtlPerception(f.section),before);
 assert.equal(settleDtlRerun(f.section,{now:asOf,prepared,dtlDispatch:dispatch}).dtlStateAdvanced,false);
 assert.equal(readState(f.section).status,'no-state');
 const wrong={...example,payload:{...example.payload,documents:example.payload.documents.map(d=>({...d,originalDocument:'replacement'}))}};
 const bad=setup(t,{[key]:wrong}),mismatch=prepareDtlRerun(bad.section,{now:asOf});
 const blocked=await execute(mismatch.arg);
 assert.equal(blocked.status,'completed-with-failures');
 assert.equal(blocked.results[0].originalProjection,undefined);
 assert.equal(settleDtlRerun(bad.section,{now:asOf,prepared:mismatch,dtlDispatch:blocked}).dtlStateAdvanced,false);
 assert.equal(readState(bad.section).status,'no-state');
});

test('producer control identity cannot be reassigned or upgraded to a fabricated central decision',async t=>{
 const key='producer-exclusion-receipt',source=fixtures()[key];
 for(const change of [{controlIndex:1},{symbol:id(4)},{decisionId:sha('fabricated'),freezeHash:sha('fabricated-freeze')}]){
  const f=setup(t,{[key]:{...source,receipt:{...source.receipt,...change}}});
  const prepared=prepareDtlRerun(f.section,{now:asOf});
  assert.equal(prepared.current.rows.find(r=>r.key===key).status,'ready-to-consume');
  const result=await execute(prepared.arg);
  assert.equal(result.status,'completed-with-failures');
  assert.equal(result.results[0].originalProjection,undefined);
  assert.equal(settleDtlRerun(f.section,{now:asOf,prepared,dtlDispatch:result}).dtlStateAdvanced,false);
 }
});

test('producer observed outcome uses the original receive clock and next exchange session',async t=>{
 const key='producer-exclusion-receipt',source=fixtures()[key],event=JSON.parse(source.payload.freezeEvent.text);
 const row=event.data.controls[0],observed=archivedWindow(row);
 const attempt=async({rowOverrides={},window=observed.window,archives=[observed.archive]}={})=>{
  const reviewRow={...row,freezeHash:event.hash,at:event.data.at,freezeRecordedAt:event.recordedAt,windows:[window],...rowOverrides};
  const f=setup(t,{[key]:{...source,payload:{...source.payload,reviewRow,archiveEvents:archives}}});
  const prepared=prepareDtlRerun(f.section,{now:asOf});
  return {f,prepared,result:await execute(prepared.arg)};
 };
 const valid=await attempt();
 assert.equal(valid.result.status,'completed');
 assert.equal(valid.result.results[0].originalProjection.observations,1);
 const t2=archivedWindow(row,{target:days[2]});
 const withdrawal=archivedWindow(row,{withdrawn:true,sequence:2,previousHash:observed.window.archiveHash,recordedAt:clock(days[1])+100});
 for(const change of [{rowOverrides:{receivedAt:event.data.at+1}},{rowOverrides:{decisionId:sha('fabricated')}},
  {window:t2.window,archives:[t2.archive]},{archives:[]},{window:{...observed.window,changePct:10,ohlc:{...observed.window.ohlc,close:11}}},
  {archives:[observed.archive,withdrawal.archive]}]){
  const {f,prepared,result}=await attempt(change);
  assert.equal(result.status,'completed-with-failures');
  assert.equal(settleDtlRerun(f.section,{now:asOf,prepared,dtlDispatch:result}).dtlStateAdvanced,false);
 }
});

test('frozen cohort can replay the archived observation but rejects a substituted or missing original',async t=>{
 const key='frozen-cohort-maturity',source=fixtures()[key],review=source.payload.reviews[0],row=review.rows[0];
 const window=row.windows[0],replacement={...window,observationHash:sha('replacement')};
 const attempt=async(payload)=>{
  const f=setup(t,{[key]:{...source,payload}}),prepared=prepareDtlRerun(f.section,{now:asOf});
  return {f,prepared,result:await execute(prepared.arg)};
 };
 assert.equal((await attempt(source.payload)).result.status,'completed');
 for(const payload of [{...source.payload,archiveEvents:[]},
  {...source.payload,reviews:[{...review,rows:[{...row,windows:[replacement]}]}]}]){
  const {f,prepared,result}=await attempt(payload);
  assert.equal(result.status,'completed-with-failures');
  assert.equal(settleDtlRerun(f.section,{now:asOf,prepared,dtlDispatch:result}).dtlStateAdvanced,false);
 }
});

test('frozen cohort eligibility and observed horizons come from their verified originals',async t=>{
 const key='frozen-cohort-maturity',source=fixtures()[key],review=source.payload.reviews[0],row=review.rows[0];
 const original=source.payload.freezeEvents[0];
 const changeFreeze=patch=>{
  const {hash:ignored,...body}=original;
  const data={...body.data,selected:[{...body.data.selected[0],...patch}]};
  const revised={...body,data,inputHash:digest({kind:body.kind,data})};
  return {...revised,hash:digest(revised)};
 };
 const attempt=async (bindings,rows)=>{
  const frozen=bindings.map(([entry,horizons])=>({signalDate:date,freezeHash:entry.hash,horizons}));
  const receipt={...source.receipt,frozen};
  const payload={...source.payload,freezeEvents:bindings.map(([entry])=>entry),
   method:{edges:[70]},reviews:[{...review,rows}]};
  const f=setup(t,{[key]:{...source,receipt,payload}}),prepared=prepareDtlRerun(f.section,{now:asOf});
  const adapter=prepared.arg.consumers[key],current=prepared.current.rows.find(r=>r.key===key);
  const consumed=adapter.consume({row:current,researchOnly:true,canTrade:false});
  return {f,prepared,consumed,result:await execute(prepared.arg)};
 };
 const known=changeFreeze({strategyAt:row.at-2});
 const valid=await attempt([[known,[1]]],[{...row,freezeHash:known.hash}]);
 assert.equal(valid.result.status,'completed');
 assert.equal(valid.consumed.projection[0].denominator.eligibleRows,1);
 const altered=await attempt([[known,[1]]],[{...row,freezeHash:known.hash,strategyAt:row.at-1}]);
 assert.equal(altered.result.status,'completed-with-failures');
 for(const patch of [{strategyAt:row.at+1},{strategyAt:'invalid'},{withdrawn:true}]){
  const rejected=changeFreeze(patch);
  const {f,prepared,result}=await attempt([[rejected,[1]]],[{...row,freezeHash:rejected.hash}]);
  assert.equal(result.status,'completed-with-failures');
  assert.equal(settleDtlRerun(f.section,{now:asOf,prepared,dtlDispatch:result}).dtlStateAdvanced,false);
 }
 const other=changeFreeze({code:id(2),decisionId:sha('second-decision')});
 const thirdDay=days[3],extra={...row.windows[0],days:3,target:thirdDay,receivedAt:clock(thirdDay),
  windowEvidenceVersion:'complete-original-window-v1',windowEvidenceDates:days.slice(1,4)};
 const both=await attempt([[known,[1]],[other,[3]]],[{...row,freezeHash:known.hash,windows:[...row.windows,extra]},
  {...row,code:id(2),decisionId:other.data.selected[0].decisionId,freezeHash:other.hash,windows:[{days:3,target:thirdDay,status:'missing-bar'}]}]);
 assert.equal(both.result.status,'completed');
 assert.equal(both.consumed.projection.find(p=>p.horizonDays===3).calibration.buckets[1].matured,0);
});

test('long-window explicit metadata binds to the original series without requiring optional fields',async t=>{
 const key='long-window-regime-accumulation',source=fixtures()[key],original=source.payload.snapshots[1];
 const attempt=async fields=>{
  const receipt={...source.receipt,rows:source.receipt.rows.map((row,i)=>i===1?{...row,...fields}:row)};
  const f=setup(t,{[key]:{...source,receipt}}),prepared=prepareDtlRerun(f.section,{now:asOf});
  return {f,prepared,result:await execute(prepared.arg)};
 };
 const valid=await attempt({sourceId:original.source,scope:original.universeBasis,unit:original.turnoverUnit,
  version:original.receiptHash,knownTimestamp:original.knownAt,recordedAt:original.recordedAt});
 assert.equal(valid.result.status,'completed');
 for(const change of [{knownAt:asOf+1},{recordedTimestamp:original.recordedAt+1},{sourceId:'other'},
  {universeBasis:'other'},{turnoverScope:'other'},{turnoverUnit:'lots'},{dataVersion:'other'},{receivedAt:original.knownAt}]){
  const {f,prepared,result}=await attempt(change);
  assert.equal(result.status,'completed-with-failures');
  assert.equal(settleDtlRerun(f.section,{now:asOf,prepared,dtlDispatch:result}).dtlStateAdvanced,false);
 }
});
