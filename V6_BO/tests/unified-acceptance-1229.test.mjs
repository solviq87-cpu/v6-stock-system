'use strict';
/**
 * WB-122 批次3 · 原 1229 项按原编号统一验收的可复现核实。
 * 真实核实台账分母、47/46/39/65 证据路径与本轮真实处置；不虚假签收。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '../..');
const V = 'docs/validation/';
const read = p => JSON.parse(fs.readFileSync(path.join(ROOT, V, p), 'utf8'));
const ev = read('fayo-wb122-unified-acceptance-20261225.json');
const b1 = read('fayo-wb122-original-archive-restoration-20261225.json');
const b2 = read('fayo-wb122-real-market-effect-20261225.json');
const c = read('fayo-unified-ruling-c39-c26-20261225.json');
const owner = {};
for (const g of ['C26', 'C39']) for (const x of c[g]) owner[x['id']] = g;

function exists(e) {
  e = String(e).trim();
  if (!e) return false;
  if (e.startsWith('commit:')) return spawnSync('git', ['cat-file', '-t', e.split(':')[1]], { cwd: ROOT }).status === 0;
  if (/^(docs|V6_BO|scripts)\//.test(e)) return fs.existsSync(path.join(ROOT, e));
  if (/\.(json|js|cjs|py)$/.test(e)) return fs.existsSync(path.join(ROOT, V, e));
  return false;
}

test('WB-122 台账：1229 行唯一台账与六类分母不变、949 已签收不重做', () => {
  const csv = fs.readFileSync(path.join(ROOT, V, 'fayo-168-20261217', 'items.csv'), 'utf8').trim().split(/\r?\n/);
  assert.equal(csv.length - 1, 1229);
  assert.equal(ev.ledger.rows, 1229);
  assert.deepEqual(ev.ledger.sixStateDenominators, {
    signed: 949, pendingDevelopment: 62, pendingIntegration: 121,
    candidateReview: 47, intradayPending: 8, externalBlocked: 42, total: 1229
  });
  assert.equal(949 + 62 + 121 + 47 + 8 + 42, 1229);
  assert.equal(ev.ledger.signedNotRedone, 949);
  assert.equal(ev.ledger.denominatorUnchanged, true);
  const dev = read('fayo-1149-development.json');
  assert.equal(dev.tasks.length, 1229);
  assert.equal(dev.tasks.filter(t => t.signed).length, 949);
});

test('WB-122 47 项候选：逐项证据齐备、原验收条件不变、不叠加其它任务条件', () => {
  const r = ev.candidateReview47;
  assert.equal(r.total, 47);
  assert.equal(r.proofsAllExist, 47);
  assert.equal(r.reviewRecord, 47);
  assert.equal(r.criteriaPolicy.ownOriginalAcceptanceCriteriaOnly, true);
  assert.equal(r.criteriaPolicy.noCrossTaskCriteriaStacking, true);
  assert.equal(r.criteriaPolicy.technicalSubmissionOnly, true);
  assert.equal(r.dispositions['submit-to-ayin'], 47);
  assert.deepEqual(r.indexReuse.sort(), ['REPORT03', 'REPORT12', 'REPORT13', 'UI12']);
  for (const it of r.items) {
    for (const p of it.proofs) assert.ok(exists(p), it.id + ' 证据缺失 ' + p);
    assert.equal(it.noStackedCriteria, true);
    assert.equal(it.noRepeatedDevelopment, true);
  }
});

test('WB-122 46 项 A 直接继承、39 项 B 补证：证据路径真实存在', () => {
  assert.equal(ev.inherited46.total, 46);
  assert.equal(ev.inherited46.allEvidencePathsExist, 46);
  for (const a of ev.inherited46.items) for (const e of a.evidence) assert.ok(exists(e), a.id + ' 继承证据缺失 ' + e);
  assert.deepEqual(ev.classDistribution183, { A: 46, B: 39, C: 65, D: 33 });
  assert.equal(ev.remaining183.total, 183);
  assert.equal(ev.evidenceSupplement39.total, 39);
  assert.equal(ev.evidenceSupplement39.allEvidencePathsExist, ev.evidenceSupplement39.total);
  for (const r of ev.remaining183.items.filter(x => x.class === 'B'))
    for (const e of r.evidence) assert.ok(exists(e), r.id + ' B 类证据缺失 ' + e);
});

test('WB-122 65 项真实缺口：逐项核实、本轮真实处置覆盖与原编号归属一致', () => {
  const r = ev.realGap65;
  assert.equal(r.total, 65);
  assert.equal(r.C26, 26);
  assert.equal(r.C39, 39);
  assert.equal(r.allEvidencePathsExist, 65);
  assert.equal(r.wb122DispositionCovered, 42);
  assert.equal(r.wb122DispositionNotCovered.length, 23);
  for (const x of r.items) assert.equal(x.allEvidencePathsExist, true, x.id + ' 证据路径必须齐备');
  // 真实核实 C26/C39 原清单中逐项点名的证据路径
  for (const g of ['C26', 'C39']) for (const x of c[g])
    for (const e of x.evidence) assert.ok(exists(e), x.id + ' 原清单证据缺失 ' + e);
  // 任何按原编号的处置，其 group 必须与该编号在 C26/C39 真实清单中的归属一致
  for (const src of [b1, b2]) for (const it of src.itemDisposition)
    if (owner[it.id]) assert.equal(it.group, owner[it.id], it.id + ' group 必须与原编号归属一致');
});

test('WB-122 本轮真实工作与环境门：不虚假签收、不绕过既有门禁', () => {
  const w = ev.wb122RealWork;
  assert.equal(w.batch1.result, '4/4/0');
  assert.equal(w.batch2.result, '4/4/0');
  assert.ok(fs.existsSync(path.join(ROOT, V, 'fayo-wb122-real-market-input-20261225.json')));
  assert.equal(b1.calendarHorizonResolution.targets['10'], '2027-01-06');
  assert.equal(b1.calendarHorizonResolution.targets['20'], '2027-01-20');
  assert.equal(b2.counts.symbols, 24);
  assert.equal(b2.counts.commonTradeDates, 389);
  assert.equal(b2.realEffect.publicFactors.productionWeightsChanged, false);
  assert.ok(w.batch3.realEnvironmentGate.includes('flock'));
  // 历史环境与本次宿主独立取证。Linux 必须实际获得排他锁。
  const flock = spawnSync('flock', ['--version'], { encoding: 'utf8' });
  if(process.platform==='linux'){
    assert.equal(flock.status,0);
    const lock=spawnSync('flock',['-n',import.meta.filename,process.execPath,'-e','process.exit(0)']);
    assert.equal(lock.status,0);
  }else if(flock.error)assert.equal(flock.error.code,'ENOENT');
  else assert.equal(flock.status,0);
  assert.ok(ev.acceptanceStatement.includes('不等于 1229 项全部完成'));
  assert.ok(ev.boundaries.some(x => x.includes('不放宽验收标准')));
});
