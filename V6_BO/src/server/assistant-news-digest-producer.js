'use strict';

const {createHash}=require('node:crypto');
const {assistantSubscription}=require('../core/investment-assistant-preferences');
const {projectLegacy}=require('../core/legacy-paper-projection');
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function freeze(value){if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;}
function rows(value){if(!Array.isArray(value))throw Error('original rows unavailable');return value;}
function positions(value){
 const items=rows(value).map(row=>{
  if(typeof row?.code!=='string'||!/^\d{6}$/.test(row.code)||typeof row.name!=='string')throw Error('original position unavailable');
  return {code:row.code,name:row.name};
 }).sort((a,b)=>a.code.localeCompare(b.code));
 if(new Set(items.map(row=>row.code)).size!==items.length)throw Error('ambiguous original positions');
 return items;
}
function accountState(input,rendered){
 const actual=rows(input),used=rows(rendered);
 if(actual.length!==used.length||new Set(actual.map(row=>row.key)).size!==actual.length)throw Error('original account scope changed');
 return actual.map(row=>{
  const book=row.book,body=used.find(item=>item.key===row.key),legacy=book&&projectLegacy(book);
  if(!body||row.name!==body.name||!legacy||book.schemaVersion!==1||book.paperOnly!==true||book.brokerConnected!==false||
   !Number.isSafeInteger(book.revision)||book.revision<1||row.expectedRevision!==book.revision||
   !/^[a-f0-9]{64}$/.test(book.fingerprint||'')||!book.reconciliationOpening)throw Error('original account authority unavailable');
  const current=positions(Object.values(legacy.positions||{})),visible=positions(Object.values(row.positions||{}));
  if(hash(current)!==hash(positions(body.positions))||hash(current)!==hash(visible))throw Error('rendered account positions changed');
  return {key:row.key,name:row.name,revision:book.revision,fingerprint:book.fingerprint,
   generation:hash(book.reconciliationOpening),positions:current};
 }).sort((a,b)=>a.key.localeCompare(b.key));
}

// A digest includes all original count/frequency contributors, not only the
// top-N headline details. Historical evidence and current portfolio evidence
// retain their distinct existing journal predicates; this introduces no TTL,
// source approval, trade permission or receiving-device receipt.
function createNewsDigestGuard({contribution,configured,readConfiguration,readAccounts,readCurrentRisk,readArchiveCounts,
 allowHistorical,allowCurrent,readNewsState,isAuthorized}={}){
 let original,accounts=null,blocked=null,requiresConfigured=configured===true;
 const deny=why=>{blocked||=Object.freeze({ok:false,why});return blocked;};
 try{
  original=freeze(structuredClone(contribution));
  rows(original.news);rows(original.risk);rows(original.accounts);
  if(typeof original.includePortfolio!=='boolean'||(!original.includePortfolio&&(original.risk.length||original.accounts.length)))
   throw Error('original content scope unavailable');
 }catch{deny('原新闻摘要正文范围无法封存');}
 return ()=>{
  if(blocked)return blocked;
  try{
   if(isAuthorized()!==true)return deny('原私密摘要发送权限已变化');
   const configuration=readConfiguration();
   if(!configuration||typeof configuration.configured!=='boolean')return deny('原摘要设置无法读取');
   if(!configuration.configured&&requiresConfigured)return deny('原已保存的摘要订阅无法复核');
   if(configuration.configured){
    requiresConfigured=true;
    const selected=assistantSubscription(configuration.preferences,{center:'market',kind:'news',codes:[],sectors:[],
     contentCategories:original.includePortfolio?['news','portfolio']:['news'],
     authorization:{authorized:true,allowHoldings:original.includePortfolio}});
    // Whole-period counts and free-text associations do not establish a
    // personal/industry scope merely because one headline names a match.
    if(selected.matches!==true)return deny('投资助理当前摘要订阅已关闭或整段范围不匹配');
   }
   const newsState=readNewsState();
   if(!newsState||newsState.unknown!==false||!newsState.latest)return deny('原新闻档案状态不可核验');
   if(hash(readArchiveCounts())!==hash(original.archiveCounts))return deny('摘要所用原归档计数已变化');
   for(const item of original.news)if(allowHistorical(item)!==true)return deny('摘要所用原新闻修订或撤回状态已变化');
   if(original.includePortfolio){
    const currentAccounts=accountState(readAccounts(),original.accounts);
    if(accounts!==null&&hash(currentAccounts)!==hash(accounts))return deny('摘要所用原模拟账户已变化');
    accounts??=freeze(currentAccounts);
    for(const item of original.risk)if(allowCurrent(item)!==true)return deny('摘要所用原当前持仓避险新闻已变化');
    const codes=new Set(accounts.flatMap(row=>row.positions.map(position=>position.code)));
    const currentRisk=rows(readCurrentRisk()).filter(item=>rows(item.codes).some(code=>codes.has(code)));
    const signature=items=>[...new Set(items.map(hash))].sort();
    if(hash(signature(currentRisk))!==hash(signature(original.risk)))return deny('原当前持仓避险匹配已变化');
   }
   const currentNews=readNewsState();
   if(currentNews?.unknown!==false||currentNews.latest!==newsState.latest)return deny('原新闻档案在摘要复核期间已变化');
   if(isAuthorized()!==true)return deny('原私密摘要发送权限已变化');
   return {ok:true};
  }catch{return deny('原新闻摘要、当前订阅或模拟账户无法复核');}
 };
}
module.exports={createNewsDigestGuard};
