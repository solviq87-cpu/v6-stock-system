// batch58: 日线量能累积 OBV/A-D 自行计算接核心链,此前累积
// 量能方向零证据。API sol 骨架要点:OBV 增量=sgn(C-昨收)*V
// 平盘记 0;Chaikin A/D 增量=(2C-H-L)/(H-L)*V,H=L 记 0;20 日
// 归一化 R=sum(增量)/sum(V) 范围[-1,1]。本线更严:20 日窗口
// 每个增量都需昨收,样本不足 21 根全 null 不用部分窗口冒充;
// 窗口总量为 0 时比率判 null 不造 0(骨架记 0 不采纳,零量是
// 缺失不是中性);5 日比率同理需 6 根且 5 日总量>0。kind=
// calculated、未复权 adjust=none 随证据暴露;OBV/A-D 是日线
// 量价计算值,不是主力资金净流入(MoneyFlow 日级口径不变),
// 不设策略阈值、不升级裁决。纯日级研究证据,不冒充盘中实时。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-accumulation',adjust:'none',date:null,bars:0,
  obvNetRatio20Pct:null,adNetRatio20Pct:null,
  obvNetRatio5Pct:null,adNetRatio5Pct:null,zeroVolDays20:null});
function windowRatios(bars,end,n){ // end 末根下标,窗口 n 个增量
  let obv=0,ad=0,total=0,zeroDays=0;
  for(let i=end-n+1;i<=end;i++){
    const b=bars[i];
    total+=b.volume;
    if(b.volume===0)zeroDays++;
    obv+=Math.sign(b.close-bars[i-1].close)*b.volume;
    ad+=(b.high>b.low?(2*b.close-b.high-b.low)/(b.high-b.low):0)*b.volume;
  }
  if(!(total>0))return{obvPct:null,adPct:null,zeroDays};
  return{obvPct:100*obv/total,adPct:100*ad/total,zeroDays};
}
export function computeAccumulation(bars,code,expectedDate){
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
  if(n>=21){
    const w20=windowRatios(bars,n-1,20);
    r.obvNetRatio20Pct=w20.obvPct;r.adNetRatio20Pct=w20.adPct;
    r.zeroVolDays20=w20.zeroDays;
    const w5=windowRatios(bars,n-1,5);
    r.obvNetRatio5Pct=w5.obvPct;r.adNetRatio5Pct=w5.adPct;
  }
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
