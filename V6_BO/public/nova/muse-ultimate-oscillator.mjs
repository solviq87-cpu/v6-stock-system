// batch65: 日线 Ultimate Oscillator(终极振荡器)自行计算接
// 核心链,此前三周期买压振荡零证据。API sol 骨架:
// BP=C-min(L,前收),TR=max(H,前收)-min(L,前收),
// avgN=ΣBP/ΣTR(N=7/14/28),UO=100*(4avg7+2avg14+avg28)/7,
// 至少29根。本线修正:任一周期ΣTR=0(恒定价)时该 avg 与
// UO 全 null,不按骨架取0冒充极弱。样本门29根,不足全
// null 不用短窗冒充;kind=calculated、未复权 adjust=none;
// 不设策略阈值、不升级裁决。纯日级研究证据。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-ultimate-oscillator',adjust:'none',date:null,bars:0,
  avg7:null,avg14:null,avg28:null,uo:null,lastBp:null,lastTr:null});
export function computeUltimateOscillator(bars,code,expectedDate){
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
  if(n>=29){
    const bp=[],tr=[];
    for(let i=1;i<n;i++){
      const pc=bars[i-1].close,b=bars[i];
      bp.push(b.close-Math.min(b.low,pc));
      tr.push(Math.max(b.high,pc)-Math.min(b.low,pc));
    }
    const avg=period=>{
      const sBp=bp.slice(-period).reduce((a,x)=>a+x,0);
      const sTr=tr.slice(-period).reduce((a,x)=>a+x,0);
      return sTr>0?sBp/sTr:null;
    };
    r.avg7=avg(7);r.avg14=avg(14);r.avg28=avg(28);
    r.uo=(r.avg7!==null&&r.avg14!==null&&r.avg28!==null)
      ?100*(4*r.avg7+2*r.avg14+r.avg28)/7:null;
    r.lastBp=bp[bp.length-1];r.lastTr=tr[tr.length-1];
  }
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
