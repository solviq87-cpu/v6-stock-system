'use strict';
const {createHash}=require('node:crypto');
const {quoteUseEligibility}=require('./quote-observation-view');
const {validCondition}=require('./fast-stock-watch');
function watchConditionAlert(item,quote,{now,previous=null}={}) {
 const c=item?.condition;
 if(!validCondition(c)||!quote||quote.code!==item.code||!quoteUseEligibility(quote,now).canNotify||now>=c.expiresAt)return null;
 // A saved condition's identity follows its four values, not the order in
 // which a client serialized them. Existing journal keys remain readable.
 const fields=['direction','price','approachDistance','expiresAt'];
 const canonical=Object.fromEntries(fields.map(field=>[field,c[field]]));
 const key=createHash('sha256').update(JSON.stringify([item.code,canonical])).digest('hex');
 const sameCondition=previous?.key===key||/^[a-f0-9]{64}$/.test(previous?.key||'')&&
   fields.every(field=>previous[field]===c[field]);
 const gap=c.direction==='above'?c.price-quote.price:quote.price-c.price;
 const state=gap<=0?'confirmed':gap<=c.approachDistance?'near':'waiting';
 if(sameCondition&&previous.state===state)return null;
 // A prior observation of a different user condition cannot be withdrawn by this condition.
 if(state==='waiting'&&!sameCondition)return null;
 const type=state==='confirmed'?'自选条件成立':state==='near'?'自选条件接近':'自选条件撤回';
 return {...quote,type,watchCondition:{direction:c.direction,price:c.price,approachDistance:c.approachDistance,expiresAt:c.expiresAt,key,state},publicMarketDiscovery:false,
  logic:'用户设定 '+(c.direction==='above'?'不低于':'不高于')+' '+c.price+' 元 · 差值 '+gap.toFixed(3)+' 元',
  risk:'自定义价格条件只用于观察，策略支持与可成交性仍需独立核验。',
  invalidWhen:'偏离用户设定条件或有效期结束 '+new Date(c.expiresAt).toISOString(),
  msg:type+' '+(item.name||quote.name||'')+'('+item.code+') · '+quote.price+' 元 · '+new Date(quote.quoteAt).toISOString(),
  conditionEvidence:[{id:'user-price',label:'用户设定价格',value:quote.price,threshold:c.price,operator:c.direction==='above'?'>=':'<=',updatedAt:quote.quoteAt,source:quote.quoteSource}]};
}
module.exports={watchConditionAlert};
