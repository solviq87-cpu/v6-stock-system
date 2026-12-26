// 40卡组 C1：C03/C04/C22/C31/C37/C39 + UI05/MD17/MD18 公开供数逐卡证据。
// 口径：公开源只作 adapter-mapped 证据，不冒充后端回包/正式签收；
// 后端真值缺失逐卡登记 lastStep，countsAsReal=false、转完整恒0待中央裁决。
import { auditMarketTimeliness } from './muse-batch82-market-timeliness.mjs';
import { produceC6Item } from './muse-p3bc21-producer.mjs';
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';
const rejected = v => !!(payloadRejection(v) || simulatedMarker(v));

export const C1_IDS = Object.freeze(['C03','C04','C22','C31','C37','C39','UI05','MD17','MD18']);
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const fin = v => typeof v === 'number' && Number.isFinite(v);

// MD17：逐源登记。授权未 explicit 的源如实标 unverified，不送审 pass。
export const MD17_SOURCES = Object.freeze([
  { id:'eastmoney-push2ex', kind:'free-alternative', docUrl:'https://push2ex.eastmoney.com/', license:'unverified', cost:'free', sampleSize:3, checkedAt:'2026-12-19', note:'公开网页接口，无开放授权声明' },
  { id:'tencent-qt', kind:'free-alternative', docUrl:'https://qt.gtimg.cn/', license:'unverified', cost:'free', sampleSize:4605, checkedAt:'2026-12-19', note:'公开行情接口，授权未明示' },
  { id:'sina-hq', kind:'free-alternative', docUrl:'https://hq.sinajs.cn/', license:'unverified', cost:'free', sampleSize:5582, checkedAt:'2026-12-19', note:'用户协议限制未授权抓取，见13号行业裁决' },
  { id:'sse-official', kind:'official', docUrl:'https://www.sse.com.cn/', license:'unverified', cost:'free', sampleSize:1, checkedAt:'2026-12-19', note:'两融日频官方发布，复用授权未明示' },
]);

export function buildC1Evidence(input={}) {
  // batch96: input=null 解构抛错;池 total 负/小数/天文、天文
  // 日线数组、畸形 nowMs 此前照单进证据/审计。
  const { pools=null, klineDays=null, tradingDays=null, ui05Input=null,
    nowMs: nowIn=Date.now() } =
    input && typeof input === 'object' ? input : {};
  const nowMs = fin(nowIn) && nowIn > 0 &&
    nowIn <= 4102444800000 ? nowIn : Date.now();
  const rows = [];
  const poolOk = !rejected(pools) && isObj(pools) && ['zt','zb','dt'].every(k=>isObj(pools[k]) && Number.isSafeInteger(pools[k].total) && pools[k].total >= 0 && pools[k].total <= 10000);
  rows.push({ id:'C03', name:'机会池（七池）',
    publicEvidence: poolOk ? { zt:pools.zt.total, zb:pools.zb.total, dt:pools.dt.total,
      complete:['zt','zb','dt'].every(k=>pools[k].complete===true),
      scope:'eastmoney-push2ex 外部三池，非后端七池成员资格' } : null,
    state: poolOk ? 'public-partial' : 'missing',
    lastStep:'后端七池 quant/auction/intraday/wash/preseal/shortline/matches 成员资格+分母+分页回包；marketFrozen 判定真源修复后恢复供数' });
  rows.push({ id:'C04', name:'竞价复盘', publicEvidence:null, state:'missing',
    lastStep:'后端 auction-log/auction-review/review-detail 冻结信号逐股回包；公开源无竞价冻结真值，不以开盘价冒充' });
  rows.push({ id:'C22', name:'历史回测', publicEvidence:{ localReplay:'distill15 真实60根K隔离回放已通（15号）' },
    state:'public-partial', lastStep:'后端 POST /api/backtest 启动+result 回包、任务身份归属' });
  rows.push({ id:'C31', name:'缓存磁盘实验', publicEvidence:{ localCache:'正式入口共享 MaterializedCache 三面同实例（04号 MD30/SYS38）' },
    state:'public-partial', lastStep:'后端 cache-scan/cache-ledger/disk-* 回包与写入回读' });
  rows.push({ id:'C37', name:'决策中心与每日选股复盘',
    publicEvidence: poolOk ? { reviewPools:{ zt:pools.zt.total, zb:pools.zb.total, dt:pools.dt.total },
      scope:'公开复盘池计数，非决策批次/freezeHash 真值' } : null,
    state: poolOk ? 'public-partial' : 'missing',
    lastStep:'后端 decision-center cards/conclusions/qualityByCode+pick-review 首次提示凭据' });
  rows.push({ id:'C39', name:'投资助手', publicEvidence:null, state:'missing',
    lastStep:'后端 investment-assistant preferences/deliveryReadiness/history 回包；不以空历史冒充未发送' });
  const ui05 = rejected(ui05Input) ? { state:'rejected', issues:['判定真源拒绝 ui05Input'] }
    : produceC6Item('UI05', { nowMs, ui05Input });
  rows.push({ id:'UI05', name:'市场→池→个股→K线流程', publicEvidence:{ state:ui05.state, issues:ui05.issues ?? [] },
    state: ui05.state==='offline-ready' ? 'public-partial' : 'missing',
    lastStep:'正式入口真实回包+真机复跑归档' });
  const md17 = auditMarketTimeliness('MD17', { sources: MD17_SOURCES.map(s=>({...s})) }, {});
  rows.push({ id:'MD17', name:'数据源官方文档/授权核查',
    publicEvidence:{ sources:MD17_SOURCES.length, auditState:md17.state ?? md17.verdict ?? null,
      unverified:MD17_SOURCES.filter(s=>s.license!=='explicit').map(s=>s.id) },
    state:'public-partial', lastStep:'任一源取得 explicit 授权证据或所有者自备映射确认权利来源' });
  let md18 = null;
  if (Array.isArray(klineDays) && Array.isArray(tradingDays) &&
      klineDays.length <= 10000 && tradingDays.length <= 10000)
    md18 = auditMarketTimeliness('MD18', { tradingDays, barDays:klineDays }, { today:'2026-12-19' });
  rows.push({ id:'MD18', name:'历史日线连续性',
    publicEvidence: md18 ? { auditState:md18.state ?? md18.verdict ?? null, bars:klineDays.length, tradingDays:tradingDays.length } : null,
    state: md18 ? 'public-partial' : 'missing',
    lastStep:'全市场逐股日线补齐分母（现仅样本股连续性）' });
  return { ids:[...C1_IDS], rows,
    counts:{ total:9, publicPartial:rows.filter(r=>r.state==='public-partial').length,
      missing:rows.filter(r=>r.state==='missing').length, converted:0 },
    countsAsReal:false, signoffDelta:0, acceptance:'not-formally-accepted' };
}

const HEADERS = { 'User-Agent':'Mozilla/5.0', Referer:'https://quote.eastmoney.com/' };
async function fetchEmPool(fetchFn, kind, sort, tradeDay) {
  const url='https://push2ex.eastmoney.com/getTopic'+`${kind}Pool?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&Pageindex=0&pagesize=200&sort=${sort}&date=${tradeDay.replaceAll('-','')}`;
  const r=await fetchFn(url,{headers:HEADERS,signal:AbortSignal.timeout(20000)});
  if(!r||r.ok!==true) throw new Error(`HTTP ${r?.status} ${kind}`);
  const j=await r.json();
  if (rejected(j)) throw new Error(`判定真源拒绝 ${kind} 回包`);
  if (Array.isArray(j?.data?.pool) && j.data.pool.length > 10000)
    throw new Error(`pool-oversize ${kind}`);
  const rows=Array.isArray(j?.data?.pool)?j.data.pool.filter(x=>/^\d{6}$/.test(x?.c??'')):[];
  const total=Number.isSafeInteger(j?.data?.tc) && j.data.tc >= 0 &&
    j.data.tc <= 10000 ? j.data.tc : null;
  return { total, rows:rows.length, complete: total===rows.length };
}
export async function fetchC1Public(input={}) {
  // batch96: input=null 解构抛错;不存在日历日/畸形 tradeDay
  // 此前拼 URL 真发请求。
  const { fetchFn=fetch, tradeDay='2026-12-18' } =
    input && typeof input === 'object' ? input : {};
  const errors=[]; let pools=null;
  const dayOk = typeof tradeDay === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(tradeDay) &&
    new Date(`${tradeDay}T00:00:00Z`).toISOString().slice(0, 10) === tradeDay;
  if (!dayOk || typeof fetchFn !== 'function')
    errors.push('tradeDay/fetchFn-invalid');
  else try { pools={ zt:await fetchEmPool(fetchFn,'ZT','fbt:asc',tradeDay),
    zb:await fetchEmPool(fetchFn,'ZB','fbt:asc',tradeDay),
    dt:await fetchEmPool(fetchFn,'DT','fund:asc',tradeDay) }; }
  catch(e){ errors.push(String(e?.message??e).slice(0, 200)); }
  return { tradeDay, pools, errors, fetchedAt:new Date().toISOString() };
}
