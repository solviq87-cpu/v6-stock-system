'use strict';
// A share that broke and then re-sealed is already in the sealed pool.
// Recover the original public-market-context breakRate only from the
// separate, disjoint unsealed pool of the same archived supplier bundle.
const {observed}=require('../core/limit-pool-observation');
const {stamp,chinaDay,usableBoardReceipt}=require('../core/limit-receipt-gates');
const {BASE_QUOTE_MAX_AGE_MS}=require('../core/quote-observation-view');
function brokenPool(root,capture,day,now,readResponse){
 try{
  const {sourceRefs,decisionAt,market,ref:original}=capture;
  const refs=sourceRefs.filter(r=>r.source==='eastmoney:broken');
  const {broken:b,sealed:s,breakRate,sealRate,scopeStatus}=market.sentiment;
  if(refs.length!==1||!b?.complete||b.tradeDate!==day||!b.originalReceiptDeclared||
     scopeStatus==='conflicting-scope'||!usableBoardReceipt(b,decisionAt))return null;
  const ref=refs[0],at=ref.receivedAt,until=Math.min(at,original.receivedAt)+BASE_QUOTE_MAX_AGE_MS+1;
  const target=original.url.replace('getTopicZTPool','getTopicZBPool').replace('pagesize=10000','pagesize=5000');
  if(ref.url!==target||!stamp(at)||chinaDay(at)!==day||at!==b.retrievedAt||at>market.retrievedAt||
     at>decisionAt||decisionAt>now||at<Date.parse(day+'T09:25:00+08:00')||until<=now)return null;
  const json=readResponse(root,ref),body=json?.data,rows=body?.pool;
  if(json?.rc!==0||!observed(json,day,at)||!observed(body,day,at)||!Array.isArray(rows)||rows.length>5000||
     String(body.qdate)!==day.replaceAll('-','')||body.tc!==rows.length||b.totalCount!==rows.length||
     b.fetchedCount!==rows.length||!Array.isArray(b.symbols)||b.symbols.length!==rows.length||
     new Set(b.symbols).size!==rows.length)return null;
  const sealed=new Set(s.symbols);
  if(rows.some((r,i)=>typeof r?.c!=='string'||!/^\d{6}$/.test(r.c)||b.symbols[i]!==r.c||sealed.has(r.c)||
     !observed(r,day,at,r.c)||r.ztp>0&&Number(r.p)>Number(r.ztp)))return null;
  const total=sealed.size+rows.length;
  if(!total||breakRate!==rows.length/total||sealRate!==sealed.size/total)return null;
  return {day,receivedAt:at,expiresAt:until,unsealed:rows.length,sealed:sealed.size,
   breakRate,sealRate,sourceAt:null,source:'eastmoney',sealedHash:original.sha256,brokenHash:ref.sha256};
 }catch{return null;}
}
module.exports={brokenPool};
