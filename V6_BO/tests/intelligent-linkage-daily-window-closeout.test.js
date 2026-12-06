'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {freezeBoard,dailyReview}=require('../src/core/daily-pick-review');
const {appendEvent,readEvents}=require('../src/core/research-workspace-store');
const {declaredObservationProblem}=require('../src/core/research-workspace-decision');
const day='2026-10-30',at=Date.parse(day+'T10:10:00+08:00'),code='600000';
const days=Array.from({length:33},(_,i)=>new Date(Date.UTC(2026,9,29+i)).toISOString().slice(0,10));
const sessions=days.filter(d=>d>day&&![0,6].includes(new Date(d+'T00:00:00Z').getUTCDay())).slice(0,20);
const close=d=>Date.parse(d+'T15:10:00+08:00'),end=d=>Date.parse(d+'T16:10:00+08:00'),after=end(sessions.at(-1));
const bar=d=>({date:d,open:10,high:12,low:9,close:10.5,volume:100,knownAt:close(d)+1000,corporateAction:false,corporateActionKnownAt:close(d)});
const bars=()=>sessions.map(bar);
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-window-closeout-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const calendarFile=path.join(dir,'test-calendar.json');
 fs.writeFileSync(calendarFile,JSON.stringify({schemaVersion:1,exchange:'SSE',source:'synthetic-test-calendar',from:days[0],to:days.at(-1),firstObservedAt:'2026-10-28T12:00:00+08:00',sessions:days.map(date=>({date,open:![0,6].includes(new Date(date+'T00:00:00Z').getUTCDay())}))}));
 const cfg={root:path.join(dir,'picks'),workspaceRoot:path.join(dir,'research'),day,authorize:()=>true,calendarFile};
 const id='a'.repeat(64),board={authority:'fayo-decision-center',schemaVersion:1,day,calculatedAt:at,sessionOpen:true,ruleVersion:'fixture',scan:{status:'finished',validQuotes:1,examined:1},weather:{status:'green'},reasons:[],reviewControls:[],cards:[{code,authority:'fayo-decision-center',day,decisionId:id,reason:'原选择',priceBasis:'unadjusted',plan:{decisionId:id,buyLow:9,buyHigh:10,target:12,stop:8},quoteBasis:{code,price:10,source:'tencent',quoteAt:at-500,receivedAt:at-100}}]};
 const frozen=freezeBoard(cfg.root,board,{now:at,authorize:cfg.authorize,calendarFile});return {...cfg,frozen,serial:0};
}
function observe(cfg,rows,when=after,extra={}){
 return appendEvent(cfg.workspaceRoot,'analysis',{asOf:when-500,symbol:code,provider:'tencent',priceBasis:'unadjusted',observationHash:'f'.repeat(64),bars:rows,...extra},{requestId:'observation_'+(++cfg.serial),now:when});
}
const review=(cfg,save=true,now=after+1000)=>dailyReview({...cfg,now,save});
const window=(result,h=3)=>result.rows[0].windows.find(w=>w.days===h);
function missing(r,status,h=3){const w=window(r,h);assert.equal(w.status,status);assert.equal(w.changePct,null);assert.equal(w.netReturn,null);assert.equal(w.target,sessions[h-1]);return w;}
function sourceCase(t,mutate,status){const cfg=setup(t),rows=bars();mutate(rows);observe(cfg,rows);const r=review(cfg);assert.equal(window(r,1).status,'observed');const w=missing(r,status);assert.equal(w.windowIssueDate,sessions[1]);assert.equal(r.rows[0].freezeHash,cfg.frozen.hash);}
function revise(cfg,mutate){
 const first=review(cfg),journal=path.join(cfg.root,day),original=readEvents(journal).find(e=>e.hash===first.reviewHash),data=structuredClone(original.data);
 mutate(data.facts);
 const changed=appendEvent(journal,'diagnostic',data,{requestId:'saved_review_'+(++cfg.serial),now:after+2000});
 return {first,original,changed,journal,read:()=>review(cfg,false,after+3000)};
}
test('01 all five fixed original windows include every covered session and same original target',t=>{
 const cfg=setup(t);observe(cfg,bars());const r=review(cfg);assert.deepEqual(r.rows[0].windows.map(w=>w.days),[1,3,5,10,20]);
 for(const w of r.rows[0].windows){assert.equal(w.status,'observed');assert.equal(w.target,sessions[w.days-1]);assert.equal(w.windowEvidenceVersion,'complete-original-window-v1');assert.deepEqual(w.windowEvidenceDates,sessions.slice(0,w.days));assert.ok(Math.abs(w.changePct-5)<1e-8);}
 assert.equal(review(cfg,false,after+2000).reviewHash,r.reviewHash);
});
test('02 missing intermediate session remains recoverable missing instead of invented long-window return',t=>sourceCase(t,r=>r.splice(1,1),'missing-bar'));
test('03 older valid intermediate evidence cannot substitute for a missing row in the chosen target archive',t=>{
 const cfg=setup(t);observe(cfg,[bar(sessions[1])],end(sessions[1]));const rows=bars();rows.splice(1,1);observe(cfg,rows);const r=review(cfg);assert.equal(missing(r,'missing-bar').windowIssueDate,sessions[1]);
});
test('04 duplicate intermediate session remains an explicit conflict',t=>sourceCase(t,r=>r.splice(1,0,{...r[1]}),'conflict'));
test('05 same-target archive with contradictory intermediate price cannot manufacture an observed return',t=>{
 const cfg=setup(t);observe(cfg,bars());const rows=bars();rows[1].close=10.7;observe(cfg,rows,after+100);const r=review(cfg);assert.equal(missing(r,'conflict').windowIssueDate,sessions[1]);assert.equal(window(r,1).status,'observed');
});
test('06 earlier same-source conflicting intermediate receipt is not ignored by later target archive',t=>{
 const cfg=setup(t);observe(cfg,[{...bar(sessions[1]),close:10.7}],end(sessions[1]));observe(cfg,bars());assert.equal(missing(review(cfg),'conflict').windowIssueDate,sessions[1]);
});
for(const [name,patch,status] of [
 ['07 wrong security',{code:'000001'},'invalid-bar'],
 ['08 wrong source',{source:'eastmoney'},'invalid-bar'],
 ['09 wrong currency',{currency:'USD'},'invalid-bar'],
 ['10 adjusted price basis',{priceBasis:'qfq'},'invalid-bar'],
 ['11 late original knowledge',{knownAt:after+1},'invalid-bar'],
 ['12 late original receipt',{receivedAt:after+1},'invalid-bar'],
 ['13 malformed OHLC',{high:8},'invalid-bar'],
 ['14 incomplete bar',{complete:false},'invalid-bar'],
 ['15 invalid volume',{volume:null},'volume-unknown'],
 ['16 suspended bar',{suspended:true},'suspended-or-no-volume'],
 ['17 explicitly nontradable bar',{tradable:false},'suspended-or-no-volume'],
 ['18 empty traded volume',{volume:0},'suspended-or-no-volume'],
 ['19 ambiguous explicit conflict flag',{quoteSourceConflict:'false'},'conflict']
])test(name+' at an intermediate session cannot enter a mature window',t=>sourceCase(t,r=>Object.assign(r[1],patch),status));
test('20 unknown corporate action still preserves raw target OHLC without attributed return',t=>{
 const cfg=setup(t),rows=bars();delete rows[1].corporateActionKnownAt;observe(cfg,rows);const r=review(cfg),w=missing(r,'corporate-action-unknown');assert.equal(w.ohlc.close,10.5);assert.ok(Math.abs(w.rawChangePct-5)<1e-8);
});
test('21 explicit target or archive conflict does not become a T+1 return',t=>{
 for(const scope of ['target','root','quality']){
  const cfg=setup(t),rows=bars(),extra={};
  if(scope==='target')rows[0].quoteSourceConflict=true;else if(scope==='quality')rows[0].quality={quoteSourceConflict:null};else extra.quoteSourceConflict=true;
  observe(cfg,rows,after,extra);const r=review(cfg);missing(r,'conflict',1);assert.equal(r.counts.observed,0);assert.equal(r.diagnostics.recent.failureCounts.conflict,1);
 }
});
test('22 duplicated saved fact keys do not select whichever row appeared last',t=>{
 const cfg=setup(t);observe(cfg,bars());const x=revise(cfg,facts=>facts.push(structuredClone(facts[0])));const r=x.read();
 for(const h of [1,3,5,10,20])missing(r,'conflict',h);
 assert.equal(r.reviewHash,null);assert.equal(r.diagnostics.recent.failureCounts.conflict,1);
});
test('23 duplicated stored horizon is a conflict only for that horizon',t=>{
 const cfg=setup(t);observe(cfg,bars());const x=revise(cfg,facts=>facts[0][3].push(structuredClone(facts[0][3][1])));const r=x.read();
 assert.equal(window(r,1).status,'observed');missing(r,'conflict',3);assert.equal(window(r,5).status,'observed');assert.equal(r.reviewHash,null);
});
test('24 valid older T+1 remains readable; old long-window receipt needs original archive revalidation',t=>{
 const cfg=setup(t);observe(cfg,bars());const x=revise(cfg,facts=>{for(const w of facts[0][3]){delete w.windowEvidenceDates;delete w.windowEvidenceVersion;}});const r=x.read();
 assert.equal(window(r,1).status,'observed');for(const h of [3,5,10,20])missing(r,'awaiting-review',h);
 assert.equal(r.reviewHash,null);const actual=review(cfg,true,after+4000);assert.equal(window(actual,20).status,'observed');assert.equal(window(actual,20).windowEvidenceVersion,'complete-original-window-v1');
 assert.equal(readEvents(x.journal).find(e=>e.hash===x.changed.hash).data.facts[0][3][1].windowEvidenceVersion,undefined);
});
test('25 corrupted saved value, source, time, hash or coverage cannot certify current observed result',t=>{
 for(const patch of [{changePct:500},{source:'eastmoney'},{receivedAt:after+999999},{archiveHash:null},{ohlc:{close:10.5}},{windowEvidenceDates:[sessions[2]]},{windowEvidenceVersion:'old'}]){
  const cfg=setup(t);observe(cfg,bars());const x=revise(cfg,facts=>Object.assign(facts[0][3][1],patch));const r=x.read();missing(r,'awaiting-review',3);assert.equal(r.reviewHash,null);
 }
});
test('26 nonobserved saved status cannot carry a usable attributed return',t=>{
 const cfg=setup(t);observe(cfg,bars());const x=revise(cfg,facts=>Object.assign(facts[0][3][0],{status:'missing-bar',changePct:30}));const r=x.read();missing(r,'awaiting-review',1);assert.equal(r.counts.observed,0);
});
test('27 original analysis guard rejects all declared ambiguous conflict aliases without mutating legitimate false',()=>{
 const identity={symbol:code,provider:'tencent',source:'tencent',priceBasis:'unadjusted',currency:'CNY'};
 for(const k of ['sourceConflict','quoteSourceConflict','conflict'])for(const v of [true,null,0,'false'])assert.equal(declaredObservationProblem({[k]:v},identity,after),true);
 for(const k of ['sourceConflict','quoteSourceConflict','conflict'])assert.equal(declaredObservationProblem({[k]:false},identity,after),false);
 assert.equal(declaredObservationProblem({quoteStatus:'conflict'},identity,after),true);assert.equal(declaredObservationProblem({complete:false},identity,after),true);
});

test('28 earlier nontradable or suspended receipts cannot be hidden by a later otherwise identical bar',t=>{
 for(const patch of [{tradable:false},{status:'suspended'}])for(const i of [0,1]){
  const cfg=setup(t),rows=bars();
  observe(cfg,[{...bar(sessions[i]),...patch}],end(sessions[i]));
  observe(cfg,rows);const r=review(cfg);
  const w=missing(r,'conflict',i===0?1:3);
  if(i===1)assert.equal(w.windowIssueDate,sessions[i]);
 }
});
test('29 nested parent and bar evidence conflicts or withdrawals cannot reach a mature review',t=>{
 for(const level of ['parentQuality','parentFeed','barQuality','barFeed'])for(const [patch,status] of [[{quoteSourceConflict:null},'conflict'],[{status:'withdrawn'},'invalid-bar']]){
  const cfg=setup(t),rows=bars(),extra={};
  if(level==='parentQuality')extra.quality=patch;
  else if(level==='parentFeed')extra.feed=patch;
  else if(level==='barQuality')rows[0].quality=patch;
  else rows[0].feed=patch;
  observe(cfg,rows,after,extra);const r=review(cfg);
  missing(r,status,1);assert.equal(r.counts.observed,0);
 }
});
test('30 explicitly pre-close or internally reversed daily receipt clocks cannot certify returns',t=>{
 const d=sessions[1],endAt=close(d),cases=[
  {receivedAt:endAt-1},{availableAt:endAt-1},{firstKnownAt:null},
  {sourceTimestamp:endAt+2000},{observedAt:endAt+2000},
  {firstKnownAt:endAt+2000},{availableAt:endAt+3000,recordedAt:endAt+2000},
  {receivedAt:endAt+3000,recordedAt:endAt+2000},
  {sourceTimestamp:endAt,observedAt:endAt-1000}
 ];
 for(const patch of cases)sourceCase(t,r=>Object.assign(r[1],patch),'invalid-bar');
});
test('31 coherent closing evidence and explicit false conflicts preserve existing five-window results',t=>{
 const cfg=setup(t),rows=bars();
 for(const row of rows){const endAt=close(row.date);Object.assign(row,{sourceTimestamp:endAt-600000,observedAt:endAt,firstKnownAt:endAt+1000,availableAt:endAt+1000,receivedAt:endAt+1500,recordedAt:endAt+2000,quality:{quoteSourceConflict:false},feed:{sourceConflict:false}});}
 observe(cfg,rows,after,{quality:{conflict:false},feed:{sourceConflict:false}});
 const r=review(cfg);assert.equal(r.counts.observed,1);
 for(const w of r.rows[0].windows){assert.equal(w.status,'observed');assert.ok(Math.abs(w.changePct-5)<1e-8);}
});
