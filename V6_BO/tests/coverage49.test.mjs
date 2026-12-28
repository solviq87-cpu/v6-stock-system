import test from 'node:test';
import assert from 'node:assert/strict';
import {buildDeepResearchEvidence} from '../src/core/deep-research-evidence.js';
import {buildSystemReadiness} from '../src/core/system-readiness.js';
import {runtimeCoverage,researchCoverage} from '../src/server/card-coverage.js';
import {coverageFacts} from '../public/nova/coverage-readout.mjs';
import {cardReadIssue} from '../public/nova/card-read-integrity.mjs';

test('RT102 preserves failed component identities and rejects inconsistent clocks and duplicate rows',()=>{
 const report=buildSystemReadiness({schedules:{}});
 const row=report.components[0];
 row.status='failed';row.reasonCodes=['RUN_FAILED'];row.privateError='never expose';
 const result=runtimeCoverage(report);
 const path='/api/system/readiness',value={ok:true,result};
 assert.equal(cardReadIssue(path,value),null);
 assert.ok(coverageFacts(path,value).includes('运行失败 · quotes · RUN_FAILED'));
 assert.ok(!JSON.stringify(result).includes('never expose'));
 assert.throws(()=>coverageFacts(path,{ok:false,result}));
 assert.throws(()=>runtimeCoverage({...report,asOf:Date.now()+100000}));
 assert.throws(()=>runtimeCoverage({...report,components:[...report.components,row]}));
 assert.throws(()=>runtimeCoverage({...report,canTrade:true}));
});
test('RT066 unknown studies cannot become signals or impersonate another task',()=>{
 const now=Date.now();
 const research=buildDeepResearchEvidence({},{asOf:now});
 const report={mode:'fayo-deep-research',schemaVersion:1,generatedAt:now,revision:0,researchOnly:true,canTrade:false,canNotify:false,writesAccount:false,research};
 const path='/api/research/deep',value={ok:true,result:researchCoverage(report)};
 assert.equal(cardReadIssue(path,value),null);
 assert.equal(coverageFacts(path,value).filter(x=>x.includes('暂无观察')).length,6);
 assert.throws(()=>coverageFacts('/api/system/readiness',value));
 assert.throws(()=>researchCoverage({...report,generatedAt:now-1}));
 research.modules[67].verifiedLive=true;
 assert.throws(()=>researchCoverage(report));
 research.modules[67].verifiedLive=false;
 research.modules[67].status='observed-research';
 assert.throws(()=>researchCoverage(report));
});
