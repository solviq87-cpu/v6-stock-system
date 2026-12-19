// batch50(并行线A): 开盘跳空结构 日线自行计算接核心链(此前
// 跳空零证据)。API sol 骨架要点:至少21根形成20次比较,不足
// 全项 null;上下缺口互斥,计数0-20合计不超20;最大上缺口
// 非负、最大下缺口非正。口径:gap=(当日开盘/前收-1)*100,
// 正为向上跳空、负为向下,零不计。kind=calculated,未复权
// adjust=none 随证据暴露(除权日跳空含分红影响,如实标注);
// 不设策略阈值、不升级裁决。MoneyFlow 日级口径不变,纯日级。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-gap-structure',adjust:'none',date:null,bars:0,
  gapUpCount20:null,gapDownCount20:null,lastGapPct:null,
  maxGapUp20Pct:null,maxGapDown20Pct:null});
export function computeGapStructure(bars,code,expectedDate){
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
    if(prev!==null&&Math.abs(b.open/bars[i-1].close-1)>0.5)
      return base('invalid',code);
    if(prev!==null&&b.high/b.low>2) // batch78: 日内高低比物理不可能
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
  let gapUpCount20=null,gapDownCount20=null,lastGapPct=null;
  let maxGapUp20Pct=null,maxGapDown20Pct=null;
  if(n>=21){
    gapUpCount20=0;gapDownCount20=0;
    for(let i=n-20;i<n;i++){
      const g=(bars[i].open/bars[i-1].close-1)*100;
      if(g>0){gapUpCount20++;
        if(maxGapUp20Pct===null||g>maxGapUp20Pct)maxGapUp20Pct=g;}
      else if(g<0){gapDownCount20++;
        if(maxGapDown20Pct===null||g<maxGapDown20Pct)maxGapDown20Pct=g;}
      if(i===n-1)lastGapPct=g;
    }
  }
  const r={...base('ok',code),date:last.date,bars:n,gapUpCount20,
    gapDownCount20,lastGapPct,maxGapUp20Pct,maxGapDown20Pct};
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
