// C类第三批：模块06雷达 + 模块01行情剩余。隔离纯函数，不改生产配置、不切正式源。
// 口径：原生 native / 计算 calculated / 估算 estimated / 缺失 missing(null) 严格区分，缺失不填零。
export const FRESH=Object.freeze({fullMarketMs:600000,focusMinMs:5000,focusMaxMs:10000,decisionMs:15000});
import {payloadRejection,simulatedMarker,isNegativeBasisText,rowRejection} from './muse-wiring-state.mjs';
import {stripSensitive,redactText} from './muse-wiring-sensitive.mjs';
const fin=v=>typeof v==='number'&&Number.isFinite(v);
export const miss=(reason)=>({value:null,kind:'missing',reason});
export const wrap=(value,kind,extra={})=>fin(value)?{value,kind,...extra}:miss('non-finite');

// 126数据源筛选：免费+授权明确+可达+字段覆盖才入选，授权不明排除
// 源标识归一（batch21 A-H5）：别名同源不计独立源
export function normalizeSourceId(id){
  if(typeof id!=='string')return ''; // batch89: 非字符串不强转造 id
  const t=id.trim().toLowerCase().replace(/[\s_-]+/g,'')
    .replace(/(财经网|财经|行情网|行情|网)$/,'');
  const ALIAS={tencent:'tencent','腾讯':'tencent','腾讯行情':'tencent',qq:'tencent',
    sina:'sina','新浪':'sina','新浪行情':'sina',
    eastmoney:'eastmoney','东方财富':'eastmoney','东财':'eastmoney',
    ths:'ths','同花顺':'ths',tdx:'tdx','通达信':'tdx',
    futu:'futu','富途':'futu',wind:'wind','万得':'wind'};
  return Object.hasOwn(ALIAS,t)?ALIAS[t]:t; // batch89: 'constructor' 此前取原型链函数
}
export function screenSources(sources=[]){
  if(!Array.isArray(sources))return{accepted:[],rejected:[],total:0};
  const accepted=[],rejected=[],seenIds=new Set();
  for(const s of sources){
    const reasons=[];
    if(!s||typeof s.id!=='string'||!s.id.trim())reasons.push('no-id'); else if(seenIds.has(normalizeSourceId(s.id)))reasons.push('duplicate-id'); else seenIds.add(normalizeSourceId(s.id));
    if(s&&s.latencyMs!=null&&(!fin(s.latencyMs)||s.latencyMs<0))reasons.push('latency-invalid');
    if(s&&Array.isArray(s.fields)&&(new Set(s.fields).size!==s.fields.length||s.fields.some(f=>!f||typeof f!=='string')))reasons.push('fields-invalid');
    // batch23 M4：evidence 须为有意义非否定字符串（evidence:123 不接受）
    if(s&&(typeof s.evidence!=='string'||!s.evidence.trim()||
      isNegativeBasisText(s.evidence)))reasons.push('evidence-missing');
    if(s&&simulatedMarker(s))reasons.push('simulated-source');
    if(s&&s.cost!=='free')reasons.push('not-free');
    if(s&&s.license!=='explicit')reasons.push('license-unclear');
    if(s&&s.reachable!==true)reasons.push('unreachable');
    if(s&&(!Array.isArray(s.fields)||!s.fields.length))reasons.push('no-fields');
    (reasons.length?rejected:accepted).push(reasons.length?{id:s?.id??null,reasons}
      :stripSensitive({id:s.id,cost:s.cost,license:s.license,reachable:s.reachable,
        fields:s.fields,latencyMs:s.latencyMs??null,evidence:s.evidence,
        score:(s.fields.length)+(fin(s.latencyMs)&&s.latencyMs>=0?Math.max(0,10-s.latencyMs/1000):0)}));
  }
  accepted.sort((a,b)=>b.score-a.score);
  return {accepted,rejected,total:sources.length};
}
// 多源融合：时效内中位数，偏差超阈降置信/缺失，不平均掩盖异常
export function fuseQuotes(inputs=[],now=Date.now(),tolPct=0.5,expectedCode){
  if(!Array.isArray(inputs)||!fin(now)||!fin(tolPct)||tolPct<0||tolPct>10)return miss('input-invalid');
  // batch24a M3：数字型代码不判 native（前导零股无法表达、类型串股）
  if(inputs.some(i=>!i||typeof i.code!=='string'||!/^\d{6}$/.test(i.code)))return miss('code-missing');
  const codes=new Set(inputs.map(i=>i.code));
  if(codes.size>1||(expectedCode&&!codes.has(expectedCode)))return {...miss('cross-stock'),codes:[...codes]};
  const bySource=new Map();
  // batch23 H2：模拟源参与融合一律降级 estimated/low，不 calculated/high
  // 不原生（batch22 kind simulated→estimated 口径保留值供联调标注）。
  const srcOk=s=>typeof s==='string'&&s.replace(/[\s\u200b-\u200f\ufeff]/g,'')!=='';
  for(const i of inputs){if(!payloadRejection(i)&&fin(i.price)&&i.price>0&&fin(i.at)&&i.at<=now&&now-i.at<=FRESH.decisionMs&&srcOk(i.source)){const sid=normalizeSourceId(i.source);const prev=bySource.get(sid);if(!prev||i.at>prev.at)bySource.set(sid,i);}}
  const fresh=[...bySource.values()];
  if(!fresh.length)return {...miss('no-fresh-source'),stale:inputs.length};
  if(fresh.some(i=>fin(i.prevClose)&&i.prevClose>0&&Math.abs(i.price/i.prevClose-1)>0.21))return miss('price-out-of-band');
  const prices=fresh.map(i=>i.price).sort((a,b)=>a-b);
  const med=prices.length%2?prices[(prices.length-1)/2]:(prices[prices.length/2-1]+prices[prices.length/2])/2;
  const dev=Math.max(...prices.map(p=>Math.abs(p-med)/med*100));
  if(dev>tolPct)return {...miss('cross-source-conflict'),deviationPct:dev,sources:fresh.map(i=>i.source)};
  // batch21 A-H4：kind 归一 trim/大小写，任一 estimated 参与不得原生/计算
  const kindOf=i=>{const k=String(i.kind??'').trim().toLowerCase().replace(/[\s_-]+/g,'');
    return k.startsWith('estim')||k==='estimate'?'estimated'
      :k.startsWith('calc')?'calculated':k.startsWith('native')||k==='real'||k==='live'?'native':'unknown';};
  // batch22 H6：kind simulated/approx/未知非空一律 estimated，不冒充原生
  const kindEstimated=fresh.some(i=>kindOf(i)==='estimated'||
    (kindOf(i)==='unknown'&&i.kind!=null&&String(i.kind).trim()!==''));
  const anyEstimated=kindEstimated||fresh.some(i=>simulatedMarker(i));
  const anyUnknown=anyEstimated;
  return {value:med,kind:anyEstimated?'estimated':fresh.length>1?'calculated':'native',
    confidence:fresh.length<2||anyEstimated||anyUnknown?'low':dev<0.1?'high':'medium',
    sources:fresh.map(i=>i.source),deviationPct:dev,code:[...codes][0],kindEstimated,
    estimatedSources:fresh.filter(i=>simulatedMarker(i)||(kindOf(i)!=='native'&&kindOf(i)!=='calculated')).map(i=>i.source)};
}
// 故障切换+熔断半开
export function failoverState(state={},success,now=Date.now()){
  const s={fails:0,openUntil:0,...state};
  // batch24a M3：success 严格布尔——'false'/1 等真值字符串不得当
  // 成功重置熔断；fails 非有限数归零重计不产 NaN 状态。
  if(!Number.isFinite(s.fails)||s.fails<0)s.fails=0;
  if(!fin(now))return {...s,mode:'open',reason:'now-invalid'};
  if(s.openUntil!=null&&(!fin(s.openUntil)||s.openUntil<0))
    return {...s,mode:'open',reason:'state-invalid'};
  if(typeof success!=='boolean')return {...s,mode:s.openUntil&&now<s.openUntil?'open':'half-open',reason:'success-invalid'};
  if(success&&!(s.openUntil&&now<s.openUntil))return {fails:0,openUntil:0,mode:'closed'};
  if(success)return {...s,mode:'open',reason:'cooldown-not-elapsed'};
  s.fails+=1;
  if(s.fails>=3)s.openUntil=now+Math.min(60000,5000*2**(s.fails-3));
  return {...s,mode:now<s.openUntil?'open':'half-open'};
}
export const canCall=(s={},now=Date.now())=>fin(now)&&!(s.openUntil!=null&&(!fin(s.openUntil)||now<s.openUntil));
// 限频令牌桶
export function rateLimit(bucket={},now=Date.now(),cap=10,refillPerSec=2){ if(!bucket||typeof bucket!=='object'||Array.isArray(bucket)||!fin(now)||!fin(cap)||cap<=0||!fin(refillPerSec)||refillPerSec<=0||(bucket.tokens!=null&&(!fin(bucket.tokens)||bucket.tokens<0))||(bucket.at!=null&&!fin(bucket.at)))return{allowed:false,tokens:null,retryMs:null,reason:'input-invalid'};
  const tokens=Math.min(cap,(bucket.tokens??cap)+Math.max(0,now-(bucket.at??now))/1000*refillPerSec);
  return tokens>=1?{allowed:true,tokens:tokens-1,at:now}:{allowed:false,tokens,at:now,retryMs:Math.ceil((1-tokens)/refillPerSec*1000)};
}
// 缓存：过期不冒充实时
export function cacheGet(entry,now=Date.now(),ttl=FRESH.decisionMs){
  if(!entry||payloadRejection(entry)||!fin(entry.at)||!fin(entry.value))return miss('cache-empty');
  if(entry.at>now)return {...miss('cache-future'),ageMs:now-entry.at};
  // batch23 H2：模拟缓存降级 estimated 不冒充 native
  const kind=simulatedMarker(entry)?'estimated'
    :['native','calculated','estimated'].includes(entry.kind)?entry.kind
    :(entry.kind!=null&&String(entry.kind).trim()!==''?'estimated':'native');
  const effTtl=fin(ttl)&&ttl>0?Math.min(ttl,FRESH.fullMarketMs):FRESH.decisionMs;
  return now-entry.at<=effTtl?{value:entry.value,kind,ageMs:now-entry.at}:{...miss('cache-stale'),ageMs:now-entry.at};
}
// 涨速：窗口起始价明确，过期报价不用
export function calcSpeed(series=[],windowMs=60000,now=Date.now()){
  if(!Array.isArray(series)||!fin(now)||!fin(windowMs)||windowMs<=0)return miss('input-invalid');
  const pts=series.filter(p=>p&&!payloadRejection(p)&&!simulatedMarker(p)&&fin(p.price)&&p.price>0&&fin(p.at)&&p.at<=now&&now-p.at<=windowMs).sort((a,b)=>a.at-b.at);
  if(pts.length<2)return miss('insufficient-series');
  // batch24a M3：代码有无混杂即串股不可证（缺代码点可能属他股）；
  // 全无代码是调用方单股上下文旧契约不误杀，全有代码须同股。
  const coded=pts.filter(p=>p.code!=null);
  if(coded.length&&coded.length!==pts.length)return miss('cross-stock');
  if(coded.some(p=>typeof p.code!=='string'||!/^\d{6}$/.test(p.code))||
     new Set(coded.map(p=>p.code)).size>1)return miss('cross-stock');
  // batch89: 相邻跳变>50%/同刻冲突此前产出涨速(与 radar 离线同口径)
  for(let i=1;i<pts.length;i++){
    if(pts[i].at===pts[i-1].at&&pts[i].price!==pts[i-1].price)return miss('same-time-conflict');
    if(Math.abs(pts[i].price/pts[i-1].price-1)>0.5)return miss('price-jump-invalid');
  }
  if(now-pts[pts.length-1].at>FRESH.decisionMs)return miss('latest-stale');
  const a=pts[0],b=pts[pts.length-1];
  if(b.at-a.at<1000)return miss('window-too-short');
  // Divide only once at the threshold (5 -> 4.9 is exactly -2%).
  // Preserve finer inputs instead of rounding an actual near miss to a hit.
  const scale=1e6,start=Math.round(a.price*scale),end=Math.round(b.price*scale);
  const change=(end-start)*100;
  const exact=Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&Number.isSafeInteger(change)
    &&start/scale===a.price&&end/scale===b.price;
  return wrap(exact?change/start:(b.price/a.price-1)*100,'calculated',{windowMs:b.at-a.at});
}
// 主力资金：逐笔+方向+大单阈值明确才native方向口径，否则估算/缺失
export function mainFundFlow(trades=[],threshold=null){
  if(!Array.isArray(trades)||!trades.length||!fin(threshold)||threshold<=0)return miss('no-trades-or-threshold');
  if(new Set(trades.map(t=>t?.code).filter(c=>c!=null)).size>1)return miss('cross-stock');
  let net=0,seen=0,dirKnown=true,partial=false;
  for(const t of trades){if(!t||simulatedMarker(t)||rowRejection(t)||payloadRejection(t)||!fin(t.amount)||t.amount<0){partial=true;continue;}if(t.amount<threshold)continue;seen++;
    if(t.side==='buy')net+=t.amount;else if(t.side==='sell')net-=t.amount;else dirKnown=false;}
  if(!seen)return miss('no-large-trades');
  if(!dirKnown)return {...miss('direction-unknown'),largeCount:seen,threshold};
  if(trades.some(x=>x&&fin(x.amount)&&x.amount>=threshold&&(typeof x.code!=='string'||!/^\d{6}$/.test(x.code))))return miss('code-missing');
  return wrap(net,partial?'estimated':'calculated',{largeCount:seen,threshold,partial});
}
// 盘口委比/价差：同刻档位，缺档缺失
export function orderBook(book={},now=Date.now()){
  if(!book||typeof book!=='object'||simulatedMarker(book)||payloadRejection(book)||!Array.isArray(book.bids)||!Array.isArray(book.asks)||!/^\d{6}$/.test(book.code??'')||!fin(book.at)||book.at>now||now-book.at>15000)return miss('book-invalid-or-stale');
  // batch25a：畸形档位不静默过滤冒充完整盘口；零量档不作最优价
  const lvlOk=x=>x&&typeof x==='object'&&fin(x.price)&&x.price>0&&Number.isSafeInteger(x.vol)&&x.vol>=0; // batch89: 小数档量不冒充盘口
  if(!book.bids.every(lvlOk)||!book.asks.every(lvlOk))return miss('book-level-invalid');
  const bids=book.bids.filter(x=>x.vol>0).sort((a,b)=>b.price-a.price);
  const asks=book.asks.filter(x=>x.vol>0).sort((a,b)=>a.price-b.price);
  if(!bids.length||!asks.length)return miss('book-incomplete');
  bids.sort((a,b)=>b.price-a.price);asks.sort((a,b)=>a.price-b.price);
  if(asks[0].price<bids[0].price)return miss('book-crossed');
  if(bids[0].price>=asks[0].price)return miss('book-crossed');
  // batch89: 买卖价差超涨跌停带宽(>21%中价)非同一真实盘口
  if((asks[0].price-bids[0].price)/((asks[0].price+bids[0].price)/2)>0.21)return miss('book-spread-invalid');
  const bv=bids.reduce((s,x)=>s+x.vol,0),av=asks.reduce((s,x)=>s+x.vol,0);
  if(bv+av===0)return miss('book-empty');
  return {value:(bv-av)/(bv+av)*100,kind:'calculated',spread:asks[0].price-bids[0].price,bidVol:bv,askVol:av};
}
// 板块异动：覆盖率阈值，停牌不按零涨幅
export function sectorMove(members=[],minCoverage=0.7){
  if(!Array.isArray(members)||!fin(minCoverage)||minCoverage<=0||minCoverage>1)return miss('input-invalid');
  // batch24a M3：|pct|>100 板块均涨幅不可能，异常成员不计 valid
  // batch25a：同 code 重复成员只计一次，带 code 非规范形不计 valid
  const seenCodes=new Set();const deduped=[];
  for(const m of members){
    if(m&&m.code!=null){ if(typeof m.code!=='string'||!/^\d{6}$/.test(m.code)) {deduped.push(null);continue;}
      if(seenCodes.has(m.code))continue; seenCodes.add(m.code); }
    deduped.push(m);
  }
  const all=deduped.length,valid=deduped.filter(m=>m&&fin(m.pct)&&Math.abs(m.pct)<=100&&m.suspended!==true&&!simulatedMarker(m)&&!rowRejection(m));
  if(!all||!valid.length||valid.length/all<minCoverage)return {...miss('coverage-low'),coverage:all?valid.length/all:0};
  const avg=valid.reduce((s,m)=>s+m.pct,0)/valid.length;
  const breadth=valid.filter(m=>m.pct>0).length/valid.length*100;
  return {value:avg,kind:'calculated',breadth,coverage:valid.length/all,count:valid.length};
}
export const volumeRatio=(curPerMin,basePerMin)=>fin(curPerMin)&&curPerMin>=0&&fin(basePerMin)&&basePerMin>0?wrap(curPerMin/basePerMin,'calculated'):miss('base-missing');
export const turnover=(volShares,floatShares)=>fin(volShares)&&volShares>=0&&fin(floatShares)&&floatShares>0?wrap(volShares/floatShares*100,'calculated'):miss('float-shares-missing');
// 调度时效判定
export function scheduleDue(lastAt,now,kind){
  const interval=kind==='full'?FRESH.fullMarketMs:kind==='focus'?FRESH.focusMaxMs:FRESH.decisionMs;
  if(!fin(now))return {due:true,reason:'now-invalid',intervalMs:interval};
  if(!fin(lastAt))return {due:true,reason:'never'};
  if(lastAt>now)return {due:true,reason:'clock-skew',ageMs:now-lastAt,intervalMs:interval};
  return {due:now-lastAt>=interval,ageMs:now-lastAt,intervalMs:interval};
}
export const decisionFresh=(at,now=Date.now())=>fin(at)&&at<=now&&now-at<=FRESH.decisionMs;
// 雷达事件去重+时效分级 (batch69 雷达21: 时钟/规范化/冲突隔离/标量透传)
export function radarEvents(events=[],now=Date.now()){
  if(!Array.isArray(events)||!fin(now)||now<=0)return[];
  const scalar=v=>v==null||typeof v==='string'||fin(v)?v:null;
  const seen=new Map();
  for(const e of events){
    let row; try{ row=e; if(!row||typeof row.code!=='string'||!/^\d{6}$/.test(row.code)||typeof row.type!=='string'||!row.type.trim()||!fin(row.at)||row.at<=0||payloadRejection(row)||simulatedMarker(row)||rowRejection(row))continue; }catch{ continue; }
    const type=row.type.trim().toLowerCase();
    const k=`${row.code}|${type}|${scalar(row.ruleVersion)??''}|${scalar(row.window)??''}`;
    const prev=seen.get(k);
    const rank=x=>x.at>now?0:1;
    if(!prev||rank(row)>rank(prev)||(rank(row)===rank(prev)&&row.at>prev.at))seen.set(k,{...row,type,conflict:prev&&prev.at===row.at&&String(prev.severity??'')!==String(row.severity??'')?true:(prev?.conflict||false)});
    else if(prev&&prev.at===row.at&&String(prev.severity??'')!==String(row.severity??''))prev.conflict=true;
  }
  const fr=e=>e.at>now?'future':now-e.at<=FRESH.decisionMs?'fresh':now-e.at<=300000?'recent':'stale';
  const rankF={fresh:0,recent:1,stale:2,future:3};
  return [...seen.values()].map(e=>stripSensitive({code:e.code,type:redactText(e.type),at:e.at,
      ruleVersion:scalar(e.ruleVersion),window:scalar(e.window),severity:scalar(e.severity),
      ...(e.conflict?{conflict:true}:{}),freshness:fr(e)}))
    .sort((a,b)=>rankF[a.freshness]-rankF[b.freshness]||b.at-a.at);
}
