'use strict';
const versions=require('./versioned-source.cjs');
/**
 * WB-105: remainingLedgerDiff / readLedgerProjection had zero production
 * consumers (only the module's own CLI entry and tests). The strict read-only
 * projection is now wired into finalEvaluation80.ledgerDiffReadout, on the
 * original runCompleteWorkbench -> research-worker -> research-job ->
 * /api/research/complete-run -> renderReport receipt chain.
 * All paths are resolved from the explicit V6_BO root; never from a cwd lookup.
 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('path');
const ROOT=path.resolve(__dirname,'..');
const {runCompleteWorkbench}=require('../src/core/complete-workbench');
const {diagnosticImplementationManifest}=require('../src/core/evolution-diagnostic-version');
const {remainingLedgerDiff,readLedgerProjection}=require('../src/core/acceptance-ledger-validator');
const VALIDATOR_PATH=require.resolve('../src/core/acceptance-ledger-validator');
const HEX64=/^[a-f0-9]{64}$/;
const FINGERPRINT='76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525';
const CANONICAL='V6_BO/docs/validation/digital-twin-20261211/check_acceptance_80.py';
const ANNOTATION='差集一致仅为只读描述性回执，不等于正式验收通过或台账可改；不自动修改 accepted、不构成交易或通知依据';
const SOURCE_FILES=['acceptance-80.json','MUSE_REMAINING_96_20261213.json'];
const LEGAL_KEYS=['schemaVersion','kind','totalConditions','unacceptedConditions','remainingRows',
  'missingFromRemaining','extraInRemaining','issues','consistent','autoModified','canTrade',
  'readOnly','status','scope','limitations'];
const UNKNOWN_KEYS=['schemaVersion','kind','status','reason','readOnly','autoModified',
  'canTrade','acceptanceRegistered','scope','limitations'];
const EXISTING_KEYS=['schemaVersion','mode','canTrade','historyAsOf','dataFingerprint',
  'autoPromotion','contributionVerified','existingResearchPaths','environmentMatrix80d',
  'historicalEvaluation80e','dataFactorIncrement80j','runEvidence80p','ledgerDiffReadout','proofLimit'];
const ALL_KEYS=[...EXISTING_KEYS.slice(0,11),'environmentStrategyMatrix80d',
  'allStrategyEvaluation80e',...EXISTING_KEYS.slice(11)];
const LEDGER_DIR=path.join(ROOT,'docs','validation','digital-twin-20261211');
const ledger=JSON.parse(fs.readFileSync(path.join(LEDGER_DIR,'acceptance-80.json'),'utf8'));
const remaining=JSON.parse(fs.readFileSync(path.join(LEDGER_DIR,'MUSE_REMAINING_96_20261213.json'),'utf8'));
function history(n=65){return {source:'fixture',asOf:'2026-04-30',stocks:[{symbol:'000001',market:'main',volumeUnit:'shares',bars:Array.from({length:n},(_,i)=>{const p=10+i*.03;return {date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),open:p,high:p+.2,low:p-.2,close:p+.05,volume:100000,amount:1000000};})}]};}
const receipt=payload=>runCompleteWorkbench({history:history(),...payload}).finalEvaluation80;
// Test-only stub of the existing read-only entry: no production file is changed.
// The rest of the validator's exports (incl. projectRunEvidenceTraceability)
// keep executing their real code.
function withProjection(stub){
  const cached=require.cache[VALIDATOR_PATH];
  assert.ok(cached,'validator must be loaded from the explicit root');
  const original=cached.exports;
  try{
    cached.exports={...original,readLedgerProjection:stub};
    return receipt();
  }finally{cached.exports=original;}
}
const base=()=>structuredClone(readLedgerProjection());
// A stub is always the fake readLedgerProjection function itself. Mutations
// start from the real projection over the two canonical original files.
const variant=mutate=>()=>{const p=base();const made=mutate(p);return made===undefined?p:made;};
function assertUnknown(r,reason){
  assert.deepEqual(Object.keys(r),UNKNOWN_KEYS);
  assert.equal(r.schemaVersion,1);
  assert.equal(r.kind,'dtl-remaining-ledger-diff-readout');
  assert.equal(r.status,'unknown');
  assert.equal(r.reason,reason);
  assert.equal(r.readOnly,true);
  assert.equal(r.autoModified,false);
  assert.equal(r.canTrade,false);
  assert.equal(r.acceptanceRegistered,false);
  assert.equal(r.scope,'dtl-80-ledger-remaining-diff-readonly');
  assert.deepEqual(r.limitations,[ANNOTATION]);
  // Fail-closed: unknown never zero-fills counters, arrays or a "consistent" claim.
  for(const k of LEGAL_KEYS.filter(k=>!UNKNOWN_KEYS.includes(k)))
    assert.equal(r[k],undefined,k+' must not be present');
}
function assertLegal(r){
  assert.deepEqual(Object.keys(r),LEGAL_KEYS);
  assert.equal(r.schemaVersion,1);
  assert.equal(r.kind,'dtl-remaining-ledger-diff');
  for(const k of ['totalConditions','unacceptedConditions','remainingRows'])
    assert.ok(Number.isSafeInteger(r[k])&&r[k]>=0,k);
  for(const k of ['missingFromRemaining','extraInRemaining']){
    assert.ok(Array.isArray(r[k]));
    assert.ok(r[k].every(x=>typeof x==='string'&&x.trim()),k);
    assert.equal(new Set(r[k]).size,r[k].length,k);
  }
  assert.ok(Array.isArray(r.issues));
  assert.equal(r.consistent,r.issues.length===0&&r.missingFromRemaining.length===0&&r.extraInRemaining.length===0);
  assert.equal(r.autoModified,false);
  assert.equal(r.canTrade,false);
  assert.equal(r.readOnly,true);
  assert.equal(r.status,r.consistent?'consistent-descriptive':'unknown');
  assert.equal(r.scope,'dtl-80-ledger-remaining-diff-readonly');
  assert.deepEqual(r.limitations,[ANNOTATION]);
}

test('real consumer chain: the diff is wired into finalEvaluation80 on the original research receipt',()=>{
  const src=file=>fs.readFileSync(path.join(ROOT,file),'utf8');
  const workbench=src('src/core/complete-workbench.js');
  assert.ok(workbench.includes("readLedgerProjection()"));
  assert.ok(workbench.includes('ledgerDiffReadout'));
  assert.ok(workbench.includes('return {schemaVersion:1,mode:\'integrated-research\''));
  // WB-116 裁决 4=A：worker 复用同一生产链，options 首跑 + 观察池回执二次跑。
  assert.ok(src('src/server/research-worker.js').includes("const {runCompleteWorkbench}=require('../core/complete-workbench')"));
  assert.ok(src('src/server/research-worker.js').includes("let result=runCompleteWorkbench(workerData,options)"));
  assert.ok(src('src/server/research-worker.js').includes("if(journal)result=runCompleteWorkbench(workerData,{...options,watchJournal:journal})"));
  assert.ok(src('src/server/research-job.js').includes("require.resolve('./research-worker')"));
  assert.ok(src('server.js').includes("p === '/api/research/complete-run'"));
  assert.ok(src('public/nova/research.js').includes('function renderReport(result,ctx,includeRules=true)'));
  assert.ok(src('public/nova/research.js').includes('"/api/research/complete-run"')||
    src('public/nova/research.js').includes("'/api/research/complete-run'"));
  assert.deepEqual(Object.keys(receipt()),ALL_KEYS);
});

test('legal positive case: real original ledger diff is a strictly allowlisted read-only descriptive receipt',()=>{
  const raw=readLedgerProjection();
  assert.equal(raw.schemaVersion,1);
  assert.equal(raw.kind,'dtl-remaining-ledger-diff');
  assert.equal(raw.canonicalValidator,CANONICAL);
  assert.deepEqual(raw.sourceFiles,SOURCE_FILES);
  assert.equal(raw.totalConditions,452);
  assert.equal(raw.unacceptedConditions,51);
  assert.equal(raw.remainingRows,51);
  assert.equal(raw.consistent,true);
  assert.equal(raw.autoModified,false);
  assert.equal(raw.canTrade,false);
  const r=receipt().ledgerDiffReadout;
  assertLegal(r);
  assert.deepEqual(Object.keys(receipt()),ALL_KEYS);
  assert.equal(r.status,'consistent-descriptive');
  assert.equal(r.consistent,true);
  assert.equal(r.totalConditions,452);
  assert.equal(r.unacceptedConditions,51);
  assert.equal(r.remainingRows,51);
  assert.deepEqual(r.missingFromRemaining,[]);
  assert.deepEqual(r.extraInRemaining,[]);
  assert.deepEqual(r.issues,[]);
  // No acceptance/trade/notification conclusion is written.
  assert.equal(r.accepted,undefined);
  assert.equal(r.acceptanceRegistered,undefined);
  assert.equal(r.autoPromotion,undefined);
  assert.equal(r.canonicalValidator,undefined);
});

const negatives=[
  ['schemaVersion',variant(p=>{p.schemaVersion=2;}),'projection-contract-violation:schema-or-kind'],
  ['kind',variant(p=>{p.kind='forged-kind';}),'projection-contract-violation:schema-or-kind'],
  ['canonicalValidator',variant(p=>{p.canonicalValidator='other/check.py';}),'projection-contract-violation:canonicalValidator'],
  ['canonicalValidator missing',variant(p=>{delete p.canonicalValidator;}),'projection-contract-violation:top-level-allowlist'],
  ['totalConditions negative',variant(p=>{p.totalConditions=-1;}),'projection-contract-violation:totalConditions'],
  ['totalConditions fractional',variant(p=>{p.totalConditions=451.5;}),'projection-contract-violation:totalConditions'],
  ['unacceptedConditions fractional',variant(p=>{p.unacceptedConditions=50.5;}),'projection-contract-violation:unacceptedConditions'],
  ['remainingRows unsafe integer',variant(p=>{p.remainingRows=2**53;}),'projection-contract-violation:remainingRows'],
  ['missingFromRemaining not ids',variant(p=>{p.missingFromRemaining=[3];}),'projection-contract-violation:diff-id-arrays'],
  ['missingFromRemaining blank id',variant(p=>{p.missingFromRemaining=['  '];}),'projection-contract-violation:diff-id-arrays'],
  ['missingFromRemaining duplicate',variant(p=>{p.missingFromRemaining=['01.a','01.a'];}),'projection-contract-violation:diff-id-arrays'],
  ['extraInRemaining duplicate',variant(p=>{p.extraInRemaining=['01.a','01.a'];}),'projection-contract-violation:diff-id-arrays'],
  ['extraInRemaining not array',variant(p=>{p.extraInRemaining='x';}),'projection-contract-violation:diff-id-arrays'],
  ['issues unknown code',variant(p=>{p.issues=['forged-issue'];}),'projection-contract-violation:issue-code-shape'],
  ['issues not strings',variant(p=>{p.issues=[7];}),'projection-contract-violation:issue-code-shape'],
  ['consistent false while clean',variant(p=>{p.consistent=false;}),'projection-contract-violation:consistent-contradiction'],
  ['consistent true with issues',variant(p=>{p.issues=['ledger-conditions-empty'];}),'projection-contract-violation:consistent-contradiction'],
  ['consistent true with missing diff',variant(p=>{p.missingFromRemaining=['01.a'];}),'projection-contract-violation:consistent-contradiction'],
  ['consistent non-boolean',variant(p=>{p.consistent=1;}),'projection-contract-violation:consistent-contradiction'],
  ['empty ledger consistent',variant(p=>{p.totalConditions=0;p.unacceptedConditions=0;}),'projection-contract-violation:empty-input-consistent'],
  ['empty remaining consistent',variant(p=>{p.remainingRows=0;p.unacceptedConditions=0;}),'projection-contract-violation:empty-input-consistent'],
  ['two empty inputs agreeing',variant(p=>{p.totalConditions=0;p.remainingRows=0;p.unacceptedConditions=0;}),'projection-contract-violation:empty-input-consistent'],
  ['all-accepted with empty remaining (producer-legal, gate refuses empty input)',()=>
    ({...remainingLedgerDiff({items:[{acceptanceConditions:[{id:'01.a',verification:'已验收'}]}]},{rows:[]}),
      sourceFiles:[...SOURCE_FILES]}),'projection-contract-violation:empty-input-consistent'],
  ['autoModified true',variant(p=>{p.autoModified=true;}),'projection-contract-violation:invariants'],
  ['canTrade true',variant(p=>{p.canTrade=true;}),'projection-contract-violation:invariants'],
  ['sourceFiles wrong',variant(p=>{p.sourceFiles=['forged.json'];}),'projection-contract-violation:sourceFiles'],
  ['sourceFiles reordered',variant(p=>{p.sourceFiles=[...SOURCE_FILES].reverse();}),'projection-contract-violation:sourceFiles'],
  ['sourceFiles not array',variant(p=>{p.sourceFiles='acceptance-80.json';}),'projection-contract-violation:sourceFiles'],
  ['extra top-level key',variant(p=>{p.forged=true;}),'projection-contract-violation:top-level-allowlist'],
  ['sourceFiles key missing',variant(p=>{delete p.sourceFiles;}),'projection-contract-violation:top-level-allowlist'],
  ['null projection',()=>null,'projection-contract-violation:not-an-object'],
  ['array projection',()=>[],'projection-contract-violation:not-an-object'],
  ['throw',()=>{throw Error('stub-throw');},'projection-call-failed:stub-throw']
];

test('forged each-field negatives: whole block becomes unknown with a verifiable reason, no zero-fill',()=>{
  for(const [name,stub,reason] of negatives)
    assertUnknown(withProjection(stub).ledgerDiffReadout,reason,name);
  assert.equal(negatives.length,33);
});

test('fail-closed: unreadable originals and real mutated ledger fixtures never become consistent-descriptive',()=>{
  // The real readLedgerProjection on a missing dir fails closed with issue codes
  // and no counters/sourceFiles: the strict gate refuses the incomplete shape.
  assertUnknown(withProjection(()=>readLedgerProjection('/nonexistent-ledger-dir')).ledgerDiffReadout,
    'projection-contract-violation:top-level-allowlist');
  const bad=readLedgerProjection('/nonexistent-ledger-dir');
  assert.equal(bad.consistent,false);
  assert.equal(bad.autoModified,false);
  assert.ok(bad.issues.every(i=>i.startsWith('ledger-file-unreadable:')));
  // Real ledger fixtures + the same mutations as acceptance-ledger-validator.test.js.
  const drift=structuredClone(remaining);drift.rows=drift.rows.slice(1);
  const extra=structuredClone(remaining);extra.rows.push({id:'99.z'});
  const dup=structuredClone(remaining);dup.rows.push({...dup.rows[0]});
  const variants=[
    [remainingLedgerDiff(ledger,drift),['01.a'].length],
    [remainingLedgerDiff(ledger,extra),0],
    [remainingLedgerDiff(ledger,dup),0],
    [remainingLedgerDiff(null,null),0],
    [remainingLedgerDiff({items:[]},{rows:[]}),0]
  ];
  for(const [v] of variants){
    assert.equal(v.consistent,false,JSON.stringify(v.issues));
    const r=withProjection(()=>({...v,sourceFiles:[...SOURCE_FILES]})).ledgerDiffReadout;
    assertLegal(r);
    assert.equal(r.status,'unknown');
    assert.equal(r.consistent,false);
    assert.equal(r.canTrade,false);
    assert.equal(r.autoModified,false);
    assert.ok(r.issues.length>0||r.missingFromRemaining.length>0||r.extraInRemaining.length>0);
    assert.ok(r.totalConditions>0||r.issues.length>0,'never fabricate a zero-filled consistent claim');
  }
});

test('existing finalEvaluation80 fields and the exact key order are unaffected by the new readout',()=>{
  const f=receipt();
  assert.deepEqual(Object.keys(f),ALL_KEYS);
  const forged=withProjection(()=>({...base(),forged:true}));
  assert.deepEqual(Object.keys(forged),ALL_KEYS);
  assertUnknown(forged.ledgerDiffReadout,'projection-contract-violation:top-level-allowlist');
  const a={...f},b={...forged};delete a.ledgerDiffReadout;delete b.ledgerDiffReadout;
  assert.deepEqual(b,a);
  assert.deepEqual(Object.keys(a),ALL_KEYS.filter(k=>k!=='ledgerDiffReadout'));
  assert.equal(f.schemaVersion,1);
  assert.equal(f.mode,'dtl-final-evaluation-80dej');
  assert.equal(f.canTrade,false);
  assert.equal(f.historyAsOf,'2026-04-30');
  assert.match(f.dataFingerprint,HEX64);
  assert.equal(f.autoPromotion,false);
  assert.equal(f.contributionVerified,false);
  assert.equal(f.environmentMatrix80d.cellCount,378);
  assert.equal(f.historicalEvaluation80e.declaredLeafCount,54);
  assert.equal(f.dataFactorIncrement80j.status,'formed-with-gaps');
  assert.equal(f.runEvidence80p.denominator,15);
  assert.equal(f.proofLimit,'只签80.d/e/j形成物被原workbench入口消费、所供历史窗逐叶真实引擎评价与环境格观测及缺口披露；不签27/28/31/41-49/51上游成熟、全部策略已独立验证、统计优势或数据/因子独立贡献。');
  // No new payload knob: a forged caller field cannot change the readout.
  assert.deepEqual(receipt({ledgerDiffReadout:'forged'}).ledgerDiffReadout,f.ledgerDiffReadout);
});

test('456-file diagnostic closure, frozen fingerprint and the four name lists stay unchanged',()=>{
  const m=diagnosticImplementationManifest({root:ROOT});
  versions.verifyCurrent(m);
  {
    const m = versions.historical().diagnostic;
    assert.equal(m.files.length,456);
    assert.equal(m.fingerprint,FINGERPRINT);
  }
  assert.match(m.fingerprint,HEX64);
  assert.equal(m.files.some(f=>f.path==='src/core/complete-workbench.js'),false,'workbench is outside the closure');
  const count=(file,pattern)=>{
    const source=fs.readFileSync(path.join(ROOT,file),'utf8');
    const match=source.match(pattern);assert.ok(match,file);
    return match[1].split(',').filter(x=>x.trim()).length;
  };
  assert.equal(count('src/core/factor-candidate-prereg.js',/const policyFiles=\[([\s\S]*?)\];/),16);
  assert.equal(count('src/core/evolution-diagnostic-version.js',/const SEEDS=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),26);
  assert.equal(count('src/core/research-workspace.js',/const files=\[([\s\S]*?)\];/),24);
  assert.equal(count('src/core/signal-rule-manifest.js',/const FILES=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),25);
});
