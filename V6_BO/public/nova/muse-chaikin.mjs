// batch64: 日线 Chaikin Oscillator 自行计算接核心链,此前
// 资金流向振荡零证据。API sol 骨架:MFM=(2C-H-L)/(H-L),
// MFV=MFM*V,ADL 累积 MFV,CO=EMA3(ADL)-EMA10(ADL),
// alpha=2/(n+1),H=L 或 V=0 时 MFV=0。本线口径:EMA 以
// SMA 为种子(EMA3 种子为 ADL 前3根均值,EMA10 同理),
// 样本门 20 根,不足全 null 不用短窗冒充;ADL 自窗口首根
// 累积,绝对值依赖窗口起点,随证据暴露 bars 供复核,CO
// 为差值不受起点常数影响。kind=calculated、未复权
// adjust=none;量单位随日线源(手),不换算冒充股;不设
// 策略阈值、不升级裁决。纯日级研究证据,不冒充盘中
// 实时主力资金,MoneyFlow 日级口径不变。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-chaikin',adjust:'none',date:null,bars:0,
  adl:null,ema3Adl:null,ema10Adl:null,chaikin:null,
  lastMfm:null,zeroRangeDays20:null});
export function computeChaikin(bars,code,expectedDate){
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
  if(n>=20){
    const adlSeries=[];let adl=0;
    for(const b of bars){
      const mfm=b.high>b.low?(2*b.close-b.high-b.low)/(b.high-b.low):0;
      adl+=mfm*b.volume;
      adlSeries.push(adl);
    }
    const ema=(period)=>{
      let e=adlSeries.slice(0,period).reduce((a,x)=>a+x,0)/period;
      const alpha=2/(period+1);
      for(let i=period;i<n;i++)e=alpha*adlSeries[i]+(1-alpha)*e;
      return e;
    };
    r.adl=adl;
    r.ema3Adl=ema(3);
    r.ema10Adl=ema(10);
    r.chaikin=r.ema3Adl-r.ema10Adl;
    r.lastMfm=last.high>last.low
      ?(2*last.close-last.high-last.low)/(last.high-last.low):0;
    r.zeroRangeDays20=bars.slice(n-20).filter(b=>b.high===b.low).length;
  }
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
