import {receiptOk} from './muse-wiring-state.mjs';
import {dailyCandleChart} from './daily-candle-chart.mjs';
const routes=new Map([['/api/v6/matches','matches'],['/api/quant-picks','quant'],['/api/strategy/dashboard','scores']]);
const safe=v=>v?.historicalOnly===true&&v.canTrade===false&&v.canNotify===false&&v.liveCertified===false&&v.decisionUsable===false;
const closed=state=>{
 const clock=state?.marketClock,until=clock?.nextOpenAt;
 return state?.trading!==true&&clock?.trading===false&&(until==null||Number.isSafeInteger(until)&&Date.now()<until);
};
// Paired and relay views are archive-only, including field diagnostics.
export function retainedReviewUrl(day,view){
 if(!['paired','relay'].includes(view)||typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||
    !Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day)throw Error('复盘日期或视图不合法');
 return '/api/close-review-evidence?view='+view+'&retained=1&date='+day;
}
// Distribution and research share the archive checks. No strategy authority
// is implied by a complete daily roster or by a partial set of observations.
export function verifiedArchiveBreadth(state,day,now=Date.now()){
 const local=state.localCloseBreadth;
 return local?.kind==='local-close-breadth'&&local.day===day&&[local.quoteAt,local.knownAt].every(Number.isSafeInteger)&&
  local.canTrade===false&&local.canNotify===false&&local.fullMarketVerified===false&&
  [local.adv,local.dec,local.flat,local.observed,local.total].every(n=>Number.isSafeInteger(n)&&n>=0)&&
  local.adv+local.dec+local.flat===local.observed&&local.observed>0&&local.observed<=local.total&&
  local.quoteAt>=Date.parse(day+'T15:00:00+08:00')&&local.quoteAt<Date.parse(day+'T15:00:00+08:00')+9*3600000&&
  local.knownAt>=local.quoteAt&&local.knownAt<=now?local:null;
}
export function researchBreadthScope(state){
 const day=state?.closeSession?.day;
 if(!closed(state)||state.trading===true||state.closeSession?.archiveOnlyRead!==true||
    state.sessionRole!=='edit'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return null;
 const close=verifiedArchiveBreadth(state,day);
 if(!close||!close.source||!close.scope)return null;
 const scan=matchedCloseMarket(state);
 if(state.closeScan&&!scan||state.closeInputGap&&!matchedMarket(state,close,state.closeInputGap))return null;
 const snapshotId=scan?.snapshotId??null;
 return {close,snapshotId,key:JSON.stringify([day,snapshotId,close.source,close.scope,
  close.quoteAt,close.knownAt,close.total,close.observed,close.adv,close.dec,close.flat])};
}
export function matchedCloseMarket(state, market=state?.localCloseBreadth){
 return matchedMarket(state,market,state?.closeScan);
}
function matchedMarket(state,market,meta){
 const m=meta?.market;
 return safe(meta)&&m&&market?.kind==='local-close-breadth'&&closed(state)&&
   market.canTrade===false&&market.canNotify===false&&m.day===meta.day&&
   ['day','source','quoteAt','knownAt','observed','total','adv','dec','flat'].every(key=>m[key]===market[key])&&
   [market.quoteAt,market.knownAt,meta.knownAt].every(Number.isSafeInteger)&&
   market.quoteAt>=Date.parse(meta.day+'T15:00:00+08:00')&&market.quoteAt<Date.parse(meta.day+'T24:00:00+08:00')&&
   market.quoteAt<=market.knownAt&&market.knownAt<=meta.knownAt&&meta.knownAt<=Date.now()&&
   market.observed===meta.counts?.observed&&market.total===meta.counts?.roster&&
   market.adv+market.dec+market.flat===market.observed?meta:null;
}
export function closeUrl(path,state,date,cursor=''){
 const meta=state?.closeScan;
 if(!routes.has(path)||!safe(meta)||meta.day!==date||!closed(state)||
    state.localCloseBreadth?.day!==date||meta.market&&!matchedCloseMarket(state)||!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
 return path+'?scope=close&day='+date+'&limit=50'+(cursor?'&cursor='+encodeURIComponent(cursor):'');
}
// Use the same count contract on isolated receipts and accumulated pages.
// A row can contribute at most one hit to each of the six conditions.
export function checkRuleWindow(page,items){
 const counts=[0,0,0,0,0,0],codes=new Set();
 for(const row of items){
  if(typeof row?.code!=='string'||!/^\d{6}$/.test(row.code)||codes.has(row.code)||
     !Array.isArray(row.hit)||!row.hit.length)throw Error('证券重复或缺少命中记录');
  codes.add(row.code);
  const ids=new Set();
  for(const h of row.hit){
   if(typeof h?.id!=='string'||!/^[1-6]$/.test(h.id)||ids.has(h.id)||typeof h.text!=='string'||!h.text.trim())
    throw Error('条件重复或缺少原始命中依据');
   ids.add(h.id);counts[Number(h.id)-1]++;
  }
 }
 const remaining=page.totalStocks-items.length,hits=counts.reduce((a,b)=>a+b,0);
 if(!Number.isSafeInteger(page.totalSignals)||remaining<0||page.totalSignals<hits+remaining||page.totalSignals>hits+6*remaining)
  throw Error('总信号数与逐股命中数不符');
 if(page.source!=='dated-close-scan')return;
 const rules=page.scan.ruleCoverage;
 if(!Array.isArray(rules)||rules.length!==6||rules.some((r,i)=>r.id!==i+1||
   ![r.hits,r.misses,r.unknown].every(n=>Number.isSafeInteger(n)&&n>=0)||
   r.hits+r.misses+r.unknown!==page.totalScanned||r.hits<counts[i]||r.hits>counts[i]+remaining)||
   page.totalSignals!==rules.reduce((n,r)=>n+r.hits,0))throw Error('历史信号条数与逐条件命中不符');
}
export function quantResearchClock(p,now=Date.now()){
  const c=p?.scanCoverage,until=c?.baseResearchUntil;
  if(!c||until==null&&c.quoteUse!=='base-research-only')return null;
  if(c.quoteUse!=='base-research-only'||c.canNotify!==false||c.canTrade!==false||
     ![c.stockSnapshotAt,p.asOf,until,now].every(t=>Number.isSafeInteger(t)&&t>0&&t<8e15)||
     c.stockSnapshotAt>p.asOf||p.asOf>now||until<p.asOf||until>c.stockSnapshotAt+600000||
     !/^[a-f0-9]{64}$/.test(c.stockSnapshotVersion))return {state:'unknown',text:'基础研究时效待核验，仅供历史核对'};
  return now>until?{state:'expired',text:'本批基础研究已到期，仅供历史核对'}:
    {state:'research',deadline:until+1,text:'本批仅供基础研究，不可用于即时确认'};
}
// FD176/179. The hit list, evaluated population and received input rows
// describe different stages. Check a supplied receipt against the same stock
// publication; a partially evaluated batch can still report positive hits.
export function alignedQuantScope(p){
 const c=p?.scanCoverage,match=p?.scope==='quant-picks-six-rules',n=match?p.totalStocks:p?.count;
 const natural=v=>Number.isSafeInteger(v)&&v>=0;
 if(!reconciledQuantStages(c)||!natural(n)||n>c.evaluated||c.evaluated!==p.totalScanned||
   !['available','not-evaluated'].includes(c.rule5)||typeof p.completeForScope!=='boolean'||
   p.completeForScope!==c.completeForScope||c.fullMarketCertified===true||
   p.boardFallback||p.completeForBoard===false||p.stockSnapshotAt!=null&&p.stockSnapshotAt!==c.stockSnapshotAt||
   p.stockSnapshotVersion!=null&&p.stockSnapshotVersion!==c.stockSnapshotVersion||
   c.reportedHits!==undefined&&c.reportedHits!==n||
   [p.total,p.totalStocks,p.count].some(v=>v!=null&&v!==n)||
   [p,c].some(v=>v.pending||v.retracted||v.withdrawn||v.revoked||v.invalidated||v.sourceConflict||v.conflict||
    v.zeroHitsVerified===true&&(n!==0||!p.completeForScope)))return false;
 if(c.invalidBatchClock!=null&&(!natural(c.invalidBatchClock)||c.invalidBatchClock>c.invalidQuote)||
   c.diskHistory!=null&&(!natural(c.diskHistory)||c.diskHistory>c.evaluated))return false;
 if(c.rosterHash!=null||c.expectedListed!=null||c.listedWithoutSource!=null||c.outsideListing!=null||c.excludedOutsideListing){
  if(!/^[a-f0-9]{64}$/.test(c.rosterHash)||![c.expectedListed,c.listedWithoutSource,c.outsideListing].every(natural)||
    !c.expectedListed||c.listedWithoutSource>c.expectedListed||
    c.expectedListed-c.listedWithoutSource+c.outsideListing!==c.receivedRows-c.invalidIdentifiers-c.duplicateRows||
    c.excludedOutsideListing>0&&c.excludedOutsideListing!==c.outsideListing)return false;
 }
 if(p.completeForScope&&(!c.evaluated||!p.snapshotDay||!completeQuantInputs(c)))return false;
 if(p.snapshotDay!=null){
  const day=String(p.snapshotDay).replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
  const sameDay=t=>Number.isSafeInteger(t)&&t>0&&t<8e15&&new Date(t+28800000).toISOString().slice(0,10)===day;
  if(!sameDay(c.stockSnapshotAt)||!sameDay(p.asOf)||c.stockSnapshotAt>p.asOf)return false;
 }
 return true;
}
export function matchScopeText(p){
  const c=p.scanCoverage;
  const archive=({'saved':'已保存','restored':'重启后已核对原档','restored-legacy':'旧档恢复，未带校验摘要',
    'save-failed':'保存失败，仅本次内存可读','memory-only':'未保存，仅本次内存可读'})[p.archiveStatus];
  const suffix=typeof archive==='string'?' · '+archive:'';
  if(!c)return '未取得扫描分母'+suffix;
  // An unavailable result can still explain exactly why no rows were
  // assessed. This diagnostic never supplies a hit count.
  const diagnostic=receiptOk(p)===false&&p.status==='unavailable'&&p.count==null&&p.totalScanned===0&&
   p.completeForScope===false&&c.completeForScope===false&&c.evaluated===0&&reconciledQuantStages(c);
  if(!diagnostic&&!alignedQuantScope(p))return '扫描分母或批次有冲突，扫描范围待核验'+suffix;
  return '收到 '+c.receivedRows+' 行，已评估 '+c.evaluated+' 只'+
    (p.completeForScope===true?'，本批输入齐全':
      p.completeForScope===false&&c.completeForScope===false?'，扫描范围未齐':'，扫描范围待核验')+
    (c.rule5==='not-evaluated'?'，条件5未参与判定':'')+suffix;
}
export function reconciledQuantStages(c){
  const stages=['invalidIdentifiers','duplicateRows','ambiguousSymbols','invalidQuote','outsideBoard',
      'excludedByPolicy','missingHistory','invalidHistory','evaluated','excludedOutsideListing'];
  return c?.scope==='received-stock-rows'&&Number.isSafeInteger(c.receivedRows)&&
    stages.every(k=>Number.isSafeInteger(c[k])&&c[k]>=0)&&
    stages.reduce((n,k)=>n+c[k],0)===c.receivedRows;
}
export function completeQuantInputs(c){
  return c?.rule5==='available'&&/^[a-f0-9]{64}$/.test(c.stockSnapshotVersion)&&
    ['invalidIdentifiers','duplicateRows','ambiguousSymbols','invalidQuote','missingHistory','invalidHistory',
     'missingPct','missingTurnover','missingQuoteTime','missingQuoteSource','shortHistory','missingTurnoverRank',
     'missingProfitRatio','missingTurnoverRatio','missingFloatCap','missingSector','missingVolumeHistory',
     'missingLimitHistory','missingReceiptTime'].every(k=>c[k]===0);
}
export function liveMatchPageIssue(p){
  const invalid = (field, issue) => ({ field, issue, state: 'invalid' });
  const missing = (field, issue) => ({ field, issue, state: 'undetermined' });
  if (p.scope !== 'quant-picks-six-rules' || p.source !== 'quant-picks-scan'
      || p.liveCertified !== false)
    return invalid('liveCertified', '六条件来源、范围或实时标记不符');
  const { totalScanned, totalStocks, totalSignals, offset, limit, items, hasMore, nextCursor } = p;
  for (const k of ['totalScanned', 'totalStocks', 'totalSignals', 'offset', 'limit']) {
    if (p[k] == null) return missing(k, '缺少 ' + k);
    if (!Number.isSafeInteger(p[k]) || p[k] < 0) return invalid(k, k + ' 须为非负整数');
  }
  if (totalStocks > 8000 || totalStocks > totalScanned || (p.scanCoverage && p.scanCoverage.evaluated !== totalScanned))
    return invalid('totalScanned', '命中股票超过已扫描股票或与扫描回执不符');
  if (!Array.isArray(items) || limit < 1 || limit > 100 || offset > totalStocks ||
      (offset > 0 && offset === totalStocks) ||
      items.length !== Math.min(limit, totalStocks - offset) ||
      hasMore !== (offset + items.length < totalStocks) ||
      (hasMore ? typeof nextCursor !== 'string' || !nextCursor.trim() : nextCursor !== null))
    return invalid('hasMore', '本页偏移、行数或翻页凭证与命中股数不符');
  if(items.some(row=>!Array.isArray(row?.hit)||!row.hit.length))
    return missing('totalSignals','缺少逐股命中依据');
  try{checkRuleWindow(p,items);}
  catch(error){return invalid('totalSignals',error.message);}
  const c=p.scanCoverage;
  if(p.matchListComplete!==true)return invalid('matchListComplete','未确认命中列表已生成');
  if(c&&(!alignedQuantScope(p)||p.coverage?.rule5!==c.rule5))
    return invalid('scanCoverage','扫描分母、各阶段或条件5回执不符');
  if(p.completeForScope===true&&(!p.snapshotDay||!totalScanned||!completeQuantInputs(c)))
    return invalid('completeForScope','六条件输入或原始快照依据不全');
  if (typeof p.completeForScope !== 'boolean' || (p.scanCoverage &&
      p.scanCoverage.completeForScope !== p.completeForScope))
    return invalid('completeForScope', '扫描范围与回执不符');
  if (typeof p.snapshotId !== 'string' || !/^[a-f0-9]{24}$/.test(p.snapshotId))
    return invalid('snapshotId', '快照编号与原生产者格式不符');
  if(p.snapshotDay!=null&&p.scanCoverage){
    const day=p.snapshotDay,at=p.scanCoverage.stockSnapshotAt;
    const sameDay=n=>Number.isSafeInteger(n)&&n>0&&n<8e15&&new Date(n+28800000).toISOString().slice(0,10)===day;
    if(!sameDay(at)||!sameDay(p.asOf)||at>p.asOf||items.some(r=>!sameDay(r.quoteAt)||!sameDay(r.receivedAt)||
       r.quoteAt>r.receivedAt||r.receivedAt>at||typeof r.quoteSource!=='string'||!r.quoteSource.trim()))
      return invalid('completeForScope','原始报价、接收、快照时点或来源冲突');
  }
  if (hasMore && nextCursor !== btoa(p.snapshotId + ':' + (offset + items.length)).replace(/=+$/, ''))
    return invalid('nextCursor', '游标与本快照或分页位置不符');
  return null;
}
function boundRules(x,meta,ranked){
 const e=x.ruleEvidence;
 if(x.turnoverEvidence!=null||x.marketRankRange!=null){
  const range=x.marketRankRange,n=meta.counts.marketTurnoverInputs;
  if(x.turnoverEvidence?.code!==x.code||!Number.isFinite(x.turnoverEvidence.mean)||
     !Number.isSafeInteger(n)||n>meta.counts.observed||!Array.isArray(range)||range.length!==2||
     !Number.isSafeInteger(range[0])||range[0]<1||range[0]>n||
     range[1]!==range[0]+meta.counts.roster-n)return false;
 }
 if(meta.ruleEvidenceVersion==null)return e==null;
 // Ranked rows intentionally have a separate scoreStock result.
 if(!ranked&&x.score!==x.rawScore)return false;
 if(meta.ruleEvidenceVersion!==1||e?.snapshotId!==meta.snapshotId||e.code!==x.code||e.quoteRecordId!==x.quoteRecordId||
   typeof e.risk!=='string'||!e.risk.trim()||typeof e.chip!=='boolean'||typeof e.volume!=='boolean'||
   !Number.isFinite(e.adjustment)||e.adjustment!==x.adjustment||!Number.isFinite(e.cap)||e.cap<=0||
   !Number.isFinite(e.previousVolume)||e.previousVolume<0||e.volume5!==null&&!(Number.isFinite(e.volume5)&&e.volume5>0)||
   !Array.isArray(e.reasons)||e.reasons.length!==6)return false;
 return e.reasons.every((r,i)=>{
  if(r?.id!==i+1||typeof r.reason!=='string'||!r.reason.trim())return false;
  const hit=x.hit.find(h=>Number(h.id)===r.id);
  return hit?r.state==='hit'&&r.reason===hit.text:r.state===(x.unknown.includes(r.id)?'unknown':'miss');
 });
}
export function validClosePrices(x){
 const rows=x?.priceHistory;
 return x?.historySource==='tx'&&x.historyBasis==='qfq'&&x.priceBasis==='unadjusted'&&
   Array.isArray(rows)&&rows.length>=21&&rows.length===Math.min(24,x.barCount)&&
   rows.at(-1)?.date===x.tradeDate&&rows.at(-1).close===x.price&&
   rows.every((r,i)=>/^\d{4}-\d{2}-\d{2}$/.test(r?.date)&&
    Number.isFinite(Date.parse(r.date))&&new Date(r.date).toISOString().slice(0,10)===r.date&&
    (!i||r.date>rows[i-1].date)&&[r.open,r.high,r.low,r.close].every(n=>Number.isFinite(n)&&n>0)&&
    r.high>=Math.max(r.open,r.close)&&r.low<=Math.min(r.open,r.close));
}
export function checkedPage(path,meta,p,offset=0){
 const kind=routes.get(path),ranked=kind==='scores',c=meta.counts,total=ranked?c.scored:c.matched;
 const end=Math.min(offset+50,total),cursor=end<total?kind+'-'+meta.snapshotId+'-'+end:null;
 if(!kind||p?.kind!==kind||!safe(meta)||!safe(p)||!safe(p.scan)||p.ok!==true||p.source!=='dated-close-scan'||
    p.scope!==(ranked?'prescreen-score-stock':'close-quant-six-rules')||
    [meta,p,p.scan].some(v=>v.completeForScope!==false||v.fullMarketVerified!==false)||
    p.scan.knownAt!==meta.knownAt||p.snapshotId!==meta.snapshotId||p.scan.snapshotId!==meta.snapshotId||
    (meta.market&&Object.keys(meta.market).some(key=>p.scan.market?.[key]!==meta.market[key]))||
    p.scan.day!==meta.day||p.snapshotDay!==(kind==='quant'?meta.day.replaceAll('-',''):meta.day)||
    p.asOf!==meta.knownAt||!Number.isSafeInteger(p.asOf)||p.asOf>Date.now()||
    Object.entries(c).some(([k,n])=>!Number.isSafeInteger(n)||n<0||p.scan.counts?.[k]!==n)||
    c.roster!==c.observed+c.unobserved||c.observed!==c.evaluated+c.missingCapital+c.invalidHistory+c.excludedByPolicy+c.outsideBoard+c.missingHistory||
    c.scored>c.prescreened||total>c.evaluated||p.totalScanned!==c.evaluated||p.totalStocks!==total||
    p.offset!==offset||p.limit!==50||p.hasMore!==(end<total)||p.nextCursor!==cursor||
    !Array.isArray(p.items)||p.items.length!==end-offset||new Set(p.items.map(x=>x.code)).size!==p.items.length||
    p.items.some((x,i)=>!safe(x)||!/^\d{6}$/.test(x.code)||x.tradeDate!==meta.day||x.historyThrough!==meta.day||
     ![x.receivedAt,x.historyReceivedAt].every(t=>Number.isSafeInteger(t)&&t<=p.asOf&&t>=Date.parse(meta.day+'T15:00:00+08:00'))||
     (meta.market&&(!/^[a-f0-9]{64}$/.test(x.quoteRecordId)||x.quoteSource!=='tencent'||
       !Number.isSafeInteger(x.quoteAt)||x.quoteAt<Date.parse(meta.day+'T15:00:00+08:00')||
       x.quoteAt>meta.market.quoteAt||x.quoteAt>x.receivedAt))||
     !Number.isFinite(x.score)||!Array.isArray(x.unknown)||!Array.isArray(x.indicators)||
     (ranked?x.rank!==offset+i+1||!(x.basis?.avail>0):!x.hit?.length)||
     new Set(x.unknown).size!==x.unknown.length||x.unknown.some(id=>!Number.isInteger(id)||id<1||id>6)||
     !Array.isArray(x.hit)||new Set(x.hit.map(h=>Number(h.id))).size!==x.hit.length||
     x.hit.some(h=>!(/^[1-6]$/.test(h.id)&&h.text)||x.unknown.includes(Number(h.id)))))
  throw Error('收盘扫描证据或分页不一致');
 if(p.scan.ruleEvidenceVersion!==meta.ruleEvidenceVersion||p.items.some(x=>!boundRules(x,meta,ranked)))
  throw Object.assign(Error('量化判据与证券、报价或批次不符'),{code:'CLOSE_RULE_EVIDENCE'});
 if(!ranked){
  checkRuleWindow(p,p.items);
  if(!Array.isArray(meta.ruleCoverage)||meta.ruleCoverage.length!==6||
    meta.ruleCoverage.some((r,i)=>['id','hits','misses','unknown'].some(k=>r[k]!==p.scan.ruleCoverage[i][k])))
   throw Error('扫描条件统计已变化');
 }
 return p;
}
export function scanOmissionFacts(state){
 const meta=matchedCloseMarket(state),r=state?.localCloseBreadth?.omissionReview;
 if(!meta||!meta.counts.unobserved)return '';
 const unknown='名册中未纳入有量样本 '+meta.counts.unobserved+' 只，原因待核验。';
 const labels={'no-volume':'缺有效成交量','wrong-day-or-clock':'交易日或时点不符',
  'invalid-or-incomparable':'原行情不可比','no-quote':'缺报价'};
 if(r?.scope!=='close-omissions-only'||r.day!==meta.day||r.canTrade!==false||r.canNotify!==false||
    !Number.isSafeInteger(r.knownAt)||r.knownAt<Date.parse(meta.day+'T15:00:00+08:00')||r.knownAt>Date.now()||
    r.total!==meta.counts.unobserved||r.total!==meta.market.total-meta.market.observed||
    !r.reasons||typeof r.reasons!=='object'||Array.isArray(r.reasons))return unknown;
 const entries=Object.entries(r.reasons);
 if(!entries.every(([k,n])=>Object.hasOwn(labels,k)&&Number.isSafeInteger(n)&&n>0)||
    entries.reduce((sum,[,n])=>sum+n,0)!==r.total)return unknown;
 return '名册中未纳入有量样本 '+r.total+' 只 · '+entries.map(([k,n])=>labels[k]+' '+n+' 只').join(' · ')+
   '。原因核对截至北京时间 '+new Date(r.knownAt+28800000).toISOString().slice(0,19).replace('T',' ')+
   '，仅供事后核对，不参与评分。补齐同日可比行情后再复核。';
}
export function scanFacts(meta){
 const c=meta.counts;
 return meta.day+' 收盘复算 · 行情 '+c.observed+'/'+c.roster+' · 日线通过 '+c.evaluated+' · 缺失 '+c.missingHistory+' · 不符 '+c.invalidHistory+
  ' · 按原规则排除 '+c.excludedByPolicy+' · 板块范围外 '+c.outsideBoard+' · 缺流通市值 '+c.missingCapital+
  ' · 全市场两日换手输入 '+c.marketTurnoverInputs+'/'+c.roster+' · 预筛换手输入 '+c.turnoverInputs+'/'+c.prescreened+
  ' · '+(c.matched?'已知命中 '+c.matched:'尚无已核实命中')+' · 预筛中已评分 '+c.scored+'/'+c.prescreened+' · 只读，未完成全市场认证';
}
function element(tag,text){
 const node=document.createElement(tag);node.textContent=text;return node;
}
export function closeGapFacts(state,path){
 const gap=state?.closeInputGap,c=gap?.counts;
 if(!routes.has(path)||state?.closeScan||gap?.kind!=='close-input-gap'||!matchedMarket(state,state.localCloseBreadth,gap)||
    gap.completeForScope!==false||gap.fullMarketVerified!==false||gap.snapshotId||gap.items||gap.candidates||
    !c||c.evaluated!==0||!c.observed||c.matched!=null||c.scored!=null||
    !['roster','observed','unobserved','outsideBoard','excludedByPolicy','missingCapital','missingHistory','invalidHistory']
      .every(k=>Number.isSafeInteger(c[k])&&c[k]>=0)||
    c.roster!==c.observed+c.unobserved||
    c.observed!==c.outsideBoard+c.excludedByPolicy+c.missingCapital+c.missingHistory+c.invalidHistory)return null;
 return gap.day+' 盘后复算未判定 · 行情 '+c.observed+'/'+c.roster+' · 未观测 '+c.unobserved+
  ' · 范围外 '+c.outsideBoard+' · 规则排除 '+c.excludedByPolicy+' · 缺市值 '+c.missingCapital+
  ' · 缺日线 '+c.missingHistory+' · 日线不符 '+c.invalidHistory+' · 无可判定样本，未发布命中或评分';
}
function showGap(root,text){
 const note=element('p',text);
 note.dataset.closeInputGap='';
 note.setAttribute('role','status');
 root.append(note);
}
// Only display a matched state/page pair. A missing breakdown must not hide valid hits.
export function declineLines(meta,page){
 const d=meta.downside,n=meta.counts.evaluated,m=meta.market;
 const inRange=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
 if(!d||!m||!inRange(n,m.observed)||!n||!inRange(m.dec,m.observed)||
    !inRange(d.declines,n)||!inRange(m.dec-d.declines,m.observed-n)||
    !Array.isArray(d.rules)||d.rules.length!==6||page.snapshotId!==meta.snapshotId||
    JSON.stringify(page.scan?.downside)!==JSON.stringify(d))return null;
 const ratio=(k,total)=>total?k+'/'+total+'（'+(100*k/total).toFixed(1)+'%）':'无样本';
 const lines=['有效报价 '+ratio(m.dec,m.observed)+' · 参与复算 '+ratio(d.declines,n)];
 for(const [i,r] of d.rules.entries()){
  const c=meta.ruleCoverage[i];
  if(!r||!c||c.id!==i+1||!['hits','misses','unknown'].every(k=>inRange(c[k],n)&&inRange(r[k],c[k]))||
     c.hits+c.misses+c.unknown!==n||r.hits+r.misses+r.unknown!==d.declines)return null;
  lines.push('条件 '+c.id+' · 命中 '+ratio(r.hits,c.hits)+' · 未命中 '+ratio(r.misses,c.misses)+' · 未判定 '+ratio(r.unknown,c.unknown));
 }
 return lines;
}
export function mountScan(root,state,path,read,select,restore=null,signal=null){
 const meta=state?.closeScan;
 const gap=closeGapFacts(state,path);
 if(gap)return showGap(root,gap);
 if(!closeUrl(path,state,meta?.day))return;
 const panel=element('section',''),list=element('div',''),more=element('button',''),status=element('p','');
 const ranked=routes.get(path)==='scores',seen=new Set();
 panel.dataset.closeScan=routes.get(path);
 panel.style.cssText='grid-column:1/-1;min-width:0;overflow-wrap:anywhere';
 list.style.cssText='max-height:24rem;overflow:auto';
 more.type='button';status.setAttribute('role','status');
 panel.append(element('h3',ranked?'候选池独立综合评分':'六条件历史命中'),element('p',scanFacts(meta)),
   element('p','收盘批次 '+meta.snapshotId),
   element('p',meta.ruleCoverage.map(r=>'条件 '+r.id+' 命中 '+r.hits+'，未知 '+r.unknown).join(' · ')),list,status,more);
 if(!ranked&&Array.isArray(meta.shortHistories)&&meta.shortHistories.length){
  const short=meta.shortHistories.filter(r=>/^\d{6}$/.test(r.code)&&Number.isSafeInteger(r.bars)&&r.bars>=5&&r.bars<21);
  if(short.length)panel.insertBefore(element('p','未满足 21 根日线，未进入六条件复算 · '+
    short.map(r=>r.code+' '+r.bars+' 根').join('、')),list);
 }
 const conflicts=Array.isArray(meta.turnoverConflicts)?meta.turnoverConflicts.filter(r=>!ranked||r.prescreened):[];
 if(conflicts?.length && conflicts.length<=meta.counts.invalidHistory && conflicts.every(r=>
    /^\d{6}$/.test(r.code)&&[r.quoteTurnover,r.historyTurnover].every(Number.isFinite))){
  const toggle=element('button','查看换手冲突（'+conflicts.length+'）'),detail=element('div','');
  toggle.type='button';detail.hidden=true;
  toggle.setAttribute('aria-expanded','false');
  toggle.onclick=()=>{detail.hidden=!detail.hidden;toggle.setAttribute('aria-expanded',String(!detail.hidden));};
  detail.append(element('p','交易日 '+meta.day+' · 下列证券未纳入命中及综合评分，最多展示 50 只'));
  for(const r of conflicts)detail.append(element('p',r.code+' · 腾讯 '+r.quoteTurnover+'% · 同花顺 '+r.historyTurnover+'%'));
  panel.insertBefore(toggle,list);panel.insertBefore(detail,list);
 }
 const checks=meta.turnoverChecks?.filter(r=>!ranked||r.prescreened);
 if(checks?.length&&checks.length<=50&&checks.every(r=>r.source==='sina-hs_a'&&r.tradeDate===meta.day&&
   /^\d{6}$/.test(r.code)&&/^[a-f0-9]{64}$/.test(r.rawHash)&&r.receivedAt<=meta.knownAt&&
   [r.quoteTurnover,r.historyTurnover,r.sinaTurnover].every(Number.isFinite)&&
   (r.selectedSource==='ths'?r.turnover===r.historyTurnover:r.selectedSource==='tencent'&&r.turnover===r.quoteTurnover))){
  const toggle=element('button','查看换手交叉核验（'+checks.length+'）'),detail=element('div','');
  toggle.type='button';detail.hidden=true;toggle.setAttribute('aria-expanded','false');
  toggle.onclick=()=>{detail.hidden=!detail.hidden;toggle.setAttribute('aria-expanded',String(!detail.hidden));};
  detail.append(element('p','新浪名册无交易日期，按同股收盘价、开高低、股数与成交额核对。仅用于盘后复算，保留原始分歧。'));
  for(const r of checks)detail.append(element('p',r.code+' · 腾讯 '+r.quoteTurnover+'% · 同花顺 '+r.historyTurnover+
   '% · 新浪 '+r.sinaTurnover+'% · 采用'+(r.selectedSource==='ths'?'同花顺':'腾讯')+' '+r.turnover+
   '% · 第 '+r.page+' 页 · 摘要 '+r.rawHash));
  panel.insertBefore(toggle,list);panel.insertBefore(detail,list);
 }
 if(meta.counts.unobserved){
  const note=element('p',scanOmissionFacts(state));
  note.dataset.closeOmissions='';
  panel.insertBefore(note,list);
 }
 const leaders=sectorFacts(meta);
 if(leaders)panel.insertBefore(element('p',leaders),list);
 root.append(panel);
 // A saved selection is only a navigation hint. Revalidate every page against
 // the active close batch and never put a reply, price or cursor in history.
 const filter=element('select',''),count=element('span','');
 filter.setAttribute('aria-label','按已核实命中条件筛选');
 for(let i=0;i<=6;i++){
  const option=element('option',i?'条件 '+i+' 命中':'全部已读记录');
  option.value=String(i);filter.append(option);
 }
 const saved=restore?.snapshot===meta.snapshotId&&restore.path===path&&/^\d{6}$/.test(restore.code)&&
  Number.isInteger(restore.loaded)&&restore.loaded>0&&restore.loaded<=Math.max(meta.counts.scored,meta.counts.matched)
  &&/^[0-6]$/.test(restore.filter)?restore:null;
 let returning=saved;
 filter.value=saved?.filter||'0';
 const applyFilter=()=>{
  let visible=0;
  for(const row of list.children){
   row.hidden=filter.value!=='0'&&!row.dataset.conditions.split(',').includes(filter.value);
   if(!row.hidden)visible++;
  }
  count.textContent=' 已读范围内显示 '+visible+' / '+seen.size+' 只';
 };
 filter.onchange=()=>{returning=null;applyFilter();};
 panel.insertBefore(filter,list);panel.insertBefore(count,list);
 let cursor='',loadedHits=[],pending=false,scoreVersion=null;
 // Session state may not refresh while a response or a detail click is pending.
 const active=()=>{
  if(signal?.aborted||panel.parentNode!==root)return false;
  if(state.closeScan?.snapshotId===meta.snapshotId&&closeUrl(path,state,meta.day))return true;
  panel.remove();
  return false;
 };
 async function next(){
  if(!active()||pending||more.hidden)return;
  pending=true;
  more.disabled=true;status.textContent='正在读取收盘证据…';
  try{
   const url=closeUrl(path,state,meta.day,cursor);
   if(!url)throw Error('收盘范围已变化');
   const reply=await read(url);
   if(!active())return;
   const p=checkedPage(path,meta,reply,seen.size);
   if(ranked&&(!/^[0-9a-f]{64}$/.test(p.evidence?.scoreVersion)||
      (scoreVersion&&scoreVersion!==p.evidence.scoreVersion)))throw Error('评分引擎版本已变化');
   const combined=ranked?null:loadedHits.concat(p.items.map(({code,hit})=>({code,hit})));
   if(combined)checkRuleWindow(p,combined);
   const nodes=p.items.map(x=>{
    if(seen.has(x.code))throw Error('重复证券');
    const row=element('details','');
    row.dataset.closeCode=x.code;
    const hit=new Map(x.hit.map(h=>[Number(h.id),h.text]));
    row.dataset.conditions=[...hit.keys()].join(',');
    const judgments=Array.from({length:6},(_,i)=>{
     const id=i+1;
     const proof=x.ruleEvidence?.reasons[i];
     if(proof)return id+' '+({hit:'命中',miss:'未命中',unknown:'待判定'})[proof.state]+
      (proof.state==='miss'&&[2,3,4,6].includes(id)?' · 条件要求 · ':' · ')+proof.reason;
     return id+' '+(hit.has(id)?'命中 · '+hit.get(id):x.unknown.includes(id)?'待判定':'未命中');
    });
    row.append(element('summary',(ranked?x.rank+' · ':'')+x.code+' '+x.name+' · '+(ranked?'综合 ':'命中分 ')+Number(x.score.toFixed(2))+
     (ranked?'（可用权重 '+x.basis.avail+'，缺 '+(x.basis.missing?.join('、')||'无')+'）':'')+' · 收盘 '+x.price+' 元'),
     element('p',x.quoteSource+' '+new Date(x.quoteAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})+' 北京时间'+' · '+x.historySource+' '+x.historyBasis+' '+x.barCount+' 根 · 截至 '+x.historyThrough),
     element('p',judgments.join('；')));
    if(x.ruleEvidence){
     const e=x.ruleEvidence;
     const inputs=element('p','流通市值 '+(e.cap/1e8).toFixed(2)+' 亿元 · 涨幅 '+x.pct+'% · 换手率 '+x.turnover+
       '% · 前日成交量 '+e.previousVolume+' 手 · 前五日有量均值 '+(e.volume5==null?'未知':e.volume5.toFixed(2)+' 手')+
       ' · 六十日均线 '+(x.ma60?.toFixed(2)??'未知')+' · 近三日 / 前三日成交量 '+x.recentVolume+' / '+x.priorVolume+' 手');
     const risk=element('p','量价风险复核 · '+e.risk+' · 六条件命中分调整 '+(e.adjustment>0?'+':'')+e.adjustment+
        ' 分。仅供收盘复核，原始行情、日线或排名依据变更后须重新核对。');
     inputs.dataset.scanInputs=x.code;risk.dataset.scanRisk=x.code;
     row.append(inputs,risk);
    }
    if(x.quoteRecordId)row.append(element('p','原始报价凭证 '+x.quoteRecordId));
    if(!ranked)row.append(element('p','本批命中池，含 '+x.hit.length+' 项已核实条件 · 仅供复盘'));
    if(x.fundEvidence){
     const f=x.fundEvidence;
     if(f.source!=='eastmoney'||f.method!=='vendor-order-size-estimate'||f.day!==meta.day||
        !Number.isFinite(f.mainPct)||!Number.isFinite(f.mainInflowYuan)||!Number.isSafeInteger(f.receivedAt)||
        f.receivedAt>meta.knownAt||!/^[a-f0-9]{64}$/.test(f.rawHash))throw Error('主力资金来源或时点不一致');
     row.append(element('p','东方财富大单与超大单净额 '+f.mainInflowYuan+' 元 · 净占比 '+f.mainPct+'% · 原始摘要 '+f.rawHash));
    }
    if(x.turnoverEvidence)row.append(element('p',x.turnoverEvidence.previousDay+' 换手 '+x.turnoverEvidence.previousTurnover+'% · 当日 '+x.turnover+
      '% · 两日均值 '+x.turnoverEvidence.mean.toFixed(3)+'% · 全市场可能排名 '+x.marketRankRange.join(' 至 ')));
    row.append(element('p','五日均价 '+x.ma5.toFixed(2)+' · 十日 '+x.ma10.toFixed(2)+' · 二十日 '+x.ma20.toFixed(2)+
      ' · 前二十日最高 '+x.high20+' · 成交量 '+(x.reportedVolumeUnit==='shares'?x.reportedVolume+' 股':x.volumeLots+' 手')+' · 换手倍数 '+(x.turnoverRatio??'未知')));
    if(x.volumeCheck)row.append(element('p','同花顺 '+x.volumeCheck.left+' 股 · 腾讯 '+x.reportedVolume+
      (x.reportedVolumeUnit==='shares'?' 股':' 手')+' · 差 '+x.volumeCheck.delta+' 股 · 采用同花顺实报股数'));
    if(x.halfLot)row.append(element('p','同花顺原量 '+x.halfLot.shares+' 股 · 腾讯 '+x.reportedVolume+
      ' 手 · 半手取整差异，成交额按万元取整一致，计算沿用日线手数'));
    if(ranked)row.append(element('p',x.indicators.map(i=>i.label+' '+i.value).join(' · ')+' · 缺项 '+(x.basis.missing?.join('、')||'无')));
    if(x.priceHistory!==undefined){
     if(validClosePrices(x)){
      const chart=element('details','');
      chart.append(element('summary',x.code+' · 近 '+x.priceHistory.length+' 根前复权日 K 线'));
      chart.addEventListener('toggle',()=>{
       if(!chart.open||chart.childElementCount>1||!active())return;
       chart.append(dailyCandleChart(x.priceHistory,{code:x.code}),
        element('p','腾讯日线仅核实价格。日线成交额为估算值，不作实报金额或交易依据。'));
      });
      row.append(chart);
     }else row.append(element('p','日线价格与本批回执不符，暂不展示。'));
    }else if(select){const b=element('button','查看个股');b.type='button';b.onclick=()=>active()&&select(x.code,{snapshot:meta.snapshotId,path,code:x.code,filter:filter.value,loaded:seen.size});row.append(b);}
    return row;
   });
   if(!ranked&&!seen.size&&meta.downside){
    const lines=declineLines(meta,p);
    const detail=element('details','');
    detail.dataset.closeDeclines=meta.snapshotId;
    detail.append(element('summary',meta.day+' · 各组当日下跌占比'));
    for(const line of lines||['分组数据与收盘批次无法核对'])detail.append(element('p',line));
    detail.append(element('small','按当日涨跌幅小于零统计。各条件样本可重叠，不代表后续亏损率或过滤效果。'));
    panel.insertBefore(detail,filter);
   }
   if(ranked&&!scoreVersion){
    scoreVersion=p.evidence.scoreVersion;
    panel.insertBefore(element('p','评分引擎版本 '+scoreVersion+' · 样本 '+p.totalStocks+' 只 · 仅比较综合分，不代表历史胜率。'),list);
   }
   list.append(...nodes);if(combined)loadedHits=combined;p.items.forEach(x=>seen.add(x.code));cursor=p.nextCursor;
   status.textContent=(p.totalStocks?'已读 '+seen.size+'/'+p.totalStocks:
    ranked?'尚无可核实评分':'尚无已核实命中，缺少完整范围回执')+
    (!ranked?' · 本批复算 '+p.totalScanned+' 只 · 已知命中 '+p.totalStocks+' 只 · 条件命中 '+p.totalSignals+' 次':'')+
    ' · 未经实时认证 · '+p.note;
   more.hidden=!p.hasMore;more.textContent='加载更多';
   applyFilter();
   if(returning&&panel.isConnected){
    if(p.hasMore&&nodes.length&&seen.size<returning.loaded){
     queueMicrotask(()=>{if(returning&&panel.isConnected)void next();});
    }else{
     const selected=list.querySelector('[data-close-code="'+returning.code+'"]');
     returning=null;
     if(selected&&!selected.hidden){
      selected.open=true;
      selected.querySelector('summary').focus();
      selected.scrollIntoView({block:'nearest'});
     }
    }
   }
  }catch(error){
   if(!active())return;
   const issue=error?.code==='CLOSE_RULE_EVIDENCE'?'量化判据或风险凭证与本批不符，本页未计入，不能判为零命中。':'';
   status.textContent=issue+(seen.size?'本页读取或核验失败，已保留前 '+seen.size+' 条。请重试本页。':'首页读取或核验失败，请重试。');
   more.textContent='重试';
  }finally{pending=false;if(active())more.disabled=false;}
 }
 more.onclick=next;
 next();
}

export function digestUrl(state){
 const d=state?.closeScan;
 return closeUrl('/api/v6/matches',state,d?.day)?'/api/mobile-digest?scope=close&day='+d.day:null;
}
export function digestFacts(state,p){
 const meta=state?.closeScan,b=state?.localCloseBreadth,d=p?.dashboard;
 if(!digestUrl(state)||p?.source!=='dated-close-digest'||p.ok!==true||!safe(p)||!safe(d)||
    p.sessionRole!==state.sessionRole||p.snapshotId!==meta.snapshotId||p.snapshotDay!==meta.day||
    d.snapshotId!==meta.snapshotId||d.knownAt!==meta.knownAt||d.observedAt!==b.quoteAt||
    d.mood?.upRatio!==100*b.adv/b.observed||b.observed!==b.adv+b.dec+b.flat||
    !Array.isArray(d.rows)||d.rows.length!==Math.min(5,meta.counts.scored)||
    d.rows.some((x,i)=>!safe(x)||x.tradeDate!==meta.day||x.code!==state.reviewDashboard?.rows?.[i]?.code||
      !Number.isFinite(x.score)||x.score!==state.reviewDashboard.rows[i].score))throw Error('收盘摘要与行情批次不符');
 return meta.day+' 有量样本 '+b.observed+' 只 · 上涨占比 '+d.mood.upRatio.toFixed(2)+'% · 盘后独立评分前列 '+
  (d.rows.map(x=>x.code+' '+x.score+' 分').join('、')||'暂无评分')+' · 缺项未补分，仅供复核';
}

export function sectorFacts(scan){
 const top=scan?.sectorLeaders;
 if(!safe(scan)||!Array.isArray(top)||!top.length||top.length>5||top.some((x,i)=>
   !x.sector||x.sector==='未知'||!Number.isSafeInteger(x.count)||x.count<=0||
   !Number.isSafeInteger(x.lbSum)||x.lbSum<x.count||x.points!==2*x.count+x.lbSum||i&&x.points>top[i-1].points))return null;
 return scan.day+' 东财封板池行业 · '+top.map(t=>t.sector+' '+t.count+' 只（最高 '+t.maxLb+' 板）').join('、')+
  ' · 按封板数×2加连板数之和排序，非完整板块成分表';
}
export function checkSectorPage(scan,p){
 const r=p?.result;
 if(!sectorFacts(scan)||p?.ok!==true||p.source!=='dated-close-sectors'||p.snapshotId!==scan.snapshotId||
   r?.day!==scan.day||r.source!=='eastmoney+tencent'||r.canTrade!==false||r.canNotify!==false||
   r.historicalOnly!==true||!Number.isSafeInteger(r.knownAt)||r.knownAt<=0||r.knownAt>scan.knownAt||
   r.fullMarketVerified!==false||!Number.isSafeInteger(r.sealed)||!Number.isSafeInteger(r.broken)||
   r.sealed<0||r.broken<0||JSON.stringify(r.top)!==JSON.stringify(scan.sectorLeaders)||
   !Array.isArray(r.members)||r.members.some(m=>!/^\d{6}$/.test(m?.code)||!['sealed','broken'].includes(m.kind)||
    typeof m.sector!=='string'||!m.sector.trim())||r.members.length>r.sealed+r.broken||new Set(r.members.map(x=>x.code)).size!==r.members.length||
   r.members.filter(x=>x.kind==='sealed').length!==r.sealed||
   r.top.some(t=>r.members.filter(x=>x.kind==='sealed'&&x.sector===t.sector).length!==t.count))
  throw Error('收盘行业成员和排名不一致');
}

// Match rows and signal occurrences have different denominators. Validate
// the dated receipt separately from the live scan's complete-scope flag.
export function datedMatchesIssue(p){
 const invalid=issue=>({field:'items',state:'invalid',issue});
 try{
  const {scan,offset,items,totalStocks,totalSignals,totalScanned}=p;
  if(p.kind!=='matches'||!Number.isSafeInteger(offset)||offset<0||offset%50!==0||
     (offset&&offset>=totalStocks)||!/^[a-f0-9]{24}$/.test(p.snapshotId)||scan.completeForScope!==false||
     scan.fullMarketVerified!==false||!Array.isArray(scan.ruleCoverage)||scan.ruleCoverage.length!==6)
   return invalid('历史扫描范围或页码不符');
  checkedPage('/api/v6/matches',scan,p,offset);
  return null;
 }catch{return invalid('历史扫描凭证无法核对');}
}


// Keep historical review independent of the live list, filters and cursor.
// State refreshes in the same generation preserve an expanded page.
export function bindScan(root,ctx,path){
 const host=element('div','');
 let generation=null,controller=null,expiry;
 ctx.signal?.addEventListener('abort',()=>{clearTimeout(expiry);controller?.abort();},{once:true});
 function sync(){
  clearTimeout(expiry);
  const state=ctx.state,meta=state?.closeScan;
  const until=state?.marketClock?.nextOpenAt;
  const gap=closeGapFacts(state,path);
  if((meta||gap)&&!ctx.signal?.aborted&&Number.isSafeInteger(until)&&until>Date.now())
   expiry=setTimeout(sync,Math.min(2147483647,until-Date.now()));
  const key=gap||closeUrl(path,state,meta?.day)&&meta.snapshotId&&[meta.day,meta.snapshotId,meta.knownAt,until].join('|');
  if(key===generation){
   const note=host.querySelector('[data-close-omissions]');
   if(note)note.textContent=scanOmissionFacts(state);
   return;
  }
  controller?.abort();
  generation=key;
  host.replaceChildren();
  if(!key||ctx.signal?.aborted){host.remove();return;}
  root.append(host);
  if(gap)return showGap(host,gap);
  controller=new AbortController();
  const {signal}=controller;
  mountScan(host,state,path,url=>ctx.api(url,{signal}),(code,selection)=>{
   if(!signal.aborted&&generation===key&&ctx.state?.closeScan?.snapshotId===meta.snapshotId&&
      closeUrl(path,ctx.state,meta.day)){
    try{history.replaceState({...history.state,closeSelection:selection},'');}catch{/* Navigation still works. */}
    try{
     const key=globalThis.navigation?.currentEntry?.key;
     if(key)sessionStorage.setItem('fayo.scan.return',JSON.stringify({key,snapshot:selection.snapshot}));
    }catch{/* Some browsers deny session storage. */}
    location.assign('muse-live.html#'+new URLSearchParams({code,scan:meta.snapshotId}));
   }
  },globalThis.history?.state?.closeSelection,signal);
 }
 sync();
 ctx.onState?.(sync);
}
