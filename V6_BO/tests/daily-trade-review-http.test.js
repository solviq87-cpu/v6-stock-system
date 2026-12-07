'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {createFixture}=require('./helpers/v6-studio-fixture');
const {at,seedManualDay}=require('./helpers/daily-trade-review-fixture');
const S=require('../src/core/research-workspace-store');
test('A36 private original review HTTP and worker expose dated unselected holdings without writes or public disclosure',
 {timeout:45000},async t=>{
 const f=await createFixture({count:0});t.after(()=>f.close());
 const manualRoot=path.join(f.tmp,'data','manual-decision-loop'),seed=seedManualDay(manualRoot);
 const before=S.digest(S.readEvents(manualRoot));
 const url='/api/decision-center/pick-review?day=2026-11-03&asOf='+at('2026-11-03T16:30:00');
 const response=await f.request(url);
 assert.equal(response.status,200,JSON.stringify(response.body));assert.equal(response.body.ok,true);
 assert.match(response.headers['cache-control'],/private.*no-store/);
 const result=response.body.result,manual=result.accountReview.manual;
 assert.equal(result.status,'no-freeze');assert.deepEqual(result.rows,[]);assert.equal(result.counts,null);
 assert.equal(manual.status,'available');assert.equal(manual.positions[0].closingQuantity,60);
 assert.equal(manual.positions[0].realizedPnlCents,3500);assert.equal(manual.operations[0].eventId,seed.sold.recordId);
 assert.equal(manual.sourceReceipt.knowledgeAsOf,at('2026-11-03T16:30:00'));
 const early=(await f.request('/api/decision-center/pick-review?day=2026-11-03&asOf='+at('2026-11-03T09:00:00'))).body.result;
 assert.equal(early.accountReview.manual.positions[0].closingQuantity,100);assert.equal(early.accountReview.manual.counts.fills,0);
 assert.equal(result.accountReview.paper.status,'time-unverifiable');
 const {runWorkspaceJob}=require('../src/server/research-workspace-job');
 const home=await runWorkspaceJob({action:'home-account-read',manualRoot,root:path.join(f.tmp,'data','daily-pick-research'),
  workspaceRoot:path.join(f.tmp,'data','research-workspace'),day:'2026-11-03',now:at('2026-11-03T16:30:00')});
 assert.equal(home.ok,true);assert.equal(home.result.manual.positions[0].quantity,60);
 assert.equal(home.result.pickReview.status,'no-freeze');assert.equal(home.result.pickReview.accountReview,undefined);
 for(const token of ['',f.viewerToken]){
  const denied=await f.request(url,'GET',null,token);
  assert.notEqual(denied.body?.ok,true);assert.equal(denied.body?.result,undefined);
  assert.equal(denied.raw.includes('daily-manual-base'),false);assert.equal(denied.raw.includes(seed.planId),false);
 }
 const publicResponse=await f.request('/api/state','GET',null,f.viewerToken);
 assert.equal(publicResponse.raw.includes('original-daily-account-review-v1'),false);
 assert.equal(publicResponse.raw.includes(seed.planId),false);
 assert.equal(S.digest(S.readEvents(manualRoot)),before,'reading the original endpoint must not mutate the manual journal');
});
