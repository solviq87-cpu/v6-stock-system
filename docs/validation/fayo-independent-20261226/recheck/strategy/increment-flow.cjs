'use strict';
// Isolated comparison. No fetch or subscriptions. Uses only already held local files. Scores are not probabilities.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const req=require('node:module').createRequire(path.resolve('server.js'));
const P=path.join(process.env.FAYO_PRIVATE,'fields'),O=__dirname,load=p=>JSON.parse(fs.readFileSync(p)),read=f=>load(path.join(P,f)),audit=f=>load(path.join(O,f));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),H=f=>sha(fs.readFileSync(f)),hash=x=>sha(JSON.stringify(x));
const plan=audit('increment-plan.json'),e=audit('increment-input.json');
assert.equal(e.planSha256,H(path.join(O,'increment-plan.json')));assert(e.verifiedAgainstXlsx);
for(const [k,v]of Object.entries(plan.code))assert.equal(H(k),v);
assert.equal(H(path.join(P,'bars.json')),e.privateBarsSha256);
const raw=read('bars.json'),codes=plan.tickers,dateList=Object.keys(raw[codes[0]]).sort();assert.equal(dateList.length,119);
const B=req('./bazi.js'),{fetchCloseFlow}=req('./src/research/close-stock-details.js'),{usableFundingEvidence}=req('./src/core/decision-evidence.js');
const {runNativeDaily}=req('./src/core/native-strategy-daily-runner');
const cells=[],snapshots={},plus=[],hist={source:'imported',provider:'SZSE',asOf:dateList.at(-1),datasetId:'SZSE1815-all-methods',priceBasis:'unadjusted',stocks:codes.map(symbol=>({symbol,bars:dateList.map(d=>raw[symbol][d])}))};
const rel=(n,v,a)=>v?Math.abs(n/v/a-1):null;
const cmp=(n,v,a)=>v===0?(n===0?'zero':'broken'):rel(n,v,a)<=.02?'2%':rel(n,v,a)<=.05?'5%':'over5%';
const count=(arr,fn)=>{const o={};for(const a of arr){const k=fn(a);o[k]=(o[k]||0)+1;}return o;};
const slim=(r,base)=>({fund:r.dims.fund.score,partialTotal:r.total,verdict:r.verdict,stage:r.stage,criticalMissing:r.coverage.criticalMissing.length,complete:r.evidenceComplete,deltaFund:r.dims.fund.score-base.dims.fund.score,deltaTotal:+(r.total-base.total).toFixed(1)});
const calc=(inp,mainInflow,base,day)=>{
 const x=B.evaluate({...inp,mainInflow}),fund=x.dims.fund.fundsEvidence;
 assert.equal(fund.net,mainInflow);assert.equal(fund.observed,true);
 assert.equal(x.calibrationCertified,false);
 assert(!usableFundingEvidence(fund,{code:inp.code,day,now:Date.parse(day+'T23:59:59.999+08:00')}));
 for(const k of ['position','support','trend'])assert.deepEqual(x.dims[k],base.dims[k]);
 assert.equal(x.dims.fund.score,Math.min(100,Math.max(0,base.dims.fund.score+(mainInflow>0?16:mainInflow<0?-18:0))));
 return slim(x,base);
};
(async()=>{
 const {parseSinaFundFlow}=await import(pathToFileURL(path.resolve('public/nova/muse-fund-flow.mjs')).href);
 for(const code of codes){
  const text=fs.readFileSync(path.join(P,'flow'+code+'.json'),'utf8'),r=JSON.parse(text).reverse(),src=e.series[code].flow;
  assert.equal(sha(text),src.sha256);
  const at=Date.parse(src.knownAt)+1;
  for(const [idx,q]of r.entries()){
   const day=q.opendate,i=59+idx,b=raw[code][day],next=raw[code][dateList[i+1]],rows=dateList.slice(i-59,i+1).map(d=>raw[code][d]);
   assert.equal(day,dateList[i]);assert.equal(rows.length,60);assert.equal(rows.at(-1),b);
   const source=await fetchCloseFlow(code,day,{clock:()=>at,expectedClose:b.close,request:async u=>{
    const url=new URL(u);if(url.hostname==='push2his.eastmoney.com')return {raw:Buffer.alloc(0),status:404};
    assert.equal(u.replace('num=6&','num=60&'),src.url);return {raw:Buffer.from(text),status:200};
   }});
   const x=parseSinaFundFlow(text,{code,expectedDate:day,expectedClose:b.close,expectedAmountYuan:b.amount});
   const xl=Number(q.r0_net),main=Number(q.netamount);
   const inp={code,name:b.name,date:day,rows,price:b.close};
   const initial=hash(inp),base=B.evaluate(inp);assert.equal(base.dims.fund.fundsEvidence.observed,false);
   const good=+q.trade===b.close;assert.equal(!!source,good);
   const v={code,day,priceExact:good,muse:x.status,amtMain:cmp(main,+q.ratioamount,b.amount),amtXl:cmp(xl,+q.r0_ratio,b.amount),turnoverOutside:+q.turnover>1000,opposite:Math.sign(xl)*Math.sign(main)===-1,target:!next?'unmatured':next.prevClose!==b.close?'action':next.close>b.close?'up':next.close===b.close?'flat':'down',base:slim(base,base)};
   if(source){
    assert.equal(source.mainInflow,xl);assert.equal(source.flowKnownAt,at);assert(source.flowSource.includes('超大单'));
    assert.equal(source.flowClose,b.close);assert.equal(source.code,code);assert.equal(source.day,day);
    v.r0=calc(inp,source.mainInflow,base,day);
    snapshots[code+'/'+day]={symbol:code,observedThrough:day,name:b.name,knownAt:at,fundsRetrievedAt:at,fundsTradeDate:day,mainInflow:source.mainInflow};
    if(x.status==='ok'){
     assert.equal(x.netAmountYuan,main);assert.equal(x.r0NetYuan,xl);
     v.main=calc(inp,x.netAmountYuan,base,day);
     v.bothAmounts=x.checks.amountOk===true&&+q.r0_ratio!==0;
    }
   }
   assert.equal(hash(inp),initial);cells.push(v);
  }
 }
 const summarize=(arr,key)=>{
  const rows=arr.filter(q=>q[key]);
  const changes=rows.filter(q=>q[key].verdict!==q.base.verdict);
  const sum=k=>rows.reduce((a,v)=>a+v[key][k],0);
  const matrix={};
  for(const v of rows){const k=v.base.verdict+'→'+v[key].verdict;((matrix[k]??={})[v.target]??=0);matrix[k][v.target]++;}
  return {count:rows.length,complete:rows.filter(v=>v[key].complete).length,deltaFund:rows.length?+(sum('deltaFund')/rows.length).toFixed(6):null,
   deltaTotal:rows.length?+(sum('deltaTotal')/rows.length).toFixed(6):null,changed:changes.length,knownCritical:rows.filter(v=>!v[key].criticalMissing).length,
   pairedMatrixByNextClose:matrix,pairedTargets:count(rows,q=>q.target)};
 };
 const stats=arr=>({N:arr.length,closeExact:count(arr,x=>x.priceExact),muse:count(arr,x=>x.muse),scopeOppositeSign:arr.filter(x=>x.opposite).length,
  amountXl:count(arr,x=>x.amtXl),amountMain:count(arr,x=>x.amtMain),r0Only:summarize(arr,'r0'),main:summarize(arr,'main'),
  jointConfirmed:{r0:summarize(arr.filter(v=>v.bothAmounts),'r0'),main:summarize(arr.filter(v=>v.bothAmounts),'main'),
   signOpposite:arr.filter(v=>v.bothAmounts&&v.opposite).length,verdictNotEqual:arr.filter(v=>v.bothAmounts&&v.main.verdict!==v.r0.verdict).length},
  matureConfirmedTargetNoReferenceBreak:arr.filter(v=>v.bothAmounts&&!['action','unmatured'].includes(v.target)).length});
 const replay=runNativeDaily(hist,{snapshots,splitDay:59,generatedAt:new Date().toISOString()});
 const late=Object.keys(snapshots).length;assert.equal(late,cells.filter(q=>q.r0).length);
 const rejection=replay.details.filter(v=>v.results.bazi.rejectedDataInputs?.includes('snapshot')).length;
 assert.equal(rejection,late);assert.equal(replay.barTiming.unavailable,357);
 assert.equal(replay.coverage.bazi.evaluated,0);
 const table=path.join(O,'increment-cells.csv');
 const headings=['code','date','closeExact','mainAmount','xlargeAmount','turnoverOver1000','muse','differentSigns','bothAmounts','target','baseScore','baseVerdict','xlargeScore','xlargeDelta','xlargeVerdict','mainScore','mainDelta','mainVerdict'];
 const rows=cells.map(q=>[q.code,q.day,q.priceExact,q.amtMain,q.amtXl,q.turnoverOutside,q.muse,q.opposite,q.bothAmounts??null,q.target,q.base.partialTotal,q.base.verdict,q.r0?.partialTotal,q.r0?.deltaFund,q.r0?.verdict,q.main?.partialTotal,q.main?.deltaFund,q.main?.verdict]);
 fs.writeFileSync(table,[headings,...rows].map(v=>v.join(',')).join('\n')+'\n');
 const report={pin:e.pin,plan:e.planSha256,cellSha256:H(table),runAt:new Date().toISOString(),retrospectiveOnly:true,strictAdmission:{native:replay.barTiming,
  lateSnapshotCount:late,nativeRejected:rejection,bazi:replay.coverage.bazi,decisionFundingAccepted:0,fundSourceMinute:null,canTrade:replay.canTrade,verifiedLive:replay.verifiedLive},
  total:stats(cells),bySymbol:Object.fromEntries(codes.map(c=>[c,stats(cells.filter(v=>v.code===c))])),fn115:cells.filter(q=>q.code!=='000837'&&['2026-12-17','2026-12-18'].includes(q.day))};
 assert.equal(cells.length,180);fs.writeFileSync(path.join(O,'increment-flow.json'),JSON.stringify(report,null,2)+'\n');console.log(report.strictAdmission,report.total);
})().catch(err=>{console.error(err);process.exitCode=1;});
