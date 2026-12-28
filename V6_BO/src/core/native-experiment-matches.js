'use strict';
// SYS42. This is an index of passes that actually occurred in a registered
// historical replay. No live observation, current evaluator or fill is used
// as a substitute for an original signal.
const S=require('./research-workspace-store');
const {universeObservation}=require('./historical-universe');
const {researchInstant}=require('./observed-market-timing');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const {contextVisible}=require('../strategy/research-context-evidence');
// Slot order is part of the v1 archive. Validate it against the archived
// systems instead of silently reinterpreting an old slot with today's pack.
const systems=['fourteen','bazi','gpt','python'];
const labels=['十四条','八字','GPT 组合','Python 三轮'];
const flags={...S.FLAGS,historicalOnly:true,canTrain:false,verifiedLive:false,rankingAuthorized:false};
const safe=x=>typeof x==='string'&&x.trim()&&x.length<=500&&!/[\x00-\x1f\x7f]|https?:\/\/|(?:token|password|secret|api.?key|authorization|cookie)\s*[:=]/i.test(x)?x:null;
const sealed=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const entry=(id,text)=>({id:safe(id),text:safe(text)});
const known=x=>Number.isSafeInteger(x)&&x>0;
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const requireMatch=ok=>{if(!ok)throw Error('原实验命中、策略依据或登记身份冲突');};

function passConditions(id,r,original){
 if(r.verdict!=='pass'||r.rejectedDataInputs?.length||r.sourceEvidenceVerified===false)return null;
 if(id==='fourteen'){
  const hits=original.fourteen?.filter(x=>x.ok&&!x.unknown);
  requireMatch(hits?.length>0&&hits.length===r.hits&&r.exclusionPending===false&&r.excluded?.length===0&&hits.some(x=>x.i===11));
  return hits.map(x=>entry(String(x.i),[x.name,x.note].filter(Boolean).join(' · ')));
 }
 if(id==='bazi'){
  requireMatch(r.evidenceComplete===true&&r.insufficient?.length===0&&r.criticalMissing?.length===0&&r.nativeVerdict==='可介入');
  const names={trend:'趋势',fund:'资金',position:'位置',support:'支撑'};
  return Object.entries(names).map(([key,label])=>{
   const dim=original.bazi?.[key];requireMatch(Number.isFinite(dim?.score));
   return entry(key,[label+' '+dim.score,dim.label,dim.why].filter(Boolean).join(' · '));
  });
 }
 if(id==='python'){
  requireMatch(r.rounds?.length===3&&r.rounds.every((x,i)=>x.round===i+1&&x.verdict==='pass'));
  return r.rounds.map(x=>entry(String(x.round),x.reason));
 }
 requireMatch(Number.isFinite(r.score));
 return [entry('finalScore','组合原评分 '+r.score),...(safe(r.regime)?[entry('regime',r.regime)]:[])];
}
function subConditions(sub,ev,registered){
 requireMatch(sub.configurationValid===true&&ev?.pass===true&&ev.configurationValid!==false&&
  sub.score===ev.score&&sub.adjusted===ev.adjusted&&ev.minScore===registered.minScore&&
  sub.name===registered.name&&sub.family===registered.family&&sub.strategyId===registered.strategyId&&ev.hits?.length>0);
 return [entry('score','原评分 '+sub.score+' · 原门槛 '+ev.minScore+' · 调整分 '+sub.adjusted),
  ...ev.hits.map(hit=>entry(hit.id,hit.label+' · 权重 '+hit.weight))];
}
// Registration can have an earlier cutoff than the retrospective daily
// evaluator. Only the actual inputs of this program can attest its pass.
function inSignalWindow(layer,cutoff){
 for(const k of ['asOf','decisionAt','revisedAt','capturedAt','publishedAt','generatedAt',
   'firstObservedAt','priceKnownAt','amountKnownAt','quoteAt']){
  if(layer[k]==null)continue;
  const at=researchInstant(layer[k]);if(at===null||at>cutoff)return false;
 }
 // validUntil includes the last usable instant. expiresAt is the first
 // expired instant, as for the native daily bar. Neither can extend the other.
 for(const k of ['validUntil','expiresAt']){
  if(layer[k]==null)continue;
  const end=researchInstant(layer[k]);
  if(end===null||(k==='expiresAt'?end<=cutoff:end<cutoff))return false;
 }
 return true;
}
function visibleReceipt(value,cutoff,nested=false){
 let visited=0;
 function inspect(layer,depth=0){
  if(!layer||typeof layer!=='object')return true;
  if(++visited>20000||depth>12)return false;
  if(Array.isArray(layer))return layer.every(x=>inspect(x,depth+1));
  if(!contextVisible(layer,cutoff)||!inSignalWindow(layer,cutoff)||
    marketEvidenceAdverse(layer,{historical:true})||layer.partial===true||
    ['status','state','feedStatus','evidenceStatus'].some(k=>/^(?:partial|incomplete|invalid|unfinished)$/i.test(layer[k])))return false;
  // A shared snapshot includes other strategies. Only enter a complete
  // subtree when it belongs to the program under review.
  const children=nested?Object.values(layer):[layer.quality,layer.feed,layer.sourceReceipt];
  return children.every(x=>inspect(x,depth+1));
 }
 return inspect(value);
}
function visibleProgram(id,original,cutoff){
 if(!original)return false;
 const ctx=original.context;
 if(id==='python')return visibleReceipt(original.python,cutoff,true);
 if(!visibleReceipt(ctx,cutoff))return false;
 const rows=id==='gpt'?[ctx.gptSnapshot,ctx.market]:id==='bazi'?[ctx.fundDays,ctx.sectorInfo]:
  [ctx.fourteenEvidence,ctx.sector,ctx.auction,ctx.profitRatio];
 return rows.every(x=>visibleReceipt(x,cutoff,true));
}
// Use the signal session only. A later entry gate or an actual paper fill is
// neither necessary nor sufficient for a research match. Do not reclassify
// ST, suspended or explicitly ineligible evidence as an admitted security.
function securityAt(history,reg,stock,bar,symbol,date,quoteAt,cutoff){
 const {barVisibleAt}=require('./native-strategy-daily-runner');
 const state=k=>bar[k]===undefined?stock[k]:bar[k];
 // history.asOf is the valuation date of the entire series. Do not
 // reinterpret it as a timestamp for every individual historical session.
 return inSignalWindow({decisionAt:history.decisionAt,validUntil:history.validUntil,expiresAt:history.expiresAt},cutoff)&&
  [history.quality,history.feed,history.sourceReceipt,stock,bar].every(x=>visibleReceipt(x,cutoff))&&
  [history,stock,bar].every(row=>!marketEvidenceAdverse(row,{historical:true}))&&
  [undefined,false].includes(state('isST'))&&[undefined,false].includes(state('suspended'))&&
  [undefined,true].includes(state('tradable'))&&
  (bar.quoteAt==null||quoteAt!==null&&quoteAt>=Date.parse(date+'T00:00:00+08:00')&&quoteAt<=cutoff)&&
  barVisibleAt(bar,symbol,date,['fixture','simulated'].includes(history.source),cutoff)&&
  universeObservation(reg.data.configuration.universeHistory??history.universeHistory,symbol,date).eligible;
}

// The same condition list can recur across hundreds of stocks and days.
// Dictionary references keep it exact, without per-hit copies of rule text.
// Buckets use the ORIGINAL registered symbol order and frozen program slots.
// Only the positive evidence is added. Absences and unknowns are distinct.
function archiveExperimentMatches(reg,report,native,history,captured){
 const {symbols,dates}=reg.data.scope,subs=report.strategyRegistry.gptSubStrategies;
 const days=Object.fromEntries(dates.map(date=>[date,{unknown:false,rows:[]}]));
 const dictionary={},groups=new Map();
 function ref(conditions){
  const key=JSON.stringify(conditions);
  if(!groups.has(key)){dictionary[groups.size]=conditions;groups.set(key,groups.size);}
  return groups.get(key);
 }
 requireMatch(native.details.length===symbols.length*dates.length&&native.signals.length===native.details.length*systems.length);
 for(const [i,cell] of native.details.entries()){
  const si=Math.floor(i/dates.length),di=i%dates.length,stock=history.stocks[si],bar=stock.bars[di];
  const {symbol,date,results}=cell,subRows=native.subStrategyDetails[i].subStrategies;
  requireMatch(symbol===symbols[si]&&date===dates[di]&&subRows.length===subs.length);
  const bucket=days[date],passes=[];
  const original=captured.get(symbol+'/'+date),cutoff=Math.min(reg.data.researchAt,Date.parse(date+'T23:59:59.999+08:00'));
  const gptVisible=visibleProgram('gpt',original,cutoff);
  for(const [slot,id] of systems.entries()){
   const signal=native.signals[i*systems.length+slot],r=results[id];
   requireMatch(signal.system===id&&signal.symbol===symbol&&signal.date===date&&signal.verdict===r.verdict&&
    signal.evaluatorVersion===report.nativeEvaluatorVersions[slot]?.version);
   if(r.verdict==='unknown')bucket.unknown=true;
   if(r.verdict!=='pass')continue;
   const conditions=(id==='gpt'?gptVisible:visibleProgram(id,original,cutoff))&&passConditions(id,r,original);
   if(conditions?.length)passes.push([slot,conditions]);else bucket.unknown=true;
  }
  for(const sub of subRows){
   if(sub.verdict==='unknown')bucket.unknown=true;
   if(sub.verdict!=='pass')continue;
   if(!gptVisible||results.gpt.rejectedDataInputs?.length){bucket.unknown=true;continue;}
   // Native rows are ordered by adjusted score, not by pack slot.
   const j=subs.findIndex(x=>x.identity===sub.identity);
   requireMatch(j>=0);
   passes.push([systems.length+j,subConditions(sub,original.gpt?.find(x=>x.strategyIdentity===sub.identity),subs[j])]);
  }
  if(!passes.length)continue;
  const quoteAt=researchInstant(bar.quoteAt);
  if(!securityAt(history,reg,stock,bar,symbol,date,quoteAt,cutoff)){bucket.unknown=true;continue;}
  const name=safe(stock.name)||safe(original?.context?.name);
  bucket.rows.push([si,name,quoteAt,passes.map(([slot,conditions])=>[slot,ref(conditions)])]);
 }
 const index={schemaVersion:1,registrationId:reg.hash,reportHash:S.digest(report),dictionary,days,...flags};
 return {...index,receiptHash:S.digest(index)};
}

function programs(report){
 const registry=report.strategyRegistry;
 const all=systems.map((id,i)=>{
  const row=report.nativeEvaluatorVersions[i];
  requireMatch(row.id===id&&safe(row.version)&&registry.systems[i]?.system===id);
  return {strategyId:id,label:labels[i],version:row.version};
 });
 for(const sub of registry.gptSubStrategies){
  // The legacy pack has no formal ids. Retain its own strategyIdentity string.
  const strategyId=sub.strategyId??sub.identity;
  requireMatch(safe(strategyId)&&safe(sub.name));
  all.push({strategyId,label:sub.name,version:safe(registry.packVersion)});
 }
 requireMatch(new Set(all.map(x=>x.strategyId)).size===all.length);
 return all;
}
function originalEvent(e){
 const {hash,...body}=e;
 return sealed(hash)&&S.digest(body)===hash&&S.digest({kind:e.kind,data:e.data})===e.inputHash&&
  Object.entries(S.FLAGS).every(([key,value])=>e[key]===value)&&e.data.historicalOnly===true&&
  ['canTrain','canTrade','canNotify','verifiedLive','rankingAuthorized','autoPromotion','productionWeightsChanged'].every(key=>!Object.hasOwn(e.data,key)||e.data[key]===false);
}
function projectDay(reg,done,day){
 const {symbols,dates}=reg.data.scope,{report,matches}=done.data;
 requireMatch(reg.data.scope.systems.length===systems.length&&systems.every((id,i)=>{
  const registered=reg.data.scope.systems[i];
  return registered.id===id&&sealed(registered.programFingerprint)&&registered.programFingerprint===reg.data.implementation.fingerprint;
 }));
 requireMatch(plain(matches)&&matches.schemaVersion===1&&matches.registrationId===reg.hash&&
  Object.entries(flags).every(([k,v])=>matches[k]===v)&&matches.reportHash===S.digest(report));
 const {receiptHash,...body}=matches;
 requireMatch(S.digest(body)===receiptHash&&plain(matches.dictionary)&&plain(matches.days)&&
  dates.length===Object.keys(matches.days).length&&dates.every(d=>Object.hasOwn(matches.days,d)));
 const {protocol,source,provider}=report.strategyComparison,start=reg.data.configuration.startDay;
 requireMatch(Number.isSafeInteger(start)&&start>=1&&start<dates.length&&
  protocol.signalStart===dates[start-1]&&protocol.signalEnd===dates.at(-2)&&protocol.valuationThrough===dates.at(-1)&&
  validDay(report.asOf)&&report.asOf>=dates.at(-1)&&
  Date.parse(report.asOf+'T15:00:00+08:00')<=reg.data.researchAt&&report.audit.assertions.realMarketDataVerified===false&&
  report.subStrategyCellCount===symbols.length*dates.length);
 const bucket=matches.days[day],program=programs(report),signals=[];
 requireMatch(typeof bucket.unknown==='boolean'&&Array.isArray(bucket.rows)&&bucket.rows.length<=symbols.length);
 const member=day>=protocol.signalStart&&day<=protocol.signalEnd;
 const simulated=['fixture','simulated'].includes(source);
 let previous=-1;
 for(const row of bucket.rows){
  requireMatch(Array.isArray(row)&&row.length===4);
  const [si,name,quoteAt,passes]=row;
  requireMatch(Number.isSafeInteger(si)&&si>previous&&si<symbols.length&&(name===null||safe(name))&&
   (quoteAt===null||known(quoteAt)&&quoteAt>=Date.parse(day+'T00:00:00+08:00')&&
    quoteAt<=Math.min(reg.data.researchAt,Date.parse(day+'T23:59:59.999+08:00')))&&
   Array.isArray(passes)&&passes.length>0&&passes.length<=program.length);
  previous=si;
  const seen=new Set();
  for(const pair of passes){
   requireMatch(Array.isArray(pair)&&pair.length===2);
   const [slot,basis]=pair;
   requireMatch(Number.isSafeInteger(slot)&&program[slot]&&!seen.has(slot)&&Number.isSafeInteger(basis)&&basis>=0);
   seen.add(slot);
   const conditions=matches.dictionary[basis];
   requireMatch(Array.isArray(conditions)&&conditions.length>0&&conditions.every(c=>plain(c)&&
    (c.id===null||safe(c.id))&&(c.text===null||safe(c.text))));
   signals.push({code:symbols[si],name,...program[slot],at:done.recordedAt,basisDay:day,quoteAt,
    source:safe(provider)||safe(source),quality:simulated?'模拟输入，仅供历史研究':'历史输入未经独立行情核验',risk:null,
    conditions:conditions.map(({id,text})=>({id,text})),reference:done.hash,
    window:member&&slot<systems.length?'历史回测·账户信号窗口':
     member?'历史回测·账户信号窗口内的独立子策略观察':'历史回测·窗口外观察'});
  }
 }
 return {signals,unknown:bucket.unknown};
}

// events must come from the verified private workspace chain at the requested
// cutoff. A run may have both confirmed passes and unrelated unknown cells.
function readExperimentMatches(events,day,now){
 if(!Array.isArray(events)||events.length>2000||!validDay(day)||!known(now)||now>Date.now())throw Error('历史实验日期、读取截点或日志范围无效');
 const E=require('./native-strategy-experiment');
 const visible=events.filter(e=>e?.kind==='diagnostic'&&known(e.recordedAt)&&e.recordedAt<=now);
 const regs=visible.filter(e=>e.data?.type===E.REGISTER),ids=new Map();
 for(const reg of regs)ids.set(reg.data.experimentId,(ids.get(reg.data.experimentId)||0)+1);
 const out={runs:0,unknown:0,signals:[]};
 for(const reg of regs){
  const {symbols,dates}=reg.data.scope||{};
  if(!Array.isArray(dates)||!dates.includes(day))continue;
  out.runs++;
  try{
   requireMatch(ids.get(reg.data.experimentId)===1&&typeof reg.data.experimentId==='string'&&/^\w[\w-]{0,47}$/.test(reg.data.experimentId)&&
    reg.data.classification==='historical-replay-not-blind-or-prospective-certification'&&
    known(reg.data.researchAt)&&reg.data.researchAt<=reg.recordedAt&&originalEvent(reg)&&
    dates.every((d,i)=>validDay(d)&&(!i||d>dates[i-1]))&&Array.isArray(symbols)&&
    symbols.every(x=>typeof x==='string'&&/^\d{6}$/.test(x))&&new Set(symbols).size===symbols.length&&
    symbols.length>0&&symbols.length*dates.length<=20000);
   const state=E.experimentLifecycle(visible,reg),done=state.terminal[0];
   requireMatch(!state.error&&state.terminal.length===1&&done.data.type===E.RESULT&&state.linked.every(originalEvent)&&
    E.archiveReportReadable(done.data.report,reg.data));
   const r=projectDay(reg,done,day);
   if(r.unknown)out.unknown++;
   out.signals.push(...r.signals);
  }catch{out.unknown++;}
 }
 return out;
}
module.exports={archiveExperimentMatches,readExperimentMatches};
