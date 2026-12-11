'use strict';
// Original-source compatibility experiment, pure synthetic civil dates.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../../../..'),file='V6_BO/src/core/research-stats-validity.js',baseline='2c9fdbb07a84915b387294cca44d5bb848c5f73e';
const oldSource=cp.execFileSync('git',['show',baseline+':'+file],{cwd:root,encoding:'utf8'}),old={exports:{}};
vm.runInNewContext(oldSource,{module:old});const current=require(path.join(root,file));
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');let comparisons=0;
for(const n of [10,20,60,100,252])for(const seed of [1,2,3,42,2147483647])for(const shiftDays of [1,2,3,5,9]){
 const calendar=Array.from({length:n},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
 const events=calendar.filter((_,i)=>i%7===0).flatMap(day=>[{day},{day}]);
 const options={seed,shiftDays},before=JSON.stringify(old.exports.placeboShift(events,calendar,options)),after=JSON.stringify(current.placeboShift(events,calendar,options));
 assert.equal(after,before);comparisons++;
}
const out={baseline,synthetic:true,marketEffectCertified:false,comparisons,passed:comparisons,oldSourceSHA256:digest(oldSource),newSourceSHA256:digest(fs.readFileSync(path.join(root,file))),scope:'dense valid calendars: boundaries, seeds, cluster multiplicity and unavailable pseudo dates; exact JSON equivalence'};
fs.writeFileSync(path.join(__dirname,'compatibility.json'),JSON.stringify(out,null,2)+'\n');console.log(JSON.stringify(out));
