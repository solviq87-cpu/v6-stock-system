// batch49: 量价结构日线自行计算接核心链(此前涨跌量结构零证据)。
// API sol 要点:分母为0返回null,样本不足不计算不填零。
// vol5vs20Ratio=近5日均量/此前15日均量(需20根);近20日涨/跌/平
// 成交量占比按收盘对前收分类(需21根,首日无前收不分类);
// 总量为0占比全null。kind=calculated,未复权adjust=none随证据
// 暴露;不设策略阈值、不升级裁决。MoneyFlow日级口径不变,
// 本模块纯日级不冒充盘中实时量价。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-volume-structure',adjust:'none',date:null,bars:0,
  avgVolume5:null,avgVolumePrior15:null,vol5vs20Ratio:null,
  upVolShare20Pct:null,downVolShare20Pct:null,flatVolShare20Pct:null,
  upDays20:null,downDays20:null,flatDays20:null});
export function computeVolumeStructure(bars,code,expectedDate){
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
    const avg=a=>a.reduce((s,b)=>s+b.volume,0)/a.length;
    r.avgVolume5=avg(bars.slice(-5));
    r.avgVolumePrior15=avg(bars.slice(-20,-5));
    r.vol5vs20Ratio=r.avgVolumePrior15>0
      ?r.avgVolume5/r.avgVolumePrior15:null;
  }
  if(n>=21){
    let up=0,down=0,flat=0,upD=0,downD=0,flatD=0;
    for(let i=n-20;i<n;i++){
      const v=bars[i].volume,c=bars[i].close,p=bars[i-1].close;
      if(c>p){up+=v;upD++;}else if(c<p){down+=v;downD++;}
      else{flat+=v;flatD++;}
    }
    r.upDays20=upD;r.downDays20=downD;r.flatDays20=flatD;
    const total=up+down+flat;
    if(total>0){
      r.upVolShare20Pct=up/total*100;
      r.downVolShare20Pct=down/total*100;
      r.flatVolShare20Pct=flat/total*100;
    }
  }
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
