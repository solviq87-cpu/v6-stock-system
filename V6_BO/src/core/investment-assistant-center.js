'use strict';

// Compose only snapshots already obtained by the original runtime. This module
// neither collects data nor decides A/B/C admission, priority or delivery rights.
const {aShareCalendarDate,isAShareCalendarDate,MAX_MARKET_INSTANT}=require('./a-share-calendar');
const {buildAssistantMessage,assistantCandidateScope,groupAssistantCandidates,projectAssistantFunds,CENTERS}=require('./investment-assistant-message');
const {ASSISTANT_REPORTS,ASSISTANT_CATEGORIES,readAssistantPreferences,assistantSubscription,assistantResearchFocus}=require('./investment-assistant-preferences');
const {assistantOriginalHorizonPreference}=require('./investment-assistant-horizon');
const {assistantWeeklyPresentation}=require('./investment-assistant-weekly');
const {validAssistantSourceEvidence,assistantSourceEvidenceMatchesProjection}=require('../server/assistant-snapshot-sources');
const {createHash}=require('node:crypto');
const TITLES=Object.freeze({premarket:'盘前计划',auction:'集合竞价分析',noon:'午间总结',close:'收盘复盘',evening:'明日投资预案'});
const MAX_ROWS=32;
const object=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{};
const text=(x,n=200)=>typeof x==='string'?x.trim().replace(/[\r\n\t]+/g,' ').slice(0,n)||null:null;
const numeric=x=>typeof x==='number'&&Number.isFinite(x);
const instant=x=>Number.isSafeInteger(x)&&x>0&&x<=MAX_MARKET_INSTANT;
const list=x=>Array.isArray(x)?x.slice(0,MAX_ROWS):[];
const date=x=>{const s=typeof x==='string'?x.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'):null;return isAShareCalendarDate(s)?s:null;};
const strings=x=>list(Array.isArray(x)?x:[x]).map(v=>text(v)).filter(Boolean);
const stamp=at=>new Date(at+28800000).toISOString().slice(0,19).replace('T',' ')+' 北京时间';
const simulated=x=>typeof x==='string'&&/simulat|synthetic|fixture|mock|(?:^|[-_:/.\s])(?:test|demo)(?:$|[-_:/.\s])/i.test(x);
// A rendered headline cannot inherit only a truncated or valid-looking subset
// of its original scope. Personal/industry matching must see the whole list.
const newsCodes=x=>Array.isArray(x)&&x.length<=1000&&x.every(code=>typeof code==='string'&&/^\d{6}$/.test(code))
  ?[...new Set(x)]:[];
const newsSectors=x=>Array.isArray(x)&&x.length<=1000&&x.every(name=>typeof name==='string'&&name.trim()&&name.length<=80&&
  !/[<>\u0000-\u001f\u007f]/.test(name))?[...new Set(x.map(name=>name.trim()))]:[];
const basisLine=line=>[...line.slice(0,480).trim()].slice(0,240).join('');
const displayedCandidateScope=(scope,rows)=>({...scope,
  omittedCodes:scope.omittedCodes.filter(code=>rows.some(row=>row?.code===code))});

function currentSession(session,now) {
  const s=object(session),d=new Date(now+28800000),minute=d.getUTCHours()*60+d.getUTCMinutes();
  const known=s.calendarKnown===true && s.calendarStatus!=='unknown' &&
    typeof s.openDay==='boolean' && date(s.day)===aShareCalendarDate(now) && s.minute===minute;
  return {known,openDay:known?s.openDay:null,minute,
    continuous:known&&s.openDay&&(minute>=570&&minute<690||minute>=780&&minute<900)};
}

function sourceReference(input,now,{kind='market',day}={}) {
  const row=object(input);
  if(row.originalSourceEvidence!==undefined&&!assistantSourceEvidenceMatchesProjection(row,kind,now))
    return {status:'unknown',ref:null};
  const sources=[row.source,row.quoteSource].filter(v=>v!==undefined&&v!==null&&v!=='');
  const source=sources.length?text(sources[0],160):null;
  const instants=[row.sourceAt,row.quoteAt].filter(v=>v!==undefined&&v!==null);
  const sourceAt=instants[0],receivedAt=row.receivedAt;
  const dates=[row.tradeDate,row.snapshotDay,day].filter(v=>v!==undefined&&v!==null&&v!=='');
  const declared=dates.length?date(dates[0]):null;
  const conflict=row.sourceConflict===true||row.conflict===true||row.retracted===true||
    ['conflict','conflicting'].includes(row.quoteStatus)||['conflict','conflicting'].includes(row.evidenceStatus)||
    sources.some(s=>text(s,160)!==source)||instants.some(t=>t!==sourceAt)||
    dates.some(d=>!date(d)||date(d)!==declared);
  if(conflict) return {status:'conflict',ref:null};
  if(!source||simulated(source)||simulated(row.mode)||simulated(row.quoteMode)||
    ['simulated','synthetic','fixture','mock'].some(flag=>row[flag]===true)||
    !instant(sourceAt)||!instant(receivedAt)||sourceAt>receivedAt||receivedAt>now||
    dates.length&&!declared) return {status:'unknown',ref:null};
  const originalDay=aShareCalendarDate(sourceAt);
  if(declared&&declared!==originalDay) return {status:'conflict',ref:null};
  return {status:now-sourceAt<=15000&&originalDay===aShareCalendarDate(now)?'recent':'historical',
    ref:{kind,source,sourceAt,receivedAt,tradeDate:declared||originalDay}};
}

function newsRecords(news,now) {
  const records=[],seen=new Set();
  // The runtime must apply its original newsDecisionAllowsItem before this
  // projection. Lane labels are kept out of text: a keyword is not a verified impact.
  for(const classification of ['good','bad','neutral']) {
    for(const item of list(object(news)[classification])) {
      const row=object(item),title=text(row.title);
      const publication=row.publishedAt;
      if(!title||!instant(publication)||row.sourceAt!==undefined&&row.sourceAt!==publication) continue;
      const checked=sourceReference({...row,sourceAt:publication},now,{kind:'news'});
      if(!checked.ref) continue;
      const identity=[checked.ref.source,publication,title].join('|');
      if(seen.has(identity)) continue;
      seen.add(identity);
      records.push({title,publishedAt:publication,classification,sourceRef:checked.ref,
        codes:newsCodes(row.codes),sectors:newsSectors(row.sectors),
        evidenceId:typeof row.evidenceId==='string'&&/^[a-f0-9]{64}$/.test(row.evidenceId)?row.evidenceId:null,
        line:'已发布新闻：'+title+'（'+stamp(publication)+'）'});
    }
  }
  return records.slice(0,12);
}

function composeAssistantCenter(input={}) {
  const x=object(input),now=x.now===undefined?Date.now():x.now;
  if(!instant(now)) throw Error('助理中心时钟无效');
  const day=aShareCalendarDate(now),session=currentSession(x.session,now);
  const cards=[],sourceQuality={},details={market:[],sector:[],stock:[],portfolio:[],research:[],operations:[],auction:[]},detailEntries={};
  function card(center,observations,refs,{stocks=[],risks=[],conditions=[],metadata=[],candidateScope}={}) {
    const available=observations.length>0&&refs.length>0;
    const historical=refs.some(ref=>ref.tradeDate!==day||ref.kind!=='news'&&now-ref.sourceAt>15000)||!session.continuous;
    const mode=available?(historical?'dated-observation':'current-observation'):'unknown';
    const message=buildAssistantMessage({center,kind:center==='research'?'research':'summary',
      eventId:'assistant-preview:'+day+':'+center,judgedAt:now,
      source:refs.length?[...new Set(refs.map(ref=>ref.source))].join(' / '):null,
      sourceAt:refs.length?Math.min(...refs.map(ref=>ref.sourceAt)):null,
      conclusion:available?(historical?'按原日期及原始时点展示观察资料。':'展示原系统当前观察结果。'):'该中心资料尚未取得可核对的来源和原始时点。',
      basis:observations,conditions,risks:[...risks,...(historical?['历史或非连续竞价资料不能形成当前参与机会。']:[])],
      stocks:session.continuous?stocks:[],
      ...(candidateScope?{candidateScope:displayedCandidateScope(candidateScope,session.continuous?stocks:[])}:{})},{now});
    const result={id:center,label:CENTERS[center],ready:available,mode,
      sourceRefs:refs,dataQualityStatus:available?(historical?'historical':'documented'):'unknown',
      message,authorizesDelivery:false,canTrade:false};
    sourceQuality[center]={status:result.dataQualityStatus,sources:refs.length,
      originalDates:[...new Set(refs.map(ref=>ref.tradeDate))]};
    cards.push(result);
    details[center]=observations;
    detailEntries[center]=observations.map((line,index)=>({line,center,kind:center==='research'?'research':'summary',
      sourceRefs:refs.length===1?refs:refs[index]?[refs[index]]:[],codes:[],sectors:[],...metadata[index]}));
    return result;
  }
  const market=object(x.market),mood=object(market.mood);
  const marketSource=sourceReference(market,now,{kind:'market',day:market.snapshotDay});
  const facts=object(market.sourceFacts),count=value=>Number.isSafeInteger(value)&&value>=0&&value<=20000;
  const originalDistribution=facts.schemaVersion===1&&facts.kind==='market-distribution'&&text(facts.scope,100)&&
    ['adv','dec','flat','observed','total','upLimit','downLimit'].every(key=>count(facts[key]))&&
    facts.total>=3000&&facts.observed>0&&facts.observed<=facts.total&&facts.adv+facts.dec+facts.flat===facts.observed&&
    facts.upLimit<=facts.adv&&facts.downLimit<=facts.dec&&facts.complete===(facts.observed===facts.total);
  const marketLines=marketSource.ref&&originalDistribution
    ? ['原盘面记录：'+text(facts.scope,100)+'；涨'+facts.adv+' / 跌'+facts.dec+' / 平'+facts.flat+
      '；有效覆盖 '+facts.observed+'/'+facts.total+'（'+stamp(marketSource.ref.sourceAt)+'）',
      '同一来源记录涨停'+facts.upLimit+' / 跌停'+facts.downLimit+'；'+(facts.complete?'该来源所列范围已齐':'该来源范围仍有缺项')]
    : marketSource.ref&&text(mood.mood)?['原市场研究判断：'+text(mood.mood)+'（'+stamp(marketSource.ref.sourceAt)+'）',
      ...strings(mood.note)] : [];
  const marketEvidence=validAssistantSourceEvidence(market.originalSourceEvidence,now)?market.originalSourceEvidence:null;
  card('market',marketLines,marketLines.length?[marketSource.ref]:[],{conditions:strings(mood.advice),
    metadata:marketLines.map(()=>marketEvidence?{originalSourceEvidence:marketEvidence}:{})});

  const sectorLines=[],sectorRefs=[],sectorNames=[],sectorMetadata=[];
  for(const row of list(x.sectors)) {
    const q=sourceReference(row,now,{kind:'sector'}),name=text(row?.name,80);
    if(!q.ref||!name||!numeric(row.pct)) continue;
    const flow=projectAssistantFunds(row,{now});
    const funds=flow.kind==='source-reported-estimate'
      ? '；供应商分类资金估算 '+flow.value+' '+flow.unit+'（资金原时点 '+stamp(flow.sourceAt)+'）':'；资金净流入未知';
    sectorLines.push(name+'：原涨跌幅 '+row.pct+'%（'+stamp(q.ref.sourceAt)+'）'+funds);
    sectorRefs.push(q.ref);sectorNames.push(name);
    const refs=[q.ref];
    if(flow.kind==='source-reported-estimate') {
      const ref={kind:'sector',source:flow.source,sourceAt:flow.sourceAt,receivedAt:flow.receivedAt,tradeDate:aShareCalendarDate(flow.sourceAt)};
      sectorRefs.push(ref);refs.push(ref);
    }
    sectorMetadata.push({sourceRefs:refs,sectors:[name]});
    if(sectorLines.length>=5) break;
  }
  card('sector',sectorLines,sectorRefs,{metadata:sectorMetadata,risks:['成交与资金估算不能互相替代，拥挤及持续性沿用原研究审核。']});

  const candidates=[],candidateRefs=[],stockLines=[];
  const candidateScope=assistantCandidateScope(x.candidates,x.candidateScope);
  for(const group of groupAssistantCandidates(list(x.candidates),{now,candidateScope})) {
    const row=group.rows[0],view=group.view;
    // Group before filtering: a source-invalid duplicate must not disappear
    // while a different member contributes the successful quote or risk pass.
    const refs=[...new Map(group.rows.map(value=>sourceReference(value,now,{kind:'stock'}).ref)
      .filter(Boolean).map(ref=>[JSON.stringify(ref),ref])).values()];
    if(!refs.length||!view.identity.code) continue;
    candidates.push({raw:row,raws:group.rows,view,sourceRef:refs[0],sourceRefs:refs});
    candidateRefs.push(...refs);
    stockLines.push((text(row.name,80)||row.code)+(view.quote.price===null?'：原观察报价存在冲突或缺少绑定':
      '：原观察价格 '+view.quote.price+'（'+stamp(view.quote.quoteAt)+'）')+
      (session.continuous?'；'+view.opportunity.label:'；历史观察'));
    if(candidates.length>=3) break;
  }
  card('stock',stockLines,candidateRefs,{stocks:candidates.flatMap(row=>row.raws),candidateScope,
    risks:['仅投影原策略证据等级；最终推送准入由统一规则和独立风险机制裁决。']});

  const holdingLines=[],holdingRefs=[],holdingCodes=[],holdingMetadata=[];
  for(const row of list(x.holdings)) {
    const q=sourceReference(row,now,{kind:'portfolio'});
    const alerts=strings(row?.alerts).concat(strings(row?.riskSummary)).slice(0,3);
    if(!q.ref||!/^\d{6}$/.test(row?.code||'')||!alerts.length) continue;
    const account=row.accountKind==='paper'?'模拟账户'+(row.accountId==='pool'?' A·跟单盘':row.accountId==='pre'?' B·预选盘':'')+' · ':'';
    holdingLines.push(account+(text(row.name,80)||row.code)+'：原账户风险观察 '+alerts.join('；')+'（'+stamp(q.ref.sourceAt)+'）');
    holdingRefs.push(q.ref);holdingCodes.push(row.code);
    holdingMetadata.push({codes:[row.code],...(validAssistantSourceEvidence(row.originalSourceEvidence,now)
      ?{originalSourceEvidence:row.originalSourceEvidence}:{})});
  }
  card('portfolio',holdingLines,holdingRefs,{metadata:holdingMetadata,
    risks:['仅展示已授权账户的原风险结果，不触发交易，不改变原独立风险裁决。']});

  const news=newsRecords(x.news,now),researchLines=news.map(row=>row.line),researchRefs=news.map(row=>row.sourceRef);
  const researchMetadata=news.map(row=>({codes:row.codes,sectors:row.sectors,kind:'news',news:true,newsEvidenceId:row.evidenceId}));
  const learning=object(x.learning),learningSource=sourceReference(learning,now,{kind:'research',day:learning.snapshotDay});
  if(learningSource.ref&&(text(learning.status)||numeric(learning.sampleCount))) {
    const status=text(learning.status,80);
    researchLines.push('原自主学习状态：'+(status||'状态未知')+
      (Number.isSafeInteger(learning.sampleCount)&&learning.sampleCount>=0?'；登记样本 '+learning.sampleCount+'，不等同成熟有效样本':'')+
      '（'+stamp(learningSource.ref.sourceAt)+'）');
    researchRefs.push(learningSource.ref);
    researchMetadata.push(validAssistantSourceEvidence(learning.originalSourceEvidence,now)
      ?{originalSourceEvidence:learning.originalSourceEvidence}:{});
  }
  card('research',researchLines,researchRefs,{metadata:researchMetadata,risks:['新闻分类不等于核实利好或利空；未成熟结果不计算胜率，正式模型仍须独立验证。']});

  const operationsLines=[],operationsRefs=[];
  for(const row of list(x.operations)) {
    const q=sourceReference(row,now,{kind:'operations'});
    if(!q.ref||!text(row?.title)) continue;
    operationsLines.push(text(row.title)+(text(row.status,80)?'：'+text(row.status,80):'')+'（'+stamp(q.ref.sourceAt)+'）');
    operationsRefs.push(q.ref);
  }
  card('operations',operationsLines,operationsRefs,{risks:['验证码沿用原安全验证流程；独立安全队列按正式实现验收，设备实际接收以真实回执确认。']});
  const auction=object(x.auction),auctionSource=sourceReference(auction,now,{kind:'auction',day:auction.snapshotDay||auction.date});
  if(auctionSource.ref&&text(auction.stage)) details.auction=['原竞价阶段：'+text(auction.stage)+
    (Number.isSafeInteger(auction.validCount)&&auction.validCount>=0?'；原有效候选 '+auction.validCount+' 只':'；候选数量未知')+
    '（'+stamp(auctionSource.ref.sourceAt)+'）'];
  return {schemaVersion:1,day,asOf:now,session,cards,
    messages:Object.fromEntries(cards.map(item=>[item.id,item.message])),
    sourceQuality,details,detailEntries,news,candidates,candidateScope,sectorNames,holdingCodes,
    auctionSource:details.auction.length?auctionSource.ref:null,
    ready:cards.some(item=>item.ready),authorizesDelivery:false,canTrade:false};
}

function buildAssistantCenter(input={}) {
  const {detailEntries,candidateScope,...result}=composeAssistantCenter(input);
  // Never return whole candidate/source records through the read-only API.
  const candidates=result.candidates.map(item=>({...item.view,sourceRef:item.sourceRef,sourceRefs:item.sourceRefs}));
  const focus=input.preferences===undefined?null:assistantResearchFocus(input.preferences,candidates);
  return {...result,candidates,...(focus&&focus.status!=='not-configured'?{personalResearchFocus:focus}:{})};
}

// Preserve the original report slot even when a caller reconstructs a plan.
// A post-open report cannot acquire an auction or premarket label merely by
// supplying a valid same-day dedupe key. The existing schedule owns permission.
function reportPhaseMatches(plan,now){
 const day=date(plan.day),base=Date.parse(day+'T00:00:00+08:00');
 const due=(plan.dueAt-base)/60000,through=(plan.expiresAt-base)/60000,minute=(now-base)/60000;
 if(plan.key==='premarket')return due>=0&&minute<565&&through<=565;
 if(plan.key==='auction')return due>=565&&minute<570&&through<=570;
 if(plan.key==='close')return due>=900&&minute>=900&&through<=1440;
 return true;
}
function buildAssistantScheduledReport(report,input={}) {
  const plan=object(report),now=input.now===undefined?Date.now():input.now;
  if(!instant(now)) throw Error('助理报告时钟无效');
  const rejected=reason=>({ready:false,reason,text:null,event:null,authorizesDelivery:false,canTrade:false});
  if(!ASSISTANT_REPORTS.includes(plan.key)||!date(plan.day)||date(plan.day)!==aShareCalendarDate(now)||
    !instant(plan.dueAt)||!instant(plan.expiresAt)||plan.dueAt>now||now>=plan.expiresAt||
    plan.dueAt>=plan.expiresAt||aShareCalendarDate(plan.dueAt)!==date(plan.day)||!reportPhaseMatches(plan,now))
    return rejected('REPORT_TIME_OR_IDENTITY_INVALID');
  // Identity is derived from the original schedule, never from a caller's
  // arbitrary event ID. Keep the original runtime's SHA-256 contract.
  const dedupeKey='investment-assistant:'+date(plan.day)+':'+plan.key;
  if(plan.dedupeKey!==undefined&&plan.dedupeKey!==dedupeKey)
    return rejected('REPORT_TIME_OR_IDENTITY_INVALID');
  const eventId=createHash('sha256').update(dedupeKey).digest('hex');
  const center=composeAssistantCenter(input);
  if(!center.session.known) return rejected('TRADING_CALENDAR_UNKNOWN');
  if(!center.session.openDay&&(plan.key!=='evening'||plan.researchOnly!==true))
    return rejected('NON_TRADING_RESEARCH_REPORT_REQUIRED');
  const researchOnly=plan.researchOnly===true||!center.session.openDay;
  const preferences=input.preferences===undefined?null:readAssistantPreferences(input.preferences);
  const weekly=plan.mode==='weekly-research';
  if(weekly&&(plan.key!=='evening'||center.session.openDay||!researchOnly||
      new Date(date(plan.day)+'T00:00:00Z').getUTCDay()!==0||preferences&&!preferences.schedule.weekendSummary))
    return rejected('WEEKLY_REPORT_CALENDAR_OR_MODE_INVALID');
  const week=weekly?assistantWeeklyPresentation(date(plan.day),input.weekly):null;
  const entryCategories=entry=>entry.contentCategories||[...new Set(entry.sourceRefs.map(ref=>ref.kind==='auction'?'market':ref.kind))];
  const selectedEntry=entry=>!preferences||(!entry.unscopedText||!['holdings-only','watchlist-only','industries-only'].includes(preferences.mode))&&
    (!entry.requiresStrategyHorizon||preferences.investmentHorizon==='unspecified')&&assistantSubscription(preferences,{
    center:entry.center,kind:entry.kind,codes:entry.codes,sectors:entry.sectors,
    contentCategories:entryCategories(entry),
    holdings:input.subscriptionHoldings,watchlist:input.subscriptionWatchlist,
    // Content selection only. The original runtime independently checks its
    // current authority and policy at admission and every transport attempt.
    authorization:{authorized:true,allowHoldings:true,allowWatchlist:true}
  }).matches===true;
  const included=researchOnly?['research']:plan.key==='evening'?['research','market','sector']:
    plan.key==='close'?['market','sector','research','portfolio']:['market','sector','portfolio','research'];
  const cards=center.cards.filter(card=>included.includes(card.id)&&card.ready);
  let entries=cards.flatMap(card=>center.detailEntries[card.id]);
  if(week){
    entries=entries.filter(entry=>entry.sourceRefs.every(ref=>ref.tradeDate>=week.from&&ref.tradeDate<=week.to));
    const archived=week.entries.filter(entry=>typeof entry?.line==='string'&&entry.line.length<=480&&
      Object.hasOwn(CENTERS,entry.center)&&['summary','research'].includes(entry.kind)&&
      Array.isArray(entry.contentCategories)&&entry.contentCategories.length>0&&
      entry.contentCategories.length<=ASSISTANT_CATEGORIES.length&&new Set(entry.contentCategories).size===entry.contentCategories.length&&
      entry.contentCategories.every(category=>ASSISTANT_CATEGORIES.includes(category))&&
      Array.isArray(entry.codes)&&entry.codes.length<=1000&&entry.codes.every(code=>/^\d{6}$/.test(code))&&
      Array.isArray(entry.sectors)&&entry.sectors.length<=1000&&entry.sectors.every(name=>typeof name==='string'&&name.trim())&&
      Array.isArray(entry.sourceRefs)&&entry.sourceRefs.length>0&&entry.sourceRefs.length<=4&&
      entry.sourceRefs.every(ref=>sourceReference(ref,now,{kind:'research'}).ref));
    entries.push(...archived.map(entry=>({...entry,weeklyArchive:true})));
  }
  if(plan.key==='auction'&&!researchOnly&&center.auctionSource) {
    entries.unshift(...center.details.auction.map(line=>({line,center:'market',kind:'summary',sourceRefs:[center.auctionSource],codes:[],sectors:[]})));
  }
  if(preferences)entries=entries.filter(selectedEntry);
  // Summary-only content never promotes ordinary, low-confidence or stale
  // candidates into an investment opportunity. Individual senders retain their rules.
  const selected=!researchOnly&&center.session.continuous&&(!preferences||
    assistantOriginalHorizonPreference(preferences,'continuous-stock-observation').matches)
    ?center.candidates.filter(item=>item.view.opportunity.level<=2&&(!preferences||assistantSubscription(preferences,{
      center:'stock',kind:'opportunity',codes:[item.view.identity.code],
      sectors:[...new Set(item.raws.flatMap(row=>[row.sector,row.industry,...(Array.isArray(row.sectors)?row.sectors:[])])
        .filter(value=>typeof value==='string'&&value.trim()))],
      opportunityLevel:item.view.opportunity.level,contentCategories:['stock'],
      holdings:input.subscriptionHoldings,watchlist:input.subscriptionWatchlist,
      authorization:{authorized:true,allowHoldings:true,allowWatchlist:true}
    }).matches)) :[];
  const narrowed=preferences?.researchFocus?assistantResearchFocus(preferences,selected.map(item=>item.view)):null;
  const accepted=narrowed?new Set(narrowed.selected):null;
  const selectedForReport=accepted?selected.filter(item=>accepted.has(item.view)):selected;
  const stocks=selectedForReport.flatMap(item=>item.raws);
  const stockRefs=selectedForReport.flatMap(item=>item.sourceRefs);
  let message,sourceRefs,sourceAt,historical,contentCategories,weeklyEvidenceUsed=false,settled=false;
  // Whole basis lines retain their original metadata. Removing omitted entries
  // is monotonic; no omitted headline may lend its codes or evidence hash to a
  // different visible report. A failed scope reconciliation stays unavailable.
  for(let pass=0;pass<3;pass++) {
    sourceRefs=[...new Set([...entries.flatMap(entry=>entry.sourceRefs),...stockRefs])];
    if(!sourceRefs.length||!entries.length&&!stocks.length)return rejected('NO_VERIFIABLE_SOURCE_SNAPSHOT');
    const sources=[...new Set(sourceRefs.map(ref=>ref.source))];sourceAt=Math.min(...sourceRefs.map(ref=>ref.sourceAt));
    historical=researchOnly||!center.session.continuous||sourceRefs.some(ref=>ref.tradeDate!==center.day||ref.kind!=='news'&&now-ref.sourceAt>15000);
    contentCategories=[...new Set([...entries.flatMap(entryCategories),...stockRefs.map(ref=>ref.kind)])];
    const onlyNews=contentCategories.length===1&&contentCategories[0]==='news';
    const hasMarketObservation=contentCategories.some(category=>['market','sector','stock'].includes(category));
    const reportCenter=onlyNews?'research':contentCategories.includes('market')?'market':
      contentCategories.includes('sector')?'sector':contentCategories.includes('portfolio')?'portfolio':
        contentCategories.includes('stock')?'stock':'research';
    const scope=onlyNews?'仅整理已发布新闻，市场状态和参与条件仍待核实。':
      !hasMarketObservation?'仅整理已有研究或账户风险资料，市场状态和参与条件仍待核实。':
      historical?'按原始日期整理观察资料，当前参与条件等待重新核实。':'汇总现有市场、板块及账户观察。';
    weeklyEvidenceUsed=weekly&&entries.some(entry=>entry.weeklyArchive===true);
    // If all archive prose was excluded by scope or the message budget, its
    // calendar/plan presentation must also disappear. Pure-news fallback has
    // no hidden dependency on an unrelated private archive snapshot.
    const weekView=weekly?assistantWeeklyPresentation(date(plan.day),weeklyEvidenceUsed?input.weekly:null):null;
    message=buildAssistantMessage({center:reportCenter,kind:onlyNews?'news':reportCenter==='research'?'research':'summary',eventId,
      reportTitle:weekView?.title||TITLES[plan.key],judgedAt:now,source:sources.join(' / '),sourceAt,
      conclusion:weekView?weekView.conclusion:TITLES[plan.key]+' · '+center.day+'。'+scope,basis:entries.map(entry=>entry.line),
      conditions:weekView?.conditions||['以原策略条件和独立风险裁决为准；缺少证据时保持观察。'],
      risks:weekView?.risks||['旧报价及非连续竞价资料不能形成当前参与建议。','未成熟样本不计算胜率，新闻分类不构成已核实的价格影响。'],stocks,
      candidateScope:displayedCandidateScope(center.candidateScope,stocks)
    },{now});
    const visible=new Set(message.renderedSections.basis.split('\n'));
    const retained=entries.filter(entry=>visible.has(basisLine(entry.line)));
    if(retained.length===entries.length){settled=true;break;}
    entries=retained;
  }
  if(!settled)return rejected('MESSAGE_SCOPE_UNRESOLVED');
  const codes=[...new Set([...stocks.map(row=>row.code),...entries.flatMap(entry=>entry.codes)])];
  const sectors=[...new Set(entries.flatMap(entry=>entry.sectors))];
  const visibleNews=entries.filter(entry=>entry.news);
  const newsEvidenceIds=visibleNews.every(entry=>entry.newsEvidenceId)
    ?[...new Set(visibleNews.map(entry=>entry.newsEvidenceId))]:[];
  const originalSourceEvidence=[...new Map(entries.filter(entry=>entry.originalSourceEvidence)
    .map(entry=>[entry.originalSourceEvidence.fingerprint,entry.originalSourceEvidence])).values()];
  const event={center:message.center,kind:message.kind,codes,sectors,newsEvidenceIds,
    eventId:message.eventId,judgedAt:now,sourceAt,sourceRefs,contentCategories,
    dataQualityStatus:historical?'historical':'documented',privacy:'private',
    researchOnly,weeklyEvidenceUsed,...(originalSourceEvidence.length?{originalSourcesUsed:true,originalSourceEvidence}:{}),
    authorizesDelivery:false,canTrade:false};
  return {ready:true,text:message.text,event,message,authorizesDelivery:false,canTrade:false};
}

module.exports={buildAssistantCenter,buildAssistantScheduledReport};
