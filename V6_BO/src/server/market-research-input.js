'use strict';

// Only the scoring envelope exposed by both original research clients.
// Reject invalid selectors before invoking a supplier or advancing a tracker.
function marketResearchInput(url,body,token,reply,maxBytes){
 const reject=(status,error)=>{reply(status,{ok:false,error});return null;};
 const query=url.searchParams;
 if([...query.keys()].some(k=>k!=='token')||query.getAll('token').length>1||
    query.has('token')&&query.get('token')!==token)
  return reject(400,'市场研究不接受额外查询条件或冲突身份');
 if(Buffer.byteLength(body||'','utf8')>maxBytes)return reject(413,'研究请求超过8KB');
 let data;
 try{data=JSON.parse(body||'{}');}catch{return reject(400,'JSON格式错误');}
 if(!data||typeof data!=='object'||Array.isArray(data)||
    Object.keys(data).some(k=>!['scores','scoreSource','scoreDate','minCoverage'].includes(k)))
  return reject(400,'只接受研究评分、来源、日期和覆盖率');
 const {scores,scoreSource,scoreDate,minCoverage}=data;
 if(minCoverage!==undefined&&(!Number.isFinite(minCoverage)||minCoverage<=0||minCoverage>1))
  return reject(422,'最低覆盖率应大于零且不超过 100%');
 if(scores!==undefined&&(!scores||typeof scores!=='object'||Array.isArray(scores))||
    scoreSource!==undefined&&(typeof scoreSource!=='string'||!scoreSource.trim())||
    scoreDate!==undefined&&(typeof scoreDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(scoreDate)||
     !Number.isFinite(Date.parse(scoreDate))||new Date(scoreDate).toISOString().slice(0,10)!==scoreDate))
  return reject(422,'评分对象、来源或日期格式错误');
 return data;
}
module.exports={marketResearchInput};
