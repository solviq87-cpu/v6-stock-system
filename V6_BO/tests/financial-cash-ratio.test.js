'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {parseFinancials, financialFeatures} = require('../src/core/public-stock-financials');
const {buildFinancialHealthEvidence} = require('../src/core/evolution-market-evidence');
const code = '600519';
const receivedAt = Date.parse('2026-11-20T10:00:00+08:00');

function receipt(fields = {}, at = receivedAt) {
  const row = {
    SECURITY_CODE: code, SECUCODE: code + '.SH', CURRENCY: 'CNY', ORG_TYPE: '通用',
    REPORT_DATE: '2026-09-30', NOTICE_DATE: '2026-10-30', UPDATE_DATE: '2026-10-30',
    NCO_NETPROFIT: 1.2, JYXJLYYSR: 0.3, XSJLL: 25, TOTALOPERATEREVE: 1000,
    ...fields
  };
  const period = parseFinancials(JSON.stringify({success:true, result:{data:[row]}}),
    {symbol:code, kind:'period', receivedAt:at});
  return {symbol:code, source:period.source, datasets:{period}};
}
function metric(versions, asOf) {
  return buildFinancialHealthEvidence({financials:{versions}, code, asOf})
    .metrics.find(m => m.id === 'operatingCashToProfit');
}
test('same-receipt check preserves source ratio units, real zero and original decision clock', () => {
  const data = receipt({NCO_NETPROFIT:0, JYXJLYYSR:0});
  const row = financialFeatures(data, {code, asOf:receivedAt}).operatingCashToProfit;
  assert.equal(row.value, 0);
  assert.equal(row.unit, 'ratio');
  assert.equal(row.availableAt, receivedAt);
  assert.match(row.evidenceId, new RegExp(data.datasets.period.rawHash));
  assert.equal(metric([data], receivedAt).supplierCheck.status, 'observed-unverified');
  assert.equal(metric([data], receivedAt - 1).value, null);
});
test('mismatched scale, missing inputs, financial institutions and nonpositive denominators retain distinct reasons', () => {
  for (const [fields, status] of [
    [{NCO_NETPROFIT:120}, 'source-field-conflict'],
    [{NCO_NETPROFIT:null}, 'inputs-missing'],
    [{JYXJLYYSR:'0.3'}, 'inputs-missing'],
    [{XSJLL:0}, 'denominator-inapplicable'],
    [{XSJLL:-25, JYXJLYYSR:-0.3}, 'denominator-inapplicable'],
    [{TOTALOPERATEREVE:0}, 'denominator-inapplicable'],
    [{ORG_TYPE:'银行'}, 'scope-unverified'],
    [{ORG_TYPE:null}, 'scope-unverified']
  ]) {
    const row = metric([receipt(fields)], receivedAt);
    assert.equal(row.value, null);
    assert.equal(row.supplierCheck.status, status);
  }
});
test('a new revision revokes a prior value, as-of replay retains it and a later receipt of the old revision cannot restore it', () => {
  const old = receipt();
  const changed = receipt({NCO_NETPROFIT:120, UPDATE_DATE:'2026-11-15'}, receivedAt + 1000);
  const cached = receipt({}, receivedAt + 2000);
  const corrected = receipt({UPDATE_DATE:'2026-11-16'}, receivedAt + 3000);
  for (const versions of [[old, changed, cached, corrected], [corrected, cached, changed, old]]) {
    assert.equal(metric(versions, receivedAt).value, 1.2);
    const rejected = metric(versions, receivedAt + 2000);
    assert.equal(rejected.value, null);
    assert.equal(rejected.supplierCheck.status, 'source-field-conflict');
    assert.deepEqual(rejected.supplierCheck.rawHashes, [changed.datasets.period.rawHash]);
    assert.equal(metric(versions, receivedAt + 3000).value, 1.2);
  }
});
test('compatible historical archives without the corroborating fields remain unknown; generated records cannot satisfy the field', () => {
  const old = receipt();
  delete old.datasets.period.records[0].organizationType;
  assert.equal(metric([old], receivedAt).value, null);
  for (const key of ['fixture','synthetic','modelGenerated','retracted']) {
    const data = receipt();
    data.datasets.period[key] = true;
    assert.equal(financialFeatures(data, {code, asOf:receivedAt}).operatingCashToProfit, undefined);
  }
});
test('existing research strategy consumes the corroborated fact and retains the independent free cash flow requirement', () => {
  const {compileObservation} = require('../src/strategy/research36-observation');
  const observation = {asOf:receivedAt, stock:{symbol:code, bars:[]}, marketContext:{financials:receipt()}};
  const strategy = compileObservation(observation).result.evaluations.find(item => item.id === 'cashflow');
  assert.equal(strategy.support.find(item => item.field === 'operatingCashToProfit').value, 1.2);
  assert.deepEqual(strategy.missing.map(item => item.field), ['freeCashflow']);
  assert.equal(strategy.score, null);
  assert.equal(strategy.canTrade, false);
});
test('two internally consistent but different values under one day-precision revision remain conflicting', () => {
  const first = receipt();
  const second = receipt({NCO_NETPROFIT:0.8, JYXJLYYSR:0.2}, receivedAt + 1000);
  const before = metric([first, second], receivedAt);
  assert.equal(before.value, 1.2);
  const conflict = metric([second, first], receivedAt + 1000);
  assert.equal(conflict.value, null);
  assert.equal(conflict.supplierCheck.status, 'source-field-conflict');
  assert.deepEqual(new Set(conflict.supplierCheck.rawHashes), new Set([first.datasets.period.rawHash, second.datasets.period.rawHash]));
});

test('a typed copy from the same F10 source cannot replace withdrawn or missing corroboration', () => {
  const supplemental = {code,source:'eastmoney-financials',reportDate:'2026-09-30',
    publishedAt:receivedAt-5000,updatedAt:receivedAt-4000,recordedAt:receivedAt,availableAt:receivedAt,
    evidenceHash:'c'.repeat(64),revisionId:'copied',unit:'ratio',value:99};
  for(const [sourceFields,expected] of [[{},1.2],[{NCO_NETPROFIT:null},null],[{XSJLL:0},null],[{ORG_TYPE:'银行'},null]]){
    const version=receipt(sourceFields);version.features={operatingCashToProfit:supplemental};
    assert.equal(metric([version],receivedAt).value,expected);
  }
});

test('same-report operating diagnostics require general industry, explicit fields and as-of revisions',()=>{
 const fields={QYCS:2,TOAZZL:0.5,XSJLL:12,CHZZTS:45,YSZKZZTS:30,PAYABLE_TDAYS:25,
  PARENTNETPROFIT:1000,KCFJCXSYJLR:800,EPSJB:1,EPSKCJB:0.8,INTEREST_COVERAGE_RATIO:2};
 const current=receipt(fields),d=current.datasets.period;
 d.records.unshift({...d.records[0],reportDate:'2025-09-30',publicationDate:'2025-10-27',updatedDate:'2025-10-27',
  values:{...d.records[0].values,QYCS:1.5,TOAZZL:0.4,XSJLL:10}});
 const review=(versions,asOf=receivedAt)=>buildFinancialHealthEvidence({code,asOf,financials:{versions}}).operatingReview;
 const r=review([current]);assert.equal(r.dupont.productPct,12);
 const diff=r.dupont.contributionsPct.reduce((s,x)=>s+x,0);assert.ok(Math.abs(diff-6)<1e-12);
 assert.equal(r.cashConversion.cycleDays,50);assert.equal(r.recurring.excludedProfitCny,200);assert.equal(r.canTrade,false);
 assert.equal(review([current],receivedAt-1),null);
 const conflict=receipt({...fields,KCFJCXSYJLR:710},receivedAt+1);
 const c=review([current,conflict],receivedAt+1);assert.equal(c.recurring,null);assert.equal(c.cashConversion.cycleDays,50);
 assert.equal(review([receipt({...fields,ORG_TYPE:'银行'})]).dupont,null);
 assert.equal(review([receipt({...fields,QYCS:-1})]).dupont,null);
 assert.equal(review([receipt({...fields,PAYABLE_TDAYS:null})]).cashConversion,null);
 assert.equal(review([receipt({...fields,KCFJCXSYJLR:0})]).recurring.adjustedParentNetProfitCny,0);
});
