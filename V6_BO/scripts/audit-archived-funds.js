#!/usr/bin/env node
'use strict';
const path=require('node:path');
const {archiveFundBatch,readFundBatches}=require('../src/core/fund-batch-archive');
const {readBoundedJson}=require('../src/core/bounded-evidence-json');
function main([root,action,arg,extra,symbol,...rest]){
 if(rest.length||action==='--import'&&symbol!==undefined)throw Error('参数数量不符');
 if(action==='--import'){
  if(!path.isAbsolute(arg)||extra!==undefined&&!path.isAbsolute(extra))throw Error('需要私有绝对路径');
  const data=readBoundedJson(arg,{maxBytes:2*1024*1024,localOnly:true,rejectPublic:true,requireMode600:true});
  if(!data||Object.keys(data).some(k=>!['eligible','rows','coverage','consumers'].includes(k)))throw Error('资金回执格式异常');
  return archiveFundBatch({...data,root,rosterRoot:extra});
 }
 if(action==='--day')return readFundBatches({root,day:arg,symbol,asOf:extra===undefined?Date.now():Number(extra)});
 throw Error('用法 node scripts/audit-archived-funds.js 私有目录 --import 私有回执 [名册目录] 或 --day 日期 [截止毫秒 [六位证券代码]]');
}
if(require.main===module){
 try{console.log(JSON.stringify(main(process.argv.slice(2))));}
 catch(error){console.error(error.message);process.exitCode=1;}
}
