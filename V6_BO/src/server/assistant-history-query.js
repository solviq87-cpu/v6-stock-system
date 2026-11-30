'use strict';

const crypto=require('node:crypto');
const {MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const {ASSISTANT_REPORTS}=require('../core/investment-assistant-preferences');
const {normalizeAssistantDeliveryHistory}=require('./assistant-delivery-history');
const STAGES=new Set(['generated','pending-review','approved','queued','sending','gateway-accepted','failed','unknown',
  'expired','revoked','blocked','deduplicated','unavailable']);
const stamp=value=>Number.isSafeInteger(value)&&value>0&&value<=MAX_MARKET_INSTANT;
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
function invalid(){throw Object.assign(Error('历史查询条件无效，请核对编号、时间或页码。'),{code:'ASSISTANT_HISTORY_QUERY_INVALID',statusCode:400});}
function changed(){throw Object.assign(Error('历史记录已更新，请重新查询第一页。'),{code:'ASSISTANT_HISTORY_QUERY_CHANGED',statusCode:409});}
function unavailable(){throw Object.assign(Error('历史存储无法核验，未将读取失败当作空历史。'),{code:'ASSISTANT_HISTORY_QUERY_UNAVAILABLE',statusCode:503});}

function parameters(input={}){
  if(!input||typeof input!=='object'||Array.isArray(input)||
    ![Object.prototype,null].includes(Object.getPrototypeOf(input)))invalid();
  if(Object.keys(input).some(key=>!['limit','cursor','q','status','reportKey','fromAt','throughAt'].includes(key)))invalid();
  const out={limit:100,q:'',status:'',reportKey:'',fromAt:null,throughAt:null};
  for(const key of ['limit','fromAt','throughAt'])if(input[key]!==undefined&&input[key]!==''){
    const raw=input[key];
    if(typeof raw!=='number'&&!(typeof raw==='string'&&/^\d{1,16}$/.test(raw)))invalid();
    const value=Number(raw);
    if(key==='limit'?(!Number.isSafeInteger(value)||value<1||value>100):!stamp(value))invalid();
    out[key]=value;
  }
  for(const key of ['q','status','reportKey'])if(input[key]!==undefined){
    if(typeof input[key]!=='string')invalid();out[key]=input[key];
  }
  if(out.q&&!/^[a-f0-9]{1,64}$/.test(out.q)||out.status&&!STAGES.has(out.status)||
    out.reportKey&&!ASSISTANT_REPORTS.includes(out.reportKey)||
    out.fromAt!==null&&out.throughAt!==null&&out.fromAt>out.throughAt)invalid();
  if(input.cursor!==undefined&&(typeof input.cursor!=='string'||input.cursor.length>1024||
    input.cursor&&!/^[A-Za-z0-9_-]+$/.test(input.cursor)))invalid();
  return {query:out,cursor:input.cursor||''};
}

function metadata(row){
  const result=Object.fromEntries(['eventId','messageId','reportKey','day','createdAt','at','expiresAt','sequence','status','reason','gatewayAccepted']
    .map(key=>[key,row[key]]));
  result.receiverConfirmed=false;
  const policy=row.policy||{};
  result.policy=Object.fromEntries(['eventId','sourceMessageId','priority','ruleVersion'].filter(key=>policy[key]!==undefined).map(key=>[key,policy[key]]));
  // Only the fields needed to display an already-bound original event change.
  // Owners, raw source records, notification bodies and channel data stay private.
  if(policy.sourcePolicy)result.policy.sourcePolicy=Object.fromEntries(
    ['schemaVersion','eventId','messageId','eventVersion','phase'].map(key=>[key,policy.sourcePolicy[key]]));
  if(policy.deliveryScope)result.policy.deliveryScope=Object.fromEntries(
    ['schemaVersion','eventVersion','change'].map(key=>[key,policy.deliveryScope[key]]));
  return result;
}

function queryAssistantHistory(raw,{index,query:input={}}={}){
  const {query,cursor}=parameters(input);
  if(index===undefined)unavailable();
  const history=normalizeAssistantDeliveryHistory(raw,{index});
  if(!history)unavailable();
  const queryDigest=hash(query);
  let offset=0;
  if(cursor){
    let parsed;
    try{parsed=JSON.parse(Buffer.from(cursor,'base64url').toString('utf8'));}catch{invalid();}
    if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)||
      Object.keys(parsed).sort().join(',')!=='digest,offset,query,schemaVersion'||parsed.schemaVersion!==1||
      !/^[a-f0-9]{64}$/.test(parsed.digest||'')||!/^[a-f0-9]{64}$/.test(parsed.query||'')||
      !Number.isSafeInteger(parsed.offset)||parsed.offset<1)invalid();
    if(parsed.digest!==history.digest||parsed.query!==queryDigest)changed();
    offset=parsed.offset;
  }
  const captured=[...Object.values(history.legacyIndex.entries),...history.records];
  const matched=captured.filter(row=>(!query.q||row.eventId.includes(query.q)||row.messageId.includes(query.q))&&
    (!query.status||row.status===query.status)&&(!query.reportKey||row.reportKey===query.reportKey)&&
    (query.fromAt===null||row.at>=query.fromAt)&&(query.throughAt===null||row.at<=query.throughAt))
    .sort((a,b)=>b.at-a.at||b.sequence-a.sequence||a.eventId.localeCompare(b.eventId)||a.messageId.localeCompare(b.messageId));
  if(offset>matched.length)invalid();
  const end=Math.min(offset+query.limit,matched.length),rows=matched.slice(offset,end).map(metadata);
  return {ok:true,readOnly:true,canTrade:false,schemaVersion:1,scope:history.scope,coverage:{...history.coverage},
    wholeHistoryComplete:false,priorHistory:'unknown',query,archiveRevision:history.revision,archiveDigest:history.digest,
    capturedTransitions:captured.length,matchedTransitions:matched.length,offset,rows,
    nextCursor:end<matched.length?Buffer.from(JSON.stringify({schemaVersion:1,digest:history.digest,query:queryDigest,offset:end})).toString('base64url'):null,
    receiverConfirmed:false};
}

module.exports={queryAssistantHistory};
