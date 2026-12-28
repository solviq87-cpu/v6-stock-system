'use strict';
// EV09. Run from V6_BO. Compare the two original learning engines in fresh
// private directories. Never read or change an installed user's model files.
// The artificial series verifies handling of unusable labels only.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'private-learning-'));
const rows=[];
for(let date=Date.UTC(2026,6,1);rows.length<55;date+=86400000){
 const d=new Date(date);
 if([0,6].includes(d.getUTCDay()))continue;
 rows.push({date:d.toISOString().slice(0,10),open:10,close:10,low:9.8,high:10.2,pct:0,volume:500000,amount:5000000,turnover:1,complete:true});
}
Object.assign(rows.at(-1),{pct:10,high:11,close:11,amount:5300000});
const code='600000',entry=arr=>({[code]:{rows:arr,limitPct:10,name:'isolated'}});
function fresh(name){
 const dir=fs.mkdtempSync(path.join(root,'trial-'));
 for(const file of [name+'.js','analysis.js'])fs.copyFileSync(path.resolve(file),path.join(dir,file));
 fs.symlinkSync(path.resolve('src'),path.join(dir,'src'),'dir');
 return {file:path.join(dir,name+'.json'),api:require(path.join(dir,name+'.js'))};
}
const invalid={
  missing:{pct:null,close:null,high:null},noHigh:{pct:0,close:10,high:null},
  noClose:{pct:null,close:null,high:11},partial:{partial:true},incomplete:{complete:false},
  open:{closed:false},duplicate:{date:rows.at(-2).date},reversed:{date:rows.at(-3).date},
  stale:{stale:true},conflict:{conflict:true},withdrawn:{withdrawn:true},
  wrongSymbol:{code:'600001'},badSymbol:{symbol:'600001'},futureKnown:{knownAt:Date.parse('2097-01-01')},
};
const result=[];
function run(name,id,changes){
 const {api,file}=fresh(name);
 const apply=arr=>api.ingestAll(name==='ztpre'?{[code]:arr}:entry(arr));
 const read=()=>JSON.parse(fs.readFileSync(file,'utf8'));
 const uplift=(a,b)=>['n',...(name==='ztpre'?['hit','zt']:['hits','hitsZt'])].map(k=>b[k]-a[k]);
 const first=apply(rows.slice(0,-1));
 assert.ok(first.added>0);
 const before=read(),start=fs.readFileSync(file);
 const altered=[...rows.slice(0,-1),{...rows.at(-1),...changes}];
 const original=id==='validZero'?altered:rows;
 if(id!=='validZero'){
   let bad;
   try{bad=apply(altered);}catch{bad={added:0};}
   const stable=fs.readFileSync(file).equals(start);
   if(bad.added!==0||!stable)
     result.push({name,id,stage:'rejected',added:bad.added,stable,changes:uplift(before,read())});
 }
 const recovered=apply(original),after=read(),saved=fs.readFileSync(file);
 const expected=id==='validZero'?[1,0,0]:[1,1,1],actual=uplift(before,after);
 if(recovered.added!==1||!actual.every((x,i)=>x===expected[i]))
   result.push({name,id,stage:'recovered',added:recovered.added,changes:actual});
 const once=apply(original);
 assert.equal(once.added,0);
 assert.ok(saved.equals(fs.readFileSync(file)));
}
try {
 for(const name of ['ztpre','learnall']){
   run(name,'validZero',{pct:0,close:10,high:10.2,amount:5000000});
   for(const [id,patch] of Object.entries(invalid))run(name,id,patch);
 }
 console.log(JSON.stringify({localSeriesPerEngine:Object.keys(invalid).length+1,failed:result}));
 if(result.length)process.exitCode=1;
} finally {
 fs.rmSync(root,{recursive:true,force:true});
}
