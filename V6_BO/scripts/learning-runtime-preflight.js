#!/usr/bin/env node
'use strict';
(async()=>{
 try{
  const args=process.argv.slice(2);
  if(args[0]==='--resources'){
   if(args.length>3||args.slice(1).some(x=>x.startsWith('--')))throw Error('invalid');
   const {readResourceIndex}=require('../src/core/quant-resource-index');
   console.log(JSON.stringify(readResourceIndex({query:args[1]??'',asOfDate:args[2]??null})));
   process.exitCode=0;return;
  }
  const {inspectLearningRuntime}=require('../src/core/learning-runtime-preflight');
  if(args.length>1||(args.length===1&&args[0]!=='--probe-model'))throw Error('invalid');
  const report=await inspectLearningRuntime({probeModel:args.length===1});
  console.log(JSON.stringify(report));
  process.exitCode=report.overall==='ready-for-research'?0:report.overall==='blocked'?1:2;
 }catch{console.log(JSON.stringify({status:'invalid-request',readOnly:true,researchOnly:true,canTrade:false,productionWeightsChanged:false}));process.exitCode=1;}
})();
