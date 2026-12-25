'use strict';
// Isolated synthetic inputs only; nothing here is real market evidence or a
// trading/weight certification. Same-shaped fixture as
// deep-decision-research.test.js:243-255 (explicit calendar, unadjusted bars).
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../src/core/deep-decision-research');
const G=require('../src/core/research-covariance-shrinkage');
const now=Date.parse('2026-11-13T10:00:00+08:00');
const symbols=['600000','600001'];
function calendarDates(){
 const dates=[];for(let t=Date.parse('2026-09-01T00:00:00Z');dates.length<45;t+=86400000)if(![0,6].includes(new Date(t).getUTCDay()))dates.push(new Date(t).toISOString().slice(0,10));
 return dates;
}
function portfolioArchive(ids=symbols,{collinear=false}={}){
 const p={candidates:ids.map(symbol=>({symbol})),horizonDays:1,correlation:null};
 const dates=calendarDates();
 const archive={scope:'live',bars:ids.flatMap((code,j)=>dates.map((date,i)=>{
  const close=collinear?10+i*.02+Math.sin(i*3)*.2:10+j*5+i*.02+Math.sin(i*(j+1))*.2;
  return {code,date,period:'日K',priceBasis:'unadjusted',source:'V6/eastmoney',volumeUnit:'shares',
   open:close,close,high:close+.5,low:close-.5,volume:1000000,amount:10000000+i*1000,
   knownAt:Date.parse(date+'T16:00:00+08:00'),corporateAction:false,corporateActionKnownAt:Date.parse(date+'T16:00:00+08:00')};}))};
 const recordedAt=Date.parse(dates[0]+'T09:00:00+08:00'),events=[{kind:'analysis',hash:'3'.repeat(64),recordedAt,
  data:{asOf:recordedAt,symbol:ids[0],tradeDates:dates,calendarEvidence:{source:'explicit-test-calendar',observedAt:recordedAt}}}];
 return {p,archive,events,dates,ids};
}
// Independent reconstruction of the same mature aligned windows used by the
// archive bridge (no corporate actions in this fixture), assets × windows.
function alignedReturns({archive,dates,ids}){
 const close=new Map(archive.bars.map(b=>[b.code+'/'+b.date,b.close]));
 return ids.map(id=>dates.slice(1).map((end,i)=>(100*close.get(id+'/'+end))/(100*close.get(id+'/'+dates[i]))-1));
}
const expectedKeys=['schemaVersion','status','assets','days','sampleFingerprint','source','knownAt','asOf','priceBasis',
 'shrinkageIntensity','rawPSD','shrunkPSD','smallSample','estimator','note',
 'researchOnly','canTrade','canNotify','weightsChanged','actualExecutionClaim','limitations'].sort();

test('G06 shrinkage comparison is consumed by archive evidence with the same aligned fingerprint and no matrix payload',()=>{
 const fixture=portfolioArchive(),{p,archive,events}=fixture;
 const r=D.derivePortfolioArchiveEvidence(archive,events,p,{asOf:now}),diag=r.covarianceDiagnostics;
 assert.equal(diag.status,'descriptive-aligned-history');
 const est=G.researchCovariance(alignedReturns(fixture),{minOverlap:10});
 assert.equal(est.status,'ok');
 const sc=diag.shrinkageComparison;
 assert.equal(sc.status,'descriptive-aligned-history');
 assert.match(sc.sampleFingerprint,/^[a-f0-9]{64}$/);
 assert.equal(sc.sampleFingerprint,diag.sampleFingerprint,'same aligned archive fingerprint as the diagnostics');
 for(const key of ['source','knownAt','asOf','priceBasis'])assert.equal(sc[key],diag[key],'same '+key+' as the diagnostics');
 assert.equal(sc.assets,est.assets);assert.equal(sc.assets,diag.symbols.length);
 assert.equal(sc.days,est.days);assert.equal(sc.days,diag.sampleCount);
 assert.equal(sc.shrinkageIntensity,est.shrinkageIntensity,'intensity from the same complete windows, no zero fill');
 assert.equal(typeof sc.shrinkageIntensity,'number');assert.ok(Number.isFinite(sc.shrinkageIntensity)&&sc.shrinkageIntensity>=0&&sc.shrinkageIntensity<=1);
 for(const key of ['rawPSD','shrunkPSD','smallSample']){assert.equal(typeof sc[key],'boolean');assert.equal(sc[key],est[key]);}
 assert.equal(sc.estimator,'ledoit-wolf-style-intensity-not-optimal');assert.equal(sc.note,est.note);
 assert.deepEqual(Object.keys(sc).sort(),expectedKeys,'fixed descriptive field set; no shrunk/covariance matrix in the report');
 assert.equal(sc.researchOnly,true);
 for(const key of ['canTrade','canNotify','weightsChanged','actualExecutionClaim'])assert.equal(sc[key],false);
 assert.ok(sc.limitations.some(x=>x.includes('不是 Ledoit–Wolf 最优强度估计')));
 assert.ok(sc.limitations.some(x=>x.includes('不认证权重')&&x.includes('交易权限')));
 assert.ok(sc.limitations.some(x=>x.includes('不补零')));
 // The pre-existing receipt and its usable readout fields stay untouched.
 assert.equal(diag.comparisons.length,4);assert.equal(diag.shrinkageEstimator,'fixed-scaled-identity-comparison-not-Ledoit-Wolf');
 assert.equal(diag.weightsChanged,false);assert.equal(diag.canTrade,false);assert.equal(diag.actualExecutionClaim,false);
 assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);assert.equal(r.productionWeightsChanged,false);
 assert.equal(r.weightsChanged,undefined,'no new weight flag on archiveEvidence');
 assert.equal(r.researchOnly,true);assert.equal(r.sourceAuthenticated,false);
 assert.equal(r.correlation.sampleCount,diag.sampleCount);assert.equal(r.descriptiveBaseline.length,2);
});

test('G06 perfectly collinear original matrix is reported non-PSD and never promoted to PD or a weight certification',()=>{
 const fixture=portfolioArchive(symbols,{collinear:true}),{p,archive,events}=fixture;
 const r=D.derivePortfolioArchiveEvidence(archive,events,p,{asOf:now}),diag=r.covarianceDiagnostics,sc=diag.shrinkageComparison;
 const est=G.researchCovariance(alignedReturns(fixture),{minOverlap:10});
 assert.equal(diag.status,'descriptive-aligned-history');assert.equal(diag.diagnostics.positiveDefinite,false);
 assert.equal(est.rawPSD,false);assert.equal(sc.status,'descriptive-aligned-history');
 assert.equal(sc.rawPSD,false,'cannot write rawPSD:false as PD');assert.equal(sc.shrunkPSD,true);
 assert.equal(sc.shrinkageIntensity,est.shrinkageIntensity);assert.match(sc.note,/非正定/);
 assert.equal(sc.weightsChanged,false);assert.equal(sc.canTrade,false);assert.equal(sc.canNotify,false);assert.equal(sc.actualExecutionClaim,false);
 assert.ok(sc.limitations.some(x=>x.includes('不认证权重')));
 assert.deepEqual(Object.keys(sc).sort(),expectedKeys);
});

test('G06 small-sample flag stays descriptive and the existing flags never flip',()=>{
 const ids=Array.from({length:12},(_,i)=>String(600000+i));
 const fixture=portfolioArchive(ids,{collinear:true}),{p,archive,events}=fixture;
 const r=D.derivePortfolioArchiveEvidence(archive,events,p,{asOf:now}),sc=r.covarianceDiagnostics.shrinkageComparison;
 assert.equal(r.covarianceDiagnostics.status,'descriptive-aligned-history');
 assert.equal(sc.status,'descriptive-aligned-history');assert.equal(sc.smallSample,true);
 assert.equal(sc.canTrade,false);assert.equal(sc.canNotify,false);assert.equal(sc.weightsChanged,false);
 assert.equal(r.canTrade,false);assert.equal(r.productionWeightsChanged,false);
});

test('G06 incomplete windows produce no fabricated comparison, zero fill or permission',()=>{
 const {p,archive,events}=portfolioArchive();archive.bars[44].amount=null;delete archive.bars[43].corporateAction;
 const r=D.derivePortfolioArchiveEvidence(archive,events,p,{asOf:now});
 assert.equal(r.correlation,null);assert.equal(r.covarianceDiagnostics,null,'no comparison when aligned windows are missing');
 assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);assert.equal(r.weightsChanged,undefined);
 assert.ok(r.missing.some(x=>x.includes('人民币成交额')));
});

test('G06 a dropped bar shortens both the diagnostics and the shrinkage windows identically',()=>{
 const fixture=portfolioArchive(),{p,archive,events,dates,ids}=fixture;
 archive.bars=archive.bars.filter(b=>!(b.code==='600001'&&b.date===dates.at(-1)));
 const r=D.derivePortfolioArchiveEvidence(archive,events,p,{asOf:now}),diag=r.covarianceDiagnostics,sc=diag.shrinkageComparison;
 const est=G.researchCovariance(alignedReturns({archive,dates:dates.slice(0,-1),ids}),{minOverlap:10});
 assert.equal(diag.status,'descriptive-aligned-history');assert.equal(diag.sampleCount,43);
 assert.equal(sc.status,'descriptive-aligned-history');assert.equal(sc.days,diag.sampleCount,'no zero fill or mixed sample sets');
 assert.equal(sc.sampleFingerprint,diag.sampleFingerprint);assert.equal(sc.shrinkageIntensity,est.shrinkageIntensity);
 for(const key of ['rawPSD','shrunkPSD','smallSample'])assert.equal(sc[key],est[key]);
 assert.equal(sc.canTrade,false);assert.equal(sc.weightsChanged,false);assert.equal(sc.actualExecutionClaim,false);
 assert.deepEqual(Object.keys(sc).sort(),expectedKeys);
});
