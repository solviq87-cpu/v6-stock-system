'use strict';
const {auditPaperAccount}=require('../src/core/paper-audit');
const args=process.argv.slice(2),file=args[0];
if(args.length!==1||!file){console.error('用法: node scripts/paper-audit.js <账户JSON>（自动识别历史回放账户或schemaVersion=1权威快照，只读不迁移）');process.exitCode=2;}
else{try{const result=auditPaperAccount(file);console.log(JSON.stringify(result,null,2));if(!result.ok)process.exitCode=1;}catch(e){console.error('审计失败:',e.message);process.exitCode=1;}}
