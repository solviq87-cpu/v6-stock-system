// batch46: ATR14/布林20/20-60日高低距离 日线自行计算接核心链
// (此前波动与支撑压力零证据)。API sol 骨架修正:抛错改状态、
// stale 如实、ATR 首根无前收不入种子。kind=calculated,未复权
// adjust=none 随证据暴露;样本不足 null 不填零;不设策略阈值、
// 不升级裁决,正式权重归主工程。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-volatility',adjust:'none',date:null,bars:0,
  atr14:null,atrPct:null,bollMid:null,bollUpper:null,bollLower:null,
  bollPctB:null,bollBandwidthPct:null,high20:null,low20:null,
  distHigh20Pct:null,distLow20Pct:null,high60:null,low60:null,
  distHigh60Pct:null,distLow60Pct:null});
export function computeVolatility(bars,code,expectedDate){
  if(typeof code!=='string'||!/^\d{6}$/.test(code)||
     (expectedDate!==undefined&&!dateOk(expectedDate)))
    return base('invalid',code??null);
  if(!Array.isArray(bars)||bars.length===0)return base('missing',code);
  if(bars.length>400||payloadRejection(bars)||simulatedMarker(bars))
    return base('invalid',code);
  let prev=null;
  for(let i=0;i<bars.length;i++){
    const b=bars[i];
    if(!b||typeof b!=='object'||Array.isArray(b)||b.code!==code||
       !dateOk(b.date)||(prev!==null&&b.date<=prev)||
       !['open','high','low','close','volume'].every(k=>
         typeof b[k]==='number'&&Number.isFinite(b[k]))||
       b.open<=0||b.high<=0||b.low<=0||b.close<=0||b.high>1e6||
       b.volume<0||b.volume>1e10||
       b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close)||
       payloadRejection(b)||simulatedMarker(b))
      return base('invalid',code);
    if(prev!==null&&Math.abs(b.close/bars[i-1].close-1)>0.5)
      return base('invalid',code);
    // batch78: 开盘相对前收跳变>50%(收盘拉回)与日内高低比>2
    // (涨跌停带宽上限约1.86)为物理不可能/字段错位,此前报 ok
    // batch88: 首根高低比>2 此前因 prev=null 漏检报 ok;振幅物理
    // 校验与有无前收无关。
    if(b.high/b.low>2)
      return base('invalid',code);
    if(prev!==null&&Math.abs(b.open/bars[i-1].close-1)>0.5)
      return base('invalid',code);
    // batch79: amount 负/零量有额/均价股手双单位均出高低外此前 ok
    if(b.amount!=null&&(!(typeof b.amount==='number'&&Number.isFinite(b.amount))||
       b.amount<0||(b.amount>0&&b.volume===0)||
       (b.amount>0&&b.volume>0&&
        !((b.amount/b.volume>=b.low*0.99&&b.amount/b.volume<=b.high*1.01)||
          (b.amount/b.volume/100>=b.low*0.99&&b.amount/b.volume/100<=b.high*1.01)))))
      return base('invalid',code);
    prev=b.date;
  }
  const last=bars[bars.length-1],close=last.close,n=bars.length;
  if(expectedDate!==undefined&&last.date>expectedDate)
    return base('invalid',code);
  // ATR14 Wilder:TR 需前收,种子为首 14 个 TR 均值(需 15 根)
  let atr14=null;
  if(n>=15){
    const tr=[];
    for(let i=1;i<n;i++)tr.push(Math.max(bars[i].high-bars[i].low,
      Math.abs(bars[i].high-bars[i-1].close),
      Math.abs(bars[i].low-bars[i-1].close)));
    atr14=tr.slice(0,14).reduce((a,v)=>a+v,0)/14;
    for(let i=14;i<tr.length;i++)atr14=(atr14*13+tr[i])/14;
  }
  // 布林20:总体标准差,下轨可为负如实保留不截断
  let bollMid=null,bollUpper=null,bollLower=null,bollPctB=null,
    bollBandwidthPct=null;
  if(n>=20){
    const xs=bars.slice(-20).map(b=>b.close);
    bollMid=xs.reduce((a,v)=>a+v,0)/20;
    const sd=Math.sqrt(xs.reduce((a,v)=>a+(v-bollMid)**2,0)/20);
    bollUpper=bollMid+2*sd;bollLower=bollMid-2*sd;
    const width=bollUpper-bollLower;
    bollPctB=width===0?null:(close-bollLower)/width;
    bollBandwidthPct=width/bollMid*100;
  }
  const ext=(k,key,fn)=>n>=k?fn(...bars.slice(-k).map(b=>b[key])):null;
  const high20=ext(20,'high',Math.max),low20=ext(20,'low',Math.min);
  const high60=ext(60,'high',Math.max),low60=ext(60,'low',Math.min);
  const pct=x=>x==null?null:(close-x)/x*100;
  const r={...base('ok',code),date:last.date,bars:n,atr14,
    atrPct:atr14==null?null:atr14/close*100,
    bollMid,bollUpper,bollLower,bollPctB,bollBandwidthPct,
    high20,low20,distHigh20Pct:pct(high20),distLow20Pct:pct(low20),
    high60,low60,distHigh60Pct:pct(high60),distLow60Pct:pct(low60)};
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
