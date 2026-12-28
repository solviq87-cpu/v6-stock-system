'use strict';
/** Immutable provenance envelope linking a strategy signal to a paper intent. */
const crypto = require('node:crypto');
// Only records created here have a detached, recursively frozen JSON payload.
// Deserialized data and caller-frozen objects still require the full hash check.
const sealedProductionEvidence = new WeakSet();
const verifiedProductionEvidence = new WeakSet();
const SYSTEMS = new Set(['fourteen-stock-pick','eight-character','gpt-five','python-three-round']);
const sha256 = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
function deepFreeze(value) { if (value && typeof value === 'object' && !Object.isFrozen(value)) { for (const child of Object.values(value)) deepFreeze(child); Object.freeze(value); } return value; }
function snapshot(value) { const text = JSON.stringify(value); if (typeof text !== 'string' || Buffer.byteLength(text) > 512 * 1024) throw Error('信号证据超过512KiB或不是JSON'); return JSON.parse(text); }
const isDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0,10) === value;
function createSignalEvidence(input) {
  if (!input || typeof input !== 'object') throw new Error('信号证据必须是对象');
  const { system, symbol, signalDate, observedThrough, generatedAt, evaluatorVersion, source, feedGate, riskCheck, signal } = input;
  if (!SYSTEMS.has(system)) throw new Error('未知策略系统');
  if (typeof symbol !== 'string' || !/^(\d{6}\.(SH|SZ|BJ)|[A-Z]{2,8})$/.test(symbol)) throw new Error('股票代码格式无效');
  if (!isDate(signalDate) || !isDate(observedThrough) || observedThrough > signalDate) throw new Error('信号日期或观察截止日期无效');
  if (typeof generatedAt !== 'string' || !Number.isFinite(Date.parse(generatedAt))) throw new Error('生成时间无效');
  if (typeof evaluatorVersion !== 'string' || !evaluatorVersion.trim()) throw new Error('缺少策略评估器版本');
  if (typeof source !== 'string' || !source.trim()) throw new Error('缺少行情来源');
  if (!feedGate || feedGate.mode !== 'strict' || feedGate.status !== 'pass' || feedGate.stale === true || feedGate.simulated === true) throw new Error('行情质量门禁未通过');
  if (!riskCheck || riskCheck.status !== 'pass') throw new Error('风控检查未通过');
  if (!signal || typeof signal !== 'object' || Array.isArray(signal)) throw new Error('缺少原始策略信号');
  const payload = snapshot({ schemaVersion: 1, system, symbol, signalDate, observedThrough, generatedAt: new Date(generatedAt).toISOString(), evaluatorVersion, source, feedGate: { mode: feedGate.mode, status: feedGate.status, stale: false, simulated: false, qualityFingerprint: String(feedGate.qualityFingerprint || '') }, riskCheck: { status: riskCheck.status, ruleSetVersion: String(riskCheck.ruleSetVersion || ''), checkedAt: new Date(riskCheck.checkedAt || generatedAt).toISOString() }, signal });
  return deepFreeze({ ...payload, signalFingerprint: sha256(payload) });
}
function validateSignalEvidence(evidence) {
  if (!evidence || typeof evidence !== 'object' || evidence.schemaVersion !== 1 || typeof evidence.signalFingerprint !== 'string') return { ok: false, reason: '证据结构无效' };
  const { signalFingerprint, ...payload } = evidence;
  try { const rebuilt=createSignalEvidence(payload);return rebuilt.signalFingerprint===signalFingerprint && sha256(payload)===signalFingerprint ? {ok:true,signalFingerprint} : {ok:false,reason:'信号证据指纹不匹配'}; }
  catch { return {ok:false,reason:'信号证据结构或门禁无效'}; }
}
function bindPaperIntent(evidence, intent) {
  const checked = validateSignalEvidence(evidence);
  if (!checked.ok) throw new Error(checked.reason);
  if (!intent || typeof intent !== 'object' || Array.isArray(intent)) throw new Error('模拟盘委托意图无效');
  if (intent.symbol !== evidence.symbol || intent.signalDate !== evidence.signalDate) throw new Error('委托标的或信号日期与证据不一致');
  if (!['buy', 'sell'].includes(intent.side) || !Number.isSafeInteger(intent.quantity) || intent.quantity <= 0) throw new Error('委托方向或数量无效');
  if (!Number.isFinite(intent.limitPrice) || intent.limitPrice <= 0) throw new Error('委托价格无效');
  return deepFreeze({ schemaVersion: 1, intent: { symbol: intent.symbol, signalDate: intent.signalDate, side: intent.side, quantity: intent.quantity, limitPrice: intent.limitPrice }, evidenceFingerprint: checked.signalFingerprint, canTrade: false, mode: 'paper-intent-evidence-only' });
}
// Production observations may have missing evidence. Recording the gap does not
// certify a trading feed or turn a model score into a probability.
// Freeze explicit source vetoes before narrowing the source record. These
// declarations are negative evidence only, not an authentication certificate.
// STR08. Only the original trigger time bounds inputs to the prediction.
// Journal capture, validation and dispatch are separate later operations.
const {aShareCalendarDate}=require('./a-share-calendar');
const {researchInstant}=require('./observed-market-timing');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const {negativeQuoteDeclaration,declaredDelayedQuote,conflictingQuoteIdentity}=require('./quote-observation-view');
const inputClocks=['sourceTimestamp','knownAt','firstKnownAt','firstObservedAt','availableAt','publishedAt','observedAt',
 'recordedAt','receivedAt','retrievedAt','capturedAt','revisedAt','firstObservedEditionRevisedAt','updatedAt','asOf',
 'priceKnownAt','amountKnownAt','volumeKnownAt','quoteAvailableAt','decisionAt','evaluatedAt','generatedAt'];
const stamp=t=>Number.isSafeInteger(t)&&t>0?t:researchInstant(t);
const recordObject=x=>x&&typeof x==='object'&&!Array.isArray(x);
const layers=r=>[r,r?.quality,r?.feed,r?.feed?.quality,r?.sourceReceipt,r?.sourceReceipt?.quality,
 r?.provenance,r?.provenance?.quality].filter(recordObject);
const receiptFlags=['available','authorized','valid','usable','currentSourceConfirmed'];
const inactive=/^(?:partial|incomplete|withdrawn|retracted|revoked|superseded|invalid|invalidated|stale|expired|conflict(?:ing)?|unavailable|delayed|simulated|synthetic|mock|fixture)$/i;
const sourceDate=value=>typeof value==='string'?value.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'):null;
function denied(row,at,code,root=false){
 if(marketEvidenceAdverse(row,{historical:true})||row.partial===true||
    receiptFlags.some(k=>row[k]!==undefined&&row[k]!==true)||
    ['state','status','feedStatus','evidenceStatus'].some(k=>!(root&&k==='status'&&row.status==='partial')&&typeof row[k]==='string'&&inactive.test(row[k].trim()))||
    code&&['code','symbol'].some(k=>row[k]!=null&&row[k]!==code))return true;
 for(const k of inputClocks)if(row[k]!=null&&!(root&&k==='capturedAt')){
  const t=stamp(row[k]);if(t===null||t>at)return true;
 }
 for(const k of ['expiresAt','validUntil'])if(row[k]!=null){
  const t=stamp(row[k]);if(t===null||t<at)return true;
 }
 return row.firstKnownAt!=null&&row.knownAt!=null&&stamp(row.firstKnownAt)>stamp(row.knownAt);
}
// A publication's own trading prohibition does not withdraw its quote.
// Check the original quote before limiting its schema, and check aligned
// quality and producer records when reading a previously stored signal.
function quoteObjections(input){
 const q=input.quote||{},at=input.triggerAt,code=input.code;
 let rejected=false,restricted=false;
 for(const r of [q,input.inputs?.qualityEvidence,input.inputs?.metrics?.originalRecord]){
  if(r==null)continue;
  for(const v of layers(r)){
   if(v.canNotify!==undefined&&v.canNotify!==true||v.tradable===false)restricted=true;
   if(denied(v,at,code)||negativeQuoteDeclaration(v)||declaredDelayedQuote(v)||
      v.quoteSource!=null&&v.quoteSource!==q.quoteSource||
      ['quoteAt','vendorQuoteAt','quoteTimestamp'].some(k=>v[k]!=null&&v[k]!==q.quoteAt)||
      v.tradeDate!=null&&sourceDate(v.tradeDate)!==aShareCalendarDate(q.quoteAt)||
      v===r&&v!==q&&(v.receivedAt!=null&&v.receivedAt!==q.receivedAt||v.price!=null&&v.price!==q.price)||
      conflictingQuoteIdentity(v===q?v:{quoteAt:q.quoteAt,quoteSource:q.quoteSource,...v}))rejected=true;
  }
 }
 return {rejected,restricted};
}
// The two prediction channels can use distinct model receipts. A bad
// channel cannot invalidate or grant the other channel's registration.
function modelRestriction(model,input){
 return model?.sourceVeto===true||layers(model).some(v=>denied(v,input.triggerAt,input.code))?
  {sourceVeto:true}:{};
}
function deniedInput(input){
 const {inputs:parts,triggerAt:at,code}=input;
 const blocked=(value,owner=code)=>layers(value).some(v=>denied(v,at,owner));
 const any=(rows,check)=>Array.isArray(rows)&&rows.some(row=>check(row));
 // Diagnostic metadata can be written later than a prediction. Do not
 // confuse the journal receipt with the moment its inputs became knowable.
 if(layers(input).some(v=>denied(v,at,code,v===input))||
    input.capturedAt!=null&&(!Number.isSafeInteger(input.capturedAt)||input.capturedAt<at)||
    blocked(parts)||blocked(parts?.metrics)||blocked(parts?.regimeEvidence,null)||blocked(input.conditionCoverage)||any(input.conditions,blocked)||
    blocked(input.strategyDependencies,null)||any(input.strategyDependencies?.files,row=>blocked(row,null)||row?.status!=null&&row.status!=='known'))return true;
 const d=aShareCalendarDate(at);
 for(const bar of Array.isArray(parts?.bars)?parts.bars:[]){
  if(blocked(bar))return true;
  for(const v of layers(bar)){
   for(const key of ['date','tradeDate'])if(v[key]!=null){
    const date=sourceDate(v[key]);
    if(!isDate(date)||date>d||bar.date!=null&&sourceDate(bar.date)!==date)return true;
   }
  }
 }
 const funds=parts?.funds;
 if(blocked(funds)||any(funds,blocked)||blocked(funds?.data)||any(funds?.records,blocked)||any(funds?.data?.records,blocked))return true;
 const news=parts?.news;
 if(blocked(news))return true;
 // A news journal can contain superseded versions for context. Only its
 // originalEvidence is offered as support, never the full diagnostic log.
 const badNews=row=>blocked(row)||row?.current===false||row?.eligibleForResearchSupport===false||
  row?.kind==='retracted'||Array.isArray(row?.securities)&&!row.securities.includes(code);
 const originals=news?.originalEvidence;
 return Array.isArray(originals)?any(originals,badNews):badNews(originals);
}

const NEGATIVE_QUOTE_FLAGS=['simulated','synthetic','mock','fixture','testSample','readOnlyBackup','imported','suspended','retracted','withdrawn','revoked','invalidated','superseded','stale','expired','conflict','sourceConflict','quoteSourceConflict'];
const NEGATIVE_QUOTE_STATUS=['quoteFreshness','quoteStatus','freshness','evidenceStatus'];
const NEGATIVE_QUOTE_MODE=['quoteMode','mode'];
const NEGATIVE_QUOTE_TIME=['retractedAt','revokedAt','supersededAt','invalidatedAt'];
const NEGATIVE_QUOTE_STATUS_VALUES=/^(?:stale|future|unknown|conflict|conflicting|expired|invalid|retracted|withdrawn|revoked|invalidated|superseded|simulated|simulation|synthetic|mock|fixture|stale-source-time|future-source-time|unknown-source-time|conflicting-quote-evidence)$/i;
const NEGATIVE_QUOTE_MODE_VALUES=/simulat|research|readonly[-_ ]?backup|cost|carried|histor|import|fixture|mock|test|synthetic/i;
const NEGATIVE_QUOTE_MARKERS=new Set([...NEGATIVE_QUOTE_FLAGS.map(k=>'flag:'+k),...NEGATIVE_QUOTE_STATUS.map(k=>'status:'+k),...NEGATIVE_QUOTE_MODE.map(k=>'mode:'+k),...NEGATIVE_QUOTE_TIME.map(k=>'time:'+k),'use:canNotify','use:tradable','invalid-archived-declaration','invalid-source-receipt']);
function negativeQuoteEvidence(q,input){
  const found=new Set();
  for(const k of NEGATIVE_QUOTE_FLAGS)if([true,1,'true','1','是'].includes(q[k]))found.add('flag:'+k);
  for(const k of NEGATIVE_QUOTE_STATUS)if(typeof q[k]==='string'&&NEGATIVE_QUOTE_STATUS_VALUES.test(q[k].trim()))found.add('status:'+k);
  for(const k of NEGATIVE_QUOTE_MODE)if(q[k]!=null&&(typeof q[k]!=='string'||NEGATIVE_QUOTE_MODE_VALUES.test(q[k])))found.add('mode:'+k);
  for(const k of NEGATIVE_QUOTE_TIME)if(q[k]!=null)found.add('time:'+k);
  if(q.canNotify===false)found.add('use:canNotify');
  if(q.tradable===false)found.add('use:tradable');
  // A rebuilt archived projection must retain the original negative evidence.
  // Missing legacy metadata is not fabricated. Malformed declarations fail closed.
  if(Object.hasOwn(q,'negativeEvidence')){
    const prior=q.negativeEvidence;
    if(!Array.isArray(prior)||!prior.length||prior.length>NEGATIVE_QUOTE_MARKERS.size||!Array.from(prior).every(k=>NEGATIVE_QUOTE_MARKERS.has(k)))found.add('invalid-archived-declaration');
    else for(const marker of prior)found.add(marker);
  }
  const {rejected,restricted}=quoteObjections(input);
  if(restricted&&!found.has('use:tradable'))found.add('use:canNotify');
  if(rejected&&![...found].some(k=>!k.startsWith('use:')))found.add('invalid-source-receipt');
  return [...found].sort();
}
function createProductionSignalEvidence(input) {
  if (!input || !/^\d{6}$/.test(input.code || '') || typeof input.type !== 'string' || !input.type.trim() || !Number.isSafeInteger(input.triggerAt) || input.triggerAt <= 0) throw Error('生产信号身份无效');
  const finite = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
  const text = value => typeof value === 'string' ? value.slice(0, 2000) : '';
  const quote = input.quote || {}, missing = [];
  const quoteAt = finite(quote.quoteAt), receivedAt = finite(quote.receivedAt), source = text(quote.quoteSource);
  const negativeEvidence=negativeQuoteEvidence(quote,input);
  if(negativeEvidence.length)missing.push('CONTRADICTORY_OR_FORBIDDEN_ORIGINAL_QUOTE');
  if (!source.trim() || !(finite(quote.price) > 0) || !Number.isSafeInteger(quoteAt) || quoteAt <= 0 || quoteAt > input.triggerAt || !Number.isSafeInteger(receivedAt) || receivedAt <= 0 || quoteAt > receivedAt || receivedAt > input.triggerAt) missing.push('UNKNOWN_OR_INVALID_ORIGINAL_QUOTE');
  if (quoteAt !== null && input.triggerAt - quoteAt > 15000) missing.push('STALE_QUOTE');
  const conditions = (Array.isArray(input.conditions) ? input.conditions : []).map(c => ({id:text(c?.id),label:text(c?.label),value:finite(c?.value),threshold:finite(c?.threshold),operator:text(c?.operator),source:text(c?.source),updatedAt:finite(c?.updatedAt)}));
  const coverage=input.conditionCoverage||{};
  const conditionCoverage={schemaVersion:1,status:['complete','partial'].includes(coverage.status)?coverage.status:'unknown',scope:text(coverage.scope)||'unknown',
    producers:(Array.isArray(coverage.producers)?coverage.producers:[]).map(text),covered:(Array.isArray(coverage.covered)?coverage.covered:[]).map(text),
    missing:(Array.isArray(coverage.missing)?coverage.missing:[]).map(gap=>({id:text(typeof gap==='string'?gap:gap?.id),source:text(gap?.source)}))};
  if (conditionCoverage.status!=='complete'||(conditionCoverage.scope==='unknown'||!conditionCoverage.scope.trim())||!conditionCoverage.producers.length||conditionCoverage.producers.some(p=>!p.trim())||conditionCoverage.missing.length||!conditions.length||conditions.some(c => !c.id.trim()||!conditionCoverage.covered.includes(c.id)||c.value === null || c.threshold === null || !c.source.trim() || !Number.isSafeInteger(c.updatedAt) || c.updatedAt <= 0 || c.updatedAt > input.triggerAt||!['>','>=','<','<=','===','!=='].includes(c.operator))) missing.push('INCOMPLETE_TRIGGER_CONDITIONS');
  // Conditions are projected to selected scalar fields. Keep the objection
  // when re-reading a receipt, without persisting its arbitrary raw metadata.
  const denied='CONTRADICTORY_OR_LATE_SIGNAL_INPUT';
  if(deniedInput(input)||input.schemaVersion===2&&Array.isArray(input.missingReasons)&&
     input.missingReasons.includes(denied))missing.push(denied);
  const version = text(input.strategyVersion); if (!version.trim()) missing.push('UNKNOWN_STRATEGY_VERSION');
  const strategyDependencies=input.strategyDependencies||{status:'unknown',files:[],fingerprint:null};
  if(strategyDependencies.status!=='complete')missing.push('STRATEGY_DEPENDENCIES_UNVERIFIED');
  if (!Array.isArray(input.inputs?.bars) || !input.inputs.bars.length) missing.push('NO_FROZEN_KLINE');
  if (!input.inputs?.news?.originalEvidence) missing.push('NEWS_ORIGINAL_EVIDENCE_NOT_FROZEN');
  if (input.inputs?.qualityEvidence?.canNotify !== true) missing.push('QUOTE_USE_NOT_ELIGIBLE_OR_UNKNOWN');
  if (!text(input.risk?.invalidWhen).trim()) missing.push('NO_EXPLICIT_INVALIDATION_RULE');
  // Optional on schema 2: absent legacy metadata keeps its original payload/hash.
  // The central gate emits a small scalar projection, never its entire model or history state.
  let governance = {};
  if (input.governanceEvidence !== undefined && input.governanceEvidence !== null) {
    try {
      const raw = JSON.stringify(input.governanceEvidence);
      const aliases = { '后排涨停概率':'ztprob', '大单快速流入':'fastin', '趋势票':'trendsig', '涨停':'zt' };
      if (!input.governanceEvidence || typeof input.governanceEvidence !== 'object' || Array.isArray(input.governanceEvidence) ||
        input.governanceEvidence.schemaVersion !== 1 || Buffer.byteLength(raw) > 16 * 1024 ||
        input.governanceEvidence.scope !== 'central-governance-reservation' || input.governanceEvidence.code !== input.code ||
        input.governanceEvidence.type !== (aliases[input.type] || input.type) || typeof input.governanceEvidence.decision?.allow !== 'boolean' ||
        !Number.isSafeInteger(input.governanceEvidence.evaluatedAt) || !Number.isSafeInteger(input.capturedAt) ||
        input.capturedAt < input.triggerAt || input.governanceEvidence.evaluatedAt > input.capturedAt) throw Error('governance metadata');
      governance = { governanceEvidence: JSON.parse(raw) };
      if (governance.governanceEvidence.status !== 'complete' || governance.governanceEvidence.missing?.length) missing.push('INCOMPLETE_GOVERNANCE_RULES');
    } catch {
      governance = { governanceEvidence: { schemaVersion:1, status:'unavailable', missing:['GOVERNANCE_METADATA_INVALID_OR_OVERSIZE'] } };
      missing.push('GOVERNANCE_METADATA_UNAVAILABLE');
    }
  }
  const payload = snapshot({schemaVersion:2,mode:'production-signal-provenance',code:input.code,type:text(input.type),triggerAt:input.triggerAt,
    ...(Number.isSafeInteger(input.capturedAt) && input.capturedAt >= input.triggerAt ? {capturedAt:input.capturedAt} : {}),
    strategyVersion:version,strategyDependencies,recordKind:input.recordKind === 'trigger' ? 'trigger' : 'observation',supersedes:typeof input.supersedes === 'string' ? input.supersedes : null,
    quote:{price:finite(quote.price),pct:finite(quote.pct),quoteAt,receivedAt,quoteSource:source,quoteFreshness:text(quote.quoteFreshness),canTrade:quote.canTrade === true,...(negativeEvidence.length?{negativeEvidence}:{})},
    model:{value:finite(input.model?.value),kind:text(input.model?.kind)||'unknown',target:input.model?.target===null?null:text(input.model?.target)||'unknown',
      rankingValue:finite(input.model?.rankingValue),rankingKind:text(input.model?.rankingKind)||'unknown',calibrationCertified:false,...modelRestriction(input.model,input)},
    riseModel:{value:finite(input.riseModel?.value),kind:text(input.riseModel?.kind)||'unknown',target:input.riseModel?.target===null?null:text(input.riseModel?.target)||'unknown',source:text(input.riseModel?.source),calibrationCertified:false,...modelRestriction(input.riseModel,input)},
    conditions,conditionCoverage,...governance,inputs:input.inputs || {},supportingReasons:(input.supportingReasons || []).map(text),opposingReasons:(input.opposingReasons || []).map(text),
    risk:{text:text(input.risk?.text),stopLoss:text(input.risk?.stopLoss),invalidWhen:text(input.risk?.invalidWhen)},
    message:text(input.message),status:missing.length ? 'partial' : 'recorded',missingReasons:missing,canTrade:false});
  // Legacy archives omit this optional field and retain their original hash.
  // New receipts bind the actual producer's identity, never the current disk
  // version or a probability value inferred to be a model identifier.
  if(input.versionContext!==undefined||input.versionEvidence!==undefined){
    const versions=require('./release-provenance');
    try{
      if(input.versionContext!==undefined)payload.versionEvidence=versions.bindSignalVersionIdentity({context:input.versionContext,input:payload,
        strategyConfigHash:input.strategyConfigHash,learnedModelIdentity:input.learnedModelIdentity});
      else if(versions.validateSignalVersionIdentity(input.versionEvidence,payload))payload.versionEvidence=snapshot(input.versionEvidence);
      else throw Error('invalid version identity');
    }catch{
      payload.versionEvidence={schemaVersion:1,status:'unavailable',reason:'ORIGINAL_VERSION_BINDING_INVALID_OR_UNAVAILABLE',canTrade:false};
      payload.status='partial';if(!payload.missingReasons.includes('INVALID_VERSION_IDENTITY_BINDING'))payload.missingReasons.push('INVALID_VERSION_IDENTITY_BINDING');
    }
  }
  const serialized=JSON.stringify(payload);
  if(Buffer.byteLength(serialized)>512*1024)throw Error('信号证据超过512KiB或不是JSON');
  const evidenceFingerprint = crypto.createHash('sha256').update(serialized).digest('hex');
  const evidence=deepFreeze({...payload,signalId:evidenceFingerprint,evidenceFingerprint});
  sealedProductionEvidence.add(evidence);
  return evidence;
}
function validateProductionSignalEvidence(evidence) {
  if (!evidence || evidence.schemaVersion !== 2 || evidence.mode !== 'production-signal-provenance' || evidence.canTrade !== false || !/^[a-f0-9]{64}$/.test(evidence.signalId || '') || !/^\d{6}$/.test(evidence.code||'') || !Number.isSafeInteger(evidence.triggerAt) || evidence.triggerAt<=0 || !['trigger','observation'].includes(evidence.recordKind) || !Array.isArray(evidence.conditions) || !Array.isArray(evidence.missingReasons) || !['partial','recorded'].includes(evidence.status)) return {ok:false,reason:'生产信号证据结构无效'};
  if(verifiedProductionEvidence.has(evidence))return {ok:true,signalId:evidence.signalId};
  const {signalId,evidenceFingerprint,...payload} = evidence;
  if(signalId!==evidenceFingerprint||sha256(payload)!==evidenceFingerprint)return {ok:false,reason:'生产信号证据指纹不匹配'};
  if(sealedProductionEvidence.has(evidence))verifiedProductionEvidence.add(evidence);
  return {ok:true,signalId};
}
// Integrity is not semantic completeness or financial truth. Preserve legacy
// archive hashes; report current review separately and never grant permissions.
function reviewProductionSignalEvidence(evidence) {
  const flags={canTrade:false,canNotify:false,providerVerified:false,calibrationCertified:false};
  const integrity=validateProductionSignalEvidence(evidence).ok;
  if(!integrity)return {...flags,integrity:false,status:'invalid',missingReasons:['INVALID_EVIDENCE_INTEGRITY']};
  try {
    const rebuilt=createProductionSignalEvidence(evidence);
    const reasons=new Set([...evidence.missingReasons,...rebuilt.missingReasons]);
    if(evidence.model?.calibrationCertified!==false||evidence.riseModel?.calibrationCertified!==false)reasons.add('UNSUPPORTED_CALIBRATION_CLAIM');
    const predictionVetoes=['model','riseModel'].filter(k=>rebuilt[k]?.sourceVeto===true);
    const contradictions=evidence.status==='recorded'&&(rebuilt.status!=='recorded'||reasons.size>0);
    return {...flags,integrity:true,...(predictionVetoes.length?{predictionVetoes}:{}),status:contradictions?'contradiction':evidence.status==='partial'||reasons.size?'partial':'recorded',missingReasons:[...reasons]};
  }catch{return {...flags,integrity:true,status:'invalid',missingReasons:['EVIDENCE_REVIEW_FAILED']};}
}
module.exports = { reviewProductionSignalEvidence, createSignalEvidence, validateSignalEvidence, bindPaperIntent, createProductionSignalEvidence, validateProductionSignalEvidence, immutableSnapshot:value=>deepFreeze(snapshot(value)) };
