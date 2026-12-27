import {receiptOk} from './muse-wiring-state.mjs';
// Price origin follows one immutable review generation. Never silently
// switch a selected close to the latest network quote after a refresh.
export async function stockCloseBinding(state,code,read,selection=null){
 const meta=state?.closeScan;
 const invalid=()=>{throw Error('收盘批次或证券已变更，请重新查询');};
 if(!meta||state.marketClock?.trading!==false||meta.day!==state.localCloseBreadth?.day||
    meta.historicalOnly!==true||meta.canTrade!==false||meta.canNotify!==false||
    meta.decisionUsable!==false||!/^[a-f0-9]{24}$/.test(meta.snapshotId)){
  if(selection?.closeSnapshotId)invalid();
  return null;
 }
 if(!/^\d{6}$/.test(code))invalid();
 let row=selection;
 if(!row?.closeSnapshotId){
  const result=await read('/api/search?q='+code);
  if(receiptOk(result)!==true||!Array.isArray(result.items))invalid();
  const matches=result.items.filter(x=>x.code===code);
  if(matches.length>1)invalid();
  row=matches[0];
 }
 if(!row?.closeSnapshotId)return null;
 if(row.code!==code||row.closeSnapshotId!==meta.snapshotId||row.closeDay!==meta.day||
    row.canTrade!==false||row.canNotify!==false||row.historicalOnly!==true)invalid();
 return {code,day:meta.day,snapshot:meta.snapshotId};
}

// Search keeps current rows first on duplicate codes. A read-only close
// review may already have a stronger receipt from the original daily chart.
// Never apply it to a live request or mix a different security or date.
export function reportedChartBinding(bars,meta,code){
 if(!/^\d{6}$/.test(code)||!/^[a-f0-9]{24}$/.test(meta?.snapshotId)||
    !/^\d{4}-\d{2}-\d{2}$/.test(meta.day)||meta.liveCertified!==false||
    meta.decisionUsable!==false||receiptOk(bars)!==true||
    ![bars,meta].every(v=>v?.historicalOnly===true&&v.canTrade===false&&v.canNotify===false)||
    !Array.isArray(bars.rows)||bars.rows.at(-1)?.date!==meta.day)
  throw Error('日线不属于本次收盘复盘');
 const binding={code,day:meta.day,snapshot:meta.snapshotId};
 checkCloseStock(bars,binding);
 return binding;
}

export function closeStockUrl(url,binding){
 if(!binding)return url;
 const [path,query]=url.split('?'),params=new URLSearchParams(query);
 if(params.get('code')!==binding.code||params.getAll('code').length!==1||
    !['/api/kline','/api/analyze','/api/kline-marks'].includes(path))throw Error('复盘查询范围不一致');
 params.set('day',binding.day);
 params.set('snapshot',binding.snapshot);
 if(path==='/api/kline')params.set('prefer','reported');
 return path+'?'+params;
}

// The same immutable quote must back a selected stock, its chart and rule review.
// A matching date and scan alone cannot identify an individual observation.
export function bindCloseQuote(binding,analysis){
 checkCloseStock(analysis,binding);
 const q=analysis.currentQuote;
 if(!q||q.code!==binding.code||q.tradeDate!==binding.day||!/^[a-f0-9]{64}$/.test(q.quoteRecordId)||
    !Number.isFinite(q.price)||q.price<=0||!Number.isSafeInteger(q.quoteAt)||
    !Number.isSafeInteger(q.receivedAt)||q.quoteAt>q.receivedAt||q.receivedAt>Date.now()||
    analysis.tradeDate!==binding.day||!sameCloseQuote(q,analysis))throw Error('收盘分析与报价凭据不一致');
 const {quoteRecordId,price,quoteAt,receivedAt}=q;
 return {...binding,quote:{quoteRecordId,price,quoteAt,receivedAt}};
}

function sameCloseQuote(q,other){
 return q.quoteRecordId===other?.quoteRecordId&&q.price===other.price&&
   q.quoteAt===other.quoteAt&&q.receivedAt===other.receivedAt;
}

export function matchesCloseQuote(binding,q){
 return q?.code===binding.code&&q.tradeDate===binding.day&&
   !!binding.quote&&sameCloseQuote(binding.quote,q);
}

export function checkCloseStock(value,binding){
 if(binding&&(value?.code!==binding.code||value.closeSnapshotId!==binding.snapshot||
    (Array.isArray(value.rows)?value.rows.some(b=>!b.date||b.date>binding.day):value.asOf!==binding.day)))
  throw Error('复盘证券、日期或批次不一致');
 if(binding?.quote&&Array.isArray(value.rows)&&!matchesCloseQuote(binding,value.currentQuote))
  throw Error('日线与所选个股的报价凭据不一致');
 return value;
}

export function sameSessionArchive(m,date){
 const start=Date.parse(date+'T15:00:00+08:00');
 const end=Date.parse(date+'T23:59:59.999+08:00');
 return m.receiptBasis==='same-day-close-archive'&&m.delayedReceipt===false&&
  m.turnoverCheck==null&&m.publishedAt==null&&m.snapshotVersion==null&&
  typeof m.quoteRecordId==='string'&&/^[a-f0-9]{64}$/.test(m.quoteRecordId)&&
  [m.quoteAt,m.receivedAt,m.historyReceivedAt].every(t=>Number.isSafeInteger(t)&&t>=start&&t<=end)&&
  m.receivedAt>=m.quoteAt&&m.historyReceivedAt>=start+600000&&
  m.availableAt===Math.max(m.receivedAt,m.historyReceivedAt)&&
  Number.isSafeInteger(m.checkedAt)&&m.checkedAt>=m.availableAt&&m.checkedAt<=Date.now();
}
// Verify the server's published amount at the original Tencent CNY step.
export function closeAmountReceipt(m){
 const step=/^920[0-9]{3}$/.test(m.code)?100:10000;
 return Number.isSafeInteger(m.amountYuan)&&m.amountYuan>0&&Number.isFinite(m.historyAmountYuan)&&
  m.historyAmountYuan>0&&(m.amountYuan===Math.round(m.historyAmountYuan/step)*step||
    (m.source==='tencent'&&m.scope==='market-close'&&m.historySource==='ths'&&m.amountUnit==='CNY'&&
     /^(00|30|60|68)\d{4}$/.test(m.code)&&m.amountYuan%step===0&&
     m.historyAmountYuan-m.amountYuan===step/2&&step/2<=m.amountYuan*.001&&
     ['exact','rounded-lots'].includes(m.volumeComparison)));
}
// Validate the original server decision against both measurements. There
// is no tolerance for a changed bar, archived amount or receipt identity.
export function closeVolumeReceipt(m){
 const shares=m.historyVolumeShares,quote=m.volumeShares,v=m.volumeCheck;
 if(!Number.isSafeInteger(shares)||shares<=0||!Number.isSafeInteger(quote)||quote<=0)return false;
 if(m.volumeComparison==='within-three-lots'){
  return v?.decisionStable===true&&v.accepted===true&&v.reason===m.volumeComparison&&v.source==='ths'&&v.selected===shares&&
    v.left===shares&&v.right===quote&&v.delta===Math.abs(shares-quote)&&v.delta>0&&
    v.delta<=300&&v.delta*100<=Math.min(shares,quote)&&m.amountUnit==='CNY'&&
    closeAmountReceipt(m);
 }
 if(v!=null)return false;
 if(shares===quote)return m.volumeComparison==='exact';
 return m.volumeComparison==='rounded-lots'&&quote%100===0&&Math.abs(shares-quote)<=50&&
   (shares!==quote+50||closeAmountReceipt(m));
}
// A mark can precede the snapshot cutoff. Its own bar must still match the requested day.
export function checkStockMarks(value,code,date,binding,editor){
 if(!date||receiptOk(value)!==true||value.code!==code||value.asOf!==date||value.focusBar?.date!==date)
  throw Error('标记证券或交易日与请求不符');
 if(binding&&(binding.code!==code||date>binding.day||value.closeSnapshotId!==binding.snapshot||
    value.historicalOnly!==true||value.canTrade!==false||value.canNotify!==false))
  throw Error('标记与所选收盘批次不一致');
 if(binding){
  const m=value.closeMeasures;
  // THS preserves original shares. Tencent may only report whole lots.
  // Compare the candle to its own source, retaining both measurements.
  const shares=m?.historySource==='ths'?m.historyVolumeShares:m?.volumeShares;
  if(value.currentQuote!=null||value.flow!=null||value.flowObservation!=null||
     value.poolMeasures!=null||value.dailyReview!=null||m!=null&&(
      m.closeSnapshotId!==binding.snapshot||m.tradeDate!==date||date!==binding.day||
      m.code!==code||m.historySource!==value.historySource||m.historyReceivedAt!==value.historyReceivedAt||
      m.price!==value.focusBar.close||!Number.isSafeInteger(shares)||shares<=0||shares!==value.focusBar.volumeShares||
      m.source!=='tencent'||m.scope!=='market-close'||!Number.isSafeInteger(m.volumeShares)||m.volumeShares<=0||
      !['ths','tx'].includes(m.historySource)||
      m.historySource==='ths'&&!closeVolumeReceipt(m)||
      (m.receiptBasis==='same-day-close-archive'?!sameSessionArchive(m,date):m.delayedReceipt!==true)||
      m.retrospective!==true||m.canTrade!==false||m.canNotify!==false||m.canTrain!==false))
   throw Error('标记补充数据与所选收盘批次不一致');
 }
 if(!editor&&(value.canSeePaper!==false||Object.hasOwn(value,'paper')))
  throw Error('标记读取权限已变化，请重新打开');
 return value;
}

// The chart, analysis and supplemental reads may finish in any order.
export function stockReceiptMatches(value,code){
 return /^\d{6}$/.test(code)&&receiptOk(value)===true&&value.code===code&&
  (value.symbol==null||value.symbol===code)&&
  (value.currentQuote?.code==null||value.currentQuote.code===code);
}

// Attach the service's algorithm layer only to the daily series it used.
// The private paper layer never supplies an algorithm marker.
export function chartAlgorithmMarks(chart,marks,code){
 const q=chart?.dataQuality,last=chart?.rows?.at(-1),algo=marks?.algo;
 if(!stockReceiptMatches(chart,code)||!stockReceiptMatches(marks,code)||!last||
    q?.securityIdentity!=='matched'||!q.source||q.source!==marks.historySource||
    !q.priceBasis||q.priceBasis!==marks.priceBasis||
    !Number.isSafeInteger(q.receivedAt)||q.receivedAt!==marks.historyReceivedAt||
    chart.closeSnapshotId!==marks.closeSnapshotId||marks.asOf!==last.date||
    !['date','open','high','low','close'].every(k=>last[k]===marks.focusBar?.[k])||
    !['buy','t','lock'].every(k=>Array.isArray(algo?.[k])))return null;
 const bars=new Map(chart.rows.slice(-60).map(x=>[x.date.replaceAll('-',''),x]));
 const byDay=new Map();
 for(const kind of ['buy','t','lock'])for(const item of algo[kind]){
  const bar=bars.get(item?.date);
  if(!bar||item.code!=null&&item.code!==code||item.type==='histzt')continue;
  let label;
  if(kind==='t'){
   if(![bar.high,bar.low,bar.close].every(Number.isFinite)||item.high!==+bar.high.toFixed(3)||item.low!==+bar.low.toFixed(3)||!(bar.close>0)||
      bar.low<=0||bar.low>bar.close||bar.high<bar.close||(bar.high-bar.low)/bar.close<0.04|| // server.js KL_T_AMP, compare before display rounding
      item.amp!==+((bar.high-bar.low)/bar.close*100).toFixed(1))continue;
   label='做T区间 '+item.low+'–'+item.high+' 元 · 振幅 '+item.amp+'%';
  }else if(kind==='buy')label=item.label||item.type;
  else label=item.note;
  if(typeof label!=='string'||!label.trim())continue;
  const prev=byDay.get(bar.date);
  byDay.set(bar.date,{at:bar.date,label:prev?prev.label+'、'+label:label});
 }
 return byDay;
}

// Keep the selected quote separate from adjusted daily bars. A later history
// download may explain a close, but cannot supply an intraday ratio.
export function stockVolumeText(stock,now=Date.now()){
 const q=stock?.measurement;
 if(!q||stock.quoteConflict||q.code!==stock.code||q.quoteAt!==stock.quoteAt||
    q.price!==stock.price||q.quoteSource!==stock.quoteSource||!q.quoteSource||
    q.quoteStatus==='conflict'||!Number.isSafeInteger(q.quoteAt)||q.quoteAt<=0||
    !Number.isSafeInteger(q.receivedAt)||q.receivedAt<q.quoteAt||q.receivedAt>now||
    !Number.isSafeInteger(q.volumeShares)||q.volumeShares<0)return '';
 const review=q.closeReview;
 const archive=review?.retrospective===true&&review.canTrade===false&&review.canNotify===false&&
  review.code===q.code&&review.tradeDate===q.tradeDate&&q.quoteRecordId&&review.quoteRecordId===q.quoteRecordId&&
  review.quoteAt===q.quoteAt&&review.volumeStats?.status==='close'&&
  review.volumeStats.historyReceivedAt>q.quoteAt&&review.volumeStats.historyReceivedAt<=review.computedAt&&
  review.computedAt<=now;
 const v=archive?review.volumeStats:q.volumeStats;
 const value=(x,unit)=>Number.isFinite(x)&&x>=0?x+unit:'未知';
 const label=q.quoteSource+' 报价成交量 '+q.volumeShares+' 股 · 换手率 '+value(q.turnover,'%');
 if(!v||v.unit!=='shares'||v.quoteAt!==q.quoteAt||v.tradeDate!==q.tradeDate||
    !v.historySource||!v.historyThrough||v.historyThrough>=q.tradeDate||
    !Number.isSafeInteger(v.historyReceivedAt)||!archive&&v.historyReceivedAt>q.quoteAt)
  return label+' · 五日基准待核';
 const close=v.status==='close'&&v.tradingMinutes===240;
 const live=v.status==='intraday'&&v.tradingMinutes>0&&v.tradingMinutes<240&&
  q.quoteStatus==='recent-unverified'&&!q.missingReason&&now-q.quoteAt<=15000;
 if(!live&&!close)return label+' · 盘中量比待核';
 return label+' · '+(archive?'盘后复算':close?'收盘':'盘中')+'量比 '+
  value(close?v.dayVolumeMultiple:v.liveVolumeRatio,' 倍')+' · 累计交易 '+v.tradingMinutes+' 分钟'+
  ' · 换手率倍数 '+value(v.turnoverMultiple,' 倍')+' · '+v.historySource+' 截至 '+v.historyThrough+
  ' 前五日均量 '+value(v.avgVolume5,' 股')+' · 前五日均换手率 '+value(v.avgTurnover5,'%');
}
