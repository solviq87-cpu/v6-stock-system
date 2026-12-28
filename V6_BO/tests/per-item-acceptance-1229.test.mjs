'use strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const V = path.join(ROOT, 'docs/validation');
const read = p => JSON.parse(fs.readFileSync(path.join(V, p), 'utf8'));
const d = read('fayo-wb123-per-item-acceptance-20261225.json');
const wb122 = read('fayo-wb122-unified-acceptance-20261225.json');
const re47 = read('fayo-wb120-final-candidate-recheck-20261225.json');

const all = [...d.candidateReview47.items, ...d.evidenceSupplement39.items, ...d.inherited46.items];

test('WB-123 三组逐编号 47/39/46，全部证据真实核验通过且零正式签收', () => {
  assert.equal(d.candidateReview47.summary.total, 47);
  assert.equal(d.evidenceSupplement39.summary.total, 39);
  assert.equal(d.inherited46.summary.total, 46);
  assert.equal(all.length, 132);
  assert.equal(new Set(all.map(x => x.id)).size, 132);
  for (const x of all) {
    assert.equal(x.checks.evidenceVerified, true, x.id);
    assert.equal(x.checks.formalSignoff, false, x.id);
    assert.equal(x.checks.criteriaScopeOwnOriginalOnly, true, x.id);
    assert.ok(x.ledger && x.ledger['独立验收对象'], x.id);
    assert.ok(x.developmentLedger && x.developmentLedger.basis, x.id);
  }
  assert.equal(d.conversion.technicalAcceptanceOnly, true);
  assert.equal(d.conversion.formalSignoffBy, '阿音（技术裁决与验收）');
});

test('WB-123 每份证据的 SHA256 与真实文件字节一致（逐编号内容核验，非路径存在）', () => {
  // WB123 receipts describe WB129 parent bytes, not the subsequent Phoenix merge.
  // Original bytes and changed candidate files must both match their own pins.
  const snapshots = new Map([
    ['V6_BO/src/core/daily-pick-review.js', '449f81b26ebe7be349f08b7bc0320eef2d49153208310689b81c3df68403922b'],
    ['V6_BO/server.js', 'a532beff55c23da277d9e72bb3887d5e2d1c017ae0f32677b9297474da37fff0'],
    ['V6_BO/src/core/market-request-governor.js', 'c8f809fcfa9d728b0273d0aedff8163a9f5c99a4492b81517c273f298a16c552'],
    ['V6_BO/src/core/market-sector-stock-linkage.js', 'c1be08a2d4108321343a261c2a42a073f373652d07e440773552ab75a9d2d164'],
    ['V6_BO/public/nova/app.js', 'a28df930c443a0a963229fb9e922e8dddf161428e68388f019e305d5a632a7ec'],
    ['V6_BO/public/nova/market.js', 'df4ee851c3f569f4985ec0c37f3becad5c40007bec0ff7cc70f453b083ab7cac'],
    ['V6_BO/public/nova/muse-live.js', 'b58d07c9436258a4032576c7beee21acd5fc6e4a2c1150db1ca6da67a9f817b5'],
    ['V6_BO/src/core/market-batch-evidence.js', '03f3d681d91251ff106c1ee4dfce0c99c2e073ccfb6e675a7f8a3fcd6621b10d'],
    ['V6_BO/src/core/stock-measurements.js', 'bc2b6b1702194213d30f8173e88433c4b9584c58b1b5346c93ae484145538e51'],
    ['V6_BO/src/server/research-workspace-job.js', '62b4baee92d71ab221a2865c21af0ac1f409f86dcefa47234c6d543b675ea8c7'],
    ['V6_BO/src/core/native-strategy-experiment.js', 'c70adaef05a94a03f5ab5846fb4d57f3928ff277676d0ff2f36d8aab6450d783'],
  ]);
  for(const [name,digest] of snapshots){
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,name))).digest('hex'),digest,name);
  }
  let checked = 0;
  for (const x of all) for (const e of x.evidence) {
    if (e.kind !== 'file' || !e.sha256) continue;
    const p = path.join(ROOT, e.path);
    assert.equal(fs.existsSync(p), true, e.path);
    const b = snapshots.has(e.path)
      ? require('node:zlib').gunzipSync(fs.readFileSync(path.join(V,'fayo-1151-wb123',path.basename(p)+'.gz')))
      : fs.readFileSync(p);
    assert.equal(b.length, e.bytes, e.path);
    assert.equal(crypto.createHash('sha256').update(b).digest('hex'), e.sha256, e.path);
    checked++;
  }
  const entries = all.flatMap(x => x.evidence);
  const gitObjects = entries.filter(e => e.kind === 'git-object');
  for (const e of gitObjects) assert.equal(e.exists, true, e.path);
  assert.equal(checked + gitObjects.length, d.candidateReview47.summary.evidenceFiles +
    d.evidenceSupplement39.summary.evidenceFiles + d.inherited46.summary.evidenceFiles);
  assert.equal(checked + gitObjects.length, 355);
  assert.ok(checked >= 270 && gitObjects.length > 0);
});

test('WB-123 47 候选证据集与 WB-120 原复核记录逐项一致（按各自原验收条件，不叠加）', () => {
  const expect = new Map(re47.items.map(x => [x.id, new Set(x.proofs.map(p => 'docs/validation/' + p))]));
  for (const x of d.candidateReview47.items) {
    assert.equal(expect.has(x.id), true, x.id);
    assert.deepEqual(new Set(x.evidence.map(e => e.path)), expect.get(x.id), x.id);
    assert.equal(x.disposition, 'submit-to-ayin');
    assert.equal(x.arbiter, '阿音（技术裁决与验收）');
  }
  assert.equal(d.candidateReview47.recheckRecordCoverage, 47);
  assert.equal(d.candidateReview47.criteriaPolicy.ownOriginalAcceptanceCriteriaOnly, true);
  assert.equal(d.candidateReview47.criteriaPolicy.noCrossTaskCriteriaStacking, true);
});

test('WB-123 39 项 B 补证与 46 项 A 直接继承口径正确，不重复开发/计数', () => {
  for (const x of d.evidenceSupplement39.items) assert.equal(x.disposition, 'evidence-supplemented-submit-to-ayin');
  for (const x of d.inherited46.items) assert.equal(x.disposition, 'direct-inherit-no-redevelopment');
  const remainingB = new Set(wb122.remaining183.items.filter(x => x.class === 'B').map(x => x.id));
  const inheritedA = new Set(wb122.inherited46.items.map(x => x.id));
  assert.deepEqual(new Set(d.evidenceSupplement39.items.map(x => x.id)), remainingB);
  assert.deepEqual(new Set(d.inherited46.items.map(x => x.id)), inheritedA);
});

test('WB-123 台账分母、183 分布与继承基线不变', () => {
  assert.deepEqual(d.ledger.sixStateDenominators, wb122.ledger.sixStateDenominators);
  assert.deepEqual(d.classDistribution183, { C: 65, B: 39, A: 46, D: 33 });
  assert.equal(d.ledger.denominatorUnchanged, true);
  assert.equal(d.ledger.signedNotRedone, 949);
  assert.equal(d.inheritedHead, '0b0101d3e756af9c49a4e67f50ea1e54328adb11');
  assert.equal(d.boundaries.length, 4);
  assert.equal(d.conversion.notClaimed.includes('不等于 1229 项全部完成'), true);
});

test('WB123 governor archive is distinct from the reviewed concurrent readback implementation', () => {
  const file='V6_BO/src/core/market-request-governor.js';
  const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
  const base=require('node:zlib').gunzipSync(fs.readFileSync(path.join(V,'fayo-1151-wb123','market-request-governor.js.gz')));
  const candidate=fs.readFileSync(path.join(ROOT,file));
  // MD10 covers the interval between the transport marker and invocation.
  // Verify this unique insertion, then require the exact b661848bd bytes
  // before applying the independent historical desktop check below.
  const dispatch=`    // The process may be suspended after start() but before https.get,
    // execFile or fetch is invoked. Match the shared journal's conservative
    // boundary at synchronous dispatch return, before awaiting the response.
    if (!sharedStarts && minIntervalMs && (transport || fetchStarted)) {
      const dispatchedAt = readClock();
      if (dispatchedAt !== null) bucket.lastStartAt = dispatchedAt;
    }
`;
  const position=candidate.indexOf(dispatch+'    Promise.resolve(result).then(\n');
  assert.ok(position>0);
  assert.equal(position,candidate.lastIndexOf(dispatch));
  const current=Buffer.concat([candidate.subarray(0,position),candidate.subarray(position+Buffer.byteLength(dispatch))]);
  assert.equal(digest(current),'db53ca953a6418fe805e12441d013660739b9cbfef57c3660afe697afebc086a');
  assert.equal(digest(base),'8493f69cc172dcc840e71d35f724d4008a41680f244066e4cbb871d82f2865d7');
  // Account for exactly the reviewed desktop-only refusal, byte for byte.
  // Require its position before budget allocation and keep the original
  // concurrent reader digest binding every byte outside the insertion.
  const guard=`    // A Windows review installation is permitted to read the attached archive
    // only. Refuse even fallback and worker calls before touching the shared
    // provider budget. This is local policy, never a supplier response.
    if(process.env.V6_LOCAL_READONLY_MARKET==='1'){
      const error=restrictionError(provider,null,null,'local-readonly');
      error.message='本机仅供历史复盘，未向行情源发送请求';
      error.rejectedBeforeStart=true;
      return Promise.reject(error);
    }
`;
  const offset=current.indexOf(guard+'    const bucket = bucketFor(provider);\n    bucket.measurement.submitted++;');
  assert.ok(offset>0);
  assert.equal(offset,current.lastIndexOf(guard));
  const reviewed=Buffer.concat([current.subarray(0,offset),current.subarray(offset+Buffer.byteLength(guard))]);
  assert.equal(digest(reviewed),'5b7add44a38fa495d9cfa529cbfb876da9adc3612f57dc2af64d7174e9713d49');
  assert.notDeepEqual(base,current);
});
