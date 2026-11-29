'use strict';
// Decorate an existing, already eligible private news broadcast. This does not
// turn a research journal row into a notification or choose a paper account.
const {createHash}=require('node:crypto');
const {isWatchCode,MAX_WATCH}=require('./fast-stock-watch');
const {noticeAuthorityVersion}=require('../research/shortline-notice-scheduler');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const copy=x=>JSON.parse(JSON.stringify(x));
const time=x=>Number.isSafeInteger(x)&&x>0;
function createPrivateNewsRelevance({isPrimary,ownerAuthorized,privateReady,sourceReady,
 readWatch,allowOriginalNewsItem,clock=Date.now,getAuthorityVersion=noticeAuthorityVersion}={}){
 function prepare(items){
  const empty=status=>({status,suffix:'',eventCount:0,holdingContext:'not-selected',beforeSend:null});
  let startedAt,authority;
  try{startedAt=clock();authority=getAuthorityVersion();}catch{return empty('unavailable');}
  const allowed=()=>{
   try{return Number.isSafeInteger(authority)&&authority>=0&&getAuthorityVersion()===authority&&
    isPrimary()===true&&ownerAuthorized()===true&&privateReady()===true&&sourceReady()===true;}
   catch{return false;}
  };
  if(!time(startedAt)||!allowed())return empty('unavailable');
  if(!Array.isArray(items)||!items.length||items.length>24)return empty('invalid-original-broadcast');
  const original=[],seen=new Map();
  for(const item of items){
   if(!item||item.source!=='eastmoney-fast-news'||item.canNotify===false||
    !['good','bad','neutral'].includes(item.type)||!['string','number'].includes(typeof item.id)||
    !String(item.id).length||String(item.id).length>120||!time(item.publishedAt)||item.publishedAt>startedAt||
    !Array.isArray(item.codes)||item.codes.length>100||!item.codes.every(isWatchCode)||new Set(item.codes).size!==item.codes.length||
    !/^[a-f0-9]{64}$/.test(item.newsEvidence?.eventHash||'')||
    typeof item.newsEvidence.sourceRevisionId!=='string'||!item.newsEvidence.sourceRevisionId.length||
    item.newsEvidence.sourceRevisionId.length>120||!time(item.newsEvidence.recordedAt)||item.newsEvidence.recordedAt>startedAt)
     return empty('invalid-original-broadcast');
   let permitted=false;try{permitted=allowOriginalNewsItem(item)===true;}catch{}
   if(!permitted||!allowed())return empty('original-news-not-eligible');
   let frozen,fingerprint;try{frozen=copy(item);fingerprint=hash(frozen);}catch{return empty('invalid-original-broadcast');}
   const key=item.source+'/'+String(item.id);
   if(seen.has(key)){if(seen.get(key)!==fingerprint)return empty('conflicting-original-event');continue;}
   seen.set(key,fingerprint);original.push(frozen);
  }
  const currentRelations=()=>{
   if(!allowed())throw Error('revoked');
   const watch=readWatch();
   if(!Array.isArray(watch)||watch.length>MAX_WATCH||watch.some(x=>!isWatchCode(x?.code))||
      new Set(watch.map(x=>x.code)).size!==watch.length)throw Error('invalid-watch');
   const codes=new Set(watch.map(x=>x.code));
   const relations=original.map(item=>({event:item.source+'/'+String(item.id),codes:item.codes.filter(code=>codes.has(code)).sort()}))
    .filter(row=>row.codes.length);
   if(!allowed())throw Error('revoked');return relations;
  };
  let relations;try{relations=currentRelations();}catch{return empty('private-interest-unavailable');}
  if(!relations.length)return empty('no-related-watch');
  const frozenRelations=hash(relations);
  const beforeSend=()=>{
   try{
    const now=clock();if(!time(now)||now<startedAt||!allowed())return {ok:false,why:'原私密消息授权或来源状态已变化'};
    for(const item of original)if(allowOriginalNewsItem(item)!==true)return {ok:false,why:'原新闻修订、撤回或有效期已变化'};
    if(hash(currentRelations())!==frozenRelations||!allowed())return {ok:false,why:'原自选关联已变化，旧私密消息暂停'};
    return {ok:true};
   }catch{return {ok:false,why:'原新闻或私密自选证据无法复核'};}
  };
  if(!beforeSend().ok)return empty('private-interest-unavailable');
  const suffix='\n【与你相关·原自选】\n'+relations.map(row=>{
   const item=original.find(x=>x.source+'/'+String(x.id)===row.event);
   return '▪ '+String(item.title||'原消息').slice(0,100)+'\n  自选关联：'+row.codes.join('、');
  }).join('\n')+'\n仅表示原来源列出这些证券；影响方向仍待核实，不是买卖或持仓指令。';
  return {status:'decorated-original-private-news',suffix,eventCount:relations.length,
   holdingContext:'not-selected',beforeSend};
 }
 return {prepare};
}
module.exports={createPrivateNewsRelevance};
