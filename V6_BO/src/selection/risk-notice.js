'use strict';
// A warning is an adverse change, never a new opportunity. The private
// transport receives no raw credentials, unchecked note or synthetic symbol.
const {digest}=require('./checkpoint');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {QUOTE_NOTIFY_MAX_AGE_MS}=require('../core/quote-evidence');
const {assistantSubscription}=require('../core/investment-assistant-preferences');
const time=t=>new Date(t+28800000).toISOString().slice(11,19);
const stamp=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;
const labels=a=>Array.isArray(a)&&a.length&&a.every(x=>typeof x==='string'&&x.trim());
const hash=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
function warningBatch(view,alert,now){
 const {day,completedAt}=view;
 if(!stamp(now)||!stamp(completedAt)||completedAt>now||aShareCalendarDate(now)!==day||!hash(alert?.id))return null;
 const {scope,id}=alert;
 const record=view.riskChanges?.find(c=>c.id===id&&c.day===day&&c.scope===scope);
 if(!record||!stamp(record.at)||record.at>record.recordedAt||record.recordedAt>completedAt||
    aShareCalendarDate(record.at)!==day||record.learningEligible!==false)return null;
 const batch={kind:'risk',live:true,alertId:id,scope,canRecommend:false};
 if(scope==='market'){
  const m=view.marketRisk;
  if(!m||!m.triggered||!['high','elevated'].includes(m.level)||!labels(m.reasons)||
     digest(m)!==digest(alert.market)||digest([day,'market',m.level,m.sourceAt])!==id||
     !stamp(m.expiresAt)||m.expiresAt<=now||m.sourceAt!==record.at||m.level!==record.level||
     record.reason!==m.reasons.join('，')||!m.impact||!m.coverage)return null;
  return {...batch,id:'market-risk',module:'marketRisk',rows:[],expiresAt:m.expiresAt,market:m,
   text:'大盘风险变化 · '+day+' '+time(m.sourceAt)+'\n'+record.reason+'\n范围 · '+m.coverage+'\n影响 · '+m.impact};
 }
 const {code,name,signalId,quoteAt,receivedAt,price,changePct,reason,selectedAt,originalReasons,poolId}=alert;
 if(scope!=='stock'||day!==alert.day||!hash(signalId)||!['watch','registered'].includes(poolId)||
   !/^\d{6}$/.test(code)||!labels([name,reason,alert.label,alert.trigger])||!labels(originalReasons)||
   !Number.isFinite(price)||price<=0||!Number.isFinite(changePct)||!stamp(alert.expiresAt)||alert.expiresAt<=now||
   !stamp(quoteAt)||!stamp(receivedAt)||quoteAt>receivedAt||receivedAt>completedAt||
   aShareCalendarDate(quoteAt)!==day||now-quoteAt>QUOTE_NOTIFY_MAX_AGE_MS||now-alert.at>QUOTE_NOTIFY_MAX_AGE_MS||
   (poolId==='registered'?!stamp(selectedAt)||selectedAt>alert.at:selectedAt!==null)||
   digest([day,code,name,signalId,alert.trigger])!==id||
   ['signalId','code','name','level','reason','label','price','changePct','at'].some(k=>alert[k]!==record[k]))return null;
 const matches=(view.riskMonitors??[]).filter(r=>r.signalId===signalId&&r.poolId===poolId);
 const m=matches[0],book=view.prices?.filter(p=>p.code===code);
 if(matches.length!==1||m.name!==name||m.code!==code||m.day!==day||m.quoteAt!==quoteAt||
   m.selectedAt!==selectedAt||m.price!==price||m.changePct!==changePct||!m.triggered||
   m.label!==alert.label||!stamp(m.expiresAt)||m.expiresAt<alert.expiresAt||
   !m.events.some(e=>e.triggered&&e.id===alert.trigger&&e.reason===reason&&e.at===alert.at&&e.level===alert.level)||
   digest(m.originalReasons)!==digest(originalReasons)||digest(record.originalReasons)!==digest(originalReasons)||
   book?.length!==1||book[0].status!=='base'||book[0].name!==name||book[0].day!==day||book[0].quoteAt!==quoteAt||
   book[0].price!==price||book[0].changePct!==changePct||book[0].expiresAt<alert.expiresAt)return null;
 return {...batch,id:'stock-risk',module:'stockRisk',rows:[{...alert,sourceAt:quoteAt}],expiresAt:alert.expiresAt,
  text:'个股风险变化 · '+day+' '+time(alert.at)+'\n'+name+' '+code+' · '+price+' 元 · '+
    (changePct>0?'+':'')+changePct.toFixed(2)+'%（报价 '+time(quoteAt)+'）\n'+reason+
    '\n'+alert.label+' · '+originalReasons.join('，')+'\n原标识 '+signalId};
}
// Called at admission and immediately before the queue can hand off.
// A negative news match must never have to claim canRecommend to warn.
function warningReview(batch,current,a,now){
 const market=batch.scope==='market',row=batch.rows[0];
 if(!current||current.current!==true||current.checkedAt!==now||current.alertId!==batch.alertId||
    !stamp(current.expiresAt)||now>=current.expiresAt||current.withdrawn||current.conflict||
    current.revalidated!==true||current.reviewHash!==digest(market?batch.market:row)||
    a.riskAuthorized!==true||typeof a.configuration?.configured!=='boolean')return false;
 if(!market&&(current.code!==row.code||current.name!==row.name||current.signalId!==row.signalId||
    current.quoteAt!==row.quoteAt||current.price!==row.price||current.changePct!==row.changePct))return false;
 return !a.configuration.configured||assistantSubscription(a.configuration.preferences,{
  kind:'risk',center:market?'market':'stock',codes:market?[]:[row.code],
  watchlist:a.watchlist,authorization:{authorized:a.riskAuthorized,allowWatchlist:a.allowWatchlist===true}
 }).matches===true;
}
module.exports={warningBatch,warningReview};
