'use strict';

// The journal's "original" means the first edition observed locally. It may
// already be corrected by the publisher. An unknown clock is kept as null,
// whereas a contradictory receipt invalidates the entire edition.
const time=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
function newsEditionTime(e,recordedAt){
 if(!e||!['original','revised','retracted'].includes(e.kind)||
    !time(recordedAt)||!time(e.receivedAt)||e.receivedAt>recordedAt)return null;
 const originalAt=e.publishedAt??null,first=e.kind==='original';
 if(originalAt!==null&&(!time(originalAt)||originalAt>e.receivedAt))return null;
 const capturedRevision=Object.hasOwn(e,'firstObservedEditionRevisedAt');
 if(capturedRevision&&(!first||!time(e.firstObservedEditionRevisedAt))||first&&e.revisedAt!=null)return null;
 const revisionAt=capturedRevision?e.firstObservedEditionRevisedAt:e.revisedAt??null;
 if(revisionAt!==null&&(!time(revisionAt)||revisionAt>e.receivedAt||originalAt!==null&&revisionAt<originalAt))return null;
 return {originalAt,revisionAt,editionAt:first&&!capturedRevision?originalAt:revisionAt};
}
module.exports={newsEditionTime};
