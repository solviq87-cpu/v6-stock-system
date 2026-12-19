// batch62: 日线 Aroon25 自行计算接核心链,此前趋势新高/新低
// 时点零证据。API sol 骨架:AroonUp=[(25-距25周期最高价周期
// 数)/25]*100,AroonDown=[(25-距25周期最低价周期数)/25]*100,
// Oscillator=Up-Down。本线口径:窗口含当根共 26 根(回看 25),
// 最高/最低并列取最近一次(距今天数最小),故 Up/Down 为 4 的
// 倍数 0-100;样本不足 26 根全 null 不用短窗冒充。恒定价时
// 高低同在当根(并列最近)Up=Down=100、Oscillator=0,如实
// 暴露不造方向。kind=calculated、未复权 adjust=none 随证据
// 暴露;不设策略阈值、不升级裁决。纯日级研究证据,不冒充
// 盘中实时,MoneyFlow 日级口径不变。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-aroon',adjust:'none',date:null,bars:0,
  aroonUp25:null,aroonDown25:null,oscillator25:null,
  barsSinceHigh:null,barsSinceLow:null,
  windowHigh:null,windowLow:null});
export function computeAroon(bars,code,expectedDate){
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
    // batch88: 本组指标此前缺 batch78/79 物理校验:开盘跳变>50%/
    // 高低比>2(含首根)/amount 均价出高低外均报 ok,与核心日线
    // 模块同口径整组 invalid。
    if(b.high/b.low>2)
      return base('invalid',code);
    if(prev!==null&&Math.abs(b.open/bars[i-1].close-1)>0.5)
      return base('invalid',code);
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
  if(n>=26){
    const w=bars.slice(n-26);
    let hi=-Infinity,lo=Infinity,dH=25,dL=25;
    for(let i=0;i<26;i++){
      // 并列取最近:>=/<= 使后出现(更近)的并列极值覆盖
      if(w[i].high>=hi){hi=w[i].high;dH=25-i;}
      if(w[i].low<=lo){lo=w[i].low;dL=25-i;}
    }
    r.windowHigh=hi;r.windowLow=lo;
    r.barsSinceHigh=dH;r.barsSinceLow=dL;
    r.aroonUp25=(25-dH)/25*100;
    r.aroonDown25=(25-dL)/25*100;
    r.oscillator25=r.aroonUp25-r.aroonDown25;
  }
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
