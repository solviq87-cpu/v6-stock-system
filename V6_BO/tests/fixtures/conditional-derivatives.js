'use strict';
// Deterministic QA declarations only, never installed as business data.
const YEAR=365*86400000,H='a'.repeat(64);
function derivativeSnapshot(T=Date.parse('2026-11-27T14:50:00+08:00')){
 const provider='research-source',datasetId='dataset-derivatives',underlyingId='CSI300';
 const receipt=(at=T-1000)=>({provider,datasetId,observedAt:at,receivedAt:at+100,receiptHash:H});
 const common={underlyingId,currency:'CNY',unit:'index-points'},near=T+YEAR/2,far=T+YEAR;
 const contract=(contractId,kind,expiryAt,bid,ask,extra={})=>({...receipt(),...common,contractId,kind,expiryAt,bid,ask,
  settlement:'cash',contractKnownAt:T-86400000,contractReceiptHash:'b'.repeat(64),...extra});
 const carry=expiryAt=>({...receipt(T-86400000),underlyingId,currency:'CNY',expiryAt,rate:.02,dividendYield:.02,basis:'continuous-rate-and-yield'});
 return {schemaVersion:1,source:'imported',provider,datasetId,underlyingId,asOf:T,model:'black-scholes-merton',dayCount:'ACT/365F',snapshotReceiptHash:'c'.repeat(64),
  scope:{provider,datasetId,underlyingId,usage:'private-derivatives-research',permissionRef:'declared-private-scope',knownAt:T-2*86400000,validUntil:T+86400000,allowedKinds:['option','future']},
  spot:{...receipt(),...common,value:100},carry:[carry(near),carry(far)],
  options:[contract('near','option',near,5.5,5.65,{exercise:'European',right:'call',strike:100}),
   contract('far','option',far,11.5,11.9,{exercise:'European',right:'call',strike:100}),
   contract('put','option',near,3.2,3.4,{exercise:'European',right:'put',strike:95}),
   contract('call','option',near,2,2.2,{exercise:'European',right:'call',strike:10000/95})],
  futures:[contract('future','future',far,101,102)],termPairs:[{nearId:'near',farId:'far'}],skewPairs:[{putId:'put',callId:'call'}]};
}
module.exports={derivativeSnapshot};
