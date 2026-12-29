'use strict';
const {providerQuoteSpecs,...view}=require('./quote-evidence');
const {baseQuoteEligibility,quoteUseEligibility,quoteRecordId,BASE_QUOTE_MAX_AGE_MS,QUOTE_NOTIFY_MAX_AGE_MS,
 baseProviderQuoteEvidence,providerQuoteEvidence}=view;
function supplementQuoteFields(row,other,now,purpose='instant'){
 const base=purpose==='base-analysis';
 if(!row||!other||row.code!==other.code||row.price!==other.price||row.quoteAt!==other.quoteAt||
   other.quoteSource!=='eastmoney'||!['tencent','eastmoney'].includes(row.quoteSource)||
   (base?(!baseQuoteEligibility(row,now).screeningEligible||!baseQuoteEligibility(other,now).screeningEligible):
    (!quoteUseEligibility(row,now).canNotify||!quoteUseEligibility(other,now).canNotify)))return row;
 const recordId=quoteRecordId(other),priceRecordId=quoteRecordId(row);
 if(!recordId||!priceRecordId||require('./stock-measurements').comparisonWitnesses(row,now,base?BASE_QUOTE_MAX_AGE_MS:QUOTE_NOTIFY_MAX_AGE_MS)(other))return row;
 const keys=Object.keys(providerQuoteSpecs);
 if(keys.some(key=>row[key]!=null&&other[key]!=null&&row[key]!==other[key]))return row;
 let result=row;
 for(const key of keys){
  if(row[key]!=null||row.fieldIssues?.[providerQuoteSpecs[key][0]])continue;
  // Older Tencent rows can retain a generic reported label next to a
  // null speed. They carry no f22. Only a separate native receipt may fill it.
  if(key==='speed'&&(row.speedEvidence!=null||row.speedStatus!=null&&
     !['missing','no-verified-field'].includes(row.speedStatus)&&
     !(row.quoteSource==='tencent'&&row.speed===null&&row.speedStatus==='reported')))continue;
  const proof=(base?baseProviderQuoteEvidence:providerQuoteEvidence)(other,key,now);
  if(!proof||proof.supplemented)continue;
  const receipt={...proof,priceRecordId,supplemented:true};
  result=key==='speed'?{...result,speed:proof.value,speedStatus:'supplemented',speedEvidence:receipt}:
    {...result,[key]:proof.value,fieldEvidence:{...result.fieldEvidence,[key]:receipt}};
 }
 return result;
}
module.exports={...view,supplementQuoteFields};
