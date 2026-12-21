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
// A syndicated transcript is not the exchange PDF. Bind it to exactly one
// directory edition. Never follow a link in the untrusted article body.
const titleKey=text=>text.normalize('NFKC').replace(/[\s:]/g,'');
function transcript(raw,item,sourceTitle){
 if(!Buffer.isBuffer(raw)||raw.length>524288)return null;
 const html=new TextDecoder('gbk',{fatal:true}).decode(raw);
 const title=html.match(/<title>([^<]{1,600})<\/title>/i)?.[1];
 const dates=[...html.matchAll(/公告日期[:：]\s*(\d{4}-\d\d-\d\d)/g)];
 const content=html.split('<div id="content">');
 if(!title?.includes('('+item.code+')_公司公告_')||!title.includes('_公司公告_'+sourceTitle+'新浪财经_')||
    dates.length!==1||dates[0][1]!==item.publicationDate||content.length!==2||
    !content[1].includes('</div>'))return null;
 const body=content[1].split('</div>')[0];
 if(/<(?:script|style|iframe|object|form|input)\b/i.test(body))return null;
 const paragraphs=[...body.matchAll(/<p>([^<>]{1,2000})<\/p>/gi)]
  .map(m=>m[1].trim()).filter(x=>x&&!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(x));
 const subject=sourceTitle.split(/[：:]/).slice(1).join('');
 if(subject.length<6||!titleKey(paragraphs.slice(0,3).join('')).includes(titleKey(subject)))return null;
 // Preserve the entire paragraph including negations. No adverse inference
 // or risk score follows from a keyword.
 const excerpt=paragraphs.find(x=>x.length>=25&&x.length<=200&&
  /裁定确认|同比增长|同比下降|合同金额|诉讼金额|未能履行|实际减持|被立案|违约金额|净利润|终止履行|签署了/.test(x));
 return excerpt||null;
}
async function readTranscript(item,request,now,signal){
 const opts={signal,compressed:true,timeoutMs:3500,processTimeoutMs:4000,maxBytes:524288};
 let counterpart=item;
 if(item.source===exchange){
  const {raw,status}=await request(endpoint(directory,item.code),opts);
  if(status!==200||!Buffer.isBuffer(raw)||raw.length>opts.maxBytes)return null;
  const same=directoryRows(raw,item.code,item.publicationDate).filter(x=>
   x.publicationDate===item.publicationDate&&titleKey(x.title)===titleKey(item.title));
  if(same.length!==1)return null;
  counterpart=same[0];
 }
 if(!validIssuerUrl(counterpart.url,item.code,directory))return null;
 const {raw,status}=await request(counterpart.url,opts);
 if(status!==200)return null;
 const excerpt=transcript(raw,item,counterpart.title),receivedAt=now();
 if(!excerpt||!Number.isSafeInteger(receivedAt)||receivedAt<item.queriedAt)return null;
 return {code:item.code,publicationDate:item.publicationDate,edition:item.url,url:counterpart.url,
  receivedAt,excerpt,sha256:createHash('sha256').update(raw).digest('hex')};
}
async function fetchIssuerFacts(code,{now=Date.now,signal,withTranscript=false,requestJson=requestResearchBytes,requestGovernor}={}){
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
   let supplement=null;
   if(withTranscript&&items.length){
    try{supplement=await readTranscript(items[0],request,now,signal);}
    catch{signal?.throwIfAborted();} // Partial evidence must not discard the directory.
   }
   return {...(supplement?{supplement}:{}),status:items.length?'available':'empty',code,queriedAt,source,queryUrl,start,end,items,attempts,...flags};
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
