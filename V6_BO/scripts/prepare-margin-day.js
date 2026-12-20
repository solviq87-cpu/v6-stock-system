#!/usr/bin/env node
'use strict';
const {fetchMarginDay}=require('../external_data');
const {writeFileSync}=require('node:fs');
const path=require('node:path');
async function capture(dir,day,mode){
 if(mode==='--pair'){
  const {collectPair,projectPair}=require('../src/core/dated-margin-pair');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('日期无效');
  const target=path.join(dir,'pair-'+day+'.json');
  if(require('node:fs').existsSync(target))throw Error('两融归档已存在');
  const record=await collectPair(day);
  writeFileSync(target,JSON.stringify(record),{mode:0o600,flag:'wx'});
  return projectPair(record,day).note;
 }
 const file=path.join(dir,'margin-'+day+'.json');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||require('node:fs').existsSync(file))throw Error('日期无效或归档已存在');
 const receipt=await fetchMarginDay(day);
 writeFileSync(file,JSON.stringify(receipt),{mode:0o600,flag:'wx'});
 return {date:receipt.date,scope:receipt.scope,partial:receipt.partial};
}
if(require.main===module)capture(...process.argv.slice(2)).then(console.log).catch(e=>{console.error(e.message);process.exitCode=1;});
