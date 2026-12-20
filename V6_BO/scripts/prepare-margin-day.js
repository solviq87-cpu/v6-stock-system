#!/usr/bin/env node
'use strict';
const {fetchMarginDay}=require('../external_data');
const {writeFileSync}=require('node:fs');
const path=require('node:path');
async function capture(dir,day){
 const file=path.join(dir,'margin-'+day+'.json');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||require('node:fs').existsSync(file))throw Error('日期无效或归档已存在');
 const receipt=await fetchMarginDay(day);
 writeFileSync(file,JSON.stringify(receipt),{mode:0o600,flag:'wx'});
 return {date:receipt.date,scope:receipt.scope,partial:receipt.partial};
}
if(require.main===module)capture(...process.argv.slice(2)).then(console.log).catch(e=>{console.error(e.message);process.exitCode=1;});
