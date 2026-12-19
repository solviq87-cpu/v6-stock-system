// 并行线F: 六形态离线判定证据 日线自行计算
// 此前形态仅接 /api/v6/matches 命中原因(无时点数值未判)。本模块从
// 日线 bars 复算六形态结构指标: N字反转/倍量过左峰/均线粘合/
// 箱体突破/老鸭头/强势趋势。API sol 骨架要点: N字涨幅/回撤/再攻、
// 量比与越峰、均线离散、箱高/突破/箱位、鸭颈鸭头鸭嘴、趋势斜率/
// 效率。kind=calculated、adjust=none 未复权随证据暴露;样本不足
// null 不填零。不设策略阈值: 判定 op/threshold 由调用方(主工程
// 策略层)经 patterns6Evidence 传入,未传一律 unknown,不升级裁决。
// MoneyFlow 日级口径不变,本模块纯日级不冒充盘中。
import {payloadRejection,simulatedMarker} from './muse-wiring-state.mjs';
import {PATTERNS6} from './muse-wiring-batch1.mjs';
const dateOk=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
  s>='2000-01-01'&&s<='2099-12-31'&&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
const fin=v=>typeof v==='number'&&Number.isFinite(v);
const base=(status,code)=>({status,code,kind:'calculated',
  source:'daily-bars-patterns6',adjust:'none',date:null,bars:0,
  patterns:PATTERNS6.map(name=>({name,metrics:null}))});
const ma=(bars,k,end=bars.length)=>end>=k
  ?bars.slice(end-k,end).reduce((s,b)=>s+b.close,0)/k:null;
export function computePatterns6(bars,code,expectedDate){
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
       !['open','high','low','close','volume'].every(k=>fin(b[k]))||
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
  const n=bars.length,last=bars[n-1],close=last.close;
  if(expectedDate!==undefined&&last.date>expectedDate)
    return base('invalid',code);
  const pct=(a,b)=>fin(a)&&fin(b)&&b!==0?(a/b-1)*100:null;
  // N字: 近60日(不足取全部,至少20)内第一高点H1(不含末根)及其前
  // 低点L1、H1后至末根前低点L2;涨幅/回撤占涨幅/再攻越H1。
  let nShape=null;
  if(n>=20){
    const w=bars.slice(-60),m=w.length;
    let hi=0;for(let i=1;i<m-1;i++)if(w[i].high>w[hi].high)hi=i;
    let l1=0;for(let i=1;i<=hi;i++)if(w[i].low<w[l1].low)l1=i;
    let l2=hi;for(let i=hi;i<m-1;i++)if(w[i].low<w[l2].low)l2=i;
    const H1=w[hi].high,L1=w[l1].low,L2=w[l2].low;
    nShape={legUpPct:pct(H1,L1),
      retraceRatio:H1>L1?(H1-L2)/(H1-L1):null,
      reattackPct:pct(close,H1),
      peakDaysAgo:m-1-hi,troughDaysAgo:m-1-l2};
  }
  // 倍量过左峰: 左峰=此前60日(不含今日)最高价及其量;量比对左峰量
  // 与对前20日均量双口径,越峰=收盘相对左峰。
  let volPeak=null;
  if(n>=21){
    const prior=bars.slice(-61,-1);
    let pi=0;for(let i=1;i<prior.length;i++)
      if(prior[i].high>prior[pi].high)pi=i;
    const peak=prior[pi];
    const avg20=bars.slice(-21,-1).reduce((s,b)=>s+b.volume,0)/20;
    volPeak={leftPeak:peak.high,leftPeakDate:peak.date,
      overPeakPct:pct(close,peak.high),
      volVsPeak:peak.volume>0?last.volume/peak.volume:null,
      volVsAvg20:avg20>0?last.volume/avg20:null};
  }
  // 均线粘合: MA5/10/20/60 离散(极差/均值)与5日前离散变化。
  let maBond=null;
  if(n>=65){
    const spread=end=>{
      const ms=[5,10,20,60].map(k=>ma(bars,k,end));
      const mean=ms.reduce((s,v)=>s+v,0)/4;
      return (Math.max(...ms)-Math.min(...ms))/mean*100;
    };
    const nowS=spread(n),prevS=spread(n-5);
    maBond={ma5:ma(bars,5),ma10:ma(bars,10),ma20:ma(bars,20),
      ma60:ma(bars,60),spreadPct:nowS,spreadChange5Pct:nowS-prevS,
      closeVsMa20Pct:pct(close,ma(bars,20))};
  }
  // 箱体突破: 此前20日箱体(不含今日)高低,突破/箱高/箱位。
  let box=null;
  if(n>=21){
    const w=bars.slice(-21,-1);
    const hi=Math.max(...w.map(b=>b.high));
    const lo=Math.min(...w.map(b=>b.low));
    box={boxHigh:hi,boxLow:lo,boxHeightPct:pct(hi,lo),
      breakoutPct:pct(close,hi),
      boxPosPct:hi>lo?(close-lo)/(hi-lo)*100:null};
  }
  // 老鸭头: 鸭颈MA5-MA10、鸭头MA10-MA20、鸭嘴MA5日变化,相对收盘%;
  // 缩量回踩以量比前20均量与距MA10/20暴露,不判形态成立。
  let duck=null;
  if(n>=25){
    const m5=ma(bars,5),m10=ma(bars,10),m20=ma(bars,20);
    const avg20=bars.slice(-21,-1).reduce((s,b)=>s+b.volume,0)/20;
    duck={neckPct:(m5-m10)/close*100,headPct:(m10-m20)/close*100,
      mouthPct:(m5-ma(bars,5,n-1))/close*100,
      closeVsMa10Pct:pct(close,m10),closeVsMa20Pct:pct(close,m20),
      volVsAvg20:avg20>0?last.volume/avg20:null};
  }
  // 强势趋势: MA5>10>20>60排列事实、MA20斜率(5日)、20日收益、
  // 趋势效率=净涨幅/逐日绝对涨幅和。
  let trend=null;
  if(n>=65){
    const m5=ma(bars,5),m10=ma(bars,10),m20=ma(bars,20),m60=ma(bars,60);
    let path=0;for(let i=n-20;i<n;i++)
      path+=Math.abs(bars[i].close/bars[i-1].close-1);
    trend={aligned:m5>m10&&m10>m20&&m20>m60,
      ma20Slope5Pct:pct(m20,ma(bars,20,n-5)),
      ret20Pct:pct(close,bars[n-21].close),
      efficiency20:path>0?Math.abs(close/bars[n-21].close-1)/path:null,
      closeVsMa60Pct:pct(close,m60)};
  }
  const metrics=[nShape,volPeak,maBond,box,duck,trend];
  const r={...base('ok',code),date:last.date,bars:n,
    patterns:PATTERNS6.map((name,i)=>({name,metrics:metrics[i]}))};
  if(payloadRejection(r))return base('invalid',code);
  if(expectedDate!==undefined&&last.date!==expectedDate)r.status='stale';
  return r;
}
// 证据适配: specs={形态名:{metric,op,threshold}} 由主工程策略层传入;
// 缺 spec/指标 null 时 value=null,经 judgeEvidence 判 unknown,
// 不以结构指标自创命中。time 取末根日期15:00+08,陈旧由
// pipeline evidenceGroup 24h 门如实剔除。
const METRICS=Object.freeze({
  'N字反转':['legUpPct','retraceRatio','reattackPct'],
  '倍量过左峰':['overPeakPct','volVsPeak','volVsAvg20'],
  '均线粘合':['spreadPct','spreadChange5Pct','closeVsMa20Pct'],
  '箱体突破':['boxHeightPct','breakoutPct','boxPosPct'],
  '老鸭头':['neckPct','headPct','mouthPct','closeVsMa10Pct',
    'closeVsMa20Pct','volVsAvg20'],
  '强势趋势':['ma20Slope5Pct','ret20Pct','efficiency20',
    'closeVsMa60Pct']});
export function patterns6Evidence(result,specs={}){
  // batch78: 伪造/重复/缺位形态行、null 行、非六位代码此前产出
  // 重复证据或直接抛错;须与 computePatterns6 输出同形(六形态
  // 齐全且顺序一致)才转证据。
  // batch88: 手造 {status:'ok'} + 域外指标(效率99/离散负/量比负)
  // 此前转证据;须与 computePatterns6 产物同形(kind/source/adjust/
  // bars)且指标在物理域内,任一域外整组不转(不挑可用项洗白)。
  const DOMAIN={legUpPct:[-100,1e5],retraceRatio:[-10,10],
    reattackPct:[-100,1e5],overPeakPct:[-100,1e5],volVsPeak:[0,1e6],
    volVsAvg20:[0,1e6],spreadPct:[0,1e5],spreadChange5Pct:[-1e5,1e5],
    closeVsMa20Pct:[-100,1e5],boxHeightPct:[0,1e5],
    breakoutPct:[-100,1e5],boxPosPct:[-1e4,1e4],neckPct:[-1e4,1e4],
    headPct:[-1e4,1e4],mouthPct:[-1e4,1e4],closeVsMa10Pct:[-100,1e5],
    closeVsMa20Pct2:null,efficiency20:[0,2],
    ma20Slope5Pct:[-100,1e5],ret20Pct:[-100,1e5],
    closeVsMa60Pct:[-100,1e5],peakDaysAgo:[0,400],
    troughDaysAgo:[0,400],leftPeak:[0,1e6],ma5:[0,1e6],ma10:[0,1e6],
    ma20:[0,1e6],ma60:[0,1e6],boxHigh:[0,1e6],boxLow:[0,1e6]};
  const metricsBad=result&&Array.isArray(result.patterns)&&
    result.patterns.some(p=>p&&p.metrics!=null&&
      (typeof p.metrics!=='object'||Array.isArray(p.metrics)||
       Object.entries(p.metrics).some(([k,v])=>{
         if(k==='leftPeakDate')return !dateOk(v);
         if(v===null||typeof v==='boolean')return v!==null&&k!=='aligned';
         if(k==='aligned')return typeof v!=='boolean';
         const d=DOMAIN[k];
         return !d||!fin(v)||v<d[0]||v>d[1];
       })));
  if(!result||result.status!=='ok'||!Array.isArray(result.patterns)||
     result.kind!=='calculated'||result.source!=='daily-bars-patterns6'||
     result.adjust!=='none'||
     !Number.isSafeInteger(result.bars)||result.bars<1||result.bars>400||
     typeof result.code!=='string'||!/^\d{6}$/.test(result.code)||
     !dateOk(result.date)||result.patterns.length!==PATTERNS6.length||
     metricsBad||
     result.patterns.some((p,i)=>!p||typeof p!=='object'||
       Array.isArray(p)||p.name!==PATTERNS6[i]))
    return [];
  const time=Date.parse(`${result.date}T15:00:00+08:00`);
  return result.patterns.map(p=>{
    const raw=specs&&typeof specs==='object'&&!Array.isArray(specs)
      ?specs[p.name]:null;
    // 红方: 伪造/畸形 spec(未知指标、非法 op、非数值阈值)一律
    // 无 spec 处理判 unknown,不采用隐含默认值。
    const spec=raw&&typeof raw==='object'&&
      (METRICS[p.name]||[]).includes(raw.metric)&&
      ['>=','>','<=','<','=='].includes(raw.op)&&fin(raw.threshold)
      ?raw:null;
    const value=spec&&p.metrics&&fin(p.metrics[spec.metric])
      ?p.metrics[spec.metric]:null;
    return {code:result.code,id:`pattern-${p.name}`,time,
      value,op:spec?.op??null,threshold:spec?.threshold??null,
      basis:`daily-bars-patterns6:${p.name}:${spec?.metric??'no-spec'}`
        +`@${result.date}(calculated,unadjusted)`};
  });
}
