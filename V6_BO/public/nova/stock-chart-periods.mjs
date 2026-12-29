// Project the original drawer receipts without a separate provider or market loop.
import {normalizeCandles,aggregateCandles} from './market-evidence.js';

export const stockChartPeriods=[
 ['5m','5 分钟'],['15m','15 分钟'],['30m','30 分钟'],['60m','60 分钟'],
 ['day','日 K'],['week','周 K'],['month','月 K'],['year','年 K'],
];
export const isMinuteChart=period=>['5m','15m','30m','60m'].includes(period);

// Validate a single response before normalization can silently drop, sort or
// merge conflicting bars. A page of partial sessions remains display-only.
export function validDailyChartPage(rows,quality,code,now=Date.now()){
 if(!Array.isArray(rows)||!rows.length||!/^\d{6}$/.test(code)||
    quality?.securityIdentity==='conflict'||quality?.missingReason==='future-received-time'||
    quality?.tradeDate!=null&&quality.tradeDate!==rows.at(-1)?.date||
    quality?.receivedAt!=null&&(!Number.isSafeInteger(quality.receivedAt)||quality.receivedAt<=0||quality.receivedAt>now))return false;
 const normalized=normalizeCandles(rows,{now});
 if(normalized.length!==rows.length)return false;
 // An unverified header is an absence of evidence, not a second basis.
 // Never promote a legacy page from row hints. The UI retains the header.
 const bases=new Set();
 function addBasis(x,header=false){
  const values=[x?.adjust,x?.adjustment,header&&x?.priceBasis==='unverified'?null:x?.priceBasis];
  if(x?.priceAdjustment!=null){
   if(!x.priceAdjustment.mode)return false;
   values.push(x.priceAdjustment.mode);
  }
  for(const value of values)if(value!=null){
   if(!['qfq','hfq','unadjusted'].includes(value))return false;
   bases.add(value);
  }
  return bases.size<=1;
 }
 if(!addBasis(quality,true))return false;
 for(const [i,row] of rows.entries()){
  if(normalized[i].date!==row.date||[row.code,row.symbol].some(id=>id!=null&&id!==code)||
     [row.period,row.frequency].some(k=>k!=null&&!['1d','day','daily','日K','101',101].includes(k))||
     [row.knownAt,row.receivedAt,row.availableAt].some(t=>t!=null&&
       (!Number.isSafeInteger(t)||t<=0||t>(quality?.receivedAt??now))))return false;
  if(!addBasis(row))return false;
 }
 return true;
}

function roll(rows){
 const first=rows[0],last=rows.at(-1);
 const sum=rows.every(row=>Number.isFinite(row.volume))?rows.reduce((total,row)=>total+row.volume,0):null;
 return {date:last.date,open:first.open,close:last.close,high:Math.max(...rows.map(row=>row.high)),
  low:Math.min(...rows.map(row=>row.low)),volume:Number.isFinite(sum)?sum:null};
}

export function weekStart(day){
 const date=new Date(day+'T00:00:00Z');
 if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==day)return null;
 date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);
 return date.toISOString().slice(0,10);
}

export function historicalStockPeriod(rows,period){
 if(period!=='week')return aggregateCandles(rows,period);
 const weeks=new Map();
 for(const row of normalizeCandles(rows)){
  const monday=weekStart(row.date);
  if(!monday)continue;
  if(!weeks.has(monday))weeks.set(monday,[]);
  weeks.get(monday).push(row);
 }
 return [...weeks.values()].map(roll);
}

const shanghaiAt=(day,minute)=>Date.parse(day+'T00:00:00+08:00')+minute*60000;
const minuteDay=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(shanghaiAt(v,0))&&
 new Date(shanghaiAt(v,0)+28800000).toISOString().slice(0,10)===v;
const validClock=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;
const localStamp=at=>new Date(at+28800000).toISOString().slice(0,19).replace('T',' ');
const clockLabel=at=>localStamp(at).slice(11,16);
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const cleanMinute=x=>!!x&&!['conflict','quoteSourceConflict','sourceConflict','revoked','retracted','withdrawn',
 'invalidated','superseded','invalid','locked','denied','hidden','readOnly','adjusted','volumeUnitConflict',
 'simulated','fixture','mock','synthetic','canTrade','canTrain','canNotify','verifiedLive']
 .some(k=>x[k]!=null&&x[k]!==false);

// The latest daily bar can still be yesterday's during continuous trading.
// The owner session clock confirms today's trading date even in the lunch break.
export function minuteSessionDay(state,fallback,now=Date.now()){
 const c=state?.marketClock;
 return state?.authenticated===true&&state.sessionRole==='edit'&&!state.locked&&!state.denied&&
   c?.openDay===true&&minuteDay(c.day)&&validClock(state.now)&&state.now<=now&&
   localStamp(state.now).startsWith(c.day)&&localStamp(now).startsWith(c.day)?c.day:fallback;
}
function intervals(day,width,at){
 let count=0,next=null;
 for(const start of [570,780]){
  const t=shanghaiAt(day,start),n=Math.max(0,Math.min(120/width,Math.floor((at-t)/(width*60000))));
  count+=n;
  if(next===null&&n<120/width)next=t+(n+1)*width*60000;
 }
 return {count,next};
}
function minuteFloatShares(c,code,day,at){
 if(!cleanMinute(c)||c.code!==code||c.tradeDate!==day||!hash(c.sourceHash)||
    !Number.isSafeInteger(c.floatShares)||c.floatShares<1||!validClock(c.receivedAt)||c.receivedAt>at||
    !localStamp(c.receivedAt).startsWith(day))return null;
 return (/^(00|30)/.test(code)&&c.source==='szse'&&c.scope==='szse-a-share-list'||
   /^92/.test(code)&&c.source==='bse'&&c.scope==='bse-listed-company')?c.floatShares:null;
}
function sessionIdentity(d,code,day,now){
 const {period,source,receivedAt,through,minuteBars:rows,rawHash,checkedAt}=d;
 const step=period==='1m'?1:period==='5m'?5:0,secid=(code.startsWith('6')?'1.':'0.')+code;
 if(!step||!cleanMinute(d)||d.secid!==secid||d.priceBasis!=='unadjusted'||d.volumeUnit!=='shares'||
    d.canTrade!==false||d.canNotify!==false||d.canTrain!==false||d.completeForScope!==false||d.verifiedLive!==false||
    !['V6/baostock','V6/eastmoney','V6/tencent'].includes(source)||!hash(rawHash)||
    (source==='V6/baostock'?step!==5||!['baostock-sdk-worker','six-photo-receipt'].includes(d.rawKind):
      d.rawKind!=='vendor-response'||source==='V6/eastmoney'&&step!==1||source==='V6/tencent'&&/^(688|92)/.test(code))||
    ![checkedAt,receivedAt,now].every(validClock)||checkedAt>now||receivedAt>checkedAt||receivedAt<shanghaiAt(day,570)||
    now>=shanghaiAt(day,900)||rows.length!==d.observedBars||!rows.length||rows.length>240/step||
    d.refreshStatus!=null&&d.refreshStatus!=='temporary-failure')return false;
 const grid=intervals(day,step,checkedAt);
 if(d.expectedBars!==grid.count||d.nextCloseAt!==grid.next||d.gapBars!==grid.count-rows.length||
    through!==rows.at(-1)?.date||rows.length>grid.count)return false;
 let prior=0;
 for(const r of rows){
  if(!cleanMinute(r)||r.code!==code||r.secid!==secid||r.symbol!=null&&r.symbol!==code||r.role!=='stock'||
    r.period!==period||r.rawHash!==rawHash||r.source!==source||r.priceBasis!=='unadjusted'||r.volumeUnit!=='shares'||
    r.knownAt!==receivedAt||r.availableAt!==localStamp(receivedAt).slice(0,16)||!validClock(r.sourceAt)||
    r.sourceAt%60000!==0||r.sourceAt<=prior||r.sourceAt>r.knownAt||r.date!==localStamp(r.sourceAt).slice(0,16)||
    !r.date.startsWith(day+' ')||typeof r.name!=='string'||!r.name.trim()||r.name!==rows[0].name||
    ![r.open,r.high,r.low,r.close].every(v=>Number.isFinite(v)&&v>0)||
    r.high<Math.max(r.open,r.close)||r.low>Math.min(r.open,r.close)||
    !Number.isSafeInteger(r.volume)||r.volume<0)return false;
  const m=(r.sourceAt-shanghaiAt(day,0))/60000;
  if(!(m>570&&m<=690||m>780&&m<=900)||m%step)return false;
  if(r.amount!=null){
   if(source==='V6/tencent'||r.amountUnit!=='CNY'||d.amountUnit!=='CNY'||!Number.isFinite(r.amount)||
      r.amount<0||r.volume===0&&r.amount!==0||r.volume>0&&r.amount===0)return false;
   // Same unadjusted 100 bp tolerance as daily-turnover-sanity.js. The
   // amount remains the source value, never close times share volume.
   if(r.volume>0){
    const vwap=r.amount/r.volume;
    if(!Number.isFinite(vwap)||vwap<r.low*.99||vwap>r.high*1.01)return false;
   }
  }else if(r.amountUnit!=null||source!=='V6/tencent')return false;
  prior=r.sourceAt;
 }
 return true;
}
// Reuse one receipt across period buttons. Only the existing dashboard
// refresh or an explicit selection checks a new boundary. No chart interval.
export function minuteRefreshAt(d,now=Date.now()){
 if(d?.sessionMode!=='intraday')return now+(d?.status==='observed'?900000:30000);
 const next=validClock(d.nextCloseAt)&&d.nextCloseAt>now?d.nextCloseAt:Infinity;
 return Math.min(next,now+(d.status==='observed'&&!d.gapBars&&!d.refreshStatus?60000:15000));
}
export function previousMinuteIsNewer(previous,next){
 if(previous?.status!=='observed'||next?.status!=='observed'||previous.day!==next.day||previous.code!==next.code)return false;
 if(previous.sessionMode!=='intraday'||next.sessionMode!=='intraday')return false;
 return next.receivedAt<previous.receivedAt||next.checkedAt<previous.checkedAt||next.through<previous.through;
}
const minuteReasons={
 'minute-identity-unverified':'该日交易所名册尚不能核实该证券，需同日有效名册',
 'minute-not-authorized':'当前实例、会话或分钟来源未获授权，请核对本人权限',
 'minute-source-unavailable':'尚无当日授权分钟回执，收到同股同日原始数据后可重读',
 'no-closed-session':'当前日期未核实为可读交易日，请核对交易日和市场时钟',
 'waiting-interval':'首个原始区间未闭合',
 'disputed-session':'分钟回执冲突，待来源核对后重读',
 'busy':'分钟读取进行中，请稍后重试',
 'unavailable':'分钟来源或原始凭据未通过核验，请稍后重读',
 'empty':'没有可核实的分钟归档'
};
function historyHint(d){
 const r=d.historyRange;
 if(!r&&d.status==='minute-source-unavailable')return ' · 本机近期无已核历史分钟档';
 if(!r?.days?.length||!Array.isArray(r.days)||r.days.length>8||r.first!==r.days[0]||r.last!==r.days.at(-1)||
   r.days.some((day,i)=>!minuteDay(day)||day>=d.day||i>0&&day<=r.days[i-1]))return '';
 return ' · 已核历史 '+r.days.join('、');
}
export function minuteReadout(data,{code,day,period,now=Date.now()}){
 const empty=message=>({rows:[],points:[],message,day,code});
 if(typeof code!=='string'||!/^\d{6}$/.test(code)||!minuteDay(day)||!validClock(now)||
    data?.ok!==true||data.code!==code||data.symbol!=null&&data.symbol!==code||data.day!==day||
    !cleanMinute(data)||!Array.isArray(data.minuteBars)||!(isMinuteChart(period)||period==='line'))
  return empty('分钟证券、交易日或权限不符，已隔离');
 const current=data.sessionMode==='intraday',native=period==='line';
 const width=native?(data.period==='1m'?1:5):parseInt(period,10);
 const grid=intervals(day,width,now);
 const next=grid.next?' · 下一完整区间 '+clockLabel(grid.next):'';
 if(data.status!=='observed'){
  const reason=Object.hasOwn(minuteReasons,data.status)?minuteReasons[data.status]:minuteReasons.unavailable;
  const wait=data.status==='waiting-interval'&&validClock(data.nextCloseAt)&&data.nextCloseAt>now?
    '，等待 '+clockLabel(Math.max(data.nextCloseAt,grid.next||0)):'';
  return empty(day+' · '+reason+wait+historyHint(data));
 }
 if(current?!sessionIdentity(data,code,day,now):data.sessionMode!=null||now<shanghaiAt(day,900))
  return empty(day+' · 分钟来源、时点或量价口径不符，已隔离');
 const raw=data.minuteBars;
 const series=native&&current?{rows:raw.map(r=>({...r})),step:width,source:data.source,receivedAt:data.receivedAt}:
   rollMinutes(raw,{code,day,period:native?'5m':period,now},current);
 if(!series.rows.length){
  if(current&&!grid.count&&grid.next)return {...empty(day+' · '+width+' 分钟首个区间未闭合，等待 '+clockLabel(grid.next)),waiting:true};
  return empty(day+' · 缺少完整'+width+'分钟区间，缺口不补画'+next);
 }
 const capital=current?minuteFloatShares(data.capital,code,day,data.receivedAt):null;
 const rows=series.rows.map((r,i,a)=>{
  const time=Date.parse(r.date.replace(' ','T')+':00+08:00');
  const gap=i>0&&time-Date.parse(a[i-1].date.replace(' ','T')+':00+08:00')!==width*60000;
  return {...r,gap,sourceAt:time,turnover:capital&&Number.isSafeInteger(r.volume)?100*r.volume/capital:null};
 });
 for(const [i,r] of rows.entries()){
  for(const n of [5,10,20]){
   const window=rows.slice(Math.max(0,i+1-n),i+1);
   if(window.length===n&&!window.slice(1).some(b=>b.gap)){
    r['ma'+n]=window.reduce((value,b,j)=>value+(b.close-value)/(j+1),0);
   }
  }
 }
 const points=rows.map(r=>({at:r.sourceAt,value:r.close,minute:r.date.slice(11),source:series.source+' / '+width+'m'}));
 const label=({'V6/baostock':'BaoStock','V6/tencent':'腾讯','V6/eastmoney':'东财','V6/sina':'新浪'})[series.source]||series.source;
 const missing=grid.count-rows.length;
 const basis=(current?'盘中已闭合':'历史归档')+' · '+label+' '+series.step+'分钟 · 未复权';
 const message=day+' · 截至 '+rows.at(-1).date.slice(11)+' · 已取得 '+rows.length+'/'+grid.count+' 根'+
   (missing>0?' · 缺 '+missing+' 根':'')+(current?next:'')+
   ' · 接收 '+localStamp(series.receivedAt).slice(current?11:0)+(data.refreshStatus?' · 更新暂缓，保留原回执':'');
 return {...series,rows,points,code,day,width,current,basis,message,nextCloseAt:grid.next};
}

// Bare arrays remain limited to the existing finalized historical path.
export function stockMinutePeriod(raw,options){
 return rollMinutes(raw,options,false);
}
function rollMinutes(raw,{code,day,period,now=Date.now()},current){
 if(!/^\d{6}$/.test(code)||!isMinuteChart(period)||!Array.isArray(raw))return {rows:[]};
 const width=parseInt(period,10),groups=new Map();
 const closeTime=Date.parse(day+'T15:00:00+08:00');
 if(!Number.isFinite(closeTime)||!current&&closeTime>now||new Date(closeTime+28800000).toISOString().slice(0,10)!==day)return {rows:[]};
 const secid=(code.startsWith('6')?'1.':'0.')+code;
 for(const row of raw){
  if(row?.code!==code||row.role!=='stock'||row.priceBasis!=='unadjusted'||row.volumeUnit!=='shares'||
     !['1m','5m'].includes(row.period)||(row.secid!=null&&row.secid!==secid)||
     typeof row.date!=='string'||row.date.slice(0,10)!==day||!/^\d{4}-\d\d-\d\d \d\d:[0-5]\d$/.test(row.date)||
     typeof row.source!=='string'||!row.source.trim()||!Number.isSafeInteger(row.knownAt)||!current&&row.knownAt<closeTime||row.knownAt>now||
     ![row.open,row.high,row.low,row.close].every(value=>Number.isFinite(value)&&value>0)||
     row.low>Math.min(row.open,row.close)||row.high<Math.max(row.open,row.close))continue;
  const [hours,mins]=row.date.slice(11).split(':').map(Number);
  const minute=hours*60+mins,origin=minute>570&&minute<=690?570:minute>780&&minute<=900?780:null;
  const step=parseInt(row.period,10);
  if(origin===null||(minute-origin)%step)continue;
  const key=JSON.stringify([row.source,row.period,row.knownAt]);
  if(!groups.has(key))groups.set(key,{source:row.source,step,receivedAt:row.knownAt,byMinute:new Map(),conflicts:new Set()});
  const group=groups.get(key),prior=group.byMinute.get(minute);
  const bar={...row,volume:Number.isSafeInteger(row.volume)&&row.volume>=0?row.volume:null};
  if(prior&&['open','high','low','close','volume'].some(field=>prior[field]!==bar[field]))group.conflicts.add(minute);
  group.byMinute.set(minute,bar);
 }
 let best={rows:[]};
 for(const group of groups.values()){
  const rows=[];
  for(const start of [570,780]){
   for(let end=start+width;end<=start+120;end+=width){
    const window=[];
    for(let minute=end-width+group.step;minute<=end;minute+=group.step){
     if(group.conflicts.has(minute)||!group.byMinute.has(minute))break;
     window.push(group.byMinute.get(minute));
    }
    if(window.length===width/group.step){
     const bar=roll(window);
     if(!Number.isSafeInteger(bar.volume))bar.volume=null;
     if(window.every(r=>r.amountUnit==='CNY'&&Number.isFinite(r.amount)&&r.amount>=0)){
      const total=window.reduce((sum,r)=>sum+r.amount,0);
      if(Number.isFinite(total))bar.amount=total;
     }
     rows.push(bar);
    }
   }
  }
  if(rows.length>best.rows.length)best={rows,source:group.source,step:group.step,receivedAt:group.receivedAt};
 }
 return best;
}

export function dailyCandleReceipt(row,quality,{code,now=Date.now()}={}){
 const basis=quality?.priceBasis;
 const source=quality?.source;
 const receivedAt=quality?.receivedAt;
 if(!row||!['qfq','hfq','unadjusted'].includes(basis)||typeof source!=='string'||!source.trim()||
    quality?.securityIdentity!=='matched'||[row.code,row.symbol].some(value=>value!=null&&value!==code)||
    !Number.isSafeInteger(receivedAt)||receivedAt<=0||receivedAt>now)return null;
 const comparable=basis==='qfq'&&row.periodComplete===true&&row.changeBasis==='qfq-adjacent-session'&&
  Number.isFinite(row.adjustedPreviousClose)&&row.adjustedPreviousClose>0;
 let shares=row.volumeStatus==='reported'&&Number.isSafeInteger(row.volumeShares)&&row.volumeShares>=0?row.volumeShares:null;
 const unit={shares:'股',share:'股','股':'股',lots:'手',lot:'手','手':'手'}[row.volumeUnit];
 const consistent=shares!==null&&Number.isFinite(row.volume)&&row.volume>=0&&
  (unit==='股'?row.volume===shares:unit==='手'&&(row.sharesPerLot==null||row.sharesPerLot===100)&&
   (row.volume===shares/100||row.reportedVolumeShares===shares&&Math.round(shares/100)===row.volume))&&
  (row.reportedVolumeShares==null||row.reportedVolumeShares===shares);
 const conflict=shares!==null&&!consistent&&row.volume!=null;
 if(!consistent)shares=null;
 const originalShares=shares!==null&&(unit==='股'&&row.volume===shares||row.reportedVolumeShares===shares);
 const originalLots=shares!==null&&!originalShares&&unit==='手'&&Number.isFinite(row.volume)&&row.volume>=0&&row.volume===shares/100;
 return {source,basis,receivedAt,comparable,previous:comparable?row.adjustedPreviousClose:null,
  change:comparable&&Number.isFinite(row.chg)?row.chg:null,
  changePct:comparable&&Number.isFinite(row.pct)?row.pct:null,
  amplitude:comparable&&Number.isFinite(row.amp)?row.amp:null,
  shares,originalShares,originalLots:originalLots?row.volume:null,volumeStatus:conflict?'conflict':row.volumeStatus,
  amount:dailyAmount(row,quality)};
}

export function dailyAmount(row,quality){
 if(quality?.securityIdentity!=='matched'||quality.amountUnit!=='CNY'||row.amountUnit!=='CNY'||
    quality.amountMethod!==row.amountMethod||!Number.isFinite(row.amount)||row.amount<0)return null;
 if(row.amountMethod==='reported'&&row.amountStatus==='reported'&&row.amountYuan===row.amount&&
    (row.amount>0?row.volumeShares!==0:row.volumeShares===0))
  return {amount:row.amount,amountMode:'供应商成交额'};
 if(row.amountMethod==='close-times-volume-estimate'&&row.amountStatus==='estimate'&&row.amountYuan==null)
  return {amount:row.amount,amountMode:'收盘价乘量估算成交额'};
 return null;
}

// Only a confirmed exclusive cursor can extend this chart. The original
// eligibility bit describes the returned daily history, never a training run.
export function dailyPageReceipt(result,rows,previous=null,now=Date.now()){
 const quality=result.dataQuality,first=rows[0]?.date?.replaceAll('-',''),last=rows.at(-1)?.date;
 const more=result.hasMore;
 const cursor=more===true?result.nextEnd:null;
 const linked=result.continuity!=null||previous!=null;
 if(linked&&(typeof more!=='boolean'||!more&&(result.nextEnd!==null||result.continuity?.preceding!==null))||
    more===true&&(!/^\d{8}$/.test(cursor)||cursor!==first||!/^[a-f0-9]{64}$/.test(result.continuity?.preceding))||
    more!==true&&result.nextEnd!=null)throw Error('历史日线分页游标与当前记录不一致');
 const value=quality?.learningEligible;
 const verified=quality?.securityIdentity==='matched'&&quality.dailyBarFinalityUsable===true&&
  quality.priceBasis==='qfq'&&quality.quoteAt===null&&quality.tradeDate===last&&quality.rebuiltTail!==true&&
  Number.isSafeInteger(quality.receivedAt)&&quality.receivedAt>0&&quality.receivedAt<=now;
 const eligible=value===false?false:value===true&&verified?true:null;
 const learning=previous===null?eligible:previous.learning===false||eligible===false?false:
  previous.learning===true&&eligible===true?true:null;
 const amount=quality?.amountUnit==='CNY'?quality.amountMethod:null;
 const method=previous&&previous.method!==amount||rows.some(r=>r.amountMethod!=null&&r.amountMethod!==amount||
  r.amountUnit!=null&&r.amountUnit!=='CNY'||r.amountStatus==='conflict')?null:amount;
 return {cursor,learning,method,more:typeof more==='boolean'?more:null};
}

export function dailyPageLabel({learning,method,more,cursor}){
 return ['日线学习资格 '+(learning===true?'符合数据门槛（不代表已训练）':learning===false?'不符合':'待核验'),
  method==='reported'?'成交额为来源实报':method==='close-times-volume-estimate'?'成交额按收盘价乘股数估算':'成交额口径待核验',
  more===true?'更早记录截止 '+cursor+'（不含）':more===false?'已到当前档案起点':'分页状态待核验'].join(' · ');
}

// Older pages are display-only. Check the exclusive cursor, history digest and
// original receipt before interpreting a lag relative to the newest session.
export function linkedDailyPage(data,code,previous=null,now=Date.now()){
 const q=data?.dataQuality,rows=data?.rows;
 if(data?.ok!==true||data.code!==code||data.symbol!=null&&data.symbol!==code||
    data.period!=='day'||data.priceBasis!=='qfq'||q?.priceBasis!==data.priceBasis||
    q.mode!=='historical-bars'||q.frequency!=='1d'||q.securityIdentity!=='matched'||!Number.isSafeInteger(q.receivedAt)||
    typeof q.source!=='string'||!q.source.trim()||q.quoteAt!==null||
    q.canTrade!==false||q.canNotify!==false||q.verifiedLive!==false||
    data.canTrade===true||data.canNotify===true||data.canTrain===true||
    !Array.isArray(rows)||data.n!==rows.length||data.n>240||
    !validDailyChartPage(rows,q,code,now)||data.asOf!==rows.at(-1).date||q.tradeDate!==data.asOf||
    rows.some(r=>r.volumeShares!=null&&(!Number.isSafeInteger(r.volumeShares)||r.volumeShares<0))||
    !/^[a-f0-9]{64}$/.test(data.continuity?.through)||
    data.historicalOnly===true&&data.closeSnapshotId==null&&
     (data.canTrade!==false||data.canNotify!==false||data.currentQuote!=null||
      q.amountMethod!=='close-times-volume-estimate'||q.amountUnit!=='CNY')||
    data.closeSnapshotId!=null&&(!/^[a-f0-9]{24}$/.test(data.closeSnapshotId)||
     data.historicalOnly!==true||data.canTrade!==false||data.canNotify!==false))
  throw Error('日线身份、日期或口径无法核对');
 dailyPageReceipt(data,rows,null,now);
 if(!previous)return data;
 const prior=previous.dataQuality,unit=previous.rows[0].volumeUnit;
 if(previous.code!==code||previous.hasMore!==true||data.currentQuote!=null||
    previous.historicalOnly!==data.historicalOnly||
    previous.closeSnapshotId!==data.closeSnapshotId||previous.continuity.preceding!==data.continuity.through||
    data.asOf.replaceAll('-','')>=previous.nextEnd||q.source!==prior.source||q.receivedAt!==prior.receivedAt||
    q.targetDate!==prior.targetDate||q.amountMethod!==prior.amountMethod||q.amountUnit!==prior.amountUnit||
    !['lots','shares'].includes(unit)||[previous.rows,rows].some(page=>page.some(r=>r.volumeUnit!==unit)))
  throw Error('更早日线与当前记录不连续');
 // klineObservation stamps an intentional end cutoff as behind target.
 // Preserve this fact separately for display. Every unrelated denial,
 // including a nested stale or locked flag, still goes to the normal guard.
 if(q.freshness==='source-lagging'&&q.missingReason==='source-behind-target'&&
    /^\d{4}-\d{2}-\d{2}$/.test(q.targetDate)&&q.targetDate>=previous.asOf&&!Object.hasOwn(q,'historicalFreshness')){
  const {freshness,...quality}=q;
  return {...data,dataQuality:{...quality,historicalFreshness:freshness}};
 }
 return data;
}
