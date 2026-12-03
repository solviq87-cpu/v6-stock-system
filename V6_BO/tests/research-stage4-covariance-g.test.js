'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {sampleCovariance,shrinkCovariance,researchCovariance,choleskyPSD}=require('../src/core/research-covariance-shrinkage');
let s=13;const rand=()=>{s=s*16807%2147483647;return s/2147483647-0.5;};
function corrMatrix(assets,days,rho){
 // 生成相关结构：common factor + idiosyncratic
 const out=[];
 for(let a=0;a<assets;a++){const row=[];for(let t=0;t<days;t++)row.push(null);out.push(row);}
 const factor=Array.from({length:days},()=>rand());
 for(let a=0;a<assets;a++)for(let t=0;t<days;t++)out[a][t]=rho*factor[t]+Math.sqrt(1-rho*rho)*rand();
 return out;
}
test('G06 缺失收益成对完整估计，覆盖不足保持 null 不填零',()=>{
 const m=corrMatrix(3,60,0.5);
 for(let t=0;t<55;t++)m[0][t]=null; // 资产0大量缺失
 const r=sampleCovariance(m,{minOverlap:10});
 assert.equal(r.status,'unknown');
 assert.equal(r.reason,'insufficient-pairwise-overlap');
 assert.ok(r.overlaps[0][1]<10,'honest overlap count');
 assert.equal(Object.hasOwn(r,'cov'),false,'insufficient overlap cannot publish an implicitly zero-filled covariance matrix');
 const ok=sampleCovariance(corrMatrix(3,60,0.5),{minOverlap:10});
 assert.equal(ok.status,'ok');
 assert.ok(ok.cov[0][0]>0);
});
test('G06 收缩后矩阵保持对称且 Cholesky 可分解；奇异原始矩阵被识别',()=>{
 const m=corrMatrix(4,120,0.7);
 const est=sampleCovariance(m);
 const {shrunk,intensity}=shrinkCovariance(est.cov);
 assert.ok(intensity>=0&&intensity<=1);
 for(let i=0;i<4;i++)for(let j=0;j<4;j++)assert.ok(Math.abs(shrunk[i][j]-shrunk[j][i])<1e-12,'symmetric');
 assert.ok(choleskyPSD(shrunk),'shrunk matrix decomposable');
 // 完全共线：两资产收益恒等 → 原始协方差奇异
 const singular=[m[0],[...m[0]],m[1],m[2]];
 const r2=researchCovariance(singular);
 assert.equal(r2.status,'ok');
 assert.equal(r2.rawPSD,false,'singular raw matrix honestly flagged');
 assert.equal(r2.shrunkPSD,true,'shrunk matrix restored');
 assert.ok(r2.note.includes('非正定'));
});
test('G06 小样本不稳定标记；缺失不静默填零；参数门禁',()=>{
 const small=researchCovariance(corrMatrix(5,20,0.3));
 assert.equal(small.smallSample,true,'days < 5*assets flagged');
 assert.ok(small.note.includes('小样本'));
 assert.equal(sampleCovariance([[1,2],[1]]).reason,'invalid-returns');
 assert.equal(sampleCovariance(corrMatrix(2,30,0.1),{minOverlap:100}).reason,'invalid-overlap');
 // 与真实方差对照：单资产恒定收益 → 方差 0 → 非正定（如实）
 const flat=researchCovariance([Array(60).fill(0.01),Array(60).fill(0.01)]);
 assert.equal(flat.rawPSD,false);
});
