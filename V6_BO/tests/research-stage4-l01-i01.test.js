'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createContentDedupRegistry}=require('../src/core/research-content-dedup');
const {validateResearchOutput}=require('../src/core/research-output-contract');
const NOW=Date.parse('2026-12-03T10:00:00+08:00');
test('L01 相同字节共享存储但引用元数据独立；不同内容绝不合并',()=>{
 const r=createContentDedupRegistry();
 const bytes=Buffer.from('{"close":10.5}');
 const a=r.put('src:eastmoney:600000:2026-12-02',bytes,{source:'eastmoney',fetchedAt:NOW-86400000,scope:'public',purpose:'research'});
 const b=r.put('src:tencent:600000:2026-12-02',bytes,{source:'tencent',fetchedAt:NOW-3600000,scope:'public',purpose:'cross-check'});
 assert.equal(a.contentId,b.contentId,'identical bytes share one object');
 assert.equal(b.deduplicated,true);
 assert.equal(r.stats().contents,1);assert.equal(r.stats().refs,2);
 const ra=r.read('src:eastmoney:600000:2026-12-02');
 assert.equal(ra.meta.source,'eastmoney','ref keeps its own provenance');
 const refs=r.refsOf(a.contentId);
 assert.equal(refs.refs.length,2,'both refs auditable');
 // 不同交易日同名字节仍可区分（引用粒度在 refId）
 const c=r.put('src:eastmoney:600000:2026-12-03',Buffer.from('{"close":10.6}'),{source:'eastmoney',fetchedAt:NOW,scope:'public',purpose:'research'});
 assert.notEqual(c.contentId,a.contentId,'different content never merged');
 assert.equal(r.verify('src:eastmoney:600000:2026-12-03',Buffer.from('{"close":10.7}')).reason,'content-mismatch');
 assert.equal(r.put('src:eastmoney:600000:2026-12-02',bytes,{source:'OTHER',fetchedAt:NOW,scope:'public',purpose:'research'}).reason,'ref-id-conflict');
 assert.equal(r.read('missing').reason,'ref-not-found');
 assert.equal(r.put('x',bytes,{source:'s',fetchedAt:NOW,scope:'public',purpose:'research'}).status,'ok');
});
test('I01 三层输出契约：缺证/未来证据/无假设推断一律拒答，完整输出通过',()=>{
 const good={
  facts:[{statement:'600000 2026-12-02 收盘 10.5 元',evidenceId:'ev:quote:600000:2026-12-02',knownAt:NOW-86400000}],
  computations:[{statement:'近20日均值 10.2',inputEvidenceIds:['ev:quote:600000:2026-12-02'],method:'sma:v1'}],
  inferences:[{statement:'量能配合趋势延续',assumptions:['成交量数据完整'],basedOnEvidenceIds:['ev:quote:600000:2026-12-02']}],
  unknowns:['北向席位明细未取得']
 };
 const ok=validateResearchOutput(good,{asOf:NOW});
 assert.equal(ok.status,'ok');assert.deepEqual(ok.counts,{facts:1,computations:1,inferences:1,unknowns:1});
 // 未来证据
 const future={facts:[{statement:'明日涨停',evidenceId:'ev:x',knownAt:NOW+86400000}]};
 assert.equal(validateResearchOutput(future,{asOf:NOW}).reason,'fact-from-future');
 // 缺证事实
 assert.equal(validateResearchOutput({facts:[{statement:'股价 10.5',knownAt:NOW}]},{asOf:NOW}).reason,'fact-missing-evidence');
 // 无假设推断
 assert.equal(validateResearchOutput({inferences:[{statement:'一定上涨',assumptions:[],basedOnEvidenceIds:[]}]},{asOf:NOW}).reason,'inference-missing-assumptions');
 // 计算无输入引用
 assert.equal(validateResearchOutput({computations:[{statement:'RSI=70',inputEvidenceIds:[],method:'rsi:v1'}]},{asOf:NOW}).reason,'computation-missing-inputs');
 // 缺证拒答是合法结果而非失败
 const refused=validateResearchOutput({unknowns:['关键证据未取得，无法判断']},{asOf:NOW});
 assert.equal(refused.status,'ok','unknown-only output is an honest refusal, not an error');
});
test('L01 a reference is globally unique across different content and nested provenance stays immutable',()=>{
 const r=createContentDedupRegistry(),meta={source:'s',fetchedAt:NOW,scope:'private',purpose:'research',context:{code:'000001'}};
 const first=r.put('same-ref',Buffer.from('one'),meta);assert.equal(first.status,'ok');
 assert.equal(r.put('same-ref',Buffer.from('two'),meta).reason,'ref-id-conflict');assert.equal(r.stats().contents,1);
 meta.context.code='999999';assert.equal(r.read('same-ref').meta.context.code,'000001');
 assert.throws(()=>{r.read('same-ref').meta.context.code='888888';});
 assert.equal(r.verify('same-ref',null).status,'unknown');
});
