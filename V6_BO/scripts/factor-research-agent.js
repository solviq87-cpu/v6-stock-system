#!/usr/bin/env node
'use strict';
const path=require('node:path');
const {readBoundedJson}=require('../src/core/bounded-evidence-json');
const {safeNew}=require('./factor-shadow-evolution');
const {runAgent,readAgentStatus,validateConfig}=require('../src/core/factor-research-agent');
function parse(args){
 const [mode,configFile,...flags]=args;
 if(!['once','watch','status'].includes(mode)||typeof configFile!=='string'||!path.isAbsolute(configFile)||
    flags.filter(f=>f==='--apply').length>1)throw Error('agent-cli-usage-rejected');
 // status is the read-only heartbeat entry: it never accepts --apply or
 // any other flag, so a scheduler probe can never dispatch research work.
 if(mode==='status'&&flags.length)throw Error('agent-cli-usage-rejected');
 let interval=30000,apply=false,ackFailure;
 for(let i=0;i<flags.length;i++){
  if(flags[i]==='--apply')apply=true;
  else if(flags[i]==='--ack-failure'&&mode==='once'&&ackFailure===undefined){
   ackFailure=flags[++i];
   if(!/^[a-f0-9]{64}$/.test(ackFailure||''))throw Error('agent-failure-ack-rejected');
  }
  else if(flags[i]==='--interval'&&mode==='watch'){
   interval=Number(flags[++i]);
   if(!Number.isSafeInteger(interval)||interval<30000||interval>3600000)throw Error('agent-watch-minimum-interval-30000-maximum-3600000');
  }else throw Error('agent-cli-usage-rejected');
 }
 if(mode==='watch'&&!apply)throw Error('agent-watch-requires-explicit-apply');
 if(ackFailure!==undefined&&!apply)throw Error('agent-failure-ack-requires-explicit-apply');
 safeNew(configFile);
 return {mode,configFile,apply,interval,...(ackFailure===undefined?{}:{ackFailure})};
}
function main(args,{now=Date.now(),emit=value=>console.log(JSON.stringify(value)),signal}={}){
 const options=parse(args),config=validateConfig(readBoundedJson(options.configFile,{maxBytes:65536,rejectPublic:true,requireMode600:true,localOnly:true}));
 const relative=path.relative(config.outputDir,options.configFile);
 if(!relative||(!relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative)))
  throw Error('agent-config-output-overlap-rejected');
 if(options.mode==='status')return readAgentStatus(config.outputDir);
 function execute(at){
  const {inputBlock,recordProgress}=require('../src/core/factor-forward-progress');
  const blocked=inputBlock(config.cycle,at);
  if(blocked)return blocked;
  const value=runAgent(config,{apply:options.apply,now:at,ackFailure:options.ackFailure});
  if(!options.apply)return value;
  const reflect=event=>recordProgress(config,event,at);
  return value&&typeof value.then==='function'?value.then(reflect):reflect(value);
 }
 if(options.mode==='once')return execute(now);
 let stopped=false,timer;
 const stop=()=>{stopped=true;clearTimeout(timer);process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);signal?.removeEventListener('abort',stop);};
 const tick=()=>{
  if(stopped)return;
  const failed=()=>{emit({stage:'reflection',status:'failed-stop-and-audit-before-retry',
   nextAction:'audit-private-research-artifacts-before-retry',researchOnly:true,canTrade:false,productionWeightsChanged:false});stop();};
  const completed=result=>{emit(result);if(result.status==='failed-stop-and-audit-before-retry'){stop();return;}if(!stopped)timer=setTimeout(tick,options.interval);};
  try{const result=execute(Date.now());
   if(result&&typeof result.then==='function')result.then(completed,failed);else completed(result);
  }catch{failed();}
 };
 process.once('SIGINT',stop);process.once('SIGTERM',stop);
 signal?.addEventListener('abort',stop,{once:true});
 if(signal?.aborted)stop();else tick();
 return {stop};
}
if(require.main===module){
 try{const result=main(process.argv.slice(2));if(result&&typeof result.then==='function')result.then(value=>console.log(JSON.stringify(value))).catch(()=>{console.error(JSON.stringify({status:'failed-stop-and-audit-before-retry',researchOnly:true,canTrade:false,productionWeightsChanged:false}));process.exitCode=1;});else if(!result.stop){console.log(JSON.stringify(result));if(['blocked-research-provenance','blocked-session-calendar','blocked-invalid-agent-journal','failed-stop-and-audit-before-retry'].includes(result.status))process.exitCode=2;}}
 catch{console.error(JSON.stringify({status:'failed-stop-and-audit-before-retry',
  researchOnly:true,canTrade:false,productionWeightsChanged:false}));process.exitCode=1;}
}
module.exports={parse,main};
