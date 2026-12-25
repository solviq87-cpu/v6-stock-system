import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  NINE_AXIS_RESEARCH_NOTE,candidateResearchIdentity,pushThrottleLine,
  sectorCoverageLine,dataQualityCoverageLines,providerLimitLine,stockConditionEvidence
} from '../public/nova/market.js';

const here=path.dirname(fileURLToPath(import.meta.url));
const source=fs.readFileSync(path.join(here,'../public/nova/market.js'),'utf8');

test('candidate factor identity is presented as unvalidated research, never promoted',()=>{
  const identity=candidateResearchIdentity({candidateFactor:{
    id:'22.b:0.1.0',version:'0.1.0',status:'descriptive-unvalidated',
    consumer:'src/core/close-shanghai-index.js#closeIndexPath',
    preregistered:false,holdoutInspected:false,trialBudgetConsumed:false,
    shadowWorkerEligible:false,promotionEligible:false,validated:false}});
  assert.equal(identity.present,true);
  assert.equal(identity.status,'candidate-research');
  const text=identity.lines.join(' ');
  assert.match(text,/候选研究身份 · 因子 22\.b:0\.1\.0/);
  assert.match(text,/描述性未验证/);
  assert.match(text,/晋级正式策略：否（不晋级）/);
  assert.match(text,/影子工作者：否（未启用）/);
  assert.match(text,/已验证：否/);
});

test('missing candidate identity fields stay undetermined instead of formal',()=>{
  for(const input of [null,undefined,{}, {candidateFactor:{id:'x'}}]){
    const identity=candidateResearchIdentity(input);
    assert.match(identity.lines.join(' '),/未判定/);
    assert.doesNotMatch(identity.lines.join(' '),/晋级正式策略：否/);
  }
  assert.match(NINE_AXIS_RESEARCH_NOTE,/九项评分.*候选研究评分.*不晋级正式策略.*未判定/);
});

test('push throttle never reports ok from missing or reached quota',()=>{
  assert.match(pushThrottleLine(null),/推送节流未判定.*不标正常/);
  assert.match(pushThrottleLine({}),/未判定/);
  const reached=pushThrottleLine({used:10,quota:10,left:0,throttled:3,lowProb:2,
    maxPerCode:2,cooldownMin:30,day:'20261225'});
  assert.match(reached,/已达今日上限/);
  assert.match(reached,/今日已发 10 · 上限 10 · 剩余 0/);
  assert.match(reached,/重复\/冷却拦下 3 条/);
  const open=pushThrottleLine({used:1,quota:10,left:9,throttled:0,lowProb:0,day:'20261225'});
  assert.match(open,/未达上限（仅节流计数，不代表送达）/);
  assert.doesNotMatch(open,/\bok\b|正常/);
});

test('sector coverage keeps denominator, rejected rows and partial scope',()=>{
  const partial=sectorCoverageLine({rows:[{},{}],total:5,rejected:[{}],day:'2026-12-25'},
    {sectorsAgeSec:42});
  assert.match(partial,/板块资金覆盖率 40\.0%（已核 2 \/ 原始 5 条）/);
  assert.match(partial,/未通过原来源\/口径检查 1 条/);
  assert.match(partial,/数据年龄 42 秒/);
  assert.match(partial,/部分覆盖，不代表全板块/);
  const missing=sectorCoverageLine({rows:[],total:0,rejected:[]},{});
  assert.match(missing,/覆盖率 未判定（无原始分母，不标 0% 或 100%）/);
  assert.match(missing,/数据年龄 未判定/);
});

test('data quality lines combine push throttle and sector coverage from state',()=>{
  const lines=dataQualityCoverageLines({pushGov:{used:0,quota:0,unlimited:true,left:-1,
    throttled:0,lowProb:0,day:'20261225'},sectors:[],sectorsDay:'2026-12-25'});
  assert.equal(lines.length,2);
  assert.match(lines[0],/上限 不限（原字段）/);
  assert.match(lines[1],/板块资金覆盖率/);
});

test('provider limits distinguish unreadable, zero counters and cooldown',()=>{
  assert.match(providerLimitLine({provider:'eastmoney',stateUnavailable:true}),/限流状态未判定.*不标正常/);
  assert.match(providerLimitLine({provider:'eastmoney',responses403:0,responses429:0}),
    /本进程计数为 0（不代表源端正常）/);
  assert.match(providerLimitLine({provider:'eastmoney'}),/HTTP 403 未判定/);
  assert.match(providerLimitLine({provider:'eastmoney',responses403:1,responses429:2,cooldownLeftMs:5000}),
    /退避中/);
});

test('per-stock thresholds, factors and counter-evidence are structured',()=>{
  const evidence=stockConditionEvidence({
    conditionEvidence:[
      {id:'a:score',label:'候选评分',value:72,threshold:60,operator:'>=',source:'server.js#a',updatedAt:1766700000000},
      {id:'a:flow',label:'资金增量',value:null,threshold:100,operator:'>',source:'server.js#a'},
      {id:'a:conflict',label:'冲突条件',value:1,threshold:2,operator:'>=',satisfied:true,source:'server.js#a'}
    ],
    conditionCoverage:{status:'partial',covered:['a:score'],missing:[{id:'SHARED_GOVERNANCE'}]},
    dims:{板块:80,资金:null},score:72,risks:['高位分歧'],invalid:['跌破失效位'],
    candidateFactor:{id:'f:1',promotionEligible:false,shadowWorkerEligible:false,validated:false}});
  assert.equal(evidence.conditions[0].satisfied,'满足');
  assert.equal(evidence.conditions[0].threshold,60);
  assert.equal(evidence.conditions[1].satisfied,'未判定');
  assert.equal(evidence.conditions[1].reason,'因子值缺失');
  assert.equal(evidence.conditions[2].satisfied,'未判定');
  assert.match(evidence.conditions[2].reason,/冲突/);
  assert.deepEqual(evidence.factors.find(item=>item.label==='资金'),{label:'资金',value:null});
  assert.ok(evidence.counter.includes('高位分歧'));
  assert.ok(evidence.counter.includes('跌破失效位'));
  assert.match(evidence.coverageLine,/部分覆盖（完整性未判定）/);
  assert.match(evidence.coverageLine,/SHARED_GOVERNANCE/);
  assert.equal(evidence.candidate.status,'candidate-research');
});

test('absent per-stock evidence is undetermined, not a pass or zero',()=>{
  const evidence=stockConditionEvidence({});
  assert.deepEqual(evidence.conditions,[]);
  assert.deepEqual(evidence.factors,[]);
  assert.deepEqual(evidence.counter,[]);
  assert.match(evidence.coverageLine,/条件覆盖未判定/);
  assert.equal(evidence.candidate.present,false);
});

test('existing render surfaces wire candidate, quality and structured evidence',()=>{
  assert.match(source,/candidateIdentityNode\(path,true\)/,'dailyMarketDetails candidateFactor');
  assert.match(source,/candidateIdentityNode\(row\)/,'stock/plan cards');
  assert.match(source,/data-nine-axis-research/,'nine-axis candidate label');
  assert.match(source,/dataQualityCoverageLines\(state\)/,'C02 overview quality');
  assert.match(source,/sectorCoverageLine\(flow,state\)/,'sector coverage rate');
  assert.match(source,/providerLimitLine\(row\)/,'provider limit fake-green fix');
  assert.match(source,/stockConditionEvidenceNode\(row\)/,'C03 structured evidence');
});

test('candidate identity in dailyMarketDetails is gated on movement validity',()=>{
  assert.match(source,/movement\?candidateIdentityNode\(path,true\):null/);
  assert.doesNotMatch(source,/^\s*candidateIdentityNode\(path,true\),/m);
});

test('evidence dumps share one sensitive-key filter, including the array branch',()=>{
  const sensitive='/secret|password|webhook|otp|authorization|bearer|apiKey|cookie|credential|authCode|token|machineKey/i';
  const evolution=fs.readFileSync(path.join(here,'../public/nova/evolution-view.js'),'utf8');
  const research=fs.readFileSync(path.join(here,'../public/nova/research-extensions.js'),'utf8');
  // market renderEvidence, evolution evidence, research evidence object+array branches
  assert.equal(source.split(sensitive).length-1,1,'market renderEvidence');
  assert.equal(evolution.split(sensitive).length-1,1,'evolution evidence');
  assert.equal(research.split(sensitive).length-1,2,'research evidence object and array branches');
  assert.match(research,/Object\.entries\(row\)\.filter\(\(\[key,v\]\)=>!\/secret\|/,'array branch filters by key');
  const re=new RegExp(sensitive.slice(1,-2),'i');
  for(const key of ['clientSecret','password','webhookUrl','otpCode','Authorization','bearerToken',
    'apiKey','sessionCookie','credentialId','authCode','accessToken','machineKey'])
    assert.ok(re.test(key),key);
  for(const key of ['code','name','score','source','evidenceCount'])assert.ok(!re.test(key),key);
});
