'use strict';

const {aShareCalendarDate,CHINA_OFFSET_MS,MAX_MARKET_INSTANT}=require('./a-share-calendar');

const ASSISTANT_CATEGORIES=Object.freeze(['market','sector','stock','portfolio','research','operations','news','security']);
const ASSISTANT_MODES=Object.freeze(['holdings-only','watchlist-only','industries-only','important-opportunities','risk-only','market-summary','ai-research','custom']);
const ASSISTANT_HORIZONS=Object.freeze(['unspecified','intraday','short','medium','long']);
const ASSISTANT_REPORTS=Object.freeze(['premarket','auction','noon','close','evening']);
const ASSISTANT_PRIORITIES=Object.freeze(['P0','P1','P2','P3']);
const REPORT_TIMES=Object.freeze({premarket:'08:50',auction:'09:25',noon:'11:35',close:'15:15',evening:'21:00'});
const CENTERS=new Set(ASSISTANT_CATEGORIES.slice(0,6));
const KINDS=new Set(['opportunity','risk','summary','research','news','security','recovery','correction','operations']);
const MAX_LIST=100;

function freeze(value){
  if(value&&typeof value==='object'){
    for(const child of Object.values(value))freeze(child);
    Object.freeze(value);
  }
  return value;
}
const DEFAULT_INVESTMENT_ASSISTANT=freeze({
  schemaVersion:1,enabled:false,
  categories:Object.fromEntries(ASSISTANT_CATEGORIES.map(key=>[key,true])),
  mode:'custom',industries:[],investmentHorizon:'unspecified',includeLowConfidence:false,minimumPriority:'P3',
  schedule:{...Object.fromEntries(ASSISTANT_REPORTS.map(key=>[key,{enabled:true,time:REPORT_TIMES[key]}])),
    monitor:true,nonTradingResearch:true,weekendSummary:false},
  quietHours:{enabled:true,start:'00:30',end:'08:30'},maxOrdinaryPerDay:15,cooldownMinutes:30
});

function invalid(message){throw Object.assign(Error(message),{code:'CONFIG_INVALID',statusCode:400});}
function record(value,label){
  if(!value||typeof value!=='object'||Array.isArray(value)||
      ![Object.prototype,null].includes(Object.getPrototypeOf(value)))invalid(label+'格式错误');
  return value;
}
function only(value,allowed,label){
  record(value,label);
  if(Object.keys(value).some(key=>!allowed.includes(key)))invalid(label+'包含未知字段');
}
function bool(value,label){if(typeof value!=='boolean')invalid(label+'必须是布尔值');return value;}
function enumValue(value,values,label){if(!values.includes(value))invalid(label+'选项无效');return value;}
function integer(value,min,max,label){
  if(!Number.isSafeInteger(value)||value<min||value>max)invalid(label+'超出有效范围');
  return value;
}
function minute(value,label){
  if(typeof value!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))invalid(label+'须使用北京时间HH:mm');
  return Number(value.slice(0,2))*60+Number(value.slice(3));
}
function labels(value,label){
  if(!Array.isArray(value)||value.length>MAX_LIST)invalid(label+'数量或格式错误');
  const result=value.map(item=>{
    if(typeof item!=='string'||!item.trim()||item.length>80||/[\u0000-\u001f\u007f]/.test(item))invalid(label+'名称无效');
    return item.trim();
  });
  if(new Set(result).size!==result.length)invalid(label+'不能重复');
  return result;
}
function apply(base,patch){
  only(patch,[...Object.keys(DEFAULT_INVESTMENT_ASSISTANT),'researchFocus'],'投资助理设置');
  const out=structuredClone(base);
  for(const [key,value] of Object.entries(patch)){
    if(key==='schemaVersion'){if(value!==1)invalid('投资助理设置版本不受支持');out[key]=1;}
    else if(['enabled','includeLowConfidence'].includes(key))out[key]=bool(value,key);
    else if(key==='categories'){
      only(value,ASSISTANT_CATEGORIES,'推送分类');
      for(const [name,on] of Object.entries(value))out.categories[name]=bool(on,'推送分类');
    }else if(key==='schedule'){
      only(value,[...ASSISTANT_REPORTS,'monitor','nonTradingResearch','weekendSummary'],'推送计划');
      for(const [name,item] of Object.entries(value)){
        if(!ASSISTANT_REPORTS.includes(name)){out.schedule[name]=bool(item,'推送计划开关');continue;}
        only(item,['enabled','time'],'报告计划');
        if(Object.hasOwn(item,'enabled'))out.schedule[name].enabled=bool(item.enabled,'报告开关');
        if(Object.hasOwn(item,'time')){
          const at=minute(item.time,'报告时间');
          // A later continuous-session quote cannot be presented as auction evidence.
          if(name==='auction'&&(at<565||at>=570))invalid('竞价报告时间须在09:25至09:29之间');
          if(name==='premarket'&&at>=565)invalid('盘前报告时间须早于09:25');
          if(name==='close'&&at<900)invalid('收盘报告时间须在15:00之后');
          out.schedule[name].time=item.time;
        }
      }
    }else if(key==='quietHours'){
      only(value,['enabled','start','end'],'免打扰设置');
      for(const [name,item] of Object.entries(value)){
        if(name==='enabled')out.quietHours.enabled=bool(item,'免打扰开关');
        else {minute(item,'免打扰时间');out.quietHours[name]=item;}
      }
    }else if(key==='researchFocus'){
      only(value,['riskStyle','entryStyle','maxCandidates','maxPositionPct'],'个人研究偏好');
      const focus={riskStyle:'balanced',entryStyle:'observe',maxCandidates:3,maxPositionPct:null,...out.researchFocus};
      for(const [name,item] of Object.entries(value)){
       if(name==='riskStyle')focus[name]=enumValue(item,['conservative','balanced','higher-risk-observation'],'研究风险偏好');
       else if(name==='entryStyle')focus[name]=enumValue(item,['observe','pullback','breakout'],'参与观察偏好');
       else if(name==='maxCandidates')focus[name]=integer(item,1,3,'研究候选展示上限');
       else if(name==='maxPositionPct'){if(item!==null&&(typeof item!=='number'||!Number.isFinite(item)||item<=0||item>100))invalid('研究仓位上限无效');focus[name]=item;}
      }
      out.researchFocus=focus;
    }else if(key==='mode')out.mode=enumValue(value,ASSISTANT_MODES,'订阅模式');
    else if(key==='minimumPriority')out[key]=enumValue(value,ASSISTANT_PRIORITIES,'接收优先级');
    else if(key==='investmentHorizon')out.investmentHorizon=enumValue(value,ASSISTANT_HORIZONS,'投资周期');
    else if(key==='industries')out.industries=labels(value,'关注行业');
    else if(key==='maxOrdinaryPerDay')out[key]=integer(value,0,200,'普通消息每日上限');
    else if(key==='cooldownMinutes')out[key]=integer(value,0,10080,'普通消息冷却分钟数');
  }
  return out;
}

// There is no second configuration store. Callers persist this validated patch
// through the existing config revision/lock and expose the resulting readback.
function readAssistantPreferences(raw){
  return raw===undefined?structuredClone(DEFAULT_INVESTMENT_ASSISTANT):apply(DEFAULT_INVESTMENT_ASSISTANT,raw);
}
function validateAssistantPreferences(input,{current}={}){
  return apply(readAssistantPreferences(current),input);
}

function sessionFor(now,session){
  if(!Number.isSafeInteger(now)||now<=0||now>MAX_MARKET_INSTANT)return null;
  const day=aShareCalendarDate(now),local=new Date(now+CHINA_OFFSET_MS);
  const actualMinute=local.getUTCHours()*60+local.getUTCMinutes();
  const sessionDay=typeof session?.day==='string'?session.day.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'):null;
  const known=session?.calendarKnown===true&&typeof session.openDay==='boolean'&&
    sessionDay===day&&session.minute===actualMinute;
  return {day,minute:actualMinute,weekday:local.getUTCDay(),calendarKnown:known,openDay:known?session.openDay:null};
}

// Select work for the existing digest guard; no timers, network requests,
// deduplication writes, quote certification or delivery permission live here.
function assistantSchedule(preferences,{now=Date.now(),session}={}){
  const config=readAssistantPreferences(preferences),s=sessionFor(now,session);
  const result={enabled:config.enabled,day:s?.day??null,minute:s?.minute??null,
    calendarStatus:s?.calendarKnown?(s.openDay?'open':'closed'):'unknown',
    mode:'disabled',intradayWindow:null,reports:[],canTrade:false};
  if(!config.enabled)return result;
  if(!s?.calendarKnown)return {...result,mode:'unknown'};
  result.mode=s.openDay?'trading-day':'non-trading-research';
  if(s.openDay&&config.schedule.monitor){
    if(s.minute>=570&&s.minute<690)result.intradayWindow='morning';
    else if(s.minute>=780&&s.minute<900)result.intradayWindow='afternoon';
  }
  for(const key of ASSISTANT_REPORTS){
    const plan=config.schedule[key];
    const weekly=!s.openDay&&s.weekday===0&&config.schedule.weekendSummary;
    if(!plan.enabled||(!s.openDay&&(key!=='evening'||!config.schedule.nonTradingResearch&&!weekly)))continue;
    const dueMinute=minute(plan.time,'报告时间');
    const endMinute=Math.min(1440,dueMinute+5,key==='auction'?570:key==='premarket'?565:1440);
    if(s.minute<dueMinute||s.minute>=endMinute)continue;
    const startOfDay=Date.parse(s.day+'T00:00:00+08:00');
    result.reports.push({key,day:s.day,time:plan.time,dueAt:startOfDay+dueMinute*60000,
      expiresAt:startOfDay+endMinute*60000,
      dedupeKey:'investment-assistant:'+s.day+':'+key,
      mode:s.openDay?'trading-day':config.schedule.weekendSummary&&s.weekday===0?'weekly-research':'non-trading-research',
      researchOnly:!s.openDay,canTrade:false});
  }
  return result;
}

function codesOf(values){
  if(!Array.isArray(values)||values.length>1000)return null;
  const result=[];
  for(const value of values){
    const code=typeof value==='string'?value:value?.code;
    if(typeof code!=='string'||!/^\d{6}$/.test(code))return null;
    result.push(code);
  }
  return new Set(result);
}

// The producer's priority claim is not used here. Call this only with the
// independently reviewed policy; preferences can exclude a lower level but
// never relabel a message, waive a review or suppress an allowed P0 by level.
function assistantPrioritySubscription(preferences,reviewedPolicy){
  const config=readAssistantPreferences(preferences);
  const answer=(matches,reason)=>({applies:config.enabled,matches,reason,canTrade:false});
  if(!config.enabled)return answer(false,'assistant-disabled');
  if(reviewedPolicy?.decision!=='allow'||!ASSISTANT_PRIORITIES.includes(reviewedPolicy.priority))
    return answer(false,'reviewed-priority-required');
  return answer(ASSISTANT_PRIORITIES.indexOf(reviewedPolicy.priority)<=ASSISTANT_PRIORITIES.indexOf(config.minimumPriority),'priority-filter');
}

// Preference matching only narrows an independently reviewed message. A match
// never changes quote freshness, independent risk verdicts or send authority.
function assistantSubscription(preferences,{center,kind,codes=[],sectors=[],opportunityLevel,
  holdings,watchlist,authorization,contentCategories}={}){
  const config=readAssistantPreferences(preferences);
  const answer=(matches,reason)=>({applies:config.enabled,matches,reason,canTrade:false});
  if(!config.enabled)return answer(false,'assistant-disabled');
  if(authorization?.authorized!==true)return answer(false,'authorization-required');
  if(!CENTERS.has(center)||!KINDS.has(kind))return answer(false,'message-category-unknown');
  const category=kind==='security'?'security':kind==='news'?'news':center;
  if(config.categories[category]!==true)return answer(false,'category-disabled');
  const scopes=contentCategories===undefined?[category]:contentCategories;
  if(!Array.isArray(scopes)||!scopes.length||scopes.length>ASSISTANT_CATEGORIES.length||
      new Set(scopes).size!==scopes.length||scopes.some(scope=>!ASSISTANT_CATEGORIES.includes(scope)))
    return answer(false,'content-categories-unknown');
  if(scopes.some(scope=>config.categories[scope]!==true))return answer(false,'content-category-disabled');
  if(kind==='opportunity'){
    if(!Number.isInteger(opportunityLevel)||opportunityLevel<1||opportunityLevel>3)
      return answer(false,'opportunity-level-not-eligible');
    if(opportunityLevel===3&&!config.includeLowConfidence)return answer(false,'low-confidence-not-enabled');
  }
  if((center==='portfolio'||scopes.includes('portfolio'))&&authorization.allowHoldings!==true)return answer(false,'holdings-authorization-required');
  // Account verification is independent from investment subscriptions, but
  // still requires its explicit category and existing security authorization.
  if(kind==='security')return answer(scopes.every(scope=>['security','operations'].includes(scope)),'security-category-selected');
  if(config.mode==='custom')return answer(true,'category-selected');
  if(config.mode==='holdings-only'||config.mode==='watchlist-only'){
    const holdingMode=config.mode==='holdings-only';
    if(scopes.some(scope=>!(holdingMode?['portfolio','stock','news']:['stock','news']).includes(scope)))
      return answer(false,'personal-content-filter');
    if(authorization[holdingMode?'allowHoldings':'allowWatchlist']!==true)
      return answer(false,holdingMode?'holdings-authorization-required':'watchlist-authorization-required');
    const selected=codesOf(holdingMode?holdings:watchlist),current=codesOf(codes);
    if(!selected||!current)return answer(false,'personal-symbols-unknown');
    if(holdingMode&&center==='portfolio'&&!current.size&&['risk','summary','correction'].includes(kind))
      return answer(true,'authorized-account-context');
    // The adapter cannot safely rewrite a pre-rendered multi-stock message.
    // Mixed recipients must be split by the producer before it is rendered.
    return answer(current.size>0&&[...current].every(code=>selected.has(code)),'personal-symbol-filter');
  }
  if(config.mode==='industries-only'){
    const current=Array.isArray(sectors)?sectors:[];
    return answer(scopes.every(scope=>['sector','stock','research','news'].includes(scope))&&
      config.industries.length>0&&current.length>0&&current.every(s=>typeof s==='string'&&config.industries.includes(s)),'industry-filter');
  }
  if(config.mode==='important-opportunities')return answer(kind==='opportunity'&&opportunityLevel===1,'verified-opportunity-filter');
  if(config.mode==='risk-only')return answer(kind==='risk'||kind==='correction','risk-filter');
  if(config.mode==='market-summary')return answer(scopes.every(scope=>['market','sector','news'].includes(scope))&&
    (kind==='summary'&&(center==='market'||center==='sector')||kind==='news'),'market-summary-filter');
  return answer(scopes.every(scope=>['research','news'].includes(scope))&&center==='research'&&
    (kind==='research'||kind==='summary'),'research-filter');
}


// User preferences only narrow the already reviewed candidate presentation.
// No original typed entry-style / position-cap proof means abstain rather
// than parsing free-text conditions or weakening independent risk.
function assistantResearchFocus(preferences,views){
 const config=readAssistantPreferences(preferences),focus=config.researchFocus;
 if(!Array.isArray(views)||views.length>1000)return {status:'unknown',selected:[],canTrade:false,canNotify:false};
 if(!focus)return {status:'not-configured',selected:views.slice(),canTrade:false,canNotify:false};
 const selected=[],excluded=[],identities=new Map();
 for(const view of views){const code=view?.identity?.code;if(typeof code==='string'&&/^\d{6}$/.test(code))identities.set(code,(identities.get(code)||0)+1);}
 for(const view of views){
  const code=view?.identity?.code,level=view?.opportunity?.level;
  const reason=typeof code!=='string'||!/^\d{6}$/.test(code)?'unknown-security':
   identities.get(code)!==1?'ambiguous-security-identity':
   view?.risk?.independentReviewRecorded!==true?'independent-risk-unconfirmed':
   !Number.isInteger(level)||level<1||level>(focus.riskStyle==='conservative'?1:2)?'risk-or-confidence-filter':
   focus.entryStyle!=='observe'?'original-typed-entry-style-unavailable':
   focus.maxPositionPct!==null?'original-typed-position-cap-unavailable':
   selected.length>=focus.maxCandidates?'candidate-display-limit':null;
  if(reason)excluded.push({code:typeof code==='string'?code:null,reason});else selected.push(view);
 }
 return {status:'preference-narrowed-research',preferences:{...focus},selected,excluded,canTrade:false,canNotify:false,
  riskRelaxed:false,productionWeightsChanged:false};
}
module.exports={assistantResearchFocus,DEFAULT_INVESTMENT_ASSISTANT,ASSISTANT_CATEGORIES,ASSISTANT_MODES,ASSISTANT_HORIZONS,ASSISTANT_REPORTS,ASSISTANT_PRIORITIES,
  readAssistantPreferences,validateAssistantPreferences,assistantSchedule,assistantSubscription,assistantPrioritySubscription};
