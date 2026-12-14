'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {classifyReviewCases,classifyFrozenReview,classifyReviewCasesMultiHorizon,buildHypothesisDraft,LEARNING_ELIGIBLE_TYPES}=require('../src/core/review-case-contract');
const row=(role,changePct,extra={})=>({code:'000001',freezeHash:'a'.repeat(64),role,windows:[{status:'observed',changePct,target:'2026-01-05'}],...extra});

test('four case types classified descriptively with caller thresholds',()=>{
 const r=classifyReviewCases([row('selected',5),row('selected',-2,{code:'000002'}),row('near',8,{code:'000003',scanStatus:'timeout'}),row('blocked',-3,{code:'000004',excludedBy:'risk-gate',exclusionReason:'liquidity'})],{successPct:0,missedPct:5});
 assert.deepEqual(r.counts,{success:1,failure:1,missed:1,'correct-rejection':1,'ordinary-non-hit':0,unknown:0});
 assert.equal(r.cases[2].missedReason,'missed-scan');
 assert.equal(r.thresholdsStatus,'caller-declared');
});

test('no declared thresholds or immature outcome => unknown, never invented',()=>{
 const r=classifyReviewCases([row('selected',5),{code:'000002',freezeHash:'b'.repeat(64),role:'selected',windows:[{status:'pending-close'}]}],{});
 assert.equal(r.counts.unknown,2);assert.equal(r.thresholds,null);
 const r2=classifyReviewCases([{code:'000002',freezeHash:'b'.repeat(64),role:'selected',windows:[{status:'pending-close'}]}],{successPct:0,missedPct:5});
 assert.equal(r2.cases[0].reason,'outcome-not-mature-or-missing');
});

test('missed reason taxonomy requires evidence; design defect never inferred',()=>{
 const base={successPct:0,missedPct:5};
 assert.equal(classifyReviewCases([row('near',9,{scanStatus:'finished'})],base).cases[0].missedReason,'normal-exclusion');
 assert.equal(classifyReviewCases([row('contrast',9,{scanStatus:'finished'})],base).cases[0].missedReason,'unknown');
 assert.equal(classifyReviewCases([row('near',9,{scanStatus:'finished',missingData:true})],base).cases[0].missedReason,'missing-data');
 assert.equal(classifyReviewCases([row('near',9,{scanStatus:'finished',lateSignal:true})],base).cases[0].missedReason,'late-signal');
 assert.equal(classifyReviewCases([row('near',9,{scanStatus:'finished',outOfScope:true})],base).cases[0].missedReason,'out-of-scope');
 assert.equal(classifyReviewCases([row('near',9,{scanStatus:'finished',designDefect:true,designDefectEvidence:'扫描规则未覆盖该形态，见复盘记录'})],base).cases[0].missedReason,'design-defect');
 // 无证据自报 designDefect 不得标设计缺陷
 assert.notEqual(classifyReviewCases([row('near',9,{scanStatus:'finished',designDefect:true})],base).cases[0].missedReason,'design-defect');
});

test('54 hypothesis draft binds identity/hash/target/refutation/budget, pending ruling',()=>{
 const c=classifyReviewCases([row('selected',-2)],{successPct:0,missedPct:5}).cases[0];
 const d=buildHypothesisDraft(c,{hypothesis:'入选后收低与量能衰减相关',target:'下一成熟窗口复核',refutation:'同窗对照无差异则推翻',budget:{maxTrials:3}});
 assert.equal(d.status,'pending-owner-ruling');assert.equal(d.originalHash,'a'.repeat(64));assert.equal(d.autoPromotion,false);
 assert.equal(buildHypothesisDraft(c,{hypothesis:'x'}).status,'rejected');
 assert.equal(buildHypothesisDraft({type:'unknown'},{}).status,'rejected');
});

test('not risen is not correct-rejection; ordinary non-hit is not missed',()=>{
 const base={successPct:0,missedPct:5};
 // blocked 无明确排除原因 + 未涨 => unknown，不得标正确拒绝
 let c=classifyReviewCases([row('blocked',-3)],base).cases[0];
 assert.equal(c.type,'unknown');assert.equal(c.reason,'exclusion-reason-missing');assert.equal(c.learningEligible,false);
 // near 未涨 => 普通未命中，不是正确拒绝/漏选
 c=classifyReviewCases([row('near',1)],base).cases[0];
 assert.equal(c.type,'ordinary-non-hit');assert.equal(c.learningEligible,false);
 // contrast 明显上涨但不在扫描范围 => unknown，不是漏选
 c=classifyReviewCases([row('contrast',9)],base).cases[0];
 assert.equal(c.type,'unknown');
 // blocked 有排除原因但明显上涨 => 漏选（排除后效反证）
 c=classifyReviewCases([row('blocked',9,{excludedBy:'risk-gate'})],base).cases[0];
 assert.equal(c.type,'missed');assert.equal(c.learningEligible,true);
 // 无冻结信号身份 => unknown
 c=classifyReviewCases([{code:'000001',role:'selected',windows:[{status:'observed',changePct:5}]}],base).cases[0];
 assert.equal(c.type,'unknown');assert.equal(c.reason,'frozen-signal-identity-missing-or-invalid');
});

test('multi-horizon requires declared horizon, uses that window only',()=>{
 const r={code:'000001',freezeHash:'a'.repeat(64),role:'selected',windows:[{status:'observed',changePct:-5,horizonDays:1},{status:'observed',changePct:8,horizonDays:20}]};
 assert.equal(classifyReviewCases([r],{successPct:0,missedPct:5}).cases[0].type,'unknown');
 const c=classifyReviewCases([r],{successPct:0,missedPct:5,horizonDays:20}).cases[0];
 assert.equal(c.type,'success');assert.equal(c.changePct,8);assert.equal(c.horizonDays,20);
});

test('learning eligibility gates hypothesis draft admission for all case types',()=>{
 const base={successPct:0,missedPct:5};
 const draft={hypothesis:'h',target:'t',refutation:'r',budget:{maxTrials:3}};
 const cases=classifyReviewCases([
  row('selected',5),row('selected',-2,{code:'000002'}),
  row('near',8,{code:'000003',scanStatus:'timeout'}),
  row('blocked',-3,{code:'000004',excludedBy:'risk-gate'}),
  row('near',1,{code:'000005'}),row('blocked',-3,{code:'000006'}),
 ],base).cases;
 assert.deepEqual(cases.map(c=>c.type),['success','failure','missed','correct-rejection','ordinary-non-hit','unknown']);
 assert.deepEqual(LEARNING_ELIGIBLE_TYPES,['success','failure','missed','correct-rejection']);
 // 四类可学习案例经分类->准入全链路入草案，资格随草案传递、不自动晋级
 for(const c of cases.slice(0,4)){
  const d=buildHypothesisDraft(c,draft);
  assert.equal(d.status,'pending-owner-ruling',c.type);
  assert.equal(d.learningEligible,true);assert.equal(d.autoPromotion,false);assert.equal(d.canTrade,false);
 }
 // 普通未命中与 unknown 不得入草案，拒绝原因可追溯（含上游分类原因）
 let d=buildHypothesisDraft(cases[4],draft);
 assert.equal(d.status,'rejected');assert.equal(d.reason,'ordinary-non-hit-not-learning-eligible');
 assert.equal(d.caseType,'ordinary-non-hit');assert.equal(d.learningEligible,false);assert.equal(d.hypothesis,undefined);
 d=buildHypothesisDraft(cases[5],draft);
 assert.equal(d.status,'rejected');assert.equal(d.reason,'case-type-unknown-not-learning-eligible');
 assert.equal(d.caseReason,'exclusion-reason-missing');
});

test('draft admission fail-closed on flag false/missing/forged/conflicting identity',()=>{
 const draft={hypothesis:'h',target:'t',refutation:'r',budget:{maxTrials:3}};
 const ok={type:'failure',code:'000001',freezeHash:'a'.repeat(64),learningEligible:true,reason:null,role:'selected',changePct:-2,horizonDays:1,thresholds:{successPct:0,missedPct:5},inScanScope:false,missedReason:null,exclusionKind:null,exclusionKindStatus:'missing'};
 assert.equal(buildHypothesisDraft(ok,draft).status,'pending-owner-ruling');
 // 资格 false / 历史行缺标志 / 非布尔伪造真值 => 拒绝（历史行须重分类）
 for(const bad of [{...ok,learningEligible:false},{type:'failure',code:ok.code,freezeHash:ok.freezeHash},
   {...ok,learningEligible:'true'},{...ok,learningEligible:1},{...ok,learningEligible:null}]){
  const d=buildHypothesisDraft(bad,draft);
  assert.equal(d.status,'rejected');assert.equal(d.reason,'learning-eligible-flag-not-true');
 }
 // 类型与标志冲突：普通未命中/unknown 自报 eligible=true 仍拒绝
 assert.equal(buildHypothesisDraft({...ok,type:'ordinary-non-hit'},draft).reason,'ordinary-non-hit-not-learning-eligible');
 assert.equal(buildHypothesisDraft({...ok,type:'unknown',reason:'x'},draft).reason,'case-type-unknown-not-learning-eligible');
 // 可学习类型却带上游拒绝 reason => 身份冲突拒绝
 assert.equal(buildHypothesisDraft({...ok,reason:'exclusion-reason-missing'},draft).reason,'case-identity-conflict-reason-present');
 // 异常输入不抛错
 for(const bad of [null,undefined,'x',42,[],{type:'bogus'}])
  assert.equal(buildHypothesisDraft(bad,draft).status,'rejected');
});

test('draft admission idempotent and does not mutate input',()=>{
 const draft={hypothesis:'h',target:'t',refutation:'r',budget:{maxTrials:3}};
 const c=Object.freeze({type:'missed',code:'000001',freezeHash:'a'.repeat(64),learningEligible:true,reason:null,missedReason:'missed-scan',missedReasonEvidence:{scanStatus:'timeout'},role:'near',changePct:8,horizonDays:1,thresholds:{successPct:0,missedPct:5},inScanScope:true,exclusionKind:null,exclusionKindStatus:'missing'});
 const a=buildHypothesisDraft(c,draft),b=buildHypothesisDraft(c,draft);
 assert.deepEqual(a,b);assert.equal(a.status,'pending-owner-ruling');
 const rejected=Object.freeze({...c,type:'ordinary-non-hit',learningEligible:false});
 assert.deepEqual(buildHypothesisDraft(rejected,draft),buildHypothesisDraft(rejected,draft));
});

test('duplicate identity conflict, forged hash, feature passthrough, draft fingerprint',()=>{
 const dup=classifyReviewCases([row('selected',5),row('selected',-2)],{successPct:0,missedPct:5});
 assert.deepEqual(dup.cases.map(c=>c.type),['unknown','unknown']);
 assert.equal(dup.cases[0].reason,'duplicate-case-conflict');
 assert.equal(dup.cases[0].learningEligible,false);
 const forged=classifyReviewCases([{...row('selected',5),freezeHash:'not-a-hash'}],{successPct:0,missedPct:5});
 assert.equal(forged.cases[0].type,'unknown');
 const feat=classifyReviewCases([row('selected',5,{score:88,sector:'SW_A'})],{successPct:0,missedPct:5}).cases[0];
 assert.equal(feat.score,88);assert.equal(feat.sector,'SW_A');assert.equal(feat.grossOnly,true);
 const draft={hypothesis:'h',target:'t',refutation:'r',budget:{maxTrials:3}};
 const d1=buildHypothesisDraft(feat,draft),d2=buildHypothesisDraft(feat,draft);
 assert.equal(d1.draftFingerprint,d2.draftFingerprint);
 assert.match(d1.draftFingerprint,/^[a-f0-9]{64}$/);
 assert.equal(d1.discoveryCaseRefs[0].freezeHash,feat.freezeHash);
 assert.equal(buildHypothesisDraft({...feat,freezeHash:'x'},draft).status,'rejected');
});
test('frozen adapter injects scan status, denominator disclosed, text reason not guessed',()=>{
 const ev={hash:'c'.repeat(64),data:{scan:{status:'finished'},blockedCounts:{risk:2},reasons:['x']}};
 const r=classifyFrozenReview(ev,[
  {code:'000001',role:'near',windows:[{status:'observed',changePct:9,target:'2026-01-05'}]},
  {code:'000002',role:'blocked',reason:'风险门禁',windows:[{status:'observed',changePct:-3,target:'2026-01-05'}]},
 ],{successPct:0,missedPct:5});
 assert.equal(r.cases[0].type,'missed');
 assert.equal(r.cases[1].type,'unknown');
 assert.equal(r.cases[1].reason,'exclusion-reason-missing');
 assert.deepEqual(r.denominator.blockedCounts,{risk:2});
});
test('multi-horizon matrix flags cross-horizon contradiction',()=>{
 const r={code:'000001',freezeHash:'a'.repeat(64),role:'selected',
  windows:[{status:'observed',changePct:-5,horizonDays:5},{status:'observed',changePct:8,horizonDays:20}]};
 const m=classifyReviewCasesMultiHorizon([r],{successPct:0,missedPct:5},[5,20]);
 assert.equal(m.cases[0].byHorizon[5],'failure');
 assert.equal(m.cases[0].byHorizon[20],'success');
 assert.equal(m.cases[0].crossHorizonContradiction,true);
});

const {projectReviewControlCases,EXCLUSION_KINDS}=require('../src/core/review-case-contract');
const {dailyDiagnostics,aggregateReviewDiagnosticsHistory,WARNING_CODES}=require('../src/core/pick-review-diagnostics');

test('exclusionKind known mapping, unknown/conflict fail-closed, legacy compat, free text not guessed',()=>{
 const base={successPct:0,missedPct:5};
 // 已知 kind：未涨=正确拒绝、明显上涨=漏选，身份披露齐全
 let c=classifyReviewCases([row('blocked',-3,{exclusionKind:'sealed-limit',reason:'当前已封板，原模拟盘不能成交'})],base).cases[0];
 assert.equal(c.type,'correct-rejection');assert.equal(c.learningEligible,true);
 assert.equal(c.exclusionKind,'sealed-limit');assert.equal(c.exclusionKindStatus,'known');
 assert.equal(c.exclusionSource,'exclusionKind');assert.match(c.originalReason,/封板/);
 c=classifyReviewCases([row('blocked',9,{exclusion:{kind:'risk-reward-discipline'}})],base).cases[0];
 assert.equal(c.type,'missed');assert.equal(c.exclusionKind,'risk-reward-discipline');
 assert.equal(c.exclusionSource,'exclusion.kind');
 // 未知 kind：无论涨跌 unknown+不可学习，原值有界披露，不降级猜测
 for(const pct of [-3,9]){
  c=classifyReviewCases([row('blocked',pct,{exclusionKind:'some-new-gate',excludedBy:'risk-gate'})],base).cases[0];
  assert.equal(c.type,'unknown');assert.equal(c.reason,'exclusion-kind-unknown');
  assert.equal(c.learningEligible,false);assert.equal(c.rawExclusionKind,'some-new-gate');
 }
 // 双源 kind 冲突 / 非字符串 kind => unknown
 c=classifyReviewCases([row('blocked',-3,{exclusionKind:'sealed-limit',exclusion:{kind:'held-position'}})],base).cases[0];
 assert.equal(c.type,'unknown');assert.equal(c.reason,'exclusion-kind-conflict');assert.equal(c.learningEligible,false);
 c=classifyReviewCases([row('blocked',-3,{exclusionKind:42})],base).cases[0];
 assert.equal(c.type,'unknown');assert.equal(c.exclusionKindStatus,'unknown-kind');
 // 真实生产者现状：只有自由文本 reason => missing，不猜 kind
 c=classifyReviewCases([row('blocked',-3,{reason:'原模拟盘已持有该股',source:'tencent',priceBasis:'unadjusted'})],base).cases[0];
 assert.equal(c.type,'unknown');assert.equal(c.reason,'exclusion-reason-missing');
 assert.equal(c.exclusionKind,null);assert.equal(c.exclusionKindStatus,'missing');
 assert.equal(c.source,'tencent');assert.equal(c.priceBasis,'unadjusted');
 // 旧合同字段兼容仍可显式排除；角色与排除身份矛盾 fail-closed
 c=classifyReviewCases([row('blocked',-3,{exclusionReason:'liquidity'})],base).cases[0];
 assert.equal(c.type,'correct-rejection');assert.equal(c.exclusionKindStatus,'legacy-field');
 c=classifyReviewCases([row('selected',5,{exclusionKind:'sealed-limit'})],base).cases[0];
 assert.equal(c.type,'unknown');assert.equal(c.reason,'exclusion-identity-conflicts-with-role');
 assert.ok(EXCLUSION_KINDS.includes('held-position')&&EXCLUSION_KINDS.includes('weather-position-cap'));
 // 草案准入：自报可学习但 kind 未知/冲突仍拒绝
 const draft={hypothesis:'h',target:'t',refutation:'r',budget:{maxTrials:3}};
 const forged={type:'correct-rejection',code:'000001',freezeHash:'a'.repeat(64),learningEligible:true,reason:null,exclusionKindStatus:'unknown-kind'};
 assert.equal(buildHypothesisDraft(forged,draft).reason,'exclusion-kind-unknown-or-conflict');
 assert.equal(buildHypothesisDraft({...forged,exclusionKindStatus:'known',exclusionKind:'bogus'},draft).reason,'exclusion-kind-unknown-or-conflict');
 const okDraft=buildHypothesisDraft({...forged,exclusionKindStatus:'known',exclusionKind:'sealed-limit',role:'blocked',changePct:-3,horizonDays:1,thresholds:{successPct:0,missedPct:5},inScanScope:false,missedReason:null},draft);
 assert.equal(okDraft.status,'pending-owner-ruling');assert.equal(okDraft.exclusionKind,'sealed-limit');
});

test('control projection: near/contrast/blocked read-only, thresholds caller-declared, source disclosed',()=>{
 const win=pct=>[{days:1,status:'observed',changePct:pct,target:'2026-01-05'}];
 const rows=[
  {code:'600000',role:'selected',freezeHash:'a'.repeat(64),windows:win(5)},
  {code:'000001',role:'near',freezeHash:'a'.repeat(64),reason:'通过个股筛选，排名未进入前三',source:'tencent',priceBasis:'unadjusted',windows:win(9)},
  {code:'000002',role:'contrast',freezeHash:'a'.repeat(64),reason:'同一合格池按原分数排序',windows:win(1)},
  {code:'000003',role:'blocked',freezeHash:'a'.repeat(64),reason:'当前已封板，原模拟盘不能成交',exclusionKind:'sealed-limit',windows:win(-3)},
  {code:'000004',role:'blocked',freezeHash:'a'.repeat(64),reason:'某新门禁',exclusionKind:'new-gate-x',windows:win(-3)},
 ];
 const snapshot=JSON.stringify(rows);
 const p=projectReviewControlCases({day:'2026-01-02',asOf:123,rows,thresholds:{successPct:0,missedPct:5}});
 assert.equal(JSON.stringify(rows),snapshot,'projection must not mutate input rows');
 assert.deepEqual(p.roleCounts,{near:1,contrast:1,blocked:2});
 assert.equal(p.readOnly,true);assert.equal(p.formalReviewUnchanged,true);
 assert.equal(p.horizonDays,1);assert.equal(p.horizonSource,'registered-primary-horizon-1');
 const byCode=Object.fromEntries(p.cases.map(c=>[c.code,c]));
 assert.equal(byCode['000001'].type,'missed'); // near 角色语义=qualified 池内
 assert.equal(byCode['000002'].type,'ordinary-non-hit');assert.equal(byCode['000002'].learningEligible,false);
 assert.equal(byCode['000003'].type,'correct-rejection');assert.equal(byCode['000003'].exclusionKind,'sealed-limit');
 assert.equal(byCode['000004'].type,'unknown');assert.equal(byCode['000004'].learningEligible,false);
 assert.equal(p.learningEligibleCount,2);
 assert.match(p.denominator.disclosure,/not-full-market-denominator/);
 // 未声明阈值：只披露行与来源，全部 unknown/不可学习，不发明阈值
 const q=projectReviewControlCases({day:'2026-01-02',rows});
 assert.equal(q.thresholds,null);assert.equal(q.thresholdsStatus,'not-declared-pending-qs');
 assert.equal(q.counts.unknown,4);assert.equal(q.learningEligibleCount,0);
 assert.equal(q.cases[0].originalReason,'通过个股筛选，排名未进入前三');
});

test('warnings carry stable codes; cross-day aggregation idempotent, conflict fail-closed, unknown not guessed',()=>{
 const hash='a'.repeat(64),at=Date.parse('2026-11-20T10:10:00+08:00');
 const frozen=[{hash,data:{day:'2026-11-20',at,rule:'fixture',status:'selected',
  scan:{status:'partial',examined:2,validQuotes:1},selected:[{code:'600000'}],controls:[]}}];
 const rows=[{code:'600000',role:'selected',freezeHash:hash,sector:'SW_A',windows:[{target:'2026-11-23',status:'observed',changePct:-2}]}];
 const d=dailyDiagnostics(frozen,rows);
 assert.ok(d.warnings.length>=1);
 for(const w of d.warnings){assert.ok(WARNING_CODES.includes(w.code),w.code);assert.equal(w.day,'2026-11-20');assert.ok(w.reason);}
 assert.ok(d.warnings.some(w=>w.code==='scan-evidence-incomplete'));
 const day=(date,warnings,failureCases=[])=>({day:date,warnings,failureCases});
 const w=(code,freeze,extra={})=>({code,reason:'r-'+code,at,rule:'fixture',freezeHash:freeze,...extra});
 const input=[
  day('2026-11-20',[w('scan-evidence-incomplete',hash),{reason:'历史无码警告',freezeHash:hash}],
   [{code:'600000',freezeHash:hash,kind:'down',target:'2026-11-23',status:'observed'}]),
  day('2026-11-23',[w('scan-evidence-incomplete','b'.repeat(64))],
   [{code:'600001',freezeHash:'b'.repeat(64),kind:'down',target:'2026-11-24',status:'observed'}]),
  day('2026-11-24',[w('no-selected-records','c'.repeat(64))]),
 ];
 const agg=aggregateReviewDiagnosticsHistory(input);
 assert.equal(agg.inputDays,3);assert.equal(agg.daysWithWarnings,3);
 assert.deepEqual(agg.repeatedWarningCodes,['scan-evidence-incomplete']);
 assert.deepEqual(agg.repeatedFailureKinds,['down']);
 assert.equal(agg.unknownCodeOccurrences,1);
 const scan=agg.byWarningCode.find(g=>g.code==='scan-evidence-incomplete');
 assert.equal(scan.dayCount,2);assert.deepEqual(scan.days,['2026-11-20','2026-11-23']);
 assert.equal(scan.freezeHashes.length,2);assert.equal(scan.repeated,true);
 // 重复执行/重读同一输入幂等：整份输入重复不翻倍计数
 const again=aggregateReviewDiagnosticsHistory([...input,...input]);
 assert.equal(again.warningOccurrences,agg.warningOccurrences);
 assert.equal(again.failureOccurrences,agg.failureOccurrences);
 assert.ok(again.duplicateOccurrencesIgnored>0);
 assert.deepEqual(aggregateReviewDiagnosticsHistory(input),agg);
 // 身份冲突整组剔除：同日同码同 freeze 但 reason 不同
 const conflict=aggregateReviewDiagnosticsHistory([
  day('2026-11-20',[w('scan-evidence-incomplete',hash),w('scan-evidence-incomplete',hash,{reason:'另一说法'})]),
  day('2026-11-23',[w('scan-evidence-incomplete','b'.repeat(64))]),
 ]);
 assert.equal(conflict.conflictingIdentities,1);
 assert.equal(conflict.byWarningCode.find(g=>g.code==='scan-evidence-incomplete').dayCount,1);
 assert.deepEqual(conflict.repeatedWarningCodes,[]);
 // 无效失败 kind 剔除披露；无效日期条目披露
 const invalid=aggregateReviewDiagnosticsHistory([
  {day:'bad',warnings:[w('scan-evidence-incomplete',hash)]},
  day('2026-11-20',[],[{code:'600000',freezeHash:hash,kind:'bogus'}]),
 ]);
 assert.equal(invalid.invalidEntries,1);assert.equal(invalid.invalidFailureCases,1);
 assert.equal(invalid.failureOccurrences,0);
});

test('draft admission reclassifies from evidence; self-reported eligibility alone rejected; budget capped',()=>{
 const draft={hypothesis:'h',target:'t',refutation:'r',budget:{maxTrials:3}};
 const ev={code:'000001',freezeHash:'a'.repeat(64),learningEligible:true,reason:null,
  horizonDays:1,thresholds:{successPct:0,missedPct:5},inScanScope:false,missedReason:null,
  exclusionKind:null,exclusionKindStatus:'missing'};
 // 伪造资格：只有自报 type+learningEligible、无证据 => 拒绝（旧绕过）
 assert.equal(buildHypothesisDraft({type:'success',code:ev.code,freezeHash:ev.freezeHash,learningEligible:true},draft).reason,
  'case-evidence-incomplete-for-reclassification');
 // 自报与证据派生不一致：selected 涨 5% 自报 failure / 跌自报 success
 assert.equal(buildHypothesisDraft({...ev,type:'failure',role:'selected',changePct:5},draft).reason,'case-reclassification-mismatch');
 assert.equal(buildHypothesisDraft({...ev,type:'success',role:'selected',changePct:-2},draft).reason,'case-reclassification-mismatch');
 // blocked 无排除身份自报 correct-rejection；near 上涨但不在扫描范围自报 missed
 assert.equal(buildHypothesisDraft({...ev,type:'correct-rejection',role:'blocked',changePct:-3},draft).reason,
  'case-evidence-incomplete-for-reclassification');
 assert.equal(buildHypothesisDraft({...ev,type:'missed',role:'near',changePct:9,missedReason:'unknown'},draft).reason,
  'case-reclassification-mismatch');
 // 调用方阈值与案例携带阈值冲突 => 拒绝；一致时可准入且证据绑定草案
 const okCase={...ev,type:'failure',role:'selected',changePct:-2};
 assert.equal(buildHypothesisDraft(okCase,{...draft,thresholds:{successPct:-10,missedPct:5}}).reason,'case-thresholds-conflict');
 const okDraft=buildHypothesisDraft(okCase,{...draft,thresholds:{successPct:0,missedPct:5}});
 assert.equal(okDraft.status,'pending-owner-ruling');
 assert.equal(okDraft.classificationEvidence.derivedType,'failure');
 assert.deepEqual(okDraft.classificationEvidence.thresholds,{successPct:0,missedPct:5});
 // budget 上限镜像原入口 20：20 可、21 与天文数字拒绝
 assert.equal(buildHypothesisDraft(okCase,{...draft,budget:{maxTrials:20}}).status,'pending-owner-ruling');
 assert.equal(buildHypothesisDraft(okCase,{...draft,budget:{maxTrials:21}}).reason,'trial-budget-exceeds-cap');
 assert.equal(buildHypothesisDraft(okCase,{...draft,budget:{maxTrials:1000000000}}).reason,'trial-budget-exceeds-cap');
 // classify 产物自带证据：全链路仍可准入（horizonDays 须显式期限窗口）
 const c=classifyReviewCases([{code:'000009',freezeHash:'d'.repeat(64),role:'selected',
  windows:[{status:'observed',changePct:-2,horizonDays:1,target:'2026-01-05'}]}],
  {successPct:0,missedPct:5,horizonDays:1}).cases[0];
 assert.deepEqual(c.thresholds,{successPct:0,missedPct:5});
 assert.equal(buildHypothesisDraft(c,draft).status,'pending-owner-ruling');
});

test('classification sanity: insane thresholds/outcomes, window conflict, scan not-run, code format',()=>{
 const base={successPct:0,missedPct:5};
 // 阈值不合理（missed<=success / 极端值）全部 unknown，不派生成功
 for(const th of [{successPct:5,missedPct:5},{successPct:-999,missedPct:5},{successPct:0,missedPct:99999}])
  assert.equal(classifyReviewCases([row('selected',5)],th).cases[0].type,'unknown',JSON.stringify(th));
 // 不可能涨跌幅 / 无效目标日 => unknown 且不可学习
 let c=classifyReviewCases([row('selected',-150)],base).cases[0];
 assert.equal(c.type,'unknown');assert.equal(c.reason,'outcome-change-pct-invalid');assert.equal(c.learningEligible,false);
 c=classifyReviewCases([{code:'000001',freezeHash:'a'.repeat(64),role:'selected',
  windows:[{status:'observed',changePct:5,target:'2026-02-30'}]}],base).cases[0];
 assert.equal(c.type,'unknown');assert.equal(c.reason,'outcome-target-date-invalid');
 // 同期限双窗口冲突整行 unknown；一致重复可分类
 const dupWin={code:'000001',freezeHash:'a'.repeat(64),role:'selected',
  windows:[{status:'observed',changePct:5,horizonDays:1},{status:'observed',changePct:-5,horizonDays:1}]};
 c=classifyReviewCases([dupWin],{...base,horizonDays:1}).cases[0];
 assert.equal(c.type,'unknown');assert.equal(c.reason,'duplicate-window-conflict');
 dupWin.windows[1].changePct=5;
 assert.equal(classifyReviewCases([dupWin],{...base,horizonDays:1}).cases[0].type,'success');
 // scan 未运行不算在扫描范围：near 上涨不得标漏选
 c=classifyReviewCases([row('near',9,{scanStatus:'not-run'})],base).cases[0];
 assert.equal(c.type,'unknown');assert.equal(c.inScanScope,false);
 // 草案准入代码格式与极端阈值自报拒绝
 const draft={hypothesis:'h',target:'t',refutation:'r',budget:{maxTrials:3}};
 const ev={type:'failure',code:'000001',freezeHash:'a'.repeat(64),learningEligible:true,reason:null,
  role:'selected',changePct:-2,horizonDays:1,thresholds:base,inScanScope:false,
  missedReason:null,exclusionKind:null,exclusionKindStatus:'missing'};
 assert.equal(buildHypothesisDraft({...ev,code:'ABC'},draft).reason,
  'case-identity-or-original-hash-missing-or-invalid');
 assert.equal(buildHypothesisDraft({...ev,type:'success',thresholds:{successPct:-999,missedPct:5}},draft).reason,
  'case-evidence-incomplete-for-reclassification');
 assert.equal(buildHypothesisDraft({...ev,changePct:-150},draft).reason,
  'case-evidence-incomplete-for-reclassification');
});
test('hypothesis draft chain: declared drafts re-verified, selector fail-closed, no invention',()=>{
 const {buildHypothesisDrafts}=require('../src/core/review-case-contract');
 const classified=classifyReviewCases([row('selected',-2,{windows:[{status:'observed',changePct:-2,target:'2026-01-05',days:1}]})],{successPct:0,missedPct:5,horizonDays:1});
 const c=classified.cases[0];
 const decl={code:c.code,freezeHash:c.freezeHash,hypothesis:'h',target:'t',refutation:'r',budget:{maxTrials:3}};
 const out=buildHypothesisDrafts(classified.cases,[decl,{...decl,code:'000009'}],{successPct:0,missedPct:5,horizonDays:1});
 assert.equal(out.drafts.length,1);assert.equal(out.drafts[0].status,'pending-owner-ruling');
 assert.equal(out.rejected[0].reason,'draft-selector-no-matching-case');
 assert.equal(buildHypothesisDrafts(classified.cases,[],{}).status,'no-declaration');
 const amb=buildHypothesisDrafts([c,c],[decl],{successPct:0,missedPct:5,horizonDays:1});
 assert.equal(amb.rejected[0].reason,'draft-selector-ambiguous');assert.equal(amb.drafts.length,0);
});
