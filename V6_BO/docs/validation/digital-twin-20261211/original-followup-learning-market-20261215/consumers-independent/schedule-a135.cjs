'use strict';
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),cp=require('node:child_process'),crypto=require('node:crypto');
const root='/workspace/next-rerun-consumers',head='a13584b9dae7424f1d7bc6f6a99880cf11803aa5',base='01c751d92d07ecd24df6952f76bc98ca8a08f40a',sources=[];
function frozen(rel,rev=head){const filename=path.join(root,rel),raw=cp.execFileSync('git',['show',rev+':'+rel],{cwd:root});sources.push({path:rel,head:rev,sha256:crypto.createHash('sha256').update(raw).digest('hex')});const m=new Module(filename,module);m.filename=filename;m.paths=Module._nodeModulePaths(path.dirname(filename));m._compile(raw.toString('utf8'),filename);return m;}
const readMod=frozen('V6_BO/src/core/factor-daily-research-cycle.js');require.cache[readMod.filename]=readMod;
const readyMod=frozen('V6_BO/src/core/dtl-data-receipt-readiness.js');require.cache[readyMod.filename]=readyMod;
const consumerMod=frozen('V6_BO/src/core/dtl-original-market-consumers.js');require.cache[consumerMod.filename]=consumerMod;
const previous=frozen('V6_BO/src/core/factor-daily-research-cycle.js',base).exports;
const {assessDtlDataReceiptReadiness:assess}=readyMod.exports,{createOriginalMarketConsumers:create}=consumerMod.exports;
const asOf=Date.parse('2026-12-13T16:00:00+08:00'),dates=['2026-12-01','2026-12-02','2026-12-03','2026-12-04'],key='recovery-dimension-series',indexKey='index-breadth-same-window';let serial=0;
function fixture(){const file=path.join(__dirname,'synthetic-'+(++serial)+'.json'),av=[40,60,70,30],vol=[10,20,25,15],core=[0,2,3,1],strategy=[0,1,1,0],idx=[1,-1,.5,-.2];const data={schemaVersion:1,mode:'v6-dtl-close-market-research-evidence',researchOnly:true,canTrade:false,calendar:dates,snapshots:dates.map((tradeDate,i)=>{const knownAt=Date.parse(tradeDate+'T16:00:00+08:00');return {tradeDate,source:'independent-source',licenseScope:'boundary-control',snapshotScope:'close',receiptHash:String(i+1).repeat(64),universeBasis:'fixed-100',indexId:'index-a',indexChangePct:idx[i],knownAt,recordedAt:knownAt+300000,advancers:av[i],decliners:100-av[i],flat:0,universeCount:100,limitUp:0,limitDown:0,volume:vol[i],volumeUnit:'shares',volumeScope:'fixed-100',recoveryDimensions:Object.fromEntries([['coreStocks',core],['strategySignals',strategy]].map(([k,v])=>[k,{value:v[i],source:'independent-source',version:'v1',scope:'fixed-100',unit:'count',knownAt,recordedAt:knownAt+300000}]))};}),qs:{troughDate:dates[0],recoveryThresholds:{breadth:{direction:'at-or-above',value:.5},volume:{direction:'at-or-above',value:18},coreStocks:{direction:'at-or-above',value:2},strategySignals:{direction:'at-or-above',value:1}}}};
 const common={source:'independent-source',datasetId:'independent-dataset',knownAt:asOf-2000,recordedAt:asOf-1000,coverageStart:dates[0],coverageEnd:dates.at(-1),denominator:4,observedCount:4,scope:'fixed-100'};
 const evidence={[indexKey]:{...common,receiptHash:'5'.repeat(64),indexId:'index-a',indexReturnUnit:'ratio',rows:dates.map((date,i)=>({date,indexReturn:idx[i]/100,advancers:av[i],decliners:100-av[i]})),originalEvidenceFile:file},[key]:{originalEvidenceFile:file}};
 [['breadth',av.map(n=>n/100),'ratio'],['volume',vol,'shares'],['coreStocks',core,'count'],['strategySignals',strategy,'count']].forEach(([k,v,u],i)=>evidence[key][k]={...common,receiptHash:String(i+6).repeat(64),unit:u,rows:dates.map((date,n)=>({date,value:v[n]}))});
 function seal(){const raw=JSON.stringify(data);fs.writeFileSync(file,raw,{mode:0o600});for(const v of Object.values(evidence))v.originalFileSha256=crypto.createHash('sha256').update(raw).digest('hex');}seal();return{file,data,evidence,seal};}
function consume(f,k=key){const row=assess({evidence:f.evidence,asOf}).rows.find(r=>r.key===k);return {ready:row.status,out:create({evidence:f.evidence,asOf})[k].consume({row,researchOnly:true,canTrade:false})};}

const scheduleMod=frozen('V6_BO/src/core/dtl-rerun-schedule.js');
(async()=>{const cases=[];
for(const scenario of ['same-file-and-consistent-rows','explicit-row-future-clock']){
 const f=fixture();if(scenario==='explicit-row-future-clock')f.evidence[key].coreStocks.rows[1].knownAt=asOf+60000;
 const evidenceFile=f.file+'.schedule.json';fs.writeFileSync(evidenceFile,JSON.stringify({schemaVersion:1,mode:'v6-dtl-rerun-evidence',evidence:f.evidence}),{mode:0o600});
 const section={evidenceFile,journalDir:f.file+'.journal'},before=fs.readFileSync(f.file);
 const prepared=scheduleMod.exports.prepareDtlRerun(section,{now:asOf});
 const dispatch=await readyMod.exports.executeDtlIncrementalRerun(prepared.arg);
 const settled=scheduleMod.exports.settleDtlRerun(section,{now:asOf,prepared,dtlDispatch:dispatch});
 const expectedAdvance=scenario==='same-file-and-consistent-rows';
 cases.push({scenario,dispatchStatus:dispatch.status,stateAdvanced:settled.dtlStateAdvanced,expectedAdvance,unchangedOriginal:fs.readFileSync(f.file).equals(before),pass:settled.dtlStateAdvanced===expectedAdvance&&fs.readFileSync(f.file).equals(before)});
}
const out={head,scope:'Two independent synthetic schedule-state controls only; no production or old full suites',cases,pass:cases.filter(x=>x.pass).length,fail:cases.filter(x=>!x.pass).length};fs.writeFileSync(path.join(__dirname,'schedule-a135-result.json'),JSON.stringify(out,null,2)+'\n');console.log(JSON.stringify(out,null,2));process.exitCode=out.fail?1:0;
})().catch(e=>{console.error(e);process.exitCode=1;});
