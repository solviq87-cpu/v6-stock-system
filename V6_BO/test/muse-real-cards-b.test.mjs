// 任务B 40卡真实历史核验专项：样本为 2026-12-19 实取的
// 2026-12-18 收盘真实回包原文（新浪/腾讯免费源，周六取数），
// 离线复跑不联网。adapter-mapped 不计真实回包签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRealSupplyB, verifyRealCardsB, parseSinaNames,
  REAL_CARDS_B_SUPPLY_MAP } from '../public/nova/muse-real-cards-b.mjs';

const SINA = [
 'var hq_str_sh000001="上证指数,3625.9458,3616.0424,3619.7400,3641.2367,3603.7343,0,0,423009350,620427172292,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2026-12-18,15:43:57,00,";',
 'var hq_str_sz399001="深证成指,10909.466,10813.229,10722.548,10917.909,10692.828,0.000,0.000,52137751434,726216304894.857,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,2026-12-18,15:00:03,00";',
 'var hq_str_sz399006="创业板指,2397.660,2366.471,2338.389,2397.760,2330.015,0.000,0.000,14750071103,332871281152.130,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,2026-12-18,15:00:03,00";',
 'var hq_str_sh600000="浦发银行,10.500,10.510,10.410,10.570,10.360,10.400,10.410,49476486,516867852.000,141400,10.400,80500,10.390,92400,10.380,171500,10.370,276100,10.360,261848,10.410,93600,10.420,73400,10.430,223900,10.440,137500,10.450,2026-12-18,15:34:58,00,D|2600|27066.00";',
 'var hq_str_sz000001="平安银行,11.750,11.780,11.700,11.800,11.700,11.690,11.700,144276738,1694614986.060,709900,11.690,1194200,11.680,352300,11.670,799600,11.660,820800,11.650,1240726,11.700,36500,11.710,11100,11.720,58300,11.730,49000,11.740,2026-12-18,16:30:00,00,D|25100|293670.000";',
 'var hq_str_sz300750="宁德时代,209.000,206.730,205.300,210.830,205.250,205.290,205.300,33635577,6974402496.030,6800,205.290,2600,205.280,100,205.270,1000,205.260,4600,205.250,29788,205.300,4500,205.310,400,205.320,3100,205.330,300,205.340,2026-12-18,16:29:30,00,D|32800|6733840.000";',
 'var hq_str_sh510300="沪深300ETF华泰柏瑞,4.078,4.069,4.078,4.098,4.051,4.077,4.078,3616433825,14715367199.000,112800,4.077,101200,4.076,344100,4.075,42800,4.074,179000,4.073,496000,4.078,612600,4.079,960300,4.080,129000,4.081,354900,4.082,2026-12-18,15:34:58,00,D|1377600|5617852.80";',
].join('\n');
const TENCENT = {
 sh000001: 'v_sh000001="1~上证指数~000001~3619.74~3616.04~3625.95~423009350~0~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~~20261218161427~3.70~0.10~3641.24~3603.73~3619.74/423009350/620427172292~423009350~62042717~0.87~16.46~~3641.24~3603.73~1.04~569442.36~634985.01~0.00~-1~-1~0.91~0~3623.80~~~~~~62042717.2292~0.0000~0~ ~ZS~-8.80~-0.26~~~~4258.86~3455.04~0.03~2.43~-6.60~4867031077777~~-12.86~-6.93~4867031077777~~~-6.62~0.09~~CNY~0~~0.00~0~";',
 sz399001: 'v_sz399001="51~深证成指~399001~10722.55~10813.23~10909.47~521377514~0~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~~20261218161406~-90.68~-0.84~10917.91~10692.83~10722.55/521377514/726216304895~521377514~72621630~2.11~33.37~~10917.91~10692.83~2.08~306479.24~359686.94~0.00~-1~-1~0.97~0~10811.57~~~~~~72621630.4895~0.0000~0~ ~ZS~-20.72~0.36~~~~16374.02~9979.06~0.20~4.55~-20.04~2472313362232~~-50.65~-21.20~2472313362232~~~-17.86~-0.03~~CNY~0~~0.00~0~";',
 sz399006: 'v_sz399006="51~创业板指~399006~2338.39~2366.47~2397.66~147500711~0~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~~20261218161421~-28.08~-1.19~2397.76~2330.01~2338.39/147500711/332871281152~147500711~33287128~2.70~42.06~~2397.76~2330.01~2.86~112579.05~141296.20~0.00~-1~-1~1.00~0~2365.82~~~~~~33287128.1152~0.0000~0~ ~ZS~-27.00~0.92~~~~4380.41~2155.01~-0.67~5.71~-29.10~545551391648~~5.91~-28.54~545551391648~~~-24.74~0.01~~CNY~0~~0.00~0~";',
 sh600000: 'v_sh600000="1~浦发银行~600000~10.41~10.51~10.50~494765~265285~229480~10.40~1414~10.39~805~10.38~924~10.37~1715~10.36~2761~10.41~2618~10.42~936~10.43~734~10.44~2239~10.45~1375~~20261218161449~-0.10~-0.95~10.57~10.36~10.41/494765/516867852~494765~51687~0.15~6.70~~10.57~10.36~2.00~3467.14~3467.14~0.46~11.56~9.46~0.81~-283~10.45~6.41~6.93~~~-0.15~51686.7852~2.7066~26~   A~GP-A~-13.39~0.29~4.03~6.17~0.50~12.06~8.07~0.00~-4.23~14.90~33305838300~33305838300~-1.82~7.99~33305838300~~~-8.36~-0.29~~CNY~0~___D__F__N~10.35~5767~";',
};
// 腾讯日K末25根真实行（2026-12-19 实取，未复权，量单位手）
const DAILY = {"code": 0, "data": {"sh600000": {"day": [["2026-11-16", "10.450", "10.780", "10.780", "10.390", "964157.000"], ["2026-11-17", "10.780", "10.860", "10.880", "10.730", "925247.000"], ["2026-11-18", "10.760", "10.720", "10.890", "10.680", "655271.000"], ["2026-11-19", "10.720", "10.700", "10.820", "10.610", "677634.000"], ["2026-11-20", "10.680", "10.870", "10.880", "10.600", "1008667.000"], ["2026-11-23", "10.800", "10.750", "10.860", "10.640", "785263.000"], ["2026-11-24", "10.620", "10.690", "10.750", "10.450", "724504.000"], ["2026-11-25", "10.740", "10.670", "10.790", "10.520", "717581.000"], ["2026-11-26", "10.680", "10.720", "10.720", "10.530", "526041.000"], ["2026-11-27", "10.690", "10.550", "10.720", "10.440", "798730.000"], ["2026-11-30", "10.480", "10.230", "10.550", "10.100", "1356664.000"], ["2026-12-01", "10.120", "10.260", "10.260", "10.030", "731915.000"], ["2026-12-02", "10.170", "10.260", "10.380", "10.100", "728977.000"], ["2026-12-03", "10.290", "10.350", "10.370", "10.170", "532203.000"], ["2026-12-04", "10.400", "10.410", "10.440", "10.150", "781019.000"], ["2026-12-07", "10.390", "10.420", "10.420", "10.240", "494189.000"], ["2026-12-08", "10.480", "10.270", "10.500", "10.180", "676756.000"], ["2026-12-09", "10.320", "10.320", "10.340", "10.120", "464737.000"], ["2026-12-10", "10.340", "10.270", "10.350", "10.190", "561570.000"], ["2026-12-11", "10.420", "10.380", "10.430", "10.240", "666009.000"], ["2026-12-14", "10.310", "10.180", "10.360", "10.110", "669309.000"], ["2026-12-15", "10.210", "10.320", "10.400", "10.150", "678084.000"], ["2026-12-16", "10.310", "10.400", "10.430", "10.240", "441482.000"], ["2026-12-17", "10.350", "10.510", "10.590", "10.300", "585117.000"], ["2026-12-18", "10.500", "10.410", "10.570", "10.360", "494765.000"]], "qt": {"sh600000": ["1", "浦发银行", "600000"]}}}};
const supply = () => buildRealSupplyB({ sinaText: SINA,
  tencentTexts: TENCENT, dailyPayload: DAILY,
  fetchedAt: '2026-12-19T13:22:35.212Z' });

const session = Object.freeze({ role: 'edit', authenticated: true });
const reviewArchive = (payload, opts = {}) => verifyRealCardsB(payload, { ...opts, session });

test('归档只接收已认证本人上下文，旧身份、载荷自报、矛盾会话及越界路由均不计入', () => {
  const s = supply();
  for (const ctx of [undefined, null, {role: 'edit'}, {session: {role:'edit'}},
    {session: {...session, role: 'view'}}, {session: {...session, sessionRole: 'view'}},
    {session: {...session, authenticated:'true'}}, {session: Object.create(session)},
    {session: { get role() { throw Error('no'); }, authenticated: true }}]) {
    const result = verifyRealCardsB({...s, session}, ctx);
    assert.deepEqual(result.fedRoutes, []);
    assert.equal(result.rawValued, 0);
    assert.equal(result.valued, 0);
    assert.equal(result.signoffDelta, 0);
  }
  s.payloadByRoute['/api/holdings'] = {items: []};
  s.payloadByRoute['/api/lock/status'] = {role: 'edit', hasViewPassword: true};
  const result = reviewArchive(s);
  assert.deepEqual(result.fedRoutes, ['/api/analyze','/api/kline','/api/search','/api/state']);
  assert.equal(result.retired, 4);
  assert.equal(result.perCard.flatMap(c => c.indicators.retiredFields).length, 4);
  assert.equal(result.valued + result.missing + result.undecided + result.retired,
    result.perCardIndicatorSum);
});

test('real-cards-b: 真实供数只喂行情可派生4路由,来源时点齐', () => {
  const s = supply();
  assert.deepEqual(Object.keys(s.payloadByRoute).sort(),
    ['/api/analyze', '/api/kline', '/api/search', '/api/state']);
  assert.equal(s.gaps.length, 0);
  assert.equal(s.quotes.length, 7);
  assert.ok(s.quotes.every(q => q.date === '2026-12-18' && q.price > 0));
  // 个股浦发银行和上证指数在本样本中均有两源一致的报价。
  assert.equal(s.quotes.find(q => q.key === 'sh600000').crossVerified, true);
  assert.equal(s.quotes.find(q => q.key === 'sh000001').source, 'sina-free');
  assert.equal(s.quotes.find(q => q.key === 'sh000001').crossVerified, true);
  assert.equal(parseSinaNames(SINA).sh600000, '浦发银行');
  assert.equal(s.dailyBars.lastDate, '2026-12-18');
  assert.equal(s.dailyBars.ma5, 10.364);
  assert.equal(s.dailyBars.ma20, 10.4185);
  const indices = s.payloadByRoute['/api/state'].dashboard.indices;
  assert.deepEqual(indices.map(q => [q.key, q.code, q.prevClose]), [
    ['sh000001', '000001', 3616.0424], ['sz399001', '399001', 10813.23],
    ['sz399006', '399006', 2366.47],
  ]);
  // 后两条新浪原文列数不足，价格及昨收来自同一腾讯行，名称沿用新浪行首。
  assert.deepEqual(indices.map(q => [q.source, q.nameSource, q.crossVerified]), [
    ['sina-free', 'sina-free', true], ['tencent-free', 'sina-free', false],
    ['tencent-free', 'sina-free', false],
  ]);
  assert.ok(indices.every(q => !Object.hasOwn(q, 'receivedAt')));
  assert.equal(indices[0].at, Date.parse('2026-12-18T15:43:57+08:00'));
  assert.equal(indices[1].at, Date.parse('2026-12-18T16:14:06+08:00'));
  assert.equal(indices[2].at, Date.parse('2026-12-18T16:14:21+08:00'));
  assert.equal(s.provenance['/api/kline'].quoteAtScope, 'focus-quote');
  const bars = s.payloadByRoute['/api/kline'].rows;
  assert.equal(bars.length, 25);
  bars.forEach((bar, i) => {
    assert.equal(bar.volumeUnit, 'shares');
    assert.equal(bar.volume, Number(DAILY.data.sh600000.day[i][5]) * 100);
  });
  for (const p of Object.values(s.provenance)) {
    assert.equal(p.backendResponse, false);
    assert.equal(p.tradeDay, '2026-12-18');
    assert.ok(Number.isFinite(p.quoteAt));
  }
  // 供数映射表覆盖全部已喂字段,不在表内不供
  assert.equal(Object.keys(REAL_CARDS_B_SUPPLY_MAP).length, 4);
});

test('real-cards-b: 40卡逐指标有值/缺失/未判定计数', () => {
  const r = reviewArchive(supply());
  assert.equal(r.cards, 40);
  assert.equal(r.perCardIndicatorSum, 297);
  assert.equal(r.rawValued, 42);
  assert.equal(r.uniqueRawValuedBindings, 27);
  assert.equal(r.valued, 42); // state5x4卡 + search5 + analyze8 + kline9
  assert.equal(r.uniqueValuedBindings, 27);
  assert.equal(r.missing, 251);
  assert.equal(r.undecided, 0);
  assert.equal(r.notePresent, 0);
  assert.equal(r.noteAbsent, 31);
  assert.deepEqual(r.reachedCards,
    ['C01', 'C02', 'C05', 'C06', 'C17', 'C38']);
  assert.deepEqual(r.fullyValuedCards, ['C05']);
  assert.equal(r.cardsWithNoIndicators.length, 18);
  assert.equal(r.responseVerifiedCards, 0);
  assert.equal(r.signoffDelta, 0);
  const c06 = r.perCard.find(c => c.cardId === 'C06');
  assert.equal(c06.indicators.valued, 17);
  assert.ok(c06.indicators.missingFields
    .includes('/api/kline rows[].amount')); // 日K无成交额不估算
  const c03 = r.perCard.find(c => c.cardId === 'C03');
  assert.equal(c03.indicators.valued, 0); // 池成员不以报价冒充
  assert.ok(c03.gapReasons[0].includes('池成员资格'));
  assert.ok(r.perCard.every(c => c.responseVerified === false));
});

test('real-cards-b: 旧映射裸值仍在，缺市场键和昨收或成交量单位不计证据', () => {
  const s = supply();
  for (const q of s.payloadByRoute['/api/state'].dashboard.indices) {
    delete q.key;
    delete q.prevClose;
    delete q.at;
    delete q.changePct;
  }
  for (const b of s.payloadByRoute['/api/kline'].rows) delete b.volumeUnit;
  const r = reviewArchive(s);
  assert.equal(r.rawValued, 42);
  assert.equal(r.uniqueRawValuedBindings, 27);
  assert.equal(r.valued, 37);
  assert.equal(r.uniqueValuedBindings, 25);
  assert.equal(r.missing, 252);
  assert.equal(r.undecided, 4);
  const changed = r.perCard.filter(c => c.indicators.rawValued !== c.indicators.valued);
  assert.deepEqual(changed.map(c => c.cardId), ['C01', 'C02', 'C06', 'C17', 'C38']);
  for (const {cardId, indicators:i} of changed) {
    const lost = i.rawValuedFields.filter(f => !i.valuedFields.includes(f));
    if (cardId === 'C06') {
      assert.deepEqual(lost, ['/api/kline rows[].volume']);
      assert.ok(i.missingFields.includes(lost[0]));
    } else {
      assert.deepEqual(lost, ['/api/state dashboard.indices[]']);
      assert.deepEqual(i.undecidedFields, [lost[0] + '(invalid)']);
    }
  }
  assert.equal(r.responseVerifiedCards, 0);
  assert.equal(r.signoffDelta, 0);
});

test('real-cards-b: 旧日期/空供数不冒充有值', () => {
  const stale = buildRealSupplyB({ sinaText: SINA.replaceAll('2026-12-18', '2026-12-17'),
    tencentTexts: {}, dailyPayload: null });
  assert.deepEqual(Object.keys(stale.payloadByRoute), []);
  assert.ok(stale.gaps.length >= 7);
  const r = reviewArchive(stale);
  assert.equal(r.valued, 0);
  assert.deepEqual(r.reachedCards, []);
  const empty = reviewArchive(null);
  assert.equal(empty.cards, 40);
  assert.equal(empty.valued, 0);
  assert.equal(empty.rawValued, 0);
  assert.equal(empty.missing, 293);
});

test('判定真源：supply 信封拒绝不喂卡不报有值', () => {
  const r = reviewArchive({ ok: false, tradeDay: '2026-12-18',
    payloadByRoute: { '/api/state': { dashboard: { indices: [] } } },
    provenance: {} });
  assert.equal(r.valued, 0);
  assert.equal(r.rawValued, 0);
  assert.deepEqual(r.fedRoutes, []);
});

test('real-cards-b: 被拒的模拟路由不进入原值与逐证据计数', () => {
  const s = supply();
  s.payloadByRoute['/api/state'].simulated = true;
  const r = reviewArchive(s);
  assert.equal(r.rawValued, 22);
  assert.equal(r.valued, 22);
  assert.deepEqual(r.reachedCards, ['C05', 'C06']);
  assert.equal(r.signoffDelta, 0);
});

test('real-cards-b: acquisition-time review separates the previous close from current observation',()=>{
 const s=supply(), now=Date.parse(s.fetchedAt);
 const r=reviewArchive(s,{now});
 assert.equal(reviewArchive(s).verificationScope,'historical-coverage-only');
 assert.equal(r.verificationScope,'dated-offline-review');
 assert.equal(r.checkedAt,now);
 assert.equal(r.uniqueReadBindings,181);
 assert.equal(r.rawValued,42);
 assert.equal(r.valued,38);
 assert.equal(r.uniqueValuedBindings,26);
 assert.equal(r.missing,251);
 assert.equal(r.undecided,4);
 assert.deepEqual(r.perCard.filter(c=>c.indicators.undecidedFields.includes('/api/state dashboard.observedAt(stale)'))
   .map(c=>c.cardId),['C01','C02','C17','C38']);
 assert.equal(r.canNotify,false);
 assert.equal(r.canTrade,false);
 assert.equal(r.signoffDelta,0);
 assert.equal(reviewArchive({...s,simulated:true},{now}).rawValued,0);
});

test('real-cards-b: archive provenance must not include rejected routes or top-level replay markers',()=>{
 const s=supply(),now=Date.parse(s.fetchedAt);
 for(const patch of [{status:'mock'},{replay:true},{demo:true},{isSimulated:true},{env:'test'},{real:false}]){
  const result=reviewArchive({...s,...patch},{now});
  assert.equal(result.rawValued,0,JSON.stringify(patch));
  assert.equal(result.valued,0);
  assert.deepEqual(result.fedRoutes,[]);
 }
 s.payloadByRoute['/api/state'].simulated=true;
 const filtered=reviewArchive(s,{now});
 assert.deepEqual(filtered.fedRoutes,['/api/analyze','/api/kline','/api/search']);
 assert.equal(filtered.valued,22);
 for(const card of filtered.perCard){
  assert.ok(!card.routes.fed.includes('/api/state'));
  assert.ok(!card.evidence.sources.some(id=>id.startsWith('/api/state=')));
 }
});

test('red team: rejected provenance or a mock status removes only the affected archive route',()=>{
 for(const route of ['/api/analyze','/api/search','/api/state','/api/kline']){
  for(const where of ['payload','source','getter']){
   const s=supply();
   if(where==='source')s.provenance[route].source='mock';
   if(where==='payload')s.payloadByRoute[route].status='mock';
   if(where==='getter')Object.defineProperty(s.provenance,route,{get(){throw Error('do not read');}});
   const r=reviewArchive(s,{now:Date.parse(s.fetchedAt)});
   assert.deepEqual(r.fedRoutes,Object.keys(s.payloadByRoute).filter(k=>k!==route).sort());
   assert.ok(r.valued<38);
   assert.equal(r.signoffDelta,0);
   for(const c of r.perCard)assert.ok(!c.evidence.sources.some(id=>id.startsWith(route+'=')));
  }
 }
});
