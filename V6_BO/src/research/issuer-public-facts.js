'use strict';
// One first page, on demand only. Neither a directory heading nor a keyword
// establishes that a deal closed, a risk materialized or a signal was valid.
const {createHash}=require('node:crypto');
const {requestResearchBytes,createResearchRequest,restrictionFields}=require('../core/research-curl-bytes');
const {isAShareCalendarDate,aShareCalendarDate}=require('../core/a-share-calendar');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {classifyTitle}=require('../strategy/issuer-event-linkage');
const exchange='上海证券交易所',directory='新浪财经公告目录';
const validCode=code=>typeof code==='string'&&/^(60|68|00|30)\d{4}$/.test(code);
const pdf=/^https:\/\/www\.sse\.com\.cn\/disclosure\/listedinfo\/announcement\/c\/new\/(\d{4}-\d{2}-\d{2})\/(\d{6})_(\d{8})_[A-Za-z0-9]+\.pdf$/;
const detail=/^https:\/\/money\.finance\.sina\.com\.cn\/corp\/view\/vCB_AllBulletinDetail\.php\?stockid=(\d{6})&id=\d{1,20}$/;
const flags={researchOnly:true,canTrade:false,canNotify:false,canTrain:false,completeSourceCoverage:false};
function validIssuerUrl(url,code,source){
 if(!validCode(code)||typeof url!=='string'||url.length>240)return false;
 if(source===directory)return detail.exec(url)?.[1]===code;
 const m=pdf.exec(url);
 return !!(source===exchange&&code.startsWith('6')&&m&&m[2]===code&&isAShareCalendarDate(m[1])&&m[3]===m[1].replaceAll('-',''));
}
function endpoint(source,code,start,end){
 if(source===directory)return 'https://money.finance.sina.com.cn/corp/go.php/vCB_AllBulletin/stockid/'+code+'.phtml';
 return 'https://query.sse.com.cn/security/stock/queryCompanyBulletin.do?'+new URLSearchParams({
  isPagination:'true','pageHelp.pageSize':15,'pageHelp.pageNo':1,'pageHelp.beginPage':1,'pageHelp.cacheSize':1,
  'pageHelp.endPage':1,securityType:'0101,120100,020100,020200,120200',reportType2:'',reportType:'',
  beginDate:start,endDate:end,productId:code,keyWord:'',tradeType:'',stockType:'',_sseflag_:1});
}
function exchangeRows(raw,code,start,end){
 const doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)),page=doc?.pageHelp;
 if(doc?.productId!==code||doc.beginDate!==start||doc.endDate!==end||page?.pageNo!==1||page.pageSize!==15||
    !Number.isSafeInteger(page.total)||page.total<0||!Array.isArray(page.data)||page.data.length!==Math.min(page.total,15)||
    marketEvidenceAdverse(doc)||marketEvidenceAdverse(page))throw Error('unbound page');
 return page.data.map(row=>{
  // ADDDATE is the directory ingestion clock, not the publication time.
  const url='https://www.sse.com.cn'+row.URL;
  if(row.SECURITY_CODE!==code||marketEvidenceAdverse(row)||pdf.exec(url)?.[1]!==row.SSEDATE)throw Error('unbound filing');
  return {title:row.TITLE,publicationDate:row.SSEDATE,url};
 });
}
function directoryRows(raw,code,start){
 const html=new TextDecoder('gbk',{fatal:true}).decode(raw);
 const title=html.match(/<title>([^<]{1,180})<\/title>/i)?.[1];
 if(!title?.includes('('+code+')公司公告'))throw Error('unbound directory');
 const rows=[];
 for(const m of html.matchAll(/(\d{4}-\d{2}-\d{2})&nbsp;<a target='_blank' href='(\/corp\/view\/vCB_AllBulletinDetail\.php\?stockid=\d{6}&id=\d{1,20})'>([^<>]{1,360})<\/a>/g)){
  if(m[1]>=start)rows.push({publicationDate:m[1],url:'https://money.finance.sina.com.cn'+m[2],title:m[3]});
 }
 if(!rows.length)throw Error('no dated links');
 return rows.slice(0,15);
}
async function fetchIssuerFacts(code,{now=Date.now,signal,requestJson=requestResearchBytes,requestGovernor}={}){
 if(!validCode(code))throw Error('需要沪深 A 股代码');
 const startedAt=now();
 if(!Number.isSafeInteger(startedAt)||startedAt<=90*86400000)throw Error('查询时间无效');
 const end=aShareCalendarDate(startedAt),start=aShareCalendarDate(startedAt-90*86400000);
 const request=createResearchRequest(requestJson,requestResearchBytes,requestGovernor);
 const attempts=[];
 for(const source of code.startsWith('6')?[exchange,directory]:[directory]){
  signal?.throwIfAborted();
  const queryUrl=endpoint(source,code,start,end);
  try{
   const {raw,status}=await request(queryUrl,{signal,compressed:true,timeoutMs:4500,processTimeoutMs:5000,maxBytes:512*1024});
   signal?.throwIfAborted();
   const queriedAt=now();
   if(status!==200||!Buffer.isBuffer(raw)||raw.length>512*1024||!Number.isSafeInteger(queriedAt)||!aShareCalendarDate(queriedAt)||queriedAt<startedAt)throw Error('invalid receipt');
   const rawHash=createHash('sha256').update(raw).digest('hex');
   const rows=source===exchange?exchangeRows(raw,code,start,end):directoryRows(raw,code,start);
   const items=[],seen=new Map();
   for(const {url,title,publicationDate} of rows){
    if(!validIssuerUrl(url,code,source)||!isAShareCalendarDate(publicationDate)||publicationDate<start||publicationDate>end||
       typeof title!=='string'||!title.trim()||title.length>360||/[<>\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(title))
      throw Error('invalid metadata');
    const key=publicationDate+title;
    if(seen.has(url)){
     if(seen.get(url)!==key)throw Error('conflicting edition');
     continue;
    }
    seen.set(url,key);
    items.push({code,source,title:title.trim(),url,publicationDate,publicationPrecision:'date-only',publishedAt:null,
     queriedAt,rawHash,classification:classifyTitle(title),bodyVerified:false});
   }
   items.sort((a,b)=>b.publicationDate.localeCompare(a.publicationDate));
   return {status:items.length?'available':'empty',code,queriedAt,source,queryUrl,start,end,items,attempts,...flags};
  }catch(error){
   signal?.throwIfAborted();
   const {status,resumeAt}=restrictionFields(error);
   attempts.push({source,status:status?'restricted':error.response?'http-error':'unavailable',httpStatus:status||error.response?.status||null,
    ...(resumeAt?{resumeAt}:{})});
  }
 }
 return {status:'unavailable',code,queriedAt:now(),items:[],attempts,...flags};
}
module.exports={fetchIssuerFacts,validIssuerUrl};
