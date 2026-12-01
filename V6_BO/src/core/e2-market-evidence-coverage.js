'use strict';
// E2 scope-specific demand projection, not a global matching engine.
// E1 owns matchEvidenceSupply and strict receipt assessment. The existing
// readiness audit owns exact-route status. No external requests or writes.
const safe=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,canTrain:false,actualDispatch:false,permissionVerified:false,independentPublisherVerified:false});
const date=x=>new Date(x+28800000).toISOString().slice(0,10);
const stamp=x=>Number.isSafeInteger(x)&&x>=946684800000&&x<4102444800000;
const defs=Object.freeze([
 // [task number(s), market, exact registry class or proposed gap, subject, metric, unit, scope, age ms]
 [[4,5],'CN','a-share-quote','CN:600519','last-price','CNY','snapshot',15000],
 [[5],'CN','a-share-quote','CN:600519','volume','shares','snapshot',15000],
 [[5],'CN','a-share-quote','CN:600519','turnover','CNY','snapshot',15000],
 [[5],'CN','a-share-quote','CN:600519','level-one-book','native','snapshot',15000],
 [[5,6],'CN','a-share-minute','CN:600519','bar-close','CNY','1min',60000],
 [[6],'CN','a-share-minute','CN:600519','bar-close','CNY','5min',300000],
 [[6],'CN','a-share-bars','CN:600519','bar-close','CNY','15min',900000],
 [[6],'CN','a-share-bars','CN:600519','bar-close','CNY','30min',1800000],
 [[6],'CN','a-share-bars','CN:600519','bar-close','CNY','60min',3600000],
 [[6,14,15],'CN','a-share-daily','CN:600519','unadjusted-close','CNY','1d',86400000],
 [[6,14],'CN','a-share-bars','CN:600519','bar-close','CNY','1w',7*86400000],
 [[6,14],'CN','a-share-bars','CN:600519','bar-close','CNY','1mo',31*86400000],
 [[7],'CN','cn-security-status','CN:600519','suspension-and-limit','status','exchange-session',86400000],
 [[8],'CN','cn-order-size-funds','CN:600519','vendor-main-net-estimate','CNY','daily-estimate',86400000],
 [[8,10],'CN','cn-sector-funds','CN-sector','vendor-net-estimate','CNY','sector-scope',86400000],
 [[9],'CN','cn-trading-disclosures','CN-market','lhb-seat-net','CNY','published-daily-disclosure',86400000],
 [[9],'CN','cn-trading-disclosures','CN-market','block-trade','native','published-daily-disclosure',86400000],
 [[9],'CN','cn-margin-disclosure','CN:600519','financing-balance','CNY','published-daily-disclosure',86400000],
 [[10,17],'CN','cn-industry','CN-sector','membership-breadth','count','observed-universe',86400000],
 [[11],'US','us-market-quote','US:SPY','last-price','USD','us-session',15000],
 [[11],'HK','hk-market','HK:00700','last-price','HKD','hk-session',15000],
 [[11],'GLOBAL','global-quote','GLOBAL:A50','last-price','native','contract-specific',15000],
 [[11],'GLOBAL','global-quote','FX:EUR-USD','spot-rate','USD-per-EUR','spot-session',15000],
 [[11],'GLOBAL','fx-reference-daily','FX:EUR-USD','reference-rate','USD-per-EUR','daily-reference-only',86400000],
 [[12],'CN','gold-market','CN-gold','gold-observation','native','instrument-specific',86400000],
 [[12],'US','energy-macro','WTI-spot','daily-spot-reference','USD-per-barrel','published-daily',86400000],
 [[12],'CN','futures-history','CN-futures','settlement-price','native','contract-specific',86400000],
 [[12],'US','us-rates','US:10Y','treasury-yield','percent','published-daily',86400000],
 [[13,15],'CN','cn-security-master','CN:600519','listing-delisting-identity','status','known-at-decision',86400000],
 [[14,15],'CN','cn-corporate-actions','CN:600519','adjustment-factor','ratio','known-at-decision',86400000],
 [[14,15],'CN','cn-calendar','CN-exchange','trading-session','status','known-at-decision',86400000]
].map(row=>Object.freeze(row.map(x=>Array.isArray(x)?Object.freeze(x):x))));
const tasks=Object.freeze({
 1:'原接口及调用点全域审计',2:'接口字段/版本兼容',3:'已有证据消费',4:'国内报价渠道',5:'原始报价量额盘口分时',
 6:'各周期历史K线',7:'涨跌停停复牌',8:'资金分类与板块资金',9:'交易行为披露',10:'市场成交及轮动',
 11:'跨市场与外汇',12:'商品及利率',13:'历史证券身份及退市',14:'复权及日历',15:'PIT样本',
 16:'原四策略输入',17:'涨停概率及市场环境',18:'统计口径',19:'同源关系',20:'接口健康',21:'缓存重试恢复',22:'真实及反向验证'});
function buildE2EvidenceCoverage({asOf,readiness,e1Contract=null}={}){
 if(!stamp(asOf)||readiness?.schemaVersion!==2||readiness.mode!=='read-only-registered-source-readiness-evidence'||
    readiness.auditedAt!==new Date(asOf).toISOString()||!Array.isArray(readiness.routes)||readiness.routes.length>1000||
    readiness.summary?.registeredRoutes!==readiness.routes.length)throw Error('original readiness audit required');
 const byId=new Map();
 for(const r of readiness.routes){
  if(!r||typeof r.id!=='string'||byId.has(r.id)||typeof r.market!=='string'||typeof r.dataClass!=='string'||typeof r.upstreamGroup!=='string')
   throw Error('invalid or duplicate readiness route');
  byId.set(r.id,r);
 }
 const contractAvailable=e1Contract?.VERSION==='fayo-evidence-contract-v1'&&typeof e1Contract.matchEvidenceSupply==='function';
 const items=defs.map(([taskIds,market,dataClass,subject,factKey,unit,scope,maxAgeMs])=>{
  const demand={schemaVersion:1,market,dataClass,subject,factKey,unit,scope:scope+':'+date(asOf),maxAgeMs,minimumGroups:2};
  if(!contractAvailable)return {taskIds,demand,status:'e1-contract-unavailable',candidates:[],catalogueGroups:null,...safe};
  const result=e1Contract.matchEvidenceSupply(demand);
  if(result?.version!==e1Contract.VERSION||!Array.isArray(result.candidates)||result.candidates.length>byId.size||result.canTrade!==false||result.canNotify!==false||result.canTrain!==false)throw Error('invalid E1 match result');
  const seen=new Set();
  const candidates=result.candidates.map(c=>{
   const rr=byId.get(c.sourceId);
   const group=rr?.upstreamGroup?.startsWith('multi:')?null:rr?.upstreamGroup;
   if(!rr||seen.has(c.sourceId)||rr.market!==market||rr.dataClass!==dataClass||c.group!==group||
      c.access!==rr.access||c.adapter!==rr.declaredAdapter||c.dispatchAllowed!==false||c.permissionVerified!==false)
    throw Error('E1 candidate does not match original route');
   seen.add(c.sourceId);
   return {sourceId:c.sourceId,group,access:c.access,adapter:c.adapter,observationState:rr.observationState,
    exactRouteAttempted:rr.attemptedOnThisExactRoute===true,successfulQuoteObservation:rr.successfulQuoteObservation??null,
    fieldCapabilityVerified:false,sourcePermissionVerified:false,sustainedAvailabilityPct:null,dispatchAllowed:false};
  });
  const groups=new Set(candidates.map(c=>c.group).filter(Boolean)).size;
  return {taskIds,demand,status:candidates.length?'registered-class-candidates-only':'catalogue-class-gap',candidates,catalogueGroups:groups,
   actualFieldCoverage:null,admittedEvidenceCount:null,independentCoverageVerified:false,...safe};
 });
 return {schemaVersion:1,mode:'e2-scope-specific-supply-audit',asOf,contractVersion:contractAvailable?e1Contract.VERSION:null,
  routeCount:byId.size,items,taskRows:Object.entries(tasks).map(([id,label])=>({taskId:Number(id),label,
   capabilityDemands:items.filter(x=>x.taskIds.includes(Number(id))).length,acceptance:'not-certified-by-this-audit'})),
  // Route projections preserve exact original health status, not inferred SDK
  // health or permission. No new health scoring or parallel source registry.
  routes:readiness.routes.map(r=>({id:r.id,market:r.market,dataClass:r.dataClass,access:r.access,upstreamGroup:r.upstreamGroup,
   adapter:r.declaredAdapter,observationState:r.observationState,reportedOnThisExactRoute:r.reportedOnThisExactRoute===true,
   attemptedOnThisExactRoute:r.attemptedOnThisExactRoute===true,successfulQuoteObservation:r.successfulQuoteObservation??null,
   lastProbeStatus:r.lastProbeStatus??null,lastReportedAt:r.lastReportedAt??null,originalQuoteAgeMs:r.originalQuoteAgeMs??null,
   sustainedAvailabilityPct:null,providerLicenseVerified:false,productionEnabled:null})),
  summary:{capabilityDemands:items.length,registeredClassDemands:items.filter(x=>x.status==='registered-class-candidates-only').length,
   catalogueClassGaps:contractAvailable?items.filter(x=>x.status==='catalogue-class-gap').length:null,
   actualFieldCoverage:null,actualSourceConnectivity:null,realEvidenceAdmitted:null},...safe};
}
function auditE2EvidenceCoverage({asOf=Date.now(),snapshot}={}){
 const {auditRegisteredSourceReadiness}=require('./data-source-readiness-audit');
 let e1Contract=null;
 // The E1 module lives on its own branch until total-manager integration.
 // Don't recreate its matcher as a fallback or hide a present module failure.
 let contractPath;try{contractPath=require.resolve('./evidence-contract');}catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e;}
 if(contractPath)e1Contract=require(contractPath);
 return buildE2EvidenceCoverage({asOf,readiness:auditRegisteredSourceReadiness({asOf,snapshot}),e1Contract});
}
module.exports={buildE2EvidenceCoverage,auditE2EvidenceCoverage};
