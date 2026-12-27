// 任务14:多周期K线七档接核心链证据/池雷达辅助,不重复计票。
// 夹具构造,不冒充真实回包验收;断言辅助不改计票/入池/雷达/裁决。
import test from 'node:test';import assert from 'node:assert/strict';
import {runCoreChain} from '../public/nova/muse-core-chain.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';
import {fetchMultiTimeframeKline,parseSinaKline,multiTimeframeEvidence,
  SINA_SCALES} from '../public/nova/muse-multitimeframe-kline.mjs';

const resp=text=>{const b=new TextEncoder().encode(text);return{ok:true,status:200,
  arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};};
const line=(date,time)=>`var hq_str_sh600000="PF,10.00,9.90,10.10,10.20,9.80,10.09,10.10,123456,1234567.89,${'0,'.repeat(20)}${date},${time},00";`;
const NOW=Date.parse('2026-12-19T10:00:00+08:00');
const base={code:'600000',market:'sh',now:NOW,role:'edit',
  targetDay:'2026-12-19',isTradingDay:true,minutes:600,
  pools:{'系统精选':{rows:[{code:'600000',date:'2026-12-19',
    dateSource:'row',poolTradeDate:'2026-12-19'}],tradeDate:'2026-12-19'}},
  radar:[{code:'600000',type:'surge',at:NOW-5000}]};
// 七档夹具:平盘后末根已完成K收10.10突破压力10.05;日K末根为当日
// 未完成K(forming),突破判定只认前一根已完成K。
function rowsFor(scale){
  const step=scale===1200?7:scale===7200?30:1;
  const end=scale===7200?'2026-11-30':scale===1200?'2026-12-18':'2026-12-19';
  const n=30,breakIdx=scale===240?n-2:n-1;
  return Array.from({length:n},(_,i)=>{
    const d=new Date(Date.parse(end+'T00:00:00Z')-(n-1-i)*step*86400000)
      .toISOString().slice(0,10);
    const brk=i===breakIdx,after=i>breakIdx;
    return {day:scale<240?`${d} 09:35:00`:d,
      open:'10.00',high:brk||after?'10.15':'10.05',low:'9.95',
      close:brk||after?'10.10':'10.00',volume:'1000000'};});
}
const klineFetch=(failScale=null)=>async url=>{
  const scale=Number(new URL(url).searchParams.get('scale'));
  if(scale===failScale)return{ok:false,status:500,text:async()=>''};
  return{ok:true,status:200,text:async()=>JSON.stringify(rowsFor(scale))};};
const quoteFetch=async()=>resp(line('2026-12-19','09:59:55'));

test('七档取数:单档失败隔离其余六档,末根与报价交叉校验',async()=>{
  const r=await fetchMultiTimeframeKline('sh600000',
    {fetchImpl:klineFetch(7200),now:'2026-12-19 10:00:00',quoteClose:10.10});
  assert.equal(r.status,'ok');assert.deepEqual(r.failedScales,[7200]);
  assert.equal(r.okScales.length,6);
  assert.equal(r.perScale[5].crossChecked,true);
  assert.equal(r.perScale[240].incompleteLast,true);
  const none=await fetchMultiTimeframeKline('sh600000',{});
  assert.equal(none.status,'missing');assert.equal(none.okScales.length,0);
});

test('核心链:七档辅助证据接通,同族1票,不改计票/入池/雷达/裁决',async()=>{
  const plain=await runCoreChain({...base,fetchImpl:quoteFetch});
  assert.ok(plain.missingInputs.includes('multiTimeframe'));
  const r=await runCoreChain({...base,fetchImpl:quoteFetch,
    klineFetchImpl:klineFetch()});
  assert.equal(r.multiTimeframe.status,'ok');
  assert.deepEqual(r.multiTimeframe.okScales,SINA_SCALES);
  assert.equal(r.multiTimeframe.breakoutScales.length,7);
  assert.equal(r.multiTimeframe.structureVotes,1); // 七档突破只计1票
  assert.equal(r.multiTimeframe.evidenceVotesAdded,0);
  assert.ok(!r.missingInputs.includes('multiTimeframe'));
  assert.ok(r.wired.some(w=>w.startsWith('multiTimeframe:七档可用7/7')&&
    w.includes('同族只计1票')));
  assert.equal(r.multiTimeframeCardRows.length,7);
  // 辅助位三处在场且明确不能造入池/事件/升级
  const aux=r.stages.evidence.detail.multiTimeframeAuxiliary;
  assert.equal(aux.structureVotes,1);assert.equal(aux.evidenceVotesAdded,0);
  assert.equal(r.stages.pool.detail.multiTimeframeAuxiliary
    .canCreatePoolMembership,false);
  assert.equal(r.stages.radar.detail.multiTimeframeAuxiliary
    .canCreateRadarEvent,false);
  assert.equal(r.stages.market.detail.multiTimeframeNative.okScales.length,7);
  // 与无多周期对照:证据计数/入池/雷达新鲜数/裁决全不变
  for(const g of['patterns','fourteen','rules36'])
    assert.deepEqual(r.stages.evidence.detail[g].counts,
      plain.stages.evidence.detail[g].counts,g);
  assert.equal(r.stages.pool.detail.inPool,plain.stages.pool.detail.inPool);
  assert.equal(r.stages.radar.detail.freshCount,
    plain.stages.radar.detail.freshCount);
  assert.equal(r.verdict.status,plain.verdict.status);
  assert.notEqual(r.verdict.status,'candidate');
  // 时效分层:分钟级研究证据,不进盘中信号白名单
  const tier=r.dataTiers.items.find(i=>i.id==='multiTimeframe');
  assert.equal(tier.tier,'minute');
  assert.equal(tier.canUseForIntradaySignal,false);
  assert.ok(!r.dataTiers.intradayReady.includes('multiTimeframe'));
  assert.match(r.summary,/多周期:可用7\/7档结构票1/);
});

test('核心链:预取byScale复用不重拉,异股bars不进证据',async()=>{
  const byScale={};
  for(const s of SINA_SCALES)
    byScale[s]=parseSinaKline(rowsFor(s),'sh600000',s,
      {now:'2026-12-19 10:00:00',quoteClose:10.10}).bars;
  const r=await runCoreChain({...base,fetchImpl:quoteFetch,
    multiTimeframeBars:byScale});
  assert.equal(r.multiTimeframe.okScales.length,7);
  assert.equal(r.multiTimeframeFetch,null);
  const foreign=await runCoreChain({...base,fetchImpl:quoteFetch,
    multiTimeframeBars:{5:byScale[5].map(b=>({...b,code:'000001'}))}});
  assert.equal(foreign.multiTimeframe.status,'missing');
  assert.ok(foreign.missingInputs.includes('multiTimeframe'));
});

test('核心链:stale行情多周期只暴露核对,裁决仍blocked',async()=>{
  const r=await runCoreChain({...base,targetDay:'2026-12-19',
    fetchImpl:async()=>resp(line('2026-12-18','15:00:00')),
    klineFetchImpl:klineFetch()});
  assert.equal(r.status,'stale');assert.equal(r.verdict.status,'blocked');
  assert.equal(r.multiTimeframe.status,'ok');
  assert.ok(r.multiTimeframe.signalAt<='2026-12-18 15:00:00');
  assert.ok(r.wired.some(w=>w.startsWith('multiTimeframe:')&&
    w.includes('stale不进信号')));
});

test('pipeline:自报七票/可升级的多周期证据隔离,不挂辅助位',()=>{
  const byScale={};
  for(const s of SINA_SCALES)
    byScale[s]=parseSinaKline(rowsFor(s),'sh600000',s,
      {now:'2026-12-19 10:00:00'}).bars;
  const ev=multiTimeframeEvidence(byScale,'600000','2026-12-19 09:59:55');
  const input={provenance:'real',now:NOW,code:'600000',role:'edit',
    dataDay:'2026-12-19',targetDay:'2026-12-19',isTradingDay:true,
    minutes:600,quotes:[{code:'600000',price:10.10,prevClose:9.90,
      at:NOW-5000,source:'sina',kind:'native'}],
    pools:base.pools,radar:base.radar};
  const denied=runPipeline({...input,multiTimeframeNative:ev,role:'view'});
  assert.equal(denied.stages.guard.detail.permission.allowed,false);
  assert.equal(denied.stages.market.status,'skipped');
  const ok=runPipeline({...input,multiTimeframeNative:ev});
  assert.equal(ok.stages.evidence.detail.multiTimeframeAuxiliary
    .structureVotes,1);
  for(const forged of[{...ev,structureVotes:7},
      {...ev,evidenceVotesAdded:7},{...ev,canUpgradeVerdict:true},
      {...ev,canCreatePoolMembership:true},{...ev,code:'000001'}]){
    const r=runPipeline({...input,multiTimeframeNative:forged});
    assert.equal(r.stages.market.detail.multiTimeframeNative,null);
    assert.equal(r.stages.pool.detail.multiTimeframeAuxiliary,null);
    assert.ok(r.stages.market.reasons.some(x=>
      x.startsWith('multitimeframe-native-mismatch')));
    assert.equal(r.stages.pool.detail.inPool,
      ok.stages.pool.detail.inPool);
  }
});
