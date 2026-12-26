// batch63: 日线 Vortex Indicator VI14 自行计算接核心链,此前
// 趋势方向运动零证据。API sol 骨架:VM+=|H_t-L_{t-1}|,
// VM-=|L_t-H_{t-1}|,TR=max(H-L,|H-C_{t-1}|,|L-C_{t-1}|),
// VI+=Σ14VM+/Σ14TR,VI-=Σ14VM-/Σ14TR。本线口径:每期需前
// 一根,样本门 15 根,不足全 null 不用短窗冒充;ΣTR=0(恒定
// 价)时 VI 全 null 不填零冒充方向(sol 骨架置 0 已修正)。
// kind=calculated、未复权 adjust=none 随证据暴露;不设策略
// 阈值、不升级裁决。纯日级研究证据,不冒充盘中实时,
// MoneyFlow 日级口径不变。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-vortex',adjust:'none',date:null,bars:0,
  viPlus14:null,viMinus14:null,viSpread14:null,sumTr14:null});
export function computeVortex(bars,code,expectedDate){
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
  if(n>=15){
    let vmP=0,vmM=0,tr=0;
    for(let i=n-14;i<n;i++){
      const b=bars[i],p=bars[i-1];
      vmP+=Math.abs(b.high-p.low);
      vmM+=Math.abs(b.low-p.high);
      tr+=Math.max(b.high-b.low,Math.abs(b.high-p.close),
        Math.abs(b.low-p.close));
    }
    r.sumTr14=tr;
    if(tr>0){
      r.viPlus14=vmP/tr;
      r.viMinus14=vmM/tr;
      r.viSpread14=r.viPlus14-r.viMinus14;
    }
  }
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
