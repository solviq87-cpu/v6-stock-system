// batch66: 日线 Keltner 通道自行计算接核心链,此前 EMA 通道
// 零证据(布林为 SMA±σ,Keltner 为 EMA±ATR 口径不同不重复)。
// API sol 骨架:EMA20 种子=前20收盘 SMA、k=2/21;ATR10 种子=
// 前10个 TR 均值后 Wilder 平滑 (9ATR+TR)/10;上下轨=EMA20±
// 2ATR10;带宽%=(上-下)/EMA20*100;价格位置=(收-下)/(上-下)。
// 本线修正骨架一处:恒定价 ATR=0 时价格位置 null,不取 0.5
// 冒充中位。样本门20根,不足全 null 不用短窗冒充;
// kind=calculated、未复权 adjust=none;不设策略阈值、不升级
// 裁决。纯日级研究证据。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-keltner',adjust:'none',date:null,bars:0,
  ema20:null,atr10:null,upper:null,lower:null,bandwidthPct:null,
  pricePos:null,closeVsMidPct:null,lastClose:null});
export function computeKeltner(bars,code,expectedDate){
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
  const r={...base('ok',code),date:last.date,bars:n,lastClose:last.close};
  if(n>=20){
    let ema=bars.slice(0,20).reduce((a,b)=>a+b.close,0)/20;
    for(let i=20;i<n;i++)ema+=(2/21)*(bars[i].close-ema);
    let atr=null;
    for(let i=1;i<n;i++){
      const pc=bars[i-1].close,b=bars[i];
      const tr=Math.max(b.high-pc,pc-b.low,b.high-b.low);
      if(i<10)atr=(atr??0)+tr;
      else if(i===10)atr=((atr??0)+tr)/10;
      else atr=(9*atr+tr)/10;
    }
    r.ema20=ema;r.atr10=atr;
    r.upper=ema+2*atr;r.lower=ema-2*atr;
    r.bandwidthPct=(r.upper-r.lower)/ema*100;
    r.pricePos=atr>0?(last.close-r.lower)/(r.upper-r.lower):null;
    r.closeVsMidPct=(last.close/ema-1)*100;
  }
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
