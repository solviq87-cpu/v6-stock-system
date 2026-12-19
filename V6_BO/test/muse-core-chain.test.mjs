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

// 第十八轮增量：十四条件/形态接真实回包形状（夹具构造，不冒充真实回包验收）
const analyzeFixture=(code='600000',at='2026-12-19T09:50:00+08:00')=>({code,fourteenReview:{code,tradeDate:'2026-12-19',status:'available',
  items:Array.from({length:14},(_,k)=>({i:k+1,name:'条件'+(k+1),val:2,threshold:1,op:'>=',source:'analyze-evidence',at}))}});
test('derive: 十四条件真实形状转证据,异股analyze整组丢弃',()=>{
  const d=deriveCoreInputs({code:'600000',analyzePayload:analyzeFixture(),analyzeCode:'600000'});
  assert.equal(d.fourteen.length,14);assert.equal(d.fourteen[0].value,2);
  assert.ok(d.wired.some(w=>w.startsWith('fourteen:14/14')));
  const bad=deriveCoreInputs({code:'600000',analyzePayload:analyzeFixture('000001'),analyzeCode:'000001'});
  assert.equal(bad.fourteen,null);
  const sim=deriveCoreInputs({code:'600000',analyzePayload:{...analyzeFixture(),simulated:true},analyzeCode:'600000'});
  assert.equal(sim.fourteen,null);
});
test('derive: 形态命中接通但无时点数值不冒充hit,无命中不造miss',()=>{
  const d=deriveCoreInputs({code:'600000',matchesPayload:{rows:[{code:'600000',pattern:'箱体突破',reason:'放量突破箱体上沿'}]}});
  assert.equal(d.patterns.length,1);assert.equal(d.patterns[0].value,undefined);
  assert.ok(d.wired.some(w=>w.includes('未判')));
  const none=deriveCoreInputs({code:'600000',matchesPayload:{rows:[]}});
  assert.equal(none.patterns,null);assert.ok(none.skipped.includes('patterns:no-hit-record-not-miss'));
});
test('核心链: 接fourteen后missingInputs无fourteen,evidence十四hit形态unknown',async()=>{
  const d=deriveCoreInputs({code:'600000',analyzePayload:analyzeFixture(),analyzeCode:'600000',
    matchesPayload:{rows:[{code:'600000',pattern:'箱体突破',reason:'放量突破'}]}});
  const r=await runCoreChain({...base,fourteen:d.fourteen,patterns:d.patterns,wired:d.wired,
    fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55'))});
  assert.ok(!r.missingInputs.includes('fourteen'));assert.ok(!r.missingInputs.includes('patterns'));
  assert.ok(r.missingInputs.includes('rules36'));
  assert.equal(r.stages.evidence.detail.fourteen.combined,'hit');
  assert.equal(r.stages.evidence.detail.patterns.combined,'unknown');
  assert.notEqual(r.status,'candidate');
});
test('derive增量红方: pattern空白变体去重,日期only时点不判',()=>{
  const d=deriveCoreInputs({code:'600000',matchesPayload:{rows:[
    {code:'600000',pattern:'箱体突破',reason:'a'},{code:'600000',pattern:' 箱体突破 ',reason:'b'},
    {code:'600000',pattern:'  ',reason:'c'}]}});
  assert.equal(d.patterns.length,1);
  const items=Array.from({length:14},(_,k)=>({i:k+1,val:2,threshold:1,op:'>=',source:'ev',at:'2026-12-19'}));
  const f=deriveCoreInputs({code:'600000',analyzeCode:'600000',
    analyzePayload:{code:'600000',fourteenReview:{code:'600000',tradeDate:'2026-12-19',status:'available',items}}});
  assert.equal(f.fourteen[0].time,null);
});

// 第十九轮增量：rules36/双账/雷达接真实回包形状（夹具构造，不冒充真实回包验收）
const s36Fixture=(statuses)=>({catalog:{strategies:[]},result:{code:'600000',tradeDate:'2026-12-19',
  asOf:'2026-12-19T09:50:00+08:00',evaluations:statuses.map((s,k)=>({id:'S'+(k+1),name:'规则'+(k+1),status:s,
  checks:[{field:'x',op:'>=',threshold:1,value:s==='not_matched'?0:2}]}))}});
test('derive: rules36研究候选不判hit,not_matched复算判miss,异股丢弃',()=>{
  const d=deriveCoreInputs({code:'600000',strategy36Code:'600000',strategy36Date:'2026-12-19',
    strategy36Payload:s36Fixture(['research_candidate','not_matched','insufficient_data','disabled'])});
  assert.equal(d.rules36.length,4);
  assert.equal(d.rules36[0].value,null); // 研究候选全过也不冒充正式hit
  assert.equal(d.rules36[1].value,0);assert.equal(d.rules36[1].threshold,1);
  assert.equal(d.rules36[2].value,null);assert.equal(d.rules36[3].value,null);
  assert.ok(d.wired.some(w=>w.startsWith('rules36:1研究候选/1未命中')));
  const bad=deriveCoreInputs({code:'600000',strategy36Code:'000001',strategy36Payload:s36Fixture(['not_matched'])});
  assert.equal(bad.rules36,null);
  // status与checks矛盾(not_matched但全过)不判miss
  const contra=s36Fixture(['not_matched']);contra.result.evaluations[0].checks[0].value=5;
  const c=deriveCoreInputs({code:'600000',strategy36Code:'600000',strategy36Date:'2026-12-19',strategy36Payload:contra});
  assert.equal(c.rules36[0].value,null);
});
const paperFixture=(rev=3)=>{const ce={status:'reconciled',accountId:'pool',day:'2026-12-19',
  checkedAt:1766000000000,revision:rev,fingerprint:'a'.repeat(64),canTrade:false};
  const acct=()=>({name:'A',accountId:'pool',equity:100,marketValue:95,initial:100,
    accounting:{status:'reconciled',availableCash:5,reservedCash:0,cash:5,
      positions:[{code:'600000',shares:100,cost:0.95}],cashEvidence:{...ce}}});
  return [{paper:{pool:acct(),pre:null}},{paper:{pool:acct(),pre:null}}];};
test('derive: 双账ready才接且两侧独立,account不造verified,冲突不接',()=>{
  const [p,l]=paperFixture();
  const d=deriveCoreInputs({code:'600000',paperPayload:p,ledgerPayload:l});
  assert.equal(d.ledgerA.accountId,'pool');assert.equal(d.ledgerB.revision,3);
  assert.equal(d.ledgerA.date,'2026-12-19');assert.equal(d.positions.length,1);
  assert.equal(d.positions[0].accountId,'pool');
  assert.equal(d.account.verified,undefined);
  assert.ok(d.wired.some(w=>w.startsWith('ledger:pool双账')));
  const [p2,l2]=paperFixture();l2.paper.pool.accounting.cashEvidence.revision=4;
  const bad=deriveCoreInputs({code:'600000',paperPayload:p2,ledgerPayload:l2});
  assert.equal(bad.ledgerA,null);assert.equal(bad.account,null);
  assert.ok(bad.skipped.some(s=>s.startsWith('ledger:not-ready')));
});
test('derive: 雷达仅本股带时点事件,无本股不冒充ok',()=>{
  const d=deriveCoreInputs({code:'600000',statePayload:{opportunityRadar:{items:[
    {code:'600000',type:'放量',at:'2026-12-19T09:59:50+08:00'},
    {code:'000001',type:'放量',at:'2026-12-19T09:59:50+08:00'},
    {code:'600000',type:'无时点'},
    {code:'600000',type:'日期only',at:'2026-12-19'}]}}});
  assert.equal(d.radar.length,1);assert.equal(d.radar[0].type,'放量');
  const none=deriveCoreInputs({code:'600000',statePayload:{opportunityRadar:{items:[]}}});
  assert.equal(none.radar,null);
  assert.ok(none.skipped.includes('radar:no-own-timed-event-not-ok'));
});
test('核心链: 接rules36/双账/雷达后missingInputs对应项消除且不candidate',async()=>{
  const [p,l]=paperFixture();
  const d=deriveCoreInputs({code:'600000',strategy36Code:'600000',strategy36Date:'2026-12-19',
    strategy36Payload:s36Fixture(Array(36).fill('research_candidate')),
    paperPayload:p,ledgerPayload:l,
    statePayload:{opportunityRadar:{items:[{code:'600000',type:'放量',at:'2026-12-19T09:59:55+08:00'}]}}});
  const r=await runCoreChain({...base,rules36:d.rules36,ledgerA:d.ledgerA,ledgerB:d.ledgerB,
    positions:d.positions,account:d.account,radar:d.radar,wired:d.wired,
    fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55'))});
  for(const k of['rules36','ledgerA','ledgerB','positions','account','radar'])
    assert.ok(!r.missingInputs.includes(k),k);
  assert.equal(r.stages.evidence.detail.rules36.combined,'unknown'); // 研究候选不判hit
  assert.notEqual(r.status,'candidate');
});
test('derive增量红方: rules36重复id不判miss,雷达秒级epoch不猜,持仓串户不接双账',()=>{
  const dup=s36Fixture(['not_matched','not_matched']);
  dup.result.evaluations[1].id=dup.result.evaluations[0].id;
  const d=deriveCoreInputs({code:'600000',strategy36Code:'600000',strategy36Date:'2026-12-19',strategy36Payload:dup});
  assert.ok(d.rules36.every(x=>x.value===null));
  const r=deriveCoreInputs({code:'600000',statePayload:{opportunityRadar:{items:[
    {code:'600000',type:'放量',at:1766000000}]}}});
  assert.equal(r.radar,null);
  const [p,l]=paperFixture();
  p.paper.pool.accounting.positions=[{code:'600000',shares:100,cost:0.95,accountId:'other'}];
  l.paper.pool.accounting.positions=[{code:'600000',shares:100,cost:0.95,accountId:'other'}];
  const bad=deriveCoreInputs({code:'600000',paperPayload:p,ledgerPayload:l});
  assert.equal(bad.ledgerA,null);
  assert.ok(bad.skipped.includes('ledger:position-account-cross'));
});
