'use strict';
const fs=require('node:fs'),path=require('node:path');
const console=require('./client-error-diagnostics').diagnosticConsole(globalThis.console);
function openNews({root,readJsonSafe}){
const DURABLE_DIR=path.join(root,'durable');
const S={sectors:[],sectorsInd:[],sectorsDay:'',sectorsAt:0,ztPool:[],ztBySector:{}};
const {sectorOfStock}=require('../selection/auction-common');
const INDUSTRY_FILE = path.join(root, 'stock_industry.json');
let _indCache = { t: 0, map: null };
function officialIndustry() {
  const now = Date.now();
  if (_indCache.map && now - _indCache.t < 3600e3) return _indCache.map;
  try {
    const j = readJsonSafe(INDUSTRY_FILE, '官方行业表');
    _indCache = { t: now, map: (j && typeof j.map === 'object' && j.map) || null };
  } catch (e) { _indCache = { t: now, map: null }; }
  return _indCache.map;
}
// ---------------- 4.6 消息面：利空雷达 + 利好消息近3日归档（东财7×24 · 关键词分类 · stockList代码联动） ----------------
const NEWS_FILE = path.join(root, 'news.json');
const NEWS_EVIDENCE_ROOT=process.env.V6_NEWS_EVIDENCE_DIR||path.join(root,'data','news-evidence');
const newsRetrievalCoverage=require('../core/news-retrieval-coverage').createTracker({now:()=>Date.now()});
// Revocation is checked against the current immutable chain, including CLI
// imports made after this server started. A damaged archive is unknown.
let newsEvidenceCache={stamp:null,inventory:null,files:new Map(),latest:new Map(),issuerLatest:new Map(),issuerByCode:new Map(),assessments:new Map(),withdrawn:new Set(),unknown:false,chainVerifiedAt:null,metadataCheckedAt:null};
let newsRecommendationCache={latest:null,sectorKey:null,rows:[]};
const NEWS_EVIDENCE_METADATA_INTERVAL_MS=1000,NEWS_EVIDENCE_MAX_FILES=10000;
function newsEvidenceFileStamp(file){
  const s=fs.lstatSync(file,{bigint:true});
  if(!s.isFile()||s.isSymbolicLink()||(s.mode&0o077n)!==0n||s.size<2n||s.size>131072n)throw Error('INVALID_PRIVATE_NEWS_FILE');
  return [s.dev,s.ino,s.size,s.mode,s.mtimeNs,s.ctimeNs,s.nlink].join(':');
}
function newsEvidenceCurrent(eventId=null,source='eastmoney-fast-news',retryIntake=false){
  if(newsEvidenceCache.invalidTip||!retryIntake&&S.news.evidenceIntake?.status==='unknown')return {...newsEvidenceCache,unknown:true,historyGap:false};
  const now=Date.now();let stamp=null;
  try{
    const journal=require('../core/news-evidence-journal');
    if(fs.existsSync(NEWS_EVIDENCE_ROOT)){
      const dir=fs.lstatSync(NEWS_EVIDENCE_ROOT,{bigint:true});
      if(!dir.isDirectory()||dir.isSymbolicLink()||(dir.mode&0o077n)!==0n)throw Error('INVALID_PRIVATE_NEWS_DIRECTORY');
      stamp=[dir.dev,dir.ino,dir.mode,dir.mtimeNs,dir.ctimeNs].join(':');
    }else stamp='missing';
    let changed=stamp!==newsEvidenceCache.stamp;
    // Check the version actually being consumed on every use. The rest of the
    // bounded archive gets a metadata scan at most once per second.
    const referenced=eventId===null?null:(source==='cninfo-operator-pdf'?newsEvidenceCache.issuerLatest:newsEvidenceCache.latest).get(eventId);
    if(!changed&&(!newsEvidenceCache.unknown||newsEvidenceCache.historyGap)&&referenced){
      const name=String(referenced.sequence).padStart(6,'0')+'.json';
      changed=newsEvidenceFileStamp(NEWS_EVIDENCE_ROOT+'/'+name)!==newsEvidenceCache.files.get(name);
    }
    if(changed||newsEvidenceCache.metadataCheckedAt===null||now-newsEvidenceCache.metadataCheckedAt>=NEWS_EVIDENCE_METADATA_INTERVAL_MS){
      const files=new Map();
      if(stamp!=='missing'){
        const names=fs.readdirSync(NEWS_EVIDENCE_ROOT).filter(n=>!/^\.stage-[a-f0-9]{24}$/.test(n)).sort();
        if(names.length>NEWS_EVIDENCE_MAX_FILES||names.some(n=>!/^\d{6}\.json$/.test(n)))throw Error('INVALID_NEWS_ARCHIVE_INVENTORY');
        for(const name of names)files.set(name,newsEvidenceFileStamp(NEWS_EVIDENCE_ROOT+'/'+name));
      }
      const inventory=JSON.stringify([...files]);
      if(changed||newsEvidenceCache.unknown||inventory!==newsEvidenceCache.inventory){
        const rows=journal.readJournal(NEWS_EVIDENCE_ROOT),latest=new Map(),issuerLatest=new Map(),issuerByCode=new Map();
        for(const e of rows){
          if(e.evidence.source==='eastmoney-fast-news')latest.set(e.evidence.eventId,e);
          else if(e.evidence.source==='cninfo-operator-pdf')issuerLatest.set(e.evidence.eventId,e);
        }
        // A valid shorter journal or a different chain cannot clear known risk.
        // Keep only unchanged, still-present negatives from the last complete read.
        const {tip,priorTip,known=newsEvidenceCache.latest}=newsEvidenceCache;
        if(tip&&rows[tip.sequence-1]?.eventHash!==tip.eventHash||
           priorTip&&rows[priorTip.sequence-1]?.eventHash!==priorTip.eventHash){
          for(const [id,current] of latest)if(known.get(id)?.eventHash!==current.eventHash)latest.delete(id);
          return newsEvidenceCache={...newsEvidenceCache,stamp,inventory,files,known,latest,unknown:true,historyGap:true,metadataCheckedAt:now};
        }
        // Keep issuer-document versions separate from provider-news IDs. Index
        // only the current original archive rows, never a replaced/retracted body.
        for(const e of issuerLatest.values())if(e.evidence.kind==='original'&&e.evidence.bodyScope==='pdf-text-layer'&&e.evidence.securities.length===1){
          const code=e.evidence.securities[0],docs=issuerByCode.get(code)||[];
          docs.push(e);issuerByCode.set(code,docs);
        }
        const last=rows.at(-1);
        newsEvidenceCache={stamp,inventory,files,latest,issuerLatest,issuerByCode,tip:last&&{sequence:last.sequence,eventHash:last.eventHash},
          assessments:new Map(),unknown:false,chainVerifiedAt:now,metadataCheckedAt:now,
          withdrawn:new Set([...latest].filter(([,e])=>e.evidence.kind==='retracted').map(([id])=>id))};
      }else newsEvidenceCache={...newsEvidenceCache,files,metadataCheckedAt:now};
    }
  }catch{newsEvidenceCache={...newsEvidenceCache,stamp,unknown:true,historyGap:false,metadataCheckedAt:now};}
  return newsEvidenceCache;
}
// A recommendation is held when its news snapshot is unavailable; a successful
// empty source poll is different from an uninitialised/missing archive. This is
// a local keyword risk check, not a certification of every market news source.
function newsRiskSnapshotView(now=Date.now()){
  const value=S.news&&S.news.riskSnapshot;
  let available=!!value&&value.status==='available'&&value.source==='eastmoney-fast-news'&&value.columnsComplete===true&&
    Number.isSafeInteger(value.checkedAt)&&value.checkedAt>0&&value.checkedAt<=now&&now-value.checkedAt<=300000;
  try{if(newsEvidenceCurrent().unknown)available=false;}catch{available=false;}
  return {schemaVersion:1,status:available?'available':'unknown',source:'eastmoney-fast-news',
    checkedAt:Number.isSafeInteger(value?.checkedAt)?value.checkedAt:null,
    validUntil:Number.isSafeInteger(value?.checkedAt)?value.checkedAt+300000:null,
    columnsComplete:value?.columnsComplete===true,decisionScope:'direct-security-and-explicit-sector',
    sourceCoverage:'two-configured-news-columns-only',verified:false};
}
function explicitNewsSectorMatch(text,name){
  if(typeof text!=='string'||typeof name!=='string'||name.length<2)return false;
  // Company names and longer industries are not whole-sector evidence:
  // “招商银行” is not “银行板块”, and “电力设备” is not “电力行业”.
  if(['板块','行业','产业','概念','领域'].some(suffix=>text.includes(name+suffix)))return true;
  return /(?:板块|行业|产业|领域|概念)$/.test(name)&&text.includes(name);
}
function reviewRecommendationNews(row,now=Date.now(),retry=0){
  const unknown=reason=>({schemaVersion:1,code:/^\d{6}$/.test(String(row&&row.code||''))?String(row.code):null,status:'unknown',canRecommend:false,reason,matches:[],scope:'direct-security-and-explicit-sector',verified:false});
  if(!Number.isSafeInteger(now)||now<=0||now>8e15||!row||!/^\d{6}$/.test(String(row.code||'')))return unknown('NEWS_REVIEW_INPUT_INVALID');
  const coverage=S.news&&S.news.riskSnapshot;
  const coverageAvailable=!!coverage&&coverage.status==='available'&&coverage.columnsComplete===true&&coverage.source==='eastmoney-fast-news'&&
    Number.isSafeInteger(coverage.checkedAt)&&coverage.checkedAt>0&&coverage.checkedAt<=now&&now-coverage.checkedAt<=300000;
  if(!coverageAvailable&&row.newsCoverageRequired!==false)return unknown('NEWS_SNAPSHOT_UNAVAILABLE_OR_STALE');
  let state;try{state=newsEvidenceCurrent();}catch{return unknown('NEWS_EVIDENCE_UNAVAILABLE');}
  if(!state||state.unknown||!(state.latest instanceof Map))return unknown('NEWS_EVIDENCE_UNAVAILABLE');
  const validSector=value=>typeof value==='string'&&value.trim().length>=2&&value.trim().length<=80&&!['未知','其他','行业待核实','全A','全市场','个股','A股','-','—'].includes(value.trim());
  const sectors=new Set([row.sector,row.industry,...(Array.isArray(row.sectors)?row.sectors:[])].filter(validSector).map(x=>x.trim()));
  const sectorBasis=[...sectors].map(value=>({value,kind:'candidate-explicit-classification',source:typeof row.sectorSource==='string'?row.sectorSource:null,asOf:Number.isSafeInteger(row.sectorAsOf)?row.sectorAsOf:null,evaluatedAt:now}));
  // Use only the existing explicit classification, never a sector guessed from
  // the headline or every member of an unrelated broad market category.
  try{if(typeof sectorOfStock==='function'){const value=sectorOfStock(row,{...S,industry:officialIndustry()},now);if(validSector(value)&&!sectors.has(value.trim())){sectors.add(value.trim());sectorBasis.push({value:value.trim(),kind:'current-local-classification',source:'server.js#sectorOfStock',asOf:null,evaluatedAt:now});}}}catch{}
  const sectorKey='explicit-candidate-classification';
  if(newsRecommendationCache.latest!==state.latest||newsRecommendationCache.sectorKey!==sectorKey){
    const rows=[];
    for(const [id,current]of state.latest){
      const evidence=current&&current.evidence;
      if(!evidence||evidence.kind==='retracted')continue;
      const text=String(evidence.title||'')+String(evidence.body||'');
      rows.push({id,current,codes:Array.isArray(evidence.securities)?evidence.securities.filter(code=>/^\d{6}$/.test(code)):[],
        text,negative:newsIsBad(evidence.title||'',String(evidence.body||''))});
    }
    newsRecommendationCache={latest:state.latest,sectorKey,rows};
  }
  const code=String(row.code),matches=[];
  const firstDate=new Date(now+28800000-2*86400000).toISOString().slice(0,10);
  for(const item of newsRecommendationCache.rows){
    const direct=item.codes.includes(code),via=[...sectors].filter(name=>explicitNewsSectorMatch(item.text,name));
    if(!direct&&!via.length)continue;
    let checked;try{checked=newsEvidenceCurrent(item.id);}catch{return unknown('NEWS_EVIDENCE_UNAVAILABLE');}
    if(!checked||checked.unknown)return unknown('NEWS_EVIDENCE_UNAVAILABLE');
    if(checked.latest!==state.latest)return retry<1?reviewRecommendationNews(row,now,retry+1):unknown('NEWS_CHANGED_DURING_REVIEW');
    const evidence=item.current.evidence,at=evidence.publishedAt,received=evidence.receivedAt,recorded=item.current.recordedAt;
    if(!Number.isSafeInteger(at)||at<=0||at>now||!Number.isSafeInteger(received)||received<at||received>now||
      !Number.isSafeInteger(recorded)||recorded<received||recorded>now)return unknown(item.negative?'NEGATIVE_NEWS_TIME_UNKNOWN':'NEWS_EVENT_TIME_UNKNOWN');
    if(!item.negative||new Date(at+28800000).toISOString().slice(0,10)<firstDate)continue;
    matches.push({eventId:item.id,eventHash:item.current.eventHash,source:evidence.source,publishedAt:at,receivedAt:received,knownAt:recorded,
      association:direct?'direct-security':'explicit-sector',sectors:via,sectorBasis:sectorBasis.filter(item=>via.includes(item.value))});
  }
  // Unbound legacy negatives are not confirmed facts, but must not be silently
  // interpreted as a clean risk check. Superseded/retracted IDs are governed by
  // the current chain above, not by this stale cache.
  for(const item of (Array.isArray(S.news.badAll)?S.news.badAll:[])){
    if(state.latest.has(String(item&&item.id||'')))continue;
    if((Array.isArray(item?.codes)&&item.codes.includes(code))||(Array.isArray(item?.sectors)&&item.sectors.some(name=>sectors.has(name))))return unknown('UNBOUND_NEGATIVE_NEWS');
  }
  // L16: consume the same private, integrity-checked PDF archive in the
  // original per-security risk review. Literal clues are context-review
  // evidence, not confirmed negative news, a trade veto or new authority.
  const issuerDisclosureReview={status:'unavailable',documentCount:0,documents:[],limited:false,complete:false,riskConfirmed:false,canTrade:false,canNotify:false,
    scope:'direct-security-current-original-disclosure-three-calendar-days'};
  if(state.issuerByCode instanceof Map){
    const docs=(state.issuerByCode.get(code)||[]).filter(e=>e.evidence.attachment?.publicationDate>=firstDate);
    issuerDisclosureReview.documentCount=docs.length;
    issuerDisclosureReview.limited=docs.length>20;
    let unavailable=false;
    for(const current of docs.slice(-20)){
      const evidence=current.evidence;
      if(current.recordedAt>now||evidence.receivedAt>now){unavailable=true;continue;}
      let checked;try{checked=newsEvidenceCurrent(evidence.eventId,'cninfo-operator-pdf');}catch{return unknown('NEWS_EVIDENCE_UNAVAILABLE');}
      if(!checked||checked.unknown)return unknown('NEWS_EVIDENCE_UNAVAILABLE');
      if(checked.latest!==state.latest||checked.issuerLatest!==state.issuerLatest)
        return retry<1?reviewRecommendationNews(row,now,retry+1):unknown('NEWS_CHANGED_DURING_REVIEW');
      const review=require('../strategy/issuer-event-linkage').reviewArchivedIssuerBody({...current,current:true,associated:true});
      if(review.status==='unavailable'){unavailable=true;continue;}
      if(review.limited)issuerDisclosureReview.limited=true;
      // The risk endpoint exposes references and page coordinates, not private
      // document excerpts or permission references.
      issuerDisclosureReview.documents.push({eventHash:review.eventHash,sourceRevisionId:review.sourceRevisionId,bodyHash:review.bodyHash,
        knownAt:review.knownAt,publicationDate:review.publicationDate,publicationTime:review.publishedAt,
        status:review.status,events:review.events.map(({eventTypes,page,pageTextHash,start,end,occurrence})=>({eventTypes,page,pageTextHash,start,end,occurrence,riskConfirmed:false}))});
    }
    issuerDisclosureReview.status=issuerDisclosureReview.documents.some(d=>d.events.length)?'context-review-required':
      unavailable?'unavailable':issuerDisclosureReview.limited?'limited':docs.length?'no-literal-clue-found':'not-observed';
  }
  return {schemaVersion:1,code,status:matches.length?'blocked':coverageAvailable?'available':'unknown',canRecommend:matches.length===0,
    reason:matches.length?'CURRENT_NEGATIVE_NEWS':coverageAvailable?'NO_CURRENT_NEGATIVE_NEWS':'TECHNICAL_OBSERVATION_NEWS_COVERAGE_UNAVAILABLE',matches,issuerDisclosureReview,checkedAt:now,
    coverageStatus:coverageAvailable?'available':'unknown',coverageRequired:row.newsCoverageRequired!==false,
    snapshotCheckedAt:coverage?.checkedAt??null,sectorAssociation:{status:sectors.size?'available-unverified':'unknown',values:[...sectors],basis:sectorBasis},scope:'direct-security-and-explicit-sector',verified:false};
}
// This local rollback check can only hold a decision. It never replaces the
// original journal or travels with the cross-host news.json projection.
const NEWS_TIP_FILE=path.join(DURABLE_DIR,'news-journal-tip.json');
let savedNewsTip,pendingNewsTip;
function checkedNewsTip(tip){
  if(!Number.isSafeInteger(tip?.sequence)||tip.sequence<1||tip.sequence>NEWS_EVIDENCE_MAX_FILES||
     typeof tip.eventHash!=='string'||!/^[a-f0-9]{64}$/.test(tip.eventHash))throw Error();
  return {sequence:tip.sequence,eventHash:tip.eventHash};
}
try{
  if(!fs.lstatSync(DURABLE_DIR).isDirectory())throw Error();
  const file=fs.lstatSync(NEWS_TIP_FILE);
  if(!file.isFile()||file.nlink!==1||file.size>256)throw Error();
  newsEvidenceCache.tip=savedNewsTip=checkedNewsTip(JSON.parse(fs.readFileSync(NEWS_TIP_FILE,'utf8')));
}catch(error){
  if(error.code!=='ENOENT'){
    newsEvidenceCache.invalidTip=true;
    console.error('[news] 本地日志末端记录异常，请核对私有备份后重启');
  }
}
S.news = { time: null, bad: [], good: [], badAll: [], goodAll: [], neutralAll: [], badCodes: new Set(), goodCodes: new Set(), badSectors: new Set(), goodPushed: new Set(), baseline: false, holidayBuf: [] };
try { // 3日归档落盘：重启不丢历史
  const nj = JSON.parse(fs.readFileSync(NEWS_FILE, 'utf8'));
  // A failed local tip write may be retried from this device's last projection.
  // A newer pending tip must not hide a different, previously saved prefix.
  if(Object.hasOwn(nj,'pendingLocalJournalTip')){
    try{
      const tip=checkedNewsTip(nj.pendingLocalJournalTip);
      if(tip.sequence===savedNewsTip?.sequence&&tip.eventHash!==savedNewsTip.eventHash)throw Error();
      if(!savedNewsTip||tip.sequence>savedNewsTip.sequence){
        newsEvidenceCache.priorTip=savedNewsTip;
        newsEvidenceCache.tip=pendingNewsTip=tip;
      }
    }catch{
      newsEvidenceCache.invalidTip=true;
      console.error('[news] 本机待补末端异常，请核对私有备份后重启');
    }
  }
  newsRetrievalCoverage.restore(nj.retrievalCoverageSnapshot);
  if (Array.isArray(nj.badAll)) S.news.badAll = nj.badAll;
  if (Array.isArray(nj.goodAll)) S.news.goodAll = nj.goodAll;
  if (Array.isArray(nj.neutralAll)) S.news.neutralAll = nj.neutralAll;
  if (nj.goodPushed) S.news.goodPushed = new Set(nj.goodPushed);
  if (nj.goodPushed && nj.goodPushed.length) S.news.baseline = true;
  if (Array.isArray(nj.holidayBuf)) S.news.holidayBuf = nj.holidayBuf; // 假期新闻缓冲：重启不丢整个假期的累积
} catch {}
// 复盘持久化：重启立即显示上次复盘，打开页面15秒内就有内容
try { // 板块快照持久化：重启/夜间限流后板块栏与补涨龙仍有数据可用
  // ⚠️ 2026-09-29 教训：以前持久化的是 all.slice(0,120)（按主力净流入排序的头部），
  //    于是每次重启 S.sectors 只剩 120 条行业板块，**概念板块几乎全丢** ——
  //    实测 2026-09-28 涨停池涉及的「通用设备/软件开发/化学制药」等全部查不到，
  //    补涨龙（唯一专门在热点板块里找还没涨的票的模块）因此整天输出 0 条，
  //    这正是"今天涨停的你没有在涨停前就发现"的直接原因之一。
  //    现在改为全量持久化（行业+概念，去掉 120 条上限）。
  // ⛔ if 轮：落盘格式升级为 {at, day, rows, ind}（旧格式是裸数组，仍兼容）——
  //    行业板块与拉取时刻一并持久化，重启后「全市场主力流向」仍讲得出是哪一天的资金。
  const sj = JSON.parse(fs.readFileSync(path.join(root, 'sectors.json'), 'utf8'));
  const _rows = Array.isArray(sj) ? sj : (sj && Array.isArray(sj.rows) ? sj.rows : null);
  if (_rows && _rows.length) {
    S.sectors = _rows;
    const _ind = !Array.isArray(sj) && sj && Array.isArray(sj.ind) ? sj.ind : null;
    if (_ind && _ind.length && sj.at) { S.sectorsInd = _ind; S.sectorsAt = sj.at; S.sectorsDay = sj.day || ''; }
  }
} catch {}
try { // 个股题材归属（涨停分类纠偏用，个股概念变动慢，长期缓存）
  const sb = JSON.parse(fs.readFileSync(path.join(root, 'stockBoards.json'), 'utf8'));
  if (Array.isArray(sb)) {
    S.stockBoards = new Map(sb);
  }
} catch {}
// One classifier for intake, archive repair, display and decision gates.
function newsIsBad(title, summary) {
  return require('../core/news-sentiment').assessNews(title || '', summary || '').type === 'bad';
}
S.stockBoards = S.stockBoards || new Map();

return {reviewRecommendationNews,newsRiskSnapshotView};
}
module.exports={openNews};
