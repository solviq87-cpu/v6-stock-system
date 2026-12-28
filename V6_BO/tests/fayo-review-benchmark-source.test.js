'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {createMarketRecovery}=require('../src/research/market-recovery');
const {freezeBoard,dailyReview}=require('../src/core/daily-pick-review');
const {appendEvent,readEvents}=require('../src/core/research-workspace-store');
const {readCloseScorecard}=require('../src/core/pick-close-scorecard');
const {anchors,closingIndex}=require('../src/core/pick-review-benchmark');
const day='2026-11-20',target='2026-11-23',at=Date.parse(day+'T10:10:00+08:00'),after=Date.parse(target+'T16:10:00+08:00');
const index={code:'1.000001',source:'tencent-index',price:3000,quoteAt:at-500,receivedAt:at-100};
const group={code:index.code,name:'上证指数',source:'original local index',day:target,knownAt:after,bars:[[target,3030]]};
const read=(series,saved)=>closingIndex(index,target,series,after+1000,saved);

test('only a dated withdrawal or identity conflict for the matching close cancels the stored index',()=>{
 const good=read([group]);assert.equal(good.status,'observed');
 for(const flags of [{withdrawn:true},{revokedAt:after},{quoteStatus:'withdrawn'},{status:'retracted'},
   {feedStatus:'withdrawn'},{complete:false},{closed:false},{withdrawn:true,bars:[]},{name:'深证成指'},{sourceConflict:true}]){
  const denied={...group,...flags};
  for(const rows of [[denied],[group,denied],[denied,group]]){
   assert.equal(read(rows,good),null);
   assert.equal(read(rows),null);
  }
 }
 for(const other of [{code:'0.399001'},{source:'other'},{knownAt:after+1001},{day:'2026-11-24',bars:[['2026-11-24',3030]]}]){
  assert.deepEqual(read([{...group,withdrawn:true,...other}],good),good);
 }
 for(const patch of [{feedStatus:'withdrawn'},{complete:false},{closed:false},{withdrawn:true}]){
  const bad={...good,...patch};
  assert.equal(read([],bad),null);
  assert.equal(read([group],bad).status,'conflict');
  assert.equal(read([{...group,knownAt:after+1}],bad).status,'observed');
 }
 assert.deepEqual(read([],good),good);
 assert.deepEqual(read([{...group,withdrawn:false}],good),good);
 assert.equal(read([{...group,bars:[[target,3020]]}],good).status,'conflict');
 const alternative={...group,source:'independent',bars:[[target,3015]]};
 assert.equal(read([{...group,withdrawn:true},alternative],good).endSource,'independent');
 assert.equal(anchors([{...index,quoteSource:index.source,quoteStatus:'withdrawn'}],at).length,0);
});

test('the recovered index withdrawal reaches the closing scorecard and the next read, preserving the stock and the original receipt',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-index-recheck-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const cfg={root:path.join(dir,'picks'),workspaceRoot:path.join(dir,'research'),day,authorize:()=>true},decisionId='a'.repeat(64);
 freezeBoard(cfg.root,{authority:'fayo-decision-center',schemaVersion:1,day,calculatedAt:at,sessionOpen:true,ruleVersion:'test',
  scan:{status:'finished'},weather:{status:'green'},cards:[{code:'600000',authority:'fayo-decision-center',day,decisionId,reason:'isolated',priceBasis:'unadjusted',
   plan:{decisionId,buyLow:9,buyHigh:10,target:12,stop:8},quoteBasis:{code:'600000',price:10,source:'tencent',quoteAt:at-500,receivedAt:at-100}}],
  reviewIndices:[index]},{now:at,authorize:cfg.authorize});
 appendEvent(cfg.workspaceRoot,'analysis',{symbol:'600000',provider:'tencent',priceBasis:'unadjusted',asOf:after-1000,observationHash:'c'.repeat(64),
  bars:[{date:target,open:10,high:11,low:9,close:10.5,volume:100,knownAt:after-2000,corporateAction:false,corporateActionKnownAt:after-3000}]},
  {requestId:'index_recheck',now:after});
 const good=dailyReview({...cfg,now:after+100,save:true,indexSeries:[group]});
 const original=good.rows[0].windows[0];
 assert.equal(original.benchmark.status,'observed');
 const file=path.join(dir,'market-recovery-public.json'),now=after+1000;
 fs.writeFileSync(file,JSON.stringify({format:1,state:{history:[],sources:[],referenceDay:target,indexSeries:[{...group,knownAt:after+500,withdrawn:true}]}}));
 const {indexSeries}=createMarketRecovery({file,getDay:()=>target,clock:()=>now}).display();
 const line=readCloseScorecard({...cfg,now,closeDay:target,indexSeries}).lines[0];
 assert.match(line,/同期指数待核/);assert.doesNotMatch(line,/较指数/);
 const current=dailyReview({...cfg,now,indexSeries});
 assert.equal(current.reviewHash,null);
 const {reviewWindowText}=await import('../public/nova/daily-pick-review.mjs');
 for(const r of [current,dailyReview({...cfg,now:now+1,indexSeries,save:true}),dailyReview({...cfg,now:now+2})]){
  const row=r.rows[0],w=row.windows[0];
  assert.equal(w.benchmark,null);assert.equal(w.changePct,original.changePct);
  assert.match(reviewWindowText(row,w),/同起点指数待核对/);
 }
 const old=readEvents(path.join(cfg.root,day)).find(e=>e.hash===good.reviewHash);
 assert.deepEqual(old.data.facts[0][3][0].benchmark,original.benchmark);
});
