// 多周期K线复用层: 新浪5/15/30/60/240日/1200周/7200月实测七档(20261219直查
// sh600000证实15分钟、周线、月线;1/120/1440/10080返回null不采用)。
// 复权: 公开资料称前复权但未与除权样本核对,标adjust='sina-unverified'
// 不得与腾讯未复权/现价混算;末根与报价交叉校验通过才标crossChecked。
// 量: 新浪volume=股,统一volumeShares+volumeHands(=股/100),与腾讯手对齐。
// 未完成K线: barEnd>now标barState='forming',只作观察不进确认/回测信号。
// 防未来: 证据只用barEnd<=signalAt的已完成K线。
// 不重复计票: 同指标族跨周期只计1票(voteGroup),多周期仅作交叉验证
// 强度标注,不抬高成功率。状态为描述性计算证据,不升级策略裁决,
// 六形态/十四/36/池/Radar只作辅助证据,正式阈值归主工程。
import {withSourceDeadline, sourceResponseOk} from './muse-source-deadline.mjs';
import {isStrictDateString, payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
export const SINA_SCALES=[5,15,30,60,240,1200,7200];
export const SINA_SCALE_LABEL={5:'5分钟',15:'15分钟',30:'30分钟',60:'60分钟',240:'日K',1200:'周K',7200:'月K'};
const SYM=/^(sh|sz|bj)(\d{6})$/;
const fin=v=>typeof v==='number'&&Number.isFinite(v);
const decimal=v=>typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v)?Number(v):fin(v)?v:null;
const validClock=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v)&&isStrictDateString(v);
const validBar=(o,h,l,c,v)=>[o,h,l,c,v].every(fin)&&o>0&&l>0&&c>0&&
  l<=Math.min(o,c)&&h>=Math.max(o,c)&&h<=1e6&&Number.isSafeInteger(v)&&v>=0&&v<=1e12;
const r2=v=>fin(v)?Math.round(v*100)/100:null;
export function sinaKlineUrl(symbol,scale,datalen=240){
  if(!SYM.test(symbol??'')||!SINA_SCALES.includes(scale))return null;
  const n=Number.isInteger(datalen)&&datalen>0&&datalen<=1023?datalen:240;
  return `https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol=${symbol}&scale=${scale}&ma=no&datalen=${n}`;
}
// 交易时段(分钟K bar结束时刻): 09:35-11:30,13:05-15:00(5分粒度)
const inSession=hm=>{const[m,h]=[+hm.slice(3,5),+hm.slice(0,2)];const t=h*60+m;
  return (t>570&&t<=690)||(t>780&&t<=900);};
// 周/月线的 day 会随当期成交日滚动。没有交易日历时，不猜假日提前收盘。
// 后续周期已出现的历史根按原始收盘日保留；末根须到周五或月末最后工作日。
function pendingPeriodEnd(day,scale){
  if(scale!==1200&&scale!==7200)return false;
  const end=new Date(day+'T00:00:00Z');
  if(scale===1200)return end.getUTCDay()!==5;
  end.setUTCMonth(end.getUTCMonth()+1,0);
  while(end.getUTCDay()===0||end.getUTCDay()===6)end.setUTCDate(end.getUTCDate()-1);
  return end.toISOString().slice(0,10)!==day;
}
export function parseSinaKline(payload,symbol,scale,{now=null,quoteClose=null}={}){
  const m=SYM.exec(symbol??'');const code=m?.[2]??null;
  const base=(status,extra={})=>({status,code,symbol:m?symbol:null,scale,
    kind:'native',source:'sina-kline',adjust:'sina-unverified',bars:[],...extra});
  if(!m||!SINA_SCALES.includes(scale))return base('invalid');
  if(!Array.isArray(payload)||(now!=null&&!validClock(now)))return base('invalid');
  if(payload.length===0)return base('missing');
  if(payload.length>1023||payloadRejection(payload)||simulatedMarker(payload))
    return base('invalid');
  const bars=[];let prev='';
  for(const row of payload){
    if(!row||typeof row!=='object'||Array.isArray(row))return base('invalid');
    const day=row.day;
    const dayOk=scale>=240?/^\d{4}-\d{2}-\d{2}$/.test(day??'')
      :/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(day??'');
    if(typeof day!=='string'||!dayOk||!isStrictDateString(day)||
       (row.code!=null&&row.code!==code&&row.code!==symbol)||
       (row.symbol!=null&&row.symbol!==symbol)||
       (row.scale!=null&&row.scale!==scale))return base('invalid');
    if(scale<240&&!inSession(day.slice(11,16)))return base('invalid');
    const[o,h,l,c,v]=[row.open,row.high,row.low,row.close,row.volume].map(decimal);
    if(!validBar(o,h,l,c,v))return base('invalid');
    if(bars.length&&Math.abs(c/bars[bars.length-1].close-1)>0.5)return base('invalid');
    const end=scale>=240?`${day} 15:00:00`:(day.length===16?`${day}:00`:day);
    if(end<=prev)return base('invalid');
    const bar={code,scale,time:day,barEnd:end,open:o,high:h,low:l,close:c,
      volumeShares:v,volumeHands:v/100,barState:now&&end>now?'forming':'closed',
      source:'sina-kline',kind:'native',adjust:'sina-unverified'};
    if(payloadRejection(bar))return base('invalid');
    bars.push(bar);prev=end;
  }
  if(now&&bars[bars.length-1].barEnd>now&&scale>=240&&
     bars[bars.length-1].time>now.slice(0,10))return base('invalid');
  const last=bars[bars.length-1];
  if(scale>=1200&&(!now||pendingPeriodEnd(last.time,scale)))last.barState='forming';
  const crossChecked=fin(quoteClose)&&quoteClose>0&&
    Math.abs(last.close/quoteClose-1)<=0.001;
  return base('ok',{bars,date:last.time.slice(0,10),crossChecked,
    incompleteLast:last.barState==='forming'});
}
const swing=(bars,kind,look=60)=>{
  const w=bars.slice(-look);let best=null;
  for(let i=2;i<w.length-2;i++){const v=kind==='high'?w[i].high:w[i].low;
    const seg=w.slice(i-2,i+3);
    if(kind==='high'?seg.every(b=>v>=b.high):seg.every(b=>v<=b.low))
      if(!best||(kind==='high'?v>best.price:v<best.price))
        best={price:v,time:w[i].time};}
  return best;};
export function analyzeTimeframe(bars,scale){
  const done=(bars??[]).filter(b=>b.barState!=='forming');
  if(done.length<10)return{scale,status:'missing',metrics:null};
  const last=done[done.length-1],prior=done.slice(0,-1);
  const resistance=swing(prior,'high'),support=swing(prior,'low');
  const volMa=prior.slice(-20).reduce((s,b)=>s+b.volumeShares,0)/
    Math.min(20,prior.length);
  const volRatio=volMa>0?last.volumeShares/volMa:null;
  const range=last.high-last.low;
  const upperShadow=range>0?(last.high-Math.max(last.open,last.close))/range:null;
  const closePos=range>0?(last.close-last.low)/range:null;
  const breakout=resistance?last.close>resistance.price:null;
  const prevClose=prior[prior.length-1].close;
  const stood=resistance?prevClose>resistance.price&&last.close>=resistance.price:null;
  const pullback=resistance?prevClose>resistance.price&&
    last.low<=resistance.price*1.01&&last.close>=resistance.price:null;
  const falseBreak=resistance?last.high>resistance.price&&
    last.close<=resistance.price:null;
  const rushFall=upperShadow===null?null:upperShadow>=0.5&&closePos<=0.4;
  return{scale,status:'ok',kind:'calculated',voteGroup:'kline-structure',
    asOf:last.barEnd,metrics:{close:last.close,resistance,support,
    distToResistancePct:resistance?r2((last.close/resistance.price-1)*100):null,
    distToSupportPct:support?r2((last.close/support.price-1)*100):null,
    breakout,stood,pullbackAccept:pullback,falseBreakout:falseBreak,
    rushFallRisk:rushFall,volumeRatio20:r2(volRatio),
    volumeExpansion:volRatio!==null?volRatio>=1.5:null,
    upperShadowRatio:r2(upperShadow),closePosition:r2(closePos),
    trendUp:done.length>=20?last.close>
      done.slice(-20).reduce((s,b)=>s+b.close,0)/20:null}};
}
export const evidenceFlag=v=>v===true?'是':v===false?'否':'未判定';
export function trendAlignment(frames){
  const known=frames.filter(f=>f.status==='ok'&&typeof f.metrics?.trendUp==='boolean');
  return known.length?`${known.filter(f=>f.metrics.trendUp).length}/${known.length}`:'未判定';
}
// 多周期交叉: 只用signalAt前已完成K线;同族1票
export function multiTimeframeEvidence(byScale,code,signalAt){
  if(!/^\d{6}$/.test(code??'')||!validClock(signalAt))
    return{status:'invalid',code:code??null};
  const frames={};let votes=0;const seen=new Set();
  for(const scale of SINA_SCALES){
    // 预取与直连执行相同身份、单位、顺序检查；坏档单独隔离。
    const frame=byScale?.[scale];
    const valid=Array.isArray(frame)&&frame.length<=1023&&
      !payloadRejection(frame)&&!simulatedMarker(frame)&&frame.every((b,i)=>
        b?.code===code&&b.scale===scale&&b.source==='sina-kline'&&
        b.adjust==='sina-unverified'&&['closed','forming'].includes(b.barState)&&
        validClock(b.barEnd)&&(i===0||b.barEnd>frame[i-1].barEnd)&&
        validBar(b.open,b.high,b.low,b.close,b.volumeShares)&&
        b.volumeHands===b.volumeShares/100);
    const bars=valid?frame.filter((b,i)=>b.barState==='closed'&&b.barEnd<=signalAt&&
      (i<frame.length-1||!pendingPeriodEnd(b.barEnd.slice(0,10),scale))):[];
    const a=analyzeTimeframe(bars,scale);frames[scale]=a;
    if(a.status==='ok'&&a.metrics.breakout&&!seen.has(a.voteGroup)){
      seen.add(a.voteGroup);votes++;}
  }
  const okScales=SINA_SCALES.filter(s=>frames[s].status==='ok');
  const scalesWhere=k=>okScales.filter(s=>frames[s].metrics[k]===true);
  return{status:okScales.length?'ok':'missing',code,signalAt,
    date:signalAt.slice(0,10),kind:'calculated',
    source:'sina-kline-multitimeframe',adjust:'sina-unverified',
    frames,okScales,trendAligned:trendAlignment(Object.values(frames)),
    breakoutScales:scalesWhere('breakout'),
    falseBreakoutScales:scalesWhere('falseBreakout'),
    rushFallScales:scalesWhere('rushFallRisk'),
    // 不重复计票硬口径:七档同属 kline-structure 一族,结构票恒<=1;
    // 辅助证据不进形态/十四/36 计票,不造入池/雷达事件,不升级裁决。
    structureVotes:votes,voteGroup:'kline-structure',auxiliaryOnly:true,
    evidenceVotesAdded:0,canUpgradeVerdict:false,
    canCreatePoolMembership:false,canCreateRadarEvent:false,
    voteNote:'同指标族跨周期只计1票,不抬高成功率',
    consumers:{patterns6:'auxiliary',fourteen:'auxiliary',rules36:'auxiliary',
      pools22:'auxiliary',radar:'auxiliary',card:'evidence'},
    acceptance:'not-formally-accepted'};
}
// 仅复算传入价格的变动。当前入参不包含可核实的首次提示凭据和逐窗原时点。
export function backtestFromSignal(samples){
  if(!Array.isArray(samples))return{status:'invalid'};
  const rows=samples.filter(s=>s&&fin(s.signalPrice)&&s.signalPrice>0&&
    s.prices&&typeof s.prices==='object').map(s=>{
    const out={code:s.code??null,signalAt:s.signalAt??null,returns:{}};
    for(const[h,p]of Object.entries(s.prices))
      out.returns[h]=fin(p)&&p>0?r2((p/s.signalPrice-1)*100):null;
    return out;});
  return{status:rows.length?'unverified':'missing',rows,eligibleForStatistics:false,
    note:'仅为传入价格的算术变化，首次确认与提示时点未核实，不计入策略收益或成功率'};
}
// 缓存/增量计划: 全市场只日K低频,重点股分钟K优先,命中缓存不重拉
export function planKlineFetch(codes,{focus=new Set(),cache=new Map(),now=''}={}){
  const plan=[];
  for(const code of codes??[]){
    const isFocus=focus.has(code);
    for(const scale of isFocus?SINA_SCALES:[240]){
      const hit=cache.get(`${code}:${scale}`);
      if(hit&&hit.fetchedAt&&now&&
         (scale>=240?hit.date===now.slice(0,10):hit.barEnd>=now))continue;
      plan.push({code,scale,priority:isFocus?0:1,
        mode:hit?'incremental':'full'});
    }}
  return plan.sort((a,b)=>a.priority-b.priority||a.scale-b.scale);
}
// 七档取数:注入 fetchImpl 才取(不假执行);单档失败只隔离该档,
// 其余档照常进证据;末根与报价交叉校验在 parse 内完成。
export async function fetchSinaKline(symbol,scale,
  {fetchImpl,now=null,quoteClose=null,datalen=240}={}){
  const url=sinaKlineUrl(symbol,scale,datalen);
  const m=SYM.exec(symbol??'');
  if(!url)return{status:'invalid',code:m?.[2]??null,symbol:m?symbol:null,
    scale,kind:'native',source:'sina-kline',adjust:'sina-unverified',bars:[]};
  if(typeof fetchImpl!=='function')
    return{status:'missing',code:m[2],symbol,scale,kind:'native',
      source:'sina-kline',adjust:'sina-unverified',bars:[]};
  try{
    const text=await withSourceDeadline(async signal=>{
      const r=await fetchImpl(url,{method:'GET',signal});
      return sourceResponseOk(r)&&typeof r.text==='function'?r.text():null;
    });
    if(text==null)
      return{status:'missing',code:m[2],symbol,scale,kind:'native',
        source:'sina-kline',adjust:'sina-unverified',bars:[]};
    if(typeof text!=='string'||text.length>1048576)
      return{status:'invalid',code:m[2],symbol,scale,kind:'native',
        source:'sina-kline',adjust:'sina-unverified',bars:[]};
    return parseSinaKline(JSON.parse(text),symbol,scale,{now,quoteClose});
  }catch{return{status:'missing',code:m[2],symbol,scale,kind:'native',
    source:'sina-kline',adjust:'sina-unverified',bars:[]};}
}
export async function fetchMultiTimeframeKline(symbol,
  {fetchImpl,now=null,quoteClose=null,scales=SINA_SCALES}={}){
  const m=SYM.exec(symbol??'');
  const want=[...new Set(Array.isArray(scales)?scales:[])]
    .filter(s=>SINA_SCALES.includes(s));
  if(!m||!want.length)return{status:'invalid',code:m?.[2]??null,
    symbol:m?symbol:null,byScale:{},perScale:{},okScales:[],failedScales:want,
    kind:'native',source:'sina-kline',adjust:'sina-unverified'};
  const results=await Promise.all(want.map(scale=>
    fetchSinaKline(symbol,scale,{fetchImpl,now,quoteClose})));
  // 七档并行时单档可能超期限被隔离(20261219真实回包5分钟档首查
  // missing、单查ok)。missing档串行重试一次;invalid是数据问题
  // 不重试,避免对坏数据反复请求。重试仍失败如实保留missing。
  for(let i=0;i<results.length;i++)
    if(results[i].status==='missing')
      results[i]=await fetchSinaKline(symbol,results[i].scale,
        {fetchImpl,now,quoteClose});
  const byScale={},perScale={};
  for(const r of results){
    perScale[r.scale]={status:r.status,bars:r.bars.length,
      date:r.date??null,crossChecked:r.crossChecked===true,
      incompleteLast:r.incompleteLast===true};
    if(r.status==='ok'&&r.code===m[2])byScale[r.scale]=r.bars;
  }
  const okScales=want.filter(s=>byScale[s]);
  return{status:okScales.length?'ok':'missing',code:m[2],symbol,
    byScale,perScale,okScales,
    failedScales:want.filter(s=>!byScale[s]),
    kind:'native',source:'sina-kline',adjust:'sina-unverified'};
}
export function cardEvidenceRows(ev){
  return SINA_SCALES.map(s=>{
    const frame=ev?.frames?.[s];
    if(ev?.status!=='ok'||frame?.status!=='ok'||!frame.metrics)
      return{label:`${SINA_SCALE_LABEL[s]}结构`,value:'未判定',asOf:null};
    const m=frame.metrics;
    return{label:`${SINA_SCALE_LABEL[s]??s}结构`,
      value:`压力${m.resistance?.price??'未判定'} 支撑${m.support?.price??'未判定'} `+
      `突破${evidenceFlag(m.breakout)} 量比${m.volumeRatio20??'未判定'} `+
      `假突破${evidenceFlag(m.falseBreakout)} 冲高回落风险${evidenceFlag(m.rushFallRisk)}`,
      asOf:ev.frames[s].asOf};});
}
