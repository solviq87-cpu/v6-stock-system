'use strict';
// A response adapter for the original editor gate and role authority. It grants
// no permissions, starts no work and owns no research/account state.
const {noticeAuthorityVersion}=require('../research/shortline-notice-scheduler');
const DENIED=JSON.stringify({ok:false,locked:true,readOnly:true,error:'研究授权或实例角色已变化，请重新读取'});
const FAILED=JSON.stringify({ok:false,error:'研究结果暂不可用，原档案保留'});
function createResearchReadReply(res,authenticate,{preserveConflictStatus=false}={}){
 const authority=noticeAuthorityVersion();
 const cacheControl=res.getHeader?.('Cache-Control')==='no-store'?'no-store':'private, no-store';
 const allowed=()=>{try{return authority===noticeAuthorityVersion()&&authenticate()===true&&authority===noticeAuthorityVersion();}catch{return false;}};
 return (status,value)=>{
  if(res.destroyed||res.writableEnded)return false;
  let encoded;
  // An existing failed write may already have a conflict receipt. Keep its
  // status only for an explicit consumer; never preserve its private body.
  const deny=()=>{if(status!==409||!preserveConflictStatus)status=403;encoded=DENIED;};
  if(!allowed())deny();
  else try{encoded=JSON.stringify(value);if(typeof encoded!=='string')throw Error('invalid research response');}
  catch{status=503;encoded=FAILED;}
  // Check after serialization as well: no obsolete body may be committed if
  // permission/role changed while a result was being projected.
  if(!allowed())deny();
  if(res.destroyed||res.writableEnded)return false;
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':cacheControl,'X-Content-Type-Options':'nosniff'});
  res.end(encoded);return true;
 };
}
module.exports={createResearchReadReply};
