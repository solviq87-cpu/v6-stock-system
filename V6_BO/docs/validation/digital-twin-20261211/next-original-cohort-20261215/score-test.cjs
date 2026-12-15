'use strict';
// Existing 09.q counts, less later occurrences of the same security.
// Only the later repeated rows need new outcome lookups. No score reconstruction.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {conditionalPermutation,pairedClusterInterval}=require('../../../../src/core/research-stats-validity');
function read(file,sha){
 const raw=fs.readFileSync(file);
 assert.equal(createHash('sha256').update(raw).digest('hex'),sha);
 return JSON.parse(raw);
}
const evidenceSha256='90b413c10a687cad710bb55696168da518a23f165fd858d5a03bfd83da620177';
const source=read(path.join(__dirname,'missed-study.json'),evidenceSha256);
const retained=name=>read(path.join(process.argv[2],name),source.inputs[name]);
const log=retained('auction-log.json'),dates=source.dates.filter(x=>x.auction);
assert.deepEqual(dates.map(d=>d.day),['2026-11-24','2026-11-26']);
const seen=new Set(),rows=[],days=[];
for(const {day,auction} of dates){
 const strong=log.filter(r=>r.date===day.replaceAll('-','')&&r.tier!=='sub');
 assert.equal(strong.length,auction.strong.total);
 const later=strong.filter(r=>seen.has(r.code));
 for(const r of strong)seen.add(r.code);
 const {byScore,higherSealed,higherBroken,tied}=auction.matchedScoreComparison;
 const originalAuc=(higherSealed+0.5*tied)/(higherSealed+higherBroken+tied);
 const counts={...auction.strong},excluded={sealed:0,broken:0,unmatched:0};
 if(later.length){
  const pools=retained('close-review-'+day+'.json');
  assert.equal(pools.day,day);
  for(const r of later){
   const matches=['sealed','broken'].filter(k=>pools[k].records.some(o=>o.symbol===r.code));
   assert(matches.length<=1);
   const result=matches[0]??'unmatched';
   excluded[result]++;counts[result]--;counts.total--;
   if(matches.length)assert(--byScore.find(x=>x.score===r.score)[result]>=0);
  }
 }
 const n=counts.sealed+counts.broken;
 assert.equal(n+counts.unmatched,counts.total);
 // Within-day mean midrank difference / n equals AUC - 1/2.
 let prior=0,sealedRankSum=0;
 for(const {sealed,broken} of [...byScore].reverse()){
  const rank=prior+(sealed+broken+1)/2;
  sealedRankSum+=rank*sealed;
  for(let i=0;i<sealed+broken;i++)rows.push({stratum:day,group:i<sealed?'treat':'control',value:rank/n});
  prior+=sealed+broken;
 }
 assert.equal(prior,n);
 const u=sealedRankSum-counts.sealed*(counts.sealed+1)/2;
 const auc=u/(counts.sealed*counts.broken);
 if(!later.length)assert.equal(auc,originalAuc);
 days.push({day,originalAuc,excluded,counts,n,u,auc});
}
assert.equal(seen.size,days.reduce((s,x)=>s+x.counts.total,0));
const permutation=conditionalPermutation(rows);
const clusterInterval=pairedClusterInterval(days.map(d=>({day:d.day,delta:d.auc-0.5})));
const weightedAuc=days.reduce((s,d)=>s+d.n*d.auc,0)/rows.length;
assert.equal(permutation.status,'ok');
assert(Math.abs(weightedAuc-0.5-permutation.observed)<1e-12);
console.log(JSON.stringify({evidenceSha256,days,distinctSecurities:seen.size,matched:rows.length,
 weightedAuc,permutation,exchangeabilityVerified:false,clusterInterval},null,2));
