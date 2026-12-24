'use strict';
// The existing dated membership table also owns optional dated security-master
// evidence. There is no second current-constituents table projected backwards.
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const stamp=s=>typeof s==='string'&&
 /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(s)&&
 validDate(s.slice(0,10))&&Number.isFinite(Date.parse(s));
const symbolOK=s=>typeof s==='string'&&/^\d{6}$/.test(s);
const label=s=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=128&&!/[\x00-\x1f\x7f]/.test(s);
const open=date=>Date.parse(date+'T09:30:00+08:00');
function validateSecurityMaster(row){
 const s=row.securityMaster;
 if(s===undefined)return;
 if(!s||Array.isArray(s)||!label(s.source)||!label(s.dataVersion)||!stamp(s.knownAt)||!stamp(s.availableAt)||
    Date.parse(s.knownAt)>Date.parse(s.availableAt)||!validDate(s.listedOn)||
    s.delistedOn!==null&&(!validDate(s.delistedOn)||s.delistedOn<s.listedOn)||
    !['main','chinext','star','bse'].includes(s.board)||typeof s.isST!=='boolean'||typeof s.suspended!=='boolean'||
    !Number.isFinite(s.limitPct)||s.limitPct<=0||s.limitPct>100||s.priceBasis!=='unadjusted'||
    !['none','recorded'].includes(s.corporateActionStatus)||!Array.isArray(s.actionIds)||s.actionIds.length>1000||
    s.actionIds.some(id=>!label(id))||new Set(s.actionIds).size!==s.actionIds.length||
    (s.corporateActionStatus==='none')!==(s.actionIds.length===0)||!label(s.feeVersion)||
    typeof s.evidenceHash!=='string'||!/^[a-f0-9]{64}$/.test(s.evidenceHash))throw Error('历史证券主数据缺少上市、退市、ST、停牌、板块、复权、公司行为或费用版本证据');
 if(row.eligible&&(row.from<s.listedOn||s.delistedOn!==null&&row.through>=s.delistedOn))
  throw Error('历史股票池把上市前或退市后区间标为可选');
}
function validateMembershipRow(row){
 if(!row||typeof row!=='object'||Array.isArray(row)||!symbolOK(row.symbol)||!validDate(row.from)||!validDate(row.through)||row.from>row.through||
    typeof row.eligible!=='boolean'||!label(row.source)||!stamp(row.knownAt))throw Error('历史股票池缺少有效证券身份、日期、来源或已知时点');
 if(row.sector!==undefined&&(typeof row.sector!=='string'||!row.sector||row.sector.length>80))throw Error('行业分类无效');
 validateSecurityMaster(row);
}
function validateUniverseHistory(rows){
 if(rows==null)return;
 if(!Array.isArray(rows)||!rows.length||rows.length>100000)throw Error('历史股票池无效');
 const groups=new Map(),hasMaster=rows.some(row=>row?.securityMaster!==undefined);
 for(const row of rows){
  validateMembershipRow(row);
  if(hasMaster&&row.securityMaster===undefined)throw Error('历史证券主数据覆盖不完整，禁止混用完整与缺失记录');
  if(!groups.has(row.symbol))groups.set(row.symbol,[]);groups.get(row.symbol).push(row);
 }
 for(const list of groups.values()){
  list.sort((a,b)=>a.from.localeCompare(b.from));
  for(let i=1;i<list.length;i++)if(list[i].from<=list[i-1].through)throw Error('历史股票池区间重叠');
 }
}
function universeObservation(rows,symbol,date,{at='close'}={}){
 if(rows==null)return {eligible:true,verified:false,sector:null};
 if(!Array.isArray(rows)||!symbolOK(symbol)||!validDate(date)||!['open','close'].includes(at))throw Error('股票池证券或决策日期无效');
 const decisionAt=Date.parse(date+(at==='open'?'T09:30:00+08:00':'T15:00:00+08:00')),
  matches=rows.filter(r=>r&&r.symbol===symbol&&r.from<=date&&date<=r.through),row=matches[0];
 if(matches.length>1)return {eligible:false,verified:false,sector:null,reason:'AMBIGUOUS_POINT_IN_TIME_MEMBERSHIP'};
 if(row)validateMembershipRow(row);
 if(!row||Date.parse(row.knownAt)>decisionAt)return {eligible:false,verified:false,sector:null,reason:'NO_POINT_IN_TIME_MEMBERSHIP'};
 const base={eligible:row.eligible,verified:false,sector:row.sector||null,source:row.source,knownAt:row.knownAt},s=row.securityMaster;
 if(s===undefined)return rows.some(r=>r.securityMaster!==undefined)?{...base,eligible:false,reason:'MISSING_POINT_IN_TIME_SECURITY_MASTER'}:base;
 if(Date.parse(s.availableAt)>decisionAt)return {...base,eligible:false,reason:'SECURITY_MASTER_NOT_AVAILABLE',securityCoverage:'not-available-at-decision'};
 const reason=date<s.listedOn?'NOT_YET_LISTED':
  s.delistedOn!==null&&date>=s.delistedOn?'DELISTED':s.suspended?'HISTORICAL_SUSPENSION':s.isST?'HISTORICAL_ST':null;
 return {...base,eligible:base.eligible&&!reason,reason,securityMaster:{...s},securityCoverage:'declared-unverified',securityLifecycle:{listingAgeCalendarDays:date>=s.listedOn?Math.round((Date.parse(date)-Date.parse(s.listedOn))/86400000):null,intervalFrom:row.from,intervalThrough:row.through,dataVersion:s.dataVersion,feeVersion:s.feeVersion,availableAt:s.availableAt,verifiedExternal:false}};
}

/** Validate a declared complete PIT dataset at the original import/backtest
 * boundary. Legacy files still run as explicitly unknown research. A caller
 * requiring PIT must set requirePointInTime; missing coverage then fails closed.
 * This checks supplied evidence consistency, never certifies a vendor.
 */
function historicalUniverseCoverage(data){
 if(data?.requirePointInTime!==undefined&&typeof data.requirePointInTime!=='boolean')throw Error('历史时点覆盖要求必须为布尔值');
 const rows=data?.universeHistory,declared=Array.isArray(rows)&&rows.some(row=>row?.securityMaster!==undefined);
 if(rows!=null)validateUniverseHistory(rows);
 const unknown={status:'unknown',complete:false,verifiedExternal:false,canTrade:false,
  missing:['缺少完整逐时点证券主数据、公司行为和费用来源覆盖；旧股票池不是完整历史成分股证明']};
 if(!declared){if(data?.requirePointInTime)throw Error('缺少完整历史时点证券主数据覆盖，拒绝要求PIT的回测');return unknown;}
 if(!Array.isArray(data.stocks)||!data.stocks.length||data.stocks.length>500)throw Error('历史证券主数据缺少对应行情');
 const stockIds=new Set();
 for(const stock of data.stocks){
  const id=stock?.symbol??stock?.code;
  if(!symbolOK(id)||stockIds.has(id)||stock.symbol!==undefined&&stock.code!==undefined&&stock.symbol!==stock.code||
     !Array.isArray(stock.bars)||!stock.bars.length||stock.bars.some((b,i)=>!validDate(b?.date)||i>0&&b.date<=stock.bars[i-1].date))
   throw Error('历史证券主数据对应行情身份、日期或覆盖不完整');
  stockIds.add(id);
 }
 if(rows.some(row=>!stockIds.has(row.symbol)))throw Error('历史证券主数据包含缺少对应行情的证券');
 if(data.priceBasis!=='unadjusted'&&data.priceAdjustment?.mode!=='unadjusted')throw Error('历史证券主数据要求明确未复权执行口径');
 require('./historical-execution-price-basis').assertUnadjustedExecutionPriceBasis(data);
 require('./trading-fees').validateFeeSchedules(data.feeSchedules);
 if(!Array.isArray(data.feeSchedules)||!data.feeSchedules.length||data.feeSchedules.some(row=>!label(row.source)||!stamp(row.knownAt)))
  throw Error('历史证券主数据缺少逐生效日期的费率来源和已知时点');
 const grouped=new Map();for(const row of rows){if(!grouped.has(row.symbol))grouped.set(row.symbol,[]);grouped.get(row.symbol).push(row);}
 for(const list of grouped.values())list.sort((a,b)=>a.from.localeCompare(b.from));
 let checkedBars=0;
 for(const stock of data.stocks){
  const symbol=String(stock.symbol||stock.code||''),history=grouped.get(symbol)||[];
  for(const bar of stock.bars||[]){
   const row=history.find(row=>row.from<=bar.date&&bar.date<=row.through),s=row?.securityMaster,at=open(bar.date);
   if(!validDate(bar.date)||!row||Date.parse(row.knownAt)>at||Date.parse(s.availableAt)>at)
    throw Error('历史证券主数据缺少开盘前已知的完整日期覆盖: '+symbol);
   if(bar.isST!==s.isST||bar.suspended!==s.suspended||bar.limitPct!==s.limitPct||stock.market!==s.board||
      bar.priceBasis!==undefined&&bar.priceBasis!=='unadjusted')throw Error('历史行情与逐日ST、停牌、板块或涨跌幅证据不一致: '+symbol);
   if((bar.date<s.listedOn||s.delistedOn!==null&&bar.date>=s.delistedOn)&&bar.volume!==0)
    throw Error('上市前或退市后行情不能冒充正常成交');
   const fee=data.feeSchedules.filter(row=>row.effectiveFrom<=bar.date).at(-1);
   if(!fee||fee.version!==s.feeVersion||Date.parse(fee.knownAt)>at)throw Error('历史费用版本与证券主数据交易日期或已知时点不一致');
   const events=(data.settlements||[]).filter(event=>event.symbol===symbol&&event.effectiveDate===bar.date);
   const action=bar.corporateAction;
   for(const id of [...events.map(event=>event.eventId),...(action?[action.actionId]:[])]){
    if(!label(id)||s.corporateActionStatus!=='recorded'||!s.actionIds.includes(id))throw Error('历史公司行为缺少原证券主数据事件关联');
   }
   checkedBars++;
  }
  for(const row of history)for(const id of row.securityMaster.actionIds){
   const event=(data.settlements||[]).find(event=>event.symbol===symbol&&event.eventId===id&&event.effectiveDate>=row.from&&event.effectiveDate<=row.through),
    bar=stock.bars.find(bar=>bar.date>=row.from&&bar.date<=row.through&&bar.corporateAction?.actionId===id);
   if(!event&&!bar)throw Error('历史证券主数据声明的公司行为缺少原始结算或逐日事件');
   if(Date.parse((event||bar.corporateAction).publishedAt)>Date.parse(row.securityMaster.knownAt))
    throw Error('历史证券主数据提前引用尚未公布的公司行为');
  }
  const delistDates=[...new Set(history.map(row=>row.securityMaster.delistedOn).filter(Boolean))];
  for(const delistedOn of delistDates)if(delistedOn>=stock.bars[0]?.date&&delistedOn<=stock.bars.at(-1)?.date&&
    !(data.settlements||[]).some(event=>event.symbol===symbol&&event.kind==='delisting-cash'&&event.effectiveDate>=delistedOn&&event.effectiveDate<=stock.bars.at(-1).date))
   throw Error('历史退市区间缺少原始清算结算，权益状态未知');
 }
 return {status:'declared-coverage-validated',complete:true,verifiedExternal:false,canTrade:false,checkedBars,
  coverageScope:'provided-symbols-and-dates-only',fullHistoricalUniverseVerified:false,
  memberships:rows.length,feeVersions:data.feeSchedules.map(row=>row.version),missing:[],
  note:'仅验证所给历史覆盖与时间一致性；不认证供应商，也不证明输入已包括全部退市证券。'};
}

/** Roster completeness audit against an authorized trade calendar (04.a/04.b).
 * Descriptive only: it enumerates, per calendar date, which lifecycle states
 * the supplied PIT roster actually covers (new listing, delisting, suspended,
 * ST, eligible) and where coverage is absent or unexplained. It never
 * certifies that the roster is the full historical market; a date with no
 * covering row, a symbol entering/leaving without a lifecycle explanation, or
 * a row first known after that date's open stays explicitly unknown/late. */
function auditHistoricalRosterCompleteness(rows,calendarDates,{asOf=null}={}){
 const base={mode:'historical-roster-completeness-v1',status:'unknown',researchOnly:true,
  canTrade:false,verifiedExternal:false,fullHistoricalUniverseVerified:false,
  acceptanceClaimed:false,dates:[],missingDates:[],unexplainedEntries:[],unexplainedExits:[],
  lateKnownRows:0,reason:null};
 if(!Array.isArray(calendarDates)||!calendarDates.length||calendarDates.length>5000||
    !calendarDates.every((d,i)=>validDate(d)&&(!i||d>calendarDates[i-1])))
  return {...base,reason:'authorized-calendar-required'};
 if(asOf!==null&&!validDate(asOf))return {...base,reason:'invalid-asof'};
 if(rows==null)return {...base,reason:'roster-not-supplied',
  missingDates:[...calendarDates]};
 if(rows.length*calendarDates.length>5000000)return {...base,reason:'roster-calendar-too-large-for-audit'};
 try{validateUniverseHistory(rows);}catch(e){return {...base,reason:'invalid-roster:'+e.message};}
 const byDate=new Map(calendarDates.map(d=>[d,[]]));
 for(const row of rows)for(const d of calendarDates)
  if(row.from<=d&&d<=row.through)byDate.get(d).push(row);
 const dates=[],missingDates=[];let lateKnownRows=0,prevSymbols=null;
 const unexplainedEntries=[],unexplainedExits=[];
 for(const date of calendarDates){
  const covering=byDate.get(date),symbols=new Set(covering.map(r=>r.symbol));
  const bucket={date,rosterCount:symbols.size,eligible:0,newListings:0,delistings:0,
   suspended:0,st:0,specialState:0,masterMissing:0,lateKnown:0};
  for(const row of covering){
   const s=row.securityMaster;
   if(Date.parse(row.knownAt)>open(date)){bucket.lateKnown++;lateKnownRows++;}
   if(!s){bucket.masterMissing++;if(row.eligible)bucket.eligible++;continue;}
   if(s.listedOn===date)bucket.newListings++;
   if(s.delistedOn===date)bucket.delistings++;
   if(s.suspended)bucket.suspended++;
   if(s.isST)bucket.st++;
   if(s.suspended||s.isST)bucket.specialState++;
   if(row.eligible&&date>=s.listedOn&&(s.delistedOn===null||date<s.delistedOn)&&
      !s.suspended)bucket.eligible++;
  }
  if(!covering.length)missingDates.push(date);
  if(prevSymbols){
   for(const sym of symbols)if(!prevSymbols.has(sym)){
    const row=covering.find(r=>r.symbol===sym),s=row.securityMaster;
    // Entry is explained only by a listing on/before this date whose roster
    // interval starts here; anything else is a roster gap, not a new stock.
    if(!(s&&s.listedOn<=date&&row.from===date&&s.listedOn>calendarDates[calendarDates.indexOf(date)-1]))
     unexplainedEntries.push({date,symbol:sym});
   }
   for(const sym of prevSymbols)if(!symbols.has(sym)){
    const row=rows.filter(r=>r.symbol===sym&&r.through<date).sort((a,b)=>a.through.localeCompare(b.through)).at(-1),s=row?.securityMaster;
    if(!(s&&s.delistedOn!==null&&s.delistedOn<=date&&row.through<date))
     unexplainedExits.push({date,symbol:sym});
   }
  }
  prevSymbols=symbols;dates.push(bucket);
 }
 const complete=missingDates.length===0&&unexplainedEntries.length===0&&
  unexplainedExits.length===0&&lateKnownRows===0&&
  dates.every(d=>d.masterMissing===0);
 return {...base,status:complete?'declared-roster-complete-for-calendar':'roster-gaps-observed',
  dates,missingDates,unexplainedEntries:unexplainedEntries.slice(0,200),
  unexplainedEntryCount:unexplainedEntries.length,
  unexplainedExits:unexplainedExits.slice(0,200),
  unexplainedExitCount:unexplainedExits.length,lateKnownRows,
  note:'仅核对所给名册对授权日历的覆盖与生命周期解释；不认证名册即全市场历史成分，缺日/未解释进出保持未知。'};
}
module.exports={validateUniverseHistory,universeObservation,historicalUniverseCoverage,auditHistoricalRosterCompleteness};

// A retrospective master label is not an as-of name or known-at evidence.
// Keep this lookup out of universeObservation and every scoring path.
function describeHistoricalIdentities(snapshot,asOf){
 if(snapshot?.historicalOnly!==true||!Array.isArray(snapshot.identities))return null;
 const {aShareCalendarDate}=require('./a-share-calendar');
 const {boardOf}=require('./a-share-price-limit');
 const markets={'sh-main':'SSE',star:'SSE','sz-main':'SZSE',chinext:'SZSE',bse:'BSE'};
 const {dailySecurityIdentity}=require('./kline-source-continuity');
 const matches=(row,exchange)=>exchange&&dailySecurityIdentity(row,row.code,[])==='matched'&&
  (row.exchange==null||row.exchange===exchange)&&(row.securityId==null||row.securityId==='CN:'+exchange+':'+row.code);
 const {date,stocks,identities,source}=snapshot;
 if(!validDate(date)||date>aShareCalendarDate(asOf)||!label(source)||!Array.isArray(stocks)||
    !identities.length||identities.length>6000)return null;
 const seen=new Set(),duplicates=new Set(),observed=new Set();
 for(const r of stocks){
  if(!symbolOK(r?.code))continue;
  if(observed.has(r.code)||r.tradeDate!==date||!matches(r,markets[boardOf(r.code)]))duplicates.add(r.code);
  observed.add(r.code);
 }
 for(const r of identities){
  if(seen.has(r?.code))duplicates.add(r.code);
  seen.add(r?.code);
 }
 const rows=[],names=new Map();
 for(const r of identities){
  if(!symbolOK(r?.code)||duplicates.has(r.code)||!observed.has(r.code)||!label(r.masterName)||
     !validDate(r.listedOn)||r.listedOn>date||r.delistedOn!==null&&(!validDate(r.delistedOn)||r.delistedOn<=date))continue;
  const board=boardOf(r.code);
  const exchange=markets[board];
  if(!matches(r,exchange)||!r.securityId)continue;
  const industry=r.industryDate===date&&label(r.industry)?r.industry:null;
  rows.push({code:r.code,securityId:r.securityId,masterName:r.masterName,board,industry});
  names.set(r.masterName,(names.get(r.masterName)||0)+1);
 }
 for(const row of rows)row.sameName=names.get(row.masterName)>1;
 return {date,source,rows,excluded:identities.length-rows.length};
}
module.exports.describeHistoricalIdentities=describeHistoricalIdentities;
