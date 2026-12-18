// C类第三批：模块06雷达 + 模块01行情剩余。隔离纯函数，不改生产配置、不切正式源。
// 口径：原生 native / 计算 calculated / 估算 estimated / 缺失 missing(null) 严格区分，缺失不填零。
export const FRESH={fullMarketMs:600000,focusMinMs:5000,focusMaxMs:10000,decisionMs:15000};
const fin=v=>typeof v==='number'&&Number.isFinite(v);
export const miss=(reason)=>({value:null,kind:'missing',reason});
export const wrap=(value,kind,extra={})=>fin(value)?{value,kind,...extra}:miss('non-finite');

// 126数据源筛选：免费+授权明确+可达+字段覆盖才入选，授权不明排除
export function screenSources(sources=[]){
  const accepted=[],rejected=[];
  for(const s of sources){
    const reasons=[];
    if(!s||!s.id)reasons.push('no-id');
    if(s&&s.cost!=='free')reasons.push('not-free');
    if(s&&s.license!=='explicit')reasons.push('license-unclear');
    if(s&&s.reachable!==true)reasons.push('unreachable');
    if(s&&(!Array.isArray(s.fields)||!s.fields.length))reasons.push('no-fields');
    (reasons.length?rejected:accepted).push(reasons.length?{id:s?.id??null,reasons}:{...s,score:(s.fields.length)+(fin(s.latencyMs)&&s.latencyMs>=0?Math.max(0,10-s.latencyMs/1000):0)});
  }
  accepted.sort((a,b)=>b.score-a.score);
  return {accepted,rejected,total:sources.length};
}
// 多源融合：时效内中位数，偏差超阈降置信/缺失，不平均掩盖异常
export function fuseQuotes(inputs=[],now=Date.now(),tolPct=0.5){
  const fresh=inputs.filter(i=>i&&fin(i.price)&&i.price>0&&fin(i.at)&&now-i.at<=FRESH.decisionMs&&i.at<=now);
  if(!fresh.length)return {...miss('no-fresh-source'),stale:inputs.length};
  const codes=new Set(fresh.map(i=>i.code).filter(c=>c!=null));
  if(codes.size>1)return {...miss('cross-stock'),codes:[...codes]};
  const prices=fresh.map(i=>i.price).sort((a,b)=>a-b);
  const med=prices.length%2?prices[(prices.length-1)/2]:(prices[prices.length/2-1]+prices[prices.length/2])/2;
  const dev=Math.max(...prices.map(p=>Math.abs(p-med)/med*100));
  if(dev>tolPct)return {...miss('cross-source-conflict'),deviationPct:dev,sources:fresh.map(i=>i.source)};
  const kinds=new Set(fresh.map(i=>i.kind).filter(Boolean));
  const kind=fresh.length>1?'calculated':(kinds.has('estimated')?'estimated':kinds.has('calculated')?'calculated':'native');
  return {value:med,kind,confidence:kind==='estimated'?'low':dev<0.1?'high':'medium',sources:fresh.map(i=>i.source),deviationPct:dev};
}
// 故障切换+熔断半开
export function failoverState(state={},ok,now=Date.now()){
  const s={fails:0,openUntil:0,...state};
  if(ok)return {fails:0,openUntil:0,mode:'closed'};
  s.fails+=1;
  if(s.fails>=3)s.openUntil=now+Math.min(60000,5000*2**(s.fails-3));
  return {...s,mode:now<s.openUntil?'open':'half-open'};
}
export const canCall=(s={},now=Date.now())=>!(s.openUntil&&now<s.openUntil);
// 限频令牌桶
export function rateLimit(bucket={},now=Date.now(),cap=10,refillPerSec=2){
  const tokens=Math.min(cap,(bucket.tokens??cap)+Math.max(0,now-(bucket.at??now))/1000*refillPerSec);
  return tokens>=1?{allowed:true,tokens:tokens-1,at:now}:{allowed:false,tokens,at:now,retryMs:Math.ceil((1-tokens)/refillPerSec*1000)};
}
// 缓存：过期不冒充实时
export function cacheGet(entry,now=Date.now(),ttl=FRESH.decisionMs){
  if(!entry||!fin(entry.at)||!fin(entry.value))return miss('cache-empty');
  if(entry.at>now)return {...miss('cache-future'),ageMs:now-entry.at};
  const kind=['native','calculated','estimated'].includes(entry.kind)?entry.kind:'native';
  return now-entry.at<=ttl?{value:entry.value,kind,ageMs:now-entry.at}:{...miss('cache-stale'),ageMs:now-entry.at};
}
// 涨速：窗口起始价明确，过期报价不用
export function calcSpeed(series=[],windowMs=60000,now=Date.now()){
  const pts=series.filter(p=>p&&fin(p.price)&&p.price>0&&fin(p.at)&&p.at<=now&&now-p.at<=windowMs).sort((a,b)=>a.at-b.at);
  if(pts.length<2)return miss('insufficient-series');
  if(new Set(pts.map(p=>p.code).filter(c=>c!=null)).size>1)return miss('cross-stock');
  if(now-pts[pts.length-1].at>FRESH.decisionMs)return miss('latest-stale');
  const a=pts[0],b=pts[pts.length-1];
  if(b.at-a.at<1000)return miss('window-too-short');
  return wrap((b.price/a.price-1)*100,'calculated',{windowMs:b.at-a.at});
}
// 主力资金：逐笔+方向+大单阈值明确才native方向口径，否则估算/缺失
export function mainFundFlow(trades=[],threshold=null){
  if(!Array.isArray(trades)||!trades.length||!fin(threshold)||threshold<=0)return miss('no-trades-or-threshold');
  if(new Set(trades.map(t=>t?.code).filter(c=>c!=null)).size>1)return miss('cross-stock');
  let net=0,seen=0,dirKnown=true,partial=false;
  for(const t of trades){if(!t||!fin(t.amount)||t.amount<0){partial=true;continue;}if(t.amount<threshold)continue;seen++;
    if(t.side==='buy')net+=t.amount;else if(t.side==='sell')net-=t.amount;else dirKnown=false;}
  if(!seen)return miss('no-large-trades');
  return wrap(net,dirKnown&&!partial?'calculated':'estimated',{largeCount:seen,threshold,partial});
}
// 盘口委比/价差：同刻档位，缺档缺失
export function orderBook(book={}){
  const bids=(book.bids||[]).filter(x=>x&&fin(x.price)&&x.price>0&&fin(x.vol)&&x.vol>=0).sort((a,b)=>b.price-a.price);
  const asks=(book.asks||[]).filter(x=>x&&fin(x.price)&&x.price>0&&fin(x.vol)&&x.vol>=0).sort((a,b)=>a.price-b.price);
  if(!bids.length||!asks.length)return miss('book-incomplete');
  if(bids[0].price>=asks[0].price)return miss('book-crossed');
  const bv=bids.reduce((s,x)=>s+x.vol,0),av=asks.reduce((s,x)=>s+x.vol,0);
  if(bv+av===0)return miss('book-empty');
  return {value:(bv-av)/(bv+av)*100,kind:'calculated',spread:asks[0].price-bids[0].price,bidVol:bv,askVol:av};
}
// 板块异动：覆盖率阈值，停牌不按零涨幅
export function sectorMove(members=[],minCoverage=0.7){
  const all=members.length,valid=members.filter(m=>m&&fin(m.pct)&&m.suspended!==true);
  if(!all||valid.length/all<minCoverage)return {...miss('coverage-low'),coverage:all?valid.length/all:0};
  const avg=valid.reduce((s,m)=>s+m.pct,0)/valid.length;
  const breadth=valid.filter(m=>m.pct>0).length/valid.length*100;
  return {value:avg,kind:'calculated',breadth,coverage:valid.length/all,count:valid.length};
}
export const volumeRatio=(curPerMin,basePerMin)=>fin(curPerMin)&&curPerMin>=0&&fin(basePerMin)&&basePerMin>0?wrap(curPerMin/basePerMin,'calculated'):miss('base-missing');
export const turnover=(volShares,floatShares)=>fin(volShares)&&volShares>=0&&fin(floatShares)&&floatShares>0?wrap(volShares/floatShares*100,'calculated'):miss('float-shares-missing');
// 调度时效判定
export function scheduleDue(lastAt,now,kind){
  const interval=kind==='full'?FRESH.fullMarketMs:kind==='focus'?FRESH.focusMaxMs:FRESH.decisionMs;
  if(!fin(lastAt))return {due:true,reason:'never'};
  return {due:now-lastAt>=interval,ageMs:now-lastAt,intervalMs:interval};
}
export const decisionFresh=(at,now=Date.now())=>fin(at)&&at<=now&&now-at<=FRESH.decisionMs;
// 雷达事件去重+时效分级
export function radarEvents(events=[],now=Date.now()){
  const seen=new Map();
  for(const e of events){if(!e||!e.code||!e.type||!fin(e.at))continue;
    const k=`${e.code}|${e.type}`;const prev=seen.get(k);
    const rank=x=>x.at>now?0:1;
    if(!prev||rank(e)>rank(prev)||(rank(e)===rank(prev)&&e.at>prev.at))seen.set(k,e);}
  return [...seen.values()].map(e=>({...e,freshness:e.at>now?'future':now-e.at<=FRESH.decisionMs?'fresh':now-e.at<=300000?'recent':'stale'}))
    .sort((a,b)=>b.at-a.at);
}
