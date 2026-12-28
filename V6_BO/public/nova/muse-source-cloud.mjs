// 云厂商数据市场/插件路隔离适配器（第4轮，2026-12-19）。不接正式入口。
// 结论先行：六家云无一家自营授权明确的A股盘中批量行情；云市场均为第三方
// 卖家转售（阿里云:艾特阿尔法/ShowAPI/xhuabu等;华为云:怜花数科/极速数据;
// 腾讯云/火山:开发者社区软文+MCP广场第三方;百度:无股票API商城商品,仅教程;
// 京东云:智慧数据为宏观投研,无个股行情API商品)。上游未披露/疑似新浪腾讯
// 东财聚合,不算独立源;授权多写"仅学习分析,不得对外展示/需自取交易所授权"。
// 唯一免注册可用:经阿里百炼/腾讯云智能体/火山方舟插件接入的 ashareapi
// 免费端点(quote/kline/hot/market-overview/changedist),匿名5次/分、单次<=30条、
// 2000条/天(其文档口径,不同页面有出入)。实测2026-12-19(周六)quote返回
// 日级历史序列(最新2026-12-18),非盘中快照;source='multi'上游不透明。
// 定位:仅作日级校验/涨跌分布旁证,严禁冒充盘中实时/主力/异动/全市场批量。
// 主力资金/涨速/异动在其付费端点(Key,9.9元起),本适配器不调用付费端点。
import { payloadRejection } from './muse-wiring-state.mjs';
export const CLOUD_SOURCES = Object.freeze({
  ashareapiPlugin: {label:'A股数据API(云插件:百炼/腾讯云/火山方舟)', independent:false,
    upstream:'multi(自称70源自动切换,未披露名单)', auth:'免费端点免Key;授权未明示交易所授权',
    free:'匿名5次/分,<=30条/次,2000条/天(文档口径)', latency:'未承诺;实测elapsed 534ms(quote)/6ms(changedist,缓存疑似)'},
  aliyunMarket: {label:'阿里云云市场(第三方卖家)', independent:false,
    upstream:'未披露;字段序与新浪hq_str一致者疑似新浪上游', auth:'APPCODE;需购买/试用开通,部分商品2元/100次起',
    free:'部分商品50-100次试用(需阿里云账号开通)', latency:'商品页响应~3958ms(沪深港行情查询,近7天)'},
  huaweiMarket: {label:'华为云云商店(怜花数科/极速数据)', independent:false,
    upstream:'未披露', auth:'API网关鉴权;0元/100次试用规格需下单开通;明示仅学习分析不得交易',
    free:'0元/100次(需华为云账号)', latency:'未承诺'},
  tencentCloud: {label:'腾讯云(MCP广场/社区)', independent:false,
    upstream:'今日投资数据MCP(商业许可,需其Key)/xtick/itick等社区软文', auth:'第三方Key', free:'无自营免费额度', latency:'未承诺'},
  volcengine: {label:'火山引擎(社区/方舟插件)', independent:false,
    upstream:'itick/infoway/AllTick/CMES等第三方软文,非火山自营数据市场', auth:'第三方Token', free:'无自营免费额度', latency:'未承诺'},
  baiduCloud: {label:'百度智能云', independent:false, upstream:'无股票行情API商品(仅智能体教程,需自备数据源)',
    auth:'-', free:'-', latency:'-'},
  jdCloud: {label:'京东云', independent:false, upstream:'智慧数据=宏观/行业投研,无个股盘中行情API商品',
    auth:'商务合作', free:'-', latency:'-'},
});
const num=v=>{const n=Number(v);return Number.isFinite(n)?n:null;};
// 解析 ashareapi quote 信封 -> 日级记录(明确 granularity:'daily',无时刻)
export function parseAshareQuote(payload, code){
  if(!payload||payloadRejection(payload)||payload.ok!==true||!Array.isArray(payload.data)||!payload.data.length)
    return {status:'missing',code:code??null,granularity:'daily',rows:[],issues:['empty-or-not-ok']};
  const rows=payload.data.map(r=>({date:r.date??null,open:num(r.open),last:num(r.last),
    high:num(r.high),low:num(r.low),volumeHands:num(r.volume),amountYuan:num(r.amount),
    turnoverPct:num(r.turnover)})).filter(r=>r.date&&r.last!=null);
  if(!rows.length) return {status:'invalid',code,granularity:'daily',rows:[],issues:['no-valid-rows']};
  return {status:'ok',code,granularity:'daily',time:null,source:'ashareapi-plugin',
    upstream:payload.source??null,tier:payload.tier??null,latest:rows[0],rows,
    usableFor:['daily-cross-check'],notUsableFor:['intraday-realtime','main-flow','speed','anomaly','full-market-batch'],
    issues:[]};
}
export function parseAshareChangeDist(payload){
  const s=payload?.structured?.[0];
  if(!payload||payloadRejection(payload)||payload.ok!==true||!s) return {status:'missing',issues:['empty-or-not-ok']};
  return {status:'ok',source:'ashareapi-plugin',upstream:payload.source??null,
    up:num(s['上涨']),down:num(s['下跌']),flat:num(s['平盘']),limitUp:num(s['涨停']),
    limitDown:num(s['跌停']),suspended:num(s['停牌']),
    note:'全市场涨跌家数旁证;无数据日期字段,不得冒充盘中实时分布',issues:[]};
}
// 云市场付费/试用接口模板:无APPCODE一律禁用,不发请求(不注册不付费红线)
export function cloudMarketRequest(kind, params={}, appCode=null){
  if(!appCode) return {status:'disabled',kind,issues:['no-appcode-not-registered']};
  const map={
    aliyunBatch:{url:'https://xhuabu.market.alicloudapi.com/api/v2/quote/real',
      note:'阿里云A股实时行情(批量<=20只),价格单位厘;卖家上游未披露'},
    aliyunShowapiK:{url:'https://ali-stock.showapi.com/realtime-k',
      note:'ShowAPI沪深港K线;明示仅学习分析,需自取交易所授权'},
    huaweiLianhua:{url:'https://lhtygphqcx.apistore.huaweicloud.com/finance/global-index-price',
      note:'华为云怜花数科;0元/100次试用需开通;仅学习分析'},
  };
  const m=map[kind]; if(!m) return {status:'invalid',kind,issues:['unknown-kind']};
  return {status:'ready',kind,url:m.url,headers:{Authorization:`APPCODE ${appCode}`},
    params,note:m.note,independent:false};
}
export async function fetchAshareQuote(code,{fetchImpl=globalThis.fetch}={}){
  if(!/^(sh|sz|bj)\d{6}$/.test(code||'')) return {status:'invalid',code,issues:['bad-code']};
  try{
    const r=await fetchImpl(`https://api.ashareapi.com/v1/quote?code=${code}`);
    if(!r.ok) return {status:'missing',code,issues:[`http-${r.status}`]};
    return parseAshareQuote(await r.json(),code);
  }catch(e){return {status:'missing',code,issues:[String(e?.message||e)]};}
}
