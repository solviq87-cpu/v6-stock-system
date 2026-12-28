// batch61: 日线 Parabolic SAR(0.02/0.02/0.20)自行计算接核心链,
// 此前零证据。API sol 骨架:SARt=SARt-1+AF*(EP-SARt-1),EP 为
// 趋势内极值,AF 初值 0.02 每创新极值加 0.02 上限 0.20,上升
// SAR 不高于前两根低点(下降反之),价格穿越 SAR 即反转:SAR
// 设为原 EP、趋势翻转、AF 重置 0.02。本线初始化:方向由第 2
// 根收盘相对第 1 根定,EP/SAR 取前两根极值;SAR 对起始点敏感,
// 样本不足 20 根全 null 不用短窗冒充稳定值。kind=calculated、
// 未复权 adjust=none 随证据暴露;不设策略阈值、不升级裁决。
// 纯日级研究证据,不冒充盘中实时,MoneyFlow 日级口径不变。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-parabolic-sar',adjust:'none',date:null,bars:0,
  sar:null,trend:null,sarVsClosePct:null,af:null,ep:null,
  epVsClosePct:null,barsSinceFlip:null,flips20:null});
export function computeParabolicSar(bars,code,expectedDate){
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
    let up=bars[1].close>=bars[0].close;
    let ep=up?Math.max(bars[0].high,bars[1].high)
             :Math.min(bars[0].low,bars[1].low);
    let sar=up?Math.min(bars[0].low,bars[1].low)
              :Math.max(bars[0].high,bars[1].high);
    let af=0.02,sinceFlip=1;const flipIdx=[];
    for(let i=2;i<n;i++){
      const b=bars[i];
      let next=sar+af*(ep-sar);
      next=up?Math.min(next,bars[i-1].low,bars[i-2].low)
             :Math.max(next,bars[i-1].high,bars[i-2].high);
      if(up?b.low<next:b.high>next){
        up=!up;sar=ep;ep=up?b.high:b.low;af=0.02;
        sinceFlip=0;flipIdx.push(i);
      }else{
        sar=next;sinceFlip++;
        if(up?b.high>ep:b.low<ep){ep=up?b.high:b.low;
          af=Math.min(0.20,af+0.02);}
      }
    }
    r.sar=sar;r.trend=up?'up':'down';r.af=af;r.ep=ep;
    r.sarVsClosePct=(last.close/sar-1)*100;
    r.epVsClosePct=(ep/last.close-1)*100;
    r.barsSinceFlip=sinceFlip;
    r.flips20=flipIdx.filter(i=>i>n-21).length;
  }
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
