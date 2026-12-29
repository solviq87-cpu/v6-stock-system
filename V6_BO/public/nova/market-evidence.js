/* Pure market evidence adapters for the native FAYO interface.
   Display validation does not grant trading or notification permission. */
const finite = value => typeof value === 'number' && Number.isFinite(value);
const validDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value+'T00:00:00Z')) &&
  new Date(value+'T00:00:00Z').toISOString().slice(0,10) === value;
const chinaDay = now => finite(now) && now > 0 && now < 8e15
  ? new Date(now+8*3600000).toISOString().slice(0,10) : null;
const fingerprint = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const short = (value,max=70) => typeof value === 'string' ? value.slice(0,max) : '';

// Readiness already carries these receipts. Emit text only, never a quote
// object that a price, learning or signal consumer could accidentally reuse.
export function candidateObservationNotes(candidate,now=Date.now()){
  if(candidate==null)return [];
  const unavailable='同花顺候选回执待核对，未使用报价';
  if(candidate.provider!=='hithink-finance'||candidate.enabled!==true||
     candidate.researchOnly!==true||candidate.verifiedLive!==false||candidate.canTrade!==false||
     candidate.canNotify!==false||candidate.canTrain!==false||!Number.isSafeInteger(now))return [unavailable];
  const seen=candidate.observations;
  if(candidate.halted===true||seen?.runtime?.status==='stop-marker-write-failed')
    return ['同花顺候选源已停用，请核对授权、免费额度与限流状态'];
  if(candidate.halted!==false||!seen||typeof seen!=='object'||Array.isArray(seen))return [unavailable];
  const reasons={
    'credential-unavailable':'未读取到本机安全凭据','no-free-reservation':'未确认可用免费额度，未发起查询',
    'primary-covered':'原行情已覆盖目标，未重复查询','provider-stopped':'来源已停用，请核对授权与额度',
    'cooldown':'限流冷却中','auction-unconfirmed':'竞价阶段或数据状态待核对',
    'transport-error':'请求未完成','invalid-targets':'标的配置待核对','session-changed':'交易时段已切换'
  };
  const notes=[];
  const clock=t=>Number.isSafeInteger(t)&&t>=1e12&&t<=now&&t<8e15;
  const stamp=t=>new Date(t+28800000).toISOString().slice(0,23).replace('T',' ');
  for(const scope of ['prices','auction']){
    const s=seen[scope];
    if(!s)continue;
    const auction=scope==='auction',label=auction?'竞价':'快照';
    if(s.status!=='observation-only'){
      notes.push(label+' · '+(typeof s.status==='string'&&Object.hasOwn(reasons,s.status)?reasons[s.status]:unavailable));
      continue;
    }
    if(s.http!==200||s.code!==0||s.scope!==scope||s.sourceAt!==null||s.ageMs!==null||
       s.expiresAt!==null||s.eligible15s!==false||s.reason!=='per-stock-time-unavailable'||
       !clock(s.receivedAt)||!clock(s.attemptedAt)||!clock(s.batchAt)||s.batchAt>s.receivedAt||
       s.attemptedAt>s.receivedAt||chinaDay(s.batchAt)!==chinaDay(s.receivedAt)||
       chinaDay(s.attemptedAt)!==chinaDay(s.receivedAt)||
       s.batchMeaning!==(auction?'response-assembly':'latest-upstream-in-batch')||
       (auction&&(s.stage!=='final'||!(s.phase==='closed'&&s.dataStatus==='final'||s.phase==='final'&&s.dataStatus==='ready')))||
       !Array.isArray(s.rows)||!s.rows.length||s.rows.length>2||
       new Set(s.rows.map(row=>row?.code)).size!==s.rows.length||
       !s.rows.every(r=>typeof r?.code==='string'&&/^\d{6}$/.test(r.code)&&r.sourceAt===null&&r.eligible15s===false&&
          finite(r.priceCNY)&&r.priceCNY>0&&Number.isSafeInteger(r.rawVolume)&&r.rawVolume>=0&&
          r.volumeUnit===(auction?'unconfirmed':'shares'))){
      notes.push(label+' · '+unavailable);continue;
    }
    const rows=s.rows.map(r=>r.code+' '+r.priceCNY+' 元，量 '+r.rawVolume+(auction?'（单位待核）':' 股'));
    notes.push(label+' · 北京时间'+(auction?'组装 ':'批次最新 ')+stamp(s.batchAt)+' · 接收 '+stamp(s.receivedAt)+
      (auction?' · 交易日与撮合时点未核':'')+' · '+rows.join('，'));
  }
  return notes.length?notes:[seen.runtime?unavailable:'同花顺候选源尚无观测回执'];
}

// An installed exchange roster can supply identities even when the local
// device has never received a quote. It cannot certify a scan or zero hits.
function gapListing(state,target){
  const l=state.exchangeListing,boards=['沪市主板','深市主板','创业板','科创板','北交所'];
  if(!l||l.day!==target||l.quotes!=null||l.reportedListed!=null||!fingerprint(l.sha256)||
     l.identity?.verifiedMembership!==true||!Number.isSafeInteger(l.identity.archiveCount)||
     l.identity.archiveCount<5||l.identity.archiveCount>504||
     !['no-prior-archive','reconciled'].includes(l.changes?.status)||
     !Number.isSafeInteger(l.receivedAt)||chinaDay(l.receivedAt)!==target||
     !Number.isSafeInteger(state.now)||l.receivedAt>state.now||!Number.isSafeInteger(l.listed)||
     !l.byBoard||Object.keys(l.byBoard).length!==boards.length||
     !boards.every(k=>Object.hasOwn(l.byBoard,k)&&Number.isSafeInteger(l.byBoard[k])&&l.byBoard[k]>0)||
     boards.reduce((n,k)=>n+l.byBoard[k],0)!==l.listed)return null;
  return {at:l.receivedAt,text:'沪深北名册 '+l.listed+' 只，仅含证券身份，报价覆盖待核。'};
}
// A clock identifies the requested session, never the date of a missing quote.
export function missingLocalMarket(state,now=Date.now()){
  const clock=state?.marketClock,local=state?.localMarket;
  if(state?.authenticated!==true||state.sessionRole!=='edit'||state.snapshotSchemaVersion!==1||
     local?.syncEnabled!==false||typeof local.reviewConfigured!=='boolean'||
     !validDay(clock?.day)||clock.day!==chinaDay(now)||typeof clock.trading!=='boolean'||
     clock.trading!==state.trading||state.stocksAt!==0||state.snapshotDay||state.snapshotRetained||
     state.closeScan||state.localCloseBreadth||state.marketAcquisition||state.closeInputGap)return null;
  const start=Date.parse(clock.day+'T00:00:00+08:00');
  const at=minute=>start+minute*60000;
  const morning=now>=at(555)&&now<at(690),afternoon=now>=at(780)&&now<at(900);
  const lunch=clock.openDay===true&&!clock.trading&&now>=at(690)&&now<at(780);
  // Old servers called the entire 11:30 minute open. Retain that gap
  // receipt for its original minute, with no live label or inferred reopen.
  const pendingBreak=clock.trading&&now>=at(690)&&now<at(691);
  if(typeof clock.openDay!=='boolean'||clock.trading!==(clock.openDay&&(morning||pendingBreak||afternoon)))return null;
  const segmentStart=clock.openDay?(morning||pendingBreak?at(555):lunch?at(690):afternoon?at(780):now>=at(900)?at(900):start):start;
  if(state.now!==undefined&&(!Number.isSafeInteger(state.now)||state.now<segmentStart||state.now>now))return null;
  const target=clock.trading||lunch?clock.day:state.closeSession?.day;
  if(!clock.trading&&(!Number.isSafeInteger(clock.nextOpenAt)||clock.nextOpenAt<=now))return null;
  if(clock.trading||lunch){
    if(state.closeSession!=null||lunch&&clock.nextOpenAt!==at(780))return null;
  }else if(state.closeSession?.archiveOnlyRead!==true||state.freezeUnavailable!==true||
    !validDay(target)||target>clock.day)return null;
  const session=pendingBreak?'上午收盘待核':clock.trading?'盘中':lunch?'午休':'休市';
  const reason=clock.trading||lunch?'本机未启用行情同步，请核实授权和采集状态。':
    local.reviewConfigured?'本机未载入该日复盘，请核对原件日期和完整性。':
    '本机未启用行情同步，也未配置收盘复盘。请接入获准行情或导入该日复盘原件。';
  const roster=gapListing(state,target);
  return {session,target,from:Math.max(pendingBreak?at(690):segmentStart,roster?.at??0),
    until:clock.trading?at(morning?690:pendingBreak?691:900):Math.min(at(1440),clock.nextOpenAt),
    detail:'目标交易日 '+target+' · 暂无行情快照，无法判定选股命中数。'+(roster?.text||'')+reason+
      (local.publicQuotesPending===true?'腾讯、东方财富、新浪的报价许可待核实。':'')};
}

export function normalizeCandles(rows,{now=Date.now()}={}) {
  const today=chinaDay(now);
  if(!Array.isArray(rows)||!today)return [];
  const seen=new Set(),result=[];
  for(const row of rows) {
    if(!row||!validDay(row.date)||row.date>today||seen.has(row.date))continue;
    const {open,high,low,close}=row;
    if(![open,high,low,close].every(finite)||low<=0||
       low>Math.min(open,close)||high<Math.max(open,close)||high<low)continue;
    // Missing or invalid volume is unknown, never a fabricated zero.
    const volume=finite(row.volume)&&row.volume>=0?row.volume:null;
    seen.add(row.date);
    result.push({date:row.date,open,high,low,close,volume});
  }
  // The first valid occurrence wins: an older history page cannot overwrite a
  // newer page's already displayed session, nor count it twice in monthly volume.
  return result.sort((left,right)=>left.date.localeCompare(right.date));
}

export function aggregateCandles(rows,period,{now=Date.now()}={}) {
  if(!['day','month','year'].includes(period))throw new Error('不支持的历史K线周期');
  const daily=normalizeCandles(rows,{now});
  if(period==='day')return daily;
  const result=[];
  for(const row of daily) {
    const bucket=row.date.slice(0,period==='month'?7:4),previous=result.at(-1);
    if(previous?.period===bucket) {
      previous.date=row.date;
      previous.high=Math.max(previous.high,row.high);
      previous.low=Math.min(previous.low,row.low);
      previous.close=row.close;
      previous.sessions++;
      const volume=previous.volume===null||row.volume===null?null:previous.volume+row.volume;
      previous.volume=finite(volume)?volume:null;
    } else result.push({period:bucket,...row,sessions:1});
  }
  return result;
}

export function movingAverages(rows,period=5,{now=Date.now()}={}) {
  if(!Number.isSafeInteger(period)||period<1||period>1000)throw new Error('均线周期需要1至1000之间的整数');
  const daily=normalizeCandles(rows,{now});
  return daily.map((row,index)=>{
    if(index+1<period)return {date:row.date,value:null};
    // Prices are positive, so this incremental mean remains inside the
    // observed range even when a raw sum would overflow to Infinity.
    let mean=daily[index-period+1].close;
    for(let count=2;count<=period;count++)mean+=(daily[index-period+count].close-mean)/count;
    return {date:row.date,value:mean};
  });
}

const horizons=[1,5,20,60];
const statuses={pending:'待成熟','calendar-incomplete':'交易日历不足',
  'corporate-action-unresolved':'公司行为待核对','missing-or-suspended':'停牌或缺价'};

export function projectForwardTracking(payload,code,{now=Date.now()}={}) {
  const empty={state:'missing',asOf:null,entries:[],observed:0,unresolved:0,
    note:'暂无服务端冻结信号的后续观察记录，不能用本次涨跌幅代替跟踪结果。'};
  if(typeof code!=='string'||!/^\d{6}$/.test(code)||!payload||typeof payload!=='object')return empty;
  const today=chinaDay(now);
  if(payload.schemaVersion!==1||payload.mode!=='forward-signal-price-observation'||
     payload.canTrade!==false||payload.verifiedLive!==false||payload.prospectiveCertified!==false||
     payload.executionSimulated!==false||!validDay(payload.asOf)||!today||payload.asOf>today||
     !fingerprint(payload.cohortFingerprint)||!fingerprint(payload.marketFingerprint)||
     !Array.isArray(payload.records)||payload.records.length>500) {
    return {...empty,state:'invalid',note:'跟踪证据协议不完整或不可信，已停止展示收益数值。'};
  }
  const entries=[],seen=new Set();
  if(!Number.isFinite(now)||now<=0||now>=8e15||Date.parse(payload.asOf+'T16:00:00+08:00')>now||
     (payload.observedAt!==undefined&&(!Number.isFinite(payload.observedAt)||payload.observedAt>now||
      payload.observedAt<Date.parse(payload.asOf+'T16:00:00+08:00'))))
    return {...empty,state:'invalid',note:'观察时点超出回看范围或无效，已停止展示收益数值。'};
  const first=new Map(),conflicts=new Set();
  for(const item of payload.records){
    if(item?.symbol!==code||typeof item.signalId!=='string')continue;
    const signature=JSON.stringify([item.signalDate,item.signalAt,item.baselineClose,item.system,item.cohort,
      item.forwardRegistration,Array.isArray(item.windows)?item.windows.map(w=>[w?.tradingDays,w?.status,w?.targetDate,w?.priceReturnPct]):null]);
    if(first.has(item.signalId)&&first.get(item.signalId)!==signature)conflicts.add(item.signalId);
    else first.set(item.signalId,signature);
  }
  for(const record of payload.records) {
    if(!record||record.symbol!==code||!validDay(record.signalDate)||record.signalDate>payload.asOf||
       typeof record.signalId!=='string'||!record.signalId.trim()||record.signalId.length>200||
       seen.has(record.signalId)||!Array.isArray(record.windows)||record.windows.length!==horizons.length||
       !finite(record.baselineClose)||record.baselineClose<=0)continue;
    if(conflicts.has(record.signalId)){
      seen.add(record.signalId);
      entries.push({signalId:record.signalId,date:'日期待核对',system:'同编号冲突',cohort:'待核对',
        windows:horizons.map(days=>({days,state:'unknown',label:'证据冲突',pct:null,date:null}))});
      continue;
    }
    if(record.signalAt!==undefined&&(!Number.isFinite(record.signalAt)||record.signalAt<Date.parse(record.signalDate+'T16:00:00+08:00')||
       record.signalAt>(payload.observedAt??now)))continue;
    const windows=[];
    for(let index=0;index<horizons.length;index++) {
      const window=record.windows[index],days=horizons[index];
      if(!window||window.tradingDays!==days||typeof window.status!=='string') {
        windows.push({days,state:'unknown',label:'证据无效',pct:null,date:null});continue;
      }
      const observed=window.status==='observed'&&validDay(window.targetDate)&&
        window.targetDate>record.signalDate&&window.targetDate<=payload.asOf&&
        finite(window.priceReturnPct)&&window.priceReturnPct>-100;
      if(observed) { windows.push({days,state:'observed',label:'已观察',pct:window.priceReturnPct,date:window.targetDate});continue; }
      const plausibleDate=window.targetDate===null||validDay(window.targetDate)&&window.targetDate>record.signalDate;
      const known=Object.hasOwn(statuses,window.status)&&plausibleDate;
      windows.push({days,state:known?window.status:'unknown',label:known?statuses[window.status]:'证据无效',
        pct:null,date:plausibleDate?window.targetDate:null});
    }
    seen.add(record.signalId);
    entries.push({baselineClose:record.baselineClose,signalAt:record.signalAt??null,signalId:short(record.signalId,200),date:record.signalDate,
      system:short(record.system,60)||'来源未知',cohort:short(record.cohort,80)||'条件组未知',windows});
  }
  if(!entries.length)return {...empty,asOf:payload.asOf,
    note:'没有与这只股票代码匹配的冻结信号，不能套用其他股票或本次涨跌幅。'};
  return {state:'available',observedAt:payload.observedAt??null,asOf:payload.asOf,entries,totalSignals:entries.length,
    observed:entries.reduce((count,entry)=>count+entry.windows.filter(window=>window.state==='observed').length,0),
    unresolved:entries.reduce((count,entry)=>count+entry.windows.filter(window=>window.state!=='observed').length,0),
    note:(conflicts.size?'同一冻结编号证据冲突，相关收益待核对。':'')+'基于冻结信号日收盘价的未复权价格变化，非可成交净收益；来源与指纹未在浏览器独立认证，不可作为策略有效性结论。'};
}

// Provenance-first, read-only interpretation of existing server dashboard rows.
// A score, historic quote or unverified provider "buy" label cannot authorize trading.
export function projectDecisionBrief(state,{now=Date.now(),limit=3}={}) {
  const date=value=>{
    if(typeof value!=='string')return null;
    const day=/^\d{8}$/.test(value)?value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6):value;
    return validDay(day)?day:null;
  };
  const clipped=value=>typeof value==='string'?value.trim().slice(0,120):'';
  const raw=Array.isArray(state?.dashboard?.rows)?state.dashboard.rows:[];
 const marketDay=date(Object.hasOwn(state?.snapshotFieldDays||{},'dashboard')?state.snapshotFieldDays.dashboard:state?.dashboard?.snapshotDay);
  const seen=new Set(),items=[],counts={buy:0,watch:0,sell:0};
  const bounded=Number.isSafeInteger(limit)?Math.max(0,Math.min(limit,20)):3;
  for(const row of raw.slice(0,200)) {
    if(!row||typeof row!=='object'||Array.isArray(row))continue;
    const code=String(row.code||'');
    if(!/^\d{6}$/.test(code)||seen.has(code))continue;
    seen.add(code);
    const ownDay=row.poolDay||row.tradeDate;
    const rowDay=ownDay?date(ownDay):marketDay;
    // quoteAt/quoteTimestamp can be a copied reception or snapshot clock.
    // Only an explicit supplier-origin field may qualify for this display gate.
    const originalAt=Number.isSafeInteger(row.vendorQuoteAt)&&row.vendorQuoteAt>0&&row.vendorQuoteAt<8e15
      ?row.vendorQuoteAt:null;
    const receivedAt=Number.isSafeInteger(row.receivedAt)&&row.receivedAt>0?row.receivedAt:null;
    const source=clipped(row.quoteSource);
    const mode=clipped(row.quoteMode||row.mode);
    const prohibited=/simulat|readonlybackup|(?:^|[-_:\/.\s])(?:impor[t](?:ed)?|fixture|mock|test|synthetic)(?:$|[-_:\/.\s])/i;
    const sourceUsable=Boolean(source)&&!prohibited.test(source)&&
      !/simulat|research|cost|carried|histor|import|fixture|mock|test|synthetic/i.test(mode)&&
      !['simulated','readOnlyBackup','imported','fixture','mock','synthetic'].some(flag=>row[flag]===true);
    const age=originalAt===null?NaN:now-originalAt;
    const fresh=state?.trading===true&&Number.isSafeInteger(now)&&sourceUsable&&
      originalAt!==null&&row.quoteAt===originalAt&&row.quoteStatus==='recent-unverified'&&
      receivedAt!==null&&receivedAt>=originalAt&&receivedAt<=now&&
      age>=0&&age<=15000&&
      Boolean(rowDay&&marketDay&&rowDay===marketDay&&chinaDay(now)===marketDay&&chinaDay(originalAt)===marketDay);
    const review=row.decisionReview;
    const reviewed=review&&typeof review==='object'&&!Array.isArray(review)&&
      review.status==='independently-verified'&&['buy','sell'].includes(review.action)&&
      review.symbol===code&&review.quoteAt===originalAt&&
      Number.isSafeInteger(review.reviewedAt)&&review.reviewedAt>=originalAt&&review.reviewedAt<=now&&
      date(review.asOf)===rowDay&&clipped(review.source)&&
      Array.isArray(review.evidence)&&review.evidence.some(item=>typeof item==='string'&&item.trim());
    // The current server exposes verifiedLive=false: an unverified status string
    // must not produce a buy/sell research label, let alone an execution permit.
    const action=fresh&&state?.dashboard?.verifiedLive===true&&reviewed?review.action:'watch';
    counts[action]++;
    const positives=[],risks=[],signals=[];
    const originalSignals=Array.isArray(row.hit)?row.hit:Array.isArray(row.signals)?row.signals:[];
    for(const record of originalSignals){
      const label=typeof record==='string'?record:clipped(record?.text||record?.label);
      if(label&&signals.length<3)signals.push(label.slice(0,100));
    }
    if(rowDay&&marketDay&&rowDay===marketDay){
      if(row.aboveMa5===true)positives.push('接口标记站上MA5（不等于可买入）');
      if(row.aboveMa5===false)risks.push('接口标记未站上MA5');
      if(finite(row.breakCount)&&row.breakCount>0)risks.push('接口记录开板 '+Math.floor(row.breakCount)+' 次');
    }
    const events=Array.isArray(row?.issuerEvidence?.events)?row.issuerEvidence.events:[];
    for(const event of events.slice(0,30)){
      const title=clipped(event?.title);
      const published=typeof event?.publishedAt==='number'?event.publishedAt:Date.parse(event?.publishedAt||'');
      if(!title||!finite(published)||published<=0||published>now||published>=8e15)continue;
      const notice='公告标题线索 '+new Date(published+8*3600000).toISOString().slice(0,10)+'：'+title;
      if(event?.category==='risk-clue'&&risks.length<5)risks.push(notice);
      if(event?.category==='strength-clue'&&positives.length<4)positives.push(notice);
    }
    if(!risks.length)risks.push('未返回风险线索不等于零风险');
    if(!fresh)risks.unshift('报价非当前可核验的15秒盘中价格，不得直接作为操作依据');
    if(items.length<bounded)items.push({
      code,name:clipped(row.name)||code,score:finite(row.score)&&row.score>=0&&row.score<=100?row.score:null,
      action,label:action==='buy'?'服务端声明买入研究标签（非交易建议）':action==='sell'?'服务端声明卖出研究标签（非交易建议）':'仅供观察',
      day:rowDay,quoteAt:originalAt,
      quoteSource:source||'来源未知',
      quoteStatus:fresh?'供应商声明原时点在15秒内（未独立认证）':'历史 / 未知 / 异常时点',
      positives,risks,signals
    });
  }
  return {marketDay,total:seen.size,counts,items,truncated:raw.length>200,
    note:'只统计首页已回传去重候选；缺原始供应商时间、接收因果时序或独立核验时保持观望。源端声明不是浏览器独立认证，不代表交易许可或策略收益。'};
}

// Display contracts only: keep original evidence and never grant trading permission.
const arr=value=>Array.isArray(value)?value.filter(Boolean):[];
export function stockReasons(row){
 const text=value=>typeof value==='string'?value:typeof value?.text==='string'?value.text:typeof value?.label==='string'?value.label:typeof value?.id==='string'?value.id:'';
 const primary=['hit','signals','explanation','reasons','why'].flatMap(key=>arr(row?.[key]).map(text)).filter(value=>value.trim());
 return [...new Set(primary.length?primary:[row?.reason,row?.why,row?.note,row?.washNote,row?.via].filter(value=>typeof value==='string'&&value.trim()))];
}
export function requirePoolReady(data){
 const status=String(data?.status||'').trim().toLowerCase(),message=[data?.error,data?.note,data?.message].find(value=>typeof value==='string'&&value.trim())||'';
 if(!data||data.ok===false||data.error||/^(?:error|failed|failure|unavailable|unknown|busy|pending|loading|calculating|computing|not-ready)$/.test(status)||/计算(?:失败|异常)|行情未就绪|正在计算|数据(?:不可用|未就绪)|采集失败/.test(message))throw Error(message||'该股票池尚未返回有效结果，请稍后重试。');
 return data;
}
const published=value=>typeof value==='number'&&Number.isFinite(value)&&value>0?value:typeof value==='string'?Date.parse(value):NaN;
function cninfoAnnouncement(row,now){
 const pdf=/^https:\/\/static\.cninfo\.com\.cn\/finalpage\/(\d{4}-\d{2}-\d{2})\/\d+\.pdf$/i.exec(typeof row?.url==='string'?row.url:'');
 return row&&row.source==='巨潮资讯 · 未独立核验'&&typeof row.title==='string'&&row.title.trim()&&
  typeof row.publishedAt==='string'&&/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.test(row.publishedAt)&&validDay(row.publishedAt.slice(0,10))&&published(row.publishedAt)>0&&published(row.publishedAt)<=now&&
  pdf&&validDay(pdf[1])&&
  arr(row.codes).length>0&&row.codes.every(code=>/^\d{6}$/.test(code));
}
export function newsRows(state={},kind,{now=Date.now()}={}){
 const good=arr(state.goodNews?.items),bad=arr(state.badNews?.items);
 // Signal events retain their strategy identities, including multiple events for one code.
 if(kind==='signals')return arr(state.signals);
 if(kind==='alerts')return bad;
 const announcements=arr(state.dashboard?.riskEvidence?.news).filter(row=>cninfoAnnouncement(row,now));
 const identity=row=>JSON.stringify([row.source,row.url,row.title,row.publishedAt,row.t,row.type,row.direction,row.codes,row.id,row.eventId,row.strategy,row.strategyId,row.system]);
 const existing=[...good,...bad],seen=new Set(existing.map(identity));
 const additions=announcements.filter(row=>{const key=identity(row);if(seen.has(key))return false;seen.add(key);return true;});
 return [...existing,...additions].sort((a,b)=>(published(b.publishedAt??b.t)||0)-(published(a.publishedAt??a.t)||0));
}

// Keep every version in the news workspace. The summary shows one identifiable original.
export function latestSourcedNews(state,{now=Date.now()}={}){
 const rows=newsRows(state,'news',{now}).filter(row=>row&&typeof row.url==='string'&&/^https?:\/\//i.test(row.url));
 const identity=row=>row.eventId ? row.source+'|'+row.eventId : row.url;
 const unavailable=new Set();
 for(const row of rows){
  const received=published(row.receivedAt);
  if(Number.isFinite(received)&&received>now||published(row.publishedAt)>now)continue;
  if(row.retracted||row.withdrawn||row.sourceConflict||row.simulated||['withdrawn','retracted','conflict'].includes(row.status)){
   unavailable.add(identity(row));unavailable.add(row.url);
  }
 }
 for(const row of rows){
  const at=published(row.publishedAt), received=published(row.receivedAt);
  let url;try{url=new URL(row.url);}catch{continue;}
  if(url.username||url.password)continue;
  if(unavailable.has(identity(row))||unavailable.has(row.url)||typeof row.source!=='string'||!row.source.trim()||['未知','来源未知','来源待核验'].includes(row.source.trim())||!row.title||
     !Number.isSafeInteger(at)||at<=0||at>now||row.receivedAt!=null&&(!Number.isSafeInteger(received)||received<at||received>now))continue;
  return {source:row.source,title:row.title,url:row.url,publishedAt:at,receivedAt:Number.isFinite(received)?received:null};
 }
 return null;
}

const reviewDay=value=>{const day=typeof value==='string'?value.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'):'';return validDay(day)?day:null;};
export function firstSealTime(value,day,receivedAt){
 if(typeof value!=='string'||!/^\d{6}$/.test(value))return null;
 const time=value.match(/../g).join(':'),at=Date.parse(day+'T'+time+'+08:00');
 // The opening match and the two trading sessions share the same provider field.
 // 供应商可能在开盘撮合后数秒才上报。保留原值，竞价窗口内不推断秒级领先。
 const session=time>='09:25:00'&&time<='11:30:00'||time>='13:00:00'&&time<='15:00:00';
 return session&&at<=receivedAt?time:null;
}

export function sectorLeadershipEvidence(state={},now=Date.now()){
 const meta=state.ztReviewPoolMeta,day=reviewDay(meta?.tradeDate),sources=arr(meta?.sources);
 const source=sources.find(item=>item?.source==='eastmoney');
 const sourceAt=source?.receivedAt;
 const received=at=>Number.isSafeInteger(at)&&chinaDay(at)>=day&&at<=now;
 const current=day&&reviewDay(source?.tradeDate)===day&&['available','partial'].includes(source?.status)&&
  received(sourceAt);
 const secondSource=current&&sources.find(item=>item?.source==='cls'&&item.status==='available'&&
  item.providerComplete===true&&reviewDay(item.tradeDate)===day&&received(item.receivedAt));
 const members=new Map(),industries=new Map(),duplicates=new Set();
 if(current)for(const row of arr(state.ztReviewPool)){
  const batch=row?.poolEvidence;
  // Retained or reconstructed records cannot supply timings from the current response.
  if(row?.src!=='em'||typeof row.code!=='string'||!/^\d{6}$/.test(row.code)||row.heldRecord===true||
    row.sourceStatuses?.eastmoney!==source.status||!arr(row.sources).includes('eastmoney')||
    reviewDay(row.tradeDate)!==day||reviewDay(row.sourceTradeDate)!==day||batch?.source!=='em'||
    batch.scope!=='eastmoney-limit-up-pool'||reviewDay(batch.tradeDate)!==day||batch.receivedAt!==sourceAt)continue;
  if(members.has(row.code)){duplicates.add(row.code);continue;}
  const firstSeal=firstSealTime(row.firstSeal,day,sourceAt);
  members.set(row.code,{code:row.code,name:row.name||row.code,industry:typeof row.sector==='string'?row.sector.trim():'',
   firstSeal,orderKey:firstSeal&&firstSeal<'09:30:00'?'09:25:00':firstSeal,
   crossListed:row.sourceStatuses?.cls==='available'&&row.clsObservation?.source==='cls'&&
    reviewDay(row.clsObservation.tradeDate)===day&&row.clsObservation.receivedAt===secondSource?.receivedAt});
 }
 for(const code of duplicates)members.delete(code);
 for(const member of members.values()){
  if(!member.industry||['-','--','未知','板块待核验'].includes(member.industry))continue;
  if(!industries.has(member.industry))industries.set(member.industry,[]);
  industries.get(member.industry).push(member);
 }
 const complete=source?.status==='available'&&source.providerComplete===true&&!duplicates.size&&
  source.totalCount===members.size&&source.uniqueCount===members.size;
 return stock=>{
  const dates=[stock?.poolDay,stock?.sourceTradeDate,stock?.tradeDate].filter(value=>value!=null&&value!=='').map(reviewDay);
  const tradeDate=dates.length?dates[0]:chinaDay(stock?.vendorQuoteAt??stock?.quoteAt);
  const rawCheck=state.ztReviewVerification;
  const verification=reviewDay(rawCheck?.requestedDate)===tradeDate&&Number.isSafeInteger(rawCheck?.attemptedAt)&&rawCheck.attemptedAt<=now&&
   (rawCheck.finishedAt==null||Number.isSafeInteger(rawCheck.finishedAt)&&rawCheck.finishedAt<=now)?rawCheck:null;
  if(!tradeDate||dates.some(date=>date!==tradeDate))return {status:'pending',tradeDate:null,reason:'个股原始交易日待核验'};
  if(!current||tradeDate!==day)return {status:'pending',tradeDate,verification,
   verificationStatus:verification?.status==='checking'?'checking':verification?.status==='failed'?'failed':verification?.status==='not-current-date'?'historical-unavailable':'pending',
   reason:verification?.status==='checking'?'后台正在获取并核对同日涨停批次':verification?.reason||'缺少与个股同日的东方财富涨停批次'};
  const own=members.get(stock?.code),industry=own?.industry,group=industries.get(industry);
  if(!own||!group)return {status:'pending',tradeDate,verification,
   verificationStatus:!own&&complete?'not-applicable':'source-incomplete',
   reason:own?'来源未提供可核对的行业':complete?'本股未收录于该来源完整涨停样本，本项不适用':'个股在该批次缺少可核验的涨停记录'};
  const peers=group.filter(member=>member.code!==own.code),timed=peers.filter(member=>member.firstSeal);
  const earlier=own.firstSeal?timed.filter(member=>member.orderKey<own.orderKey):[];
  const tied=own.firstSeal?timed.filter(member=>member.orderKey===own.orderKey):[];
  const later=own.firstSeal?timed.filter(member=>member.orderKey>own.orderKey):[];
  later.sort((a,b)=>a.firstSeal.localeCompare(b.firstSeal)||a.code.localeCompare(b.code));
  // Count-based research display within one provider's industry and limit-up scope.
  // A missing clock can change the ordering, so it prevents a strength label.
  let status='pending',reason=null;
  if(!own.firstSeal)reason='个股首封时间待核验';
  else if(!complete)reason='来源批次覆盖不完整，先后仅供样本核对';
  else if(timed.length!==peers.length)reason='部分同业首封时间待核验';
  else if(earlier.length)status='following';
  else if(tied.length)status='tied';
  else status=later.length>=4?'early-spread':'early-limited';
  return {status,reason,tradeDate,industry,sourceAt,complete,firstSeal:own.firstSeal,peerCount:peers.length,verification,
   verificationStatus:status==='pending'?'source-incomplete':'available',
   timedCount:timed.length,earlierCount:earlier.length,tiedCount:tied.length,later,openingAuction:own.orderKey==='09:25:00',
   crossListed:secondSource?own.crossListed:null,crossListedPeers:secondSource?peers.filter(member=>member.crossListed).length:null};
 };
}

export function limitReasonEvidence(row,text,tradeDate){
 const day=reviewDay(tradeDate);
 const reason=typeof text==='string'?text.trim():'';
 const source=typeof row?.reasonSource==='string'?row.reasonSource.trim():'';
 if(!day||!reason||!source||row.reasonDateStatus!=='matched'||reviewDay(row.reasonTradeDate)!==day)return null;
 return {reason,reasonSource:source,reasonDay:day};
}
export const reviewSupplier=value=>String(value||'来源待核验').split(/\s*\+\s*/).map(name=>
 ({eastmoney:'东方财富',em:'东方财富',cls:'财联社',ths:'同花顺',tencent:'腾讯',sina:'新浪',derive:'历史行情重建','dated-stock-reconstruction':'历史行情重建'})[name]||name).join(' + ');
export function dailyReviewEvidence(state={}){
 const readonly=Array.isArray(state.ztReviewPool),sourceEvidence=readonly&&state.ztReviewPoolMeta&&typeof state.ztReviewPoolMeta==='object'&&!Array.isArray(state.ztReviewPoolMeta)?state.ztReviewPoolMeta:null;
 const day=reviewDay(readonly?sourceEvidence?.tradeDate:state.ztDay),reviewMatched=!!day&&reviewDay(state.review?.date)===day;
 const pool=new Map();let excludedDateRows=0;
 const dates=row=>{const declared=[row?.sourceTradeDate,row?.tradeDate].filter(value=>value!==undefined&&value!==null&&value!=='');const days=declared.map(reviewDay);return {day:days[0]||null,conflict:days.some(value=>!value)||new Set(days).size>1};};
 const reviews=new Map();
 if(reviewMatched)for(const item of arr(state.review?.items)){
  if(typeof item?.code!=='string'||!/^\d{6}$/.test(item.code))continue;
  const own=dates(item);
  if(own.conflict||own.day&&own.day!==day)continue;
  // An ambiguous archived association cannot replace a provider's evidence.
  reviews.set(item.code,reviews.has(item.code)?null:item);
 }
 for(const row of arr(readonly?state.ztReviewPool:state.ztPool)){
  if(typeof row?.code!=='string'||!/^\d{6}$/.test(row.code))continue;
  const own=dates(row);
  if(readonly&&(own.conflict||day&&own.day&&own.day!==day)){excludedDateRows++;continue;}
  const prior=pool.get(row.code),priorDate=dates(prior);
  // Select one complete matching record; never splice evidence between duplicate rows.
  if(!prior||day&&own.day===day&&!own.conflict&&(priorDate.day!==day||priorDate.conflict))pool.set(row.code,row);
 }
 const rows=[...pool.values()].map(row=>{
  const own=dates(row),sourceDay=own.conflict?null:own.day,dateMatched=!!day&&sourceDay===day;
  const review=dateMatched?reviews.get(row.code):null;
  const direct=dateMatched?limitReasonEvidence(row,row.reason,day):null;
  const originalReason=direct||limitReasonEvidence(review,review?.reasonRaw,day);
  const witness=direct?row:originalReason?review:null;
  const role=dateMatched?(row.role||review?.role):null;
  const sector=typeof row.sector==='string'?row.sector:'',sectorTags=[...new Set([...arr(row.sectorTags),sector].filter(value=>typeof value==='string'&&value.trim()).map(value=>value.trim()))];
  return {code:row.code,name:row.name||row.code,sector,sectorTags,day,sourceDay,dateMatched,isST:typeof row.isST==='boolean'?row.isST:/^\*?ST/i.test(String(row.name||'').trim())?true:null,
   heldRecord:row.heldRecord===true,currentSourceConfirmed:typeof row.currentSourceConfirmed==='boolean'?row.currentSourceConfirmed:null,
   heldSources:arr(row.heldSources).filter(value=>typeof value==='string'),sourceStatuses:row.sourceStatuses&&typeof row.sourceStatuses==='object'?{...row.sourceStatuses}:{},
   reasonSourceStatus:witness?.reasonSourceStatus??null,receivedAt:row.receivedAt??null,sourceEventAt:row.sourceEventAt??null,
   reasonReceivedAt:witness?.reasonReceivedAt??null,reasonSourceTimestamp:witness?.reasonSourceTimestamp??null,
   source:arr(row.sources).filter(value=>typeof value==='string').join(' + ')||row.src||row.quoteSource||'来源待核验',limitUpCount:Number.isInteger(row.limitUpCount)&&row.limitUpCount>0?row.limitUpCount:null,
   reason:originalReason?.reason||null,reasonSource:originalReason?.reasonSource||null,reasonDay:originalReason?.reasonDay||null,
   role:['leader','deputy','mid','follow'].includes(role)?role:null,
   linkedRecords:arr(review?.peers).filter(peer=>{if(!peer||typeof peer!=='object')return false;const own=dates(peer);return !own.conflict&&(!own.day||own.day===day);}).map(peer=>({name:typeof peer.n==='string'?peer.n:typeof peer.name==='string'?peer.name:'名称待核验',code:/^\d{6}$/.test(peer.code||'')?peer.code:null,limitUpCount:Number.isInteger(peer.lb)&&peer.lb>=0?peer.lb:null,role:['leader','deputy','mid','follow'].includes(peer.role)?peer.role:null,strong:peer.strong===true})),
   stock:{sourceReviewOnly:true,code:row.code,name:row.name,price:row.price,pct:row.pct,sector:row.sector,poolDay:dateMatched?day:null,quoteAt:row.quoteAt,vendorQuoteAt:row.vendorQuoteAt,quoteSource:row.quoteSource||row.src,receivedAt:row.receivedAt},peers:[]};
 });
 const groups=new Map();for(const row of rows)for(const key of row.sectorTags.length?row.sectorTags:['板块待核验']){if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);}
 for(const row of rows)if(row.sectorTags.length&&row.dateMatched){
  const related=new Map();for(const tag of row.sectorTags)for(const peer of groups.get(tag))if(peer.code!==row.code&&peer.dateMatched){
   if(!related.has(peer.code))related.set(peer.code,{code:peer.code,name:peer.name,limitUpCount:peer.limitUpCount,sharedTags:[]});related.get(peer.code).sharedTags.push(tag);
  }row.peers=[...related.values()];
 }
 const sectors=[...groups].map(([name,items])=>({name,count:items.length,logic:[...new Set(items.map(row=>row.reason).filter(Boolean))]}));
 return {day,reviewMatched,rows,sectors,readonly,sourceEvidence,excludedDateRows,reasonKnown:rows.filter(row=>row.reason).length,dateUnknown:rows.filter(row=>!row.dateMatched).length};
}

// Presentation only. Recovered observations never enter the decision or trading engine.
const recoveryLimits={adv:[0,20000],dec:[0,20000],upLimit:[0,20000],downLimit:[0,20000],breakRate:[0,100],height:[0,100],amount:[0,1e8],leader:[-100,1000],diffusion:[0,100],premium:[-100,1000],indexChange:[-100,1000]};
const phases=['冰点','发酵','高潮','分歧','退潮'];
const countMetrics=new Set(['adv','dec','upLimit','downLimit','height']);
export function recoveredMetric(recovery,key,day=recovery?.referenceDay,asOf=Date.now()){
 const row=key==='emotion'?recovery?.emotion:recovery?.metrics?.[key];
 if(!validDay(day)||!row||!validDay(row.date)||row.date>day||row.date>chinaDay(asOf)||
    !finite(row.knownAt)||row.knownAt<=0||row.knownAt>asOf||row.date>chinaDay(row.knownAt)||typeof row.source!=='string'||!row.source.trim())return null;
 const bounds=recoveryLimits[key],v=row.value;
 if(bounds){if(!finite(v)||v<bounds[0]||v>bounds[1]||countMetrics.has(key)&&!Number.isSafeInteger(v))return null;}
 else if(key==='emotion'){if(!phases.includes(v)||!finite(row.confidence)||row.confidence<0||row.confidence>100)return null;}
 else if(['trend','sh','cy'].includes(key)){if(!['多头','震荡','空头'].includes(v))return null;}
 else if(typeof v!=='string'||!v.trim()||['未知','未判定','待判定'].includes(v.trim()))return null;
 return {...row,historical:row.date!==day};
}
export const marketPhaseName=value=>phases.includes(value)?value:'';
function distributionCounts(r){
 return ['adv','dec','flat','observed','total','upLimit','downLimit'].every(k=>Number.isSafeInteger(r[k])&&r[k]>=0)&&
  r.observed>0&&r.total>=r.observed&&r.adv+r.dec+r.flat===r.observed&&r.upLimit<=r.adv&&r.downLimit<=r.dec;
}
export function closeDistribution(recovery,day=recovery?.referenceDay,asOf=Date.now(),archive){
 if(!validDay(day)||!priceTime(asOf))return null;
 const rows=[...(Array.isArray(recovery?.coverage)?recovery.coverage:[]),archive].filter(r=>
  r?.kind==='market-distribution'&&r.day===day&&quoteText(r.source)&&quoteText(r.scope)&&!badQuote(r)&&
  priceTime(r.quoteAt)&&priceTime(r.knownAt)&&r.quoteAt>=Date.parse(day+'T15:00:00+08:00')&&
  chinaDay(r.quoteAt)===day&&r.quoteAt<=r.knownAt&&r.knownAt<=asOf&&distributionCounts(r));
 return rows.sort((a,b)=>b.quoteAt-a.quoteAt||b.knownAt-a.knownAt)[0]||null;
}
export function observedCoverage(recovery,day=recovery?.referenceDay,asOf=Date.now()){
 if(!validDay(day)||!Array.isArray(recovery?.coverage))return [];
 const scopes=new Map();
 for(const raw of recovery.coverage){
  if(!raw||raw.kind==='market-distribution'||!validDay(raw.day)||raw.day>day||!raw.scope?.trim?.()||!raw.source?.trim?.()||
     !finite(raw.knownAt)||raw.knownAt<=0||raw.knownAt>asOf||raw.day>chinaDay(raw.knownAt)||
     !Number.isSafeInteger(raw.observed)||raw.observed<1||raw.total!=null&&(!Number.isSafeInteger(raw.total)||raw.total<raw.observed))continue;
  const numbers={};for(const key of ['adv','dec','flat'])if(Number.isSafeInteger(raw[key])&&raw[key]>=0&&raw[key]<=raw.observed)numbers[key]=raw[key];
  if(Object.values(numbers).reduce((a,b)=>a+b,0)>raw.observed)continue;
  const memberCounts=Object.keys(numbers).length>0;
  if(finite(raw.change)&&raw.change>=-100&&raw.kind==='sector'&&raw.observed===1&&!memberCounts)numbers.change=raw.change;
  if(finite(raw.meanChange)&&raw.meanChange>=-100&&memberCounts)numbers.meanChange=raw.meanChange;
  if(finite(raw.amountCny)&&raw.amountCny>=0)numbers.amountCny=raw.amountCny;
  const key=JSON.stringify([raw.scope,raw.kind,raw.source]),previous=scopes.get(key);
  if(!previous||previous.day<raw.day||previous.day===raw.day&&previous.knownAt<raw.knownAt)scopes.set(key,{scope:raw.scope,source:raw.source,day:raw.day,knownAt:raw.knownAt,
   observed:raw.observed,total:raw.total??null,complete:raw.complete===true&&raw.observed===raw.total,...numbers});
 }
 return [...scopes.values()].sort((a,b)=>b.day.localeCompare(a.day)||b.observed-a.observed);
}
export const turnoverLabel=r=>/沪深两市/.test([r?.scope,r?.source].filter(Boolean).join(' '))?'沪深两市成交额':'成交额';
export function coverageValues(row){
 const signed=v=>(v>0?'+':'')+v.toLocaleString('zh-CN',{maximumFractionDigits:2})+'%';
 return [row.change!=null?'板块指数涨跌幅 '+signed(row.change):'',row.meanChange!=null?'已核个股等权平均涨跌幅 '+signed(row.meanChange):'',row.adv!=null?'上涨 '+row.adv+' 家':'',row.dec!=null?'下跌 '+row.dec+' 家':'',row.flat!=null?'平盘 '+row.flat+' 家':'',
  row.amountCny!=null?'成交额 '+(row.amountCny/1e8).toLocaleString('zh-CN',{maximumFractionDigits:2})+' 亿元':''].filter(Boolean).join(' · ');
}

export const coverageCount=row=>'已核 '+row.observed+(row.total!=null?' / '+row.total:'')+(['adv','dec','flat'].some(k=>row[k]!=null)?' 只':' 条');
export function archivedStockQuote(bars,code,day=chinaDay(Date.now()),asOf=Date.now()){
 if(!/^\d{6}$/.test(code)||!validDay(day))return null;
 let best=null;
 for(const r of Array.isArray(bars)?bars:[]){
  if(r.code!==code||r.role!=='stock'||r.period!=='日K'||!validDay(r.date)||r.date>day||typeof r.source!=='string'||!r.source.trim()||
     !finite(r.close)||r.close<=0||!Number.isSafeInteger(r.knownAt)||r.knownAt<=0||r.knownAt>asOf||r.date>chinaDay(r.knownAt))continue;
  if(!best||r.date>best.date||r.date===best.date&&r.knownAt>best.knownAt)best={value:r.close,date:r.date,source:r.source,knownAt:r.knownAt};
 }
 return best;
}

// Display-only: never borrow a different observation's price or provenance.
const priceTime=v=>Number.isSafeInteger(v)&&v>0&&v<8e15;
// A live screen cannot carry the morning print through lunch, or the
// afternoon print across the close. Keep original auction observations.
export function focusDisplayEnd(at){
 if(!priceTime(at))return null;
 const elapsed=(at+28800000)%86400000;
 const minute=Math.floor(elapsed/60000);
 const end=minute>=555&&minute<690?690:minute>=780&&minute<900?900:null;
 return end===null?null:at-elapsed+end*60000;
}
export function sameDisplaySession(at,now){
 const end=focusDisplayEnd(at);
 return end!==null&&priceTime(now)&&at<=now&&now<end;
}
// Expire the session label independently of the age of a retained index.
// A local timer can retire the label. Only a server receipt can restore it.
export function indexDisplaySession(state,now=Date.now()){
 const clock=state?.marketClock,read=state?.now,pending='时段待核';
 if(!clock||!priceTime(now)||!priceTime(read)||read>now||
    clock.day!==chinaDay(now)||chinaDay(read)!==clock.day||
    typeof clock.openDay!=='boolean'||typeof clock.trading!=='boolean'||
    clock.trading!==state.trading)return pending;
 if(clock.trading)return clock.openDay&&clock.nextOpenAt==null&&sameDisplaySession(read,now)?'盘中':pending;
 const next=clock.nextOpenAt;
 if(!priceTime(next)||next<=now)return pending;
 if(!clock.openDay)return '休市';
 const start=Date.parse(clock.day+'T00:00:00+08:00');
 if(now<start+555*60000&&next===start+555*60000)return '休市';
 if(read>=start+690*60000&&now<start+780*60000&&next===start+780*60000)return '午休';
 return read>=start+900*60000&&chinaDay(next)>clock.day?'休市':pending;
}
// The provider deadline is inclusive. UI repaint timers use the first
// unavailable millisecond. Neither the browser clock nor a later receipt
// can extend the original observation's lifetime.
export function cardQuoteExpiry(q,base=false){
 const end=focusDisplayEnd(q?.quoteAt);
 if(end===null)return null;
 let until=q.quoteAt+(base?600000:15000);
 for(const key of ['validUntil','expiresAt']){
  if(q[key]===undefined)continue;
  if(!priceTime(q[key])||q[key]<q.quoteAt)return null;
  until=Math.min(until,q[key]);
 }
 return Math.min(until+1,end);
}
const quoteDay=v=>typeof v==='string'?v.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'):null;
const quoteText=v=>typeof v==='string'&&v.trim()?v.trim():null;
const cardPriceBasis=row=>{
 const values=['priceBasis','adjust','adjustment','priceAdjustment'].filter(key=>row?.[key]!=null)
  .map(key=>key==='priceAdjustment'&&row[key]&&typeof row[key]==='object'?row[key].mode:row[key]);
 if(!values.length)return null;
 return ['unadjusted','qfq','hfq'].includes(values[0])&&values.every(value=>value===values[0])?values[0]:'unknown';
};
export const withdrawnQuote=r=>
 ['retracted','withdrawn','revoked','invalidated','superseded','expired'].some(k=>r?.[k]!==undefined&&r[k]!==false)||
 ['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt','expiredAt'].some(k=>r?.[k]!=null)||
 ['retracted','withdrawn','revoked','invalidated','superseded','expired'].some(status=>r?.evidenceStatus===status||r?.quoteStatus===status);
const badQuote=r=>['sourceConflict','quoteSourceConflict','conflict','synthetic','simulated','mock','fixture','imported','testSample','readOnlyBackup'].some(k=>r?.[k]===true)||
 withdrawnQuote(r)||
 ['conflict','conflicting','unknown','future','invalid'].includes(r?.evidenceStatus)||['conflict','future'].includes(r?.quoteStatus)||
 /simulat|synthetic|mock|fixture|imported|readonlybackup/i.test([r?.quoteMode,r?.mode,r?.quoteSource].filter(Boolean).join(' '));
// A fresh-looking timestamp cannot promote a delayed or rejected source
// to the independent current-price slot. Preserve the original record below.
const rejectedCurrent=q=>q.delayed===true||q.isDelayed===true||!!q.missingReason||!!q.quoteMissingReason||
 [q.quoteMode,q.mode,q.evidenceStatus,q.quoteFreshness,q.freshness,q.quoteSource,q.quoteProvider].some(v=>
  typeof v==='string'&&/(?:^|[-_:/\.\s])(?:delay|delayed|stale|expired)(?:$|[-_:/\.\s])/i.test(v.trim()));
// A supplier's negative measurement survives a row with a numeric raw value.
// Keep independent fields and real zeroes. Estimates need an explicit label.
const spotKeys={pct:'f3',volume:'f5',amount:'f6',turnover:'f8',floatCap:'f21'};
export function cardMeasure(row,key,value=row?.[key]){
 const conflict=row?.[key+'Conflict'],status=row?.[key+'Status'];
 if(!finite(value)||row?.fieldIssues?.[spotKeys[key]]||conflict!==undefined&&conflict!==false||
    status!=null&&status!=='reported'&&!(status==='consistent'&&['pct','turnover','floatCap'].includes(key)))return null;
 if(key==='amount'&&(row.amountUnit!=null&&row.amountUnit!=='CNY'||row.amountMethod!=null&&row.amountMethod!=='reported'||
    row.amountYuan!=null&&row.amount!=null&&row.amountYuan!==row.amount)||
    key==='volume'&&row.volumeUnitConflict===true||
    key==='turnover'&&row.turnoverUnit!=null&&!['percent','%'].includes(row.turnoverUnit)||
    key==='floatCap'&&row.floatCapUnit!=null&&row.floatCapUnit!=='CNY')return null;
 return value;
}
export function projectCardPrices(row={},q=null,now=Date.now()){
 const at=row.vendorQuoteAt??row.quoteAt??row.quoteTimestamp;
 const t=priceTime(at)&&at<=now?at:null;
 const day=quoteDay(row.poolDay||row.sourceTradeDate||row.tradeDate)||chinaDay(t);
 const source=quoteText(row.quoteSource)||quoteText(row.quoteProvider)||quoteText(row.source);
 const price=finite(row.price)&&row.price>0?row.price:null;
 const basis=cardPriceBasis(row),currentBasis=cardPriceBasis(q);
 const bad=badQuote(row)||basis==='unknown'||t===null||!source||!validDay(day)||chinaDay(t)!==day||
  row.vendorQuoteAt!=null&&row.quoteAt!=null&&row.vendorQuoteAt!==row.quoteAt||
  row.quoteTimestamp!=null&&row.quoteTimestamp!==t||
  row.receivedAt!=null&&(!priceTime(row.receivedAt)||row.receivedAt>now||row.receivedAt<t);
 const record={price,pct:!bad&&price!==null?cardMeasure(row,'pct'):null,quoteAt:t,
  receivedAt:priceTime(row.receivedAt)&&row.receivedAt<=now?row.receivedAt:null,day:validDay(day)?day:null,source,priceBasis:basis,
  status:bad?'原记录待核验':row.historicalClose||row.pickSource||now-t>15000?'历史/入选快照（非当前行情）':'原记录（非独立当前行情）'};
 let reason='尚无独立当前源端报价';
 if(typeof q?.code==='string'&&/^\d{6}$/.test(q.code)&&q.code===row.code){
  if(badQuote(q)||rejectedCurrent(q)||/histor|research|carried|cost/i.test([q.quoteMode,q.mode].filter(Boolean).join(' ')))reason='独立报价来源冲突或无效';
  else if(!finite(q.price)||q.price<=0||!quoteText(q.quoteSource)||!priceTime(q.quoteAt)||!priceTime(q.receivedAt)||
   q.quoteAt>q.receivedAt||q.receivedAt>now||q.tradeDate!==chinaDay(q.quoteAt)||q.tradeDate!==chinaDay(now)||
   q.quoteStatus!=='recent-unverified'||currentBasis!==null&&currentBasis!=='unadjusted'||
   q.publishedAt!=null&&(!priceTime(q.publishedAt)||q.publishedAt>now||q.publishedAt<q.receivedAt))reason='独立报价缺少有效原时点或口径';
  else if(now-q.quoteAt>15000)reason='独立报价已超过15秒';
  else if(!(cardQuoteExpiry(q)>now))reason='独立报价的来源有效期已过或无法核实';
  else if(t!==null&&t>q.quoteAt)reason='独立报价早于原记录';
  else if(t===q.quoteAt&&price!==null&&price!==q.price&&(!basis||!currentBasis||basis===currentBasis||basis==='unknown'))reason='同证券同时点价格冲突';
  else return {record,current:{price:q.price,pct:cardMeasure(q,'pct'),quoteAt:q.quoteAt,receivedAt:q.receivedAt,
   day:q.tradeDate,source:q.quoteSource,priceBasis:currentBasis,status:'近15秒源端报价（未完成多源核验）'},reason:null};
 }
 return {record,current:null,reason};
}
// Match existing market-weather 15-minute window; not the 15-second stock gate.
export function intradayMarketTime(at,day,now=Date.now()){
 if(!priceTime(now)||!priceTime(at)||!validDay(day)||day!==chinaDay(now)||chinaDay(at)!==day||at>now||now-at>15*60000)return false;
 const afternoon=now>=Date.parse(day+'T13:00:00+08:00');
 return at>=Date.parse(day+(afternoon?'T13:00:00+08:00':'T09:30:00+08:00'))&&
  now<=Date.parse(day+(afternoon?'T15:00:00+08:00':'T11:30:00+08:00'));
}
export function currentDistribution(r,day,now=Date.now()){
 if(!r||r.kind!=='market-distribution-intraday'||r.day!==day||!quoteText(r.source)||!quoteText(r.scope)||
  !/^沪深京A股(?:（含ST）)?$/.test(r.scope.replace(/\s/g,'').replace(/\(/g,'（').replace(/\)/g,'）'))||badQuote(r)||
  !intradayMarketTime(r.quoteAt,day,now)||!intradayMarketTime(r.knownAt,day,now)||r.quoteAt>r.knownAt||
  rejectedCurrent(r)||!distributionCounts(r))return null;
 return r;
}
// The adapter transports percentage points. Older receipts rounded to whole
// points. Neither rounding nor a stale publication can create a true 0 or 100.
function breadthQualityMatches(d,n,now){
 const m=d.mood,s=m.scope,q=s?.quality,at=s?.snapAt,observed=d.observedAt;
 if(badQuote(m)||s&&badQuote(s)||s?.sample!=null&&s.sample!==n||
   observed!=null&&(!priceTime(observed)||observed>now)||
   at!=null&&(!priceTime(at)||at>now||observed!=null&&(observed<at||chinaDay(observed)!==chinaDay(at))))return false;
 if(q==null)return true;
 const b=q.byDirection,u=q.universeSize;
 if(typeof q!=='object'||Array.isArray(q)||badQuote(q)||q.status==='unavailable'||q.observed!==n||
   b!=null&&(b.up!==m.upN||b.down!==m.downN||b.flat!==m.flatN)||
   q.stockSnapshotAt!=null&&q.stockSnapshotAt!==observed||
   q.snapshotVersion!=null&&(q.snapshotVersion!==d.snapshotVersion||!/^[a-f0-9]{64}$/.test(q.snapshotVersion))||
   q.oldestQuoteAt!=null&&q.oldestQuoteAt!==at||
   q.newestQuoteAt!=null&&(!priceTime(q.newestQuoteAt)||!at||q.newestQuoteAt<at||q.newestQuoteAt>(observed??now))||
   q.uniqueSymbols!=null&&(!Number.isSafeInteger(q.uniqueSymbols)||q.uniqueSymbols<n||
      q.excludedSymbols!=null&&q.excludedSymbols!==q.uniqueSymbols-n||
      q.inputRows!=null&&(!Number.isSafeInteger(q.inputRows)||q.inputRows<q.uniqueSymbols)))return false;
 if(q.scope==='roster-bound-A-share-publication'||u!=null||q.coverage!=null){
  if(!Number.isSafeInteger(u)||u<n||q.missingUniverseSymbols!=null&&q.missingUniverseSymbols!==u-n||
   q.coverage!=null&&q.coverage!==+(n/u).toFixed(4)&&q.coverage!==n/u)return false;
 }
 return true;
}
function breadthRatioMatches(m,n){
 const ratio=m.upRatio,exact=100*m.upN/n;
 return ratio===exact||!m.scope?.quality?.byDirection&&ratio>0&&ratio<100&&ratio===Math.round(m.upN/n*100);
}
export function dashboardBreadthRatio(d,day=null,now=Date.now()){
 const m=d?.mood,ratio=m?.upRatio;
 if(!finite(ratio)||ratio<0||ratio>100||badQuote(m))return null;
 const counts=[m.upN,m.downN,m.flatN];
 // A dated, legacy display value can be shown as provided, with no inferred
 // count or eligibility. A reported zero needs the original denominator.
 if(!m.scope&&counts.every(v=>v==null))return ratio>0&&ratio<100?ratio:null;
 if(!counts.every(n=>Number.isSafeInteger(n)&&n>=0))return null;
 const n=m.upN+m.downN+m.flatN;
 if(!Number.isSafeInteger(n)||n<1||!breadthRatioMatches(m,n)||!breadthQualityMatches(d,n,now)||
   day&&m.scope?.snapAt!=null&&chinaDay(m.scope.snapAt)!==day)return null;
 return ratio;
}
// Keep the existing compact whole-point chart. Preserve a nonzero tail
// when the display rounding would otherwise imply all or none.
function compactBreadthRatio(ratio){
 return ratio>0&&ratio<.5?+ratio.toPrecision(2):ratio>=99.5&&ratio<100?
   Math.min(99.99,+ratio.toFixed(2)):Math.round(ratio);
}
export function breadthPercentLabel(ratio){
 if(!finite(ratio)||ratio<0||ratio>100)return '未判定';
 return ratio>0&&ratio<0.01?'<0.01%':ratio>99.99&&ratio<100?'>99.99%':+ratio.toFixed(2)+'%';
}
export function currentBreadthSample(state,now=Date.now()){
 const m=state?.dashboard?.mood,at=m?.scope?.snapAt,count=m?.scope?.sample,day=state?.marketClock?.day||chinaDay(now);
 if(!m||!m.scope||state.marketFrozen||state.isSnapshot||state.snapshotRetained||state.dashboard.isSnapshot||
   state.dashboard.marketFrozen||state.dashboard.snapshotRetained)return null;
 if((state?.marketClock?.trading??state?.trading)!==true||state?.trading===false||!intradayMarketTime(at,day,now)||
  badQuote(m)||badQuote(m?.scope)||rejectedCurrent(m)||rejectedCurrent(m?.scope)||
  !Number.isSafeInteger(count)||count<=0||![m.upN,m.downN].every(n=>Number.isSafeInteger(n)&&n>=0)||
  m.upN+m.downN>count||m.flatN!=null&&(!Number.isSafeInteger(m.flatN)||m.flatN<0||m.upN+m.downN+m.flatN!==count))return null;
 const q=m.scope.quality;
 if(!breadthQualityMatches(state.dashboard,count,now)||q&&rejectedCurrent(q)||
    m.upRatio!=null&&!breadthRatioMatches(m,count))return null;
 // Age is measured from the oldest quote. A clock rollback must also
 // respect the newest constituent and the recorded stock snapshot.
 const observedAt=state.dashboard.observedAt;
 const knownAt=Math.max(at,q?.newestQuoteAt??at,observedAt??at);
 return {at,knownAt,count,adv:m.upN,dec:m.downN,ratio:100*m.upN/count,day,source:quoteText(state.dashboard.source)||'V6 已采集样本',
  decisionEligible:q?.decisionEligible===true&&q.observed===count&&q.oldestQuoteAt===at&&q.excludedSymbols===0&&q.invalidIdentityRows===0,
  quality:q||null};
}

// A measured base sample is neither an exchange distribution nor a risk
// input. Both layouts use the original oldest source time and earliest TTL.
export function baseBreadthSample(state,now=Date.now()){
 const d=state?.dashboard,b=d?.baseBreadth,c=state?.marketClock;
 if(!b||b.kind!=='base-quote-sample'||c?.trading!==true||state.trading===false||
    c.openDay===false||c.nextOpenAt!=null||c.day!==chinaDay(now)||b.day!==c.day||
    [state,d,b].some(x=>x.isSnapshot||x.marketFrozen||x.snapshotRetained||x.locked||x.denied||
      x.invalid===true||x.hidden||x.authenticated===false||x.sessionRole!=null&&x.sessionRole!=='edit')||
    badQuote(b)||rejectedCurrent(b)||b.canTrade!==false||b.canNotify!==false||b.verifiedLive!==false||
    b.completeForScope!==false||b.decisionEligible!==false||b.quoteWindowMs!==600000||
    !fingerprint(b.snapshotVersion)||b.snapshotVersion!==d.snapshotVersion||b.publishedAt!==d.observedAt||
    ![b.adv,b.dec,b.flat,b.inputRows,b.observed].every(n=>Number.isSafeInteger(n)&&n>=0)||
    b.adv+b.dec+b.flat!==b.observed||b.observed<1||b.observed>b.inputRows||
    !Array.isArray(b.sources)||!b.sources.length||new Set(b.sources).size!==b.sources.length||
    !b.sources.every(s=>['eastmoney','tencent'].includes(s)))return null;
 const {quoteAt:at,newestQuoteAt:last,receivedAt,publishedAt,validUntil}=b;
 const midnight=Date.parse(b.day+'T00:00:00+08:00');
 const end=midnight+(now<midnight+780*60000?690:897)*60000;
 if(!intradayMarketTime(at,b.day,now)||!priceTime(last)||!priceTime(receivedAt)||!priceTime(publishedAt)||
    !priceTime(validUntil)||at>last||last>receivedAt||receivedAt>publishedAt||publishedAt>now||
    validUntil>=end||validUntil<now||validUntil>at+600000||
    state.now!=null&&(!priceTime(state.now)||state.now<publishedAt||state.now>now))return null;
 return {at,knownAt:publishedAt,until:validUntil,count:b.observed,adv:b.adv,dec:b.dec,flat:b.flat,
  ratio:100*b.adv/b.observed,day:b.day,decisionEligible:false,
  source:b.sources.map(s=>s==='eastmoney'?'东财':'腾讯').join('、'),market:'10 分钟基础样本（非全市场）'};
}

// The distribution and the locally screened sample have separate clocks, universes and risk evidence.
export function pulseBreadth(state,closeDay,now=Date.now()){
 const trading=state?.marketClock?.trading??state?.trading;
 if(typeof trading!=='boolean'||typeof state?.trading==='boolean'&&state.trading!==trading)return null;
 const day=trading?state.marketClock?.day||chinaDay(now):closeDay;
 if(!validDay(day))return null;
 // server.js attaches a separately clocked marketDistribution even when the stock list is retained.
 const dist=trading?currentDistribution(state.marketDistribution,day,now):closeDistribution(state.marketRecovery,day,now);
 const sample=trading?currentBreadthSample(state,now):null;
 const mood=state.dashboard?.mood;
 const riskReady=sample?.decisionEligible===true&&now-sample.at<=15000;
 const risk=riskReady?quoteText(mood.verdict):null;
 const at=dist?.quoteAt??sample?.at;
 const expiry=trading&&at?Math.min(at+15*60000,Date.parse(day+(at<Date.parse(day+'T13:00:00+08:00')?
   'T11:30:00+08:00':'T15:00:00+08:00'))):null;
 const riskUntil=riskReady?sample.at+15000:null;
 if(dist)return {
  expiresAt:expiry,riskFrom:risk?sample.knownAt:null,riskUntil:risk?riskUntil:null,up:dist.adv,down:dist.dec,flat:dist.flat,pct:Math.round(dist.adv*100/dist.observed),
  limitUp:dist.upLimit,limitDown:dist.downLimit,dtSrc:dist.source,
  risk:'未判定',judge:trading?'市场分布按有效样本计算':day+' 收盘分布',
  separateRisk:risk?{label:risk,at:sample.at,count:sample.count}:null,
  scope:{day,market:dist.scope,source:dist.source,sample:dist.observed,total:dist.total,snapAt:dist.quoteAt,knownAt:dist.knownAt}
 };
 const base=trading?baseBreadthSample(state,now):null;
 if(base){
  const equal=sample&&sample.at===base.at&&sample.count===base.count&&
    sample.adv===base.adv&&sample.dec===base.dec&&sample.quality?.excludedSymbols===0;
  const limit=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max?v:null;
  return {expiresAt:base.until,riskFrom:risk?sample.knownAt:null,riskUntil:risk?riskUntil:null,
   up:base.adv,down:base.dec,flat:base.flat,pct:compactBreadthRatio(base.ratio),
   limitUp:equal?limit(mood.ztN,base.adv):null,
   limitDown:equal&&mood.dtSrc!=='东财跌停池'?limit(mood.dtN,base.dec):null,
   dtSrc:equal?quoteText(mood.dtSrc):null,
   turnover:equal&&mood.turnoverSample?.observedAt===base.at?mood.turnoverSample:null,
   risk:'未判定',judge:'样本按各股原报价时间统计，不代表全市场或即时信号',
   separateRisk:risk?{label:risk,at:sample.at,count:sample.count}:null,
   scope:{day,market:base.market,source:base.source,sample:base.count,total:null,snapAt:base.at,knownAt:base.knownAt}};
 }
 if(!sample||Object.hasOwn(state.dashboard,'baseBreadth'))return null;
 const q=sample.quality,universe=q?.universeSize;
 const count=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max?v:null;
 // A separate exchange limit-down pool is not a subset of the quoted sample.
 const external=mood.dtSrc==='东财跌停池';
 const turnover=mood.turnoverSample;
 const total=Number.isSafeInteger(universe)&&universe>=sample.count&&q?.scope==='roster-bound-A-share-publication'?universe:null;
 return {
  expiresAt:expiry,riskUntil,up:sample.adv,down:sample.dec,flat:mood.flatN??null,pct:compactBreadthRatio(sample.ratio),
  limitUp:count(mood.ztN,sample.adv),limitDown:external?null:count(mood.dtN,sample.dec),
  separateLimitDown:external?count(mood.dtN,Number.MAX_SAFE_INTEGER):null,
  turnover:turnover?.observedAt===sample.at?turnover:null,dtSrc:quoteText(mood.dtSrc)||'来源未提供',
  risk:risk||'未判定',judge:riskReady?(quoteText(mood.note)||quoteText(mood.label)||'情绪未判定'):'仅展示已采集样本，环境风险待核验',
  scope:{day,market:quoteText(mood.scope.market)||'已采集样本',source:sample.source,sample:sample.count,total,snapAt:sample.at,knownAt:sample.knownAt}
 };
}
