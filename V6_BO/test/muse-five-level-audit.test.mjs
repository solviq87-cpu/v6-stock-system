import test from 'node:test';import assert from 'node:assert/strict';
import {actionGuard as g14} from '../public/nova/muse-wiring-batch14.mjs';
import {actionGuard as g15} from '../public/nova/muse-wiring-batch15.mjs';
import {safeText} from '../public/nova/muse-wiring-batch13.mjs';
import {sellableQty,signoffGate,regressionVerdict} from '../muse-takeover/batch4-sim-acceptance.mjs';
test('五级整改:actionGuard默认拒绝',()=>{for(const g of [g14,g15]){assert.equal(g('view','DELETE').allowed,false);assert.equal(g(null,'GET').allowed,false);assert.equal(g('view','GET').allowed,false);assert.equal(g('edit','GET').allowed,true);assert.equal(g('edit','POST').allowed,true);}});
test('五级整改:敏感脱敏',()=>{const s=safeText({boundPhone:'13800000000',token:'abc',name:'x'});assert.ok(!s.includes('13800000000'));assert.ok(!s.includes('abc'));});
test('五级整改:T+1与签收门禁',()=>{assert.equal(sellableQty({qty:100,todayBuy:100,date:'2026-12-17'},'2026-12-18'),100); // 昨日买今日可卖
assert.equal(signoffGate({total:10,passed:10,failed:0,blocked:0,unknown:0,untested:1},{caseId:1,log:1,revision:1,fingerprint:1}).allowed,false);assert.equal(regressionVerdict({passed:0,failed:0}).pass,false);});
