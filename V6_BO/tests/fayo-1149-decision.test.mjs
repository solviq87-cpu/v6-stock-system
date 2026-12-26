// #1149 隔离复现。全部行情、账户、回执均为固定测试输入，无真实外发。
import test from 'node:test';
import assert from 'node:assert/strict';
import {runCoreChain} from '../public/nova/muse-core-chain.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';
import {reconcileLedgers, sellableQty} from '../public/nova/takeover-04.mjs';

const code = '600000', day = '2026-12-18';
const now = Date.parse(day+'T10:00:00+08:00');
const context = {code, now, role:'edit', targetDay:day, isTradingDay:true, minutes:600};
const quote = (time, clock) => runCoreChain({...context, decisionClock:clock,
  fetchImpl:async () => ({ok:true,status:200,arrayBuffer:async () => new TextEncoder().encode(
    `var hq_str_sh600000="PF,10,9.9,10,10.2,9.8,9.99,10.01,123456,1234567,${'0,'.repeat(20)}${day},${time},00";`).buffer})});
function build() {
  const ledger = {accountId:'local',date:day,revision:1,fingerprint:'a'.repeat(64),
    status:'reconciled',cash:10000,availableCash:10000,reservedCash:0,
    equity:11000,marketValue:1000,positions:[{code,shares:100,cost:9,available:0}]};
  const evidence = (prefix,n) => Array.from({length:n},(_,i)=>({
    code,id:prefix+i,time:now-1000,value:2,threshold:1,op:'>=',basis:'量价齐升证据'}));
  return {...context,provenance:'simulated',dataDay:day,
    quotes:[{code,price:10,at:now-5000,source:'sina'}],
    pools:{'系统精选':{date:day,rows:[{code,price:10,date:day}]}},
    patterns:evidence('P',6),fourteen:evidence('F',14),rules36:evidence('R',36),
    radar:[{code,type:'surge',at:now-2000,severity:'high'}],
    ledgerA:ledger,ledgerB:structuredClone(ledger),account:{accountId:'local',verified:true},
    positions:[{code,qty:100,date:'2026-12-17',cost:9}],limitUp:11,limitDown:9,volume:1000};
}
test('MD30 取数耗时计入判定并在跨午休、时钟回拨时关闭信号',async()=>{
  assert.equal((await quote('10:00:00',()=>now+15000)).fresh,true);
  assert.equal((await quote('10:00:00',()=>now+15001)).fresh,false);
  const lunch=await quote('11:29:59',()=>now+5400000);
  assert.equal(lunch.stages.guard.status,'blocked');
  for(const clock of [()=>now-1,()=>NaN,()=>{throw Error()}])
    assert.equal((await quote('09:59:59',clock)).status,'blocked');
});
test('MD16 收紧时效后，未采纳的无效新价不能替旧价续期',()=>{
  const x=build();
  assert.equal(runPipeline(x).verdict.status,'candidate-simulated');
  x.quotes.push({code,at:now,price:0,source:'tencent'});
  assert.equal(runPipeline(x,{decisionFreshMs:1000}).stages.market.status,'blocked');
});
test('SYS02 无效日与不可表示时间戳不得抛错',()=>{
  for(const bad of [{targetDay:'2026-99-99'},{now:1e25},{quotes:{}},{code:null}])
    assert.equal(runPipeline({...build(),...bad}).verdict.status,'blocked');
});
test('EV02 重复/空白证据和多出的形态不得升级候选',()=>{
  for(const change of [x=>x.fourteen[1].id=' F0 ',x=>x.rules36[2].id=' ',
    x=>x.patterns.push({...x.patterns[0]}),x=>x.patterns[1].id=x.patterns[0].id]){
    const x=build(); change(x);
    assert.notEqual(runPipeline(x).verdict.status,'candidate-simulated');
  }
});
test('Radar 同股同窗同刻冲突事件无新鲜票',()=>{
  const x=build(); x.radar.push({...x.radar[0],severity:'low'});
  const r=runPipeline(x).stages.radar;
  assert.equal(r.status,'degraded');assert.equal(r.detail.freshCount,0);
});
test('SYS24 只认同股当日、非未来且无冲突的实收',()=>{
  const notify={state:'confirmed',code,at:now,source:'/api/push-log',channel:'private'};
  const stage=patch=>runPipeline({...build(),notify:{...notify,...patch}}).stages.notify;
  assert.equal(stage({}).status,'ok');
  for(const patch of [{at:now+1},{at:now-86400000},{code:'000001'},{conflict:true},{ok:false}])
    assert.notEqual(stage(patch).status,'ok');
});
test('STR12 异股、未来、窗口尚不可能成熟或特征越界时学习不晋级',()=>{
  const x={...build(),learningState:'reviewed',reviewReturns:[1],
    reviewEvidence:{code,signalDate:'2026-12-10',window:'T+1',returnPct:1,source:'exchange'}};
  const stage=(p,extra)=>runPipeline({...x,reviewEvidence:{...x.reviewEvidence,...p},...extra}).stages.review;
  assert.equal(stage({}).detail.learning.changed,true);
  for(const r of [stage({code:'000001'}),stage({signalDate:'2026-12-21'}),
    stage({window:'T+20'}),stage({},{reviewFeatures:[{name:'px',time:now+1}]})])
    assert.equal(r.detail.learning.changed,false);
});
test('36.a 双账可卖为零不得按持仓卖出，别名冲突拒绝',()=>{
  const x=build();
  x.order={code,side:'sell',qty:100,price:10,amount:1000};
  assert.equal(runPipeline(x).stages.paper.status,'blocked');
  for(const l of [x.ledgerA,x.ledgerB]) l.positions[0].sellable=100;
  assert.equal(reconcileLedgers(x.ledgerA,x.ledgerB).ok,false);
  assert.equal(sellableQty({...x.positions[0],available:0,sellable:100},day),null);
});
test('STR06 买单金额、费用、日期、限价、双账版本均需一致',()=>{
  const buy={code,side:'buy',qty:100,price:10,amount:1000,day,revision:1};
  const paper=(p,extra)=>runPipeline({...build(),order:{...buy,...p},...extra}).stages.paper;
  assert.equal(paper({}).status,'ok');
  for(const [p,extra] of [[{qty:1000,amount:10000}],[{amount:1}],[{qty:null}],
    [{day:'2026-12-17'}],[{revision:2}],[{price:12,amount:1200}],[{price:9,amount:900}],
    [{},{rates:{commission:-1}}]])
    assert.equal(paper(p,extra).status,'blocked',JSON.stringify([p,extra]));
});

import {parseTencentMinute} from '../public/nova/muse-minute-series.mjs';
test('MD30/EV13 盘后固定价附加段与盘中分离，非交易段或串价仍拒绝',()=>{
  const lines=[];
  for(const [start,end] of [[570,690],[780,900],[906,930]])
    for(let i=start;i<=end;i++)
      lines.push(String(Math.floor(i/60)*100+i%60).padStart(4,'0')+' 10.41 '+i+' '+(1041*i));
  const parse=(rows,expected=day)=>parseTencentMinute({data:{sh600000:{
    data:{date:'20261218',data:rows},qt:{sh600000:['1','name',code]}}}},'sh600000',expected);
  const r=parse(lines);
  assert.equal(r.status,'ok');
  assert.equal(r.points.length,242);
  assert.equal(r.points.at(-1).at,Date.parse(day+'T15:00:00+08:00'));
  assert.equal(r.afterHoursCount,25);
  assert.deepEqual(parse(lines,'2026-12-19').points,[]);
  for(const tail of ['1501 10.41 901 937941','1506 10.42 906 943146','1531 10.41 931 969171'])
    assert.equal(parse([...lines.slice(0,242),tail]).status,'invalid');
  assert.equal(parse(lines.slice(242)).status,'invalid');
});

import {dispatchBinding} from '../public/nova/muse-wiring-runtime.mjs';
test('OUT03 只有编号与自报映射数，不能代表状态与证据均已核对',()=>{
  const r=dispatchBinding('OUT03',{ids:['01.a'],mappedCount:1});
  assert.equal(r.ok,false);
  assert.equal(r.state,'partial');
  assert.equal(r.output.unique,1);
});
