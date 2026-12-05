'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {assessExternalProposal}=require('../src/core/skill-zero-cost-gate');
const {parseFinancials}=require('../src/core/public-stock-financials');
const {normalizeRiskReceipt}=require('../src/core/risk-alert-lifecycle');
const {dailyDiagnostics}=require('../src/core/pick-review-diagnostics');
const {summarizeSettledNetReturns}=require('../src/core/holding-period-comparison');
const {assessFactorRedundancy}=require('../src/core/factor-redundancy');
const {policyStudy}=require('../src/core/fayo-policy-macro-study');
const now=Date.parse('2026-11-25T16:00:00+08:00'),code='600000',day='2026-11-25',hash='a'.repeat(64);
const proposal={action:'run',feeCny:0,requiresPayment:false,requiresPoints:false,requiresSubscription:false,requiresBillingAccount:false,requiresPaymentMethod:false,trial:false,autoCharge:false,usesPaidQuota:false,quotaExhausted:false,mayOverage:false,licenseVerified:true,dataAccessVerified:true};
test('A43 invalid proposal declarations, accessors and proxy traps cannot become reviewed permissions',()=>{
 const skill={id:'local',policy:'local-workflow'};let calls=0;const p={...proposal};Object.defineProperty(p,'remoteScript',{get(){calls++;return false},enumerable:true});
 assert.equal(assessExternalProposal(skill,p).status,'REJECTED_SECURITY');assert.equal(calls,0);
 assert.equal(assessExternalProposal(skill,Object.create(proposal)).status,'REJECTED');
 const proxy=new Proxy(proposal,{get(){calls++;throw Error('trap');}});assert.equal(assessExternalProposal(skill,proxy).allowed,false);assert.equal(calls,0);
 for(const patch of [{permissions:Array(1)},{remoteScript:'false'},{permissions:['local-research','local-research']}])
  assert.equal(assessExternalProposal(skill,{...proposal,...patch}).status,'REJECTED_SECURITY');
 const ok=assessExternalProposal(skill,proposal);assert.equal(ok.allowed,false);assert.equal(ok.networkAllowed,false);
});
test('A40 malformed UTF8 and contradictory raw financial identity do not enter extracted data',()=>{
 const row={SECURITY_CODE:code,SECUCODE:code+'.SH',CURRENCY:'CNY',REPORT_DATE:'2026-09-30',NOTICE_DATE:'2026-10-30',UPDATE_DATE:'2026-10-30',ROEJQ:10};
 const raw=x=>JSON.stringify({success:true,result:{data:[x]}}),opts={symbol:code,kind:'period',receivedAt:now};
 for(const patch of [{code:'000001'},{sourceConflict:true},{mock:'false'}])assert.throws(()=>parseFinancials(raw({...row,...patch}),opts));
 assert.throws(()=>parseFinancials(Buffer.concat([Buffer.from(raw(row).slice(0,-1)+',"bad":"'),Buffer.from([255]),Buffer.from('"}')]),opts),/UTF-8/);
 assert.equal(parseFinancials(raw(row),opts).records[0].values.ROEJQ,10);
});
test('A41 both private receipt aliases are considered, receiver status stays unconfirmed',()=>{
 for(const x of [{ok:true,msg:'ok',message:'timeout'},{ok:true,msg:'ok',message:'HTTP 400'},{ok:true,gatewayAccepted:'true'}])
  assert.equal(normalizeRiskReceipt(x).status,'unconfirmed');
 assert.equal(normalizeRiskReceipt({ok:true,msg:'ok'}).status,'gateway-accepted');
 assert.equal(normalizeRiskReceipt({ok:true,msg:'ok'}).receiverConfirmed,false);
});
test('A36 repeated frozen security yields one disputed observation, not two outcomes',()=>{
 const frozen=[{hash,data:{day,at:now,rule:'test',status:'selected',scan:{status:'finished',examined:1,validQuotes:1},selected:[{code}]}}];
 const row=changePct=>({code,role:'selected',freezeHash:hash,windows:[{target:'2026-11-26',status:'observed',changePct}]});
 const d=dailyDiagnostics(frozen,[row(2),row(-2)]);assert.equal(d.recent.selected,1);assert.equal(d.recent.observed,0);assert.equal(d.recent.failureCounts.conflict,1);
 assert.equal(d.recent.duplicateReviewRows,1);
});
test('A42 explicit duplicate settled identity is not an independent sample',()=>{
 const trade=(extra={})=>({symbol:code,buyDay:1,sellDay:2,shares:100,costBasis:1000,netPnl:100,...extra});
 const report=trades=>({trades,metrics:{closedTrades:trades.length},orders:[],cashFlows:[]});
 const v=summarizeSettledNetReturns(report([trade({eventId:'same'}),trade({eventId:'same',netPnl:200}),trade({sourceConflict:true}),trade({code:'000001'}),trade({netPnl:0})]));
 assert.equal(v.usableRecords,1);assert.equal(v.p50Pct,0);assert.equal(summarizeSettledNetReturns(report([trade(),trade()])).usableRecords,2);
});
test('B18 shared rank vectors preserve tie and inverse relationships, reject sparse cross section',()=>{
 const ids=['a','b','c'],reliability={a:{reliable:true,meanIC:.33},b:{reliable:true,meanIC:.21},c:{reliable:true,meanIC:.08}};
 const rows=Array.from({length:25},(_,i)=>({day:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),rows:Array.from({length:6},(_,j)=>({values:{a:10+j*10,b:10+j*10,c:80-j*10}}))}));
 const r=assessFactorRedundancy(rows,ids,reliability);assert.deepEqual(r.suppressedFactorIds,['b']);assert.equal(r.pairs[1].relationship,'strong-inverse');
 delete rows[0].rows[0];assert.throws(()=>assessFactorRedundancy(rows,ids,reliability));
});
test('A34 same-clock policy revisions cannot support a current declaration by arbitrary order',()=>{
 const original={eventHash:hash,recordedAt:now-1000,sequence:1,evidence:{source:'policy',eventId:'n',kind:'original',publishedAt:now-5000,receivedAt:now-2000,url:'https://example.test',body:'policy'}};
 const other={...original,eventHash:'b'.repeat(64),evidence:{...original.evidence,body:'different'}};
 const p={id:'p',revision:1,source:'policy',kind:'stage',policyId:'p',stage:'announced',effectiveDate:null,newsRef:hash,archiveHash:hash,recordedAt:now-500,inputOrigin:'explicit-private-import'};
 assert.equal(policyStudy([p],[other,original],null,{asOf:now}).stages[0].status,'unbound');
 assert.equal(policyStudy([p],[original],null,{asOf:now}).stages[0].status,'current-declaration');
});
