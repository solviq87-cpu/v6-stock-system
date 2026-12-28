'use strict';
const path=require('node:path'),{spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {readBoundedJsonEvidence}=require('./bounded-evidence-json');
const {FLAGS,digest}=require('./research-workspace-store');
const {aShareCalendarDate,isAShareCalendarDate:day}=require('./a-share-calendar');
const {normalizeSeat,groupLhbSeats,lhbNumber}=require('./lhb-evidence');
const fs=require('node:fs');
const hash=raw=>createHash('sha256').update(raw).digest('hex');
const policy={localOnly:true,rejectPublic:true,maxBytes:2*1024*1024};
function readOfficialObservations({directory,asOf=Date.now()}){
 if(!path.isAbsolute(directory)||!Number.isSafeInteger(asOf)||asOf<=0||asOf>Date.now())throw Error('官方档案路径或截点无效');
 const file=path.join(directory,'securities.json'),saved=readBoundedJsonEvidence(file,policy);
 const check=spawnSync('python3',[path.resolve(__dirname,'../../scripts/import-official-security-observations.py'),
  path.join(directory,'sources'),file,'--verify'],{encoding:'utf8',timeout:15000,maxBuffer:128*1024});
 if(check.status!==0)throw Error('官方原件与证券规范数据重放失败');
 const verified=JSON.parse(check.stdout),bundle=saved.data;
 if(verified.sha256!==hash(saved.raw)||bundle.knownAt!==verified.knownAt||
    bundle.kind!=='official-security-observations'||bundle.researchOnly!==true||bundle.canTrade!==false||bundle.canNotify!==false||
    !Number.isSafeInteger(bundle.knownAt)||bundle.knownAt>Date.now())throw Error('官方档案内容或首次可知时间冲突');
 const calendar=readBoundedJsonEvidence(path.join(directory,'BSE-calendar.json'),policy).data;
 if(digest(calendar)!==digest(verified.calendar))throw Error('北交所日历与原始休市表不一致');
 const shanghai=fs.existsSync(path.join(directory,'shanghai-observation.json'))?readShanghaiNames({directory,asOf}):null;
 return {bundle,calendar:verified.calendar,datasetHash:verified.sha256,asOf,visible:bundle.knownAt<=asOf,shanghai};
}
function readShanghaiNames({directory,asOf}){
 const manifest=readBoundedJsonEvidence(path.join(directory,'shanghai-observation.json'),policy).data;
 const meta=readBoundedJsonEvidence(path.join(directory,'sources','sse-suggestion-stock.meta.json'),policy).data;
 const compressed=require('./bounded-evidence-json').readBoundedEvidenceBytes(path.join(directory,'sources','sse-suggestion-stock.raw.gz'),policy).raw;
 const raw=require('node:zlib').gunzipSync(compressed,{maxOutputLength:1024*1024});
 if(!Number.isSafeInteger(manifest.knownAt)||manifest.knownAt>Date.now()||!Number.isFinite(Date.parse(meta.observedAt))||
  Date.parse(meta.observedAt)>manifest.knownAt||meta.status!==200||!meta.complete||raw.length!==meta.bytes||
  hash(raw)!==meta.sha256||meta.sha256!==manifest.rawHash||meta.url!=='https://www.sse.com.cn/js/common/ssesuggestdata.js')
  throw Error('上海官方名称原件或取得时间不符');
 const text=new TextDecoder('utf8',{fatal:true}).decode(raw);
 const generated=/^\s*\/\/staticDate=(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})/.exec(text);
 if(!generated||!Number.isFinite(Date.parse(generated[1].replace(' ','T')+'+08:00'))||Date.parse(generated[1].replace(' ','T')+'+08:00')>manifest.knownAt)throw Error('上海名称原件生成时间无效');
 const matches=[...text.matchAll(/_t.push\(\{val:"(\d{6})",val2:"([^"]*)",val3:"([^"]*)"\}\);/g)];
 if(!matches.length||matches.length>5000||matches.length!==(text.match(/_t.push\(/g)||[]).length)throw Error('上海名称原件行数或字段不完整');
 const ids=new Set(),counts={ordinaryA:0,B:0,preferred:0,DR:0};
 const rows=matches.map(([,symbol,name])=>{
  const type=/^(?:600|601|603|605|688)/.test(symbol)?'ordinaryA':symbol.startsWith('900')?'B':symbol.startsWith('360')?'preferred':symbol.startsWith('689')?'DR':null;
  if(!type||!name.trim()||ids.has(symbol))throw Error('上海名称代码、类别或重复冲突');
  ids.add(symbol);counts[type]++;
  return {identity:'SSE:'+symbol,exchange:'SSE',symbol,nameAtObservation:name,shareClass:type,firstKnownAt:manifest.knownAt,
   declaredListingDate:null,declaredDelistingDate:null,historicalMembershipCertified:false,sourceGeneratedAt:generated[1].replace(' ','T')+'+08:00'};
 });
 return {knownAt:manifest.knownAt,datasetHash:hash(raw),sourceGeneratedAt:generated[1].replace(' ','T')+'+08:00',counts,rows:asOf<manifest.knownAt?[]:rows};
}
function securityObservationAt(input,{symbol,exchange,studyDate}){
 if(typeof symbol!=='string'||!/^\d{6}$/.test(symbol)||!['SSE','SZSE','BSE'].includes(exchange)||!day(studyDate)||
    studyDate>aShareCalendarDate(input.asOf))throw Error('历史证券查询参数无效');
 const inBase=input.bundle.rows.filter(r=>r.symbol===symbol&&r.exchange===exchange);
 const supplement=exchange==='SSE'&&input.shanghai?input.shanghai:null;
 const refs=supplement?supplement.rows.filter(r=>r.symbol===symbol):input.visible?inBase:[];
 const visible=supplement?supplement.knownAt<=input.asOf:input.visible;
 // This is a retrospective lifecycle candidate. Current names, risk flags,
 // listing fields and acquisition times never create a historic open decision.
 const candidates=refs.filter(r=>r.listingDateMeaning!=='provider-listing-field-not-certified-BSE-admission'&&r.declaredListingDate!==null&&r.declaredListingDate<=studyDate&&
  (r.declaredDelistingDate===null||r.declaredDelistingDate>studyDate));
 return {symbol,exchange,studyDate,status:!visible?'not-known-at-cutoff':!refs.length?'not-observed':
  !candidates.length?refs.some(r=>r.declaredListingDate===null||r.listingDateMeaning==='provider-listing-field-not-certified-BSE-admission')?'observed-name-lifecycle-unknown':'outside-declared-listing':candidates.length>1?'conflicting-identities':'retrospective-lifecycle-candidate',
  observations:refs,candidates,datasetHash:supplement?.datasetHash??input.datasetHash,firstKnownAt:supplement?.knownAt??input.bundle.knownAt,
  historicalEligible:null,riskAtHistoricalOpen:null,completeHistoricalUniverse:false,...FLAGS};
}
function wanToYuan(text){
 if(typeof text!=='string'||!/^\d+(?:\.\d{1,4})?$/.test(text))throw Error('交易披露成交金额小数无效');
 const [whole,part='']=text.split('.');
 const value=BigInt(whole)*10000n+BigInt(part.padEnd(4,'0'));
 if(value>BigInt(Number.MAX_SAFE_INTEGER))throw Error('交易披露成交金额超限');
 return Number(value);
}
function bseTradingDisclosures({directory,asOf=Date.now()}){
 if(!path.isAbsolute(directory)||!Number.isSafeInteger(asOf)||asOf<=0||asOf>Date.now())throw Error('交易披露路径或截点无效');
 const manifest=readBoundedJsonEvidence(path.join(directory,'disclosures.json'),policy).data;
 // The original Python receipts use six fractional digits. Date.parse
 // truncates beyond milliseconds. Round up so a later microsecond cannot
 // qualify at the start of the same millisecond.
 const instant=value=>{
  if(Number.isSafeInteger(value))return value;
  const m=typeof value==='string'&&/^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.(\d{1,6}))?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if(!m||!day(m[1]))return NaN;
  return Date.parse(value)+(/[1-9]/.test((m[2]||'').slice(3))?1:0);
 };
 const {marketEvidenceAdverse}=require('./market-evidence-quality');
 const validReceipt=input=>[input,input?.quality,input?.sourceReceipt,input?.feed,input?.feed?.quality].filter(x=>x!=null).every(x=>{
  if(typeof x!=='object'||Array.isArray(x)||marketEvidenceAdverse(x,{historical:true})||x.partial===true||
     ['status','state','feedStatus'].some(k=>/^(?:unavailable|unknown|invalid|partial|incomplete|retracted|revoked|withdrawn|superseded|invalidated|conflict|expired|stale)$/i.test(String(x[k]??'').trim())))return false;
  const clocks=['firstKnownAt','firstObservedAt','knownAt','observedAt','capturedAt','receivedAt','availableAt','retrievedAt','revisedAt','recordedAt'];
  return clocks.every(k=>x[k]==null||instant(x[k])>0&&instant(x[k])<=manifest.knownAt&&
   (x.recordedAt==null||instant(x[k])<=instant(x.recordedAt)));
 });
 if(!Number.isSafeInteger(manifest.knownAt)||manifest.knownAt<=0||manifest.knownAt>Date.now()||!validReceipt(manifest)||
    !Array.isArray(manifest.documents)||manifest.documents.length!==4)
  throw Error('交易披露归档身份无效');
 const readOriginal=(label)=>{
  if(typeof label!=='string'||!/^bse-seat-(?:detail(?:-page)?|222281|222301|222271)$/.test(label))throw Error('交易披露文件身份无效');
  const meta=readBoundedJsonEvidence(path.join(directory,'sources',label+'.meta.json'),policy).data;
  const compressed=require('./bounded-evidence-json').readBoundedEvidenceBytes(path.join(directory,'sources',label+'.raw.gz'),{...policy,maxBytes:1024*1024}).raw;
  const raw=require('node:zlib').gunzipSync(compressed,{maxOutputLength:1024*1024});
  if(meta.status!==200||meta.complete!==true||hash(raw)!==meta.sha256||raw.length!==meta.bytes||
     typeof meta.observedAt!=='string'||!validReceipt(meta))
   throw Error('交易披露原件损坏或时点异常');
  return {meta,raw};
 };
 const unitsPage=readOriginal('bse-seat-detail-page');
 const page=new TextDecoder('utf8',{fatal:true}).decode(unitsPage.raw);
 const detail=manifest.documents.find(doc=>doc?.label==='bse-seat-detail');
 if(!detail||unitsPage.meta.method!=='GET'||
    unitsPage.meta.url!=='https://www.bse.cn/disclosure/tradinginfodetail.html?id='+detail.id+'&gkxxlx=B'||
    unitsPage.meta.sha256!==manifest.unitsPageSha256||!page.includes('买入金额（元）')||!page.includes('卖出金额（元）')||!page.includes('成交金额（万元）'))
  throw Error('交易披露原始单位依据不符');
 const seats=[],refs=[],summaries=[],ids=new Set();
 for(const doc of manifest.documents){
  if(!doc||!Number.isSafeInteger(doc.id)||doc.id<=0||!validReceipt(doc)||
     doc.label!=='bse-seat-detail'&&doc.label!=='bse-seat-'+doc.id)throw Error('交易披露归档身份无效');
  if(ids.has(doc.id))throw Error('交易披露重复');
  ids.add(doc.id);
  const {meta,raw}=readOriginal(doc.label);
  if(meta.requestBody!=='id='+doc.id+'&flag=true&gkxxlx=B'||doc.sha256!==meta.sha256||meta.url!=='https://www.bse.cn/callAuctionController/info.do'||meta.method!=='POST')
   throw Error('交易披露来源身份不符');
  const match=/^\s*null\(([\s\S]*)\);?\s*$/.exec(new TextDecoder('utf8',{fatal:true}).decode(raw));
  if(!match)throw Error('交易披露包装无效');
  const record=JSON.parse(match[1]);
  if(record.length!==1||record[0].result!==true||record[0].data.length!==1)throw Error('交易披露范围异常');
  const r=record[0].data[0];
  if(r.id!==doc.id||r.zqdm!==doc.symbol||r.jyrq!==doc.day||r.jyrq!==manifest.day||!day(r.jyrq)||!/^92\d{4}$/.test(r.zqdm)||
     r.jyrq>aShareCalendarDate(manifest.knownAt)||!Array.isArray(r.inList)||!Array.isArray(r.outList)||
     r.inList.length!==5||r.outList.length!==5)throw Error('交易披露日期或席位数异常');
  // Verify the original page explicitly declares seat CNY and turnover 10k CNY.
  if(manifest.units!=='seat-CNY-turnover-10000-CNY')throw Error('交易披露金额单位未知');
  const make=(seat,side,index)=>{
   if(seat.pm!==index+1)throw Error('交易席位排序异常');
   const normalized=normalizeSeat({TRADE_DATE:r.jyrq,SECURITY_CODE:r.zqdm,SECURITY_NAME_ABBR:r.zqmc,
    OPERATEDEPT_NAME:seat.yybmc,BUY:seat.jgmrje,SELL:seat.jgmcje,EXPLANATION:r.plyy},r.jyrq);
   if(!normalized)throw Error('交易席位量额无效');
   seats.push({seat:normalized,receivedAt:manifest.knownAt,raw:{...seat,side,rawHash:meta.sha256}});
  };
  r.inList.forEach((s,i)=>make(s,'buy-top-five',i));
  r.outList.forEach((s,i)=>make(s,'sell-top-five',i));
  refs.push({symbol:r.zqdm,day:r.jyrq,url:meta.url,rawHash:meta.sha256});
  if(lhbNumber(r.gpjyje)===null||lhbNumber(r.gpjyje)<0)throw Error('交易披露成交金额无效');
  summaries.push({symbol:r.zqdm,day:r.jyrq,reason:r.plyy,
   turnoverAmountCNY:wanToYuan(r.gpjyje),sourceRef:meta.sha256});
 }
 // Even the reference list identifies the issuers. Before the whole
 // receipt is visible, no code, count, amount or document hash is usable.
 const base={asOf,knownAt:manifest.knownAt,source:'bse',allMarketNetInflow:null,supplierFundsEstimate:null,
  completeDailyDisclosures:false,...FLAGS};
 if(asOf<manifest.knownAt)return {...base,status:'not-known-at-cutoff',scope:'disclosed-seats-not-known',
  rows:[],summaries:[],refs:[],rawSeatRecords:null,generation:null};
 const projection=groupLhbSeats({seats,receivedAt:manifest.knownAt,source:'bse',tradeDate:manifest.day});
 return {...base,status:'observed-disclosed-seats',
  rows:[...projection.out].map(([symbol,row])=>({...row,symbol,selectedSeatNetCents:row.netBuy===null?null:row.depts.reduce((s,d)=>s+Math.round(d.buy*100)-Math.round(d.sell*100),0)})),
  summaries,refs,scope:'four-explicit-disclosures-top-five-seats',rawSeatRecords:seats.length,
  generation:digest([refs,manifest.knownAt])};
}
module.exports={readOfficialObservations,securityObservationAt,bseTradingDisclosures};
