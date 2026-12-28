'use strict';
// SYS42. Owner-only, read-only archive query. Do not call a scanner, model,
// market provider, scheduler, account service or a notification producer here.
const path=require('node:path'),crypto=require('node:crypto');
const {aShareCalendarDate:day,isAShareCalendarDate:date}=require('./a-share-calendar');
const {clock,check,text,unpack,fullHash}=require('./strategy-match-receipts');
const store=require('./research-workspace-store');
const {reviewProductionSignalEvidence}=require('./signal-evidence-chain');
const {verifiedRuleObservation}=require('./research-workspace-decision');
const flags={...store.FLAGS,canTrain:false,liveCertified:false,fullMarketCertified:false,allStrategyEngines:false};
const sha=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const symbol=c=>typeof c==='string'&&/^\d{6}$/.test(c);
const before=(t,end)=>clock(t)&&t<=end;
const list=a=>Array.isArray(a)?a:[];
// Whitelist only condition-level facts. The source row and the private
// inputs around it can contain account information and never leave storage.
function condition(c,until){
 const value=Number.isFinite(c?.value)?c.value:null,threshold=Number.isFinite(c?.threshold)?c.threshold:null;
 return {id:text(c?.id),text:text(typeof c==='string'?c:c?.label||c?.text||c?.name||c?.field),
  ...(value==null?{}:{value}),...(threshold==null?{}:{threshold}),
  ...(['<','>','<=','>=','=','==','===','between'].includes(c?.operator)?{operator:c.operator}:{}),
  ...(before(c?.updatedAt,until)?{updatedAt:c.updatedAt}:{}),...(text(c?.source)?{source:text(c.source)}:{})};
}
const conditions=rows=>list(rows);
const signalLimit=120000;
const pageBytes=2*1024*1024;
const dayLedger=(root,d,now)=>store.readEventReceipt(path.join(store.privateRoot(root),d),{asOf:now});
function originalMatchSource(row,at){
 if(!require('./historical-market-receipt').historicalReceiptOK(row,at))return false;
 const {researchInstant}=require('./observed-market-timing');
 function allowed(layer){
  return !['validUntil','expiresAt'].some(k=>Object.hasOwn(layer,k)&&!(researchInstant(layer[k])>at))&&
   Object.entries(store.FLAGS).every(([k,v])=>!Object.hasOwn(layer,k)||layer[k]===v)&&
   ['quality','feed','sourceReceipt','provenance'].every(k=>layer[k]==null||allowed(layer[k]));
 }
 return allowed(row);
}
function rowDetail(type,input,now){
 const {code,at,reference}=input;
 check(symbol(code)&&before(at,now)&&fullHash(reference));
 const entries=list(input.conditions);
 check(entries.length<=1024);
 const items=entries.map(v=>condition(v,at));
 const quoteAt=before(input.quoteAt,at)?input.quoteAt:null;
 const source=text(input.source),version=text(input.version);
 const identity=text(input.strategyId);
 const missing=!!input.incomplete||!identity||!source||!version||!text(input.quality)||!text(input.risk)||quoteAt===null||!items.length||items.some(c=>!c.id||!c.text);
 const signal={kind:type,strategyId:identity,label:text(input.label),version,at,quoteAt,
   receivedAt:quoteAt&&before(input.receivedAt,at)&&input.receivedAt>=quoteAt?input.receivedAt:null,
   feedAt:before(input.feedAt,at)?input.feedAt:null,source,quality:text(input.quality),risk:text(input.risk),
   window:text(input.window),reference,sourceId:text(input.sourceId),conditions:items,
   basisDay:date(input.basisDay)?input.basisDay:null,state:text(input.state),incomplete:missing};
 return {code,name:text(input.name),signal:{...signal,id:sha([code,signal])}};
}
function collectSix(out,bucket,ref){
 check(bucket.type==='quant-six'&&fullHash(ref)&&bucket.checksum===ref&&Array.isArray(bucket.rows)&&
  Number.isSafeInteger(bucket.total)&&bucket.total>=bucket.rows.length&&bucket.rows.length<=8000);
 const seen=new Set();
 for(const row of bucket.rows){
  const [code,name,quoteAt,receivedAt,source,risk,blocked,hits,basisDay]=row;
  check(!seen.has(code)&&before(quoteAt,receivedAt)&&before(receivedAt,bucket.asOf)&&day(quoteAt)===day(bucket.asOf)&&
    (basisDay==null||date(basisDay)&&basisDay<=day(bucket.asOf))&&typeof blocked==='boolean'&&
    text(source)&&Array.isArray(hits)&&hits.length>0&&hits.length<=6);
  seen.add(code);
  const ids=new Set();
  for(const [id,label] of hits){
   check(typeof id==='string'&&/^[1-6]$/.test(id)&&!ids.has(id)&&text(label));ids.add(id);
   out.add('quant',{code,name,strategyId:'quant-six/'+id,label,version:bucket.version,
     at:bucket.asOf,quoteAt,receivedAt,source,quality:'原扫描报价，未独立认证',risk:blocked?'原规则拦截':risk,
     conditions:[{id,text:label}],reference:ref,basisDay,window:'六条件原扫描'});
  }
 }
 if(bucket.complete!==true)out.gap();
 out.observe();
}
function quantitative(out,{historyRoot,displayFile,tradeDate,now},budget){
 const seen=new Set();
 if(historyRoot){
  const journal=dayLedger(historyRoot,tradeDate,now);
  for(const event of journal.rows){
   const r=event.data;
   check(event.kind==='diagnostic'&&r.type==='quant-match-publication-v1'&&r.day===tradeDate&&
     Object.entries(store.FLAGS).every(([k,v])=>r[k]===v)&&originalMatchSource(r,r.asOf)&&
     originalMatchSource(r.receipt,r.asOf)&&
     day(r.asOf)===tradeDate&&before(r.asOf,event.recordedAt)&&event.requestId==='six_'+r.checksum&&!seen.has(r.checksum));
   const bucket=unpack(r.receipt,budget);
   // Completeness here is about the universe covered by the scan. Even a
   // partial scan can have genuine hits, never a verified whole-market zero.
   const {complete,...publication}=bucket;
   check(bucket.asOf===r.asOf&&fullHash(bucket.version)&&typeof complete==='boolean'&&originalMatchSource(publication,r.asOf));
   collectSix(out,bucket,r.checksum);seen.add(r.checksum);
  }
 }
 if(!displayFile)return;
 // Reuse v2 integrity, mode, source day and denominator checks. Its in-memory
 // page tokens are local to this read, never exposed as the history cursor.
 const display=require('./v6-matches-snapshot').createV6MatchesSnapshotStore({file:displayFile});
 let p=display.page({limit:100});
 if(!p.ok){if(p.archiveStatus==='read-failed')out.gap();return;}
 if(day(p.asOf)!==tradeDate||p.asOf>now||seen.has(p.matchArchiveChecksum))return;
 if(p.snapshotDay!==tradeDate||!fullHash(p.matchArchiveChecksum)){out.gap();return;}
 const rows=[];
 for(;;){
  check(p.ok&&p.offset===rows.length);
  for(const r of p.items)rows.push([r.code,r.name,r.quoteAt,r.receivedAt,r.quoteSource,r.riskLevel,r.blocked,
    r.hit.map(h=>[h.id,h.text]),r.historyThrough]);
  if(!p.hasMore)break;
  p=display.page({limit:100,cursor:p.nextCursor});
 }
 check(rows.length===p.totalStocks);
 collectSix(out,{type:'quant-six',checksum:p.matchArchiveChecksum,rows,version:null,
  asOf:p.asOf,total:p.totalScanned,complete:p.completeForScope},p.matchArchiveChecksum);
}
function publications(out,{dailyRoot,tradeDate,now}){
 const events=dayLedger(dailyRoot,tradeDate,now).rows;
 const verified=new Set(require('./pick-producer-freeze').verifiedProducerPublications(events,tradeDate,now));
 const withdrawn=new Set();
 for(const {data} of verified){
  for(const v of list(data.withdrawn))withdrawn.add(v.from+'|'+v.signalId);
 }
 for(const event of events){
  const d=event.data;
  if(!['daily-pick-freeze','daily-pick-producer-freeze'].includes(d.type))continue;
  if(d.type==='daily-pick-producer-freeze'&&!verified.has(event)){out.gap();continue;}
  check(d.day===tradeDate&&event.kind==='diagnostic');
  if(d.type==='daily-pick-freeze'){
   check(before(d.at,event.recordedAt)&&day(d.at)===tradeDate&&Array.isArray(d.selected));
   if(d.selected.length&&!require('./daily-pick-review').originalDecisionFreeze(d,event.recordedAt)){out.gap();continue;}
   for(const r of d.selected){
    check(r.role==='selected'&&fullHash(r.decisionId));
    const strategies=list(r.strategies);
    for(const s of strategies.length?strategies:[{id:'central-selection',label:'决策中心入选'}]){
     out.add('decision',{code:r.code,name:r.name,at:d.at,quoteAt:r.quoteAt,receivedAt:r.receivedAt,
      source:r.source,quality:'决策冻结报价',strategyId:s.id,label:s.label,version:s.version||d.rule||null,
      conditions:conditions(r.evidence),reference:event.hash,sourceId:r.decisionId,window:'原始决策入选',
      risk:list(r.opposition).length?'存在反对意见':null,incomplete:true});
    }
   }
  }else{
   check(before(d.capturedAt,event.recordedAt)&&Array.isArray(d.rows)&&d.rows.length===d.sourceRowCount&&text(d.producer));
   for(const r of d.rows){
    if(r.sourceDay!==tradeDate||!require('./pick-producer-freeze').originalSelectionEligible(r,d)){out.gap();continue;}
    const raw=r.raw;
    check(raw?.code===r.code&&fullHash(r.signalId)&&fullHash(r.inputHash)&&
     store.digest([d.producer,r.sourceDay,r.code,d.strategyVersion,r.inputHash])===r.signalId);
    const revoked=withdrawn.has(event.hash+'|'+r.signalId);
    const original=conditions(raw.conditionEvidence);
    const hits=original.length?original:conditions(raw.hit);
    out.add('pool',{code:r.code,name:raw.name,at:d.capturedAt,source:raw.quoteSource||r.researchEvidence?.source,
     quoteAt:raw.quoteAt,receivedAt:raw.receivedAt,strategyId:d.producer,label:raw.strategyName||d.producer,
     version:d.strategyVersion,conditions:hits,window:'选股池原发布',quality:'原始发布记录',
     basisDay:r.sourceDay,feedAt:r.researchEvidence?.receivedAt,
     risk:raw.riskLevel||raw.risk,reference:event.hash,sourceId:r.signalId,
     state:revoked?'已被后续名单撤回':d.outOfOrder?'迟到发布，未替换名单':'原时点入选',
     incomplete:d.outOfOrder===true||raw.conditionCoverage?.status!=='complete'});
   }
   if(!d.completePublishedList)out.gap();
  }
  out.observe();
 }
}
function triggers(out,{signalRoot,tradeDate,now}){
 const result=require('./production-signal-journal').readSignalDay(signalRoot,tradeDate,now,event=>{
  const e=event.evidence,review=reviewProductionSignalEvidence(e);
  if(!review.integrity||!['recorded','partial'].includes(review.status)){out.gap();return;}
  const q=e.quote;
  // Preserve the archived trigger and its conditions even when its quote is
  // unusable. A use restriction alone does not withdraw a historical print.
  const declarations=list(q.negativeEvidence);
  const restricted=declarations.length>0&&declarations.every(k=>k==='use:canNotify'||k==='use:tradable');
  const invalid=review.missingReasons.some(k=>k==='STALE_QUOTE'||k==='UNKNOWN_OR_INVALID_ORIGINAL_QUOTE'||
    k==='CONTRADICTORY_OR_FORBIDDEN_ORIGINAL_QUOTE'&&!restricted);
  if(invalid)out.gap();
  out.add('signal',{code:e.code,name:e.inputs?.metrics?.originalRecord?.name,at:e.triggerAt,
   window:e.recordKind==='trigger'?'盘中触发':'原始信号观察',strategyId:e.type,label:e.type,version:e.strategyVersion,
   conditions:conditions(e.conditions),risk:e.risk?.text,reference:event.archiveHash,sourceId:e.signalId,
   quoteAt:q.quoteAt,receivedAt:q.receivedAt,source:q.quoteSource,quality:invalid?'原报价不可用':q.quoteFreshness,
   state:invalid?'历史记录，报价无效或过期':restricted?'历史记录，用途受限':review.status==='partial'?'部分依据缺失':'已封存',
   incomplete:invalid||review.status!=='recorded'});
 });
 if(result.available&&result.count)out.observe(result.count);
}
function screens(out,events,tradeDate,budget){
 // On a screen provenance is the named input list, not a nested receipt.
 const original=(row,at,stock=false)=>{
  const {provenance,...record}=row;
  if(stock){
   // Rejected means the stock failed the screen, not a rejected receipt.
   if(!['selected','rejected','unknown'].includes(record.status))return false;
   delete record.status;
  }
  return !!text(provenance)&&originalMatchSource(record,at);
 };
 for(const e of events){
  const d=e.data;
  if(e.kind!=='screen')continue;
  const signalAt=d.matchAsOf??d.asOf;
  check(before(signalAt,d.asOf));
  if(day(signalAt)!==tradeDate)continue;
  check(before(d.asOf,e.recordedAt)&&Array.isArray(d.rows)&&d.rows.length===d.total&&
    Object.entries(store.FLAGS).every(([k,v])=>d[k]===v)&&d.inputListRecorded===true&&
    original(d,d.asOf));
  out.observe();
  if(!d.matchReceipt){
   check(!Object.hasOwn(d,'matchReceipt')&&(!Object.hasOwn(d,'matchAsOf')||d.matchReceiptStatus==='unavailable'));
   // Old reports contain only the highest-ranked drivers. Their recorded
   // selection remains visible without inventing missing individual hits.
   out.gap();
   for(const r of d.rows)if(r.status==='selected')out.add('screen',{code:r.symbol,name:r.name,
    at:signalAt,label:'旧筛选入选',version:d.strategyBinding?.version,window:'旧筛选，仅存主要驱动',
    source:r.provenance,conditions:conditions(r.conditions),reference:e.hash,incomplete:true});
   continue;
  }
  const receipt=unpack(d.matchReceipt,budget);
  check(receipt.type==='original-screen-matches'&&fullHash(receipt.configHash)&&receipt.configHash===d.strategyBinding?.configHash&&
    d.matchAsOf===signalAt&&receipt.asOf===signalAt&&day(receipt.asOf)===tradeDate&&receipt.symbols?.length===d.total&&
    !Object.hasOwn(d,'matchReceiptStatus')&&text(d.strategyBinding.version)&&
    (!Object.hasOwn(receipt,'inputHash')||receipt.inputHash===store.digest([d.strategyBinding,d.rows])));
  for(const [index,pair] of receipt.symbols.entries()){
   const [code,r]=pair,raw=d.rows[index];
   check(symbol(code)&&code===raw.symbol&&raw.rank===index+1&&raw.provenance===d.provenance&&
     original(raw,d.asOf,true));
   if(!r){out.gap();continue;}
   if(r.unknown)out.gap();
   check(r.status===raw.status&&Array.isArray(r.groups)&&(r.feedAt==null||before(r.feedAt,signalAt))&&
    (r.basisDay==null||date(r.basisDay)&&r.basisDay<=tradeDate));
   for(const [kind,id,label,version,hits,window,warning] of r.groups){
    check(['strategy','playbook','pattern','ladder','early'].includes(kind)&&
       text(id)&&text(label)&&text(version)&&Array.isArray(hits)&&hits.length&&
       (kind!=='strategy'||version===d.strategyBinding.version||version===d.strategyBinding.configHash));
    out.add('screen',{code,name:raw.name,at:receipt.asOf,source:r.source,feedAt:r.feedAt,basisDay:r.basisDay,
      quality:r.quality,risk:warning?'风险形态':r.risk==='blocked'?'风险规则拦截':r.risk==='passed'?'原风险检查通过':null,
      strategyId:id,version,label,window:window||'研究筛选',state:{selected:'原筛选入选',rejected:'未入选',unknown:'筛选依据不足'}[r.status],
      conditions:hits.map(([id,text])=>({id,text})),reference:e.hash,sourceId:kind});
   }
  }
 }
}
function analyses(out,events,tradeDate){
 const {analysisReceipt}=require('./strategy-analysis-receipt');
 const reads=require('./research-storage-review').classifyAnalysisReads(events);
 for(const e of events){
  const run=e.data;
  if(e.kind!=='analysis'||run.tradeDate!==tradeDate)continue;
  if(reads.get(e.hash)?.numericalEvaluation!=='available'||!before(run.asOf,e.recordedAt)||
    run.canTrade!==false||run.canNotify!==false||run.researchOnly!==true){out.gap();continue;}
  const originalHit=analysisReceipt(run);
  if(!originalHit){out.gap();continue;}
  out.observe();
  const common={code:run.symbol,name:run.name,at:run.asOf,reference:e.hash,source:run.provider,
    basisDay:tradeDate,quality:'原始日线研究，未独立认证',window:'研究判断，按原交易日列示'};
  for(const sys of run.systems){
   if(sys.verdict==='unknown'){out.gap();continue;}
   if(sys.verdict!=='pass')continue;
   const hits=originalHit(sys);
   if(!hits){out.gap();continue;}
   out.add('analysis',{...common,strategyId:sys.id,label:sys.label,version:sys.version,conditions:conditions(hits)});
  }
  const frozen=verifiedRuleObservation({...run,recordedAt:e.recordedAt});
  if(!frozen){out.gap();continue;}
  const byId=new Map(run.conditions.map(c=>[c.id,c]));
  for(const r of frozen.evaluations){
   if(r.status==='insufficient_data'){out.gap();continue;}
   if(r.status!=='research_candidate')continue;
   out.add('rules',{...common,strategyId:r.id,label:r.name,version:r.version,sourceId:frozen.receiptHash,
    window:'三十六战法研究观察',conditions:conditions(r.conditionIds.map(id=>byId.get(id)))});
  }
 }
}
function readStrategyMatches(options){
 const {tradeDate,now,workspaceRoot,limit=25,offset=0,expectedSnapshot}=options;
 check(date(tradeDate)&&clock(now)&&now<=Date.now()&&tradeDate<=day(now)&&Number.isSafeInteger(limit)&&limit>=1&&limit<=100&&
  Number.isSafeInteger(offset)&&offset>=0&&offset<10000&&(!offset||fullHash(expectedSnapshot)));
 const stocks=new Map(),sources=[],seen=new Set(),budget={remaining:80*1024*1024};
 let totalSignals=0,incompleteSignals=0,materialized=0;
 function read(source,run){
  let runs=0,gaps=0,unavailable=false;
  const collected=[];
  try{
   run({observe:(n=1)=>{runs+=n;},gap:(n=1)=>{gaps+=n;},add:(kind,input)=>{
    const row=rowDetail(kind,input,now);
    materialized+=Buffer.byteLength(JSON.stringify(row));
    if(materialized>64*1024*1024||totalSignals+collected.length>=signalLimit)
      throw Object.assign(Error('归档命中过多，请缩小原始查询范围'),{code:'MATCH_BUDGET'});
    collected.push(row);
   }});
  }catch(error){
   if(error?.code==='MATCH_BUDGET')throw error;
   // Never publish a partial prefix from a damaged source. Other original
   // journals remain readable and the failed source is explicitly unknown.
   unavailable=true;collected.length=0;runs=0;gaps=0;
  }
  let count=0;
  for(const {code,name,signal} of collected){
   if(seen.has(signal.id)){gaps++;continue;}
   seen.add(signal.id);
   if(!stocks.has(code))stocks.set(code,{code,name,signals:[]});
   const stock=stocks.get(code);
   if(!stock.name&&name)stock.name=name;
   stock.signals.push(signal);
   if(signal.incomplete)incompleteSignals++;
   totalSignals++;count++;
  }
  sources.push({source,runs,gaps,signals:count,status:unavailable?'unavailable':gaps?'partial':runs?'recorded':'not-found'});
 }
 read('quant',out=>quantitative(out,options,budget));
 read('pools',out=>publications(out,options));
 read('signals',out=>triggers(out,options));
 let events;
 try{events=store.readEventReceipt(workspaceRoot,{asOf:now}).rows;}catch{events=null;}
 read('screen',out=>{check(events);screens(out,events,tradeDate,budget);});
 read('analysis',out=>{check(events);analyses(out,events,tradeDate);});
 read('experiment',out=>{
   check(events);
   const result=require('./native-experiment-matches').readExperimentMatches(events,tradeDate,now);
   out.observe(result.runs);out.gap(result.unknown);
   for(const r of result.signals)out.add('experiment',r);
 });
 const rows=[...stocks.values()].sort((a,b)=>a.code.localeCompare(b.code));
 const fingerprint=crypto.createHash('sha256').update(JSON.stringify([tradeDate,sources]));
 for(const row of rows){
   row.signals.sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id));
   fingerprint.update(JSON.stringify(row));
 }
 const snapshotId=fingerprint.digest('hex');
 if(expectedSnapshot&&snapshotId!==expectedSnapshot||offset&&offset>=rows.length)
   return {ok:false,status:'snapshot-changed',error:'原档已更新，请从第一页重新读取'};
 const common={schemaVersion:1,scope:'strategies',tradeDate,snapshotId,sources,matchListComplete:false,
   completeForScope:false,incompleteSignals,...flags};
 if(!rows.length)return {...common,ok:true,status:'unavailable',totalStocks:null,totalSignals:null,
   offset:0,items:[],limit,hasMore:false,nextOffset:null,note:'没有可核实的原始命中，不能判定为零命中。'};
 const items=[];
 let bytes=0;
 for(const row of rows.slice(offset,offset+limit)){
  const size=Buffer.byteLength(JSON.stringify(row));
  if(size>pageBytes)throw Error('单股原档超过读取上限，无法完整显示');
  if(bytes+size>pageBytes)break;
  bytes+=size;
  items.push(row);
 }
 const end=offset+items.length,hasMore=end<rows.length;
 return {...common,ok:true,status:'recorded',totalStocks:rows.length,totalSignals,items,offset,limit,
   hasMore,nextOffset:hasMore?end:null,note:'仅统计可核对的归档命中，研究观察和历史回测均不代表当时可执行。'};
}
module.exports={readStrategyMatches};
