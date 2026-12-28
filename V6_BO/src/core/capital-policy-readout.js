'use strict';
const fs=require('node:fs'),path=require('node:path');
const {digest}=require('./research-workspace-store');
const {reportedFundReceipt}=require('./asset-transmission-review');
// Neither the cached report nor its private binding identifiers are part of
// the JSON projection. A replaced report is a new generation, even if both
// reports were computed in the same millisecond.
const bindings=new WeakMap();
function stageRef(r){
  const {id,policyId,stage,effectiveDate,declaredAt,evidence}=r;
  return evidence?.archiveHash&&evidence.newsRef?digest({id,policyId,stage,effectiveDate,declaredAt,evidence}):null;
}

// Project only the public-source fields of an already completed report. Account,
// decision, recipient and portfolio content never enters either workspace.
// The source clock in policyStudy is the edition timestamp. A first local
// capture can already be a correction, even with an unknown original date.
function stageReceipt(r,cutoff) {
  const e=r?.evidence;
  if(r?.status!=='unbound' && (typeof e?.source!=='string'||!e.source.trim()))return false;
  // Legacy declarations can predate receipt metadata. A partial receipt is
  // not a legacy declaration, and publication time can still be unknown.
  if(e && ['sourceReceivedAt','newsRecordedAt','recordedAt'].some(k=>Object.hasOwn(e,k)) &&
     (e.sourceReceivedAt==null||e.newsRecordedAt==null||e.recordedAt!==r.declaredAt))return false;
  if(!Number.isSafeInteger(r?.declaredAt)||r.declaredAt<=0||r.declaredAt>cutoff)return false;
  let previous=0;
  for(const stamp of [e?.originalPublishedAt,e?.sourcePublishedAt,e?.sourceReceivedAt,e?.newsRecordedAt]){
    if(stamp==null)continue;
    if(!Number.isSafeInteger(stamp)||stamp<=0||stamp<previous||stamp>r.declaredAt)return false;
    previous=stamp;
  }
  return true;
}

function fundWindowReadout(r,cutoff){
  if(!r||!Number.isSafeInteger(r.startAt)||r.startAt<=0||r.endAt!==r.startAt+300000||r.endAt>cutoff||
    typeof r.source!=='string'||!r.source.trim()||![r.broadFunds,r.industryFunds].every(n=>Number.isSafeInteger(n)&&n>0)||
    ![r.broadAmountCny,r.industryAmountCny].every(n=>Number.isFinite(n)&&n>=0))return null;
  const check={source:r.source,unit:'CNY',lower:r.endAt,upper:cutoff};
  if(!reportedFundReceipt(r,check))return null;
  // A complete batch becomes observable only at its last matching receipt.
  // Older projections without evidence do not acquire a fabricated time.
  let firstKnownAt=null;
  if(Object.hasOwn(r,'evidence')){
    if(!Array.isArray(r.evidence)||r.evidence.length!==r.broadFunds+r.industryFunds||r.evidence.length>500||
      !r.evidence.every(x=>x?.source===r.source&&typeof x.id==='string'&&x.id&&Number.isSafeInteger(x.recordedAt)&&reportedFundReceipt(x,check))||
      new Set(r.evidence.map(x=>x.id)).size!==r.evidence.length)return null;
    firstKnownAt=Math.max(...r.evidence.map(x=>x.recordedAt));
    if(Object.hasOwn(r,'firstKnownAt')&&r.firstKnownAt!==firstKnownAt)return null;
  }
  const total=r.broadAmountCny+r.industryAmountCny;
  const share=Number.isFinite(total)&&total>0?+(r.industryAmountCny/total).toFixed(8):null;
  return {startAt:r.startAt,endAt:r.endAt,source:r.source,broadFunds:r.broadFunds,industryFunds:r.industryFunds,
    broadAmountCny:r.broadAmountCny,industryAmountCny:r.industryAmountCny,amountUnit:'CNY',firstKnownAt,
    industryAmountShare:firstKnownAt&&share===r.industryAmountShare?share:null,
    shares:(Array.isArray(r.shares)?r.shares:[]).filter(x=>x&&typeof x.fund==='string'&&Number.isFinite(x.shareChange)&&
      reportedFundReceipt(x,{source:r.source,fund:x.fund,unit:'fund-shares',upper:r.endAt}))
      .slice(0,30).map(x=>({fund:x.fund,change:x.shareChange}))};
}

function capitalPolicyReadout(report, background, now) {
  const dated = time => Number.isSafeInteger(time) && time > 0 && time <= now;
  const rows = value => Array.isArray(value) ? value : [];
  const valid = report?.mode === 'fayo-deep-research' && report.replica === false &&
    report.researchOnly === true && report.canTrade === false && report.canNotify === false && dated(report.generatedAt);
  const modules = valid ? report.research?.modules : null;
  const transmission = modules?.[69]?.assetTransmission;
  const windowReport = transmission?.mode === 'existing-private-asset-transmission-v1' &&
    transmission.researchOnly === true && transmission.canTrade === false && transmission.canNotify === false ?
      transmission.reports?.F172 : null;
  const windows = windowReport?.status === 'observed-research' ? rows(windowReport.rows)
    .map(r=>fundWindowReadout(r,report.generatedAt)).filter(Boolean).slice(0,30) : [];
  const localArchive = background || (valid ? report.background : null);
  const archiveReady = localArchive?.mode === 'official-background-archive-overview' && localArchive.canTrade === false &&
    localArchive.pointInTimeBacktestReady === false && dated(localArchive.asOf);
  const monthly = archiveReady ? rows(localArchive.rows).filter(r=>r?.provider==='szse-fund' && r.status==='verified-latest-receipt' &&
    r.sourcePublishedAt===null && r.sourceRevisedAt===null && dated(r.availableAt) && r.availableAt<=localArchive.asOf &&
    reportedFundReceipt(r,{source:r.provider,unit:'万元人民币',upper:r.availableAt}) &&
    /^\d{4}-(?:0[1-9]|1[0-2])$/.test(r.scope?.month)).slice(0,12).map(r=>({
      month:r.scope.month,availableAt:r.availableAt,firstKnownAt:dated(r.firstKnownAt)?r.firstKnownAt:null,archiveHash:r.archiveHash,
      documentId:/^W\d{21}\.html$/.test(r.scope.documentId) ? r.scope.documentId : null,
      records:rows(r.records).slice(0,5).filter(x=>x&&typeof x==='object').map(x=>({symbol:x.symbol,name:x.name,index:x.trackingIndex??null,
        turnoverWan:Number.isFinite(x.monthlyTurnoverWanCny) && x.monthlyTurnoverWanCny>=0 &&
          reportedFundReceipt(x,{source:r.provider,fund:x.symbol,unit:'万元人民币',upper:r.availableAt}) ? x.monthlyTurnoverWanCny : null}))
    })) : [];
  const study = modules?.[67]?.policyStudy;
  const declared = study?.researchOnly===true && study.canTrade===false && study.canNotify!==true && study.canTrain!==true && dated(study.asOf) && study.asOf<=report.generatedAt;
  const candidates = declared ? rows(study.stages) : [];
  const visible = candidates.filter(r=>stageReceipt(r,study.asOf));
  const displayed=visible.slice(-100).reverse();
  const stages = displayed.map(r=>({
      policyId:r.policyId,status:r.status,stage:r.stage,declaredAt:r.declaredAt,effectiveDate:r.effectiveDate,
      source:r.evidence?.source || null,url:r.evidence?.url || null,publishedAt:r.evidence?.sourcePublishedAt ?? null,
      originalPublishedAt:r.evidence?.originalPublishedAt ?? null,
      ...(r.evidence?.sourceReceivedAt!=null?{
        sourceReceivedAt:r.evidence.sourceReceivedAt,newsRecordedAt:r.evidence.newsRecordedAt
      }:{}),
      securities:rows(r.evidence?.securities).filter(code=>typeof code==='string' && /^\d{6}$/.test(code)).slice(0,20)
    }));
  const projection={mode:'capital-policy-readout-v1',asOf:now,reportAt:valid?report.generatedAt:null,
    archiveStatus:archiveReady ? localArchive.status : 'unavailable',monthly,windows,stages,
    policyTimelineInvalid:(report!=null&&!valid)||(study!=null&&(!declared||!Array.isArray(study.stages))),
    rejectedStageCount:candidates.length-visible.length,
    researchOnly:true,canNotify:false,canTrade:false};
  if(stages.some(r=>r.status==='current-declaration')){
    bindings.set(projection,{report,refs:displayed.map(stageRef)});
  }
  return projection;
}

// The worker verifies both append-only chains. Keep only a bounded set of
// observed local tips so a deleted withdrawal cannot restore a current label.
const observed=new Map();
function stamp(file){
  const s=fs.lstatSync(file,{bigint:true});
  return [s.dev,s.ino,s.mode,s.nlink,s.size,s.mtimeNs,s.ctimeNs].join(':');
}
function generation(root,newsRoot,files){
  const committed=(dir,ids)=>ids.map(n=>stamp(path.join(dir,String(n).padStart(6,'0')+'.json')));
  return digest([stamp(root),stamp(newsRoot),committed(root,files.workspace),committed(newsRoot,files.news)]);
}
function checkPrefix(rows,previous,field){
  if(!rows.length||previous&&rows[previous.sequence-1]?.[field]!==previous.hash)throw Error('政策引用原档案缺失或回退');
  const last=rows.at(-1);
  return {sequence:last.sequence,hash:last[field]};
}
function readPolicySources({root,newsRoot,now,prior,refs}){
  const before=[stamp(root),stamp(newsRoot)];
  const {events,materials,revision}=require('./deep-research-workspace').readDeepEvidence(root,{asOf:Date.now()});
  const news=require('./news-evidence-journal').readJournal(newsRoot,{now});
  const tips={workspace:checkPrefix(events,prior?.workspace,'hash'),news:checkPrefix(news,prior?.news,'eventHash')};
  if(events.at(-1).recordedAt>now)throw Error('政策声明已更新');
  const history=require('./fayo-policy-macro-study').policyStageHistory(materials.policyEvidence,news,now);
  const requested=new Set(refs),rows=[],workspace=new Set([tips.workspace.sequence]),articles=new Set([tips.news.sequence]);
  const declarations=new Map(events.map(r=>[r.hash,r.sequence])),editions=new Map(news.map(r=>[r.eventHash,r.sequence]));
  for(const row of history){
    const ref=stageRef(row);
    if(!ref||!requested.has(ref))continue;
    rows.push([ref,row.status]);
    workspace.add(declarations.get(row.evidence.archiveHash));
    articles.add(editions.get(row.evidence.newsRef));
  }
  const files={workspace:[...workspace],news:[...articles]};
  const version=generation(root,newsRoot,files);
  if(stamp(root)!==before[0]||stamp(newsRoot)!==before[1])throw Error('政策资料读取期间变化');
  return {rows,tips,files,version,revision};
}
function unavailable(view){
  return {...view,policyTimelineInvalid:true,stages:[],rejectedStageCount:view.rejectedStageCount+view.stages.length};
}
async function recheckPolicy(view,{root,newsRoot,clock,job,readCapitalPolicy,authorized}){
  const binding=bindings.get(view);
  if(!binding||typeof root!=='string'||typeof newsRoot!=='string')return unavailable(view);
  const key=digest([root,newsRoot]),prior=observed.get(key),now=clock();
  let latest=view;
  try{
    const read=await job({action:'policy-source-read',root,newsRoot,now,prior,refs:binding.refs});
    if(!authorized()||read?.httpStatus===403)return null;
    latest=await readCapitalPolicy(clock());
    if(!authorized())return null;
    const current=bindings.get(latest),result=read?.result;
    if(!read?.ok||read.error||!result||current?.report!==binding.report||
       latest.asOf<now||now<view.asOf||latest.reportAt!==view.reportAt||
       digest(current.refs)!==digest(binding.refs)||digest(latest.stages)!==digest(view.stages)||
       result.tips.news.sequence<binding.report.sources?.newsRevisions||result.revision<binding.report.revision||
       result.version!==generation(root,newsRoot,result.files))return unavailable(latest);
    const previous=observed.get(key);
    if(previous!==prior&&digest(previous)!==digest(result.tips))return unavailable(latest);
    observed.set(key,result.tips);
    if(observed.size>4)observed.delete(observed.keys().next().value);
    // Revalidate only the label. Do not replace a historical stage with a
    // later declaration or promote any formerly unbound evidence.
    const checked=new Map(result.rows);
    const stages=latest.stages.flatMap((stage,i)=>{
      if(stage.status!=='current-declaration')return [stage];
      const status=checked.get(current.refs[i]);
      return ['current-declaration','superseded-or-withdrawn-source'].includes(status)?[{...stage,status}]:[];
    });
    return {...latest,stages,rejectedStageCount:latest.rejectedStageCount+latest.stages.length-stages.length};
  }catch{return unavailable(latest);}
}
module.exports={capitalPolicyReadout,readPolicySources,recheckPolicy};
