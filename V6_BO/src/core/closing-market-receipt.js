'use strict';
const {historicalReceiptOK}=require('./historical-market-receipt');
const {researchInstant}=require('./observed-market-timing');
// Only the original availability of a closing observation matters here.
// Subsequent archive reads do not renew it or turn it into a live quote.
function closingReceiptOK(row,cutoff,code){
 if(!historicalReceiptOK(row,cutoff))return false;
 function inspect(part){
  if(['code','symbol'].some(k=>part[k]!=null&&part[k]!==code)||
     ['authorized','available','currentSourceConfirmed'].some(k=>part[k]!==undefined&&part[k]!==true))return false;
  for(const key of ['validUntil','expiresAt','reportedAt','volumeKnownAt','asOf']){
   if(part[key]==null)continue;
   const at=researchInstant(part[key]);
   if(at===null||((key==='validUntil'||key==='expiresAt')?at<cutoff:at>cutoff))return false;
  }
  for(const key of ['feed','quality','sourceReceipt','provenance']){
   if(part[key]!=null&&!inspect(part[key]))return false;
  }
  return true;
 }
 return inspect(row);
}
module.exports={closingReceiptOK};
