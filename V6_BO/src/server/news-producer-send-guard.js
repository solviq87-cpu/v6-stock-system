'use strict';

const {assistantSubscription}=require('../core/investment-assistant-preferences');

function freeze(value){
  if(value&&typeof value==='object'){
    for(const child of Object.values(value))freeze(child);
    Object.freeze(value);
  }
  return value;
}
function sealNewsItems(items){
  if(!Array.isArray(items)||!items.length||items.length>8)throw Error('INVALID_ORIGINAL_NEWS_BATCH');
  return freeze(structuredClone(items));
}

// This adds restrictions to the existing private producer. The original
// journal function remains the sole news revision/publication-time judge;
// subscription matching is neither source approval nor a new expiry policy.
function newsProducerSendGuard({items,contentCodes,contentSectors,allowOriginalNewsItem,
  readPreferences,readHoldings,readWatchlist,isAuthorized,sourceReady,beforeSend}={}){
  let original,codes,sectors,blocked=null,requireConfigured=false;
  const deny=why=>{blocked||=Object.freeze({ok:false,why});return blocked;};
  try{
    original=sealNewsItems(items);
    if(!Array.isArray(contentCodes)||!contentCodes.length||contentCodes.length>1000||
      contentCodes.some(code=>typeof code!=='string'||!/^\d{6}$/.test(code))||
      !Array.isArray(contentSectors)||contentSectors.length>1000||
      contentSectors.some(name=>typeof name!=='string'||!name.trim()||name.length>80))throw Error('INVALID_CONTENT_SCOPE');
    codes=Object.freeze([...new Set(contentCodes)]);sectors=Object.freeze([...new Set(contentSectors)]);
    if(original.some(item=>!Array.isArray(item?.codes)||item.codes.some(code=>!codes.includes(code))))
      throw Error('INCOMPLETE_ORIGINAL_NEWS_SCOPE');
  }catch{deny('原新闻或消息范围无法封存');}
  return ()=>{
    if(blocked)return blocked;
    try{
      if(isAuthorized()!==true)return deny('原私密新闻发送权限已变化');
      const preferences=readPreferences();
      // Only an absent saved record preserves the old producer preference.
      // An explicitly saved enabled=false must disable this migrated path.
      if(preferences===undefined&&requireConfigured)return deny('原已保存的投资助理订阅无法复核');
      if(preferences!==undefined){
        requireConfigured=true;
        const selected=assistantSubscription(preferences,{center:'stock',kind:'news',contentCategories:['news'],
          codes,sectors,holdings:preferences?.mode==='holdings-only'?readHoldings():undefined,
          watchlist:preferences?.mode==='watchlist-only'?readWatchlist():undefined,
          authorization:{authorized:true,allowHoldings:true,allowWatchlist:true}});
        if(selected.matches!==true)return deny('投资助理当前新闻订阅已关闭或范围不匹配');
      }
      if(beforeSend!==null&&beforeSend!==undefined){
        if(typeof beforeSend!=='function')return deny('原私密自选复查不可用');
        const personal=beforeSend();
        if(personal&&typeof personal.then==='function'){
          Promise.resolve(personal).catch(()=>{});
          return deny('原私密自选复查未同步完成');
        }
        if(personal!==true&&personal?.ok!==true)return deny(personal?.why||'原私密自选关联已变化');
      }
      if(sourceReady()!==true)return deny('原新闻来源状态不可用或已过期');
      for(const item of original)if(allowOriginalNewsItem(item)!==true)
        return deny('原新闻修订、撤回或有效期已变化');
      if(isAuthorized()!==true)return deny('原私密新闻发送权限已变化');
      return {ok:true};
    }catch{return deny('原新闻或当前订阅无法复核');}
  };
}

module.exports={sealNewsItems,newsProducerSendGuard};
