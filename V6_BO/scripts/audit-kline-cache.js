#!/usr/bin/env node
'use strict';
const {auditCachePlan}=require('../src/strategy/history-cache-coverage');
try{
 if(process.argv.length!==4)throw Error('用法 node scripts/audit-kline-cache.js 私有计划目录 私有缓存副本目录');
 const os=require('node:os');
 os.setPriority(0,os.constants.priority.PRIORITY_LOW);
 console.log(JSON.stringify(auditCachePlan({root:process.argv[2],cacheRoot:process.argv[3]})));
}catch(error){console.error(error.message);process.exitCode=1;}
