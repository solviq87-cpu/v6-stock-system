'use strict';

const {readAssistantPreferences}=require('../core/investment-assistant-preferences');
const {assistantOriginalHorizonPreference}=require('../core/investment-assistant-horizon');
const KINDS=new Set(['intraday-recommendation','historical-trigger-observation','dated-stock-observation']);
const symbol=value=>typeof value==='string'&&/^\d{6}$/.test(value);
const label=value=>typeof value==='string'&&value.trim()&&value.length<=180;
const freeze=value=>{
  if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}
  return value;
};
const unknownIndustry=value=>['未知','其他','行业待核实','全A','全市场','个股','A股','-','—'].includes(value);

// Consume only a successful original structured delivery. This is a narrowing
// preference gate, not a rule classification, opportunity grade or send grant.
function createStockProducerGuard({delivery,options={},text,bodyCodes,bodySectors=[],namedStocks=[],
  readConfiguration,readHoldings,readWatchlist,personalAllowed}={}){
  if(delivery?.ok!==true||!KINDS.has(delivery.kind))return null;
  const originalKind=delivery.kind;
  let frozenOptions,rows,codes,rendered,sectors,blocked=null,requireConfigured=false;
  const originalBeforeSend=options.beforeSend;
  const deny=reason=>{blocked||=Object.freeze({ok:false,reason,why:'股票消息订阅未通过：'+reason});return blocked;};
  try{
    frozenOptions={...options};
    if(Array.isArray(options.recommendationRows))frozenOptions.recommendationRows=freeze(structuredClone(options.recommendationRows));
    if(Array.isArray(delivery.newsRows))frozenOptions.newsRecommendationRows=freeze(structuredClone(delivery.newsRows));
    else if(Array.isArray(options.newsRecommendationRows))frozenOptions.newsRecommendationRows=freeze(structuredClone(options.newsRecommendationRows));
    rows=[...(frozenOptions.recommendationRows||[]),...(frozenOptions.newsRecommendationRows||[])];
    if(!rows.length||rows.length>1000||rows.some(row=>!row||!symbol(row.code))||
      !Array.isArray(bodyCodes)||bodyCodes.some(code=>!symbol(code))||
      !Array.isArray(bodySectors)||bodySectors.some(name=>!label(name))||typeof text!=='string')
      throw Error('unknown scope');
    rendered=new Set(bodyCodes);
    const named=(Array.isArray(namedStocks)?namedStocks:[]).filter(row=>symbol(row?.code)&&label(row?.name)&&
      row.name.length>=2&&text.includes(row.name)).map(row=>row.code);
    codes=Object.freeze([...new Set([...rows.map(row=>row.code),...bodyCodes,...named])]);
    sectors=Object.freeze([...new Set(bodySectors)]);
    rows=freeze(rows);frozenOptions=Object.freeze(frozenOptions);
  }catch{deny('original-stock-scope-unavailable');}

  function check(){
    if(blocked)return blocked;
    try{
      const state=readConfiguration();
      if(!state||typeof state.configured!=='boolean')return deny('settings-unavailable');
      if(!state.configured)return requireConfigured?deny('saved-settings-removed'):{ok:true};
      requireConfigured=true;
      if(state.preferences===undefined||state.preferences===null)return deny('settings-unavailable');
      const p=readAssistantPreferences(state.preferences);
      if(!p.enabled)return deny('assistant-disabled');
      if(!p.categories.stock)return deny('stock-category-disabled');
      const horizon=assistantOriginalHorizonPreference(p,originalKind);
      if(!horizon.matches)return deny(horizon.reason);
      // The original rows prove eligibility for their old use, not a new
      // level-one opportunity or a risk/research/market-summary classification.
      if(p.mode==='important-opportunities')return deny('approved-opportunity-level-unavailable');
      if(['risk-only','market-summary','ai-research'].includes(p.mode))return deny('stock-mode-evidence-unavailable');
      if(p.mode==='custom')return {ok:true};
      // Name-only peer lists have no complete producer-owned identity envelope.
      // Do not infer their full personal scope from the principal row's name.
      if(rows.some(row=>!rendered.has(row.code)))return deny('rendered-symbol-scope-unavailable');
      if(p.mode==='holdings-only'||p.mode==='watchlist-only'){
        if(personalAllowed()!==true)return deny('private-personal-scope-required');
        const current=p.mode==='holdings-only'?readHoldings():readWatchlist();
        if(!Array.isArray(current)||current.length>1000||current.some(row=>!symbol(typeof row==='string'?row:row?.code)))
          return deny('personal-symbols-unavailable');
        const selected=new Set(current.map(row=>typeof row==='string'?row:row.code));
        return codes.every(code=>selected.has(code))?{ok:true}:deny('personal-symbol-filter');
      }
      if(p.mode==='industries-only'){
        if(!p.industries.length||sectors.some(name=>!p.industries.includes(name)))return deny('industry-filter');
        for(const code of codes){
          const originals=rows.filter(row=>row.code===code);
          if(!originals.length)return deny('body-symbol-industry-unavailable');
          for(const row of originals){
            const names=[row.sector,row.industry,...(Array.isArray(row.sectors)?row.sectors:[])].filter(label);
            if(!names.length||names.some(name=>unknownIndustry(name)||!p.industries.includes(name)))return deny('industry-filter');
          }
        }
        return {ok:true};
      }
      return deny('stock-mode-evidence-unavailable');
    }catch{return deny('settings-or-personal-scope-unavailable');}
  }
  const beforeSend=()=>{
    const first=check();if(!first.ok)return first;
    if(originalBeforeSend!==undefined&&originalBeforeSend!==null){
      if(typeof originalBeforeSend!=='function')return deny('original-before-send-unavailable');
      try{
        const current=originalBeforeSend();
        if(current&&typeof current.then==='function'){
          Promise.resolve(current).catch(()=>{});return deny('original-before-send-asynchronous');
        }
        if(current!==true&&current?.ok!==true)return deny('original-before-send-denied');
      }catch{return deny('original-before-send-unavailable');}
    }
    // An original callback can change current settings or personal state. Its
    // completed result never reuses the preference read taken before it ran.
    return check();
  };
  return Object.freeze({options:frozenOptions||options,beforeSend});
}

module.exports={createStockProducerGuard};
