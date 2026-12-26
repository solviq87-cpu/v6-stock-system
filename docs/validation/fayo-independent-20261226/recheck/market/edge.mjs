import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=path.resolve(process.argv[2],'V6_BO'),local=path.resolve(process.argv[3]);
const {recalcReconHealth9}=await import(root+'/public/nova/muse-p1b-recon-health-recalc.mjs');
const body=fs.readFileSync(local+'/edge-input.json'),{rows,first,last}=JSON.parse(body);
const expected=process.argv[4]==='proposed';
const sha=b=>createHash('sha256').update(b).digest('hex');
const sample=rows[0];
assert.equal(sample.code,'002101');assert(sample.atLimitUp);
const omit=(x,...keys)=>Object.fromEntries(Object.entries(x).filter(([k,v])=>!keys.includes(k)));
const control={realUpper:sample,ordinary:rows[1],allPriceEvidenceOmitted:omit(sample,'price','limitUp','limitDown','volume'),
 priceOmitted:omit(sample,'price'),priceNull:{...sample,price:null},limitOmitted:omit(sample,'limitUp'),limitNull:{...sample,limitUp:null},
 volumeOmitted:omit(sample,'volume'),volumeNull:{...sample,volume:null},explicitZeroVolume:{...sample,volume:0},
 bothBoundsMissing:omit(sample,'limitUp','limitDown'),participationOver5NoPrice:{...omit(sample,'price','limitUp','limitDown','volume'),plannedAmount:sample.avgDailyAmount*0.2}};
function test(id,entries){
 const raw=recalcReconHealth9(id,{ctx:{tradeDate:sample.tradeDate,maxParticipationPct:5},rows:entries});
 const p=raw.computed,m=p.metrics;
 const exec=id==='40.a';
 return {status:raw.status,total:entries.length,knownDenominator:p.denominator,numerator:p.numerator,ratePct:p.ratePct,
  yes:exec?p.numerator:m.fillableHitCount,no:exec?(m.ineligibleCount??null):p.numerator,
  unknown:exec?(m.unknownCount??null):(m.unknownFillHitCount??null),
  ...(entries.length>1?{buckets:m.buckets,coveragePct:m.coveragePct}:{}),violations:raw.violations};
}
const result={inputsSha:sha(body),moduleSha:sha(fs.readFileSync(root+'/public/nova/muse-p1b-recon-health-recalc.mjs')),
  context:'SZSE 2026-12-25, one lot at close as a hypothetical plan only. 5% is a test threshold. Negatives deliberately remove fields. No executed order or scanner signal.',
  first,last,sample,probes:{},mixed:null};
for(const id of ['13.a','40.a']){
 const tests=result.probes[id]={};
 for(const [k,row] of Object.entries(control))tests[k]=test(id,[row]);
 if(expected){
  for(const [key,probe] of Object.entries(tests)){
   const limitHit=id==='40.a'&&key==='participationOver5NoPrice';
   const good=key==='ordinary',bad=key==='explicitZeroVolume'||limitHit;
   assert.equal(probe.yes,+good,id+' '+key);
   assert.equal(probe.no,+bad,id+' '+key);
   assert.equal(probe.knownDenominator,+good+(+bad),id+' '+key);
   assert.equal(probe.unknown,+(!good&&!bad),id+' '+key);
   assert.equal(probe.ratePct,good?(id==='40.a'?100:0):bad?(id==='40.a'?0:100):null,id+' '+key);
  }
 }
}
const mixed=[sample,rows[1],omit(rows[2],'price','limitUp','limitDown','volume'),
 {...rows[3],plannedAmount:rows[3].avgDailyAmount*0.2},{...rows[4],volume:0}];
result.mixed=test('40.a',mixed);
if(expected){
 const p=result.mixed;
 assert.equal(p.total,5);assert.equal(p.yes,1);assert.equal(p.no,2);assert.equal(p.unknown,2);
 assert.equal(p.coveragePct,60);assert.equal(p.knownDenominator,3);
 assert.equal(p.status,'insufficient-samples');
 assert.equal(p.buckets['<=1%'].n,4);assert.equal(p.buckets['<=1%'].unknown,2);
 assert.equal(p.buckets['<=1%'].executableRatePct,50);
}
console.log(JSON.stringify(result,null,2));
