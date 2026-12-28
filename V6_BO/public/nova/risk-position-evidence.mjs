// C09. One original pool report, independent of declarations, the pre account
// and the news page. This projection has no permission or position effects.
import {riskHoldingConcentration} from './account-readout.mjs';
import {holdingNewsReceipt} from './news-risk-receipt.mjs';
import {boundRiskAlerts,createRiskViewReceipt} from './risk-workbench-read-scope.mjs';

const time=n=>Number.isSafeInteger(n)&&n>0&&n<8e15;
const stamp=n=>new Date(n+28800000).toISOString().slice(0,19).replace('T',' ');
const identity=v=>typeof v==='string'&&/^[a-zA-Z0-9:._-]{1,120}$/.test(v);
function publication(ref){
 if(time(ref.publishedAt)&&ref.publishedAt<=ref.receivedAt)return '发布 '+stamp(ref.publishedAt);
 if(ref.publishedAt===null&&ref.publisher==='cninfo-operator-pdf'&&typeof ref.publicationDate==='string'&&
    /^\d{4}-\d\d-\d\d$/.test(ref.publicationDate)&&
    new Date(ref.publicationDate+'T00:00:00Z').toJSON()?.slice(0,10)===ref.publicationDate&&
    ref.publicationDate<=stamp(ref.receivedAt).slice(0,10))return '披露 '+ref.publicationDate+'，时分未核';
 return null;
}
function linkedNews(report,held){
 const roots=new Set(),events=new Set(),hashes=new Set();
 let revised=0,withdrawn=0;
 let last=null;
 for(const row of report.risks){
  if(!row.rootCauseId.startsWith('news/holding/'))continue;
  const ref=row.references;
  if(!/^news\/holding\/[a-f0-9]{64}$/.test(row.rootCauseId)||!holdingNewsReceipt(row,report)||
     row.status!=='unknown'||row.priceDependent!==false||row.firstKnowableAt!==ref.recordedAt||
     row.riskContract?.dataAt!==ref.recordedAt||row.riskContract?.firstKnowableAt!==ref.recordedAt||
     ![ref.publisher,ref.sourceEventId,ref.sourceRevisionId].every(identity)||
     new Set(ref.holdingSymbols).size!==ref.holdingSymbols.length||
     ref.holdingSymbols.some(s=>!held.has(s))||!publication(ref))return null;
  const key=JSON.stringify([ref.publisher,ref.sourceEventId]);
  // A current revision owns one root. Do not count conflicting editions.
  if(roots.has(row.rootCauseId)||events.has(key)||hashes.has(ref.eventHash))return null;
  // These are workbench facts, never keywords in a publisher's title.
  const fact=row.facts?.[1];
  if(typeof fact!=='string')return null;
  if(fact.startsWith('原消息已撤回'))withdrawn++;
  else if(fact.startsWith('原消息已修订'))revised++;
  else if(!fact.startsWith('原消息存在直接证券关联'))return null;
  hashes.add(ref.eventHash);
  roots.add(row.rootCauseId);events.add(key);
  if(!last||last.recordedAt<ref.recordedAt)last=ref;
 }
 if(!last)return null;
 const symbols=last.holdingSymbols.slice(0,3).join('、')+(last.holdingSymbols.length>3?'等':'');
 const state=(withdrawn?' · 已撤回 '+withdrawn+' 条':'')+(revised?' · 已修订 '+revised+' 条':'');
 return '本次持仓关联消息 '+events.size+' 条有逐条凭证'+state+'，影响未核实。最近入档 '+symbols+' · '+publication(last)+
  ' · 入档 '+stamp(last.recordedAt)+' · 凭证 '+last.eventHash.slice(0,12);
}

export function riskPositionEvidence(report,now=Date.now()){
 if(!time(now)||!time(report?.generatedAt)||report.generatedAt>now||
    report.schemaVersion!==1||report.account?.id!=='pool'||report.selectedCode!=null||
    !Number.isSafeInteger(report.accountRevision)||report.accountRevision<1||
    !Array.isArray(report.risks)||report.risks.some(row=>typeof row?.rootCauseId!=='string')||
    !boundRiskAlerts(report))return null;
 const largest=riskHoldingConcentration(report);
 if(!largest||!Number.isFinite(largest.pct)||largest.pct<=0||largest.pct>100)return null;
 const equity=report.equity;
 if(equity.authority!=='derived-from-original-account'||equity.canNotify!==false||
    equity.day!==stamp(report.generatedAt).slice(0,10)||equity.cashMovements.expectedCash!==equity.cash||
    Math.round(equity.cash*100)+Math.round(equity.marketValue*100)!==Math.round(equity.equity*100))return null;
 const held=new Set();
 let earliest=report.generatedAt;
 for(const p of report.equity.positions){
  const q=p.quote;
  if(!/^\d{6}$/.test(p.symbol)||!time(q.receivedAt)||q.receivedAt<q.quoteAt||
     q.receivedAt>report.generatedAt||q.source!==q.quoteSource||q.freshness!==q.quoteStatus||
     q.tradeDate!==stamp(q.quoteAt).slice(0,10)||
     q.tradeDate!==stamp(now).slice(0,10)||q.quoteAgeMs!==report.generatedAt-q.quoteAt||
     q.verifiedLive!==false||q.canTrade!==false||q.canNotify!==false)return null;
  held.add(p.symbol);earliest=Math.min(earliest,q.quoteAt);
 }
 const receipt=createRiskViewReceipt({report,accountId:'pool',startedAt:report.generatedAt,receivedAt:now});
 if(!receipt)return null;
 const pct=largest.pct<.01?'不足 0.01%':largest.pct.toFixed(2)+'%';
 // Summarise the source window separately. Some entries have no release
 // clock or valid issuer claim. Never derive a denominator from visible rows.
 const facts=report.risks.find(r=>r.rootCauseId==='stock/news-evidence')?.facts;
 const scope=Array.isArray(facts)?facts.filter(v=>typeof v==='string'&&
  (v.startsWith('原持仓关联的当前版本 ')||v.startsWith('另有 '))).slice(0,2):[];
 const rows=['最大单股 '+largest.code+' 占模拟权益 '+pct+' · 最早报价 '+stamp(earliest)+'（北京时间，未经独立核实）',
  linkedNews(report,held)||'持仓关联消息待核，不能据此排除公告风险。',
  ...scope,'未取得已批准的避险权重。'];
 return {rows,expiresAt:receipt.expiresAt};
}
