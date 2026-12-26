export function exchangeTurnoverSummary(r,q,day,{kv,num,stamp,text}){
 const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
 const sameDay=t=>Number.isSafeInteger(t)&&t>=Date.parse(day+'T00:00:00+08:00')&&t<=Date.parse(day+'T23:59:59.999+08:00');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isSafeInteger(q.evaluatedAt)||r.provider!=='tencent'||!sameDay(q.batchAt)||q.batchAt<Date.parse(day+'T15:00:00+08:00'))return '';
 return [r.szseTurnover,r.bseTurnover].map((s,index)=>{
  const north=index===1,market=north?'北交所':'深交所',region=north?'北交所':'深市';
  if(!s||s.source!==(north?'bse':'szse')||s.scope!==(north?'bse-listed-company':'szse-a-share-list')||
     s.tradeDate!==day||!sameDay(s.receivedAt)||s.availableAt!==Math.max(q.batchAt,s.receivedAt)||s.availableAt>q.evaluatedAt||
     ![s.observed,s.consistent,s.different,s.zeroVolume,s.unavailable,r.dated].every(n=>Number.isSafeInteger(n)&&n>=0)||
     s.observed!==s.consistent+s.different+s.zeroVolume+s.unavailable||s.observed>r.dated)return '';
  let proof;
  if(north){
   const pages=s.pages;
   if(!Array.isArray(pages)||!pages.length||pages.length>Math.min(500,s.observed)||
      !pages.every(p=>hash(p?.sourceHash)&&sameDay(p.receivedAt)&&p.receivedAt<=s.receivedAt)||
      new Set(pages.map(p=>p.sourceHash)).size!==pages.length||!pages.some(p=>p.receivedAt===s.receivedAt)||
      s.sourceHash!==(pages.length===1?pages[0].sourceHash:null))return '';
   proof='<details><summary>北交所名册来源 · '+pages.length+' 页</summary>'+
    pages.map(p=>'<p style="overflow-wrap:anywhere">'+stamp(p.receivedAt)+' · SHA-256 · '+text(p.sourceHash)+'</p>').join('')+'</details>';
  }else{
   if(!hash(s.sourceHash))return '';
   proof='<p style="overflow-wrap:anywhere">名册文件 SHA-256 · '+text(s.sourceHash)+'</p>';
  }
  return '<div data-'+s.source+'-summary><h4>'+region+'同日收盘样本 · 流通股本复算</h4>'+
   kv([['交易日',day],['纳入样本',num(s.observed,' 只')],['与腾讯原报两位一致',num(s.consistent,' 只')],
    ['与腾讯原报不同',num(s.different,' 只')],['腾讯报零成交量',num(s.zeroVolume,' 只')],['无法比较',num(s.unavailable,' 只')],
    [market+'名册接收',stamp(s.receivedAt)],['证据齐备',stamp(s.availableAt)]])+proof+
   '<p>'+market+'名册提供流通股本，成交量来自腾讯。范围限本批符合条件的'+region+'样本，仅供盘后复盘。独立实时行情尚未认证。</p></div>';
 }).join('');
}
function checkedCapital(m,dayEnd){
 const e=m.exchangeTurnover,north=/^92\d{4}$/.test(m.code);
 const market=north?'北交所':'深交所';
 if(!e||e.code!==m.code||e.tradeDate!==m.tradeDate||!north&&!/^[03]\d{5}$/.test(m.code)||
    e.source!==(north?'bse':'szse')||e.scope!==(north?'bse-listed-company':'szse-a-share-list')||
    e.canTrade!==false||e.canTrain!==false||e.canNotify!==false||
    typeof e.sourceHash!=='string'||!/^[a-f0-9]{64}$/.test(e.sourceHash)||
    !Number.isSafeInteger(e.receivedAt)||e.receivedAt<Date.parse(m.tradeDate+'T00:00:00+08:00')||
    e.receivedAt>dayEnd||e.receivedAt>m.checkedAt||e.availableAt!==Math.max(m.availableAt,e.receivedAt)||
    !Number.isSafeInteger(e.floatShares)||e.floatShares<=0||e.volumeShares!==m.volumeShares)return '';
 const floatShares=BigInt(e.floatShares);
 const hundredths=Number((BigInt(m.volumeShares)*10000n+floatShares/2n)/floatShares);
 if(!Number.isSafeInteger(hundredths)||e.recomputedTurnover!==hundredths/100)return '';
 const comparison=m.turnover===null?'missing':Math.round(m.turnover*100)===hundredths?'consistent':'different';
 if(e.comparison!==comparison)return '';
 const labels={consistent:'与腾讯原报保留两位小数一致',different:'与腾讯原报不同，待核对',missing:'缺少可比的腾讯原报'};
 return {e,market,label:labels[comparison]};
}
export function exchangeTurnoverPanel(m,dayEnd,{kv,num,stamp,text}){
 const checked=checkedCapital(m,dayEnd);
 if(!checked)return '';
 const {e,market,label}=checked;
 return '<div data-'+e.source+'-turnover><h4>'+market+'名册 · 流通股本复算</h4>'+
  kv([['名册 A 股流通股本',num(e.floatShares,' 股')],['腾讯成交股数',num(e.volumeShares,' 股')],
   ['按流通股本复算换手率',e.recomputedTurnover.toFixed(2)+'%'],['与腾讯原报比较',label],
   [market+'名册接收',stamp(e.receivedAt)],['证据首次可知',stamp(e.availableAt)]])+
  '<p style="overflow-wrap:anywhere">名册文件 SHA-256 · '+text(e.sourceHash)+'</p>'+
  '<p>按腾讯成交股数 ÷ '+market+'名册 A 股流通股本 × 100% 计算。'+market+'名册提供股本分母，成交股数仍来自腾讯。股本口径是否等价尚待核实，仅供盘后复盘。</p></div>';
}

// These are independent, retrospective denominators. Do not fold them
// into a scan snapshot or label their count as the market universe.
export function turnoverDetails(state,now=Date.now()){
 const l=state?.exchangeListing,q=l?.quotes,day=l?.day;
 const clock=state?.marketClock,archive=state?.closeSession,until=clock?.nextOpenAt;
 // Before the next auction the display day is still the last closed session.
 if(until!=null&&(!Number.isSafeInteger(until)||now>=until))return '';
 if(archive&&(archive.archiveOnlyRead!==true||archive.day!==day))return '';
 if(day!==clock?.day&&(!archive||!Number.isSafeInteger(until)||
    !/^\d{4}-\d{2}-\d{2}$/.test(clock?.day)||day>=clock.day))return '';
 if(state?.marketClock?.trading!==false||state.trading===true||l?.identity?.verifiedMembership!==true||
    l.changes?.status==='differences-pending'||!Number.isSafeInteger(l.listed)||l.listed<=0||
    !Number.isSafeInteger(l.receivedAt)||!Number.isSafeInteger(q?.batchAt)||!Number.isSafeInteger(q.evaluatedAt)||
    l.receivedAt>q.batchAt||q.batchAt>q.evaluatedAt||q.evaluatedAt>now||!Array.isArray(q.measurements)||
    typeof day!=='string')return '';
 const matches=q.measurements.filter(r=>r?.provider==='tencent');
 if(matches.length!==1||matches[0].dated>l.listed)return '';
 const row=matches[0];
 if((row.bseTurnover?.observed??0)+(row.szseTurnover?.observed??0)>row.dated)return '';
 const fmt={stamp:t=>new Date(t+28800000).toISOString().slice(0,19).replace('T',' '),
  text:s=>s,num:(n,unit)=>n+unit,kv:rows=>rows.map(([k,v])=>k+' '+v).join(' · ')};
 return exchangeTurnoverSummary(row,q,day,fmt);
}

// The chart has already matched the entire OHLCV bar and the received
// history version. Separately bind the optional capital and quote receipts.
export function focusTurnoverText(m,code,bar,quality,now=Date.now()){
 const day=bar?.date;
 if(!m||typeof code!=='string'||!/^\d{6}$/.test(code)||m.code!==code||
    typeof day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(day)||m.tradeDate!==day||
    m.source!=='tencent'||m.scope!=='market-close'||m.historySource!=='tx'||quality?.source!=='tx'||
    quality.securityIdentity!=='matched'||quality.receivedAt!==m.historyReceivedAt||
    m.retrospective!==true||m.canTrade!==false||m.canTrain!==false||m.canNotify!==false||
    !Number.isFinite(m.price)||m.price<=0||m.price!==bar.close||bar.periodComplete!==true||bar.volumeStatus!=='reported'||
    !Number.isSafeInteger(m.volumeShares)||m.volumeShares<=0||m.volumeShares!==bar.volumeShares||
    m.turnoverUnit!=='percent'||m.turnover!==null&&(!Number.isFinite(m.turnover)||m.turnover<0)||
    ![m.quoteRecordId,m.snapshotVersion].every(v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)))return '';
 const start=Date.parse(day+'T15:00:00+08:00'),end=Date.parse(day+'T23:59:59.999+08:00');
 if(![m.quoteAt,m.receivedAt,m.publishedAt,m.historyReceivedAt].every(t=>Number.isSafeInteger(t)&&t>=start&&t<=end)||
    m.receivedAt<m.quoteAt||m.publishedAt<m.receivedAt||m.historyReceivedAt<start+600000||
    m.availableAt!==Math.max(m.publishedAt,m.historyReceivedAt)||!Number.isSafeInteger(m.checkedAt)||
    m.checkedAt<m.availableAt||m.checkedAt>now)return '';
 const checked=checkedCapital(m,end);
 if(!checked)return '';
 const {e,market,label}=checked;
 return ' · '+market+'流通股本 '+e.floatShares+' 股，复算换手率 '+e.recomputedTurnover.toFixed(2)+'%，'+label+
  '。仅供盘后核对，名册接收于 '+new Date(e.receivedAt+28800000).toISOString().slice(0,19).replace('T',' ')+' 北京时间。名册 SHA-256 '+e.sourceHash;
}
