'use strict';
// Fixed public F10 endpoints, with raw-byte receipts and conservative availability.
const {createHash}=require('node:crypto');
const {requestResearchBytes,createResearchRequest,restrictionFields}=require('./research-curl-bytes');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const {timestampKey,evidenceTimestamp}=require('./research-evidence-timing');
const MAX_BYTES=512*1024;
const codeOK=s=>typeof s==='string'&&/^(?:60|68|00|30)\d{4}$/.test(s);
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const date=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d(?: 00:00:00)?$/.test(x)&&day(x.slice(0,10))?x.slice(0,10):null;
const flags={researchOnly:true,canTrade:false,canNotify:false,verifiedExternal:false};
const excludedFlags=['simulated','synthetic','mock','fixture','demo','retracted','readOnlyBackup','modelGenerated','sourceConflict','conflict','partial','stale','withdrawn','revoked','superseded'];
const validTime=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;
const quarterDay=d=>day(d)&&/-(?:03-31|06-30|09-30|12-31)$/.test(d);
const chinaDay=t=>new Date(t+28800000).toISOString().slice(0,10);
function validFinancialDataset(d,symbol,kind,asOf){
 return validTime(asOf)&&d&&!excluded(d,d.receivedAt)&&d.symbol===symbol&&d.kind===kind&&
  d.status==='observed-unverified'&&d.source==='eastmoney-financials'&&typeof d.rawHash==='string'&&/^[a-f0-9]{64}$/.test(d.rawHash)&&
  validTime(d.receivedAt)&&d.receivedAt<=asOf&&Array.isArray(d.records)&&d.records.length>0&&d.records.length<=12&&
  Array.from(d.records).every((r,i)=>r&&!excluded(r,d.receivedAt)&&(r.symbol==null||r.symbol===symbol)&&(r.code==null||r.code===symbol)&&quarterDay(r.reportDate)&&day(r.publicationDate)&&day(r.updatedDate)&&
   r.periodKind===kind&&r.currency==='CNY'&&r.publicationBasis===(kind==='quarter'?'same-report-period-receipt':'supplier-row')&&
   r.publicationDate>=r.reportDate&&r.updatedDate>=r.publicationDate&&r.updatedDate<=chinaDay(d.receivedAt)&&
   r.values&&typeof r.values==='object'&&!Array.isArray(r.values)&&(!i||r.reportDate>d.records[i-1].reportDate));
}
function sameQuarterAnchor(row,anchor){
 return !!anchor&&row.reportDate===anchor.reportDate&&row.publicationDate===anchor.publicationDate&&row.updatedDate===anchor.updatedDate;
}
function cashRatioStatus(row){
 const {NCO_NETPROFIT:ratio,JYXJLYYSR:cashToRevenue,XSJLL:netMargin,TOTALOPERATEREVE:revenue}=row.values;
 if(row.organizationType!=='通用')return 'scope-unverified';
 if(![ratio,cashToRevenue,netMargin,revenue].every(finite))return 'inputs-missing';
 // Cash quality for losses or zero profit needs a different interpretation.
 if(revenue<=0||netMargin<=0)return 'denominator-inapplicable';
 const calculated=100*cashToRevenue/netMargin;
 // Percent versus ratio and decimal rounding are checked on the same receipt.
 // Only publish the supplier value. Never substitute the calculated value.
 return finite(calculated)&&Math.abs(calculated-ratio)<=1e-8*Math.max(1,Math.abs(ratio))
  ?'observed-unverified':'source-field-conflict';
}
function latestCashRatioCheck(financials,{code,asOf}){
 const period=financials?.datasets?.period;
 if(!usableFinancialSource(financials,code,asOf)||!validFinancialDataset(period,code,'period',asOf))return null;
 const record=period.records.at(-1),status=cashRatioStatus(record);
 return {status,value:status==='observed-unverified'?record.values.NCO_NETPROFIT:null,
  reportDate:record.reportDate,updatedDate:record.updatedDate,receivedAt:period.receivedAt,
  source:period.source,rawHash:period.rawHash};
}
function usableFinancialSource(financials,code,asOf){
 return codeOK(code)&&financials?.symbol===code&&(financials.code==null||financials.code===code)&&financials.source==='eastmoney-financials'&&!excluded(financials,asOf);
}
const adverseStatus=/^(?:partial|incomplete|unavailable|missing|pending|invalid|failed|error|future|stale|expired|conflict(?:ing)?|retracted|withdrawn|revoked|invalidated|superseded|simulat(?:ed|ion)|synthetic|fixture|mock)$/i;
// Supplier envelope, result and row metadata disappear during projection.
// Check each before extracting the numbers, and again on any saved declarations.
// A later research decision must never repair a fact that postdates its bytes.
function excluded(value,cutoff,depth=0){
 if(!value||typeof value!=='object'||Array.isArray(value)||!validTime(cutoff)||depth>8||
   marketEvidenceAdverse(value)||excludedFlags.some(k=>Object.hasOwn(value,k)&&value[k]!==false)||
   ['complete','available','usable','valid','ok'].some(k=>value[k]===false)||
   ['status','state','evidenceStatus','feedStatus','qualityStatus','feed','quality']
    .some(k=>typeof value[k]==='string'&&adverseStatus.test(value[k].trim())))return true;
 for(const [key,item] of Object.entries(value)){
  if(item==null)continue;
  if(key==='asOf'&&day(item)){
   if(item>chinaDay(cutoff))return true;
  }else if(timestampKey(key)){
   const at=evidenceTimestamp(item);
   if(!validTime(at)||at>cutoff)return true;
  }else if(key==='expiresAt'||key==='validUntil'){
   const until=evidenceTimestamp(item);
   if(!validTime(until)||until<cutoff)return true;
  }else if(['feed','quality','receipt','evidence','provenance','metadata'].includes(key)&&
   typeof item==='object'&&excluded(item,cutoff,depth+1))return true;
 }
 return false;
}
function targetFor(symbol,kind){
 if(!codeOK(symbol)||!['period','quarter'].includes(kind))throw Error('财务请求身份无效');
 const filter='(SECUCODE="'+symbol+(symbol.startsWith('6')?'.SH':'.SZ')+'")';
 return kind==='period'?'https://datacenter.eastmoney.com/securities/api/data/get?'+new URLSearchParams({type:'RPT_F10_FINANCE_MAINFINADATA',sty:'APP_F10_MAINFINADATA',quoteColumns:'',filter,p:'1',ps:'12',sr:'-1',st:'REPORT_DATE',source:'HSF10',client:'PC'}):
  'https://datacenter.eastmoney.com/securities/api/data/v1/get?'+new URLSearchParams({reportName:'RPT_F10_QTR_MAINFINADATA',columns:'ALL',quoteColumns:'',filter,pageNumber:'1',pageSize:'12',sortTypes:'-1',sortColumns:'REPORT_DATE',source:'HSF10',client:'PC'});
}
async function requestFinancialBytes(target,options={}){
 const u=new URL(target),filter=u.searchParams.get('filter'),match=/^\(SECUCODE="(\d{6})\.(SH|SZ)"\)$/.exec(filter||'');
 if(!match||!['period','quarter'].some(k=>target===targetFor(match[1],k)))throw Error('禁止任意财务URL或参数');
 return requestResearchBytes(target,{...options,maxBytes:MAX_BYTES});
}
function parseFinancials(raw,{symbol,kind,receivedAt,period}){
 if(!codeOK(symbol)||!['period','quarter'].includes(kind)||!validTime(receivedAt))throw Error('财务解析参数无效');
 if(kind==='quarter'&&!validFinancialDataset(period,symbol,'period',receivedAt))throw Error('单季数据缺少同报告期证据');
 const bytes=Buffer.isBuffer(raw)?raw:typeof raw==='string'?Buffer.from(raw):null;
 if(!bytes||bytes.length>MAX_BYTES)throw Error('缺少有界财务原始字节');
 const text=bytes.toString('utf8');
 if(!Buffer.from(text,'utf8').equals(bytes))throw Error('财务原始字节不是有效UTF-8');
 const j=JSON.parse(text),today=new Date(receivedAt+28800000).toISOString().slice(0,10);
 if(excluded(j,receivedAt)||excluded(j.result,receivedAt)||j.success!==true||!Array.isArray(j.result?.data)||j.result.data.length>12)throw Error('财务响应错误或行数超限');
 const expected=symbol+(symbol.startsWith('6')?'.SH':'.SZ'),records=[],dates=new Set();
 for(const r of j.result.data){
  if(!r||excluded(r,receivedAt)||(r.symbol!=null&&r.symbol!==symbol)||(r.code!=null&&r.code!==symbol)||r.SECURITY_CODE!==symbol||r.SECUCODE!==expected||(kind==='period'&&r.CURRENCY!=='CNY')||(kind==='quarter'&&r.CURRENCY!=null&&r.CURRENCY!=='CNY'))throw Error('财务证券或币种不一致');
  const reportDate=date(r.REPORT_DATE);
  // Quarter endpoint omits publication dates/currency: require the same report in the period receipt.
  const anchor=kind==='quarter'&&period?.symbol===symbol&&period.kind==='period'&&period.receivedAt<=receivedAt&&period.records?.find(x=>x.reportDate===reportDate);
  if(kind==='quarter'&&(!anchor||r.NOTICE_DATE!=null&&date(r.NOTICE_DATE)!==anchor.publicationDate||
    r.UPDATE_DATE!=null&&date(r.UPDATE_DATE)!==anchor.updatedDate))throw Error('单季数据缺少同报告期或修订日期证据');
  const publicationDate=kind==='quarter'?anchor.publicationDate:date(r.NOTICE_DATE),updatedDate=kind==='quarter'?anchor.updatedDate:date(r.UPDATE_DATE);
  if(!reportDate||!publicationDate||!/-((03-31)|(06-30)|(09-30)|(12-31))$/.test(reportDate)||publicationDate<reportDate||publicationDate>today||
    reportDate>today||!updatedDate||updatedDate>today||updatedDate<publicationDate||dates.has(reportDate))throw Error('财报日期、重复修订或可得性不明');
  dates.add(reportDate);
  const values=Object.fromEntries(['ROEJQ','ZCFZL','PARENTNETPROFITTZ','TOTALOPERATEREVETZ','NCO_NETPROFIT'].map(k=>[k,finite(r[k])?r[k]:null]));
  // Optional F10 fields retain supplier units and the exact same revision
  // receipt. Never infer a missing cash-flow/profit ratio from another field.
  for(const k of ['JYXJLYYSR','TOTALOPERATEREVE','XSMLL','XSJLL','EPSJB','MGJYXJJE','YSZKZZTS','CHZZTS','LD','SD','QYCS','TOAZZL','PAYABLE_TDAYS','KCFJCXSYJLR','PARENTNETPROFIT','INTEREST_COVERAGE_RATIO','EPSKCJB'])if(Object.hasOwn(r,k))values[k]=finite(r[k])?r[k]:null;
  records.push({reportDate,publicationDate,updatedDate,...(kind==='period'&&r.ORG_TYPE==='通用'?{organizationType:'通用'}:{}),periodKind:kind,currency:'CNY',publicationBasis:kind==='quarter'?'same-report-period-receipt':'supplier-row',values});
 }
 records.sort((a,b)=>a.reportDate.localeCompare(b.reportDate));
 return {symbol,kind,source:'eastmoney-financials',status:records.length?'observed-unverified':'unknown',receivedAt,
  rawHash:createHash('sha256').update(bytes).digest('hex'),...(kind==='quarter'?{periodRawHash:period.rawHash}:{}),records,reference:'https://emweb.securities.eastmoney.com/PC_HSF10/NewFinanceAnalysis/Index?type=web&code='+(symbol.startsWith('6')?'sh':'sz')+symbol,
  availabilityBasis:'local-receipt-of-this-revision; publication-and-update-have-date-precision',...flags};
}
async function fetchPublicStockFinancials({symbol}={},dependencies={}){
 if(!codeOK(symbol))throw Error('仅支持已核对接口的沪深A股代码');
 const {requestJson=requestFinancialBytes,requestGovernor,now=Date.now}=dependencies;
 const request=createResearchRequest(requestJson,requestFinancialBytes,requestGovernor),clock=()=>typeof now==='function'?now():now;
 const datasets={},errors=[],rawEvidence=[];let lastAt=null;
 function sampleClock(){
  let at;try{at=clock();}catch{at=null;}
  if(!validTime(at)||lastAt!==null&&at<lastAt)throw Object.assign(Error('财务采集时钟无效或倒退'),{code:'FINANCIAL_CLOCK_INVALID'});
  lastAt=at;return at;
 }
 for(const kind of ['period','quarter']){
  try{
   sampleClock();
   const url=targetFor(symbol,kind),response=await request(url,{maxBytes:MAX_BYTES}),receivedAt=sampleClock();
   const raw=Buffer.isBuffer(response.raw)?response.raw:typeof response.raw==='string'?Buffer.from(response.raw):null;
   if(!raw||raw.length>MAX_BYTES)throw Error('财务响应无有效原始字节');
   const rawHash=createHash('sha256').update(raw).digest('hex');
   rawEvidence.push({source:'eastmoney-financials',url,receivedAt,encoding:'base64',data:raw.toString('base64'),sha256:rawHash,byteLength:raw.length});
   datasets[kind]=parseFinancials(raw,{symbol,kind,receivedAt,period:datasets.period});
  }catch(error){errors.push({kind,code:typeof error.code==='string'?error.code:'financial-source-invalid',...restrictionFields(error)});
   if(error.code==='MARKET_RESTRICTED'||error.code==='FINANCIAL_CLOCK_INVALID')break;
  }
 }
 return {schemaVersion:1,symbol,source:'eastmoney-financials',datasets,errors,rawEvidence,...flags};
}
function financialFeatures(financials,{code,asOf}){
 if(!validTime(asOf)||!usableFinancialSource(financials,code,asOf))return {};
 const output={};
 const units={operatingCashToProfit:'ratio',basicEps:'CNY/share',operatingCashPerShare:'CNY/share',operatingCashPerSharePriorYear:'CNY/share',receivableDays:'days',inventoryDays:'days',receivableDaysPriorYear:'days',inventoryDaysPriorYear:'days',currentRatio:'ratio',quickRatio:'ratio'};
 const put=(field,value,d,r)=>{if(finite(value))output[field]={code,value,unit:units[field]||'percent',source:'eastmoney-financials',
  evidenceId:d.rawHash+':'+(d.periodRawHash||'')+':'+r.reportDate+':'+field,periodEndAt:Date.parse(r.reportDate+'T23:59:59+08:00'),observedAt:d.receivedAt,availableAt:d.receivedAt,recordedAt:d.receivedAt,
  reportDate:r.reportDate,publicationDate:r.publicationDate,updatedDate:r.updatedDate,periodKind:d.kind,verifiedExternal:false};};
 const period=financials.datasets?.period,quarter=financials.datasets?.quarter;
 if(validFinancialDataset(period,code,'period',asOf)){
  const r=period.records.at(-1),prior=period.records.find(p=>p.reportDate===String(Number(r.reportDate.slice(0,4))-1)+r.reportDate.slice(4));
  put('roePct',r.values.ROEJQ,period,r);put('debtAssetsPct',r.values.ZCFZL,period,r);
  for(const [field,raw] of [['grossMarginPct','XSMLL'],['netMarginPct','XSJLL'],['basicEps','EPSJB'],['operatingCashPerShare','MGJYXJJE'],['receivableDays','YSZKZZTS'],['inventoryDays','CHZZTS'],['currentRatio','LD'],['quickRatio','SD']])put(field,r.values[raw],period,r);
  if(prior){
   put('roePriorYearPct',prior.values.ROEJQ,period,prior);
   // Cumulative report-period cash flow per share: compare only the same quarter last year.
   put('operatingCashPerSharePriorYear',prior.values.MGJYXJJE,period,prior);
   for(const [field,raw] of [['grossMarginPctPriorYear','XSMLL'],['netMarginPctPriorYear','XSJLL'],['receivableDaysPriorYear','YSZKZZTS'],['inventoryDaysPriorYear','CHZZTS']])put(field,prior.values[raw],period,prior);
  }
  // ROE is the actual report-period cumulative percentage, never annualized.
  if(cashRatioStatus(r)==='observed-unverified')put('operatingCashToProfit',r.values.NCO_NETPROFIT,period,r);
  // Free cash flow has a different numerator and remains a separate requirement.
 }
 if(validFinancialDataset(quarter,code,'quarter',asOf)&&validFinancialDataset(period,code,'period',asOf)&&
   quarter.periodRawHash===period.rawHash&&quarter.receivedAt>=period.receivedAt&&quarter.records.every(r=>sameQuarterAnchor(r,period.records.find(p=>p.reportDate===r.reportDate)))){
  const r=quarter.records.at(-1),p=quarter.records.at(-2);
  put('earningsGrowthPct',r.values.PARENTNETPROFITTZ,quarter,r);put('revenueGrowthPct',r.values.TOTALOPERATEREVETZ,quarter,r);
  const ordinal=d=>Number(d.slice(0,4))*4+Number(d.slice(5,7))/3;
  if(p&&ordinal(r.reportDate)-ordinal(p.reportDate)===1&&finite(r.values.PARENTNETPROFITTZ)&&finite(p.values.PARENTNETPROFITTZ))put('earningsGrowthAccelerationPct',r.values.PARENTNETPROFITTZ-p.values.PARENTNETPROFITTZ,quarter,r);
 }
 return output;
}
// Compare only supplier-reported fields from the same locally available
// revision. The DuPont product is distinct from weighted, published ROE.
function periodOperatingReview(versions,{code,asOf}){
 const rows=[];
 for(const version of versions){
  const d=version?.datasets?.period;
  if(!usableFinancialSource(version,code,asOf)||!validFinancialDataset(d,code,'period',asOf))continue;
  const row=d.records.at(-1),yearAgo=(Number(row.reportDate.slice(0,4))-1)+row.reportDate.slice(4);
  rows.push({row,prior:d.records.find(r=>r.reportDate===yearAgo),hash:d.rawHash,receivedAt:d.receivedAt});
 }
 rows.sort((a,b)=>b.row.reportDate.localeCompare(a.row.reportDate)||b.row.updatedDate.localeCompare(a.row.updatedDate)||b.receivedAt-a.receivedAt||a.hash.localeCompare(b.hash));
 const latest=rows[0];
 if(!latest)return null;
 const {row,prior}=latest;
 const peers=rows.filter(e=>e.row.reportDate===row.reportDate&&e.row.updatedDate===row.updatedDate);
 function values(keys,period='row'){
  const anchor=latest[period];
  if(anchor?.organizationType!=='通用')return null;
  const result=keys.map(k=>anchor.values[k]);
  if(!result.every(finite))return null;
  return peers.every(peer=>{const r=peer[period];return r&&r.organizationType===anchor.organizationType&&
   r.updatedDate===anchor.updatedDate&&keys.every((k,i)=>r.values[k]===result[i]);})?result:null;
 }
 const components=period=>{const v=values(['XSJLL','TOAZZL','QYCS'],period);return v&&v[1]>0&&v[2]>0?v:null;};
 const a=components('prior'),b=components('row');
 let dupont=null;
 if(b){
  const [margin,turnover,leverage]=b;
  const productPct=margin*turnover*leverage;
  if(finite(productPct))dupont={netMarginPct:margin,assetTurnover:turnover,equityMultiplier:leverage,productPct};
  if(dupont&&a){
   // Decompose in a fixed, disclosed substitution order. The contributions
   // sum to the change in the same product and never claim causal attribution.
   const contributionsPct=[(margin-a[0])*a[1]*a[2],margin*(turnover-a[1])*a[2],margin*turnover*(leverage-a[2])];
   if(contributionsPct.every(finite))Object.assign(dupont,{priorReportDate:prior.reportDate,contributionsPct});
  }
 }
 const cycle=values(['YSZKZZTS','CHZZTS','PAYABLE_TDAYS']);
 const cycleDays=cycle&&cycle.every(x=>x>=0)?cycle[0]+cycle[1]-cycle[2]:null;
 const profit=values(['PARENTNETPROFIT','KCFJCXSYJLR']);
 const profitCents=profit?.map(v=>Math.round(v*100));
 const sameCents=profitCents?.every((c,i)=>Number.isSafeInteger(c)&&c/100===profit[i]);
 const gapCents=sameCents?profitCents[0]-profitCents[1]:null;
 const excludedProfit=Number.isSafeInteger(gapCents)?gapCents/100:null;
 return {code,reportDate:row.reportDate,publicationDate:row.publicationDate,updatedDate:row.updatedDate,receivedAt:latest.receivedAt,
  source:'eastmoney-financials',rawHashes:[...new Set(peers.map(p=>p.hash))],scope:row.organizationType==='通用'?'general-enterprise':'industry-unverified',
  dupont,cashConversion:finite(cycleDays)?{receivableDays:cycle[0],inventoryDays:cycle[1],payableDays:cycle[2],cycleDays}:null,
  recurring:finite(excludedProfit)?{parentNetProfitCny:profit[0],adjustedParentNetProfitCny:profit[1],excludedProfitCny:excludedProfit}:null,
  reportedInterestCoverage:values(['INTEREST_COVERAGE_RATIO'])?.[0]??null,
  basicEps:values(['EPSJB'])?.[0]??null,adjustedBasicEps:values(['EPSKCJB'])?.[0]??null,...flags};
}
// One cumulative report per issuer job. This is a current, read-only
// observation. The scan and its historical features are never rewritten.
async function fetchIssuerPeriod(symbol,{signal,now=Date.now,requestJson=requestFinancialBytes,requestGovernor}={}){
 if(!codeOK(symbol))return null;
 const request=createResearchRequest(requestJson,requestFinancialBytes,requestGovernor);
 const {raw,status}=await request(targetFor(symbol,'period'),{signal,maxBytes:MAX_BYTES,timeoutMs:3500,processTimeoutMs:4000});
 if(status!==200||signal?.aborted)return null;
 return parseFinancials(raw,{symbol,kind:'period',receivedAt:now()});
}
function issuerPeriodSummary(period,code,start,end){
 if(!validTime(start)||!codeOK(code)||!validFinancialDataset(period,code,'period',end)||period.receivedAt<start)return null;
 const source=period.source,version={symbol:code,source,datasets:{period}};
 const review=periodOperatingReview([version],{code,asOf:end});
 if(review?.scope!=='general-enterprise')return null;
 const {reportDate,publicationDate,updatedDate,receivedAt,recurring}=review;
 const features=financialFeatures(version,{code,asOf:end});
 const values={};
 for(const key of ['roePct','debtAssetsPct','grossMarginPct','grossMarginPctPriorYear','operatingCashPerShare','operatingCashPerSharePriorYear']){
  if(features[key]&&(!key.endsWith('PriorYear')||period.records.some(row=>
    row.reportDate===features[key].reportDate&&row.organizationType==='通用')))values[key]=features[key].value;
 }
 if(!recurring&&!Object.keys(values).some(k=>!k.endsWith('PriorYear')))return null;
 return Object.freeze({code,source,reportDate,publicationDate,updatedDate,receivedAt,sha256:period.rawHash,
  verifiedExternal:false,values:Object.freeze({...values,...recurring})});
}
module.exports={financialDeclarationExcluded:excluded,fetchIssuerPeriod,issuerPeriodSummary,targetFor,requestFinancialBytes,parseFinancials,fetchPublicStockFinancials,financialFeatures,latestCashRatioCheck,periodOperatingReview};
