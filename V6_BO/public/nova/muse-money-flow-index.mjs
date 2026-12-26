// batch57: 日线资金流量指标 MFI14 自行计算接核心链,此前量价
// 资金流向零证据。API sol 骨架要点:典型价 TP=(H+L+C)/3,原始
// 资金流=TP*V,TP 较前日涨记正流、跌记负流、平记 0,14 期正负
// 流分别汇总,MFI=100-100/(1+正流/负流)。本线更严:正负流均为
// 0(零量/TP 全平)时 MFI 判 null 不造 50;负流为 0 正流>0 时
// MFI=100、资金流比为无穷不以数值冒充判 null;样本不足 15 根
// (14 个资金流)全 null 不用部分窗口冒充。kind=calculated、
// 未复权 adjust=none 随证据暴露;MFI 是日线量价计算值,不是
// 主力资金净流入(新浪 MoneyFlow 日级厂商计算口径不变),不设
// 策略阈值、不升级裁决。纯日级研究证据,不冒充盘中实时。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-money-flow-index',adjust:'none',date:null,bars:0,
  mfi14:null,moneyFlowRatio14:null,posFlowDays14:null,
  negFlowDays14:null,flatFlowDays14:null,mfiChange5:null});
function mfiAt(bars,end){ // end 为末根下标,窗口为其前 14 个资金流
  let pos=0,neg=0,posDays=0,negDays=0,flatDays=0;
  for(let i=end-13;i<=end;i++){
    const tp=(bars[i].high+bars[i].low+bars[i].close)/3;
    const prev=(bars[i-1].high+bars[i-1].low+bars[i-1].close)/3;
    const flow=tp*bars[i].volume;
    if(flow>0&&tp>prev){pos+=flow;posDays++;}
    else if(flow>0&&tp<prev){neg+=flow;negDays++;}
    else flatDays++;
  }
  const mfi=(pos+neg)>0?100*pos/(pos+neg):null;
  const ratio=neg>0?pos/neg:null;
  return {mfi,ratio,posDays,negDays,flatDays};
}
export function computeMoneyFlowIndex(bars,code,expectedDate){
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
    const cur=mfiAt(bars,n-1);
    r.mfi14=cur.mfi;r.moneyFlowRatio14=cur.ratio;
    r.posFlowDays14=cur.posDays;r.negFlowDays14=cur.negDays;
    r.flatFlowDays14=cur.flatDays;
    if(n>=20&&cur.mfi!==null){
      const ago=mfiAt(bars,n-6);
      if(ago.mfi!==null)r.mfiChange5=cur.mfi-ago.mfi;
    }
  }
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
