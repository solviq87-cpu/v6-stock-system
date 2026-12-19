// batch60: 日线一目均衡表(9/26/52)自行计算接核心链,此前零证据。
// API sol 骨架:tenkan=(HH9+LL9)/2,kijun=(HH26+LL26)/2,
// senkouA源=(tenkan+kijun)/2,senkouB源=(HH52+LL52)/2,两者绘图
// 前移26根;当前云须用 t-26 时刻生成的 senkou 对齐(需78根),
// 不得把未来绘图位当当前信息(防未来函数)。chikou 为收盘后移
// 26 根,本线只报 close 相对 26 根前收盘涨跌,不作因果特征冒充。
// 样本不足逐项 null 不用部分窗口。kind=calculated、未复权
// adjust=none 随证据暴露;不设策略阈值、不升级裁决。纯日级
// 研究证据,不冒充盘中实时,MoneyFlow 日级口径不变。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-ichimoku',adjust:'none',date:null,bars:0,
  tenkan9:null,kijun26:null,senkouASource:null,senkouBSource:null,
  cloudTopCurrent:null,cloudBottomCurrent:null,cloudThicknessPct:null,
  priceCloudPos:null,priceVsCloudPct:null,chikouVsClose26Pct:null,
  tenkanKijunDiffPct:null});
const mid=(bars,end,n)=>{
  const w=bars.slice(end-n+1,end+1);
  return (Math.max(...w.map(b=>b.high))+Math.min(...w.map(b=>b.low)))/2;
};
export function computeIchimoku(bars,code,expectedDate){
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
  const last=bars[bars.length-1],n=bars.length,e=n-1;
  if(expectedDate!==undefined&&last.date>expectedDate)
    return base('invalid',code);
  const r={...base('ok',code),date:last.date,bars:n};
  if(n>=9)r.tenkan9=mid(bars,e,9);
  if(n>=26){
    r.kijun26=mid(bars,e,26);
    r.senkouASource=(r.tenkan9+r.kijun26)/2;
    r.tenkanKijunDiffPct=(r.tenkan9/r.kijun26-1)*100;
  }
  if(n>=27)r.chikouVsClose26Pct=(last.close/bars[e-26].close-1)*100;
  if(n>=52)r.senkouBSource=mid(bars,e,52);
  if(n>=78){
    const a=(mid(bars,e-26,9)+mid(bars,e-26,26))/2;
    const b=mid(bars,e-26,52);
    r.cloudTopCurrent=Math.max(a,b);
    r.cloudBottomCurrent=Math.min(a,b);
    r.cloudThicknessPct=(r.cloudTopCurrent-r.cloudBottomCurrent)/last.close*100;
    if(last.close>r.cloudTopCurrent){
      r.priceCloudPos='above';
      r.priceVsCloudPct=(last.close/r.cloudTopCurrent-1)*100;
    }else if(last.close<r.cloudBottomCurrent){
      r.priceCloudPos='below';
      r.priceVsCloudPct=(last.close/r.cloudBottomCurrent-1)*100;
    }else{
      r.priceCloudPos='inside';
      r.priceVsCloudPct=0;
    }
  }
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
