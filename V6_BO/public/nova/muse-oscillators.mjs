// batch45: RSI14/MACD/KDJ 日线自行计算接核心链(此前只有 MA/量比,
// 动量指标零证据)。API sol 骨架空返回后按标准公式实现并经红方复核。
// kind=calculated,未复权 adjust=none 随证据暴露;样本不足 null 不填零;
// 不设策略阈值、不升级裁决,正式权重归主工程。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-oscillators',adjust:'none',date:null,bars:0,
  rsi14:null,macdDif:null,macdDea:null,macdHist:null,k:null,d:null,j:null});
export function computeOscillators(bars,code,expectedDate){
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
  const last=bars[bars.length-1];
  if(expectedDate!==undefined&&last.date>expectedDate)
    return base('invalid',code);
  const closes=bars.map(b=>b.close);
  // RSI14 Wilder
  let rsi14=null;
  if(closes.length>=15){
    let g=0,l=0;
    for(let i=1;i<=14;i++){const c=closes[i]-closes[i-1];
      if(c>0)g+=c;else l-=c;}
    g/=14;l/=14;
    for(let i=15;i<closes.length;i++){const c=closes[i]-closes[i-1];
      g=(g*13+Math.max(c,0))/14;l=(l*13+Math.max(-c,0))/14;}
    rsi14=l===0?(g===0?50:100):100-100/(1+g/l);
  }
  // MACD 12/26/9,EMA 以首值种子递推(样本<35 仍算但标注靠 bars 数)
  let macdDif=null,macdDea=null,macdHist=null;
  if(closes.length>=35){
    let e12=closes[0],e26=closes[0],dea=null;
    const difs=[];
    for(let i=1;i<closes.length;i++){
      e12+=(closes[i]-e12)*2/13;e26+=(closes[i]-e26)*2/27;
      difs.push(e12-e26);
    }
    dea=difs[0];
    for(let i=1;i<difs.length;i++)dea+=(difs[i]-dea)*2/10;
    macdDif=difs[difs.length-1];macdDea=dea;
    macdHist=2*(macdDif-macdDea);
  }
  // KDJ 9/3/3,K/D 初值 50
  let k=null,d=null,j=null;
  if(bars.length>=9){
    let K=50,D=50;
    for(let i=8;i<bars.length;i++){
      const w=bars.slice(i-8,i+1);
      const hh=Math.max(...w.map(b=>b.high));
      const ll=Math.min(...w.map(b=>b.low));
      const rsv=hh===ll?50:(bars[i].close-ll)/(hh-ll)*100;
      K=K*2/3+rsv/3;D=D*2/3+K/3;
    }
    k=K;d=D;j=3*K-2*D;
  }
  const r={...base('ok',code),date:last.date,bars:bars.length,
    rsi14,macdDif,macdDea,macdHist,k,d,j};
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
