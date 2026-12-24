import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {P1B_SIMPLE56_IDS} from '../public/nova/muse-p1b-handler-complete.mjs';
import {dispatchIntegrated,INTEGRATION_WIRED} from '../public/nova/muse-integration-hub.mjs';
import {batch72RouteFor} from '../public/nova/muse-batch72-dispatch.mjs';
import {SEMANTICS_423_IDS} from '../public/nova/muse-semantics-423.mjs';

const html = readFileSync(new URL('../public/nova/muse-candidate.html', import.meta.url), 'utf8');

test('P1-B169 simple56 all wired through integration hub dispatch', () => {
  assert.equal(P1B_SIMPLE56_IDS.length, 56);
  assert.equal(INTEGRATION_WIRED.p1b, 56);
  for (const id of P1B_SIMPLE56_IDS) {
    const r = dispatchIntegrated(id, {});
    assert.equal(r.wired, true, id);
    assert.equal(r.route, 'p1b-handler169', id);
    assert.equal(r.id, id);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
    // 空载荷不得冒充代码完整：只能 unknown/rejected
    assert.ok(['unknown','rejected'].includes(r.state), `${id}:${r.state}`);
  }
});

test('P1-B169 candidate gate does not block hub-only ids', () => {
  // 事实基线：56 条 0 条在 423 表，仅 8 条有 batch72 路由，
  // 旧门禁 (!in423 && !hubRoute) 会挡住其余 48 条。
  assert.equal(P1B_SIMPLE56_IDS.filter(id=>SEMANTICS_423_IDS.includes(id)).length, 0);
  assert.equal(P1B_SIMPLE56_IDS.filter(id=>batch72RouteFor(id)).length, 8);
  // 唯一真源定版：无 in423/hubRoute 门禁，owner 名册决定可达性
  assert.match(html, /liveEntry\.dispatchLive\(rawId/);
  assert.doesNotMatch(html, /!in423 && !hubRoute/);
});

test('P1-B169 uppercase candidate input normalizes 15.A/18.A', () => {
  for (const [typed, canonical] of [['15.A','15.a'],['18.A','18.a']]) {
    const r = dispatchIntegrated(typed, {});
    assert.equal(r.wired, true, typed);
    assert.equal(r.id, canonical);
  }
});

test('P1-B169 positive payload reaches handler, remainder stays unwired', () => {
  const flow = dispatchIntegrated('FLOW01', {
    from:{stage:'market-analysis',sampleId:'s1',code:'600000',freezeHash:'h',at:1},
    to:{stage:'full-scan',sampleId:'s1',code:'600000',freezeHash:'h',at:2}});
  assert.equal(flow.state, 'code-complete');
  assert.equal(flow.wired, true);
  assert.equal(dispatchIntegrated('SYS37', {mode:'readonly'}).state, 'code-complete');
  // 中等63/复杂50 样本不得被本批冒充接线完成；中央集成4 后
  // 09.a 已由 readback31 接线，但空载荷只 incomplete 不冒充完成。
  const study = dispatchIntegrated('09.a', {});
  assert.equal(study.wired, true);
  assert.equal(study.route, 'p1b-recon-health-readback');
  assert.equal(study.status, 'incomplete-denominator');
  assert.equal(study.acceptance, 'not-formally-accepted');
  const r = dispatchIntegrated('FN095', {});
  // wave20 中央集成：FN095 已接 p1b82 隔离契约（wired 但不执行写、
  // 不冒充真实后端），旧「未接线」断言更新为隔离口径。
  assert.equal(r.wired, true, 'FN095');
  assert.equal(r.route, 'p1b82-isolation', 'FN095');
  assert.equal(r.countsAsReal, false, 'FN095');
  assert.equal(r.realPost, false, 'FN095');
  assert.equal(r.acceptance, 'not-formally-accepted', 'FN095');
});
