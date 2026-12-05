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
  .map(([code,status,changePct])=>({code,role:'selected',freezeHash:frozen[0].hash,windows:[{target,status,changePct}]}));
 const r=dailyDiagnostics(frozen,rows);
 assert.equal(r.recent.observed,1);assert.equal(r.recent.down,1);assert.equal(r.coverage.last,null);
 assert.deepEqual(r.recent.failureCounts,{down:1,missing:1,conflict:1,suspended:0,invalid:1,unknown:0,pending:0});
 assert.equal(r.failureCases.length,4);assert.equal(r.changesWeights,false);
});
