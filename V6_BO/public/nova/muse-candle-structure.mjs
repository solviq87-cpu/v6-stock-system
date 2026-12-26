// batch53: K线实体/影线结构 日线自行计算接核心链(此前实体影线
// 零证据)。API sol 骨架要点:20日占比用汇总归一化
// (sum实体/sum振幅等)避免逐日占比零振幅分母问题;零振幅日
// 三项为0不进分母并单记天数,sum振幅=0占比 null 不造数;
// 逐日 实体+上影+下影=振幅,20日三占比和=100 自洽。
// 收盘位置同为汇总口径 sum(close-low)/sum振幅,介于下影占比
// 与下影+实体占比之间。kind=calculated,未复权 adjust=none
// 随证据暴露;不设策略阈值、不升级裁决。纯日级研究证据,
// MoneyFlow 日级口径不变,不冒充盘中实时。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-candle-structure',adjust:'none',date:null,bars:0,
  rangedDays20:null,zeroRangeDays20:null,
  bodyShare20Pct:null,upperShadowShare20Pct:null,
  lowerShadowShare20Pct:null,closePos20Pct:null,
  upCandleCount20:null,downCandleCount20:null,flatCandleCount20:null,
  lastDirection:null,lastBodyPct:null,lastBodySignedPct:null,lastClosePosPct:null});
export function computeCandleStructure(bars,code,expectedDate){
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
  const last=bars[bars.length-1],n=bars.length;
  if(expectedDate!==undefined&&last.date>expectedDate)
    return base('invalid',code);
  const r={...base('ok',code),date:last.date,bars:n};
  if(n>=20){
    let sumRange=0,sumBody=0,sumUpper=0,sumLower=0,sumClosePos=0;
    let ranged=0,up=0,down=0,flat=0;
    for(let i=n-20;i<n;i++){
      const b=bars[i],range=b.high-b.low;
      if(b.close>b.open)up++;else if(b.close<b.open)down++;else flat++;
      if(range>0){ranged++;sumRange+=range;
        sumBody+=Math.abs(b.close-b.open);
        sumUpper+=b.high-Math.max(b.open,b.close);
        sumLower+=Math.min(b.open,b.close)-b.low;
        sumClosePos+=b.close-b.low;}
    }
    r.rangedDays20=ranged;r.zeroRangeDays20=20-ranged;
    r.upCandleCount20=up;r.downCandleCount20=down;
    r.flatCandleCount20=flat;
    if(sumRange>0){
      r.bodyShare20Pct=sumBody/sumRange*100;
      r.upperShadowShare20Pct=sumUpper/sumRange*100;
      r.lowerShadowShare20Pct=sumLower/sumRange*100;
      r.closePos20Pct=sumClosePos/sumRange*100;
    }
    const lr=last.high-last.low;
    r.lastDirection=last.close>last.open?'up':
      last.close<last.open?'down':'flat';
    if(lr>0){
      r.lastBodyPct=Math.abs(last.close-last.open)/lr*100;
      r.lastBodySignedPct=(last.close-last.open)/lr*100;
      r.lastClosePosPct=(last.close-last.low)/lr*100;
    }
  }
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
