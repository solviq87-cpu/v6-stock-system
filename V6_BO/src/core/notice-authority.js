'use strict';
const activeLeases=new Set();
const activeReviewLeases=new Set();
let authorityVersion=0;

// Called synchronously by the configuration writer on demotion. A worker
// retains the original, permanently revoked lease across a rapid re-promotion.
function revokeNoticeAuthority(){
  authorityVersion++;
  for(const flag of activeLeases)Atomics.store(flag,0,0);
}
// Public recovery shares the same primary-role revocation boundary. Returning
// to primary must not resurrect work started before the revocation.
function noticeAuthorityVersion(){return authorityVersion;}
// A saved assistant change revokes only ordinary review notices. It must not
// cancel factor-risk notifications or the original research/primary epoch.
function revokeReviewNoticeAuthority(){
  for(const flag of activeReviewLeases)Atomics.store(flag,0,0);
}
function registerNoticeLease(flag,review=false){
 const leases=review?activeReviewLeases:activeLeases;
 leases.add(flag);
 return ()=>{Atomics.store(flag,0,0);leases.delete(flag);};
}
module.exports={revokeNoticeAuthority,revokeReviewNoticeAuthority,noticeAuthorityVersion,registerNoticeLease};
