import test from 'node:test';
import assert from 'node:assert/strict';
import gap from '../src/core/evidence-gap-ledger.js';
import {projectReadinessGaps} from '../public/nova/evidence-workbench.mjs';
const now=Date.parse('2026-12-01T10:00:00+08:00');
const fixture=(components,dependencies=[])=>({schemaVersion:1,protocol:'fayo-system-readiness-v1',asOf:now,instanceRole:'primary',components,dependencies,evidenceGapLedger:gap.buildEvidenceGapLedger({components,dependencies,asOf:now,replica:false}),readOnly:true,canTrade:false,canNotify:false,writesAccount:false});
test('original readiness ledger is joined without strengthening receipts or changing the source',()=>{
 const c=[{id:'quotes',label:'报价',status:'missing-data',reasonCodes:['QUOTE_SOURCE_CONFLICT'],missing:['原始报价冲突'],affects:['盘面']},{id:'history-financial',label:'财报',status:'unverified',reasonCodes:['FINANCIAL_ARCHIVE_VALIDATION_PENDING']},{id:'ok',label:'已有回执',status:'normal'}];
 const d=[{id:'actual-notification-delivery',ready:false,missing:['实际设备回执']}],r=fixture(c,d),before=JSON.stringify(r),v=projectReadinessGaps(r,now);
 assert.equal(v.status,'observed');assert.equal(v.rows.length,3);assert.equal(v.normal.length,1);
 assert.ok(v.rows.some(x=>x.kind==='conflict'&&x.affects[0]==='盘面'));assert.ok(v.rows.some(x=>x.progress.includes('校验中')));
 assert.equal(JSON.stringify(r),before);
});
test('bad coverage, identities, role, future time and dispatch flags fail closed',()=>{
 const r=fixture([{id:'quotes',status:'missing-data',reasonCodes:['DATA_GAP']}]),g=r.evidenceGapLedger;
 for(const patch of [{asOf:now+1},{instanceRole:'replica'},{evidenceGapLedger:{...g,rows:[],gapCount:0}},{evidenceGapLedger:{...g,rows:[{...g.rows[0],dispatchAllowed:true}]}}])
 assert.equal(projectReadinessGaps({...r,...patch},now).status,'unknown');
 assert.equal(projectReadinessGaps(null,now).status,'unknown');
});
test('bounded zero requires a valid original zero ledger',()=>{
 const v=projectReadinessGaps(fixture([{id:'quotes',status:'normal'}]),now);assert.equal(v.status,'observed');assert.equal(v.rows.length,0);assert.equal(v.normal.length,1);
});
