// 端到端：takeover 接入运行链路。全部回包为，明确标注 simulated，
// 不得据此宣称真实行情/真实信号/正式签收。反例：串股、旧行情、双账不一致。
import test from 'node:test';import assert from 'node:assert/strict';
import {runPipeline,auditChainCoverage,PIPELINE_STAGES} from '../public/nova/muse-pipeline.mjs';

const NOW=1797600000000; // 固定注入时点，无隐式时钟
const ev=(prefix,n,hit)=>Array.from({length:n},(_,i)=>(
{id:`${prefix}${i+1}`,code:'600000',value:hit(i)?2:0,threshold:1,op:'>=',time:NOW-1000,basis:'量价齐升证据'}));
// 仅联调夹具，非真实行情
function simulatedInput(over={}){
const ledger={account:'SIM-ACC',date:'2026-12-18',revision:1,fingerprint:'a'.repeat(64),
status:'reconciled',cash:100000,availableCash:80000,reservedCash:20000,
equity:110000,marketValue:10000,positions:[{code:'600000',shares:1000,cost:9,available:1000,frozen:0}]};
return {provenance:'simulated',now:NOW,code:'600000',role:'edit',
dataDay:'2026-12-18',targetDay:'2026-12-18',isTradingDay:true,minutes:10*60,
request:{id:'req-sim-1',code:'600000'},response:{id:'req-sim-1',code:'600000'},
quotes:[{code:'600000',price:10,prevClose:9.9,at:NOW-2000,source:'sim-a'},
{code:'600000',price:10.01,prevClose:9.9,at:NOW-1000,source:'sim-b'}],
primary:{code:'600000',price:10,quoteAt:NOW-2000},
backup:{code:'600000',price:10.01,quoteAt:NOW-1000},
series:[{code:'600000',price:9.9,at:NOW-59000},{code:'600000',price:10,at:NOW-1000}],
trades:[{code:'600000',amount:2000000,side:'buy'},{code:'600000',amount:500000,side:'sell'}],
largeThreshold:1000000,
book:{code:'600000',at:NOW-1000,bids:[{price:9.99,vol:100}],asks:[{price:10.01,vol:80}]},
pools:{'系统精选':{date:'2026-12-18',rows:[{code:'600000',price:10,date:'2026-12-18'},{code:'000001',price:11,date:'2026-12-18'}]}},
bars:[{code:'600000',date:'2026-12-17',open:9.8,high:10.1,low:9.7,close:10,volume:100000}],
patterns:ev('P',6,i=>i<2),fourteen:ev('F',14,()=>true),rules36:ev('R',36,()=>true),
radar:[{code:'600000',type:'surge',at:NOW-3000}],
ledgerA:ledger,ledgerB:JSON.parse(JSON.stringify(ledger)),
positions:[{code:'600000',qty:1000,cost:9,date:'2026-12-17'}],
account:{accountId:'SIM-ACC',verified:true,locked:false},
order:{code:'600000',side:'buy',amount:10000,qty:1000} /* batch21 order.code=目标 */,limitUp:10.89,limitDown:8.91,volume:100000,
peakEquity:115000,drawdownThresholdPct:10,
notify:{current:'pending',next:'sent'},
reviewPrices:[10,10.2,10.5,11,11.5,12,12.5],signalIndex:0,costPct:0.1,
reviewReturns:[1,2,-0.5,3,0.5],
reviewEvidence:{code:'600000',signalDate:'2026-12-11',window:'T+5',returnPct:15,source:'simulated-fixture'},
reviewFeatures:[{name:'close',time:NOW-86400000}],
...over};
}

test('E2E模拟回包全链路: candidate-simulated 且六模块真实调用',()=>{
const r=runPipeline(simulatedInput());
assert.equal(r.simulated,true);
assert.equal(r.verdict.status,'candidate-simulated',r.verdict.explain);
assert.match(r.verdict.explain,/模拟回包仅联调/);
assert.deepEqual(Object.keys(r.stages),PIPELINE_STAGES);
for(const m of ['takeover-01','takeover-02','takeover-03','takeover-04','takeover-05','takeover-06'])
assert.ok(r.takeoverModulesUsed.includes(m),m+' 未在链路中调用');
assert.equal(r.stages.evidence.detail.fourteen.counts.hit,14);
assert.equal(r.stages.evidence.detail.rules36.counts.hit,36);
assert.equal(r.stages.paper.detail.reconcile.ok,true);
assert.equal(r.stages.acceptance.detail.gate.allowed,false,'无基线不得自签');
});

test('E2E反例-串股: 融合异股/异股K线雷达剔除/回包身份不一致',()=>{
const cross=runPipeline(simulatedInput({quotes:[
{code:'600000',price:10,at:NOW-1000,source:'sim-a'},
{code:'000001',price:11,at:NOW-1000,source:'sim-b'}]}));
assert.equal(cross.verdict.status,'blocked');
assert.equal(cross.stages.market.detail.fused.reason,'cross-stock');
assert.equal(cross.stages.evidence.status,'skipped','串股后不判信号');

const foreign=runPipeline(simulatedInput({
bars:[{code:'000001',date:'2026-12-17',open:11,high:11.5,low:10.8,close:11.2,volume:1},
{code:'600000',date:'2026-12-17',open:9.8,high:10.1,low:9.7,close:10,volume:100}],
radar:[{code:'000001',type:'surge',at:NOW-1000},{code:'600000',type:'surge',at:NOW-2000}]}));
assert.equal(foreign.stages.evidence.detail.bars.foreignDropped,1);
assert.equal(foreign.stages.radar.detail.foreignDropped,1);
assert.ok(foreign.stages.radar.detail.events.every(e=>e.code==='600000'));

const staleResp=runPipeline(simulatedInput({response:{id:'req-old',code:'000001'}}));
assert.equal(staleResp.verdict.status,'blocked');
assert.match(staleResp.verdict.explain,/response-identity-mismatch/);
});

test('E2E反例-旧行情: 超15秒决策门阻断信号，复盘独立运行',()=>{
const r=runPipeline(simulatedInput({quotes:[
{code:'600000',price:10,at:NOW-3600000,source:'sim-a'},
{code:'600000',price:10.01,at:NOW-3500000,source:'sim-b'}],
primary:{code:'600000',price:10,quoteAt:NOW-3600000},backup:null}));
assert.equal(r.verdict.status,'blocked');
assert.equal(r.stages.market.detail.fused.kind,'missing');
assert.equal(r.stages.evidence.status,'skipped');
assert.equal(r.stages.radar.status,'skipped');
assert.notEqual(r.stages.review.status,'skipped','复盘不依赖实时价');
assert.ok(r.stages.review.detail.windows['T+5'].value!=null);
});

test('E2E反例-双账不一致: 证据全hit也不下信号',()=>{
const input=simulatedInput();
input.ledgerB={...input.ledgerB,cash:90000,availableCash:70000,equity:100000};
const r=runPipeline(input);
assert.equal(r.stages.evidence.status,'ok');
assert.equal(r.stages.paper.status,'blocked');
assert.equal(r.verdict.status,'blocked');
assert.match(r.verdict.explain,/ledger-conflict/);
});

test('E2E守卫: 来源未标注/跨日/权限/证据缺项不冒充',()=>{
const noProv=simulatedInput();delete noProv.provenance;
assert.equal(runPipeline(noProv).verdict.status,'blocked');
assert.equal(runPipeline(simulatedInput({dataDay:'2026-12-17'})).verdict.status,'blocked');
assert.equal(runPipeline(simulatedInput({role:'__proto__'})).verdict.status,'blocked');
const short=runPipeline(simulatedInput({fourteen:ev('F',10,()=>true),rules36:ev('R',30,()=>true)}));
assert.equal(short.verdict.status,'incomplete','十四缺4/36缺6不得candidate');
assert.equal(short.stages.evidence.detail.fourteen.counts.unknown,4);
const miss=runPipeline(simulatedInput({fourteen:ev('F',14,i=>i<13)}));
assert.equal(miss.verdict.status,'rejected');
const estimated=runPipeline(simulatedInput({quotes:[
{code:'600000',price:10,at:NOW-1000,source:'sim-m',kind:'estimated'}]}));
assert.notEqual(estimated.verdict.status,'candidate-simulated','估算价不作信号');
});

test('全量逐项核查(本地可枚举): C329+40卡+105路由，1229如实标不可本地核',()=>{
const a=auditChainCoverage();
assert.equal(a.byKind['C329-binding'].total,329);
assert.equal(a.byKind.card.total,40);
assert.equal(a.byKind.route.total,105);
assert.equal(a.failed.length,0,JSON.stringify(a.failed.slice(0,3)));
assert.equal(a.full1229.status,'unverifiable-locally');
});
