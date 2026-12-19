// 第十六轮核心链：真实行情取数→融合→pipeline 组装。注入 fetch 夹具，
// 行情字段为 ASCII 兼容构造，不冒充真实回包验收。
import test from 'node:test';import assert from 'node:assert/strict';
import {runCoreChain,coreChainSummary} from '../public/nova/muse-core-chain.mjs';
const resp=text=>{const b=new TextEncoder().encode(text);return{ok:true,status:200,
  arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};};
const line=(code,date,time)=>`var hq_str_${code}="PF,10.00,9.90,10.10,10.20,9.80,10.09,10.10,123456,1234567.89,${'0,'.repeat(20)}${date},${time},00";`;
const base={code:'600000',market:'sh',now:Date.parse('2026-12-19T10:00:00+08:00'),
  role:'view',targetDay:'2026-12-19',isTradingDay:true,minutes:600};
test('核心链: 行情ok但业务输入缺失→不candidate且逐项列明',async()=>{
  const r=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55'))});
  assert.notEqual(r.status,'candidate');assert.equal(r.quote.price,10.1);
  assert.equal(r.singleSource,true);assert.equal(r.fresh,true);
  for(const k of['patterns','fourteen','rules36','pools','ledgerA','single-source-no-backup'])
    assert.ok(r.missingInputs.includes(k),k);
  assert.match(coreChainSummary(r),/sina-free单源/);
});
test('核心链: 旧日期行情stale不进信号',async()=>{
  const r=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-18','15:00:00'))});
  assert.equal(r.status,'stale');assert.equal(r.candidate,false);assert.equal(r.stage,'quote');
});
test('核心链: 串股回包missing不进信号',async()=>{
  const r=await runCoreChain({...base,fetchImpl:async()=>resp(line('sz000001','2026-12-19','09:59:55'))});
  assert.equal(r.status,'missing');assert.equal(r.candidate,false);
});
