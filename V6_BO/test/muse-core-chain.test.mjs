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
    klineRows:[{date:'2026-12-18',open:10,high:10.2,low:9.9,close:10.1,volume:100}],klineCode:'600000',klinePeriod:'day',tradeDay:'2026-12-18'});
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
    klineRows:[{date:'2026-12-18',open:10,high:10.2,low:9.9,close:10.1,volume:100}],klineCode:'600000',klinePeriod:'day',tradeDay:'2026-12-18'});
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
  // batch51: name全缺为结构缺陷,复算门禁整组不接(原期望已收紧)
  assert.equal(f.fourteen,null);
  assert.ok(f.skipped.some(s=>s.startsWith('fourteen:recheck-structural')));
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

// 第二十轮增量：通知/复盘/申报账户接真实回包形状（夹具构造，不冒充真实回包验收）
const pushFixture=(rows)=>({log:rows,count:rows.length,shown:rows.length,sentToday:rows.length,result:'ok'});
test('derive: push-log仅本股最新带时点回执,受理不等于实收,查看角色不接',()=>{
  const d=deriveCoreInputs({code:'600000',role:'edit',today:'2026-12-19',pushLogPayload:pushFixture([
    {id:'1',code:'600000',ts:'2026-12-19T09:00:00+08:00',channel:'feishu',status:'confirmed'},
    {id:'2',code:'600000',ts:'2026-12-19T09:30:00+08:00',channel:'feishu',status:'accepted'},
    {id:'3',code:'000001',ts:'2026-12-19T09:40:00+08:00',channel:'feishu',status:'confirmed'},
    {id:'4',code:'600000',channel:'feishu',status:'confirmed'}])});
  assert.equal(d.notify.state,'accepted'); // 最新本股回执为准,异股/无时点不算
  const v=deriveCoreInputs({code:'600000',role:'view',pushLogPayload:pushFixture([
    {id:'1',code:'600000',ts:'2026-12-19T09:00:00+08:00',status:'confirmed'}])});
  assert.equal(v.notify,null);
  assert.ok(v.skipped.includes('notify:push-log-edit-role-required'));
  const none=deriveCoreInputs({code:'600000',role:'edit',today:'2026-12-19',pushLogPayload:pushFixture([
    {id:'1',code:'000001',ts:'2026-12-19T09:00:00+08:00',status:'confirmed'}])});
  assert.equal(none.notify,null);
});
test('derive: pick-review须freezeHash+已观察窗作证据,无hash/未到期不接',()=>{
  const mk=(row)=>({result:{day:'2026-12-12',status:'ready',asOf:'2026-12-19T09:00:00+08:00',rows:[row]}});
  const d=deriveCoreInputs({code:'600000',role:'edit',pickReviewPayload:mk(
    {code:'600000',freezeHash:'abc123',price:10,windows:[
      {days:1,status:'observed',change:1.5},{days:5,status:'observed',change:-2},
      {days:20,status:'notDue'}]})});
  assert.equal(d.reviewEvidence.window,5);assert.equal(d.reviewEvidence.returnPct,-2);
  assert.equal(d.reviewEvidence.signalDate,'2026-12-12');
  const noHash=deriveCoreInputs({code:'600000',role:'edit',pickReviewPayload:mk(
    {code:'600000',price:10,windows:[{days:5,status:'observed',change:3}]})});
  assert.equal(noHash.reviewEvidence,null);
  assert.ok(noHash.skipped.includes('review:no-freezeHash-not-linked'));
  const notDue=deriveCoreInputs({code:'600000',role:'edit',pickReviewPayload:mk(
    {code:'600000',freezeHash:'abc123',windows:[{days:20,status:'notDue'}]})});
  assert.equal(notDue.reviewEvidence,null);
});
test('derive: holdings申报账户与双账分开,未核验不判可交易,不替代paper account',()=>{
  const d=deriveCoreInputs({code:'600000',role:'edit',holdingsPayload:{
    items:[{code:'600000',qty:100,price:10.1,profit:5},{code:'000001',qty:200}],
    valuationStatus:'ok',summary:{capital:10000},cfg:{},brokerVerified:false,canTrade:true}});
  assert.equal(d.declaredAccount.held,true);
  assert.equal(d.declaredAccount.brokerVerified,false);
  assert.equal(d.declaredAccount.canTrade,false); // 未核验时canTrade自报不算
  assert.equal(d.account,null); // 不替代模拟双账账户
  const v=deriveCoreInputs({code:'600000',role:'view',holdingsPayload:{items:[]}});
  assert.equal(v.declaredAccount,null);
});
test('核心链: 接notify/review/declared后missingInputs对应项消除,accepted判unknown不candidate',async()=>{
  const d=deriveCoreInputs({code:'600000',role:'edit',today:'2026-12-19',
    pushLogPayload:pushFixture([{id:'1',code:'600000',ts:'2026-12-19T09:59:00+08:00',channel:'feishu',status:'accepted'}]),
    pickReviewPayload:{result:{day:'2026-12-12',status:'ready',rows:[
      {code:'600000',freezeHash:'abc123',windows:[{days:5,status:'observed',change:2}]}]}},
    holdingsPayload:{items:[{code:'600000',qty:100}],valuationStatus:'ok',summary:{},cfg:{},brokerVerified:false}});
  const r=await runCoreChain({...base,role:'edit',notify:d.notify,reviewEvidence:d.reviewEvidence,
    declaredAccount:d.declaredAccount,wired:d.wired,
    fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55'))});
  for(const k of['notify','reviewEvidence','declaredAccount'])
    assert.ok(!r.missingInputs.includes(k),k);
  assert.equal(r.stages.notify.status,'unknown'); // 受理不等于实收
  assert.equal(r.stages.review.detail.evidence.complete,true);
  assert.notEqual(r.status,'candidate');
});
test('derive增量红方: 旧回执/秒级ts/同刻冲突/空白hash/窗口矛盾/申报串户mock不接',()=>{
  const stale=deriveCoreInputs({code:'600000',role:'edit',today:'2026-12-19',pushLogPayload:pushFixture([
    {id:'1',code:'600000',ts:'2026-12-18T09:00:00+08:00',status:'confirmed'}])});
  assert.equal(stale.notify,null);
  assert.ok(stale.skipped.includes('notify:stale-receipt-not-today'));
  const sec=deriveCoreInputs({code:'600000',role:'edit',today:'2026-12-19',pushLogPayload:pushFixture([
    {id:'1',code:'600000',ts:1766100000,status:'confirmed'}])});
  assert.equal(sec.notify,null); // 秒级epoch不猜单位
  const conflict=deriveCoreInputs({code:'600000',role:'edit',today:'2026-12-19',pushLogPayload:pushFixture([
    {id:'1',code:'600000',ts:'2026-12-19T09:00:00+08:00',status:'confirmed'},
    {id:'2',code:'600000',ts:Date.parse('2026-12-19T09:00:00+08:00'),status:'rejected'}])});
  assert.equal(conflict.notify.state,'unknown');assert.equal(conflict.notify.conflict,true);
  const blank=deriveCoreInputs({code:'600000',role:'edit',today:'2026-12-19',pickReviewPayload:
    {result:{day:'2026-12-12',status:'ready',rows:[{code:'600000',freezeHash:' ',
      windows:[{days:5,status:'observed',change:1}]}]}}});
  assert.equal(blank.reviewEvidence,null);
  const winConflict=deriveCoreInputs({code:'600000',role:'edit',today:'2026-12-19',pickReviewPayload:
    {result:{day:'2026-12-12',status:'ready',rows:[{code:'600000',freezeHash:'abc',
      windows:[{days:5,status:'observed',change:1},{window:'T+5',status:'observed',change:0}]}]}}});
  assert.equal(winConflict.reviewEvidence,null);
  assert.ok(winConflict.skipped.includes('review:window-conflict-same-days'));
  const cross=deriveCoreInputs({code:'600000',role:'edit',holdingsPayload:{
    items:[{code:'600000',qty:1,accountId:'u2'}],account:'u1',valuationStatus:'ok',
    summary:{},cfg:{},brokerVerified:true,canTrade:true}});
  assert.equal(cross.declaredAccount,null);
  const mock=deriveCoreInputs({code:'600000',role:'edit',holdingsPayload:{
    items:[{code:'600000',qty:1}],valuationStatus:'ok',summary:{},cfg:{},
    brokerVerified:true,canTrade:true,source:'mock'}});
  assert.equal(mock.declaredAccount,null);
});

// 第二十一轮增量：自动学习/风控阈值/腾讯第二源（夹具构造，不冒充真实回包验收）
import {parseTencentQuote,crossCheckQuotes} from '../public/nova/muse-quote-backup.mjs';
const tencentLine=(key='sh600000',code='600000',price='10.10',ts='20261219095955')=>{
  const p=Array(35).fill('0');p[0]='1';p[1]='PF';p[2]=code;p[3]=price;p[4]='9.90';p[5]='10.00';p[30]=ts;p[33]='10.20';p[34]='9.80';
  return `v_${key}="${p.join('~')}";`;};
test('derive: 学习成功只到reviewed不冒充learned,缺因子pending,查看角色不接',()=>{
  const ok=deriveCoreInputs({code:'600000',role:'edit',learnPayload:{status:'ok',success:true,rows:[{enabled:true}]}});
  assert.equal(ok.learning.learningState,'reviewed');assert.equal(ok.learning.success,true);
  const bad=deriveCoreInputs({code:'600000',role:'edit',learnPayload:{status:'ok',success:true,rows:[{missingFactors:['x']}]}});
  assert.equal(bad.learning.learningState,'pending');assert.equal(bad.learning.missingFactor,1);
  const view=deriveCoreInputs({code:'600000',role:'view',learnPayload:{status:'ok',success:true,rows:[]}});
  assert.equal(view.learning,null);assert.ok(view.skipped.includes('learning:learn-status-edit-role-required'));
});
test('derive: 风控阈值只认数值0-100,字符串百分比不猜',()=>{
  const d=deriveCoreInputs({code:'600000',role:'edit',holdingsPayload:{items:[],cfg:{maxPosPct:30,stopPct:8,reducePct:'15'}}});
  assert.equal(d.riskLimits.maxConcentrationPct,30);assert.equal(d.riskLimits.drawdownThresholdPct,8);
  assert.equal(d.riskLimits.reducePct,null);
  const s=deriveCoreInputs({code:'600000',role:'edit',holdingsPayload:{items:[],cfg:{maxPosPct:'30',stopPct:150}}});
  assert.equal(s.riskLimits,null);assert.ok(s.skipped.includes('riskLimits:cfg-values-not-numeric'));
});
test('腾讯第二源: 解析/串股/旧日期/价差冲突如实',()=>{
  const q=parseTencentQuote(tencentLine(),'sh600000','2026-12-19');
  assert.equal(q.status,'ok');assert.equal(q.price,10.1);assert.equal(q.date,'2026-12-19');
  assert.equal(parseTencentQuote(tencentLine('sz000001','000001'),'sh600000','2026-12-19').status,'missing');
  assert.equal(parseTencentQuote(tencentLine('sh600000','600000','10.10','20261218161449'),'sh600000','2026-12-19').status,'stale');
  assert.equal(crossCheckQuotes({status:'ok',code:'600000',price:10.1,date:'2026-12-19'},q).verified,true);
  const conflict=parseTencentQuote(tencentLine('sh600000','600000','10.20'),'sh600000','2026-12-19'); // 价差约1%且在高低内
  assert.equal(crossCheckQuotes({status:'ok',code:'600000',price:10.1,date:'2026-12-19'},conflict).state,'price-conflict');
});
test('核心链: 双源一致singleSource=false且missing无single-source,备份失败如实单源',async()=>{
  const r=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55')),
    backupFetchImpl:async()=>resp(tencentLine())});
  assert.equal(r.crossCheck.verified,true);assert.equal(r.singleSource,false);
  assert.ok(!r.missingInputs.includes('single-source-no-backup'));assert.match(r.summary,/双源一致/);
  const r2=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55')),
    backupFetchImpl:async()=>{throw new Error('down');}});
  assert.equal(r2.singleSource,true);assert.ok(r2.missingInputs.includes('single-source-no-backup'));
});
test('核心链红方: 主源stale备份当日ok故障切换,标failover单源不冒充双源',async()=>{
  const r=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-18','15:00:00')),
    backupFetchImpl:async()=>resp(tencentLine())});
  assert.equal(r.quote.source,'tencent-free-failover');assert.equal(r.crossCheck.state,'backup-only-failover');
  assert.equal(r.singleSource,true);assert.ok(r.missingInputs.includes('single-source-no-backup'));
  assert.notEqual(r.status,'candidate');
});

// 第二十二轮增量：五档盘口（腾讯同刻字段，夹具构造）
const tencentBookLine=()=>{const p=Array(35).fill('0');p[0]='1';p[1]='PF';p[2]='600000';p[3]='10.10';p[4]='9.90';p[5]='10.00';
  [10.09,10.08,10.07,10.06,10.05].forEach((v,i)=>{p[9+i*2]=String(v);p[10+i*2]=String(100+i);});
  [10.11,10.12,10.13,10.14,10.15].forEach((v,i)=>{p[19+i*2]=String(v);p[20+i*2]=String(200+i);});
  p[30]='20261219095955';p[33]='10.20';p[34]='9.80';return `v_sh600000="${p.join('~')}";`;};
test('盘口: 五档解析同刻,任一档畸形整组null不静默过滤',()=>{
  const q=parseTencentQuote(tencentBookLine(),'sh600000','2026-12-19');
  assert.equal(q.book.bids.length,5);assert.equal(q.book.asks[0].price,10.11);
  assert.equal(q.book.at,q.at);assert.equal(q.book.code,'600000');
  const bad=parseTencentQuote(tencentBookLine().replace('10.07',''),'sh600000','2026-12-19');
  assert.equal(bad.book,null);
  const zeroVol=parseTencentQuote(tencentBookLine().replace('~100~','~0~'),'sh600000','2026-12-19');
  assert.equal(zeroVol.book.bids[0].vol,0); // 零量保留,由pipeline过滤判
});
test('核心链: 盘口进pipeline且wired标注,无盘口missing如实',async()=>{
  const r=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55')),
    backupFetchImpl:async()=>resp(tencentBookLine())});
  assert.equal(r.book.bids.length,5);assert.ok(!r.missingInputs.includes('book'));
  assert.match(r.summary,/五档盘口/);
  assert.ok(r.stages.market.detail.book.value!=null); // orderBook真判定
  const r2=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55')),
    backupFetchImpl:async()=>resp(tencentLine())});
  assert.equal(r2.book,null);assert.ok(r2.missingInputs.includes('book'));
});

// 第二十三轮增量：腾讯分时 series（夹具构造，真实回包隔离实测见凭据）
import {parseTencentMinute} from '../public/nova/muse-minute-series.mjs';
const minutePayload=(date='20261219',rows=['0959 10.00 1000 1000000.00','1000 10.10 2000 2010000.00'],qtCode='600000')=>
  ({code:0,data:{sh600000:{data:{date,data:rows},qt:{sh600000:['1','PF',qtCode,'10.10']}}}});
const jsonResp=obj=>({ok:true,status:200,json:async()=>obj});
test('分时: 解析点位时刻上海时区,串股/畸形/旧日期整组如实',()=>{
  const r=parseTencentMinute(minutePayload(),'sh600000','2026-12-19');
  assert.equal(r.status,'ok');assert.equal(r.points.length,2);
  assert.equal(r.points[1].at,Date.parse('2026-12-19T10:00:00+08:00'));
  assert.equal(parseTencentMinute(minutePayload('20261219',undefined,'000001'),'sh600000','2026-12-19').status,'invalid');
  assert.equal(parseTencentMinute(minutePayload('20261219',['0959 10.00 1000 1','1000 bad 2000 2']),'sh600000','2026-12-19').status,'invalid');
  assert.equal(parseTencentMinute(minutePayload('20261218'),'sh600000','2026-12-19').status,'stale');
  assert.equal(parseTencentMinute(minutePayload('20261219',['1000 10.10 2000 2','0959 10.00 1000 1']),'sh600000','2026-12-19').status,'invalid');
  assert.equal(parseTencentMinute(minutePayload(),'sh600000','2026-1219').status,'invalid'); // 红方:畸形分隔不归一
  assert.equal(parseTencentMinute(minutePayload('00991219'),'sh600000','00991219').status,'invalid'); // 红方:低年份域外
});
test('核心链: 分时接series涨速真判定,快照末点追加不造未来',async()=>{
  const r=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55')),
    seriesFetchImpl:async()=>jsonResp(minutePayload('20261219',['0958 10.00 1000 1000000.00','0959 10.05 2000 2005000.00']))});
  assert.ok(!r.missingInputs.includes('series'));assert.match(r.summary,/分时2点/);
  assert.equal(r.series.length,3); // 2分钟点+快照末点09:59:55
  assert.ok(r.stages.market.detail.speed.value!=null); // calcSpeed真判定
  const r2=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55')),
    seriesFetchImpl:async()=>jsonResp(minutePayload('20261218'))});
  assert.ok(r2.missingInputs.includes('series'));assert.equal(r2.series,null);
});

// 第二十四轮增量：原生指标（换手/量比/振幅/涨跌停/市值，腾讯同刻字段）
import {fetchTencentQuote} from '../public/nova/muse-quote-backup.mjs';
const tencentMetricsLine=()=>{const p=Array(88).fill('');p[0]='1';p[1]='PF';p[2]='600000';
  p[3]='10.10';p[4]='9.90';p[5]='10.00';p[6]='100000';p[30]='20261219095955';
  p[33]='10.20';p[34]='9.80';p[37]='10100';p[38]='1.00';p[43]='4.04';
  p[44]='1010.00';p[45]='2020.00';p[47]='10.89';p[48]='8.91';p[49]='1.25';
  p[72]='1000000000';return `v_sh600000="${p.join('~')}";`;};
test('指标: 原生字段解析+换手振幅复算,畸形逐字段null不填零',()=>{
  const q=parseTencentQuote(tencentMetricsLine(),'sh600000','2026-12-19');
  assert.equal(q.metrics.turnoverPct,1);assert.equal(q.metrics.volumeRatio,1.25);
  assert.equal(q.metrics.limitUp,10.89);assert.equal(q.metrics.kind,'native');
  assert.equal(q.metrics.checks.turnoverOk,true); // 100000手/10亿股=1%
  assert.equal(q.metrics.checks.amplitudeOk,true); // 0.4/9.9=4.04%
  const bad=parseTencentQuote(tencentMetricsLine().replace('~1.25~','~~'),'sh600000','2026-12-19');
  assert.equal(bad.metrics.volumeRatio,null);assert.equal(bad.metrics.turnoverPct,1);
  const lie=parseTencentQuote(tencentMetricsLine().replace('~1.00~','~9.99~'),'sh600000','2026-12-19');
  assert.equal(lie.metrics.checks.turnoverOk,false); // 复算不一致如实,不改值
  assert.equal(lie.metrics.turnoverPct,9.99);
});
test('核心链: 指标进链wired标注,无备份missing如实,stale取数不误报invalid',async()=>{
  const r=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55')),
    backupFetchImpl:async()=>resp(tencentMetricsLine())});
  assert.equal(r.metrics.turnoverPct,1);assert.ok(!r.missingInputs.includes('metrics'));
  assert.match(r.summary,/换手1%/);
  const r2=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55'))});
  assert.equal(r2.metrics,null);assert.ok(r2.missingInputs.includes('metrics'));
  const stale=await fetchTencentQuote('sh600000',{fetchImpl:async()=>resp(tencentMetricsLine()),expectedDate:'2026-12-20'});
  assert.equal(stale.status,'stale');assert.equal(stale.metrics.turnoverPct,1);
});
test('指标红方: 涨跌停相等整组null,仅振幅在场也算指标接通',async()=>{
  const eq=parseTencentQuote(tencentMetricsLine().replace('~8.91~','~10.89~'),'sh600000','2026-12-19');
  assert.equal(eq.metrics.limitUp,null);assert.equal(eq.metrics.limitDown,null);
  const ampOnly=tencentMetricsLine().replace('~1.00~','~~').replace('~1.25~','~~');
  const r=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55')),
    backupFetchImpl:async()=>resp(ampOnly)});
  assert.equal(r.metrics.turnoverPct,null);assert.ok(!r.missingInputs.includes('metrics'));
});

// 第二十五轮：主力资金新浪原生
import {parseSinaFundFlow,fetchSinaFundFlow} from '../public/nova/muse-fund-flow.mjs';
const ffRow=(d,trade,net,ratio)=>({opendate:d,trade,netamount:net,ratioamount:ratio,r0_net:'42711126.0000',r0_ratio:'0.08263452'});
test('fundFlow: 真实形状解析+成交额复算',()=>{
  const t=JSON.stringify([ffRow('2026-12-18','10.4100','25520048.0000','0.0493744'),ffRow('2026-12-17','10.5600','4028643.6900','0.00677212')]);
  const r=parseSinaFundFlow(t,{code:'600000',expectedDate:'2026-12-18',expectedClose:10.41,expectedAmountYuan:516870000});
  assert.equal(r.status,'ok');assert.equal(r.netAmountYuan,25520048);assert.equal(r.checks.amountOk,true);assert.equal(r.checks.closeOk,true);
});
test('fundFlow: 串股收盘价不一致invalid/旧日期stale/符号矛盾invalid',()=>{
  const t=JSON.stringify([ffRow('2026-12-18','10.4100','25520048.0000','0.0493744')]);
  assert.equal(parseSinaFundFlow(t,{code:'600000',expectedDate:'2026-12-18',expectedClose:20}).status,'invalid');
  assert.equal(parseSinaFundFlow(t,{code:'600000',expectedDate:'2026-12-19',expectedClose:10.41}).status,'stale');
  const bad=JSON.stringify([ffRow('2026-12-18','10.4100','-25520048.0000','0.0493744')]);
  assert.equal(parseSinaFundFlow(bad,{code:'600000',expectedDate:'2026-12-18',expectedClose:10.41}).status,'invalid');
});
test('fundFlow: 无注入missing不假执行,核心链接入wired',async()=>{
  assert.equal((await fetchSinaFundFlow('sh600000',{expectedDate:'2026-12-19'})).status,'missing');
  const ff=async()=>({ok:true,text:async()=>JSON.stringify([ffRow('2026-12-19','10.1000','1000000.0000','0.0100000')])});
  const r=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55')),fundFetchImpl:ff});
  assert.equal(r.fundFlow.status,'ok');assert.ok(r.wired.some(w=>w.startsWith('fundFlow:主力净1000000元')));
  assert.ok(!r.missingInputs.includes('fundFlow'));
  assert.equal(r.stages.market.detail.fundNative.netAmountYuan,1000000);
});
test('fundFlow: 成交额复算不一致invalid不报ok',()=>{
  const t=JSON.stringify([ffRow('2026-12-18','10.4100','25520048.0000','0.0493744')]);
  assert.equal(parseSinaFundFlow(t,{code:'600000',expectedDate:'2026-12-18',expectedClose:10.41,expectedAmountYuan:100000000}).status,'invalid');
});

// 第二十六轮：板块异动新浪行业原生
import {parseSinaIndustryBoards,fetchSinaIndustryBoards} from '../public/nova/muse-sector-board.mjs';
const boardText=(pcts)=>{const o={};pcts.forEach((p,i)=>{const ch=(10*p/(100+p)).toFixed(6);
  o['new_b'+i]=`new_b${i},Board${i},${20+i},10,${ch},${p},1000000,10000000,sh60000${i%10},${p},10,${ch},Leader${i}`;});
  return `var S_Finance_bankuai_sinaindustry = ${JSON.stringify(o)};`;};
test('sector: 真实形状解析+涨跌幅复算+涨跌家数',()=>{
  const r=parseSinaIndustryBoards(boardText([1.61,-2.33,0,0.5,-0.5,1,-1,2,-2,0.1,-0.1,3]));
  assert.equal(r.status,'ok');assert.equal(r.boardCount,12);
  assert.equal(r.up,6);assert.equal(r.down,5);assert.equal(r.flat,1);
  assert.equal(r.top.changePct,3);assert.equal(r.bottom.changePct,-2.33);
  assert.equal(r.date,null);assert.equal(r.kind,'native');
});
test('sector: 复算不一致/key不一致/行数不足整组不报ok',()=>{
  const lie=boardText([1,2,3,4,5,6,7,8,9,10,11,12]).replace(',3,1000000',',9,1000000');
  assert.equal(parseSinaIndustryBoards(lie).status,'invalid');
  const keyBad=boardText([1,2,3,4,5,6,7,8,9,10,11,12]).replace('"new_b0":"new_b0','"new_b0":"new_xx');
  assert.equal(parseSinaIndustryBoards(keyBad).status,'invalid');
  assert.equal(parseSinaIndustryBoards(boardText([1,2,3])).status,'missing');
  assert.equal(parseSinaIndustryBoards('').status,'missing');
});
test('sector: 无注入missing不假执行,核心链接入wired且pipeline证据无时点',async()=>{
  assert.equal((await fetchSinaIndustryBoards({})).status,'missing');
  const sf=async()=>resp(boardText([1.61,-2.33,0,0.5,-0.5,1,-1,2,-2,0.1,-0.1,3]));
  const r=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55')),sectorFetchImpl:sf});
  assert.equal(r.sector.status,'ok');assert.ok(!r.missingInputs.includes('sector'));
  assert.ok(r.wired.some(w=>w.startsWith('sector:行业12')));
  assert.equal(r.stages.market.detail.sectorNative.boardCount,12);
  assert.equal(r.stages.market.detail.sectorNative.date,null);
  const r2=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55'))});
  assert.ok(r2.missingInputs.includes('sector'));
});
test('sector红方: 超大回包/家数不一致隔离,无时点记degraded不升级',async()=>{
  const big=async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(1048577)});
  assert.equal((await fetchSinaIndustryBoards({fetchImpl:big})).status,'invalid');
  const sf=async()=>resp(boardText([1.61,-2.33,0,0.5,-0.5,1,-1,2,-2,0.1,-0.1,3]));
  const r=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55')),sectorFetchImpl:sf});
  assert.ok(r.stages.market.reasons.some(x=>x.startsWith('sector-undated')));
  assert.notEqual(r.status,'candidate');
});

test('fundFlow口径: vendor-calculated/r1派生/raw保留/分页URL',async()=>{
  const row={opendate:'2026-12-18',trade:'10.4100',changeratio:'-0.00951475',turnover:'14.8552',netamount:'25520048.0000',ratioamount:'0.0493744',r0_net:'42711126.0000',r0_ratio:'0.08263452',r0x_ratio:'96.5683',cnt_r0x_ratio:'2',cate_ra:'0.10641',cate_na:'2953513178.3900'};
  const r=parseSinaFundFlow(JSON.stringify([row]),{code:'600000',expectedDate:'2026-12-18',expectedClose:10.41,expectedAmountYuan:516870000});
  assert.equal(r.kind,'vendor-calculated');assert.equal(r.timePrecision,'date');
  assert.equal(r.r1NetYuan,25520048-42711126);assert.equal(r.r1Kind,'calculated');
  assert.equal(r.raw.netamount,'25520048.0000');assert.match(r.definition,/超大单净流入\+大单净流入/);
  let seen='';const f=async(u)=>{seen=u;return{ok:true,text:async()=>JSON.stringify([row])};};
  const r2=await fetchSinaFundFlow('sh600000',{fetchImpl:f,expectedDate:'2026-12-18',expectedClose:10.41});
  assert.match(seen,/page=1&num=2/);assert.ok(r2.fetchedAt>0);
});

// 第二十七轮：大盘指数新浪三指数原生
import {parseSinaIndexes,fetchSinaIndexes} from '../public/nova/muse-index-quote.mjs';
const idxLine=(key,name,prev,price,date='2026-12-19')=>{
  const f=[name,prev,prev,price,Math.max(prev,price),Math.min(prev,price),0,0,1000,2000,
    ...Array(20).fill(0),date,'15:00:03','00'];
  return `var hq_str_${key}="${f.join(',')}";`;};
const idxText=(date='2026-12-19')=>[idxLine('sh000001','上证指数',3600,3636,date),
  idxLine('sz399001','深证成指',10800,10746,date),
  idxLine('sz399006','创业板指',2366,2338,date)].join('\n');
test('index: 真实形状解析+涨跌幅复算+同日ok异日stale',()=>{
  const r=parseSinaIndexes(idxText(),'2026-12-19');
  assert.equal(r.status,'ok');assert.equal(r.indexes.length,3);
  assert.ok(Math.abs(r.indexes[0].changePct-1)<1e-9);
  assert.equal(r.indexes[0].changePctKind,'calculated');
  assert.equal(parseSinaIndexes(idxText('2026-12-18'),'2026-12-19').status,'stale');
});
test('index: 名称错位/重复行/缺指数/高低矛盾整组不报ok',()=>{
  assert.equal(parseSinaIndexes(idxText().replace('上证指数','深证成指'),'2026-12-19').status,'invalid');
  assert.equal(parseSinaIndexes(idxText()+'\n'+idxLine('sh000001','上证指数',3600,3636),'2026-12-19').status,'invalid');
  assert.equal(parseSinaIndexes(idxLine('sh000001','上证指数',3600,3636),'2026-12-19').status,'invalid');
  assert.equal(parseSinaIndexes(idxText().replace(',3636,',',9999,'),'2026-12-19').status,'invalid');
  assert.equal(parseSinaIndexes('','2026-12-19').status,'missing');
});
test('index: 无注入missing不假执行,核心链接入wired且pipeline证据同日',async()=>{
  assert.equal((await fetchSinaIndexes({})).status,'missing');
  const gbk=Buffer.from('dmFyIGhxX3N0cl9zaDAwMDAwMT0iyc/WpNa4yv0sMzYwMCwzNjAwLDM2MzYsMzYzNiwzNjAwLDAsMCwxMDAwLDIwMDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDIwMjYtMTItMTksMTU6MDA6MDMsMDAiOwp2YXIgaHFfc3RyX3N6Mzk5MDAxPSLJ7taks8nWuCwxMDgwMCwxMDgwMCwxMDc0NiwxMDgwMCwxMDc0NiwwLDAsMTAwMCwyMDAwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwyMDI2LTEyLTE5LDE1OjAwOjAzLDAwIjsKdmFyIGhxX3N0cl9zejM5OTAwNj0itLTStbDl1rgsMjM2NiwyMzY2LDIzMzgsMjM2NiwyMzM4LDAsMCwxMDAwLDIwMDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDIwMjYtMTItMTksMTU6MDA6MDMsMDAiOw==','base64'); // GBK字节夹具(中文名UTF-8会被GBK解码错位)
  const ix=async()=>({ok:true,arrayBuffer:async()=>gbk.buffer.slice(gbk.byteOffset,gbk.byteOffset+gbk.byteLength)});
  const r=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55')),indexFetchImpl:ix});
  assert.equal(r.index.status,'ok');assert.ok(!r.missingInputs.includes('index'));
  assert.ok(r.wired.some(w=>w.startsWith('index:上证指数+1.00%')));
  assert.equal(r.stages.market.detail.indexNative.indexes.length,3);
  assert.equal(r.stages.market.detail.indexNative.date,'2026-12-19');
  const r2=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55'))});
  assert.ok(r2.missingInputs.includes('index'));
});
test('index红方: 科学计数/尾随垃圾/非法日期/负量额整组invalid,未来时刻不升级',async()=>{
  for(const bad of [idxText().replace(',3636,',',1e309,'),idxText().replace(',3636,',',3636xyz,'),
    idxText('2026-02-31'),idxText().replace(',1000,2000,',',-1,2000,')])
    assert.equal(parseSinaIndexes(bad,'2026-12-19').status,'invalid');
  const gbk=Buffer.from('dmFyIGhxX3N0cl9zaDAwMDAwMT0iyc/WpNa4yv0sMzYwMCwzNjAwLDM2MzYsMzYzNiwzNjAwLDAsMCwxMDAwLDIwMDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDIwMjYtMTItMTksMjM6NTk6NTksMDAiOwp2YXIgaHFfc3RyX3N6Mzk5MDAxPSLJ7taks8nWuCwxMDgwMCwxMDgwMCwxMDc0NiwxMDgwMCwxMDc0NiwwLDAsMTAwMCwyMDAwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDIwMjYtMTItMTksMjM6NTk6NTksMDAiOwp2YXIgaHFfc3RyX3N6Mzk5MDA2PSLStLTStbDl1rgsMjM2NiwyMzY2LDIzMzgsMjM2NiwyMzM4LDAsMCwxMDAwLDIwMDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDAsMCwwLDIwMjYtMTItMTksMjM6NTk6NTksMDAiOw==','base64');
  const ix=async()=>({ok:true,arrayBuffer:async()=>gbk.buffer.slice(gbk.byteOffset,gbk.byteOffset+gbk.byteLength)});
  const r=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55')),indexFetchImpl:ix});
  assert.notEqual(r.status,'candidate'); // 指数证据不升级裁决
});

// 第二十八轮：腾讯未复权日线接 bars（此前只靠登录 /api/kline）
import {parseTencentDailyBars,fetchTencentDailyBars} from '../public/nova/muse-daily-bars.mjs';
const dayPayload=(rows,qtCode='600000')=>({code:0,msg:'',data:{sh600000:{day:rows,qt:{sh600000:['1','PF',qtCode]}}}});
const dayRows=[['2026-12-17','10.350','10.510','10.590','10.300','585117.000'],
  ['2026-12-18','10.500','10.410','10.570','10.360','494765.000']];
test('daily: 真实形状解析+末日ok异日stale+分红标注行保留',()=>{
  const r=parseTencentDailyBars(dayPayload(dayRows),'sh600000','2026-12-18');
  assert.equal(r.status,'ok');assert.equal(r.bars.length,2);assert.equal(r.bars[1].close,10.41);
  assert.equal(r.bars[1].volume,494765);assert.equal(r.adjust,'none');assert.equal(r.kind,'native');
  assert.equal(parseTencentDailyBars(dayPayload(dayRows),'sh600000','2026-12-19').status,'stale');
  const div=parseTencentDailyBars(dayPayload([['2026-07-16','8.920','8.850','8.940','8.800','755826.000',
    {nd:'2025',fh_sh:'4.2',FHcontent:'10派4.2元'}]]),'sh600000','2026-07-16');
  assert.equal(div.status,'ok');assert.equal(div.bars[0].dividendNote.FHcontent,'10派4.2元');
});
test('daily: 串股qt/日期倒序/OHLC矛盾/负量/中段缩放整组invalid',()=>{
  assert.equal(parseTencentDailyBars(dayPayload(dayRows,'000001'),'sh600000','2026-12-18').status,'invalid');
  assert.equal(parseTencentDailyBars(dayPayload([...dayRows].reverse()),'sh600000','2026-12-18').status,'invalid');
  assert.equal(parseTencentDailyBars(dayPayload([['2026-12-18','10.5','10.41','10.3','10.36','1']]),'sh600000','2026-12-18').status,'invalid');
  assert.equal(parseTencentDailyBars(dayPayload([['2026-12-18','10.5','10.41','10.57','10.36','-1']]),'sh600000','2026-12-18').status,'invalid');
  assert.equal(parseTencentDailyBars(dayPayload([dayRows[0],
    ['2026-12-18','20.5','20.41','20.57','20.36','1']]),'sh600000','2026-12-18').status,'invalid');
  assert.equal(parseTencentDailyBars(dayPayload([]),'sh600000','2026-12-18').status,'missing');
});
test('daily: 无注入missing不假执行,核心链bars缺失才取且末收核对',async()=>{
  assert.equal((await fetchTencentDailyBars('sh600000',{})).status,'missing');
  const bf=async()=>({ok:true,text:async()=>JSON.stringify(dayPayload(
    [['2026-12-18','10.00','10.10','10.20','9.80','123456']]))});
  const r=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55')),barsFetchImpl:bf});
  // 末根12-18与行情日12-19不一致→stale不用,bars仍缺失如实
  assert.equal(r.dailyBars.status,'stale');assert.ok(r.missingInputs.includes('bars'));
  const bf2=async()=>({ok:true,text:async()=>JSON.stringify(dayPayload(
    [['2026-12-19','10.00','10.10','10.20','9.80','123456']]))});
  const r2=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55')),barsFetchImpl:bf2});
  assert.equal(r2.dailyBars.status,'ok');assert.ok(!r2.missingInputs.includes('bars'));
  assert.ok(r2.wired.some(w=>w.startsWith('bars:1根日线(腾讯未复权')));
  assert.notEqual(r2.status,'candidate');
});

// 第二十九轮：个股财务关键指标新浪 gjzb 最新报告（此前零真实来源）
import {parseSinaFundamentals,fetchSinaFundamentals} from '../public/nova/muse-fundamentals.mjs';
const finPayload=(over={})=>{const items=[
  ['EPSBASIC','1.170000',-0.08594],['NAPS','22.799375',0.01978],
  ['ROEWEIGHTED','5.200000',-0.08289],['ASSLIABRT','91.905653',0.00443],
  ['SGPMARGIN','33.516972',0.05045],['BIZINCO','138133000000.000000',0.04425],
  ['NETPARECOMPPROF','40572000000.000000',0.04516],['NPCUT','40679000000.000000',0.04573],
  ['MANANETR','268604000000.000000',0.62322],['TAGRT','4.424705',1.35354],
  ['NPGRT','4.515829',-0.55767],['ROA',null,''],
  ['EPSBASIC','1.170000',-0.08594]]; // 重复组同值（实测形状）
  return {result:{status:{code:0},data:{report_count:'109',
    report_date:[{date_value:'20260930',date_description:'2026三季报',date_type:3}],
    report_list:{'20260930':{rType:'合并期末',rCurrency:'CNY',is_audit:'未审计',
      publish_date:'20261031',data:items.map(([f,v,t])=>({item_field:f,item_value:v,item_tongbi:t}))}}}}};};
test('fundamentals: 真实形状解析+同比复算+发布超200天stale',()=>{
  const r=parseSinaFundamentals(finPayload(),'sh600000','2026-12-19');
  assert.equal(r.status,'ok');assert.equal(r.periodEnd,'2026-09-30');
  assert.equal(r.publishDate,'2026-10-31');assert.equal(r.audit,'未审计');
  assert.equal(r.metrics.epsBasicYuan.value,1.17);
  assert.equal(r.metrics.netProfitParentYuan.value,40572000000);
  assert.deepEqual(r.checks,{npGrowthOk:true,revGrowthOk:true});
  assert.equal(r.kind,'vendor-calculated');
  assert.equal(parseSinaFundamentals(finPayload(),'sh600000','2027-06-01').status,'stale');
  assert.equal(parseSinaFundamentals({result:{status:{code:0},data:null}},'sh999999','2026-12-19').status,'missing');
});
test('fundamentals: 未来发布/重复异值/增速错位/科学计数/非季末整组invalid',()=>{
  assert.equal(parseSinaFundamentals(finPayload(),'sh600000','2026-10-01').status,'invalid');
  const dup=finPayload();dup.result.data.report_list['20260930'].data.push(
    {item_field:'EPSBASIC',item_value:'9.99',item_tongbi:0});
  assert.equal(parseSinaFundamentals(dup,'sh600000','2026-12-19').status,'invalid');
  const bad=finPayload();bad.result.data.report_list['20260930'].data
    .find(i=>i.item_field==='NPGRT').item_value='99.0';
  assert.equal(parseSinaFundamentals(bad,'sh600000','2026-12-19').status,'invalid');
  const sci=finPayload();sci.result.data.report_list['20260930'].data[0].item_value='1.17e0';
  assert.equal(parseSinaFundamentals(sci,'sh600000','2026-12-19').status,'invalid');
  const q=finPayload();q.result.data.report_date[0].date_value='20261031';
  q.result.data.report_list={'20261031':q.result.data.report_list['20260930']};
  assert.equal(parseSinaFundamentals(q,'sh600000','2026-12-19').status,'invalid');
  // 红方: 模拟标记/增速无同比/EPS净利异号整组invalid,旧报告近期发布判stale
  const sim=finPayload();sim.simulated=true;
  assert.equal(parseSinaFundamentals(sim,'sh600000','2026-12-19').status,'invalid');
  const ny=finPayload();ny.result.data.report_list['20260930'].data
    .find(i=>i.item_field==='BIZINCO').item_tongbi='';
  assert.equal(parseSinaFundamentals(ny,'sh600000','2026-12-19').status,'invalid');
  const sg=finPayload();sg.result.data.report_list['20260930'].data
    .filter(i=>i.item_field==='EPSBASIC').forEach(i=>i.item_value='-1.170000');
  assert.equal(parseSinaFundamentals(sg,'sh600000','2026-12-19').status,'invalid');
  const old=finPayload();old.result.data.report_date[0].date_value='20201231';
  old.result.data.report_list={'20201231':old.result.data.report_list['20260930']};
  old.result.data.report_list['20201231'].publish_date='20261218';
  assert.equal(parseSinaFundamentals(old,'sh600000','2026-12-19').status,'stale');
});
test('fundamentals: 无注入missing不假执行,核心链接入wired且pipeline证据,stale暴露不进信号',async()=>{
  assert.equal((await fetchSinaFundamentals('sh600000',{})).status,'missing');
  const ff=async()=>({ok:true,text:async()=>JSON.stringify(finPayload())});
  const r=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55')),fundamentalsFetchImpl:ff});
  assert.equal(r.fundamentals.status,'ok');assert.ok(!r.missingInputs.includes('fundamentals'));
  assert.ok(r.wired.some(w=>w.startsWith('fundamentals:2026-09-30报告EPS1.17元/ROE5.2%')));
  assert.equal(r.stages.market.detail.fundamentalsNative.publishDate,'2026-10-31');
  assert.notEqual(r.status,'candidate'); // 财务证据不升级裁决
  const r2=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-18','15:00:00')),fundamentalsFetchImpl:ff});
  assert.equal(r2.status,'stale');assert.equal(r2.fundamentals.status,'ok');
  assert.ok(r2.wired.some(w=>w.includes('stale不进信号')));
  const r3=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55'))});
  assert.ok(r3.missingInputs.includes('fundamentals'));
});

// 第三十轮：日线技术指标自行计算（此前 MA/偏离/量比零计算）
import {computeTechnical} from '../public/nova/muse-technical.mjs';
const techBars=(n=25,code='600000')=>Array.from({length:n},(_,i)=>({code,
  date:`2026-11-${String(i+1).padStart(2,'0')}`,open:10+i*0.01,high:10.1+i*0.01,
  low:9.9+i*0.01,close:10+i*0.01,volume:1000+i*10}));
test('technical: MA/偏离/量比(前5均量)/连涨计算+样本不足null+stale',()=>{
  const r=computeTechnical(techBars(),'600000','2026-11-25');
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  assert.ok(Math.abs(r.ma5-10.22)<1e-9);assert.ok(Math.abs(r.ma20-10.145)<1e-9);
  assert.equal(r.ma60,null); // 样本不足不填零
  assert.ok(Math.abs(r.volRatio5-1240/1210)<1e-9);
  assert.equal(r.upStreak,24);
  assert.equal(computeTechnical(techBars(),'600000','2026-11-26').status,'stale');
  assert.equal(computeTechnical([],'600000','2026-11-25').status,'missing');
  const few=computeTechnical(techBars(3),'600000','2026-11-03');
  assert.equal(few.ma5,null);assert.equal(few.volRatio5,null);
});
test('technical: 异股/未来/跳变/模拟/畸形整组invalid',()=>{
  const mix=techBars();mix[3]={...mix[3],code:'000001'};
  assert.equal(computeTechnical(mix,'600000','2026-11-25').status,'invalid');
  assert.equal(computeTechnical(techBars(),'600000','2026-11-24').status,'invalid');
  const jump=techBars();jump[24]={...jump[24],open:20,high:20.1,low:19.9,close:20};
  assert.equal(computeTechnical(jump,'600000','2026-11-25').status,'invalid');
  const sim=techBars();sim[0]={...sim[0],simulated:true};
  assert.equal(computeTechnical(sim,'600000','2026-11-25').status,'invalid');
  const bad=techBars();bad[0]={...bad[0],close:'10'};
  assert.equal(computeTechnical(bad,'600000','2026-11-25').status,'invalid');
});
test('technical: 核心链接入wired且pipeline证据,stale暴露不进信号',async()=>{
  const bars=techBars(25).map((b,i)=>({...b,date:i<24?`2026-11-${String(i+2).padStart(2,'0')}`:'2026-12-19',close:i===24?10.10:b.close,open:i===24?10.05:b.open,high:i===24?10.20:b.high,low:i===24?10.00:b.low}));
  const r=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55')),bars});
  assert.equal(r.technical.status,'ok');
  assert.ok(r.wired.some(w=>w.startsWith('technical:MA5')));
  assert.ok(!r.missingInputs.includes('technical'));
  assert.equal(r.stages.market.detail.technicalNative.kind,'calculated');
  assert.notEqual(r.status,'candidate'); // 技术证据不升级裁决
  const bars2=bars.map(b=>({...b,date:b.date==='2026-12-19'?'2026-12-18':b.date}));
  const r2=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-18','15:00:00')),bars:bars2});
  assert.equal(r2.status,'stale');assert.equal(r2.technical.status,'ok');
  assert.ok(r2.wired.some(w=>w.includes('stale不进信号')));
  const r3=await runCoreChain({...base,fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55'))});
  assert.ok(r3.missingInputs.includes('technical'));
});
test('technical: pipeline伪造指标(负MA/高低倒挂/连涨超样本)隔离',async()=>{
  const {runPipeline}=await import('../public/nova/muse-pipeline.mjs');
  const mk=tc=>runPipeline({provenance:'real',now:Date.parse('2026-12-19T10:00:00+08:00'),
    code:'600000',role:'view',dataDay:'2026-12-19',targetDay:'2026-12-19',isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse('2026-12-19T09:59:55+08:00'),source:'sina',kind:'native'}],
    technicalNative:tc});
  const good={status:'ok',kind:'calculated',source:'daily-bars-calculated',code:'600000',
    date:'2026-12-19',bars:25,ma5:10.2,ma10:null,ma20:10.1,ma60:null,
    deviation20Pct:0,high20:10.5,low20:9.9,volRatio5:1,upStreak:2};
  assert.equal(mk(good).stages.market.detail.technicalNative.ma5,10.2);
  for(const bad of[{...good,ma5:-1},{...good,high20:9,low20:10},{...good,upStreak:99},{...good,volRatio5:-1}])
    assert.equal(mk(bad).stages.market.detail.technicalNative,null);
});

// batch51 十线收口: patterns6/radar-offline/paper-equity/fourteen-recheck 集成
const bars120=(lastDate='2026-12-19')=>Array.from({length:120},(_,i)=>{
  const d=new Date(Date.parse(lastDate+'T00:00:00Z')-(119-i)*86400000);
  const c=10+Math.sin(i/9)*0.3+i*0.001;
  return {code:'600000',date:d.toISOString().slice(0,10),open:c,high:c+0.1,
    low:c-0.1,close:c,volume:1000+i};});
test('batch51 derive: 十四i重复复算门禁整组不接,完整十四复算ok接通',()=>{
  const dup=analyzeFixture();dup.fourteenReview.items[1].i=1;
  const bad=deriveCoreInputs({code:'600000',analyzePayload:dup,analyzeCode:'600000'});
  assert.equal(bad.fourteen,null);
  assert.equal(bad.fourteenRecheck.viewOverclaims,true);
  assert.ok(bad.skipped.some(s=>s.startsWith('fourteen:recheck-structural')));
  const good=deriveCoreInputs({code:'600000',analyzePayload:analyzeFixture(),analyzeCode:'600000'});
  assert.equal(good.fourteen.length,14);
  assert.equal(good.fourteenRecheck.status,'ok');
  assert.ok(good.wired.some(w=>w.includes('复算ok')));
});
test('batch51 derive: 双账净值历史派生peakEquity,冲突不造峰值',()=>{
  const hist=[{date:'2026-12-17',equity:100},{date:'2026-12-18',equity:110},
    {date:'2026-12-19',equity:100}];
  const [p,l]=paperFixture();
  p.paper.pool.equityHistory=hist;l.paper.pool.equityHistory=hist.map(x=>({...x}));
  const d=deriveCoreInputs({code:'600000',paperPayload:p,ledgerPayload:l,today:'2026-12-19'});
  assert.equal(d.paperEquity.status,'ok');assert.equal(d.peakEquity,110);
  assert.ok(d.wired.some(w=>w.startsWith('paperEquity:峰值110')));
  const [p2,l2]=paperFixture();
  p2.paper.pool.equityHistory=hist;
  l2.paper.pool.equityHistory=hist.map(x=>x.date==='2026-12-18'?{...x,equity:111}:x);
  const bad=deriveCoreInputs({code:'600000',paperPayload:p2,ledgerPayload:l2,today:'2026-12-19'});
  assert.equal(bad.paperEquity.status,'conflict');assert.equal(bad.peakEquity,null);
});
test('batch51 核心链: patterns6补齐六形态unknown+radar离线研究证据+分层',async()=>{
  const r=await runCoreChain({...base,bars:bars120(),
    patterns:[{code:'600000',id:'pattern-箱体突破',basis:'放量突破'}],
    fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55'))});
  assert.equal(r.patterns6.status,'ok');
  // batch75: 当日10:00日线未收盘,离线雷达日级证据stale不冒充完整
  assert.equal(r.radarOffline.status,'stale');
  assert.equal(r.radarOffline.timeliness.dailyComplete,false);
  assert.ok(r.wired.some(w=>w.startsWith('patterns6:六形态')));
  assert.ok(!r.wired.some(w=>w.startsWith('radarOffline:离线研究事件')));
  assert.equal(r.stages.evidence.detail.patterns.provided,6);
  assert.equal(r.stages.evidence.detail.patterns.counts.hit,0); // 无spec不冒充命中
  assert.ok(r.stages.market.detail.patterns6Native);
  assert.equal(r.stages.market.detail.radarOfflineNative,null); // batch75未收盘隔离
  assert.ok(r.dataTiers.researchReady.includes('patterns6'));
  assert.ok(!r.dataTiers.intradayReady.includes('patterns6'));
  assert.ok(!r.dataTiers.intradayReady.includes('radarOffline'));
  assert.notEqual(r.status,'candidate');
});
test('batch51 核心链: peakEquity进pipeline回撤判定,stale暴露形态雷达不进信号',async()=>{
  const [p,l]=paperFixture();
  const hist=[{date:'2026-12-17',equity:100},{date:'2026-12-18',equity:110},
    {date:'2026-12-19',equity:100}];
  p.paper.pool.equityHistory=hist;l.paper.pool.equityHistory=hist.map(x=>({...x}));
  const d=deriveCoreInputs({code:'600000',paperPayload:p,ledgerPayload:l,today:'2026-12-19'});
  const r=await runCoreChain({...base,ledgerA:d.ledgerA,ledgerB:d.ledgerB,
    positions:d.positions,account:d.account,paperEquity:d.paperEquity,
    peakEquity:d.peakEquity,riskLimits:{drawdownThresholdPct:5},
    fetchImpl:async()=>resp(line('sh600000','2026-12-19','09:59:55'))});
  assert.ok(r.stages.paper.detail.drawdown);
  assert.ok(r.stages.paper.reasons.some(x=>x.startsWith('drawdown-stop')));
  assert.ok(r.stages.market.detail.paperEquityNative);
  const stale=await runCoreChain({...base,bars:bars120('2026-12-18'),
    fetchImpl:async()=>resp(line('sh600000','2026-12-18','15:00:00'))});
  assert.equal(stale.status,'stale');assert.equal(stale.candidate,false);
  assert.equal(stale.patterns6.status,'ok');assert.equal(stale.radarOffline.status,'ok');
});

// 红队 H6/H7：换股清 lastKline + 跨日新鲜度门
import {readFileSync} from 'node:fs';
test('H6 候选页换股同步清lastKline三件套且在首个await前',()=>{
  const cand=readFileSync(new URL('../public/nova/muse-candidate.html',import.meta.url),'utf8');
  const fn=cand.slice(cand.indexOf('async function selectStock'));
  const clear=fn.indexOf('lastKlineRows = []; lastKlineCode = null; lastKlinePeriod = null;');
  const firstAwait=fn.indexOf('await Promise.all');
  assert.ok(clear>0&&firstAwait>clear,'清lastKline须在请求await前同步完成');
  // 核心链派生须传期望交易日（新鲜state优先），供H7门判定
  assert.match(cand,/tradeDay: freshState\?\.marketClock\?\.day \?\? tradeDay/);
});
test('H7 derive跨日/未来/无期望日/垃圾日期K线整组不接,同日才接',()=>{
  const bar=d=>({date:d,open:10,high:10.2,low:9.9,close:10.1,volume:100});
  const mk=(rows,extra)=>deriveCoreInputs({code:'600000',poolsView:[],
    klineRows:rows,klineCode:'600000',klinePeriod:'day',...extra});
  // 跨日旧根：末根12-18、期望交易日12-19
  let d=mk([bar('2026-12-17'),bar('2026-12-18')],{tradeDay:'2026-12-19',today:'2026-12-19'});
  assert.equal(d.bars,null);
  assert.ok(d.skipped.includes('bars:stale-last-2026-12-18-expect-2026-12-19'));
  // 只给today同样判跨日（旧调用口径不放行）
  d=mk([bar('2026-12-18')],{today:'2026-12-19'});
  assert.equal(d.bars,null);assert.ok(d.skipped.some(s=>s.startsWith('bars:stale-')));
  // 未来根（含混排未来行）整组拒绝，不挑行
  d=mk([bar('2026-12-19'),bar('2026-12-20')],{tradeDay:'2026-12-19'});
  assert.equal(d.bars,null);
  assert.ok(d.skipped.includes('bars:future-last-2026-12-20-expect-2026-12-19'));
  // 无期望日：新鲜度未验证不接
  d=mk([bar('2026-12-19')],{});
  assert.equal(d.bars,null);
  assert.ok(d.skipped.includes('bars:expect-day-missing-freshness-unverified'));
  // 期望日垃圾 + 末根垃圾日期不抛错、不接
  d=mk([bar('2026-13-45')],{tradeDay:'2026-13-45',today:'garbage'});
  assert.equal(d.bars,null);
  d=mk([bar('2026-02-30')],{tradeDay:'2026-12-19'});
  assert.equal(d.bars,null);assert.ok(d.skipped.includes('bars:all-invalid'));
  // 周末口径：tradeDay为上一交易日、today为周末，末根=tradeDay照常接
  d=mk([bar('2026-12-18')],{tradeDay:'2026-12-18',today:'2026-12-20'});
  assert.equal(d.bars.length,1);
});
