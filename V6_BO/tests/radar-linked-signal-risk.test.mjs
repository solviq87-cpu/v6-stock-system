import test from 'node:test';
import assert from 'node:assert/strict';
import {frozenSignalSummary} from '../public/nova/opportunity-radar.js';

test('linked evidence keeps original risk, thresholds, distinct source clocks and limitations',()=>{
 const at=Date.parse('2026-12-25T11:26:51.553+08:00');
 const text=frozenSignalSummary({triggerAt:at,strategyVersion:'archived-rule-v1',
  quote:{price:7.26,quoteSource:'tencent',quoteAt:at-6553,receivedAt:at-11},
  risk:{text:'炸板风险',invalidWhen:'离开区间'},conditions:[
   {label:'触及涨停区间',value:10,operator:'>=',threshold:9.75,updatedAt:at,source:'frozen-live-rule:limit-price'},
   {label:'原值为零',value:0,operator:'<',threshold:1,updatedAt:at}],
  status:'partial',missingReasons:['INCOMPLETE_TRIGGER_CONDITIONS']});
 for(const part of ['archived-rule-v1','炸板风险','离开区间','7.26 元','tencent','11:26:45.000','11:26:51.542',
  '11:26:51.553','触及涨停区间 10 >= 9.75','原值为零 0 < 1','frozen-live-rule:limit-price',
  '证据不完整','INCOMPLETE_TRIGGER_CONDITIONS','未经独立认证'])assert.ok(text.includes(part),part);
});

test('missing evidence stays unknown without reconstructing a quote or risk judgment',()=>{
 const text=frozenSignalSummary({quote:{price:null},conditions:[{value:null,threshold:null}]});
 for(const part of ['价格待核验','风险 未登记','失效条件 未登记','时点待核验','来源未知','未判定','版本待核验'])
  assert.ok(text.includes(part),part);
 assert.doesNotMatch(text,/null|undefined|NaN|0 元/);
});
