'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const N=require('../src/core/research-daily-notice'),W=require('../src/core/research-workspace'),S=require('../src/core/research-workspace-store');
const D=require('../src/core/research-workspace-decision'),{buildDailyConclusion}=require('../src/core/research-daily-conclusion');
const {at,dates,fixture,native}=require('./helpers/research-workspace-fixtures');
const now=at(70)+100,day=dates[70].replaceAll('-','');
function item(symbol='600000'){
 return {symbol,name:'合成研究附件',signalId:'signal-'+symbol,horizon:5,expiresAt:at(71),quality:{usable:true},blockedBySafety:false,tradable:true,
  strategy:{version:'synthetic-v1',pass:true,riskFilter:{pass:true}},
  rationale:{symbol,asOf:at(70),rationaleVersion:'synthetic-rationale-v1',strategyVersion:'synthetic-v1',
   selection:{watchEligible:true,officialCandidate:false},reviewPriority:{lane:'observed-watch',order:0,missing:[],riskReasons:[],sourceStatus:'unique'},
   sector:{name:'设备',status:'imported-unverified'},conditions:{satisfied:[{id:'test',name:'原测试条件',status:'reported-match'}],waiting:[],invalidation:['原证据失效']},risks:[],
   evidenceReferences:['feed','market','sector'].map(kind=>({kind,source:'tencent',tradeDate:dates[70],observedAt:at(70),knownAt:at(70),status:'observed-unverified'})),
   evidenceIndependence:{independenceCertified:false,independentConfirmations:null},limitations:['合成测试，非效果证据']}};
}
function setup(t,items=[item()]){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-daily-notice-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,'workspace'),data=D.screeningRecord({items},{asOf:at(70),provenance:'isolated-attachment-test'});
 const screen=S.appendEvent(root,'screen',data,{requestId:'original_attachment_screen',now:at(70)+1});
 const analysis=S.appendEvent(root,'analysis',D.buildWorkspaceDecision(fixture(),native()),{requestId:'original_attachment_analysis',now:at(70)+2});
 const summary=buildDailyConclusion([screen,analysis],{asOf:now});
 const build=(s=summary,options={})=>N.buildDailyResearchAttachment(s,{now,screenEvent:screen,analysisEvent:analysis,...options});
 return {root,screen,analysis,summary,build};
}
const review=()=>({text:'原收盘复盘正文\n原统计与解释必须保留',contentCategories:['market'],
 source:{review:{date:day,items:[{code:'600002',name:'原复盘股票'}],time:'16:30:00'},learning:{samples:0},originalMetadata:'保留'}});

test('actual workspace view and original export consume the frozen attachment without granting delivery',t=>{
 const f=setup(t),view=W.workspaceView(f.root,{}, {now}),a=view.dailyResearchNotice;
 assert.equal(a.status,'prepared');assert.deepEqual(W.exportResearch(view).dailyResearchNotice,a);
 assert.equal(a.source.screen.id,f.screen.hash);assert.equal(a.source.analysis.id,f.analysis.hash);
 assert.equal(a.source.screen.sourceAsOf,f.screen.data.asOf);assert.equal(a.source.screen.recordedAt,f.screen.recordedAt);
 assert.deepEqual(a.source.originalSignalIds,['signal-600000']);assert.equal(a.source.priority[0].satisfied[0].id,'test');
 assert.deepEqual(a.source.priority[0].invalidation,['原证据失效']);assert.equal(a.delivery.messageId,null);assert.equal(a.delivery.sourceMessageId,null);
 assert.equal(a.canNotify,false);assert.equal(a.canTrade,false);assert.equal(a.authorizesDelivery,false);
 assert.ok(a.reasonCodes.includes('ORIGINAL_RULE_ADMISSION_REQUIRED'));assert.ok(a.reasonCodes.includes('ORIGINAL_MESSAGE_RECEIPT_REQUIRED'));
 assert.equal(Object.isFrozen(a),true);assert.equal(Object.isFrozen(a.source.priority[0]),true);
 const before=S.readEvents(f.root).map(e=>e.hash);W.workspaceView(f.root,{}, {now:now+1});assert.deepEqual(S.readEvents(f.root).map(e=>e.hash),before);
});

test('same source and meaning remain stable across repeated reads, pagination and view clocks',t=>{
 const f=setup(t),a=W.workspaceView(f.root,{}, {now}).dailyResearchNotice;
 const later=W.workspaceView(f.root,{limit:1,offset:1}, {now:now+2000}).dailyResearchNotice;
 assert.deepEqual(later,a);assert.equal(later.fingerprint,a.fingerprint);assert.equal(a.source.screen.sourceAsOf,at(70));
 const report=review(),first=N.composeDailyResearchReview(report,a,{now}),second=N.composeDailyResearchReview(report,later,{now:now+2000});
 assert.deepEqual(second,first);
});

test('source revisions and changed explanations change the attachment identity while retaining original references',t=>{
 const f=setup(t),a=f.build(),limited=buildDailyConclusion([f.screen,f.analysis],{asOf:now,priorityLimit:0});
 const changed=f.build(limited);assert.equal(changed.status,'prepared');assert.notEqual(changed.textDigest,a.textDigest);assert.notEqual(changed.fingerprint,a.fingerprint);
 assert.equal(changed.source.screen.id,a.source.screen.id);assert.equal(changed.source.coverage.priorityLimit,0);
 const row=item();row.rationale.conditions.waiting=['等待新资料'];row.rationale.risks=['600003 原证据等待核实'];
 S.appendEvent(f.root,'screen',D.screeningRecord({items:[row]},{asOf:now,provenance:'isolated-source-revision'}),{requestId:'revised_attachment_screen',now:now+1});
 const current=W.workspaceView(f.root,{}, {now:now+2}).dailyResearchNotice;
 assert.equal(current.status,'prepared');assert.notEqual(current.source.screen.id,a.source.screen.id);assert.notEqual(current.fingerprint,a.fingerprint);
 assert.equal(current.source.watch[0].waiting[0],'等待新资料');assert.ok(current.codes.includes('600003'));assert.ok(current.contentCategories.includes('stock'));
});

test('immutable source bodies and original candidate projections cannot be replaced by self-consistent summary edits',t=>{
 const row=item();row.rationale.evidenceReferences[1].status='withdrawn';const f=setup(t,[row]);
 assert.equal(f.build().status,'prepared');assert.equal(f.summary.priority.length,0);assert.equal(f.summary.watch.length,1);
 const promoted=structuredClone(f.summary),candidate=promoted.watch.shift();candidate.eligible=true;candidate.reasons=[];
 promoted.priority.push(candidate);promoted.coverage.priority=1;promoted.coverage.eligible=1;promoted.coverage.watch=0;
 assert.equal(f.build(promoted).reasonCodes[0],'ORIGINAL_RESEARCH_PROJECTION_MISMATCH');
 for(const mutate of [s=>{s.watch[0].invalidation=[];},s=>{s.watch[0].name='改写原解释';},
  s=>{s.risks.rows=['删改原反证'];},s=>{s.coverage.input=0;},s=>{s.dispositions=[];}]){
  const changed=structuredClone(f.summary);mutate(changed);assert.equal(f.build(changed).status,'unavailable');
 }
 const event=structuredClone(f.screen);event.data.rows[0].name='原hash下篡改正文';
 assert.equal(f.build(f.summary,{screenEvent:event}).reasonCodes[0],'ORIGINAL_RESEARCH_SOURCE_MISMATCH');
});

test('watch-only content and visible prose stock references cannot be hidden under a research-only category',t=>{
 const row=item('600001');row.rationale.conditions.waiting=['核对600009原公告'];const f=setup(t,[row]),a=f.build();
 assert.equal(a.source.priority.length,0);assert.equal(a.source.watch.length,1);
 assert.ok(a.codes.includes('600001'));assert.ok(a.codes.includes('600009'));assert.ok(a.contentCategories.includes('stock'));assert.ok(a.contentCategories.includes('sector'));
});

test('missing originals, historical views, cross-day sources and future receipts are explicit unavailable attachments',t=>{
 const f=setup(t);
 assert.equal(N.buildDailyResearchAttachment(f.summary,{now}).status,'unavailable');
 assert.equal(f.build(f.summary,{historical:true}).reasonCodes[0],'HISTORICAL_RESEARCH_VIEW');
 assert.equal(f.build(f.summary,{now:at(71)}).reasonCodes[0],'HISTORICAL_RESEARCH_VIEW');
 const future=structuredClone(f.summary);future.asOf=now+1;assert.equal(f.build(future).status,'unavailable');
 const late={...f.screen,recordedAt:now+1};assert.equal(f.build(f.summary,{screenEvent:late}).status,'unavailable');
 const mismatch={...f.screen,hash:'a'.repeat(64)};assert.equal(f.build(f.summary,{screenEvent:mismatch}).status,'unavailable');
 const empty=buildDailyConclusion([],{asOf:now});assert.equal(N.buildDailyResearchAttachment(empty,{now}).reasonCodes[0],'ORIGINAL_RESEARCH_SOURCE_MISSING');
 const historical=W.workspaceView(f.root,{asOf:now},{now});assert.equal(historical.dailyResearchNotice.status,'unavailable');assert.ok(historical.dailyConclusion);
});

test('compose preserves the complete original review and binds the combined body and source',t=>{
 const f=setup(t),a=f.build(),report=review(),before=structuredClone(report),r=N.composeDailyResearchReview(report,a,{now});
 assert.equal(r.ok,true);assert.equal(r.report.text,report.text+'\n\n'+a.text);assert.deepEqual(r.report.source.review,report.source.review);
 assert.deepEqual(r.report.source.learning,report.source.learning);assert.equal(r.report.source.originalMetadata,'保留');
 assert.equal(r.report.source.dailyResearchNotice.fingerprint,a.fingerprint);assert.equal(r.report.source.dailyResearchNotice.composedTextDigest,r.textDigest);
 assert.ok(r.report.contentCategories.includes('stock'));assert.ok(r.report.contentCategories.includes('research'));
 assert.deepEqual(report,before);assert.equal(Object.isFrozen(r.report.source.review),true);assert.equal(Object.isFrozen(report),false);
 assert.equal(r.delivery.messageId,null);assert.equal(r.delivery.gatewayAccepted,false);assert.equal(r.authorizesDelivery,false);
 const changed=review();changed.text+='新原文';assert.notEqual(N.composeDailyResearchReview(changed,a,{now}).fingerprint,r.fingerprint);
});

test('invalid or already-authorized review envelopes cannot borrow existing body approvals',t=>{
 const f=setup(t),a=f.build();
 for(const patch of [{source:{}},{contentCategories:[]},{messageId:'b'.repeat(64)},{sourceMessageId:'b'.repeat(64)},
  {authorizesDelivery:true},{canNotify:true},{approved:true},{pushPolicy:{messageId:'b'.repeat(64)}},{text:''}]){
  const report={...review(),...patch},r=N.composeDailyResearchReview(report,a,{now});
  assert.equal(r.ok,false,JSON.stringify(patch));assert.deepEqual(r.report,report);assert.equal(r.canNotify,false);
 }
 const report=review();report.source.review.date=dates[69].replaceAll('-','');
 assert.equal(N.composeDailyResearchReview(report,a,{now}).reasonCodes[0],'ORIGINAL_REVIEW_RESEARCH_DAY_MISMATCH');
 const first=N.composeDailyResearchReview(review(),a,{now});assert.equal(N.composeDailyResearchReview(first.report,a,{now}).ok,false);
});

test('changed, expired and stale attachments are rejected without losing the original read-only report',t=>{
 const f=setup(t),a=f.build(),report=review();
 for(const mutate of [x=>{x.text+='改写';},x=>{x.source.originalSignalIds=['different'];},x=>{x.delivery.messageId='c'.repeat(64);},
  x=>{x.contentCategories=['research'];},x=>{x.source.priority[0].invalidation=[];}]){
  const changed=structuredClone(a);mutate(changed);const r=N.composeDailyResearchReview(report,changed,{now});
  assert.equal(r.ok,false);assert.deepEqual(r.report,report);assert.equal(r.delivery.messageId,null);
 }
 assert.equal(N.composeDailyResearchReview(report,a,{now:at(71)}).ok,false);
 const row=item();row.expiresAt=now+10;const expiring=setup(t,[row]);
 const short=expiring.build();assert.equal(short.status,'prepared');assert.equal(N.composeDailyResearchReview(report,short,{now:now+10}).ok,false);
 const refreshed=W.workspaceView(expiring.root,{}, {now:now+10}).dailyResearchNotice;
 assert.equal(refreshed.status,'prepared');assert.equal(refreshed.source.priority.length,0);assert.notEqual(refreshed.fingerprint,short.fingerprint);
 const unavailable=f.build(f.summary,{historical:true});assert.deepEqual(N.composeDailyResearchReview(report,unavailable,{now}).report,report);
});

test('A32/A48 original report attachment refuses forged industry direction and change counts',t=>{
 const f=setup(t),before=S.readEvents(f.root);
 for(const mutate of [
  s=>{s.directions=[{code:'invented',name:'无依据行业',relativeReturn:999,breadth:{coverage:1}}];},
  s=>{s.changes.screen.total=999;},
  s=>{s.changes.screen.rows=[{symbol:'600999',kind:'judgment-changed',reason:'伪造变化'}];},
  s=>{s.changes.analysis.sourceRunId='a'.repeat(64);}
 ]){
  const altered=structuredClone(f.summary);mutate(altered);
  assert.equal(f.build(altered).reasonCodes[0],'ORIGINAL_RESEARCH_PROJECTION_MISMATCH');
 }
 assert.deepEqual(S.readEvents(f.root),before);assert.equal(f.build().status,'prepared');
 const row=item();row.rationale.conditions.waiting=['新证据待核验'];
 S.appendEvent(f.root,'screen',D.screeningRecord({items:[row]},{asOf:now,provenance:'isolated-change-identity'}),{requestId:'native_change_projection',now:now+1});
 const view=W.workspaceView(f.root,{}, {now:now+2});
 assert.equal(view.dailyResearchNotice.status,'prepared');
 assert.equal(view.dailyResearchNotice.source.changes.screen.total,1);
 assert.deepEqual(view.dailyResearchNotice.source.changes,view.dailyConclusion.changes);
});

test('A32 archived evidence withdrawal changes the actual report, export and attachment without erasing the original',t=>{
 for(const patch of [
  ref=>{ref.withdrawnAt=at(70);},
  ref=>{ref.revokedAt=at(70);},
  ref=>{ref.invalidatedAt=at(70);},
  ref=>{ref.quality={sourceConflict:true};},
  ref=>{ref.quoteSourceConflict=true;}
 ]){
  const f=setup(t),original=W.workspaceView(f.root,{}, {now});
  assert.equal(original.dailyConclusion.priority.length,1);
  const row=item();patch(row.rationale.evidenceReferences[1]);
  const data=D.screeningRecord({items:[row]},{asOf:now,provenance:'original-evidence-revision-test'});
  S.appendEvent(f.root,'screen',data,{requestId:'withdrawn_report_reference',now:now+1});
  const view=W.workspaceView(f.root,{}, {now:now+2});
  assert.equal(view.dailyConclusion.priority.length,0);
  assert.equal(view.dailyConclusion.coverage.input,1);
  assert.equal(view.dailyConclusion.changes.screen.total,1);
  assert.equal(view.dailyConclusion.changes.screen.rows[0].kind,'judgment-changed');
  assert.equal(view.dailyResearchNotice.status,'prepared');
  assert.equal(view.dailyResearchNotice.source.changes.screen.total,1);
  assert.match(view.dailyResearchNotice.text,/变化：1 项筛选变化/);
  assert.deepEqual(W.exportResearch(view).dailyConclusion,view.dailyConclusion);
  assert.deepEqual(W.exportResearch(view).dailyResearchNotice,view.dailyResearchNotice);
  assert.equal(S.readEvents(f.root).find(e=>e.hash===f.screen.hash).data.rows[0].researchContext.evidenceReferences[1].withdrawnAt,undefined);
  assert.equal(view.canNotify,false);assert.equal(view.canTrade,false);
  // A repeated archive of unchanged original evidence is not a second change.
  S.appendEvent(f.root,'screen',{...data,asOf:now+3},{requestId:'same_report_reference_again',now:now+4});
  const repeated=W.workspaceView(f.root,{}, {now:now+5});
  assert.equal(repeated.dailyConclusion.changes.screen.total,0);
 }
});
