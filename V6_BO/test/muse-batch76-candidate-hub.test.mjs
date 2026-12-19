import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {batch72RouteFor, dispatchBatch72} from '../public/nova/muse-batch72-dispatch.mjs';
import {SEMANTICS_423_IDS} from '../public/nova/muse-semantics-423.mjs';

const html = readFileSync(new URL('../public/nova/muse-candidate.html', import.meta.url), 'utf8');

test('batch76 candidate wires batch72 hub into 423 validator', () => {
  assert.match(html, /from '\.\/muse-batch72-dispatch\.mjs'/);
  assert.match(html, /const hubRoute = batch72RouteFor\(id\)/);
  assert.match(html, /dispatchBatch72\(id, payload,\s*\{ now: ctx423\.now, tradeDay: ctx423\.tradeDay, roster: ctx423\.roster \}\)/);
  assert.match(html, /not-formally-accepted/);
  // 只展示状态/路由/验收，不把 hub 证据或载荷整包塞进页面
  assert.doesNotMatch(html, /JSON\.stringify\(hub/);
});

test('batch76 hub-only ids are reachable, overlap ids keep both layers', () => {
  assert.equal(SEMANTICS_423_IDS.includes('FN110'), false);
  assert.equal(batch72RouteFor('FN110'), 'wire01');
  assert.equal(SEMANTICS_423_IDS.includes('EV10'), true);
  assert.equal(batch72RouteFor('EV10'), 'wire07');
  assert.equal(batch72RouteFor('POOL01'), null);
  assert.equal(SEMANTICS_423_IDS.includes('POOL01'), true);
  assert.equal(batch72RouteFor('NOPE999'), null);
});

test('batch76 hub dispatch never upgrades to formal acceptance', () => {
  const r = dispatchBatch72('FN110', {status: 'executed', role: 'edit'});
  assert.notEqual(r.status, 'executed');
  assert.equal(r.route, 'wire01');
});
