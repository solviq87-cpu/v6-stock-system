'use strict';
// The existing dated membership table also owns optional dated security-master
// evidence. There is no second current-constituents table projected backwards.
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const stamp=s=>typeof s==='string'&&
 /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(s)&&
 validDate(s.slice(0,10))&&Number.isFinite(Date.parse(s));
const symbolOK=s=>typeof s==='string'&&/^\d{6}$/.test(s);
const label=s=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=128&&!/[\x00-\x1f\x7f]/.test(s);
const open=date=>Date.parse(date+'T09:30:00+08:00');
function validateSecurityMaster(row){
 const s=row.securityMaster;
 if(s===undefined)return;
 if(!s||Array.isArray(s)||!label(s.source)||!label(s.dataVersion)||!stamp(s.knownAt)||!stamp(s.availableAt)||
    Date.parse(s.knownAt)>Date.parse(s.availableAt)||!validDate(s.listedOn)||
    s.delistedOn!==null&&(!validDate(s.delistedOn)||s.delistedOn<s.listedOn)||
    !['main','chinext','star','bse'].includes(s.board)||typeof s.isST!=='boolean'||typeof s.suspended!=='boolean'||
    !Number.isFinite(s.limitPct)||s.limitPct<=0||s.limitPct>100||s.priceBasis!=='unadjusted'||
    !['none','recorded'].includes(s.corporateActionStatus)||!Array.isArray(s.actionIds)||s.actionIds.length>1000||
    s.actionIds.some(id=>!label(id))||new Set(s.actionIds).size!==s.actionIds.length||
    (s.corporateActionStatus==='none')!==(s.actionIds.length===0)||!label(s.feeVersion)||
    typeof s.evidenceHash!=='string'||!/^[a-f0-9]{64}$/.test(s.evidenceHash))throw Error('历史证券主数据缺少上市、退市、ST、停牌、板块、复权、公司行为或费用版本证据');
 if(row.eligible&&(row.from<s.listedOn||s.delistedOn!==null&&row.through>=s.delistedOn))
  throw Error('历史股票池把上市前或退市后区间标为可选');
}
function validateMembershipRow(row){
 if(!row||typeof row!=='object'||Array.isArray(row)||!symbolOK(row.symbol)||!validDate(row.from)||!validDate(row.through)||row.from>row.through||
    typeof row.eligible!=='boolean'||!label(row.source)||!stamp(row.knownAt))throw Error('历史股票池缺少有效证券身份、日期、来源或已知时点');
 if(row.sector!==undefined&&(typeof row.sector!=='string'||!row.sector||row.sector.length>80))throw Error('行业分类无效');
 validateSecurityMaster(row);
}
function validateUniverseHistory(rows){
 if(rows==null)return;
 if(!Array.isArray(rows)||!rows.length||rows.length>100000)throw Error('历史股票池无效');
 const groups=new Map(),hasMaster=rows.some(row=>row?.securityMaster!==undefined);
 for(const row of rows){
  validateMembershipRow(row);
  if(hasMaster&&row.securityMaster===undefined)throw Error('历史证券主数据覆盖不完整，禁止混用完整与缺失记录');
  if(!groups.has(row.symbol))groups.set(row.symbol,[]);groups.get(row.symbol).push(row);
 }
 for(const list of groups.values()){
  list.sort((a,b)=>a.from.localeCompare(b.from));
  for(let i=1;i<list.length;i++)if(list[i].from<=list[i-1].through)throw Error('历史股票池区间重叠');
 }
}
function universeObservation(rows,symbol,date,{at='close'}={}){
 if(rows==null)return {eligible:true,verified:false,sector:null};
 if(!Array.isArray(rows)||!symbolOK(symbol)||!validDate(date)||!['open','close'].includes(at))throw Error('股票池证券或决策日期无效');
 const decisionAt=Date.parse(date+(at==='open'?'T09:30:00+08:00':'T15:00:00+08:00')),
  matches=rows.filter(r=>r&&r.symbol===symbol&&r.from<=date&&date<=r.through),row=matches[0];
 if(matches.length>1)return {eligible:false,verified:false,sector:null,reason:'AMBIGUOUS_POINT_IN_TIME_MEMBERSHIP'};
 if(row)validateMembershipRow(row);
 if(!row||Date.parse(row.knownAt)>decisionAt)return {eligible:false,verified:false,sector:null,reason:'NO_POINT_IN_TIME_MEMBERSHIP'};
 const base={eligible:row.eligible,verified:false,sector:row.sector||null,source:row.source,knownAt:row.knownAt},s=row.securityMaster;
 if(s===undefined)return rows.some(r=>r.securityMaster!==undefined)?{...base,eligible:false,reason:'MISSING_POINT_IN_TIME_SECURITY_MASTER'}:base;
 if(Date.parse(s.availableAt)>decisionAt)return {...base,eligible:false,reason:'SECURITY_MASTER_NOT_AVAILABLE',securityCoverage:'not-available-at-decision'};
 const reason=date<s.listedOn?'NOT_YET_LISTED':
  s.delistedOn!==null&&date>=s.delistedOn?'DELISTED':s.suspended?'HISTORICAL_SUSPENSION':s.isST?'HISTORICAL_ST':null;
 return {...base,eligible:base.eligible&&!reason,reason,securityMaster:{...s},securityCoverage:'declared-unverified',securityLifecycle:{listingAgeCalendarDays:date>=s.listedOn?Math.round((Date.parse(date)-Date.parse(s.listedOn))/86400000):null,intervalFrom:row.from,intervalThrough:row.through,dataVersion:s.dataVersion,feeVersion:s.feeVersion,availableAt:s.availableAt,verifiedExternal:false}};
}

module.exports={validateUniverseHistory,universeObservation};
