#!/usr/bin/env node
'use strict';
// Explicit offline research only: no fetch, account changes, archive overwrite or live tasks.
const {readBoundedJson}=require('../src/core/bounded-evidence-json');
const {auditQuoteSourceWindow,auditQuoteSourceHistory}=require('../src/core/quote-source-window-quality');
function main(){
 if(process.argv.length!==3)throw Error('用法: node scripts/quote-source-window-quality.js <预登记观测记录.json>');
 const input=readBoundedJson(process.argv[2],{maxBytes:4*1024*1024,limitName:'4MiB'});
 const result=input?.mode==='quote-source-history-review'?auditQuoteSourceHistory(input):auditQuoteSourceWindow(input);
 process.stdout.write(JSON.stringify(result,null,2)+'\n');
 if(result.status==='blocked')process.exitCode=2;
}
try{main();}catch(e){console.error('报价样本质量审核失败:',e.message);process.exitCode=2;}
