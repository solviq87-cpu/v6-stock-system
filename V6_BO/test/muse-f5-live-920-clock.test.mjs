// F5 正式页逐段适配永久回归:920xxx 市场归一 + decisionClock 注入。
// 原反例:muse-live.html 核心链 /^[69]/->sh 误判 920xxx 北交所为沪市,
// 且 coreArgs 无 decisionClock,MD30 判定前重取时不触发。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeStockCode } from '../public/nova/muse-code-normalize.mjs';

const html = readFileSync(new URL('../public/nova/muse-live.html', import.meta.url), 'utf8');

test('F5正式页原反例:920xxx归一bj不再误判sh,判不出未判定不猜', () => {
  assert.equal(normalizeStockCode('920002').market, 'bj');
  assert.equal(normalizeStockCode('920002').key, 'bj920002');
  assert.equal(normalizeStockCode('600000').key, 'sh600000');
  assert.equal(normalizeStockCode('000001').key, 'sz000001');
  assert.equal(normalizeStockCode('830001').market, 'bj');
  assert.equal(normalizeStockCode('830001').legacy, true);
  assert.notEqual(normalizeStockCode('399001').status, 'ok');
  assert.notEqual(normalizeStockCode('123456').status, 'ok');
  assert.equal(normalizeStockCode('123456').market, null);
  assert.equal(normalizeStockCode('123456').key, null);
});

test('F5正式页接线:用归一模块、无^[69]猜市场、注入decisionClock', () => {
  assert.match(html, /import \{ normalizeStockCode \} from '\.\/muse-code-normalize\.mjs'/);
  assert.doesNotMatch(html, /\/\^\[69\]\/\.test\(code\) \? 'sh' : 'sz'/);
  assert.match(html, /const codeNorm = normalizeStockCode\(code\)/);
  assert.match(html, /codeNorm\.status !== 'ok'[\s\S]{0,200}市场未判定/);
  assert.match(html, /const market = codeNorm\.market/);
  assert.match(html, /const quoteKey = codeNorm\.key/);
  assert.match(html, /decisionClock: \(\) => Date\.now\(\)/);
  // 判不出须在扫描/取数之前返回,不发取数不拼默认市场 key。
  const normAt = html.indexOf('const codeNorm = normalizeStockCode(code)');
  const scanAt = Math.max(html.indexOf('coreScanBridge.startAuthoritativeRound'), html.indexOf('coreScanBridge.startFullRound'));
  const routedAt = html.indexOf('runRoutedCoreChain({ code, market,');
  assert.ok(normAt > 0 && scanAt > normAt && routedAt > scanAt);
});
