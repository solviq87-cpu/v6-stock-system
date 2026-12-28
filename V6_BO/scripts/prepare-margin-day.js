#!/usr/bin/env node
'use strict';
const {fetchMarginDay}=require('../external_data');
const fs=require('node:fs'),{writeFileSync}=fs;
const path=require('node:path');
const {collectPair,projectPair,pairTarget}=require('../src/core/dated-margin-pair');
function destination(dir,day,exact){
 const {pair,target}=pairTarget(dir,day);
 if(!target||exact&&(!pair||pair.date>=day)||!exact&&pair)throw Error('两融归档已存在或不需补录');
 return {pair,target};
}
function savePair(dir,day,record,exact){
 const {pair,target}=destination(dir,day,exact);
 const next=projectPair(record,day);
 if(!next||exact&&(next.date!==day||next.receivedAt<pair.receivedAt))throw Error('两融补录日期或时点无效');
 const tmp=target+'.'+require('node:crypto').randomUUID()+'.tmp';
 writeFileSync(tmp,JSON.stringify(record),{mode:0o600,flag:'wx',flush:true});
 try{fs.linkSync(tmp,target);}finally{fs.unlinkSync(tmp);}
 return next.note;
}
async function capture(dir,day,mode){
 if(mode==='--pair'||mode==='--complete-pair'){
  const exact=mode==='--complete-pair';
  destination(dir,day,exact);
  return savePair(dir,day,await collectPair(day,undefined,{exact}),exact);
 }
 if(mode!==undefined)throw Error('两融采集模式无效');
 const file=path.join(dir,'margin-'+day+'.json');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||require('node:fs').existsSync(file))throw Error('日期无效或归档已存在');
 const receipt=await fetchMarginDay(day);
 writeFileSync(file,JSON.stringify(receipt),{mode:0o600,flag:'wx'});
 return {date:receipt.date,scope:receipt.scope,partial:receipt.partial};
}
if(require.main===module)capture(...process.argv.slice(2)).then(console.log).catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={savePair};
