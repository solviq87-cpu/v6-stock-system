#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
function verifyTap(text){
 const lines=text.split(/\r?\n/),headers=lines.filter(l=>l.startsWith('# Subtest:')).length,results=lines.filter(l=>/^(?:ok|not ok) \d+\b/.test(l)),plans=lines.filter(l=>/^1\.\.\d+\s*$/.test(l));
 if(plans.length!==1)throw Error('全量TAP缺少唯一结束计划');const count=Number(plans[0].slice(3));
 if(!Number.isSafeInteger(count)||count<=0)throw Error('全量TAP结束计划必须包含至少一个有效用例');
 const planIndex=lines.indexOf(plans[0]);
 if(lines.slice(planIndex+1).some(l=>l.startsWith('# Subtest:')||/^(?:ok|not ok) \d+\b/.test(l)))throw Error('全量TAP结束计划之后仍有用例');
 if(lines.some(l=>/^(?: {4})*Bail out!/i.test(l)))throw Error('TAP中止，拒绝认定全量通过');
 // Node TAP nests actual child results at multiples of four spaces; TODO failures are explicit exceptions.
 if(lines.some(l=>/^(?: {4})+not ok \d+\b/.test(l)&&!/\s+# TODO(?:\s|$)/i.test(l)))throw Error('TAP包含失败的子用例');
 for(const [key,label] of [['fail','失败'],['cancelled','取消']]){
  const summaryKey=new RegExp('^# '+key+'(?:\\s|$)');
  const validSummary=new RegExp('^# '+key+' (\\d+)\\s*$');
  if(lines.slice(0,planIndex).some(l=>summaryKey.test(l)))throw Error('TAP结束摘要位于计划之前：'+key);
  const summaries=lines.slice(planIndex+1).filter(l=>summaryKey.test(l));
  if(summaries.length>1)throw Error('TAP结束摘要重复：'+key);
  if(summaries.length){
   const match=summaries[0].match(validSummary),value=match?Number(match[1]):NaN;
   if(!Number.isSafeInteger(value))throw Error('TAP结束摘要无效：'+key);
   if(value!==0)throw Error('TAP结束摘要包含'+label+'用例');
  }
 }
 if(headers!==results.length||results.length!==count)throw Error('全量TAP用例未完整报告，拒绝认定全量通过');
 // Node's wrappers for plain script files use their file index, not the global case number.
 if(results.some((l,i)=>Number(l.match(/^(?:ok|not ok) (\d+)/)[1])!==i+1&&!/- (?:.*[\/])?tests[\/].+\.test\.[cm]?js(?: \#.*)?$/.test(l)))throw Error('TAP用例序号不连续');
 if(results.some(l=>l.startsWith('not ok')))throw Error('TAP包含失败用例');
 return {topLevelTests:count,complete:true};
}
// Diagnostics never authorize a successful result or reinterpret an isolated retry.
function failedCases(text){
 const rows=[];
 let row=null;
 for(const line of text.split(/\r?\n/)){
  const failed=/^( *)not ok (\d+) - (.*)$/.exec(line);
  if(failed){
   row={indent:failed[1].length,number:Number(failed[2]),title:failed[3]};
   rows.push(row);
  }else if(row){
   const prefix=' '.repeat(row.indent+2);
   if(line===prefix+'...'){row=null;continue;}
   if(!line.startsWith(prefix))continue;
   const pair=/^(duration_ms|location|failureType|code|signal): (.*)$/.exec(line.slice(prefix.length));
   if(pair)row[pair[1]]=pair[2].replace(/^['"]|['"]$/g,'');
  }
 }
 return rows.map(({indent,...r})=>({...r,nested:indent>0,timeout:r.failureType==='testTimeoutFailure'}));
}
if(require.main===module){
 const [file,runner='0',writer='0',start,concurrency]=process.argv.slice(2);
 const bytes=fs.readFileSync(file),text=bytes.toString('utf8');
 try{
  verifyTap(text);
  if(runner!=='0'||writer!=='0')throw Error('测试进程或日志写入异常退出');
 }catch(e){
  console.error(e.message);
  process.exitCode=Number(runner)||Number(writer)||1;
  if(start){
   const report={complete:false,reason:e.message,runner:Number(runner),writer:Number(writer),
    startedAt:Number(start)*1000,finishedAt:Date.now(),concurrency:Number(concurrency),
    runtime:process.version,platform:process.platform,arch:process.arch,
    sha256:require('node:crypto').createHash('sha256').update(bytes).digest('hex'),failures:failedCases(text)};
   fs.writeFileSync(file+'.failure.json',JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
   console.error('Failure diagnostics: '+file+'.failure.json');
  }
 }
}
module.exports={verifyTap,failedCases};
