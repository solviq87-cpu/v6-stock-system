// batch55: 日线成本结构(量加权典型价)自行计算接核心链,此前
// VWAP/成本偏离/量能集中零证据。API sol 骨架要点:典型价
// TP=(H+L+C)/3,VWAP_N=sum(TP*V)/sumV,偏离=(C/VWAP-1)*100;
// 总量分母0返回 null 不造0,样本不足完整窗口返回 null 不用
// 部分窗口冒充。量能集中:20日单日量占比 max/top3 与 HHI
// (sum share^2,share为分数)。kind=calculated、未复权
// adjust=none 随证据暴露;VWAP 为日线近似(非逐笔成交均价),
// 不设策略阈值、不升级裁决。纯日级研究证据,MoneyFlow 日级
// 口径不变,不冒充盘中实时主力资金。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-cost-structure',adjust:'none',date:null,bars:0,
  vwap20:null,devFromVwap20Pct:null,vwap60:null,devFromVwap60Pct:null,
  maxDayVolShare20Pct:null,top3VolShare20Pct:null,volHhi20:null,
  zeroVolDays20:null});
function windowCost(bars,n,lastClose){
  const w=bars.slice(-n);
  let sumV=0,sumPV=0;
  for(const b of w){sumV+=b.volume;sumPV+=(b.high+b.low+b.close)/3*b.volume;}
  if(!(sumV>0))return{vwap:null,dev:null,sumV};
  const vwap=sumPV/sumV;
  return{vwap,dev:(lastClose/vwap-1)*100,sumV};
}
export function computeCostStructure(bars,code,expectedDate){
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
    const c20=windowCost(bars,20,last.close);
    r.vwap20=c20.vwap;r.devFromVwap20Pct=c20.dev;
    const vols=bars.slice(-20).map(b=>b.volume);
    r.zeroVolDays20=vols.filter(v=>v===0).length;
    if(c20.sumV>0){
      const shares=vols.map(v=>v/c20.sumV).sort((a,b)=>b-a);
      r.maxDayVolShare20Pct=shares[0]*100;
      r.top3VolShare20Pct=(shares[0]+shares[1]+shares[2])*100;
      r.volHhi20=shares.reduce((s,x)=>s+x*x,0);
    }
  }
  if(n>=60){
    const c60=windowCost(bars,60,last.close);
    r.vwap60=c60.vwap;r.devFromVwap60Pct=c60.dev;
  }
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
