import test from 'node:test';
import assert from 'node:assert/strict';
import {arAggregate,arOutcomeBadges} from '../public/nova/auction-review-summary.mjs';

test('Nova separates a flat close and unknown high from actual declines and misses',()=>{
 const flat=arOutcomeBadges({pending:false,closePct:0});
 assert.match(flat,/收·平/);
 assert.match(flat,/高·\?/);
 assert.match(arOutcomeBadges({pending:false,nd_p3:false,closePct:-0.02}),/高·&lt;3%/);
});
test('Nova excludes sub-tier and incomplete next-session observations from the primary denominator',()=>{
 const item=hit=>({date:'20261015',outcome:{pending:false,nd_limit:false,nd_p3:hit,closePct:0,highPct:hit?0.04:0.01}});
 const aggregate=arAggregate([item(true),item(false),item(true),item(false),{...item(false),tier:'sub'}]);
 assert.match(aggregate,/次强档另列 1 条/);
 assert.match(aggregate,/50\.0%/);
 assert.match(aggregate,/\(2\/4\)/);
 const missing=item(false);missing.outcome.closePct=null;
 assert.match(arAggregate([missing]),/暂无已出次日结果的样本/);
});
