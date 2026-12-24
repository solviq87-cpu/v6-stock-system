// batch48: 20/60日价格位置/距60日高低/高低距今天数 日线自行计算
// 接核心链(此前价格位置零证据)。API sol 骨架要点:窗口不足 null;
// 区间高低相等 pos=null;并列高低收盘取最近一次。kind=calculated,
// 未复权 adjust=none 随证据暴露;不设策略阈值、不升级裁决。
// MoneyFlow 日级口径不变,本模块纯日级不冒充盘中。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-price-position',adjust:'none',date:null,bars:0,
  pos20Pct:null,pos60Pct:null,distHigh60Pct:null,distLow60Pct:null,
  daysSinceHigh60:null,daysSinceLow60:null});
export function computePricePosition(bars,code,expectedDate){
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
  const pos=k=>{
    if(n<k)return null;
    const w=bars.slice(-k);
    const hi=Math.max(...w.map(b=>b.high));
    const lo=Math.min(...w.map(b=>b.low));
    return hi>lo?(close-lo)/(hi-lo)*100:null;
  };
  let distHigh60Pct=null,distLow60Pct=null;
  let daysSinceHigh60=null,daysSinceLow60=null;
  if(n>=60){
    const w=bars.slice(-60);
    const hi=Math.max(...w.map(b=>b.high));
    const lo=Math.min(...w.map(b=>b.low));
    distHigh60Pct=(close/hi-1)*100;
    distLow60Pct=(close/lo-1)*100;
    let hiC=-Infinity,loC=Infinity;
    for(let i=0;i<w.length;i++){
      if(w[i].close>=hiC){hiC=w[i].close;daysSinceHigh60=w.length-1-i;}
      if(w[i].close<=loC){loC=w[i].close;daysSinceLow60=w.length-1-i;}
    }
  }
  const r={...base('ok',code),date:last.date,bars:n,
    pos20Pct:pos(20),pos60Pct:pos(60),distHigh60Pct,distLow60Pct,
    daysSinceHigh60,daysSinceLow60};
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
