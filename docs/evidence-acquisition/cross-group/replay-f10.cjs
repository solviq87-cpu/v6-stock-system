'use strict';
// Paths point to the pinned, assembled V6_BO tree and separately held public samples.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const [tree, samples] = process.argv.slice(2).map(p => path.resolve(p));
const {parseFinancials, financialFeatures} = require(path.join(tree, 'src/core/public-stock-financials'));
const {createDecisionFinancialReader} = require(path.join(tree, 'src/core/decision-evidence'));
const receivedAt = Date.parse('2026-12-01T12:36:00Z');
const asOf = receivedAt + 5000;
const readerFile = path.join(tree,'src/core/decision-evidence.js');
const readerHash = crypto.createHash('sha256').update(fs.readFileSync(readerFile)).digest('hex');
const versions = {
  '6af5c3cdac9c9bfd2f9b66b29c6142a1eccace7a214fe90823b340661170be90':'7d37256e19cd5a945db48733e7f2dbb0a08fc087',
  'd3857d465783ae8a7357523a3300cf48ee187ad1e662119f866e3881e45d12fa':'38d41b3b98a0c84923963c1f29350ec3519ea7b9',
};
const e1 = versions[readerHash];
assert.ok(e1,'reader source must match a tested revision');
const expectsRawBinding = e1.startsWith('38d41b3');
const archive = fs.mkdtempSync(path.join(os.tmpdir(),'fayo-f10-replay-'));
const sourceDir = path.join(archive,'source-responses');
fs.mkdirSync(sourceDir,{mode:0o700});
try {
  const checked = [];
  for (const code of ['600000','600519','000858','000001']) {
    const prefix = code === '600000' ? '' : code + '-';
    const sourceRefs = [], datasets = {};
    for (const kind of ['period','quarter']) {
      const data = fs.readFileSync(path.join(samples, prefix + kind + '.json'));
      const set = parseFinancials(data, {symbol:code, kind, receivedAt, period:datasets.period});
      assert.equal(crypto.createHash('sha256').update(data).digest('hex'), set.rawHash);
      fs.writeFileSync(path.join(sourceDir,set.rawHash+'.json'),data,{mode:0o600,flag:'wx'});
      sourceRefs.push({source:set.source, sha256:set.rawHash, byteLength:data.length, receivedAt});
      datasets[kind] = set;
    }
    const value = {symbol:code, source:'eastmoney-financials', datasets};
    const bundle = {symbol:code, decisionAt:asOf-1, marketContext:{financials:value}, sourceRefs};
    function read() {
      const reader = createDecisionFinancialReader({evidenceRoot:archive, observationRoot:archive, clock:() => asOf, ttlMs:0,
        readBundle:(_root,{provider}) => provider === 'eastmoney' ? bundle : null});
      return reader.read([code]);
    }
    const result = read();
    assert.ok(result.byCode[code], result.missingByCode[code]);
    const ratio = financialFeatures(result.byCode[code], {code,asOf}).operatingCashToProfit?.value ?? null;
    assert.equal(ratio !== null, ['600519','000858'].includes(code));
    // A locally altered normalized row still carries the original response hash.
    const last = datasets.period.records.at(-1);
    assert.ok(Number.isFinite(last.values.ROEJQ));
    last.values.ROEJQ += 1;
    const altered = read();
    const accepted = !!altered.byCode[code];
    assert.equal(accepted, !expectsRawBinding);
    if (expectsRawBinding) assert.match(altered.missingByCode[code], /校验/);
    checked.push({code,rawSha256:sourceRefs.map(r => r.sha256),operatingCashToProfitRatio:ratio,
      validArchiveAccepted:true,alteredNormalizedRowAccepted:accepted});
  }
  console.log(JSON.stringify({topic:'b75531e361f2a0dce86a490b388b9821349accfa',combinedV6BeforeE1Update:'537e2c1c1beaa958c7e003e8b2ffca4f7eaeb63d',
    e1,readerSourceSha256:readerHash,scope:'Local replay of eight original responses. Per-stock bundle wiring and negative mutations are controlled test inputs.',
    clockBasis:'Conservative local availability bound',receivedAt:new Date(receivedAt).toISOString(),checked},null,2));
} finally {
  fs.rmSync(archive,{recursive:true,force:true});
}
