import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import journal from '../src/core/news-evidence-journal.js';
import macro from '../src/core/fayo-policy-macro-study.js';
import capital from '../src/core/capital-policy-readout.js';
import {beijingTime,newsCardReadout,policyStageRows} from '../public/nova/phoenix-card-readouts.mjs';
import {digest,extendNews} from '../public/nova/c19-digest.mjs';

// Synthetic editions exercise the real journal and report projection, never a live feed.
const now=Date.parse('2026-01-06T10:10:00+08:00');
const original=now-40000,revision=now-30000,received=now-20000,recorded=now-10000;
function input(t,publishedAt=original){
 const dir=mkdtempSync(join(tmpdir(),'fayo-policy-edition-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const root=join(dir,'archive');
 const item={schemaVersion:1,kind:'original',source:'fixture',eventId:'a1',sourceRevisionId:'ed1',
  url:'https://example.test/archived',title:'隔离验证 · 政策',body:'修订的说明',bodyScope:'provider-summary',
  supersedes:null,publishedAt,receivedAt:received,revisedAt:null,firstObservedEditionRevisedAt:revision,securities:['600000']};
 const {eventHash}=journal.appendBatch(root,[item],{now:recorded}).results[0];
 const query=(offset=0)=>journal.queryAt(root,{now,asOf:now,limit:1,offset});
 const declaration={id:'d1',revision:1,source:item.source,kind:'stage',policyId:'p1',stage:'announced',effectiveDate:null,
  newsRef:eventHash,inputOrigin:'explicit-private-import',archiveHash:'b'.repeat(64),recordedAt:now};
 const study=macro.policyStudy([declaration],journal.readJournal(root,{now}),null,{asOf:now});
 assert.equal(study.stages[0].status,'current-declaration');
 const report={mode:'fayo-deep-research',generatedAt:now,replica:false,researchOnly:true,canTrade:false,canNotify:false,
  research:{modules:{67:{policyStudy:study}}}};
 return {root,item,query,report,study};
}
test('EV15 C19 first local edition may already have been corrected by the publisher',t=>{
 const {query}=input(t);
 const view=digest(query(),now);
 assert.equal(view.items[0].revision,beijingTime(revision));
 assert.equal(view.items[0].publishedAt,beijingTime(original));
 assert.equal(view.items[0].first,beijingTime(received));
 assert.match(JSON.stringify(newsCardReadout(query()).rows),/修订 2026-01-06 10:09:30/);
 for(const bad of [null,received+1,original-1,'invalid']){
  const r=query();r.rows[0].evidence.firstObservedEditionRevisedAt=bad;
  assert.equal(digest(r,now),null);
  assert.equal(newsCardReadout(r).items.length,0);
 }
});
test('EV15 C19 an older page cannot move a correction backwards or change a checked prefix',t=>{
 const {query,root,item}=input(t);
 const {firstObservedEditionRevisedAt,...rest}=item;
 journal.appendBatch(root,[{...rest,kind:'revised',receivedAt:now,revisedAt:now-4000,
  sourceRevisionId:'ed2',supersedes:query().rows[0].eventHash}],{now});
 const first=query(),older=query(1);
 const page=digest(first,now);
 assert.ok(extendNews(page,older));
 assert.equal(page.items[0].first,beijingTime(received));
 first.rows[0].evidence.revisedAt=revision-1000;
 const conflict=digest(first,now);
 assert.equal(extendNews(conflict,older),false);
 assert.equal(conflict.loaded,1);assert.equal(conflict.items[0].first,null);
});
test('EV15 preserves known and unknown original publication separately from this edition and its arrival',t=>{
 for(const first of [original,null]){
  const {report}=input(t,first);
  const out=capital.capitalPolicyReadout(report,null,now);
  const s=out.stages[0];
  assert.equal(s.originalPublishedAt,first);
  assert.equal(s.publishedAt,revision);
  assert.equal(s.sourceReceivedAt,received);
  assert.equal(s.newsRecordedAt,recorded);
  assert.equal(s.declaredAt,now);
  const row=policyStageRows(out).rows[0][1];
  assert.ok(row.includes('原文首发 '+(beijingTime(first)||'未判定')),row);
  assert.ok(row.includes('本版发布 '+beijingTime(revision)),row);
  assert.ok(row.includes('接收 '+beijingTime(received)),row);
 }
});
test('EV15 a contradictory source clock cannot present a current policy or its stock links',t=>{
 const {report,study}=input(t);
 const valid=capital.capitalPolicyReadout(report,null,now);
 const row=study.stages[0],e=row.evidence;
 for(const patch of [{sourcePublishedAt:received+1},{originalPublishedAt:revision+1},{sourceReceivedAt:recorded+1},
   {newsRecordedAt:now+1},{recordedAt:now-1}]){
  row.evidence={...e,...patch};
  assert.equal(capital.capitalPolicyReadout(report,null,now).stages.length,0);
 }
 for(const patch of [{publishedAt:now+1},{declaredAt:now+1},{sourceReceivedAt:revision-1},{originalPublishedAt:revision+1}]){
  const ui=policyStageRows({...valid,stages:[{...valid.stages[0],...patch}]});
  assert.ok(ui.issues.length);assert.doesNotMatch(JSON.stringify(ui.rows),/当前来源声明|600000/);
 }
});
test('EV15 rejects missing receipts and invalid report clocks without inventing an empty archive',t=>{
 const {report,study,query}=input(t);
 const show=()=>policyStageRows(capital.capitalPolicyReadout(report,null,now));
 const stage=study.stages[0],e=stage.evidence;
 for(const partial of [null,{...e,source:' '},...['sourceReceivedAt','newsRecordedAt','recordedAt'].map(k=>({...e,[k]:null}))]){
  stage.evidence=partial;
  const view=show();
  assert.ok(view.issues.length);assert.doesNotMatch(JSON.stringify(view.rows),/暂无已归档|当前来源声明|600000/);
 }
 stage.evidence=null;stage.status='unbound';
 assert.deepEqual(show().issues,[]);
 study.asOf=now+1;assert.ok(show().issues.length);
 study.asOf=now;report.generatedAt=now+1;assert.ok(show().issues.length);
 for(const rows of [[],query().rows]){
  const view=newsCardReadout({...query(),rows,asOf:Date.now()+100000,receiptTiming:{realTimeDetectionCertified:true}});
  assert.ok(view.issues.length);assert.doesNotMatch(JSON.stringify(view.rows),/已认证|版本记录|600000/);
 }
});
