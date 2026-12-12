#!/usr/bin/env node
'use strict';
const os=require('node:os');
const {runHistoryTick,readHistoryStatus}=require('../src/strategy/history-receipt-backfill');
async function main(){
 const status=process.argv.length===4&&process.argv[3]==='--status';
 if(!status&&process.argv.length!==3)throw Error('用法 node scripts/history-receipt-backfill.js 私有计划绝对目录 [--status]');
 os.setPriority(0,os.constants.priority.PRIORITY_LOW);
 console.log(JSON.stringify(status?readHistoryStatus(process.argv[2]):await runHistoryTick(process.argv[2])));
}
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
