'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const R=req('./src/core/strategy-registry-coverage.js'),sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const I=__dirname,F=path.join(I,'panel-matrix.csv'),csv=fs.readFileSync(F,'utf8'),digest=sha(csv);
const extra=require(path.join(I,'panel-extra.json'));
assert.equal(digest,require(path.join(I,'panel-matrix.json')).csv['panel-matrix.csv']);
assert.equal(extra.sha,sha(fs.readFileSync('src/core/strategy-registry-coverage.js')));
assert.deepEqual(JSON.parse(JSON.stringify(R.declaredLeaves())),extra.registry);
assert(!csv.includes('"'));const [header,...data]=csv.trimEnd().split('\n'),fields=header.split(',');
const scope='SZSE 2026-09-28 to 12-25, 1167 terminal-universe symbols, late T+1 open to T+5 close, conditional one-lot-or-more, commissions, fees, no slippage, no fill claim.';
const rows=data.map(t=>{
 const q=t.split(',');assert.equal(fields.length,q.length);
 const r=Object.fromEntries(fields.map((k,j)=>[k,q[j]]));
 assert.equal(+r.passRows + +r.failRows + +r.unknownOrOutside,+r.symbolDays);
 if(+r.hitsWithPrice===0)assert.equal(r.net0Bp,'');
 else assert.ok(+r.daysWithPricedHits>0&&+r.hitsWithPrice<=+r.passRows&&r.net0Bp&&Number.isFinite(+r.net0Bp));
 return {...r,evidenceHash:sha(header+'\n'+t+'\n')};
});
const environments=[...new Set(rows.map(r=>r.environment))],N=R.declaredLeaves().length;
assert.equal(rows.length,environments.length*N);
assert.equal(new Set(rows.map(r=>r.declaredKey+'|'+r.environment)).size,rows.length);
const cells=rows.filter(r=>+r.hitsWithPrice).map(r=>({declaredKey:r.declaredKey,environment:r.environment,evidenceHash:r.evidenceHash,scope,samples:+r.hitsWithPrice,meanNetReturnPct:+r.net0Bp/100}));
const evaluations=cells.filter(c=>c.environment==='all').map(c=>({...c,status:'evaluated'}));
const mat=R.projectEnvironmentStrategyMatrix({environments,cells}),all=R.projectAllStrategyEvaluation({evaluations});
assert.equal(mat.matrix.length,N);assert.equal(mat.totalCells,rows.length);assert.equal(mat.suppliedCells,cells.length);assert.equal(mat.unknownCells,rows.length-cells.length);
assert.equal(mat.invalidCells+mat.unregisteredCells+mat.duplicateCells,0);
assert(!mat.canTrade&&!mat.contentMature&&!mat.allStrategiesEvaluated&&!mat.acceptanceRegistered);
assert(!all.canTrade&&!all.acceptanceRegistered&&!all.allStrategiesIndependentlyVerified);
for(const row of mat.matrix)for(const e of environments){
 const q=row.cells[e],f=cells.find(c=>c.declaredKey===row.declaredKey&&c.environment===e);
 if(!f){assert.equal(q.status,'unknown-not-supplied');continue;}
 assert.equal(q.evidenceHash,f.evidenceHash);assert.equal(q.meanNetReturnPct,f.meanNetReturnPct);assert.equal(q.samples,f.samples);
}
assert.equal(all.evaluated,evaluations.length);
const ctrl=[...cells,cells[0],{...cells[1],declaredKey:'unregistered'},{...cells[2],declaredKey:'native:python',evidenceHash:'bad'}];
const bad=R.projectEnvironmentStrategyMatrix({environments,cells:ctrl});
assert.equal(bad.invalidCells,1);assert.equal(bad.duplicateCells,1);assert.equal(bad.unregisteredCells,1);assert.equal(bad.suppliedCells,mat.suppliedCells-1);
const q=bad.matrix.find(r=>r.declaredKey===cells[0].declaredKey).cells[cells[0].environment];assert.equal(q.status,'unknown-duplicate-cell');
const projected={csv:digest,registry:extra.sha,rule:'Hash UTF8 including CSV header, LF, one row, LF. Groups with a priced observation are supplied, including research leaves outside the native runner. All other cells are explicitly omitted. This adapter never approves a formal signal.',scope,projection:{...mat,matrix:undefined},overview:all,controls:{duplicateStatus:q.status,duplicates:bad.duplicateCells,unknown:bad.unregisteredCells,badHash:bad.invalidCells,supplied:bad.suppliedCells}};
fs.writeFileSync(path.join(I,'projection.json'),JSON.stringify(projected,null,2)+'\n');
console.log({total:mat.totalCells,supplied:mat.suppliedCells,unknown:mat.unknownCells,evaluated:all.evaluated,pendingOwnerRuling:all.pendingOwnerRuling,missing:all.unknownNotSupplied});
