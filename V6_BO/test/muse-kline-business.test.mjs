import{test}from'node:test';import assert from'node:assert/strict';
import{parseSinaKline,SINA_SCALES}from'../public/nova/muse-multitimeframe-kline.mjs';
import{buildKlineBusiness,validateKlineBars,klineBusinessCardRows,
 attachToPatterns6,attachToFourteen,attachToRules36,attachToPools22,
 attachToRadar}from'../public/nova/muse-kline-business.mjs';
import{computePatterns6}from'../public/nova/muse-patterns6.mjs';
import{recheckFourteen}from'../public/nova/muse-fourteen-recheck.mjs';
import{poolBoard}from'../public/nova/muse-wiring-shell.mjs';

// 离线夹具(非真实回包): 七档同形价格路径,末段突破后回踩承接。
// 周线使用连续周五，月线取月末工作日。仅模拟已收盘路径，不对节假日作推断。
const SIGNAL='2026-12-19 15:00:00';
function rows(scale,{rising=false}={}){
  return Array.from({length:30},(_,i)=>{
    let day=`2026-11-${String(i+1).padStart(2,'0')}`;
    if(scale===1200)day=new Date(Date.UTC(2026,11,18-7*(29-i))).toISOString().slice(0,10);
    if(scale===7200){
      const end=new Date(Date.UTC(2026,11-(29-i),0));
      while([0,6].includes(end.getUTCDay()))end.setUTCDate(end.getUTCDate()-1);
      day=end.toISOString().slice(0,10);
    }
    let o=10,h=10.2,l=9.8,c=10.1,v=1000000;
    if(rising){o=10+i*0.1;h=o+0.2;l=o-0.2;c=o+0.1;}
    else if(i===27){o=10.1;h=10.6;l=10;c=10.5;v=2000000;}
    else if(i===28){o=10.5;h=10.55;l=10.15;c=10.4;}
    else if(i===29){o=10.4;h=10.5;l=10.2;c=10.45;v=3000000;}
    return{day:scale>=240?day:`${day} 10:00:00`,
      open:String(o),high:String(h),low:String(l),close:String(c),
      volume:String(v)};});
}
const barsOf=(scale,opts)=>parseSinaKline(rows(scale,opts),
  'sz000001',scale,{now:'2026-12-19 15:00:00'}).bars;
const allScales=()=>Object.fromEntries(SINA_SCALES.map(s=>[s,barsOf(s)]));
const biz=()=>buildKlineBusiness({code:'000001',signalAt:SIGNAL,
  byScale:allScales(),
  perScale:{240:{crossChecked:true,incompleteLast:false}}});

test('七档5/15/30/60/日周月压力支撑突破站稳回踩汇总同族1票',()=>{
  const b=biz();
  assert.equal(b.status,'ok');
  assert.deepEqual(b.okScales,[5,15,30,60,240,1200,7200]);
  assert.deepEqual(b.summary.breakoutScales,SINA_SCALES);
  assert.deepEqual(b.summary.stoodScales,SINA_SCALES);
  assert.deepEqual(b.summary.pullbackAcceptScales,SINA_SCALES);
  assert.deepEqual(b.summary.falseBreakoutScales,[]);
  const d=b.perScaleState.find(s=>s.scale===240);
  assert.equal(d.metrics.resistance.price,10.2);
  assert.equal(d.metrics.support.price,9.8);
  assert.equal(d.metrics.volumeExpansion,true);
  assert.equal(d.crossChecked,true);
  assert.equal(b.structureVotes,1); // 七档同族只计1票
  assert.equal(b.evidenceVotesAdded,0);
  assert.equal(b.adjust,'sina-unverified');
  assert.match(b.volumeUnit,/volumeShares=股/);
  assert.equal(b.cardRows.length,7);
  assert.match(b.cardRows[4].value,/突破是 站稳是 回踩承接是/);
  assert.match(b.cardRows[4].value,/复权未核实 末根与报价已交叉校验/);
});

test('缺失档恒占行显未判定,null布尔不冒充否',()=>{
  const b=buildKlineBusiness({code:'000001',signalAt:SIGNAL,
    byScale:{240:barsOf(240,{rising:true})}});
  assert.deepEqual(b.okScales,[240]);
  assert.equal(b.missingScales.length,6);
  assert.equal(b.cardRows.length,7);
  assert.match(b.cardRows[0].value,/未判定\(该档无数据\)/);
  // 单调上行无摆动压力位: breakout=null 必须显未判定
  assert.equal(b.perScaleState[4].metrics.breakout,null);
  assert.match(b.cardRows[4].value,/突破未判定/);
  assert.doesNotMatch(b.cardRows[4].value,/突破否/);
  assert.equal(klineBusinessCardRows(null).length,7);
});

test('forming未完成与未来K线剔除计数,防未来',()=>{
  const bars=barsOf(240);
  const forming={...bars.at(-1),time:'2026-12-19',
    barEnd:'2026-12-19 15:00:00',barState:'forming',close:99,
    high:99.2,low:98.8,open:99};
  const future={...bars.at(-1),time:'2026-12-22',
    barEnd:'2026-12-22 15:00:00',barState:'closed',close:50,
    high:50.2,low:49.8,open:50};
  const v=validateKlineBars([...bars,forming,future],
    '000001',240,SIGNAL);
  assert.equal(v.status,'ok');
  assert.equal(v.excludedForming,1);
  assert.equal(v.excludedFuture,1);
  assert.equal(v.usable.at(-1).close,10.45); // 未来/未完成价不进判定
  const b=buildKlineBusiness({code:'000001',signalAt:SIGNAL,
    byScale:{240:[...bars,forming,future]}});
  assert.equal(b.perScaleState[4].incompleteLast,true);
  assert.match(b.cardRows[4].value,/末根未完成\(不进判定\)/);
});

test('单位错位/来源复权造假/异股整档隔离不洗白',()=>{
  const good=barsOf(240);
  const unitBad=good.map(b=>({...b,volumeHands:b.volumeShares}));
  const srcBad=good.map(b=>({...b,source:'tencent'}));
  const adjBad=good.map(b=>({...b,adjust:'none'}));
  const foreign=good.map(b=>({...b,code:'600000'}));
  for(const bad of[unitBad,srcBad,adjBad,foreign]){
    const v=validateKlineBars(bad,'000001',240,SIGNAL);
    assert.equal(v.status,'invalid');assert.equal(v.usable.length,0);}
  const b=buildKlineBusiness({code:'000001',signalAt:SIGNAL,
    byScale:{240:unitBad,60:barsOf(60)}});
  assert.deepEqual(b.okScales,[60]); // 坏档隔离,其余档照常
  assert.match(b.cardRows[4].value,/未判定/);
  assert.ok(b.issues.some(i=>i.startsWith('scale-240:')));
  // 未知周期不猜测扩充
  const u=buildKlineBusiness({code:'000001',signalAt:SIGNAL,
    byScale:{1:good,240:good}});
  assert.ok(u.issues.includes('unknown-scale-1-ignored'));
  assert.equal(buildKlineBusiness({code:'000001',
    signalAt:'2026-12-19',byScale:{}}).status,'invalid');
});

test('挂六形态/十四/36/22池/Radar只加辅助不改计数不造事件入池',()=>{
  const b=biz();
  const daily=Array.from({length:70},(_,i)=>{
    const d=new Date(Date.UTC(2026,9,1+i)).toISOString().slice(0,10);
    return{code:'000001',date:d,open:10,high:10.2,low:9.8,
      close:10.1,volume:1000000};});
  const patterns=computePatterns6(daily,'000001');
  const rp=attachToPatterns6(patterns,b);
  assert.equal(rp.status,'attached');assert.equal(rp.votesAdded,0);
  assert.equal(rp.consumer.patterns.length,6);
  assert.equal(patterns.klineAuxiliary,undefined); // 不改原对象
  assert.equal(rp.consumer.klineAuxiliary.adjust,'sina-unverified');

  const payload={fourteenReview:{code:'000001',
    tradeDate:'2026-12-18',status:'available',
    items:Array.from({length:14},(_,i)=>({i:i+1,name:`条件${i+1}`,
      val:2,op:'>=',threshold:1,ok:true,
      at:'2026-12-18T15:00:00+08:00'}))}};
  const fourteen=recheckFourteen(payload,{code:'000001'});
  assert.equal(fourteen.hit,14);
  const rf=attachToFourteen(fourteen,b);
  assert.equal(rf.status,'attached');
  assert.deepEqual(rf.countsUnchanged,{hit:14,miss:0,unknown:0});
  assert.equal(rf.consumer.hit,14);

  const rules36=Array.from({length:36},(_,i)=>
    ({code:'000001',id:`rule36-${i+1}`,value:null}));
  const rr=attachToRules36(rules36,b,'000001');
  assert.equal(rr.status,'attached');
  assert.equal(rr.evaluationsUnchanged,36);

  const pools=poolBoard({},'edit',{expectDay:'2026-12-18'});
  assert.equal(pools.length,22);
  const rpool=attachToPools22(pools,b,'000001');
  assert.equal(rpool.status,'attached');
  assert.equal(rpool.membershipChanged,false);
  assert.deepEqual(rpool.countsAfter,rpool.countsBefore);
  assert.equal(rpool.consumer.pools.length,22);

  const radar={code:'000001',status:'ok',
    events:[{type:'breakout',at:SIGNAL}]};
  const rrad=attachToRadar(radar,b);
  assert.equal(rrad.status,'attached');
  assert.equal(rrad.eventsCreated,0);
  assert.equal(rrad.consumer.events.length,1);
});

test('伪造业务证据/异股/消费方形状不符拒绝挂载',()=>{
  const b=biz();
  const forged={...b,structureVotes:7};
  const radar={code:'000001',events:[]};
  assert.equal(attachToRadar(radar,forged).status,'rejected');
  assert.equal(attachToRadar({code:'600000',events:[]},b).reason,
    'code-mismatch');
  const future={...b,perScaleState:b.perScaleState.map((s,i)=>
    i===0?{...s,asOf:'2027-01-01 15:00:00'}:s)};
  assert.equal(attachToRadar(radar,future).status,'rejected');
  assert.equal(attachToPatterns6({code:'000001',patterns:[]},b)
    .status,'rejected');
  assert.equal(attachToFourteen({code:'000001',total:13,
    hit:13,miss:0,unknown:0},b).status,'rejected');
  assert.equal(attachToPools22([{id:'only'}],b,'000001').status,
    'rejected');
  assert.equal(attachToRules36([],b,'000001').status,'rejected');
  // 拒绝时原消费方原样返回,不半挂
  const r=attachToRadar(radar,forged);
  assert.equal(r.consumer,radar);
  // 指标域造假(负压力位/量比负)/汇总档位造假/消费方无代码均拒
  const badMetrics={...b,perScaleState:b.perScaleState.map((s,i)=>
    i===0?{...s,metrics:{...s.metrics,
      resistance:{price:-1},volumeRatio20:-2}}:s)};
  assert.equal(attachToRadar(radar,badMetrics).status,'rejected');
  const badSummary={...b,summary:{...b.summary,
    breakoutScales:[999]}};
  assert.equal(attachToRadar(radar,badSummary).status,'rejected');
  assert.equal(attachToRadar({events:[]},b).reason,'code-mismatch');
  assert.equal(attachToPools22(poolBoard({},'edit',
    {expectDay:'2026-12-18'}),b).status,'rejected');
});

test('EV13 / STR01 有效周期也不能伪造突破档位、重计或少计同族票',()=>{
  const p=poolBoard({},'edit',{expectDay:'2026-12-18'});
  const original=biz();
  assert.notEqual(attachToPools22(p,original,'000001').status,'rejected');
  for(const tamper of [
    b=>b.summary.breakoutScales.pop(),
    b=>b.summary.falseBreakoutScales.push(5),
    b=>b.summary.stoodScales.push(15),
    b=>b.structureVotes=0,
  ]){
    const b=structuredClone(original);tamper(b);
    assert.equal(attachToPools22(p,b,'000001').status,'rejected');
  }
});
