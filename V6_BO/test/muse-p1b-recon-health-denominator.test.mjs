// 326 路02 对账全集/分母指纹专项（合成行只验判定逻辑，不冒充真实全集）
import test from 'node:test';
import assert from 'node:assert/strict';
import {RECON_DENOMINATOR_IDS,RECON_B1_IDS,RECON_C2A_DENOMINATOR_IDS,
  RECON_DENOMINATOR_SPECS,verifyReconDenominator,auditReconDenominator,
  denominatorBundleFingerprint}
  from '../public/nova/muse-p1b-recon-health-denominator.mjs';
import {buildSampleManifest} from '../public/nova/muse-p1b-manifest.mjs';

const T=Date.parse('2026-12-18T07:00:00Z');
const code=i=>String(600000+i);
const manifestOf=(rows,meta={})=>{
  const b=buildSampleManifest(rows,{datasetId:'ds-1',source:'export-a',
    window:'2026-12-18',exportRevision:1,asOf:T,...meta});
  assert.equal(b.ok,true,JSON.stringify(b.errors));return b.manifest;};
// STR09 当时名册正样本：含退市/停牌且均纳入研究
const str09Rows=()=>[
  {sampleId:'a',source:'export-a',firstKnownAt:T,decisionAt:T,
   code:code(0),rosterStatus:'listed',includedInStudy:true,
   listedDate:'2020-01-01'},
  {sampleId:'b',source:'export-a',firstKnownAt:T,decisionAt:T,
   code:code(1),rosterStatus:'delisted',includedInStudy:true,
   listedDate:'2019-01-01',delistDate:'2027-06-01'},
  {sampleId:'c',source:'export-a',firstKnownAt:T,decisionAt:T,
   code:code(2),rosterStatus:'trading-halt',includedInStudy:true,
   listedDate:'2021-01-01'},
  {sampleId:'d',source:'export-a',firstKnownAt:T,decisionAt:T,
   code:code(3),rosterStatus:'ST',includedInStudy:true,
   listedDate:'2018-01-01'}];
const str09Input=(provKind='asof-roster-export')=>{const rows=str09Rows();
  return{rows,ctx:{asOfDay:'2026-12-18'},manifest:manifestOf(rows),
    exportLabel:{kind:provKind,asOfDay:'2026-12-18',fetchedAt:T+86400000}};};
const pinOf=(id,rows,count)=>({
  expectedDenominatorFingerprint:denominatorBundleFingerprint(id,rows),
  expectedDenominatorCount:count});

test('注册表30条=B1九条+C2a分母子集21,49.d外部不纳入,逐条有全集定义与缺真值',()=>{
  assert.equal(RECON_B1_IDS.length,9);
  assert.equal(RECON_C2A_DENOMINATOR_IDS.length,21);
  assert.equal(RECON_DENOMINATOR_IDS.length,30);
  assert.equal(new Set(RECON_DENOMINATOR_IDS).size,30);
  assert.ok(!RECON_DENOMINATOR_IDS.includes('49.d'));
  for(const id of RECON_DENOMINATOR_IDS){
    const s=RECON_DENOMINATOR_SPECS[id];
    assert.ok(s.universe.length>5,id);
    assert.ok(s.missingTruth.length>=3,id);
    assert.equal(s.group,RECON_B1_IDS.includes(id)?'B1':'C2a',id);
  }
  assert.equal(RECON_DENOMINATOR_SPECS['STR09'].category,'roster-day');
  assert.equal(RECON_DENOMINATOR_SPECS['11.a'].category,'roster-day');
  const ext=verifyReconDenominator('49.d',{});
  assert.equal(ext.state,'rejected');
  assert.equal(ext.reason,'external-e4-not-in-wave02-scope');
  assert.equal(verifyReconDenominator('FN022',{}).state,'rejected');
});

test('空载荷审计:30条全missing如实,候选0转完整0,分母停显',()=>{
  const a=auditReconDenominator();
  assert.equal(a.total,30);
  assert.deepEqual(a.byState,{missing:30});
  assert.equal(a.byGroup.B1.total,9);
  assert.equal(a.byGroup.C2a.total,21);
  assert.deepEqual(a.candidates,[]);
  assert.equal(a.convertedToFull,0);
  for(const v of a.verdicts){
    assert.equal(v.denominator,null,v.id);
    assert.ok(v.missingTruth.length>=3,v.id);
    assert.equal(v.acceptance,'not-formally-accepted',v.id);
  }
});

test('STR09四件齐才verified-candidate:复算+严格manifest+当时名册标注+集成方钉住',()=>{
  const input=str09Input();
  const r=verifyReconDenominator('str09',input,pinOf('STR09',input.rows,4));
  assert.equal(r.state,'verified-candidate');
  assert.equal(r.denominator,4);
  assert.equal(r.computed.metrics.delisted,1);
  assert.equal(r.computed.metrics.suspended,1);
  assert.deepEqual(r.missingTruth,[]);
  assert.equal(r.fullSetConclusion,'candidate-pending-central-adjudication');
  assert.equal(r.acceptance,'not-formally-accepted'); // 候选≠转完整
});

test('历史行不冒充当时名册:其余三件齐也停unverified并标注',()=>{
  const input=str09Input('historical-rows');
  const r=verifyReconDenominator('STR09',input,pinOf('STR09',input.rows,4));
  assert.equal(r.state,'unverified');
  assert.equal(r.reason,'historical-rows-not-asof-roster');
  assert.equal(r.exportLabel,'historical-rows-not-asof-roster');
  assert.equal(r.denominator,null);
  assert.ok(r.missingTruth.some(x=>x.includes('当时名册')));
});

test('自签清单不能自证全集:无集成方钉住unverified,载荷自带期望不参与',()=>{
  const input=str09Input();
  const noPin=verifyReconDenominator('STR09',input);
  assert.equal(noPin.state,'unverified');
  assert.equal(noPin.reason,'no-integrator-pinned-expectation');
  const selfPin=verifyReconDenominator('STR09',
    {...input,expectedDenominatorCount:4,
     expectedDenominatorFingerprint:
       denominatorBundleFingerprint('STR09',input.rows)});
  assert.equal(selfPin.state,'unverified');
  assert.equal(selfPin.reason,'no-integrator-pinned-expectation');
  // 钉住值不符（漏行/串集）mismatch 停显
  const wrong=verifyReconDenominator('STR09',input,
    {expectedDenominatorCount:5582});
  assert.equal(wrong.state,'mismatch');
  assert.equal(wrong.denominator,null);
});

test('有行无严格manifest:unverified且复算值只作diagnostic,不呈现全集分母',()=>{
  const rows=Array.from({length:40},(_,i)=>({sampleId:`s${i}`,
    source:'export-a',firstKnownAt:T,decisionAt:T,code:code(i),
    tradeDate:'2026-12-18',sector:i%4?'银行':'科技',
    selected:i<10,returnPct:i<25?-3:1}));
  const r=verifyReconDenominator('11.a',
    {rows,ctx:{tradeDate:'2026-12-18',panicThresholdPct:-5},
     exportLabel:{kind:'historical-rows',tradeDate:'2026-12-18',
       fetchedAt:T+86400000}},
    pinOf('11.a',rows,40));
  assert.equal(r.recalcStatus,'recalculated-unclaimed'); // 给定行自洽
  assert.equal(r.state,'unverified'); // 但全集未成立
  assert.equal(r.denominator,null);
  assert.equal(r.computed,undefined);
  assert.equal(r.diagnosticComputed.denominator,40);
  assert.ok(r.missingTruth.includes('严格manifest'));
});

test('清单签发后换行:mismatch停显;来源日串日mismatch;取数早于标注日拒绝',()=>{
  const input=str09Input();
  const tampered={...input,rows:input.rows.map((x,i)=>
    i===0?{...x,code:code(99)}:x)};
  const r=verifyReconDenominator('STR09',tampered,
    pinOf('STR09',input.rows,4));
  assert.equal(r.state,'mismatch');
  assert.equal(r.denominator,null);
  const wrongDay=str09Input();
  wrongDay.exportLabel={...wrongDay.exportLabel,asOfDay:'2026-12-17'};
  assert.equal(verifyReconDenominator('STR09',wrongDay,
    pinOf('STR09',wrongDay.rows,4)).reason,'export-label-day-mismatch');
  const early=str09Input();
  early.exportLabel={...early.exportLabel,fetchedAt:T-30*86400000};
  assert.equal(verifyReconDenominator('STR09',early,
    pinOf('STR09',early.rows,4)).state,'rejected');
});

test('C2a研究样本历史行合法:标注+manifest+钉住可达候选',()=>{
  const rows=Array.from({length:30},(_,i)=>({sampleId:`s${i}`,
    source:'export-a',firstKnownAt:T,decisionAt:T,code:'600000',
    gateDecision:'reject',benchmarkReturnPct:1,
    buyPrice:10,sellPrice:i<20?9:11,costPct:0.1}));
  const r=verifyReconDenominator('09.o',
    {rows,manifest:manifestOf(rows),
     exportLabel:{kind:'historical-rows',fetchedAt:T+86400000}},
    pinOf('09.o',rows,30));
  assert.equal(r.state,'verified-candidate');
  assert.equal(r.group,'C2a');
  assert.equal(r.exportLabel,'historical-rows');
  assert.equal(r.denominator,30);
});

test('合法kind不误杀但不开绕过口:provenance其他模拟字段仍拒绝',()=>{
  const input=str09Input('historical-rows');
  input.provenance={...input.provenance,source:'simulated-fixture'};
  const r=verifyReconDenominator('STR09',input,
    pinOf('STR09',input.rows,4));
  assert.equal(r.state,'rejected');
  assert.equal(r.reason,'input-rejected-or-simulated');
});

test('指纹束:换行/换编号必变,行序不敏感;混合审计计数',()=>{
  const rows=str09Rows();
  const fp=denominatorBundleFingerprint('STR09',rows);
  assert.equal(fp,denominatorBundleFingerprint('STR09',[...rows].reverse()));
  assert.notEqual(fp,denominatorBundleFingerprint('STR09',
    rows.map((x,i)=>i===0?{...x,code:code(7)}:x)));
  assert.notEqual(fp,denominatorBundleFingerprint('11.a',rows));
  const input=str09Input();
  const a=auditReconDenominator({STR09:input},
    {STR09:pinOf('STR09',input.rows,4)});
  assert.deepEqual(a.candidates,['STR09']);
  assert.equal(a.byState.missing,29);
  assert.equal(a.byState['verified-candidate'],1);
  assert.equal(a.convertedToFull,0);
});
