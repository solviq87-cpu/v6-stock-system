'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {fundsObservationView}=require('../src/core/quote-observation-view');
const {marketFrame}=require('../src/core/opportunity-visuals');
const {linkIssuerEvents}=require('../src/strategy/issuer-event-linkage');
const {dailyDiagnostics}=require('../src/core/pick-review-diagnostics');
const {freezeBoard,dailyReview}=require('../src/core/daily-pick-review');
const {appendEvent}=require('../src/core/research-workspace-store');
const day='2026-11-20',at=Date.parse(day+'T10:10:00+08:00'),target='2026-11-23',after=Date.parse(target+'T16:10:00+08:00');
const funds={code:'600000',symbol:'600000',sector:'isolated',pct:1,quoteSource:'tencent',mainInflow:100,fundsSource:'ths',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',fundsSourceTimestamp:at-1000,fundsRetrievedAt:at};
test('L11/L12/L13 shared funds identity mismatch cannot feed sector, individual or current/receipt research evidence',()=>{
 const bad={...funds,symbol:'000001'};
 const view=fundsObservationView(bad,at);
 assert.equal(view.value,100);assert.equal(view.analysisValue,null);assert.equal(view.reportedEstimateEligible,false);
 assert.equal(marketFrame([bad],at).groups[0].flow,null);
 assert.equal(fundsObservationView({...bad,fundsSourceTimestamp:null},at).receiptAnalysisEligible,false);
 assert.equal(fundsObservationView({...funds,mainInflow:0},at).analysisValue,0);
});
const news=(extra={})=>({code:'600000',title:'关于股份回购计划的公告',source:'巨潮资讯',publishedAt:'2026-11-19T08:00:00Z',url:'https://static.cninfo.com.cn/finalpage/2026-11-19/123.pdf',...extra});
test('L16 visible original withdrawal timestamps remove the document, future versions cannot rewrite history',()=>{
 for(const key of ['retractedAt','revokedAt','withdrawnAt','supersededAt']){
  const run=value=>linkIssuerEvents({symbol:'600000',now:at,announcements:[news(),news({[key]:value})]});
  assert.equal(run(at-10).count,0);assert.equal(run(at-10).withdrawnDocuments.length,1);
  assert.equal(run(at+1).strengthClues.length,1);
 }
});
test('L16 declared conflicts and malformed revocation flags cannot appear as positive clues',()=>{
 for(const patch of [{sourceConflict:true},{conflict:true},{status:'conflicting'},{withdrawn:'true'}]){
  const r=linkIssuerEvents({symbol:'600000',now:at,announcements:[news(patch)]});
  assert.equal(r.strengthClues.length,0);assert.equal(r.conflicts.length,1);
 }
});
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-linkage-review-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const id='a'.repeat(64);
 const board={authority:'fayo-decision-center',schemaVersion:1,day,calculatedAt:at,sessionOpen:true,ruleVersion:'fixture',
  scan:{status:'finished',validQuotes:1,examined:1},weather:{status:'green'},reasons:[],
  cards:[{code:'600000',authority:'fayo-decision-center',day,decisionId:id,reason:'fixture',priceBasis:'unadjusted',
   plan:{decisionId:id,buyLow:9,buyHigh:10,target:12,stop:8},quoteBasis:{code:'600000',price:10,source:'tencent',quoteAt:at-500,receivedAt:at-100}}]};
 return {root:path.join(dir,'picks'),workspaceRoot:path.join(dir,'research'),day,authorize:()=>true,board};
}
test('L28 duplicate security or decision IDs and sparse original selection cannot silently freeze',t=>{
 const cfg=fixture(t);
 for(const cards of [[cfg.board.cards[0],{...cfg.board.cards[0]}],Array(1),[{...cfg.board.cards[0],code:'bad'}]]){
  assert.throws(()=>freezeBoard(cfg.root,{...cfg.board,cards},{now:at,authorize:cfg.authorize}),/身份/);
 }
 const event=freezeBoard(cfg.root,cfg.board,{now:at,authorize:cfg.authorize});
 assert.match(event.hash,/^[a-f0-9]{64}$/);
 assert.equal(dailyReview({...cfg,now:at}).counts.selected,1);
});
const bar=(extra={})=>({date:target,open:10,high:11,low:9,close:10.5,volume:100,knownAt:after-3000,corporateAction:false,corporateActionKnownAt:after-4000,...extra});
function observe(cfg,bars,when=after){
 appendEvent(cfg.workspaceRoot,'analysis',{asOf:when-1000,symbol:'600000',provider:'tencent',observationHash:'c'.repeat(64),priceBasis:'unadjusted',bars},{requestId:'source_'+when,now:when});
}
test('L32 duplicate original target rows cannot enter strategy outcome; failure remains in review denominator',t=>{
 const cfg=fixture(t);freezeBoard(cfg.root,cfg.board,{now:at,authorize:cfg.authorize});
 observe(cfg,[bar(),bar({close:9.5})]);
 const result=dailyReview({...cfg,now:after+1000,save:true});
 assert.equal(result.rows[0].windows[0].status,'conflict');assert.equal(result.counts.unknown,1);
 assert.equal(result.diagnostics.recent.failureCounts.conflict,1);
 assert.equal(result.diagnostics.failureCases[0].freezeHash,result.rows[0].freezeHash);
});
test('L32 contradictory corporate-action declarations cannot produce an observed return',t=>{
 const cfg=fixture(t);freezeBoard(cfg.root,cfg.board,{now:at,authorize:cfg.authorize});
 observe(cfg,[bar()]);observe(cfg,[bar({corporateAction:true})],after+2000);
 const r=dailyReview({...cfg,now:after+3000,save:true});
 assert.equal(r.rows[0].windows[0].status,'conflict');assert.equal(r.counts.observed,0);
});
test('L33 separate down, missing, conflict and invalid returns; bad coverage and fake observed null stay unknown',()=>{
 const frozen=[{hash:'a'.repeat(64),data:{day,at,rule:'fixture',status:'selected',scan:{status:'finished',examined:1,validQuotes:2},selected:[{code:'600000'}]}}];
 const rows=[['600000','observed',null],['000001','missing-bar',null],['000002','observed',-2],['000003','conflict',null]]
  .map(([code,status,changePct])=>({code,role:'selected',freezeHash:frozen[0].hash,windows:[{days:1,target,status,changePct}]}));
 const r=dailyDiagnostics(frozen,rows);
 assert.equal(r.recent.observed,1);assert.equal(r.recent.down,1);assert.equal(r.coverage.last,null);
 assert.deepEqual(r.recent.failureCounts,{down:1,missing:1,conflict:1,suspended:0,invalid:1,unknown:0,pending:0});
 const reversed=rows.map(r=>({...r,windows:[{days:3,target,status:'observed',changePct:9},...r.windows]}));
 assert.deepEqual(dailyDiagnostics(frozen,reversed).recent.failureCounts,r.recent.failureCounts);
 for(const windows of [[{target,status:'observed',changePct:9}],[rows[2].windows[0],rows[2].windows[0]]]){
  const disputed=dailyDiagnostics(frozen,[{...rows[2],windows}]);
  assert.equal(disputed.recent.observed,0);
  assert.equal(disputed.recent.failureCounts.unknown,1);
 }
 assert.equal(r.failureCases.length,4);assert.equal(r.changesWeights,false);
});

test('original D07/B21 long comparisons retain T+1 and require complete same-source frozen windows',()=>{
 const hash='a'.repeat(64),cutoff=Date.parse('2026-12-19T16:00:00+08:00');
 const dates=['2026-11-23','2026-11-24','2026-11-25','2026-11-26','2026-11-27','2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-07','2026-12-08','2026-12-09','2026-12-10','2026-12-11','2026-12-14','2026-12-15','2026-12-16','2026-12-17','2026-12-18'];
 const stock=(code,role,source='tencent')=>({code,role,source,price:10,priceBasis:'unadjusted'});
 const selected=stock('600000','selected'),near=stock('000001','near');
 const freeze={hash,data:{day,at,rule:'fixture',status:'selected',scan:{status:'finished',examined:2,validQuotes:2},
  selected:[selected],controls:[near],study:{baseline:[near.code],without:[{remove:'factor',codes:[near.code]}]}}};
 const window=(row,days,changePct)=>{
  const target=dates[days-1],close=10*(1+changePct/100);
  return {days,target,status:'observed',changePct,source:row.source,receivedAt:Date.parse(target+'T16:00:00+08:00'),
   archiveHash:'b'.repeat(64),observationHash:'c'.repeat(64),ohlc:{open:10,high:Math.max(10,close),low:Math.min(10,close),close},
   windowEvidenceVersion:'complete-original-window-v1',windowEvidenceDates:dates.slice(0,days)};
 };
 const a={...selected,freezeHash:hash,at,windows:[1,3,5,10,20].map(h=>window(selected,h,h===10?-40:h===20?-50:1))};
 const b={...near,freezeHash:hash,at,windows:[1,3,5,10,20].map(h=>window(near,h,h===10?40:h===20?50:0))};
 const run=(rows,clock=cutoff,event=freeze)=>dailyDiagnostics([event],rows,null,clock);
 const lookup=(d,h)=>d.horizonDiagnostics.horizons.find(x=>x.days===h);
 const d=run([a,b]);assert.equal(d.comparisons[0].baseline.selectedGross,1);assert.equal(d.comparisons[0].baseline.comparisonGross,0);
 assert.equal(d.horizonDiagnostics.preRegisteredLongWindowEffect,false);assert.equal(d.horizonDiagnostics.netEffect,null);
 assert.equal(lookup(d,10).comparisons[0].baseline.selectedGross,-40);assert.equal(lookup(d,10).comparisons[0].baseline.comparisonGross,40);
 assert.equal(lookup(d,20).comparisons[0].without[0].selectedGross,-50);assert.equal(lookup(d,20).selected.down,1);
 assert.equal(lookup(d,20).controls.up,1);assert.equal(lookup(d,20).comparisons[0].baseline.paired,true);
 const missing={...b,windows:b.windows.filter(w=>w.days!==20)};
 assert.equal(lookup(run([a,missing]),20).controls.statuses['missing-window'],1);
 assert.equal(lookup(run([a,missing]),20).comparisons[0].baseline.paired,false);
 assert.equal(lookup(run([a,missing]),20).comparisons[0].baseline.observedRequired,1);
 const duplicate=lookup(run([a,b,b]),20);
 assert.equal(duplicate.controls.total,1);assert.equal(duplicate.controls.statuses.conflict,1);assert.equal(duplicate.comparisons[0].baseline.comparisonGross,null);
 const duplicateWindow={...b,windows:[...b.windows,b.windows.at(-1)]};
 assert.equal(lookup(run([a,duplicateWindow]),20).controls.statuses.conflict,1);
 const old={...b,windows:b.windows.map(w=>w.days===20?{...w,windowEvidenceVersion:undefined}:w)};
 assert.equal(lookup(run([a,old]),20).controls.statuses['invalid-observed-window'],1);
 const future=lookup(run([a,b],Date.parse('2026-12-05T16:00:00+08:00')),20);
 assert.equal(future.selected.observed,0);assert.equal(future.comparisons[0].baseline.paired,false);
 const pending={...a,windows:a.windows.map(w=>w.days===20?{...w,status:'pending-close',changePct:null}:w)};
 assert.equal(lookup(run([pending,b],Date.parse('2026-12-05T16:00:00+08:00')),20).selected.pending,1);
 assert.equal(lookup(run([pending,b]),20).selected.statuses['invalid-pending-window'],1);
 const other=stock(near.code,'near','eastmoney');
 const cross={...other,freezeHash:hash,at,windows:[1,3,5,10,20].map(h=>window(other,h,0))};
 const crossFreeze={...freeze,data:{...freeze.data,controls:[other]}};
 assert.equal(lookup(run([a,cross],cutoff,crossFreeze),20).comparisons[0].baseline.reason,'incomparable-source-or-window');
 const wrong={...b,price:20};assert.equal(lookup(run([a,wrong]),20).controls.statuses['identity-unverified'],1);
 const laterHash='d'.repeat(64),later={...freeze,hash:laterHash,data:{...freeze.data,at:at+60000}};
 const missingLater=dailyDiagnostics([freeze,later],[a,b],null,cutoff);
 const laterLong=lookup(missingLater,20);
 assert.equal(laterLong.selected.total,2);
 assert.equal(laterLong.selected.observed,1);
 assert.equal(laterLong.selected.statuses['missing-frozen-receipt'],1);
 assert.equal(laterLong.controls.total,2);
 assert.equal(laterLong.controls.statuses['missing-frozen-receipt'],1);
 assert.equal(laterLong.comparisons[1].baseline.paired,false);
 assert.equal(laterLong.comparisons[1].baseline.observedRequired,0);
 const foreign={...b,freezeHash:'e'.repeat(64)};
 const unmatched=lookup(run([a,b,foreign]),20);
 assert.equal(unmatched.controls.total,1);
 assert.equal(unmatched.unmatchedOutcomeRows,1);
 const contradictory={...freeze,data:{...freeze.data,controls:[near,{...selected,role:'near'}]}};
 const conflicted=lookup(run([a,b],cutoff,contradictory),20);
 assert.equal(conflicted.selected.total,1);
 assert.equal(conflicted.selected.statuses.conflict,1);
 assert.equal(conflicted.comparisons[0].baseline.paired,false);
 assert.equal(lookup(run([a],cutoff),20).controls.statuses['missing-frozen-receipt'],1);
});
