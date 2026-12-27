import test from 'node:test';
import assert from 'node:assert/strict';
import {decisionAccountReviewRows} from '../public/nova/daily-pick-review.mjs';
import {decisionSelectionSummary} from '../public/nova/decision-brief.mjs';
const current={day:'2026-12-28',calculatedAt:Date.parse('2026-12-28T01:08:53+08:00'),
 sessionOpen:false,cards:[],weather:{label:'谨慎'},qualifiedCount:0,
 scan:{status:'unconfirmed',outcome:'session-closed'}};
const view=decisionCenter=>new Map(decisionAccountReviewRows({decisionCenter}));
test('C23 and C37 never turn a closed, partial, stale or unobserved scan into zero selections',()=>{
 for(const b of [current,...['disabled','partial','source-unavailable','stale','unconfirmed','finished'].map(status=>({
   ...current,sessionOpen:true,scan:{status,outcome:status}
 })),{...current,scan:null},{...current,sessionOpen:true,scan:undefined}]){
  const rows=view(b),summary=decisionSelectionSummary(b);
  assert.equal(summary.count,null);
  assert.ok(rows.get('当期入选').includes(summary.title));
  assert.doesNotMatch(rows.get('当期入选')+rows.get('扫描回执'),/0 只|零入选/);
 }
});
test('C23 and C37 separate real empty screening from a confirmed risk veto',()=>{
 for(const outcome of ['screened-empty','risk-blocked']){
  const b={...current,sessionOpen:true,scan:{status:'finished',outcome}};
  const rows=view(b);
  assert.match(rows.get('当期入选'),/0 只/);
  assert.ok(rows.get('当期入选').includes(decisionSelectionSummary(b).title));
  assert.match(rows.get('扫描回执'),/合格 0 只/);
 }
});
