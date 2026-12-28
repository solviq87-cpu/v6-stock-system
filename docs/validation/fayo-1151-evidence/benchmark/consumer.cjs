'use strict';
const assert=require('node:assert/strict'),path=require('node:path'), fs=require('node:fs'), vm=require('node:vm'),sha=v=>require('node:crypto').createHash('sha256').update(v).digest('hex');
const load=require('node:module').createRequire(path.resolve('server.js'));
const fixtureSource=fs.readFileSync('tests/fayo-review-receipt-readback.test.js','utf8');
const {fixture,day,target,after,readEvents}=Function('require',fixtureSource.slice(0,fixtureSource.indexOf("test('L32"))+';return {fixture,day,target,after,readEvents};')(require('node:module').createRequire(path.resolve('tests/fayo-review-receipt-readback.test.js')));
const {dailyReview,readPickReviewResearch}=load('./src/core/daily-pick-review');
const {createMarketRecovery}=load('./src/research/market-recovery');
const server=fs.readFileSync('server.js','utf8'),scoreSource=server.slice(server.indexOf('async function readReviewScorecard('),server.indexOf('function buildReviewMessage('));
const clean=[],T={after(fn){clean.push(fn)}},now=after+3000;
(async()=>{
const {reviewWindowText}=await import(path.resolve('public/nova/daily-pick-review.mjs'));
const receipt={scope:'Synthetic controls only using original test fixture, local files, native recovery, worker, read-only pre-message handler (nothing sent), original display formatter, no server, real account, production events or live market.',testSource:sha(fixtureSource),server:sha(scoreSource),code:sha(fs.readFileSync('src/core/pick-review-benchmark.js')),cases:{}};
for(const [key,patch,stored] of [
 ['untouched',{},null],['absent',null,null],['wrongStart',null,{startAt:0}],['wrongIndex',null,{code:'0.399001'}],
 ['sameSourceWithdrawal',{withdrawn:true},null],['laterWithdrawal',{withdrawn:true,knownAt:after+1},null],
 ['explicitWithdrawnStatus',{quoteStatus:'withdrawn'},null],['withdrawnAt',{withdrawnAt:after},null],
 ['feedWithdrawal',{feedStatus:'withdrawn'},null],['partialClose',{complete:false},null],['unfinishedDay',{closed:false},null],
 ['cachedFeedWithdrawal',null,{feedStatus:'withdrawn'}],['cachedPartial',null,{complete:false}],['cachedUnfinished',null,{closed:false}],
 ['cachedFeedWithdrawalWithIdenticalClose',{}, {feedStatus:'withdrawn'}],
 ['cachedFeedWithdrawalWithLaterClose',{knownAt:after+1}, {feedStatus:'withdrawn'}],
 ['cachedBoolean',null,{withdrawn:true}],['cachedWithdrawnAt',null,{withdrawnAt:after}],
 ['otherIndexWithdrawal',{withdrawn:true,code:'0.399001'},null],['futureWithdrawal',{withdrawn:true,knownAt:now+1},null],
 ['otherDayWithdrawal',{withdrawn:true,day:'2026-11-20',bars:[['2026-11-20',3030]]},null],
 ['otherSourceWithdrawal',{withdrawn:true,source:'independent control'},null],
 ['changedClose',{bars:[[target,3222]]},null],
 ['indexNameMismatch',{name:'深证成指'},null]
]){
 const f=fixture(T),file=path.join(path.dirname(f.cfg.root),'market-recovery-public.json');
 if(stored)f.mutate(d=>Object.assign(d.facts[0][3][0].benchmark,stored));
 const group={code:'1.000001',name:'上证指数',source:'isolated original index',day:target,knownAt:after,bars:[[target,3030]]};
 const state={history:[],sources:[],referenceDay:target,indexSeries:patch?[{...group,...patch}]:[]};
 fs.writeFileSync(file,JSON.stringify({format:1,state}));
 const mr=createMarketRecovery({file,getDay:()=>target,clock:()=>now});
 const read=vm.runInNewContext(scoreSource+'\nreadReviewScorecard',{marketRecovery:()=>mr,dailyPickOptions:()=>({root:f.cfg.root,workspaceRoot:f.cfg.workspaceRoot}),Date:{now:()=>now},require:load});
 const before=sha(JSON.stringify(readEvents(f.journal)));
 const indexSeries=mr.display().indexSeries;
 const reply=await read(target);
 assert(reply.ok,reply.error);
 const review=dailyReview({...f.cfg,save:false,now,indexSeries}),row=review.rows[0],w=row.windows[0],format=reviewWindowText(row,w);
 const observed=b=>b?.status==='observed'?b.changePct:null;
 const research=readPickReviewResearch({...f.cfg,now,indexSeries,caseContractThresholds:{horizonDays:1,successPct:0,missedPct:5}});
 const researchIndex=observed(research.rows[0].windows[0].benchmark);
 const afterRead=sha(JSON.stringify(readEvents(f.journal)));
 assert.equal(before,afterRead);
 const updated=dailyReview({...f.cfg,now,indexSeries,save:true});
 const saved=dailyReview({...f.cfg,now:now+1000});
 receipt.cases[key]={restoredGroups:indexSeries.length,keptStock:w.changePct,selectedIndex:observed(w.benchmark),researchIndex,receivedScorecard:reply.result.lines.some(line=>line.includes('较指数')),visibleIndex:format.includes('同起点指数变动'),readUnchanged:true,onUpdate:observed(updated.rows[0].windows[0].benchmark),onNextRead:observed(saved.rows[0].windows[0].benchmark)};
}
console.log(JSON.stringify(receipt,null,2));
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>clean.forEach(f=>f()));
