'use strict';
// Read-only location of claims in an already extracted document. A matching
// text span proves only that this text contains the claim, not that it is true.
const {createHash}=require('node:crypto');
const sha=x=>createHash('sha256').update(x,'utf8').digest('hex');
const flags=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,canTrain:false,sourceAuthenticated:false,claimVerified:false});
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const time=x=>Number.isSafeInteger(x)&&x>=946684800000&&x<4102444800000;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function document(row,asOf){
 if(!row||!time(asOf)||!time(row.recordedAt)||row.recordedAt>asOf||!hash(row.eventHash))throw Error('INVALID_OR_FUTURE_JOURNAL_REFERENCE');
 const e=row.evidence;
 if(!e||!['original','revised'].includes(e.kind)||e.bodyScope!=='declared-body'||typeof e.body!=='string'||!e.body.length||e.body.length>50000||!hash(e.bodyHash)||sha(e.body)!==e.bodyHash||typeof e.title!=='string'||!e.title||e.title.length>1000)throw Error('FULL_BODY_WITH_MATCHING_HASH_REQUIRED');
 if(!time(e.receivedAt)||e.receivedAt>row.recordedAt||!time(e.publishedAt)||e.publishedAt>e.receivedAt||e.kind==='revised'&&(!time(e.revisedAt)||e.revisedAt<e.publishedAt||e.revisedAt>e.receivedAt))throw Error('UNKNOWN_OR_INVALID_SOURCE_TIME');
 let url;try{url=new URL(e.url);}catch{throw Error('MISSING_ORIGINAL_URL');}
 if(url.protocol!=='https:'||url.username||url.password||url.port)throw Error('INVALID_ORIGINAL_URL');
 return {e,ref:{eventHash:row.eventHash,bodyHash:e.bodyHash,source:e.source??null,sourceUrl:url.href,publishedAt:e.publishedAt,receivedAt:e.receivedAt,knownAt:row.recordedAt,sourceRevisionId:e.sourceRevisionId??null}};
}
function location(body,excerpt){
 const start=body.indexOf(excerpt);
 if(start<0)return {status:'not-found',location:null};
 if(body.indexOf(excerpt,start+1)>=0)return {status:'ambiguous-occurrence',location:null};
 return {status:'located',location:{scope:'body',offsetEncoding:'utf16-code-unit',start,end:start+excerpt.length,excerpt}};
}
function locateClaims(row,excerpts,{asOf}={}){
 const {e,ref}=document(row,asOf);
 if(!Array.isArray(excerpts)||excerpts.length>100||excerpts.some(x=>typeof x!=='string'||!x.trim()||x.length>1000))throw Error('INVALID_EXCERPTS');
 return {source:ref,claims:excerpts.map(excerpt=>({requestedExcerpt:excerpt,...location(e.body,excerpt),...flags})),...flags};
}
function reviewPolicyDateClues(row,{asOf}={}){
 const {e,ref}=document(row,asOf);
 const excluded=/征求意见|征询意见|草案|征求公众意见|征求社会意见|修订说明|政策解读|新闻解读/;
 const uncertain=/拟|计划于|暂定|预计|尚未|另行通知|另行规定|废止|失效|撤回|不再施行|不再执行|延后|延期|暂缓|停止施行|取消实施|原定/;
 const base={source:ref,stage:'unknown',effectiveDate:null,effectiveDateClue:null,clues:[],...flags};
 if(excluded.test(e.title))return {...base,stage:'draft-or-interpretation-clue'};
 // Restrict to short standalone clauses, never dates in arbitrary numeric text.
 // Even an explicit clause may quote an old rule, so it remains a clue only.
 const re=/(?:本(?:办法|规定|条例|细则|通知|规则|决定|方案|公告|措施|指引|文件))?自\s*(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日\s*起?\s*(?:正式)?(?:施行|实施|执行|生效)/g;
 const clues=[];let ambiguous=false;
 for(const m of e.body.matchAll(re)){
  const d=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
  const left=e.body.slice(Math.max(0,m.index-80),m.index),right=e.body.slice(m.index+m[0].length,m.index+m[0].length+80);
  const context=left.split(/[。！？；\n]/).at(-1)+m[0]+right.split(/[。！？；\n]/)[0];
  if(!day(d)||uncertain.test(context)||excluded.test(context)||/原|此前|援引|引用|根据|\u201c|\u201d|「|」|《|》/.test(context)||!/^本/.test(m[0])){ambiguous=true;continue;}
  clues.push({date:d,location:{scope:'body',offsetEncoding:'utf16-code-unit',start:m.index,end:m.index+m[0].length,excerpt:m[0]}});
  if(clues.length>20)return {...base,stage:'too-many-date-clues'};
 }
 if(uncertain.test(e.title)||excluded.test(e.body)||ambiguous||new Set(clues.map(x=>x.date)).size>1)return {...base,stage:'requires-context-review',clues};
 if(!clues.length)return base;
 return {...base,stage:'explicit-date-clue',effectiveDateClue:clues[0].date,clues};
}
module.exports={locateClaims,reviewPolicyDateClues};
