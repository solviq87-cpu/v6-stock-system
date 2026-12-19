// #168 / PR1149 独立复核。以下全为本地构造回包，不联网。
import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchTencentMinute, parseTencentMinute } from '../public/nova/muse-minute-series.mjs';
import { parseSinaQuote } from '../public/nova/muse-closure-batch4.mjs';
import { parseTencentQuote, fetchTencentQuote } from '../public/nova/muse-quote-backup.mjs';
import { parseQuotesText, fetchQuotesBatch, chunk } from '../public/nova/muse-source-tencent-extra.mjs';
import { toSinaSymbol } from '../public/nova/muse-source-sina-extra.mjs';
import { mergeQuoteResults, dispatchFieldParallel, runRoutedCoreChain, gateMainForceResults } from '../public/nova/muse-source-core-bridge.mjs';
import { mergeQuotes, BatchFailoverScheduler } from '../public/nova/muse-source-batch-failover.mjs';
import { normalizeMainFlow, normalizeMainFlowBatch } from '../public/nova/muse-source-mainflow.mjs';
import { parseSinaKline, multiTimeframeEvidence } from '../public/nova/muse-multitimeframe-kline.mjs';

import { assessPointFreshness, evaluateSpeedAnomaly, confirmSpeedAnomaly }
  from '../public/nova/muse-source-speed-anomaly.mjs';
const code = '600000', key = 'sh600000', date = '2026-12-18';
const at = Date.parse(date + 'T10:00:00+08:00');
function tencent(overrides = {}) {
  const f = Array(35).fill('0');
  for (let i = 0; i < 5; i++) {
    f[9+i*2] = 10 - i/100;
    f[19+i*2] = 10.01 + i/100;
    f[10+i*2] = f[20+i*2] = 100;
  }
  Object.assign(f, {2:code, 3:10, 4:10, 5:10, 6:100, 30:'20261218100000', 33:11, 34:9}, overrides);
  return 'v_sh600000="' + f.join('~') + '";';
}

test('MD07 日期越界只拒绝该源，盘口数量畸形不污染报价', () => {
  const sina = 'var hq_str_sh600000="PF,10,10,10,11,9,10,10,1000,10000,' +
    '0,'.repeat(20) + date + ',10:00:00,00";';
  assert.equal(parseSinaQuote(sina, date)[key].status, 'ok');
  assert.equal(parseSinaQuote(sina, '2026-13-01')[key].status, 'invalid');
  assert.equal(parseTencentQuote(tencent({30:'20261301100000'}), key, date).status, 'invalid');
  assert.equal(parseTencentQuote(tencent({30:'20200102100000'}), key).status, 'stale');
  assert.equal(parseTencentQuote(tencent(), key, '2026-13-01').status, 'invalid');
  const q = parseTencentQuote(tencent({10:'10000000000000000'}), key, date);
  assert.equal(q.status, 'ok');
  assert.equal(q.book, null);
});

test('MD07、MD08 路由不能把无身份、同上游或无时钟的记录判为双源', () => {
  const r = {code, price:10, at};
  const merge = (record, opts = {}, family = 'sina') => mergeQuoteResults([
    {status:'ok', sourceId:'tencent', upstreamFamily:'tencent', record:r},
    {status:'ok', sourceId:'sina', upstreamFamily:family, record}
  ], {code, now:at, maxAgeMs:15000, ...opts});
  assert.equal(merge(r).verified, true);
  for (const bad of [{price:10, at}, {...r, date:'2026-12-17'}, {...r, time:'09:00:00', date},
      {...r, status:'stale'}, {...r, at:at + 2001}])
    assert.equal(merge(bad).verified, false);
  assert.equal(merge(r, {}, null).verified, false);
  assert.equal(merge(r, {now:NaN}).status, 'missing');
  assert.equal(merge(r, {maxAgeMs:NaN}).status, 'missing');
});

test('MD04 单源慢读或异常只隔离该源，超时会中断取数器', async () => {
  let aborted = false;
  const [a,b] = await dispatchFieldParallel('quote', [{sourceId:'sina'}, {sourceId:'tencent'}], {
    sina: ctx => new Promise(() => ctx.signal?.addEventListener('abort', () => { aborted = true; })),
    tencent: async () => ({code, price:10, at})
  }, {code, now:at, timeoutMs:20});
  assert.equal(a.status, 'timeout');
  assert.equal(b.status, 'ok');
  assert.equal(aborted, true);
  const q = await fetchTencentQuote(key, {timeoutMs:20, expectedDate:date,
    fetchImpl: async () => ({ok:true, text:() => new Promise(()=>{})})});
  assert.equal(q.note, 'timeout');
  const minute = await fetchTencentMinute(key, {timeoutMs:20, expectedDate:date,
    fetchImpl: async () => ({ok:true, json:() => new Promise(()=>{})})});
  assert.notEqual(minute.status, 'ok');
});

test('MD11 存量异形键取最新值，迟到行不能回退缓存', () => {
  const current = {code, price:10, at};
  const existing = new Map([[key, {...current, at:at-2000}], [code, current]]);
  const m = mergeQuotes(existing, [{...current, at:at-1000, price:9}]);
  assert.equal(m.merged.get(key).price, 10);
  assert.equal(m.rejectedOld, 1);
  assert.equal(existing.size, 2);
});

test('MD10 失败重派后旧请求的重复回报不能代替备源完成分片', () => {
  const s = new BatchFailoverScheduler();
  s.enqueueFullMarket([code], at);
  const old = s.nextTask(at).task;
  s.reportResult(old.id, {ok:false}, at);
  const retry = s.nextTask(at+10).task;
  assert.equal(retry.isBackup, true);
  assert.equal(s.reportResult(old.id, {ok:true}, at+20).status, 'unknown-task');
  assert.equal(s.cycleStatus(at+20).complete, false);
  assert.equal(s.reportResult(retry.id, {ok:true}, at+30).status, 'ok');
});

test('MD02、MD12 腾讯批量拒绝串股、重复和未请求行，坏片不吞正常片', async () => {
  assert.equal(toSinaSymbol('920002'), 'bj920002');
  assert.equal(parseQuotesText(tencent({2:'000001'})).size, 0);
  assert.equal(parseQuotesText(tencent() + '\r\n' + tencent()).size, 0);
  assert.throws(() => chunk([], 0), RangeError);
  const res = await fetchQuotesBatch([key, 'sz000001'], {shardSize:1, intervalMs:0,
    fetchImpl: async url => {
      if (url.endsWith('sz000001')) throw new Error('offline');
      return {ok:true, text:async () => tencent()+'\n'+tencent({2:'600001'}).replace(key,'sh600001')};
    }});
  assert.deepEqual([...res.quotes.keys()], [key]);
  assert.deepEqual(res.missing, ['sz000001']);
  assert.equal(res.failedShards, 1);
});

test('主力万元转元，非法分钟、伪来源、跨证券与不同累计口径不能互证', () => {
  const rec = {code, date, time:'10:00', source:'eastmoney', unit:'wan-yuan',
    granularity:'minute', mainNet:100};
  assert.equal(normalizeMainFlow(rec).main.netYuan, 1000000);
  for (const bad of [{source:'constructor'}, {time:'09:70'}, {semantics:'daily-total'}])
    assert.equal(normalizeMainFlow({...rec, ...bad}).usable, false);
  for (const diff of [{code:'000001'}, {semantics:'incremental'}]) {
    const batch = normalizeMainFlowBatch([rec, {...rec, source:'tdx', ...diff}]);
    assert.notEqual(batch.groups.minute.agreement, 'agree');
    assert.equal(batch.groups.minute.mainRangeYuan, null);
  }
});

test('任务14 七档拒绝畸形日期、同刻重复、错档、异股和非数字量', () => {
  const row = {day:date+' 10:00', open:10, close:10, high:11, low:9, volume:100};
  const parse = rows => parseSinaKline(rows, key, 5, {now:date+' 10:10:00'});
  for (const bad of [{day:'2026-02-30 10:00'}, {day:date+' 09:70'}, {volume:null},
      {close:'0xa'}, {code:'000001'}, {symbol:'sz000001'}, {scale:60}])
    assert.equal(parse([{...row, ...bad}]).status, 'invalid');
  assert.equal(parse([row, {...row, day:row.day+':00'}]).status, 'invalid');
  const rows = Array.from({length:10}, (_, i) => ({...row, day:date+' 10:'+String(i*5).padStart(2,'0')}));
  const bars = parseSinaKline(rows, key, 5, {now:date+' 11:00:00'}).bars;
  assert.equal(bars[0].volumeHands, 1);
  const ev = multiTimeframeEvidence({5:bars, 15:bars, 30:{}, 60:[null]}, code, date+' 11:00:00');
  assert.deepEqual(ev.okScales, [5]);
  assert.equal(multiTimeframeEvidence({5:bars}, code, 'z').status, 'invalid');
});

import { parseMinuteFundFlow } from '../public/nova/muse-minute-fund-flow.mjs';

test('MD13、MD16、MD36 基础和重点观察不冒充即时单条确认，独立资金时标不借用现价', async () => {
  const record = {source:'eastmoney', code, granularity:'minute', date, time:'09:59',
    unit:'yuan', mainNet:100};
  const run = (scenario, age=0, symbolCount=1) => runRoutedCoreChain({
    code, scenario, symbolCount, now:at, targetDay:date, fields:['quote','mainForce'],
    coreArgs:{isTradingDay:true},
    runCoreChainImpl:async()=>({status:'ok',quote:{code,at,price:10}}),
    fetchersByField:{
      quote:{tencent:async()=>({code,price:10,at:at-age})},
      mainForce:{eastmoney:async()=>record}
    }
  });
  for (const [scenario,ms] of [['full-market-10m',600000],['focus-5-10s',10000],['decision-15s',15000]]) {
    const r = await run(scenario, ms);
    assert.equal(r.quote.status, 'ok');
    assert.equal(r.usableForDecision, scenario === 'decision-15s');
    assert.equal(r.mainForce.batch.groups.minute.records[0].time, '09:59');
    assert.equal((await run(scenario, ms + 1)).quote.status, 'missing');
  }
  assert.equal((await run('decision-15s',0,2)).usableForDecision, false);
  const gate = gateMainForceResults([{sourceId:'eastmoney', status:'ok', kind:'vendor-calculated',
    definition:'xlarge+large',unit:'yuan',granularity:'minute+daily',record:{...record, unit:'wan-yuan'}}],
    {scenario:'focus-5-10s',code,date});
  assert.equal(gate.verdict, 'undecided');
  const line = date+' 09:70,100,-50,-50,50,50';
  assert.equal(parseMinuteFundFlow({data:{code,klines:[line]}},code,date).status, 'invalid');
  const malformed = {data:{[key]:{data:{date:'20261218', data:['0970 10 1 1000']},
    qt:{[key]:['','',code]}}}};
  assert.equal(parseTencentMinute(malformed,key,date).status, 'invalid');
});

test('MD34–36 分钟仅发现，确认需要真实报价粒度，调用方不能延长15秒有效期', () => {
  const pts = Array.from({length:6}, (_,i)=>({code, price:10+i/10, at:at-(5-i)*60000,
    source:'tencent', granularity:'minute'}));
  const d = evaluateSpeedAnomaly(pts, {now:at+1000});
  assert.equal(d.isAnomaly, true);
  assert.equal(d.freshness.usableForConfirmation, false);
  const q = {code, price:10.6, at:at+10000, source:'sina', granularity:'quote'};
  assert.equal(confirmSpeedAnomaly(d, [...pts,q], {now:at+11000}).confirmed, true);
  const long = evaluateSpeedAnomaly(pts, {now:at+1000,confirmWindowMs:30000});
  const later = [...pts,{...q,at:at+20000}];
  assert.equal(confirmSpeedAnomaly(long, later, {now:at+21000}).confirmed,true);
  assert.equal(confirmSpeedAnomaly(long, later, {now:at+36000}).confirmed,false);
  assert.equal(confirmSpeedAnomaly(d, [...pts,q], {now:at+27000,decisionFreshMs:600000}).confirmed, false);
  assert.equal(assessPointFreshness(at, at+16000, {decisionFreshMs:30000,
    granularity:'quote'}).usableForConfirmation, false);
  assert.equal(confirmSpeedAnomaly(d, [...pts,{...q,source:null}], {now:at+11000}).confirmed, false);
  assert.equal(confirmSpeedAnomaly(d, [...pts,{...q,code:null}], {now:at+11000}).confirmed, false);
});


test('MD30 仅单条报价受15秒限制，分钟资金独立核未来、错日和未授权', async () => {
  const run = (end, flow={}) => runRoutedCoreChain({
    code, scenario:'decision-15s', symbolCount:1, now:at, targetDay:date,
    fields:['quote','mainForce'], coreArgs:{isTradingDay:true, decisionClock:()=>end},
    runCoreChainImpl:async()=>({status:'ok', quote:{code,at,price:10}}),
    fetchersByField:{
      quote:{tencent:async()=>({code,price:10,at})},
      mainForce:{eastmoney:async()=>({source:'eastmoney', code, date,
        time:'09:59', granularity:'minute', unit:'yuan', mainNet:100, ...flow})}
    }
  });
  assert.equal((await run(at+15000)).usableForDecision, true);
  assert.equal((await run(at+15001)).usableForDecision, false);
  assert.equal((await run(at-1)).usableForDecision, false);
  assert.equal((await run(at+1000, {at:at-60000})).usableForDecision, true);
  for (const flow of [{time:'10:01'}, {at:at+5000}, {date:'2026-12-17'}, {authorized:false}])
    assert.equal((await run(at+1000, flow)).usableForDecision, false);
});

test('任务14 周/月未完末根仅观察，真实月内快照不计入结构计算', () => {
  const row = {day:date,open:'10.120',high:'10.590',low:'10.030',close:'10.410',volume:'850613262'};
  const now = '2026-12-19 10:00:00';
  const history = Array.from({length:11}, (_,i) => {
    const day = new Date(Date.UTC(2026,i+1,0)).toISOString().slice(0,10);
    return {...row, day, close:'10.230'};
  });
  const p = parseSinaKline([...history,row],key,7200,{now});
  assert.equal(p.status, 'ok');
  assert.equal(p.incompleteLast, true);
  assert.equal(p.bars.at(-1).close, 10.41);
  assert.equal(p.bars.at(-1).barState, 'forming');
  const ev = multiTimeframeEvidence({7200:p.bars},code,now);
  assert.equal(ev.frames[7200].asOf, '2026-11-30 15:00:00');
  assert.equal(ev.frames[7200].metrics.close, 10.23);
  assert.equal(parseSinaKline([row],key,1200,{now}).incompleteLast,false);
  assert.equal(parseSinaKline([{...row,day:'2026-12-16'}],key,1200,{now}).incompleteLast,true);
  assert.equal(parseSinaKline([{...row,day:'2026-12-31'}],key,7200,
    {now:'2026-12-31 15:00:00'}).incompleteLast,false);
});

import {cardEvidenceRows,backtestFromSignal} from '../public/nova/muse-multitimeframe-kline.mjs';
test('EV13 缺压力、样本不满20根和缺档都必须显示未判定',()=>{
  const rows=Array.from({length:12},(_,i)=>({day:date+' 10:'+String(5*i).padStart(2,'0'),
    open:10+i/100,high:11+i/100,low:9+i/100,close:10+i/100,volume:100}));
  const now=date+' 11:00:00';
  const frame=parseSinaKline(rows,key,5,{now});
  const ev=multiTimeframeEvidence({5:frame.bars},code,now);
  const cards=cardEvidenceRows(ev);
  assert.match(cards[0].value,/突破未判定/);
  assert.match(cards[0].value,/假突破未判定/);
  assert.equal(ev.trendAligned,'未判定');
  assert.equal(cards.length,7);
  assert.match(cards[6].value,/未判定/);
  assert.equal(ev.structureVotes,0);
});
test('STR02 仅凭自报信号价的算术不能宣称已排除提示前涨幅',()=>{
  const r=backtestFromSignal([{code,signalPrice:10,prices:{T1:11}}]);
  assert.equal(r.rows[0].returns.T1,10);
  assert.equal(r.eligibleForStatistics,false);
  assert.notEqual(r.status,'ok');
});
