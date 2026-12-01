#!/usr/bin/env node
'use strict';
/**
 * No network, no retries, no data-source enablement, no account mutations.
 * Use a SAVED one-shot public-quote-endpoint-health JSON from a private path.
 * Without a file, the report explicitly has zero live observations.
 */
const {readBoundedJson}=require('../src/core/bounded-evidence-json');
const {auditRegisteredSourceReadiness,auditRuntimeSourceUsage,reviewEvidenceFields}=require('../src/core/data-source-readiness-audit');
const MAX_BYTES=128*1024;
function privateFile(filename){return readBoundedJson(filename,{maxBytes:MAX_BYTES,minBytes:2,rejectPublic:true,localOnly:true,limitName:'128KiB'});}
function run(argv=process.argv.slice(2),now=Date.now()){
 if(Array.isArray(argv)&&argv[0]==='--need'){
  if(argv.length>28)throw Error('证据需求查询最多支持24个字段及一个原始需求文件');
  const option=argv.indexOf('--demand');
  if(option===-1)return reviewEvidenceFields(argv[1],argv.slice(2));
  if(option<2||option!==argv.length-2)throw Error('原始 E1 需求文件须为最后一个参数');
  return reviewEvidenceFields(argv[1],argv.slice(2,option),privateFile(argv[option+1]));
 }
 if(Array.isArray(argv)&&argv[0]==='--commercial-evidence'){
  if(argv.length<2||argv.length>3)throw Error('用法: audit-data-source-readiness.js --commercial-evidence 私有许可费用登记.json [私有单次行情健康快照.json]');
  return auditRegisteredSourceReadiness({asOf:now,commercialLedger:privateFile(argv[1]),snapshot:argv.length===3?privateFile(argv[2]):undefined});
 }
 if(!Array.isArray(argv)||argv.length>1)
  throw Error('用法: audit-data-source-readiness.js [私有单次行情健康快照.json]');
 const snapshot=argv.length?privateFile(argv[0]):undefined;
 return auditRegisteredSourceReadiness({asOf:now,snapshot});
}
async function runWithRuntime(argv=process.argv.slice(2),now=Date.now()){
 if(argv[0]!=='--runtime-root')return run(argv,now);
 if(argv[2]==='--commercial-evidence'){
  if(argv.length<4||argv.length>5)throw Error('用法: audit-data-source-readiness.js --runtime-root 私有运行目录 --commercial-evidence 私有许可费用登记.json [私有单次行情健康快照.json]');
  return auditRuntimeSourceUsage({asOf:now,runtimeRoot:argv[1],commercialLedger:privateFile(argv[3]),snapshot:argv.length===5?privateFile(argv[4]):undefined});
 }
 if(argv.length<2||argv.length>3)throw Error('用法: audit-data-source-readiness.js --runtime-root 私有运行目录 [私有单次行情健康快照.json]');
 return auditRuntimeSourceUsage({asOf:now,runtimeRoot:argv[1],snapshot:argv.length===3?privateFile(argv[2]):undefined});
}
if(require.main===module){
 runWithRuntime().then(result=>process.stdout.write(JSON.stringify(result,null,2)+'\n')).catch(()=>{
  console.error('数据源审核失败：私有证据格式、时间或文件访问不合法');process.exitCode=2;});
}
module.exports={run,privateFile,runWithRuntime};
