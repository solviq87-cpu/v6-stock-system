import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {
  EVOLUTION_NINE_AXIS_NOTE,stratifiedCandidateSummary,
  stratifiedConclusionLines,stratifiedPanel
} from '../public/nova/evolution-view.js';

const here=path.dirname(fileURLToPath(import.meta.url));
const source=fs.readFileSync(path.join(here,'../public/nova/evolution-view.js'),'utf8');
const require=createRequire(import.meta.url);

test('real stratified conclusions render as candidate research, never promoted',()=>{
  const {stratifiedEvaluation}=require('../src/core/evolution-stratified-evaluation.js');
  const day=i=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10);
  const at=i=>Date.parse(day(i)+'T16:30:00+08:00');
  const rows=Array.from({length:40},(_,i)=>['fourteen','bazi','gpt','python'].map(system=>({
    system,symbol:'600000',signalDate:day(i),entryDate:day(i+1),exitDate:day(i+6),
    signalAt:at(i),recordedAt:at(i)+1,outcomeKnownAt:at(i+6),
    provider:'tencent',priceBasis:'unadjusted',version:'native-test-v1',
    regime:'index-up',horizon:5,
    costFingerprint:crypto.createHash('sha256').update('"same-fees"').digest('hex'),
    scopeFingerprint:crypto.createHash('sha256').update('"same-universe"').digest('hex'),
    verdict:'pass',status:'paper-estimate',priceReturnPct:-2,netReturnPct:-2.5,
    benchmarkReturnPct:1,score:50,weather:'green',evidence:['ev'+i]}))).flat();
  const stratified=stratifiedEvaluation(rows,{asOf:at(80),horizon:5});
  assert.ok(stratified.conclusions.length>0);
  assert.ok(stratified.conclusions.every(c=>c.promotionEligible===false));
  const summary=stratifiedCandidateSummary(stratified);
  assert.equal(summary.present,true);
  assert.equal(summary.status,'candidate-research');
  const text=[...summary.lines,...summary.conclusions.flat()].join(' ');
  assert.match(text,/候选研究身份 · 十四条 · T\+5 · 环境 上证上涨/);
  assert.match(text,/晋级正式策略：否（不晋级）/);
  assert.match(text,/验证 未独立验证/);
  assert.match(text,/共同样本 \d+ · 平均净变化 -2\.50%/);
  // Backend conclusions carry no shadow/validated/candidateFactor: those
  // stay 未判定 instead of being invented as false/zero.
  assert.match(text,/影子工作者：未判定/);
  assert.match(text,/已验证：未判定/);
  assert.match(text,/候选因子：未判定（后端未返回 candidateFactor）/);
  assert.match(text,/九项评分（九维雷达）.*候选研究.*不晋级正式策略.*未判定/);
});

test('missing stratified stays undetermined, not normal or not-promoted',()=>{
  for(const input of [null,undefined,{}, {conclusions:'x'}, []]){
    const summary=stratifiedCandidateSummary(input);
    assert.equal(summary.present,false);
    assert.equal(summary.status,'undetermined');
    const text=summary.lines.join(' ');
    assert.match(text,/分层候选结论未判定.*不推断为正式策略，也不标正常/);
    assert.doesNotMatch(text,/晋级正式策略：否/);
  }
  const empty=stratifiedCandidateSummary({status:'not-evaluated',reason:'缺少共同样本',conclusions:[]});
  assert.equal(empty.status,'undetermined');
  assert.match(empty.lines.join(' '),/结论 0 条 · 缺少共同样本 · 排名 未判定/);
});

test('promotionEligible true or missing is never rendered as promoted',()=>{
  const base={system:'fourteen',horizon:5,regime:'index-up',status:'active',
    verificationStatus:'independently-verified',commonSamples:40,meanNetReturnPct:1.2,
    signalDateRange:['2026-11-01','2026-11-20'],timeWindowStatus:'inconclusive',
    scoreStatus:'descriptive-only',weatherStatus:'unknown',benchmarkStatus:'unknown',
    environmentScope:'single',environmentQualification:'仅上证上涨',inputKnownAt:Date.UTC(2026,11,20)};
  const claimed=stratifiedConclusionLines({...base,promotionEligible:true,
    shadowWorkerEligible:true,validated:true}).join(' ');
  assert.match(claimed,/晋级正式策略：原字段为是，须统一裁定，前端不晋级/);
  assert.match(claimed,/影子工作者：原字段为可启用，须统一裁定/);
  assert.doesNotMatch(claimed,/已晋级|正式策略：是/);
  const missing=stratifiedConclusionLines(base).join(' ');
  assert.match(missing,/晋级正式策略：未判定/);
  assert.doesNotMatch(missing,/晋级正式策略：否/);
  const summary=stratifiedCandidateSummary({status:'research-only',
    conclusions:[{...base,promotionEligible:true}],ranking:{ranked:[{promotionEligible:true}]}});
  assert.equal(summary.status,'undetermined');
  assert.match(summary.lines.join(' '),/排名 1 条入围（研究排名，不晋级、不调权）/);
});

test('panel renders lines as text and research panel wires it after competition',t=>{
  class Element{
    constructor(tag){this.tag=tag;this.children=[];this.attributes={};this.listeners={};}
    setAttribute(key,value){this.attributes[key]=value;}
    addEventListener(key,callback){this.listeners[key]=callback;}
    get textContent(){return this.children.map(x=>x.textContent??'').join('');}
    append(...items){this.children.push(...items.flat(Infinity).filter(Boolean));}
    replaceChildren(...items){this.children=items.flat(Infinity).filter(Boolean);}
  }
  const prior={Node:globalThis.Node,document:globalThis.document};
  globalThis.Node=Element;
  globalThis.document={createElement:tag=>new Element(tag),
    createTextNode:textContent=>({textContent,children:[]})};
  t.after(()=>Object.assign(globalThis,prior));
  const panel=stratifiedPanel(null);
  assert.match(panel.textContent,/分层候选结论（候选研究）/);
  assert.match(panel.textContent,/分层候选结论未判定/);
  assert.match(panel.textContent,/暂无分层结论记录；缺失不等于条件通过/);
  assert.match(EVOLUTION_NINE_AXIS_NOTE,/不补零、不标正常/);
  assert.match(source,/competition,\s*\n\s*stratifiedPanel\(s\.stratified\)/,'C23 research landing');
  assert.match(source,/draft\.expanded=\['workflow','market','lifecycle','research'\]/,
    'first-run default expands research/evolution');
});
