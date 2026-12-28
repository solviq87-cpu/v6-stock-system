// Run from V6_BO with Node 22. Local code only, no network, no notifications.
'use strict';
const fs = require('node:fs');
const {execFileSync} = require('node:child_process');
const {performance} = require('node:perf_hooks');
const assert = require('node:assert/strict');
const base='ac685781c4f1c67c087f2943fe204d590b40b07f';
const before=execFileSync('git',['show',base+':V6_BO/server.js'],{encoding:'utf8',maxBuffer:8e6});
const after=fs.readFileSync('server.js','utf8');
function compile(source) {
  const wrapper=source.slice(source.indexOf('function classifyNeutral('),source.indexOf('function mergeArchive('));
  const call=source.match(/const neutral = (classifyNeutral\(raw[^;]*);/)[1];
  return new Function('raw','items',`
    const nameOf = null;
    function classifyNewsRows(rows) { return rows; }
    ${wrapper}
    return ${call};`);
}
const a = compile(before), b = compile(after);
for (const n of [200,600]) {
  const raw = Array.from({length:n},(_,i)=>({code:'event-'+i}));
  const items = raw.filter((_,i)=>i%2===0).map(x=>({id:x.code}));
  assert.deepEqual(a(raw,items),b(raw,items));
  let checks=0;
  function sample(f) {
    const start=performance.now();
    for(let i=0;i<25;i++)checks+=f(raw,items).length;
    return (performance.now()-start)*1000/25;
  }
  for(let i=0;i<8;i++){sample(a);sample(b);}
  const old=[],current=[];
  for(let i=0;i<31;i++) {
    if(i%2){old.push(sample(a)); current.push(sample(b));}
    else{current.push(sample(b)); old.push(sample(a));}
  }
  function stats(values){values.sort((a,b)=>a-b);return [values[15],values[29]].map(x=>x.toFixed(2));}
  console.log({n,checks,old:stats(old),current:stats(current)});
}
