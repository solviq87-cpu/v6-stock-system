'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {accountRuleExplanation}=require('../src/core/research-trading-rule-evidence');
const {orderActionBoundary,afterHoursRule}=require('../src/core/research-order-session-rules');
test('B01/B08 source hashes bind frozen official bytes and never become actual rule approval',()=>{
 const now=Date.parse('2026-12-03T20:00:00+08:00'),r=accountRuleExplanation({asOf:'2026-12-03',checkedAt:now});
 assert.equal(r.canTrade,false);assert.equal(r.ruleApprovalGranted,false);assert.equal(r.originalExecutionGatesUnchanged,true);
 assert.ok(r.evidence.length>=10);for(const e of r.evidence){assert.match(e.sourceUrl,/^https:\/\/(www\.sse\.com\.cn|docs\.static\.szse\.cn)\//);assert.match(e.sourceSha256,/^[a-f0-9]{64}$/);assert.ok(e.clauses.length);assert.equal(e.status,'bounded-official-text-inspected');}
 const deferred=r.evidence.find(e=>e.ruleId==='SSE-2026-deferred-block-terms');assert.ok(deferred.clauses.every(clause=>clause.startsWith('3.6.')));assert.ok(!deferred.clauses.includes('3.7'));
 assert.ok(accountRuleExplanation({asOf:'2026-11-16',checkedAt:Date.parse('2026-11-16T10:00:00+08:00')}).evidence.every(e=>e.status==='source-observed-after-asof'));
 assert.ok(accountRuleExplanation({asOf:'2026-12-04',checkedAt:now+86400000}).evidence.every(e=>e.status==='outside-reviewed-date-range'));
 assert.ok(accountRuleExplanation({asOf:'2026-12-03',checkedAt:NaN}).evidence.every(e=>e.status==='invalid-observation-clock'));
 r.evidence[0].clauses.length=0;assert.ok(accountRuleExplanation({asOf:'2026-12-03',checkedAt:now}).evidence[0].clauses.length,'caller cannot mutate the frozen rule register');
});
test('B04 date and market scope never certify unknown suspension, BSE or historical rules',()=>{
 const input={hhmm:'09:27',action:'submit',market:'sh-main',asOf:'2026-12-03',suspended:false};
 const r=orderActionBoundary(input);assert.equal(r.allowed,false);assert.equal(r.regime,'SSE-2026-3.3.1');assert.equal(r.canTrade,false);
 for(const patch of [{market:'bse'},{asOf:'2026-07-03'},{suspended:undefined},{suspended:true},{securityType:'ETF'}])assert.equal(orderActionBoundary({...input,...patch}).status,'unknown');
 assert.equal(orderActionBoundary({...input,hhmm:'10:00',action:'cancel',market:'sz-main'}).regime,'SZSE-2026-3.3.1');
});
test('B05 ordinary after-hours schedules are separate from block-trade deferrals, closing status and ordinary-volume inputs',()=>{
 const input={market:'sh-main',asOf:'2026-12-03',hhmm:'09:20',suspendedAtClose:false,channelAvailable:true};
 assert.equal(afterHoursRule(input).submissionScheduled,false);assert.equal(afterHoursRule({...input,market:'sz-main'}).submissionScheduled,true);
 const match=afterHoursRule({...input,hhmm:'15:10'});assert.equal(match.matchingScheduled,true);assert.equal(match.canTrade,false);assert.equal(match.executionEligible,null);assert.equal(match.ordinaryCloseBackfillAllowed,false);assert.equal(match.volumeBasis,'after-hours-fixed-price-only');
 assert.equal(afterHoursRule({...input,hhmm:'15:30'}).matchingScheduled,false);
 assert.equal(afterHoursRule({...input,suspendedAtClose:true}).disclosedStateAllowsParticipation,false);
 for(const patch of [{suspendedAtClose:undefined},{channelAvailable:undefined},{market:'bse'},{asOf:'2026-07-03'},{securityType:'bond'},{hhmm:'15:60'}])assert.equal(afterHoursRule({...input,...patch}).status,'unknown');
});
