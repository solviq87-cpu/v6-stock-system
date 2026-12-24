// muse-workbench-market.mjs — 独立盯盘工作台行情技术成果纳入绯曜(#1149)
// 标注: 工作台原始源码由空间构建器托管无法导出,本文件为经2026-12-19实测
// 回包验证的等价实现(同地址/参数/字段映射/单位),不得冒充原始源码。
// 复用不重复: 新浪报价五档解析=muse-source-sina-extra.parseQuoteText;
// 多周期K线(5/15/30/60/日/周/月)=muse-multitimeframe-kline;本文件只补
// 缺口: 腾讯smartbox搜索、单请求报价+五档+三指数供数入口、5秒刷新
// 代际去重、异动识别(涨跌幅/3分钟/放量/20日突破)与未确认去重。
// 单位: 量股/额元,五档 volumeHands=股/100;时点 date+time 与 fetchedAt 分离;
// 停牌/缺失标未判定不填零;无官方授权额度承诺,盘中延迟未验。
import {parseQuoteText,buildQuoteUrl} from './muse-source-sina-extra.mjs';
import {fetchMultiTimeframeKline,SINA_SCALES} from './muse-multitimeframe-kline.mjs';
import {payloadRejection} from './muse-wiring-state.mjs';
export const WORKBENCH_META=Object.freeze({equivalentImplementation:true,
  originalSourceExportable:false,refreshMs:5000,
  indices:['sh000001','sz399001','sz399006'],
  sinaReferer:'https://finance.sina.com.cn/',klineScales:SINA_SCALES,
  intradayVerified:false,authorization:'free-public-no-official-commitment'});
const SYM=/^(sh|sz|bj)\d{6}$/;
const fin=v=>typeof v==='number'&&Number.isFinite(v);
export const smartboxUrl=q=>typeof q==='string'&&q.trim()?
  `https://smartbox.gtimg.cn/s3/?q=${encodeURIComponent(q.trim())}&t=all`:null;
// 腾讯搜索解析: v_hint="sz~000001~平安银行~payh~GP-A^...";只留GP-A/ZS;
// 北交所smartbox不收录(已证伪)须另备码表,不在此冒充覆盖。
export function parseSmartbox(text){
  const m=/v_hint="([^"]*)"/.exec(String(text??''));if(!m)return[];
  let body=m[1];try{body=JSON.parse(`"${body.replace(/"/g,'\\"')}"`);}catch{}
  const seen=new Set(),out=[];
  for(const s of body.split('^').filter(Boolean)){
    const f=s.split('~');
    if(f.length<5||!['GP-A','ZS'].includes(f[4]))continue;
    const symbol=f[0]+f[1];if(!SYM.test(symbol)||seen.has(symbol))continue;
    // batch91: 市场前缀与代码段矛盾(sz600000/sh000001 冒充股票)剔除
    const segOk=f[4]==='ZS'
      ? (f[0]==='sh'&&f[1].startsWith('000'))||
        (f[0]==='sz'&&f[1].startsWith('399'))
      : f[0]==='sh'?/^[659]/.test(f[1])
      : f[0]==='sz'?/^[013]/.test(f[1]):/^[489]/.test(f[1]);
    if(!segOk)continue;
    seen.add(symbol);
    out.push({symbol,code:f[1],name:f[2]||null,pinyin:f[3]||null,
      kind:f[4]==='ZS'?'指数':'股票',
      market:{sh:'沪市',sz:'深市',bj:'北交所'}[f[0]]??f[0],source:'tencent-smartbox'});
  }return out;
}
export async function searchStocks(q,{fetchImpl}={}){
  const url=smartboxUrl(q);
  if(!url||typeof fetchImpl!=='function')return{status:'missing',results:[]};
  try{const r=await fetchImpl(url,{method:'GET'});
    if(!r||r.ok!==true)return{status:'missing',results:[]};
    const buf=await r.arrayBuffer();
    return{status:'ok',results:parseSmartbox(new TextDecoder('gbk').decode(buf))};
  }catch{return{status:'missing',results:[]};}
}
// 单请求供数: 个股+三指数;五档补 volumeHands;指数涨跌自算标注calculated。
export function workbenchSupplyFromText(text,symbol,{fetchedAt=null}={}){
  if(!SYM.test(symbol??''))return{status:'invalid',quote:null,indices:[]};
  const rows=parseQuoteText(text),by=new Map();
  // batch91: 同 symbol 重复行冲突不静默取末行
  for(const r of rows){const prev=by.get(r.symbol);
    if(prev&&prev.price!==r.price)by.set(r.symbol,{...r,missing:['duplicate-conflict']});
    else if(!prev)by.set(r.symbol,r);}
  const q=by.get(symbol);
  if(q&&payloadRejection(q))return{status:'rejected',quote:null,indices:[],fetchedAt,reason:'quote-envelope-rejected'};
  if(!q||q.missing?.length||!fin(q.price)||q.price<=0)
    return{status:'missing',quote:null,indices:[],fetchedAt,
      reason:q?.suspendedOrDelisted?'suspended-or-no-trade':'quote-missing'};
  const lvl=a=>(a??[]).map(x=>({...x,
    volumeHands:fin(x.volumeShares)?x.volumeShares/100:null}));
  const quote={...q,bids:lvl(q.bids),asks:lvl(q.asks),
    change:fin(q.prevClose)?q.price-q.prevClose:null,
    pct:fin(q.prevClose)&&q.prevClose>0?(q.price-q.prevClose)/q.prevClose*100:null,
    kind:'native',source:'sina-quote',asOf:q.date&&q.time?`${q.date} ${q.time}`:null};
  const indices=WORKBENCH_META.indices.map(c=>{const g=by.get(c);
    if(!g||!fin(g.price)||g.price<=0||!fin(g.prevClose)||g.prevClose<=0)return null;
    return{symbol:c,name:g.name,price:g.price,change:g.price-g.prevClose,
      pct:(g.price-g.prevClose)/g.prevClose*100,kind:'calculated',
      source:'sina-quote',asOf:g.date&&g.time?`${g.date} ${g.time}`:null};
  }).filter(Boolean);
  return{status:'ok',quote,indices,fetchedAt};
}
export async function fetchWorkbenchMarket(symbol,{fetchImpl,now=null}={}){
  if(!SYM.test(symbol??'')||typeof fetchImpl!=='function')
    return{status:'missing',quote:null,indices:[]};
  try{const r=await fetchImpl(buildQuoteUrl([symbol,...WORKBENCH_META.indices]),
      {method:'GET',headers:{Referer:WORKBENCH_META.sinaReferer}});
    if(!r||r.ok!==true)return{status:'missing',quote:null,indices:[]};
    const text=new TextDecoder('gbk').decode(await r.arrayBuffer());
    return workbenchSupplyFromText(text,symbol,{fetchedAt:now});
  }catch{return{status:'missing',quote:null,indices:[]};}
}
// 统一供数入口: 报价五档指数+多周期K线一次组装,供核心链/卡片消费;
// K线失败不拖垮报价,逐档状态保留;不建第二套行情系统。
export async function fetchWorkbenchSupply(symbol,{fetchImpl,now=null,scales}={}){
  const market=await fetchWorkbenchMarket(symbol,{fetchImpl,now});
  const kline=await fetchMultiTimeframeKline(symbol,
    {fetchImpl,now,quoteClose:market.quote?.price??null,scales});
  return{status:market.status==='ok'?'ok':'missing',symbol,
    quote:market.quote,indices:market.indices,kline,fetchedAt:now,
    source:'workbench-equivalent',equivalentImplementation:true};
}
// 刷新代际去重: 切股后迟到旧结果丢弃;同asOf旧价不算刷新成功。
export function createRefreshGuard(){
  let gen=0,lastAsOf=null;
  return{next(){return++gen;},
    accept(g,asOf){if(g!==gen)return{accepted:false,reason:'stale-generation'};
      // batch91: 无时点不算刷新成功;时点倒退(旧价迟到)不接受
      if(!asOf||typeof asOf!=='string')
        return{accepted:false,reason:'no-timestamp-not-refresh'};
      if(lastAsOf&&asOf<=lastAsOf)
        return{accepted:false,reason:asOf===lastAsOf
          ?'same-timestamp-not-refresh':'older-timestamp-not-refresh'};
      lastAsOf=asOf;return{accepted:true};}};
}
// 异动识别(工作台口径,阈值可设): 输入真实报价序列/日K基线,缺数据未判定;
// 未确认同股同类型不重复;异动≠策略信号,只进观察。
export function detectWorkbenchAnomalies({quote,history=[],dailyBars=[],
  thresholds={pct:3,shortPct:1.5,volumeMultiple:2},unacked=new Set()}={}){
  // batch91: 报价域/阈值域/输入形状先验,负阈值不得必触发异动
  if(!quote||!fin(quote.price)||quote.price<=0||!SYM.test(quote.symbol??''))
    return{status:'missing',events:[]};
  if(!Array.isArray(history)||!Array.isArray(dailyBars)||
     !(unacked instanceof Set))return{status:'invalid',events:[]};
  const thr={pct:3,shortPct:1.5,volumeMultiple:2,...(thresholds??{})};
  if(!['pct','shortPct','volumeMultiple'].every(k=>fin(thr[k])&&thr[k]>0))
    return{status:'invalid',events:[]};
  thresholds=thr;
  // 判定真源:拒绝/锁定信封的报价不产异动事件。
  if(payloadRejection(quote))return{status:'rejected',events:[]};
  const ev=[],push=(type,value)=>{const key=`${quote.symbol}:${type}`;
    if(!unacked.has(key))ev.push({key,symbol:quote.symbol,type,value,
      asOf:quote.asOf??null,kind:'calculated',signal:false});};
  if(fin(quote.pct)&&Math.abs(quote.pct)>=thresholds.pct)push('pct-move',quote.pct);
  // batch91: short-3m 须同股且时距在 3 分钟窗内(有 at/asOf 时核验),
  // 异股/远古历史不冒充 3 分钟异动
  const qAt=fin(quote.at)?quote.at
    :typeof quote.asOf==='string'?Date.parse(quote.asOf.replace(' ','T')+'+08:00'):NaN;
  const old=history.filter(h=>h&&fin(h.price)&&h.price>0&&
    (h.symbol==null||h.symbol===quote.symbol)).at(-1);
  const oldAt=old?(fin(old.at)?old.at
    :typeof old.asOf==='string'?Date.parse(old.asOf.replace(' ','T')+'+08:00'):NaN):NaN;
  if(old&&Number.isFinite(qAt)&&Number.isFinite(oldAt)&&
     qAt-oldAt>0&&qAt-oldAt<=180000){
    const sp=(quote.price/old.price-1)*100;
    if(Math.abs(sp)>=thresholds.shortPct)push('short-3m',sp);}
  const vols=history.filter(h=>h&&(h.symbol==null||
    h.symbol===quote.symbol)).map(h=>h.volumeShares)
    .filter(v=>fin(v)&&v>=0);
  if(fin(quote.volumeShares)&&quote.volumeShares>=0&&vols.length>=3){
    const avg=vols.reduce((a,b)=>a+b,0)/vols.length;
    if(avg>0&&quote.volumeShares/avg>=thresholds.volumeMultiple)
      push('volume-surge',quote.volumeShares/avg);}
  const closes=dailyBars.filter(b=>b&&fin(b.high)&&fin(b.low)&&
    b.high>0&&b.low>0&&b.high>=b.low&&
    (b.code==null||b.code===quote.symbol.slice(2))).slice(-20);
  if(closes.length>=5){
    const hi=Math.max(...closes.map(b=>b.high));
    const lo=Math.min(...closes.map(b=>b.low));
    if(fin(hi)&&quote.price>hi)push('break-20d-high',quote.price);
    if(fin(lo)&&quote.price<lo)push('break-20d-low',quote.price);}
  return{status:'ok',events:ev};
}
export const movingAverage=(bars,n)=>{
  if(!Array.isArray(bars)||!Number.isSafeInteger(n)||n<1||bars.length<n)
    return null;
  const win=bars.slice(-n);
  if(win.some(b=>!b||!fin(b.close)||b.close<=0))return null;
  return win.reduce((a,b)=>a+b.close,0)/n;};
