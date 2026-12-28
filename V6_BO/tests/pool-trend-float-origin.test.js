'use strict';
// Keep the approved float-cap rule separate from personal total-cap preferences.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const file=require.resolve('../server.js'),source=fs.readFileSync(file,'utf8');
const req=require('node:module').createRequire(file),A=req('./analysis');
const bars=Array.from({length:72},(_,i)=>{
 const close=+(10+i*.02).toFixed(2);
 return {close,open:close-.01,high:close+.02,low:close-.02,volume:1000000,amount:100000000,pct:.20};
});
function section(start,end){
 const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b);
}
const branch=section('    const t = A.trendPoolCheck({','    // 连阳票单独收集');
const logger=section('  console.log(`[pool] 趋势票池完成','\n');
function evaluate(mktcap,floatCap){
 const s={code:'600000',name:'测试股票',price:bars.at(-1).close,mainInflow:20000000,mktcap,floatCap};
 const seen=[],trendRej={cap:0,jumpy:0,other:0},lines=[];
 const result=vm.runInNewContext(branch+'\nt;',{require:req,trendRej,s,k:{rows:bars},trendFunds:[],thsF:null,
  A:{trendPoolCheck(input){seen.push(input);return A.trendPoolCheck(input);}}});
 vm.runInNewContext(logger,{trendRej,trend:result.ok?[result]:[],console:{log:s=>lines.push(s)}});
 assert.equal(seen.length,1);assert.equal(seen[0].floatCap,floatCap);assert.equal('mktcap' in seen[0],false);
 return {result,trendRej,line:lines[0]};
}

test('only the original float cap reaches trend eligibility, including the exact 50亿元 boundary before rounding',()=>{
 const below=evaluate(500e8,50e8-1),equal=evaluate(500e8,50e8);
 assert.equal(below.result.capYi,equal.result.capYi,'display values round to the same one-decimal 亿元 figure');
 assert.equal(below.result.capOk,false);assert.equal(below.result.ok,false);assert.equal(below.trendRej.cap,1);
 assert.equal(equal.result.capOk,true);assert.equal(equal.result.ok,true);assert.equal(equal.trendRej.cap,0);
 assert.match(below.line,/流通市值<50亿 1 只/);assert.match(equal.line,/流通市值<50亿 0 只/);
 assert.deepEqual(equal.result,evaluate(200e8,50e8).result);
 assert.match(source,/trendResult:t,price:s\.price,mainInflow:s\.mainInflow,thsNetAmt:[^\n]*floatCap:s\.floatCap/);
});

test('29, 200 and 500亿元 totals never substitute for an unknown float cap or override an explicit float rejection',async()=>{
 const totals=[29e8,200e8,500e8];
 const unknown=totals.map(total=>evaluate(total,undefined).result);
 for(const r of unknown){
  assert.equal(r.capYi,null);assert.equal(r.capOk,null);assert.equal(r.capUnknown,true);
  assert.equal(r.ok,true);assert.deepEqual(r,unknown[0]);
 }
 for(const total of totals){
  const r=evaluate(total,20e8).result;
  assert.equal(r.capOk,false);assert.equal(r.capYi,20);assert.equal(r.ok,false);
 }
 const {topSystemPicks}=await import('../src/core/system-pick-rules.mjs');
 const candidates=totals.map((mktcap,i)=>({code:String(600000+i),name:'合格样本',paths:['温和连阳'],score:90,mktcap,floatCap:20e8}));
 assert.deepEqual(topSystemPicks(candidates).map(row=>row.mktcap),totals);
 assert.equal(topSystemPicks(candidates.map(row=>({...row,riskBlocked:true}))).length,0);
});
