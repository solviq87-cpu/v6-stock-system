// Read only the original producer's dated observations. Never promote a
// historical price, a missing quote clock or a partial list into a live row.
import {h,dateTime} from './ui.js';
import {receiptLayers} from './pool-receipt.mjs';
import {originalRules,ruleCoverage,ruleGapLines,sectorArchiveText,n,stamp,day,dated,text,unique,safe,label,state} from './fourteen-receipt.mjs';
export {originalRules};
const pos=x=>Number.isFinite(x)&&x>0;
const provider=s=>({tx:'腾讯',em:'东方财富',ths:'同花顺'})[s]||s;
export function ruleCard(row,r){
 return {...row,selectionWhy:'十四条件 · 命中 '+r.hits+' 项，未命中 '+r.missList.length+' 项，缺数 '+r.unknown+
  ' 项 · '+r.items.filter(i=>i.ok).map(i=>i.name).join('、'),
  selectionRisk:'第 11 项 · '+r.items[10].note+'。'+(r.quoteAt==null?'缺原报价时点。':'')+'仅作研究，不能用于即时确认。'};
}
const clockValue=value=>{
 if(stamp(value))return value;
 if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value)||
    !dated(value.slice(0,10)))return null;
 const t=Date.parse(value);
 return stamp(t)?t:null;
};
function tickEvidence(p,row,b){
 if(p.hasIntradayEndpoints===false||!pos(b.endPrice)||!text(b.endSource)||day(b.endQuoteAt)!==b.endDay||
    b.endQuoteAt!==row.quoteAt||b.endQuoteAt>p.stockSnapshotAt||b.receivedAt>b.endQuoteAt||
    row.price!=null&&row.price!==b.endPrice||row.quoteSource!=null&&row.quoteSource!==b.endSource||
    row.receivedAt!=null&&(!stamp(row.receivedAt)||row.receivedAt<row.quoteAt||row.receivedAt>p.stockSnapshotAt)||
    b.historyThrough!=null&&(!dated(b.historyThrough)||b.historyThrough<=b.startDay||b.historyThrough>=b.endDay)||
    b.endClose!=null||b.endDay!==day(p.stockSnapshotAt))return false;
 for(const source of [row,b])for(const r of receiptLayers(source)){
  const cutoff=source===b?b.receivedAt:p.stockSnapshotAt;
  if(r==null)continue;
  if(!safe(r)||r.valid===false||r.complete===false||r.symbol!=null&&r.symbol!==row.code||r.code!=null&&r.code!==row.code||
     r.quoteAt!=null&&r.quoteAt!==row.quoteAt||r.tradeDate!=null&&r.tradeDate!==b.endDay||
     r.tradable===false||r.canNotify===false||r.canTrade===false||
     ['status','evidenceStatus','quoteStatus','feedStatus'].some(k=>typeof r[k]==='string'&&
       /^(?:stale|revoked|withdrawn|invalidated|expired|unavailable|delayed|conflict|partial|incomplete)$/i.test(r[k].trim()))||
     ['withdrawn','revoked','invalidated','expired','conflict','sourceConflict','quoteSourceConflict',
      'delayed','partial','isST','halt','suspended','riskBlocked','quoteScreeningVeto'].some(k=>r[k]!=null&&r[k]!==false)||
     ['knownAt','firstKnownAt','quoteAvailableAt','capturedAt','revisedAt','retrievedAt','availableAt','receivedAt','recordedAt','observedAt','asOf'].some(k=>
       r[k]!=null&&(!clockValue(r[k])||clockValue(r[k])>cutoff))||
     ['expiresAt','validUntil'].some(k=>r[k]!=null&&(!clockValue(r[k])||clockValue(r[k])<p.asOf)))return false;
 }
 return true;
}
export function originalMovement(p,now=Date.now()){
 const c=p?.scanCoverage;
 const unknown=c?.reportedHits===null&&p.total===null&&p.count===null&&p.items?.length===0&&
   c.completeForEligible===false&&(p.status==='unavailable'&&c.evaluated===0||
   p.status==='partial'&&c.evaluated>0&&(c.missingHistory>0||c.unprocessed>0));
 if(!safe(p)||!c||!stamp(p.asOf)||p.asOf>now||!stamp(p.stockSnapshotAt)||p.stockSnapshotAt>p.asOf||
   p.startedAt!=null&&(!stamp(p.startedAt)||p.startedAt<p.stockSnapshotAt||p.startedAt>p.asOf)||
   !/^[a-f0-9]{64}$/.test(p.stockSnapshotVersion)||!unique(p.items)||p.items.length>100||
   p.count!=null&&p.count!==p.items.length||
   ![c.receivedRows,c.eligible,c.evaluated,c.excludedRows,c.missingHistory,c.unprocessed].every(n)||(!unknown&&!n(c.reportedHits))||
   c.receivedRows!==c.eligible+c.excludedRows||c.eligible!==c.evaluated+c.missingHistory+c.unprocessed||
   c.evaluated!==p.totalScanned||c.reportedHits!==p.total||(!unknown&&(p.items.length>p.total||p.total>c.evaluated))||
   c.fullMarketCertified!==false||c.zeroHitsVerified!==false)return null;
 for(const r of p.items){
  const b=r.historyEvidence;
  if(!safe(r)||!safe(b)||!dated(b.startDay)||!dated(b.endDay)||b.startDay>=b.endDay||b.endDay!==r.evidenceDay||
    b.endDay>day(p.asOf)||!stamp(b.receivedAt)||b.receivedAt>p.asOf||!text(b.source)||!pos(b.startClose)||
    !pos(r.threshold)||!pos(r.nearThr)||!pos(r.gain)||r.days!==3||!['near','top'].includes(r.status))return null;
  if(b.endBasis==='daily-bar'){if(!pos(b.endClose))return null;}
  else if(b.endBasis!=='intraday-quote'||!tickEvidence(p,r,b))return null;
  const end=b.endBasis==='daily-bar'?b.endClose:b.endPrice,gain=(end-b.startClose)/b.startClose*100;
  if(!Number.isFinite(gain)||+gain.toFixed(2)!==r.gain||gain<r.nearThr||
     r.nearThr!==r.threshold*0.8||r.status!==(gain>=r.threshold?'top':'near'))return null;
 }
 return p;
}

function rulesDetail(p){
 const records=originalRules(p);
 if(!records)return h('p',{},'十四条件原始明细待核验，不能确认逐条判据。');
 const coverage=ruleCoverage(p);
 const panel=h('details',{class:'fy-details','data-original-rules':p.date},
  h('summary',{},'十四条件原始判据 · 已评估 '+p.evaluated+' 只 · 留存明细 '+records.size+' 只'),
  h('p',{},p.date+' · 候选 '+p.candidates+' 只 · 缺输入 '+p.withoutInputs+' 只 · 原判通过 '+p.count+
    ' 只 · 未判定 '+p.undecided+' 只 · 入选卡片展示 '+p.items.length+' 只'),
  h('p',{'data-rule-coverage':p.date},'原判排除 '+coverage.excluded+' 只 · 待核 '+coverage.pending+' 只（缺输入与评估未判定）'),
  h('p',{},'计算 '+dateTime(p.evaluatedAt)+' · 未留存明细 '+(p.evaluated-records.size)+' 只。原判仅供研究，缺数不计为未命中。'));
 const archive=sectorArchiveText(p.sectorArchive,p.date,p.evaluatedAt,dateTime);
 if(archive)panel.append(h('p',{'data-rule-archive':'true'},archive));
 for(const line of ruleGapLines(p.inputGaps,p.withoutInputs,records.keys()))
  panel.append(h('p',{'data-rule-gap':'true'},line));
 for(const r of records.values()){
  panel.append(h('details',{class:'fy-details','data-rule-stock':r.code},
   h('summary',{},r.name+' '+r.code+' · '+label[r.verdict]+' · 命中 '+r.hits+' / 可判 '+r.known+' · 最低 '+r.minHits+' 项'),
   h('p',{},'输入 '+provider(r.inputSource)+' · 接收 '+dateTime(r.receivedAt)+' · '+(r.quoteAt?'报价 '+dateTime(r.quoteAt):'原报价时点未知')),
   h('p',{},'日线 '+provider(r.historySource)+' · '+(r.historyPriceBasis==='qfq'?'前复权':'复权口径待核')+' · 截至 '+r.historyThrough+
    ' · 接收 '+dateTime(r.historyReceivedAt)+' · '+r.evaluatorVersion),
   h('p',{},'第 11 项排除门槛 · '+(r.exclusionPending?'证据不足':r.excluded.length?'触发排除':'未触发排除')),
   ...r.items.map(v=>h('p',{'data-rule-index':v.i},v.i+' · '+v.name+' · '+state(v)+' · '+v.note))));
 }
 return panel;
}
// validThrough covers the whole evaluated set, including rows outside this page.
// A later read cannot extend an individual intraday endpoint.
export function movementUntil(p){
 if(p.status==='stale')return 0;
 let until=p.validThrough;
 if(until==null)return p.hasIntradayEndpoints||p.items.some(r=>
  r.historyEvidence.endBasis==='intraday-quote'||r.historyEvidence.expiresAt!=null)?0:null;
 if(!stamp(until))return 0;
 for(const row of p.items){
  const b=row.historyEvidence;
  if(b.expiresAt!=null)until=Math.min(until,clockValue(b.expiresAt)??0);
  if(b.endBasis!=='intraday-quote')continue;
  if(!stamp(b.endQuoteAt)||!stamp(b.expiresAt))return 0;
  until=Math.min(until,b.endQuoteAt+15000,b.expiresAt);
  for(const source of [...receiptLayers(row),...receiptLayers(b)])
   for(const key of ['validUntil','expiresAt'])if(source?.[key]!=null)
    until=Math.min(until,clockValue(source[key])??0);
 }
 return until;
}
export function stateMovement(state,now=Date.now()){
 const scan=originalMovement(state?.abMove,now);
 if(!scan)return null;
 const revision=state.dashboard?.snapshotVersion??state.stocksVersion;
 if(!(state.marketFrozen||state.isSnapshot||state.dashboard?.isSnapshot)&&
   (revision!=null&&revision!==scan.stockSnapshotVersion||state.stocksAt!=null&&state.stocksAt!==scan.stockSnapshotAt))
  return null;
 const until=movementUntil(scan);
 return {scan,until,expired:until!=null&&now>until};
}
function movementDetail(envelope){
 const previous=envelope.status==='stale',p=originalMovement(previous?envelope.previousObservation:envelope);
 if(!p)return h('p',{},'原异动记录及扫描范围待核验。');
 const c=p.scanCoverage;
 const until=movementUntil(p),archived=previous||until!=null&&Date.now()>until;
 const panel=h('details',{class:'fy-details','data-move-record':p.stockSnapshotVersion},
  h('summary',{},(archived?'历史异动记录':'异动扫描原记录')+' · 实评 '+c.evaluated+' 只 · '+(c.reportedHits===null?'命中数未判定':'原命中 '+c.reportedHits+' 只')),
  h('p',{},'行情 '+dateTime(p.stockSnapshotAt)+' · 扫描 '+dateTime(p.asOf)+' · 批次 '+p.stockSnapshotVersion.slice(0,12)),
  h('p',{},'收到 '+c.receivedRows+' 行 · 排除 '+c.excludedRows+' 行 · 候选 '+c.eligible+' 只 · 缺日线 '+c.missingHistory+' 只 · 未处理 '+c.unprocessed+' 只'),
  h('p',{},'留存 '+p.items.length+' 条。仅回查原判，日线末值可能尚未定稿。观察阈值不代表交易所异动认定或当前信号。'));
 for(const r of p.items){
  const b=r.historyEvidence;
  panel.append(h('article',{class:'fy-item','data-move-code':r.code},
   h('strong',{},r.name+' '+r.code+' · 近三日累计 '+r.gain+'% · '+(r.status==='top'?'达到':'临近')+' '+r.threshold+'% 观察阈值'),
   h('p',{},'临近门槛 '+r.nearThr+'% · 起点 '+b.startDay+' '+b.startClose+' 元 · '+b.endDay+
     (b.endBasis==='daily-bar'?' 日线末值 '+b.endClose+' 元':' 盘中 '+provider(b.endSource)+' '+b.endPrice+' 元 · '+dateTime(b.endQuoteAt))),
   h('p',{},'日线 '+provider(b.source)+' · 接收 '+dateTime(b.receivedAt)),
   h('p',{},r.sourceConflict||r.evidenceStatus==='invalidated'?'报价冲突或已撤销，原记录不可用于确认。':'需重新核价，不能据此确认当前异动。')));
 }
 return panel;
}
export function createPoolEvidence(kind){
 const host=h('div',{class:'fy-stack'});
 let previous;
 return {host,update(state,expired=false){
  const p=kind==='conditions'?state?.myrules:state?.abMove;
  const key=JSON.stringify([p,expired]);
  if(previous===key)return;
  previous=key;
  host.replaceChildren(...(!p?[]:[kind==='conditions'?rulesDetail(p):movementDetail(p)]));
 }};
}
