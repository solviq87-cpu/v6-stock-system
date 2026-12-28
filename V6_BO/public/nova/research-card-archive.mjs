import {researchDigest} from './published-research-contract.mjs';
import {validRuleReport} from './automatic-research.js';

// Share the existing editor-only workspace read among cards on the same route.
const reads = new WeakMap();
const stamp=t=>Number.isSafeInteger(t)&&t>0;
const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&
 Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
// Exchange and board labels have different meanings. Only Eastmoney uses
// numeric market identifiers, with 0 shared by Shenzhen and Beijing.
function venueValid(row,owner){
  if(row.market==null&&row.exchange==null)return true;
  const code=owner.symbol,sh=/^[569]/.test(code),sz=/^[023]/.test(code);
  const venues=sh?['SH','SSE']:sz?['SZ','SZSE']:/^(4|8|92)/.test(code)?['BJ','BSE']:[];
  if(!venues.length||row.exchange!=null&&!venues.includes(String(row.exchange).trim().toUpperCase()))return false;
  if(row.market==null)return true;
  const key=String(row.market).trim().toUpperCase();
  return venues.includes(key)||key==='CN'||key==='MAIN'&&(sh||sz)||key==='STAR'&&sh||
   key==='CHINEXT'&&sz||owner.provider==='eastmoney'&&key===(sh?'1':'0');
}
// The compact receipt and full workbook show the same original price. Keep
// the journal write separate from the cutoff on all price declarations.
export function archivePriceMetadataValid(input,owner,asOf,bar=null){
  if(!input||!owner||!stamp(asOf))return false;
  const settled=bar?Date.parse(bar.date+'T15:10:00+08:00'):null;
  for(const row of [input,input.quality,input.feed,input.feed?.quality,input.sourceReceipt,input.sourceReceipt?.quality].filter(x=>x!=null)){
    if(typeof row!=='object'||Array.isArray(row)||!venueValid(row,owner)||
       ['code','symbol'].some(k=>row[k]!=null&&row[k]!==owner.symbol)||
       ['source','provider'].some(k=>row[k]!=null&&row[k]!==owner.provider)||
       ['priceBasis','adjust','adjustment'].some(k=>row[k]!=null&&row[k]!==owner.priceBasis)||
       row.priceAdjustment!=null&&row.priceAdjustment?.mode!==owner.priceBasis||
       bar&&['date','tradeDate'].some(k=>row[k]!=null&&row[k]!==bar.date)||
       ['frequency','period'].some(k=>row[k]!=null&&!['1d','day','daily','日K','101',101].includes(row[k]))||
       ['complete','closed','isClosed','final','finalized'].some(k=>Object.hasOwn(row,k)&&row[k]!==true)||
       ['revoked','retracted','withdrawn','superseded','invalidated','expired','stale','conflict','sourceConflict',
        'quoteSourceConflict','simulated','mock','fixture','synthetic','testSample','partial','readOnlyBackup']
        .some(k=>Object.hasOwn(row,k)&&row[k]!==false||row[k+'At']!=null)||
       ['state','status','feedStatus','evidenceStatus','quoteStatus'].some(k=>/^(?:partial|incomplete|invalid|unknown|unavailable|partial-evidence|retracted|withdrawn|revoked|superseded|conflict(?:ing)?|stale|expired|invalidated|simulation|simulated|synthetic|mock|fixture)$/i.test(String(row[k]??'').trim()))||
       row.mode==='simulation'||row.usable===false||row.fresh===false||row.currency!=null&&row.currency!=='CNY')return false;
    if(['knownAt','firstKnownAt','firstObservedAt','priceKnownAt','amountKnownAt','availableAt','receivedAt','retrievedAt','recordedAt','capturedAt','revisedAt']
       .some(k=>row[k]!=null&&(!stamp(row[k])||bar&&row[k]<settled||row[k]>asOf||row.recordedAt!=null&&row[k]>row.recordedAt))||
       ['observedAt','sourceTimestamp','firstKnownAt','revisedAt','priceKnownAt','amountKnownAt']
       .some(k=>row[k]!=null&&(!stamp(row[k])||row[k]>(bar?.knownAt??asOf)))||
       row.sourceTimestamp!=null&&row.observedAt!=null&&row.sourceTimestamp>row.observedAt)return false;
  }
  return true;
}
export function archivePriceValid(bar,owner,asOf){
  return validDay(bar?.date)&&stamp(asOf)&&Number.isFinite(bar.close)&&bar.close>0&&
    stamp(bar.knownAt)&&bar.knownAt<=asOf&&archivePriceMetadataValid(bar,owner,asOf,bar);
}
export function verifyArchiveView(view, query) {
  const run=view?.selectedRun,code=query.get('symbol'),id=query.get('runId');
  if(view?.schemaVersion!==1||view.mode!=='research-workspace'||view.researchOnly!==true||
     view.canTrade!==false||view.canNotify!==false||view.productionWeightsChanged!==false||
     !stamp(view.asOf)||view.asOf>Date.now()||query.has('asOf')&&Number(query.get('asOf'))!==view.asOf||
     view.storageReview?.asOf!==undefined&&view.storageReview.asOf!==view.asOf)
    throw Error('研究档案模式或截点不一致');
  const catalog=view.runs,availability=view.storageReview?.availability;
  if(catalog!==undefined&&(!Number.isSafeInteger(catalog?.total)||catalog.total<0||
     !Array.isArray(catalog.rows)||catalog.rows.length>catalog.total||Boolean(run)!==(catalog.total>0))||
     view.storageReview&&availability!=='verified'&&(run||availability!=='not-present'))
    throw Error('研究档案目录与所选记录不一致');
  if(run===null&&!id)return view;
  if(!run||typeof run.symbol!=='string'||!/^\d{6}$/.test(run.symbol)||code&&run.symbol!==code)throw Error('归档证券不一致');
  if(!/^[a-f0-9]{64}$/.test(run.id)||id&&id!==run.id||
     !stamp(run.recordedAt)||run.recordedAt>view.asOf||
     run.asOf!==undefined&&(!stamp(run.asOf)||run.asOf>run.recordedAt)||
     run.canTrade===true||run.canNotify===true||run.productionWeightsChanged===true||run.researchOnly===false)
    throw Error('归档版本或写入时点不一致');
  // A pinned record may be outside this catalog page. The default selection
  // must match the latest original on the first page.
  const entry=catalog?.rows.find(r=>r?.id===run.id);
  if(catalog&&!id&&!Number(query.get('offset'))&&catalog.rows[0]?.id!==run.id||
     entry&&['symbol','tradeDate','provider','recordedAt'].some(k=>entry[k]!==run[k]))
    throw Error('归档目录与原件身份不一致');
  const {recordedAt,...observation}=run;
  if(!archivePriceMetadataValid(observation,run,run.asOf??recordedAt)||
     run.bars!=null&&!Array.isArray(run.bars)||Array.isArray(run.bars)&&run.bars.length&&
     (run.bars.at(-1)?.date!==run.tradeDate||run.bars.some((b,i)=>!archivePriceValid(b,run,run.asOf)||i&&b.date<=run.bars[i-1].date)))
    throw Error('归档日线来源、身份或首次可知时点不一致');
  return view;
}
// An archival rule references the original condition and evidence tables.
// Restore those references only after checking the sealed bytes. Old archives
// that kept only condition rows must not acquire an invented rule outcome.
const restoredRules=new WeakMap();
function ruleDigest(value){
 return researchDigest(JSON.stringify(value,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?
   Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x));
}
async function restoreRuleEdition(run){
 const {receiptHash,...r}=run.research36;
 const rows=run.conditions.filter(c=>c.system==='research36');
 if(r.scope!=='sealed-rule-observation'||r.tradeDate!==run.tradeDate||r.provider!==run.provider||
   r.priceBasis!=='unadjusted'||run.priceBasis!==r.priceBasis||r.observationHash!==run.observationHash||
   !/^[a-f0-9]{64}$/.test(r.observationHash)||!Array.isArray(r.evaluations)||r.evaluations.length!==36||
   await ruleDigest(r)!==receiptHash||await ruleDigest(rows)!==r.conditionsHash)return null;
 const conditions=new Map(rows.map(c=>[c.id,c])),nodes=new Map(run.evidence.map(n=>[n.id,n])),used=new Set();
 if(conditions.size!==rows.length||nodes.size!==run.evidence.length)return null;
 const evaluations=[];
 for(const rule of r.evaluations){
  if(!Array.isArray(rule.conditionIds)||rule.conditionIds.length!==rule.evidenceIds?.length)return null;
  const checks=[];
  for(const [index,id] of rule.conditionIds.entries()){
   const c=conditions.get(id),n=nodes.get(rule.evidenceIds[index]);
   if(!c||!n||id!==rule.id+':'+c.field||c.ruleId!==rule.id||c.version!==rule.version||
      c.evidenceIds?.length!==1||c.evidenceIds[0]!==n.id||n.field!==c.field||n.value!==c.value||
      n.symbol!==run.symbol||!['unknown','pass','fail'].includes(c.status))return null;
   conditions.delete(id);used.add(n);
   const missing=c.status==='unknown';
   if(missing?n.status!=='unknown'||!c.reason:n.status!=='observed-unverified')return null;
   checks.push({field:c.field,op:c.op,threshold:c.threshold,unit:c.unit,value:c.value,
    pass:missing?null:c.status==='pass',missing:missing?c.reason:null,
    evidence:missing?null:{code:n.symbol,source:n.source,observedAt:n.periodEnd,availableAt:n.availableAt,
     recordedAt:n.receivedAt,evidenceId:n.evidenceRef,unit:c.unit}});
  }
  evaluations.push({...rule,checks,invalidation:rows.find(c=>c.ruleId===rule.id)?.invalidation,
   support:checks.filter(c=>c.pass===true),opposition:checks.filter(c=>c.pass===false),missing:checks.filter(c=>c.missing)});
 }
 const result={...r,receiptHash,evaluations};
 if(conditions.size||!validRuleReport(result,run))return null;
 const verified=await Promise.all([...used].map(async({id,...data})=>await ruleDigest(data)===id));
 return verified.every(Boolean)?result:null;
}
export async function readCardArchive(ctx, symbol) {
  const signal=ctx.signal,scope=signal||ctx;
  const checkAccess=()=>{
    if(signal?.aborted||ctx.signal!==signal||ctx.canEdit===false||ctx.role!==undefined&&ctx.role!=='edit')
      throw Error('研究档案授权或页面已变化，请重新核验');
  };
  checkAccess();
  const code = typeof symbol === 'object' && symbol ? (symbol.code || symbol.symbol) : symbol;
  if (code && !/^\d{6}$/.test(code)) throw Error('归档证券代码无效');
  const previous = reads.get(scope);
  if (previous && previous.ctx===ctx && previous.code === code) return previous.job;
  const query = new URLSearchParams({limit:'1'});
  if (code) query.set('symbol',code);
  const job = ctx.api('/api/research/workspace?' + query,{signal:ctx.signal}).then(async response => {
    checkAccess();
    if (response?.ok !== true || !response.result) throw Error('研究档案暂时无法读取');
    const view=verifyArchiveView(response.result,query);
    if(view.readCompatibility?.selected?.numericalEvaluation==='unavailable')
      throw Error('原件结构不完整，请到研究档案查看原记录及原因');
    if(view.selectedRun?.research36){
      const run=view.selectedRun;
      let report=null;
      try{report=await restoreRuleEdition(run);}catch{/* This rule alone is unverifiable. */}
      checkAccess();
      if(!report){
        const {research36,...kept}=run;
        return {...view,selectedRun:{...kept,ruleObservationIssue:'original-evidence-inconsistent'}};
      }
      restoredRules.set(run,report);
    }
    return view;
  });
  reads.set(scope,{ctx,code,job});
  try { return await job; }
  finally { if (reads.get(scope)?.job === job) reads.delete(scope); }
}

export function projectCardArchive(view, section) {
  const run = view.selectedRun;
  if (!run) {
    if (section==='decision' && view.dailyConclusion?.sourceScreenId &&
        view.screening?.runId===view.dailyConclusion.sourceScreenId && Number.isSafeInteger(view.screening.inputTotal)&&view.screening.inputTotal>=0&&
        (view.asOf===undefined||stamp(view.dailyConclusion.sourceScreenAsOf)&&view.dailyConclusion.sourceScreenAsOf<=view.asOf)) return {result:{
      source:'封存筛选',asOf:view.dailyConclusion.sourceScreenAsOf,archiveHash:view.dailyConclusion.sourceScreenId,
      scope:view.dailyConclusion.scope,priority:view.dailyConclusion.priority,watch:view.dailyConclusion.watch}};
    return {result:{status:'此范围缺少封存研究记录'},archiveMissing:true};
  }
  const base = {symbol:run.symbol,name:run.name,tradeDate:run.tradeDate,source:run.provider,
    asOf:run.asOf,archiveHash:run.id,note:'封存记录 · '+[run.name,run.symbol].filter(Boolean).join(' ')};
  switch (section) {
    case 'decision': return {result:{...base,assessment:run.decisionAssessment}};
    case 'market': return {result:{...base,regime:run.regime,market:run.context?.indices,scope:run.regimeMeaning}};
    case 'systems': return {result:{...base,systems:run.systems}};
    case 'rules36': {
      const original=restoredRules.get(run);
      if(original&&original.code===run.symbol&&original.asOf===run.asOf&&original.observationHash===run.observationHash)
        return {result:{...original,...base}};
      const count=Array.isArray(run.conditions)?run.conditions.filter(c=>c?.system==='research36').length:0;
      const status=run.ruleObservationIssue||run.research36?'原规则回执无法核对，未显示命中结论。':
        count?'此档仅保留 '+count+' 条条件记录，缺少原规则汇总，无法确认命中数。':'此归档缺少36项战法运行结果。';
      return {result:{...base,status},archiveMissing:true};
    }
    case 'factors': return {result:{...base,evidence:run.evidence,limitations:run.limitations}};
    case 'linkage': return {result:{...base,linkage:view.marketLinkage}};
    case 'history': return {result:{...base,stock:{symbol:run.symbol,name:run.name,provider:run.provider,priceBasis:run.priceBasis,bars:run.bars}}};
    default: throw Error('未识别的研究档案内容');
  }
}
