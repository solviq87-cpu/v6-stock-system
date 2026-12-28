// batch47: 5/10/20/60日收益/60日最大回撤/20日上涨日占比
// 日线自行计算接核心链(此前收益与回撤零证据)。API sol 骨架要点:
// retN 需 N+1 根;maxDrawdown60<=currentDrawdown60。
// kind=calculated,未复权 adjust=none 随证据暴露;样本不足 null
// 不填零;不设策略阈值、不升级裁决,正式权重归主工程。
// MoneyFlow 日级口径不变,本模块纯日级不冒充盘中。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-returns',adjust:'none',date:null,bars:0,
  ret5Pct:null,ret10Pct:null,ret20Pct:null,ret60Pct:null,
  maxDrawdown60Pct:null,currentDrawdown60Pct:null,
  upDayRatio20Pct:null});
export function computeReturns(bars,code,expectedDate){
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
  const ret=k=>n>=k+1?(close/bars[n-1-k].close-1)*100:null;
  let maxDrawdown60Pct=null,currentDrawdown60Pct=null;
  if(n>=60){
    let peak=-Infinity,worst=0;
    for(const b of bars.slice(-60)){
      if(b.close>peak)peak=b.close;
      const dd=(b.close/peak-1)*100;
      if(dd<worst)worst=dd;
    }
    maxDrawdown60Pct=worst;
    currentDrawdown60Pct=(close/peak-1)*100;
  }
  let upDayRatio20Pct=null;
  if(n>=21){
    let up=0;
    for(let i=n-20;i<n;i++)if(bars[i].close>bars[i-1].close)up++;
    upDayRatio20Pct=up/20*100;
  }
  const r={...base('ok',code),date:last.date,bars:n,
    ret5Pct:ret(5),ret10Pct:ret(10),ret20Pct:ret(20),
    ret60Pct:ret(60),maxDrawdown60Pct,currentDrawdown60Pct,
    upDayRatio20Pct};
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
