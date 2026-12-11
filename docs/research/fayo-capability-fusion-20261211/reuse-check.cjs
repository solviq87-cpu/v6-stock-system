'use strict';
// Isolated synthetic cross-module check. No network, business worker or production data.
const test=require('node:test'),assert=require('node:assert/strict');
const {resolveUpstream}=require('../../../V6_BO/src/core/data-source-lineage');
const {candidateRationale}=require('../../../V6_BO/src/strategy/candidate-rationale');
const {buildDailyConclusion}=require('../../../V6_BO/src/core/research-daily-conclusion');
const {createSixLinkageRunner}=require('../../../V6_BO/src/core/six-linkage-research-runner');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const at=Date.parse('2026-12-10T07:00:00Z');
test('three wrapper labels collapse to one publisher without gaining independence',()=>{
 const sources=['eastmoney','efinance','akshare-em-daily'].map(id=>resolveUpstream(id));
 assert.equal(new Set(sources.map(x=>x.group)).size,1);
 assert.ok(sources.every(x=>x.verifiedIndependent===false&&x.canTrade===false));
});
test('candidate explanation with unavailable inputs stays evidence review and daily output has no authority',()=>{
 const item={symbol:'600001',tradable:false,patterns:{matched:[{id:'breakout',side:'bullish',status:'matched',label:'synthetic fixture'}]}};
 const before=JSON.stringify(item);const r=candidateRationale(item,{asOf:at});
 assert.equal(r.selection.officialCandidate,false);assert.equal(r.market.status,'unknown');assert.equal(r.sector.status,'unknown');
 assert.equal(JSON.stringify(item),before);
 const daily=buildDailyConclusion([],{asOf:at});
 assert.equal(daily.market.status,'unknown');assert.equal(daily.priority.length,0);
 assert.equal(daily.canTrade,false);assert.equal(daily.canNotify,false);assert.equal(daily.delivery.status,'report-only');
});
test('existing six linkage runner needs explicit input and yields research only, even with legal empty scope',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fusion-reuse-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const runner=createSixLinkageRunner({outputDir:dir});
 const report=runner.runOnce({stocks:[],asOfMs:at,tradeDates:['2026-12-10']});
 assert.equal(report.scanTotal,0);assert.equal(report.canNotify,false);assert.equal(report.canTrade,false);
 assert.equal(report.mode,'research-only');
 // Empty explicitly supplied scope does not assert full-market scanning.
 assert.equal(report.originalScoresPreserved,true);
});
