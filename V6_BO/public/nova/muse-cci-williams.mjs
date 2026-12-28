// batch59: 日线 CCI14/Williams%R14 自行计算接核心链,此前
// 顺势/威廉指标零证据。API sol 骨架:CCI14=[TP-SMA14(TP)]/
// [0.015*MAD14],TP=(H+L+C)/3;%R14=-100*(HH14-C)/(HH14-LL14);
// 不足14根记NA,MAD=0或HH=LL记NA;CCI无界,%R∈[-100,0]。
// 本线:样本不足全null不用部分窗口;分母为0逐项null不造0;
// 5日变化需19根。kind=calculated、未复权adjust=none随证据
// 暴露;不设策略阈值、不升级裁决。纯日级研究证据,不冒充
// 盘中实时,MoneyFlow日级口径不变。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-cci-williams',adjust:'none',date:null,bars:0,
  cci14:null,williamsR14:null,cciChange5:null,williamsChange5:null});
function at(bars,end){
  const w=bars.slice(end-13,end+1);
  const tps=w.map(b=>(b.high+b.low+b.close)/3);
  const sma=tps.reduce((a,b)=>a+b,0)/14;
  const mad=tps.reduce((a,b)=>a+Math.abs(b-sma),0)/14;
  const hh=Math.max(...w.map(b=>b.high)),ll=Math.min(...w.map(b=>b.low));
  const c=bars[end].close;
  return{cci:mad>0?(tps[13]-sma)/(0.015*mad):null,
    wr:hh>ll?Math.max(-100,Math.min(0,-100*(hh-c)/(hh-ll)))||0:null};
}
export function computeCciWilliams(bars,code,expectedDate){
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
  if(n>=14){const cur=at(bars,n-1);r.cci14=cur.cci;r.williamsR14=cur.wr;}
  if(n>=19){const cur=at(bars,n-1),old=at(bars,n-6);
    r.cciChange5=(cur.cci!==null&&old.cci!==null)?cur.cci-old.cci:null;
    r.williamsChange5=(cur.wr!==null&&old.wr!==null)?cur.wr-old.wr:null;}
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
