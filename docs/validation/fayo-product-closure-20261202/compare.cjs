// Read a private copy of the original batch; publish aggregate counts only.
'use strict';
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'../../..');
const base='82f93c8e89978db80c3b13d32e0d030384a441d8';
const bytes=fs.readFileSync(process.argv[2]),rows=JSON.parse(bytes);
const source=execFileSync('git',['show',base+':V6_BO/server.js'],{cwd:root,maxBuffer:8e6,encoding:'utf8'});
const fragment=(from,to)=>{const a=source.indexOf(from),b=source.indexOf(to,a);if(a<0||b<=a)throw Error('baseline anchor missing');return source.slice(a,b);};
const listedDaysAgo=Function(fragment('function listedDaysAgo(ld)', '\n}')+'\n}\nreturn listedDaysAgo;')();
const capTooSmall=Function(fragment('function capTooSmall(s)', '\n')+'\nreturn capTooSmall;')();
const analysis=require(path.join(root,'V6_BO/analysis'));
const old=Function('universe','A','listedDaysAgo','capTooSmall',fragment('  const all = universe.filter(s =>','  const codes = [...set.keys()];')+'return {all,set};');
const {prescreenCandidates,scanCoverage}=require(path.join(root,'V6_BO/src/core/candidate-scan-coverage'));
const before=()=>old(rows,analysis,listedDaysAgo,capTooSmall);
const after=()=>prescreenCandidates(rows,{isJunkName:analysis.isJunkName,listedDaysAgo,capTooSmall});
const times={before:[],after:[]};
for(let pair=0;pair<21;pair++){
 for(const [name,fn] of (pair%2?[['after',after],['before',before]]:[['before',before],['after',after]])){
  const start=performance.now();fn();times[name].push(performance.now()-start);
 }
}
const first=before(),last=after(),codes=[...last.set.keys()];
const result={base,inputSha256:crypto.createHash('sha256').update(bytes).digest('hex'),received:rows.length,
 sourceCounts:{},dated:rows.filter(r=>r.tradeDate).length,flowKnown:rows.filter(r=>Number.isFinite(r.mainInflow)).length,
 before:{eligibleScope:first.all.length,prescreened:first.set.size},after:{eligibleScope:last.all.length,prescreened:codes.length},
 onlyOld:[...first.set.keys()].filter(code=>!last.set.has(code)).length,onlyNew:codes.filter(code=>!first.set.has(code)).length,
 runtime:process.version,timingMs:times,historyEvaluationRun:false,
 coverage:scanCoverage({universe:rows,prescreened:codes,scored:[]})};
for(const row of rows)result.sourceCounts[row.quoteSource]=(result.sourceCounts[row.quoteSource]||0)+1;
console.log(JSON.stringify(result,null,2));
