'use strict';
// A present-day security-basic snapshot can identify delisted candidates for
// collection, not establish what an old decision knew. Reuse the existing PIT
// universe and historical evidence stores; no new ledger or fake membership.
const safe=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,canTrain:false,verifiedExternal:false,rawReceiptVerified:false,fullHistoricalUniverseVerified:false,pointInTimeMembershipVerified:false});
const time=x=>Number.isSafeInteger(x)&&x>=946684800000&&x<4102444800000;
const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString().slice(0,10)===x;
const chinaDay=x=>new Date(x+28800000).toISOString().slice(0,10);
const genuine=x=>x&&typeof x==='object'&&!Array.isArray(x)&&!['simulated','synthetic','fixture','mock','testSample','conflict','sourceConflict','withdrawn','revoked','retracted','superseded','invalidated','canTrade','canTrain','canNotify','verifiedLive'].some(k=>x[k]===true);
const security=x=>typeof x==='string'&&/^(?:sh\.(?:600|601|603|605|688|689)\d{3}|sz\.(?:000|001|002|003|300|301)\d{3}|sz\.302132)$/.test(x);
function projectBaoStockSecurityBasic(input){
 if(!genuine(input)||input.provider!=='baostock'||input.interface!=='query_stock_basic'||
    !time(input.receivedAt)||!time(input.asOf)||input.receivedAt>input.asOf||
    !Array.isArray(input.rows)||input.rows.length>20000)throw Error('invalid security-basic receipt');
 const date=chinaDay(input.receivedAt),byId=new Map(),conflicts=new Set();let rejected=0,nonStock=0;
 for(const r of input.rows){
  if(!genuine(r)){rejected++;continue;}
  if(['2','3','4','5'].includes(r.type)){nonStock++;continue;}
  if(r.type!=='1'||!security(r.code)||typeof r.code_name!=='string'||!r.code_name.trim()||r.code_name.length>128||/[\x00-\x1f\x7f]/.test(r.code_name)||
     !validDay(r.ipoDate)||r.ipoDate>date||!['0','1'].includes(r.status)||
     r.status==='0'&&(!validDay(r.outDate)||r.outDate<r.ipoDate||r.outDate>date)){
   rejected++;continue;
  }
  const code=r.code.slice(3),exchange=r.code.startsWith('sh.')?'SH':'SZ',key=exchange+':'+code;
  const row={subject:key,code,exchange,name:r.code_name.trim(),listedOn:r.ipoDate,
   delistedOn:r.status==='0'?r.outDate:null,reportedStatus:r.status==='0'?'delisted':'listed',
   source:'baostock',sourceInterface:input.interface,sourcePublishedAt:null,firstObservedAt:input.receivedAt,
   knownAt:input.receivedAt,previousSymbol:null,identityHistoryVerified:false,eligibleAtHistoricalOpen:null,...safe};
  if(conflicts.has(key))continue;
  if(byId.has(key)&&JSON.stringify(byId.get(key))!==JSON.stringify(row)){byId.delete(key);conflicts.add(key);}
  else if(!byId.has(key))byId.set(key,row);
 }
 const rows=[...byId.values()].sort((a,b)=>a.subject.localeCompare(b.subject));
 return {schemaVersion:1,mode:'baostock-current-security-basic-candidate',provider:'baostock',interface:input.interface,
  receivedAt:input.receivedAt,asOf:input.asOf,scope:'SH-SZ-stock-candidates-only',rows,
  declaredRows:input.rows.length,nonStockRows:nonStock,rejectedRows:rejected,conflictingSubjects:[...conflicts].sort(),
  delistedCandidates:rows.filter(r=>r.reportedStatus==='delisted').length,completeRosterVerified:false,...safe};
}
function securityBasicAt(input,{subject,decisionAt}={}){
 if(!time(decisionAt)||typeof subject!=='string'||!/^(SH|SZ):\d{6}$/.test(subject))throw Error('invalid security query');
 // Check cutoff before parsing an observation. An after-the-fact roster
 // cannot be copied into an old point-in-time sample even when IPO predates it.
 const base={subject,decisionAt,observation:null,eligible:null,...safe};
 if(!time(input?.receivedAt)||input.receivedAt>decisionAt)return {...base,status:'not-known-at-decision'};
 const projected=projectBaoStockSecurityBasic({...input,asOf:decisionAt});
 if(projected.conflictingSubjects.includes(subject))return {...base,status:'conflicting-security-basic'};
 const observation=projected.rows.find(r=>r.subject===subject);
 return observation?{...base,status:'current-roster-observation-only',observation}:{...base,status:'missing-security-basic'};
}
module.exports={projectBaoStockSecurityBasic,securityBasicAt};
