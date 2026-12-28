'use strict';
const {executionLimits}=require(process.cwd()+'/src/core/paper-input-provenance');
const assert=require('node:assert/strict');
for(const percent of [5,10,20,30]){
 let upperCorrected=0,lowerCorrected=0,total=0;
 for(let cents=10;cents<=99999;++cents){
  const pct=percent/100,prev=cents/100;
  const exact=executionLimits(prev,pct),legacy=executionLimits(prev,pct,true);
  const check=direction=>Math.floor((cents*(100+direction*percent)+50)/100)/100;
  assert.equal(exact.upperLimit,check(1));assert.equal(exact.lowerLimit,check(-1));
  assert.equal(legacy.upperLimit,Math.round(prev*(1+pct)*100)/100);
  assert.equal(legacy.lowerLimit,Math.round(prev*(1-pct)*100)/100);
  upperCorrected+=Number(exact.upperLimit!==legacy.upperLimit);lowerCorrected+=Number(exact.lowerLimit!==legacy.lowerLimit);total++;
 }
 console.log(JSON.stringify({source:'cent-grid arithmetic only',percent,total,upperCorrected,lowerCorrected}));
}
