'use strict';

const {createHash}=require('node:crypto');
const {readAssistantPreferences}=require('../core/investment-assistant-preferences');
const {assistantOriginalHorizonPreference}=require('../core/investment-assistant-horizon');
const {MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const symbol=value=>typeof value==='string'&&/^\d{6}$/.test(value);
const time=value=>Number.isSafeInteger(value)&&value>0&&value<=MAX_MARKET_INSTANT;
const label=value=>typeof value==='string'&&value.trim()&&value.length<=180&&!/[\u0000-\u001f\u007f]/.test(value);
const freeze=value=>{
  if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}
  return value;
};
const copy=value=>structuredClone(value);
function reservation(value={}){
  return freeze({undo:copy(Array.isArray(value.undo)?value.undo:[]),
    modDay:copy(Array.isArray(value.modDay)?value.modDay:value.modDay?[value.modDay]:[])});
}
function sourceOf(row){
  // These are original producer references, not fact verification, message
  // approval or a new event version. Never substitute this call's clock.
  const source={code:symbol(row.code)?row.code:null,type:label(row.type)?row.type:null,
    signalId:typeof row.signalId==='string'&&/^[a-f0-9]{64}$/.test(row.signalId)?row.signalId:null,
    triggerAt:Object.hasOwn(row,'triggerAt')?(time(row.triggerAt)?row.triggerAt:null):time(row.ts)?row.ts:null,
    quoteAt:time(row.quoteAt)?row.quoteAt:null,
    strategyVersion:label(row.strategyVersion)?row.strategyVersion:null};
  source.missing=['signalId','triggerAt','quoteAt','strategyVersion'].filter(key=>source[key]===null);
  return freeze(source);
}

/**
 * P03's existing stock-signal producer consumes saved assistant subscriptions.
 * This adapter only narrows the old producer and freezes its original inputs.
 * It does not certify source/strategy/risk reviews, grant P0, choose ruleIds,
 * establish TTLs, or replace the separately delivered rule catalog/H01 contract.
 * There is no timer, sender, config store or delivery ledger here.
 */
function createAssistantIntradayProducer({readConfiguration,readHoldings,readWatchlist,clock=Date.now}={}){
  if([readConfiguration,readHoldings,readWatchlist].some(fn=>typeof fn!=='function'))
    throw TypeError('盘中推送原配置和个人范围读取器缺失');
  const owned=new WeakSet(),managed=new WeakSet();
  function own(entry,previous=[]){owned.add(entry);if(previous.some(item=>managed.has(item)))managed.add(entry);return freeze(entry);}
  function captureRow(row,originalReservation,previous=[]){
    const original=copy(row);
    if(!original||typeof original!=='object'||Array.isArray(original))throw TypeError('原盘中行无效');
    return own({kind:'row',row:original,rows:[original],sources:[sourceOf(original)],reservation:reservation(originalReservation)},previous);
  }
  function capturePart(text,options={}){
    if(typeof text!=='string'||!text.trim()||!options||typeof options!=='object'||Array.isArray(options))
      throw TypeError('原盘中消息段无效');
    const rows=copy(Array.isArray(options.intradaySourceRows)?options.intradaySourceRows:
      Array.isArray(options.recommendationRows)?options.recommendationRows:[]);
    if(rows.some(row=>!row||typeof row!=='object'||Array.isArray(row)))throw TypeError('原盘中消息段来源无效');
    const opt={...options};delete opt.intradaySourceRows;
    for(const key of ['recommendationRows','newsRecommendationRows','signalRefs','undo','modDay'])
      if(Object.hasOwn(opt,key))opt[key]=copy(opt[key]);
    return own({kind:'part',text,options:opt,rows,sources:rows.map(sourceOf),reservation:reservation(opt)});
  }
  function settings(){
    try{
      const current=readConfiguration();
      if(!current||typeof current.configured!=='boolean')throw Error('unknown config');
      if(!current.configured)return {configured:false};
      if(current.preferences===undefined||current.preferences===null)throw Error('unknown saved config');
      const preferences=readAssistantPreferences(current.preferences);
      let selected=null;
      if(preferences.mode==='holdings-only'||preferences.mode==='watchlist-only'){
        const rows=preferences.mode==='holdings-only'?readHoldings():readWatchlist();
        if(!Array.isArray(rows)||rows.some(row=>!symbol(typeof row==='string'?row:row?.code)))
          throw Error('unknown personal scope');
        selected=new Set(rows.map(row=>typeof row==='string'?row:row.code));
      }
      return {configured:true,preferences,selected};
    }catch{return {configured:true,unavailable:true};}
  }
  function reason(entry,state){
    if(!owned.has(entry))return 'original-input-unavailable';
    const conditions=entry.rows.filter(row=>row.watchCondition);
    if(conditions.length){
      let watches;try{watches=readWatchlist();}catch{return 'watch-condition-scope-unavailable';}
      for(const row of conditions){
        const condition=row.watchCondition;
        if(!time(condition.expiresAt)||condition.expiresAt<=clock())return 'watch-condition-expired';
        if(!Array.isArray(watches)||!watches.some(item=>item.code===row.code&&item.condition&&
          ['direction','price','approachDistance','expiresAt'].every(key=>item.condition[key]===condition[key])))
          return 'watch-condition-removed-or-changed';
      }
    }
    if(state.unavailable)return 'settings-or-personal-scope-unavailable';
    if(!state.configured)return null;
    const p=state.preferences;
    if(!p.enabled)return 'assistant-disabled';
    if(!p.schedule.monitor)return 'intraday-monitor-disabled';
    if(!p.categories.stock)return 'stock-category-disabled';
    const horizon=assistantOriginalHorizonPreference(p,'p03-intraday');
    if(!horizon.matches)return horizon.reason;
    if(!entry.rows.length||entry.rows.some(row=>!symbol(row.code)))return 'original-symbol-scope-unavailable';
    // Legacy P03 has no authoritative level-one opportunity receipt. A score,
    // probability, row.approved or caller-provided level cannot create one.
    if(p.mode==='important-opportunities')return 'approved-opportunity-level-unavailable';
    if(['risk-only','market-summary','ai-research'].includes(p.mode))return 'stock-producer-outside-subscription';
    if(p.mode==='holdings-only'&&!p.categories.portfolio)return 'holdings-category-disabled';
    if(state.selected&&!entry.rows.every(row=>state.selected.has(row.code)))return 'personal-symbol-filter';
    if(p.mode==='industries-only'){
      if(!p.industries.length)return 'industry-filter';
      for(const row of entry.rows){
        const names=[row.sector,row.industry,...(Array.isArray(row.sectors)?row.sectors:[])].filter(label);
        if(!names.length||names.some(name=>name==='未知'||!p.industries.includes(name)))return 'industry-filter';
      }
    }
    return null;
  }
  function select(entries,{requireConfigured=false}={}){
    const current=settings(),accepted=[],rejected=[];
    for(const entry of entries){
      if(current.configured&&owned.has(entry))managed.add(entry);
      const why=(requireConfigured||managed.has(entry))&&!current.configured?'saved-settings-removed':reason(entry,current);
      if(why)rejected.push({entry,reason:why});else accepted.push(entry);
    }
    return {configured:current.configured,accepted,rejected};
  }
  function beforeSend(entries,{requireConfigured=false}={}){
    const original=entries.slice();
    const check=()=>{
      const review=select(original,{requireConfigured});
      return review.rejected.length?{ok:false,why:'盘中推送订阅或原范围已变化：'+review.rejected[0].reason}:{ok:true};
    };
    return ()=>{
      const current=check();if(!current.ok)return current;
      for(const entry of original){
        const guard=entry.kind==='part'?entry.options.beforeSend:null;
        if(typeof guard!=='function')continue;
        try{
          const result=guard();
          if(result&&typeof result.then==='function'){Promise.resolve(result).catch(()=>{});return {ok:false,why:'原盘中出队复核未同步完成'};}
          if(result!==true&&result?.ok!==true)return result&&typeof result==='object'?result:{ok:false,why:'原盘中出队复核未通过'};
        }catch{return {ok:false,why:'原盘中出队复核不可用'};}
      }
      // An original guard may read changing authority. A completed callback
      // cannot silently undo a settings revocation that happened within it.
      return check();
    };
  }
  function metadata(entries,text){
    if(entries.some(entry=>!owned.has(entry)))throw TypeError('原盘中来源未封存');
    return freeze({schemaVersion:1,producerId:'p03-intraday',ruleApproval:'not-evaluated',
      textHash:createHash('sha256').update(text).digest('hex'),sources:entries.flatMap(entry=>entry.sources)});
  }
  return {captureRow,capturePart,select,beforeSend,metadata};
}

module.exports={createAssistantIntradayProducer};
