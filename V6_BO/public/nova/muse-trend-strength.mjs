// batch56: 日线趋势强度 ADX14 Wilder 自行计算接核心链,此前
// ADX/+DI/-DI 零证据。API sol 骨架要点:TR=max(H-L,|H-Cprev|,
// |L-Cprev|);+DM/-DM 按高低点位移互斥;Wilder 平滑
// S=S-S/14+X;+DI=100*S(+DM)/S(TR);DX=100*|+DI-(-DI)|/(+DI+(-DI));
// 首个 ADX 为连续 14 个 DX 均值,之后 ADX=(13*ADXprev+DX)/14。
// 样本不足完整窗口返回 null 不用部分窗口冒充;平滑 TR 为 0
// (恒定价)DI/DX/ADX 全 null 不造 0。kind=calculated、未复权
// adjust=none 随证据暴露;ADX 只表趋势强度不表方向,不设策略
// 阈值、不升级裁决。纯日级研究证据,MoneyFlow 日级口径不变。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-trend-strength',adjust:'none',date:null,bars:0,
  adx14:null,plusDi14:null,minusDi14:null,dx14:null,diSpread:null,
  adxChange5:null});
export function computeTrendStrength(bars,code,expectedDate){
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
  if(n>=28){
    const tr=[],pdm=[],mdm=[];
    for(let i=1;i<n;i++){
      const b=bars[i],p=bars[i-1];
      tr.push(Math.max(b.high-b.low,Math.abs(b.high-p.close),
        Math.abs(b.low-p.close)));
      const up=b.high-p.high,down=p.low-b.low;
      pdm.push(up>down&&up>0?up:0);
      mdm.push(down>up&&down>0?down:0);
    }
    let sTr=0,sP=0,sM=0;
    for(let i=0;i<14;i++){sTr+=tr[i];sP+=pdm[i];sM+=mdm[i];}
    const dxs=[],adxs=[];
    for(let i=14;i<tr.length;i++){
      sTr=sTr-sTr/14+tr[i];sP=sP-sP/14+pdm[i];sM=sM-sM/14+mdm[i];
      if(!(sTr>0)){dxs.push(null);adxs.push(null);continue;}
      const pDi=100*sP/sTr,mDi=100*sM/sTr;
      const dx=(pDi+mDi)>0?100*Math.abs(pDi-mDi)/(pDi+mDi):null;
      dxs.push(dx);
      if(i===tr.length-1){r.plusDi14=pDi;r.minusDi14=mDi;r.dx14=dx;
        r.diSpread=pDi-mDi;}
      const valid=dxs.filter(x=>x!==null);
      if(dxs.length===14&&valid.length===14)
        adxs.push(valid.reduce((s,x)=>s+x,0)/14);
      else if(adxs.length&&adxs[adxs.length-1]!==null&&dx!==null)
        adxs.push((13*adxs[adxs.length-1]+dx)/14);
      else if(adxs.length)adxs.push(null);
    }
    if(adxs.length&&adxs[adxs.length-1]!==null)
      r.adx14=adxs[adxs.length-1];
    if(adxs.length>5&&r.adx14!==null&&adxs[adxs.length-6]!==null)
      r.adxChange5=r.adx14-adxs[adxs.length-6];
  }
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
