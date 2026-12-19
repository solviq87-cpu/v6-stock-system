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

// 第十七轮增量：真实回包组装（池+K线），不造十四/36
import {deriveCoreInputs} from '../public/nova/muse-core-chain.mjs';
test('derive: ready/empty池纳入,missing/simulated跳过,行日期来源标注',()=>{
  const d=deriveCoreInputs({code:'600000',poolsView:[
    {pool:'系统精选',state:'ready',tradeDate:'2026-12-19',rows:[{code:'600000'}]},
    {pool:'量化发现',state:'empty',tradeDate:'2026-12-19',rows:[]},
    {pool:'竞价引力',state:'missing',rows:null},
    {pool:'盘中动量',state:'simulated',rows:[{code:'600000',date:'2026-12-19'}]}],
    klineRows:[{date:'2026-12-18',open:10,high:10.2,low:9.9,close:10.1,volume:100}],klineCode:'600000',klinePeriod:'day'});
  assert.deepEqual(Object.keys(d.pools),['系统精选','量化发现']);
  assert.equal(d.pools['系统精选'].rows[0].date,null);assert.equal(d.pools['系统精选'].rows[0].poolTradeDate,'2026-12-19');
  assert.equal(d.bars.length,1);assert.equal(d.bars[0].code,'600000');
  assert.ok(d.wired.some(w=>w.startsWith('pools:2池')));assert.ok(d.wired.some(w=>w.startsWith('bars:1根')));
});
test('derive: 异股K线整组丢弃,无可用池pools=null不计0',()=>{
  const d=deriveCoreInputs({code:'600000',poolsView:[{pool:'系统精选',state:'missing',rows:null}],
    klineRows:[{date:'2026-12-18',open:10,high:10.2,low:9.9,close:10.1}],klineCode:'000001'});
  assert.equal(d.pools,null);assert.equal(d.bars,null);
  assert.ok(d.skipped.includes('bars:code-mismatch-or-unqueried'));
});
test('核心链: 接pools+bars后missingInputs不再含pools/bars,十四36仍缺失',async()=>{
  const d=deriveCoreInputs({code:'600000',poolsView:[
    {pool:'系统精选',state:'ready',tradeDate:'2026-12-19',rows:[{code:'600000',date:'2026-12-19'}]}],
    klineRows:[{date:'2026-12-18',open:10,high:10.2,low:9.9,close:10.1,volume:100}],klineCode:'600000',klinePeriod:'day'});
  const r=await runCoreChain({...base,pools:d.pools,bars:d.bars,wired:d.wired,
    fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55'))});
  assert.ok(!r.missingInputs.includes('pools'));assert.ok(!r.missingInputs.includes('bars'));
  assert.ok(r.missingInputs.includes('fourteen'));assert.ok(r.missingInputs.includes('rules36'));
  assert.notEqual(r.status,'candidate');assert.match(r.summary,/已接:pools:1池/);
  assert.equal(r.stages.pool.detail.inPool,true);
});

test('derive: 周线不冒充日线bars',()=>{
  const d=deriveCoreInputs({code:'600000',poolsView:[],
    klineRows:[{date:'2026-12-14',open:10,high:10.2,low:9.9,close:10.1}],klineCode:'600000',klinePeriod:'week'});
  assert.equal(d.bars,null);assert.ok(d.skipped.includes('bars:period-week-not-daily'));
});
