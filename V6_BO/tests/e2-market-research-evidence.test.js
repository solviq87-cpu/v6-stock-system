'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {projectBaoStockSecurityBasic,securityBasicAt}=require('../src/core/e2-baostock-security-basic');
const {buildE2EvidenceCoverage}=require('../src/core/e2-market-evidence-coverage');
const at=Date.parse('2026-12-01T16:00:00+08:00');
const raw={code:'sh.600001',code_name:'样本',ipoDate:'2001-01-01',outDate:'2025-11-30',type:'1',status:'0'};
const input={provider:'baostock',interface:'query_stock_basic',receivedAt:at,asOf:at};
test('delisted candidates retained but later roster cannot backfill historic knowledge',()=>{
 const x={...input,rows:[raw,{...raw,code:'sz.000001',status:'1',outDate:'1990-01-01'},{...raw,code:'sh.000001',type:'2'}]};
 const p=projectBaoStockSecurityBasic(x);assert.equal(p.rows.length,2);assert.equal(p.delistedCandidates,1);assert.equal(p.nonStockRows,1);
 assert.equal(p.rows[0].delistedOn,'2025-11-30');assert.equal(p.rows[1].delistedOn,null);
 assert.equal(securityBasicAt(x,{subject:'SH:600001',decisionAt:at-1}).status,'not-known-at-decision');
 const now=securityBasicAt(x,{subject:'SH:600001',decisionAt:at});assert.equal(now.status,'current-roster-observation-only');
 assert.equal(now.eligible,null);assert.equal(now.pointInTimeMembershipVerified,false);assert.equal(now.observation.knownAt,at);
 assert.equal(now.observation.previousSymbol,null);
});
test('wrong market, missing dates, future delist and conflicting duplicates fail closed',()=>{
 const x={...input,rows:[raw,{...raw,code_name:'另一名字'},{...raw,code:'sz.600001'},{...raw,code:'sh.600002',outDate:''},{...raw,code:'sh.600003',outDate:'2026-12-02'},{...raw,code:'sh.600004',type:'1',status:'2'}]};
 const p=projectBaoStockSecurityBasic(x);assert.equal(p.rows.length,0);assert.equal(p.rejectedRows,4);assert.deepEqual(p.conflictingSubjects,['SH:600001']);
 assert.equal(securityBasicAt(x,{subject:'SH:600001',decisionAt:at}).status,'conflicting-security-basic');
 assert.throws(()=>projectBaoStockSecurityBasic({...x,asOf:at-1}));
});
const route=(id,upstreamGroup,dataClass='a-share-quote')=>({id,market:'CN',dataClass,upstreamGroup,access:'permission-review',declaredAdapter:'public-quote-probe',observationState:'not-probed',attemptedOnThisExactRoute:false,successfulQuoteObservation:null});
const routes=[route('eastmoney','eastmoney'),route('easyquotation-em-test','eastmoney'),route('tencent','tencent')];
const readiness={schemaVersion:2,mode:'read-only-registered-source-readiness-evidence',auditedAt:new Date(at).toISOString(),summary:{registeredRoutes:routes.length},routes};
const e1={VERSION:'fayo-evidence-contract-v1',matchEvidenceSupply(d){return {version:this.VERSION,canTrade:false,canNotify:false,canTrain:false,candidates:routes.filter(r=>r.market===d.market&&r.dataClass===d.dataClass).map(r=>({sourceId:r.id,group:r.upstreamGroup,access:r.access,adapter:r.declaredAdapter,dispatchAllowed:false,permissionVerified:false}))};}};
test('coverage uses E1 exact class, not wrapper count or inferred field success',()=>{
 const a=buildE2EvidenceCoverage({asOf:at,readiness,e1Contract:e1});
 const q=a.items.find(x=>x.demand.factKey==='last-price'&&x.demand.market==='CN');
 assert.equal(q.candidates.length,3);assert.equal(q.catalogueGroups,2);assert.equal(q.actualFieldCoverage,null);
 assert.equal(q.candidates[0].successfulQuoteObservation,null);assert.equal(q.canTrade,false);
 const fund=a.items.find(x=>x.demand.dataClass==='cn-margin-disclosure');assert.equal(fund.status,'catalogue-class-gap');
 assert.equal(a.taskRows.length,22);assert.equal(a.summary.realEvidenceAdmitted,null);assert.equal(a.actualDispatch,false);
});
test('unmerged E1 is explicitly unavailable and mismatch cannot fabricate a registered route',()=>{
 const a=buildE2EvidenceCoverage({asOf:at,readiness});assert.equal(a.contractVersion,null);assert.equal(a.summary.catalogueClassGaps,null);
 assert.ok(a.items.every(i=>i.status==='e1-contract-unavailable'&&i.candidates.length===0));
 const forged={...e1,matchEvidenceSupply(d){const r=e1.matchEvidenceSupply(d);r.candidates.push({sourceId:'forged',group:'other',dispatchAllowed:false,permissionVerified:false});return r;}};
 assert.throws(()=>buildE2EvidenceCoverage({asOf:at,readiness,e1Contract:forged}));
 assert.throws(()=>buildE2EvidenceCoverage({asOf:at-1,readiness,e1Contract:e1}));
});
