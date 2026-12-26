'use strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const V = path.join(ROOT, 'docs/validation');
const ev = JSON.parse(fs.readFileSync(path.join(V, 'fayo-wb123-linux-env-gate-recheck-20261225.json'), 'utf8'));
const wf = fs.readFileSync(path.join(ROOT, ev.workflow.path), 'utf8');

test('WB-123 Linux 复验 workflow 为只读：保留原 3 个环境门及新增 4 个测试、无写权限、不改断言或源码', () => {
  assert.match(wf, /name: V6 Linux Env Gate Recheck/);
  assert.match(wf, /runs-on: ubuntu-24\.04/);
  assert.match(wf, /permissions:\s*\n\s*contents: read/);
  assert.ok(!/contents: write|actions: write|statuses: write/.test(wf));
  const tests = ['research-live-http-isolated.test.js', 'auction-evidence-rules.test.js', 'learning-status-http.test.js'];
  for (const t of tests) assert.ok(wf.includes(t), 'workflow 必须包含 ' + t);
  assert.ok(!/sed |perl -|echo .* >|git apply|patch /.test(wf), '不得改写测试/源码');
  assert.deepEqual([...wf.matchAll(/V6_BO\/tests\/([\w.-]+)/g)].map(x=>x[1]),[
    ...tests,'evolution-workflow-diagnostic-version.test.js','wb127-total-taskbook-closure.test.mjs',
    'wb128-real-verification.test.mjs','fayo-integration-http-1229.test.js']);
});

test('WB-123 真实 Linux CI 结论与 TAP 统计自洽', () => {
  const c = ev.ciRun, t = ev.tap;
  assert.equal(c.runId, 51797345946);
  assert.equal(c.jobId, 160132317972);
  assert.equal(c.status, 'completed');
  assert.equal(c.conclusion, 'success');
  assert.equal(c.commit, ev.head);
  assert.equal(c.flock, '/usr/bin/flock');
  assert.match(c.runnerOs, /Ubuntu 24\.04/);
  assert.equal(t.tests, 15);
  assert.equal(t.pass, 15);
  assert.equal(t.fail, 0);
  assert.equal(t.cancelled + t.skipped + t.todo, 0);
});

test('WB-123 三项 Windows 环境门测试文件真实存在且对应子测试名一致', () => {
  assert.equal(ev.windowsBlockedTests.length, 3);
  const subtests = {
    'auction-evidence-rules.test.js': 'offline CLI never opens a remote network or writes over an existing file',
    'learning-status-http.test.js': 'real learning HTTP preserves raw outcomes, enforces auth and single flight'
  };
  for (const x of ev.windowsBlockedTests) {
    const p = path.join(ROOT, x.file);
    assert.equal(fs.existsSync(p), true, x.file);
    assert.equal(x.linuxResult.startsWith('通过'), true);
    if (subtests[path.basename(x.file)]) {
      assert.ok(fs.readFileSync(p, 'utf8').includes(subtests[path.basename(x.file)]));
    }
  }
});

test('WB-123 五项既有失败分类不变、环境差异已由 Linux 复验确认但不计通过', () => {
  const f = ev.fiveFailuresReclassification;
  assert.equal(f.batchIntroduced, 0);
  assert.equal(f.existing, 5);
  assert.equal(f.selfReferentialBaselineDriftGates, 3);
  assert.equal(f.windowsEnvironmentGates, 2);
  assert.equal(f.linuxVerifiedEnvironmentDifference, true);
  assert.equal(f.noGateRelaxation, true);
  assert.equal(ev.acceptanceConsequence.notClaimed.includes('不因环境门解除而虚假签收'), true);
  assert.equal(ev.scope.includes('不改任何测试断言'), true);
});

test('WB-123 台账分母与边界不变', () => {
  const u = JSON.parse(fs.readFileSync(path.join(V, 'fayo-wb122-unified-acceptance-20261225.json'), 'utf8'));
  assert.deepEqual(u.ledger.sixStateDenominators, {
    signed: 949, pendingDevelopment: 62, pendingIntegration: 121,
    candidateReview: 47, intradayPending: 8, externalBlocked: 42, total: 1229
  });
  assert.equal(u.ledger.denominatorUnchanged, true);
  assert.equal(ev.boundaries.length, 4);
  assert.equal(ev.inheritedHead, '0b0101d3e756af9c49a4e67f50ea1e54328adb11');
});
