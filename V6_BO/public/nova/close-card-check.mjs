import {verifiedCloseRules,turnoverReview,historyReview} from './close-strategy-panel.mjs';
import {fourteenEvidenceView} from './muse-wiring-module04.mjs';
import {recheckFourteen} from './muse-fourteen-recheck.mjs';
import {analyzeView} from './muse-wiring-boards.mjs';
import {isStrictDateString,nativeFourteenReview,payloadRejection} from './muse-wiring-state.mjs';
import {redactText} from './muse-wiring-sensitive.mjs';

const safe=x=>typeof x==='string'&&x.trim()?redactText(x).slice(0,500):'未提供';
const stamp=t=>Number.isSafeInteger(t)&&t>=1e12&&t<=Date.now();
const day=t=>stamp(t)?new Date(t+28800000).toISOString().slice(0,10):null;
const time=t=>stamp(t)?new Date(t+28800000).toISOString().slice(0,19).replace('T',' '):'未提供';
const readOnly=x=>x?.retrospective===true&&x.canTrain===false&&x.canTrade===false&&x.canNotify===false;
const ops={gt:'>',gte:'≥',lt:'<',lte:'≤',eq:'=',between:'区间'};
const show=v=>Array.isArray(v)?v.map(show).join(' 至 '):typeof v==='boolean'?(v?'是':'否'):Number.isFinite(v)?String(v):'未知';

function fourteen(a,bars,expected){
 const {code,date}=expected,r=a?.fourteenReview;
 if(!a||!r)return ['十四条件缺少个股复盘回包，未判定。'];
 if(a.ok!==true||a.code!==code||a.asOf!==date||!nativeFourteenReview(r)||r.tradeDate!==date||
    r.code!==code||r.quoteRecordId!==a.quoteRecordId||r.price!==a.price||r.quoteAt!==a.quoteAt||
    day(r.quoteAt)!==date||!stamp(r.evaluatedAt)||r.evaluatedAt<r.receivedAt||
    (a.currentQuote&&(a.currentQuote.code!==code||a.currentQuote.tradeDate!==date||
      a.currentQuote.price!==a.price||a.currentQuote.quoteRecordId!==r.quoteRecordId))||
    analyzeView(a,expected).state!=='ok')return ['十四条件的证券、日期、价格或凭据不一致，未采信。'];
 if(bars&&(bars.code!==code||bars.asOf!==date||!Array.isArray(bars.rows)||
    bars.rows.at(-1)?.date!==date||bars.rows.at(-1)?.close!==a.price||payloadRejection(bars)))
   return ['日线与个股收盘证据不一致，十四条件未采信。'];
 const view=fourteenEvidenceView(a,expected),check=recheckFourteen(a,expected);
 if(!['ok','partial'].includes(check.status)||check.viewOverclaims||view.total!==14||
    check.hit!==r.hits||check.judged!==r.known||check.unknown!==r.unknown||view.judged!==check.judged||
    view.rows.some((x,i)=>x.label!==({hit:'满足',miss:'未满足',unknown:'未判定'})[check.items[i]?.recomputed]))
   return ['十四条件逐项复算与汇总不一致，未采信。'];
 return [
  code+' · '+date+' · 十四条件可判 '+check.judged+'/14 · 满足 '+check.hit+' · 未满足 '+check.miss+' · 未判定 '+check.unknown,
  '收盘价 '+a.price+' 元 · 报价 '+time(r.quoteAt)+' · 接收 '+time(r.receivedAt)+' · 仅供复盘',
  ...(!bars?['缺少同股日线回包，未完成独立收盘价比对。']:[]),
  ...(r.exclusionPending?['第 11 项排除条件未核实，不能准入。']:[]),
  ...view.rows.map(x=>x.i+' · '+safe(x.name)+' · '+x.label+' · '+safe(x.reason)+
    (x.unknown?'':' · 来源 '+safe(x.source)+' · 可知 '+time(x.at))+' · '+safe(x.invalidation))
 ];
}

function statementLabel(r,c,date){
 const ev=c.evidence,s=r.statementEvidence?.[c.field];
 if(!s||r.scope!=='market-close'||ev.source!=='eastmoney-financials'||s.evidenceId!==ev.evidenceId||
    ![s.reportDate,s.publicationDate,s.updatedDate].every(v=>typeof v==='string'&&isStrictDateString(v))||
    !ev.evidenceId.endsWith(':'+s.reportDate+':'+c.field)||s.reportDate>s.publicationDate||
    s.publicationDate>s.updatedDate||s.updatedDate>date||s.updatedDate>day(ev.availableAt)||
    ev.observedAt!==ev.availableAt||s.availableAt!==ev.availableAt)return null;
 return '报告期 '+s.reportDate+' · 公告 '+s.publicationDate+' · 修订 '+s.updatedDate+
  ' · 本地收件 '+time(ev.availableAt)+(day(ev.availableAt)>date?'（事后取得，仅供复盘）':'');
}
function thirtySix(data,{code,date}){
 const r=data?.result,m=r?.evidence;
 if(!r)return ['缺少同股同日的 36 策略结果，目录不计作已运行。'];
 const reject=['36 策略的身份、目录、阈值、时点或逐项复算不一致，未采信。'];
 if(data.ok!==true||r.scope!=='market-close'||!readOnly(r)||!readOnly(m)||r.researchOnly!==true||
    m.code!==code||m.tradeDate!==date||m.scope!==r.scope||m.source!=='tencent'||
    !/^[a-f0-9]{64}$/.test(r.quoteRecordId)||m.quoteRecordId!==r.quoteRecordId||
    day(m.quoteAt)!==date||!stamp(m.receivedAt)||!stamp(m.availableAt)||!stamp(r.asOf)||
    m.quoteAt>m.receivedAt||m.receivedAt>m.availableAt||m.availableAt>r.asOf)return reject;
 const view=verifiedCloseRules(data,code,date);
 if(!view)return reject;
 const definitions=new Map(data.catalog.strategies.map(s=>[s.id,s]));
 const lines=[];
 for(const [i,e] of view.evaluations.entries()){
  const raw=r.evaluations[i],def=definitions.get(e.id);
  if(!def||def.name!==e.name||def.version!==e.version||!Array.isArray(def.rules)||
     !e.checks.length||def.rules.length!==e.checks.length)return reject;
  const parts=[];
  for(const [j,c] of e.checks.entries()){
   const rule=def.rules[j],ev=c.evidence;
   if(c.field!==rule.field||c.unit!==rule.unit||c.op!==rule.op||!Object.hasOwn(ops,c.op)||
      JSON.stringify(c.threshold)!==JSON.stringify(rule.value)||raw.checks[j].pass!==c.pass)return reject;
   const label=safe(c.field)+' '+ops[c.op]+' '+show(c.threshold)+' '+safe(c.unit);
   if(c.pass===null){
    if(c.value!==null||!c.missing)return reject;
    parts.push(label+' · 未判定，'+safe(c.reason));
   }else{
    const statement=ev?.source==='eastmoney-financials'?statementLabel(r,c,date):null;
    if(ev?.code!==code||!stamp(ev.recordedAt)||ev.availableAt>ev.recordedAt||ev.recordedAt>r.asOf||
       !Number.isSafeInteger(rule.maxAgeMs)||r.asOf-ev.observedAt>rule.maxAgeMs||(ev.source==='eastmoney-financials'?!statement:day(ev.observedAt)>date))return reject;
    parts.push(label+' · 观察 '+show(c.value)+' · '+(c.pass?'符合':'不符合')+
     ' · 来源 '+safe(ev.source)+' · '+(statement||'观察时点 '+time(ev.observedAt)+' · 可知 '+time(ev.availableAt)));
   }
  }
  const expected=def.enabled===false||raw.weight===0?'disabled':e.checks.some(c=>c.pass===null)?
    'insufficient_data':e.checks.every(c=>c.pass)?'research_candidate':'not_matched';
  if(e.status!==expected)return reject;
  lines.push((i+1)+' · '+safe(e.name)+' · '+e.label+' · '+parts.join(' ｜ ')+' · 失效条件 '+safe(def.invalidation));
 }
 const n=view.counts;
 return [code+' · '+date+' · 36 策略可判 '+(n.researchCandidate+n.notMatched)+'/36 · 研究候选 '+n.researchCandidate+
  ' · 未命中 '+n.notMatched+' · 证据不足 '+n.insufficient+' · 停用 '+n.disabled+' · 仅供复盘',
  ...turnoverReview(m),...historyReview(r.originalHistory),...(r.excludedHistory?['历史指标未采用 · '+safe(r.excludedHistory.reason)]:[]),...lines];
}

export function closeCardCheck(cardId,table,{code,date}={}){
 if(!['C06','C29'].includes(cardId))return [];
 if(typeof code!=='string'||!/^\d{6}$/.test(code)||typeof date!=='string'||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)||!isStrictDateString(date)||date>day(Date.now()))return ['缺少有效证券代码或交易日期，无法复核。'];
 try{
  return cardId==='C06'?fourteen(table?.['/api/analyze'],table?.['/api/kline'],{code,date}):
   thirtySix(table?.['/api/research/strategy36'],{code,date});
 }catch{return ['回包结构无效，无法复核。'];}
}
