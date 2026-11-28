'use strict';
// Reproducible isolated algorithm benchmark. Not a production latency test.
const {performance}=require('node:perf_hooks'),assert=require('node:assert/strict'),crypto=require('node:crypto'),os=require('node:os');
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
const key=x=>JSON.stringify([x.source,x.eventId]);
function before(events,evidence){
 const chain=events.filter(e=>key(e.evidence)===key(evidence)),last=chain.at(-1);
 const same=chain.find(e=>e.evidence.sourceRevisionId===evidence.sourceRevisionId);
 if(same){const omitReceipt=x=>{const {receivedAt,...rest}=x;return rest;};if(hash(omitReceipt(same.evidence))!==hash(omitReceipt(evidence)))throw Error('CONFLICTING_SOURCE_REVISION');return same;}
 if(!last&&evidence.kind!=='original')throw Error('MISSING_ORIGINAL_OR_WRONG_SOURCE');
 if(last&&(evidence.kind==='original'||last.evidence.kind==='retracted'||evidence.supersedes!==last.eventHash))throw Error('WRONG_SUPERSEDES_OR_TERMINAL_RETRACTION');
 if(last&&(evidence.receivedAt<last.evidence.receivedAt||evidence.publishedAt!==last.evidence.publishedAt||
 last.evidence.revisedAt!==null&&evidence.revisedAt!==null&&evidence.revisedAt<last.evidence.revisedAt))throw Error('REVISION_TIME_OR_ORIGINAL_PUBLICATION_CHANGED');
 return null;
}
// Extract the actual installed index functions; do not maintain a second algorithm.
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.resolve(__dirname,'../src/core/news-evidence-journal.js'),'utf8');
const start=source.indexOf('function indexEvent('),end=source.indexOf('function readJournal(',start);
if(start<0||end<=start)throw Error('indexed source unavailable');
const {indexEvent,checkNext}=new Function('key','hash',source.slice(start,end)+'\nreturn {indexEvent,checkNext};')(key,hash);
const base=Date.parse('2026-11-28T09:30:00+08:00'),input=[];
for(let i=0;i<1500;i++){const original={source:'fixture-source',eventId:'event-'+i,sourceRevisionId:'first',kind:'original',supersedes:null,publishedAt:base-1000,receivedAt:base,revisedAt:null,title:'fixture '+i};
 const a={evidence:original,eventHash:hash(original)},revised={...original,sourceRevisionId:'second',kind:'revised',supersedes:a.eventHash,receivedAt:base+1000,revisedAt:base+500,title:'revised '+i};
 input.push(a,{evidence:revised,eventHash:hash(revised)});}
function oldRun(){const out=[];for(const e of input){assert.equal(before(out,e.evidence),null);out.push(e);}return out.length;}
function newRun(){const idx=new Map();let n=0;for(const e of input){assert.equal(checkNext(idx,e.evidence),null);indexEvent(idx,e);n++;}return n;}
assert.equal(oldRun(),newRun());const a=[],b=[];
for(let i=0;i<3;i++){let p=performance.now();assert.equal(oldRun(),3000);a.push(performance.now()-p);p=performance.now();assert.equal(newRun(),3000);b.push(performance.now()-p);}
const original=input[0],revised=input[1],ev=[original,revised],idx=new Map();ev.forEach(e=>indexEvent(idx,e));
const capture=fn=>{try{return {result:fn()?.eventHash??null};}catch(e){return {error:e.message};}};
const cases=[original.evidence,{...original.evidence,receivedAt:base+1},{...original.evidence,title:'tampered'},{...revised.evidence,sourceRevisionId:'third',supersedes:'wrong'},{...revised.evidence,sourceRevisionId:'third',supersedes:revised.eventHash,revisedAt:base+100},{...revised.evidence,sourceRevisionId:'third',supersedes:revised.eventHash,receivedAt:base+2000,revisedAt:base+1500}];
for(const c of cases)assert.deepEqual(capture(()=>before(ev,c)),capture(()=>checkNext(idx,c)));
const median=xs=>+[...xs].sort((a,b)=>a-b)[1].toFixed(3);
console.log(JSON.stringify({node:process.version,cpu:os.cpus()[0]?.model,parallelism:os.availableParallelism(),scope:'generated chain lookup only; excludes disk/full journal and production latency',events:3000,rounds:3,beforeMs:a.map(v=>+v.toFixed(3)),afterMs:b.map(v=>+v.toFixed(3)),beforeMedianMs:median(a),afterMedianMs:median(b),equivalenceCases:cases.length},null,2));
