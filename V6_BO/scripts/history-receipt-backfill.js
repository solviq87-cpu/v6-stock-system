#!/usr/bin/env node
'use strict';
const os=require('node:os');
const {runHistoryTick}=require('../src/strategy/history-receipt-backfill');
async function main(){
 if(process.argv.length!==3)throw Error('用法 node scripts/history-receipt-backfill.js 私有计划绝对目录');
 os.setPriority(0,os.constants.priority.PRIORITY_LOW);
 console.log(JSON.stringify(await runHistoryTick(process.argv[2])));
}
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
