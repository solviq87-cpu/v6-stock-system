'use strict';
const fs=require('node:fs'),path=require('node:path');
const console=require('./client-error-diagnostics').diagnosticConsole(globalThis.console);
function openNews({root,readJsonSafe}){
const DURABLE_DIR=path.join(root,'durable');
const S={sectors:[],sectorsInd:[],sectorsDay:'',sectorsAt:0,ztPool:[],ztBySector:{}};
function fundsObservationDay(at) {
  if (!Number.isSafeInteger(at) || at <= 0 || at > 8e15) return null;
  return new Date(at + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
function sectorOfStock(stock, evidence) {
  // mj·第〇层：全 A 官方行业表（东财 f100，线上 enrich 任务产出 stock_industry.json）——官方优先于一切猜测。
  try {
    const _ind = evidence?.groups ? evidence.industry : officialIndustry();
    if (_ind && stock.code && _ind[stock.code]) return _ind[stock.code];
  } catch (e) {}
  // 优先用涨停池的行业，否则查板块领涨股
  // ⚠️ 2026-10-02 修：原来是 `if (zt) return zt.sector` —— 涨停池里 sector 为空的票
  //    （同花顺兜底源没有行业字段，东财偶尔也会缺 hybk）会被判死在第一层直接返回空，
  //    后面三层（板块龙头 / 成分股反查 / 个股题材）根本没机会跑。
  const zt = evidence?.groups ? evidence.limits.get(stock.code) : S.ztPool.find(z => z.code === stock.code);
  if (zt && zt.sector) return zt.sector;
  const sec = evidence?.groups ? evidence.leaders.get(stock.code) : S.sectors.find(x => x.leaderCode === stock.code);
  if (sec) return sec.name;
  // 2026-09-30 补第三层：反查已缓存的板块成分股。
  // 前两层只有「涨停股」和「板块龙头」才命中，所以趋势池 41 只票清一色显示"未知"——
  // 面板上看着就像一堆没有归属的杂票。
  try {
    if (S.secStocks && S.secStocks.size) {
      const hits = [];
      for (const [nm, c] of S.secStocks) {
        if (c && Array.isArray(c.list) && c.list.some(x => x && x.code === stock.code)) hits.push(nm);
      }
      // ⛔ 2026-10-07 修：原来是"命中就 return"—— 取的是**缓存写入顺序**的第一个，
      //    而 Map 的迭代顺序跟板块强弱无关。一只票同属 3 个板块时，可能把最强的那个让给
      //    最先被缓存进来的冷门板块。改为按当日板块榜挑最强的，挑不出来才退回第一个。
      const top = pickTopSector(hits, evidence);
      if (top) return top;
      if (hits.length) return hits[0];
    }
  } catch {}
  // 2026-09-30 补第四层：个股题材归属缓存（stockBoards，东财个股所属板块）。
  // 前三层只覆盖「涨停股」「板块龙头」「已缓存板块成分股」—— 银行、石油、军工、地产这类
  // 没涨停也不是龙头的权重股，三层全落空 → 面板上一片"未知"。
  // 用户看到的就是「大单怎么全是冷门板块」，实际上多半是**没查出来**，不是真冷门。
  // 优先挑「当日板块榜里真实存在」的那个，其次挑第一个非地域板块。
  try {
    const bs = boardsOf(stock.code);
    if (bs && bs.length) {
      const rk = sectorRankMap();
      // ⛔ 2026-10-07 修：原来 `bs.find(b => rk.has(b.name))` 只判"在不在榜里"，
      //    命中多个时取的是 boardsOf 返回顺序的第一个，而不是**榜上最强**的那个。
      //    同一只票挂着第 3 名和第 28 名两个板块时，会被判成第 28 名那个。
      const inRank = bs.map(b => b && b.name).filter(n => n && rk.has(n));
      const known = pickTopSector(inRank, evidence) || inRank[0] || null;
      const good = bs.find(b => b.name && !GEO_BOARD_RE.test(b.name));
      const nm = known || (good && good.name) || null;
      if (nm) return nm;
    }
  } catch {}
  return '未知';
}
// 地域板块（山东板块/福建板块…）是"注册地"不是"题材"，不能拿来当板块归属
// ⚠️ 旧写法要求结尾必须是「板块」→ "长江三角"/"珠三角"/"京津冀" 这类不带后缀的地域板块
//    全部漏网（2026-10-01 实测主线第一名就是「长江三角:7」，用户点名吐槽过两次）。
//    改成「地域词根 + 可选地域后缀」整体全匹配。
const GEO_PREFIX = '(?:北京|上海|天津|重庆|广东|深圳|广州|江苏|浙江|山东|福建|四川|湖北|湖南|河南|河北|安徽|江西|陕西|山西|云南|贵州|广西|辽宁|吉林|黑龙江|甘肃|青海|宁夏|新疆|西藏|内蒙古|内蒙|海南|香港|澳门|台湾|黄河|长江|珠江|西部|中部|东部|东北|西南|华南|华东|华北|华中|京津冀|长三角|珠三角|粤港澳|成渝|雄安|北部湾|海西|关中|中原|环渤海)';
const GEO_SUFFIX = '(?:板块|三角|三角洲|经济区|城市群|地区|一体化|自贸|自贸区|湾区|新区|特区|开发|振兴|崛起|都市圈|国资)';
const GEO_BOARD_RE = new RegExp('^' + GEO_PREFIX + GEO_SUFFIX + '?$');
// ── 板块冷热（2026-09-30 新增）──────────────────────────────────────────────
// 用户原话：「大单流入…而且还是些冷门板块 你要注意分辨」—— 查实当时面板 12 只大单票全是
// 银行/石油/地产权重股（大盘股净占比天然高，与板块有没有行情无关）。
// 冷热两条硬证据（有一条算热）：① 板块内有涨停 ② 板块进当日资金流前 25。
// 冷门不删除、只标注+降权：一刀切过滤会在全是权重股的行情时让面板直接空掉。
let _secRankCache={t:0,until:0,map:new Map()};
function sectorRankMap(){
  const now=Date.now(),rows=S.sectors,day=String(S.sectorsDay||'').replace(/-/g,'');
  if(now>=_secRankCache.t&&now<_secRankCache.until&&_secRankCache.rows===rows&&
     _secRankCache.at===S.sectorsAt&&_secRankCache.day===day)return _secRankCache.map;
  const m=new Map(),byName=new Map(),byCode=new Map(),conflicts=new Set();
  let until=now+1000;
  try{
    if(day===fundsObservationDay(now)?.replace(/-/g,'')&&Array.isArray(rows)){
      const {fundsObservationView}=require('../core/quote-observation-view');
      for(const row of rows){
        if(typeof row?.name!=='string'||!row.name.trim())continue;
        const name=row.name,code=typeof row.code==='string'&&row.code.trim()?row.code:null,v=fundsObservationView(row,now);
        const validDate=[row.tradeDate,row.sourceTradeDate].every(d=>d==null||typeof d==='string'&&d.replace(/-/g,'')===day);
        const value=code&&validDate?v.analysisValue:null;
        const key=JSON.stringify([code,v.source,value,v.quoteAt,v.receivedAt,v.unit,v.mode]);
        const prior=byName.get(name);
        if(prior&&prior.key!==key)conflicts.add(name);
        if(!prior)byName.set(name,{name,key,value,at:v.quoteAt});
        if(code){const other=byCode.get(code);if(other&&other!==name){conflicts.add(name);conflicts.add(other);}byCode.set(code,name);}
      }
      [...byName.values()].filter(r=>r.value!==null&&!conflicts.has(r.name))
        .sort((x,y)=>y.value-x.value||x.name.localeCompare(y.name))
        .forEach((r,i)=>{m.set(r.name,i+1);until=Math.min(until,r.at+15001);});
    }
  }catch{m.clear();}
  _secRankCache={t:now,until,map:m,rows,at:S.sectorsAt,day};
  return m;
}
function pickTopSector(names, evidence) {
  if (!Array.isArray(names) || !names.length) return null;
  const rk = sectorRankMap();
  // ⛔ 排序口径要与「涨停池板块归类」那处（L6843 的 heatOf = 涨停家数×10 + 涨幅）保持一致：
  //    板块归属回答的是"这只票跟着哪条主线走"，主线由**板块内涨停家数**体现，所以以它为主序；
  //    资金净流入排名（sectorRankMap）只在涨停家数相同时做次序。
  //    ⛔ 不许反过来以资金排名为主 —— 那会把"资金大但没涨停"的宽基板块（大盘价值、央企…）
  //    挑成归属，正是用户吐槽的"怎么推的都是冷门板块"。
  let best = null, bz = -1, br = Infinity;
  for (const nm of names) {
    if (!nm) continue;
    const ztN = evidence?.groups ? (evidence.groups.get(nm) || 0) : (S.ztBySector && S.ztBySector[nm]) ? S.ztBySector[nm].length : 0;
    const r = rk.get(nm);
    const rr = (r == null ? Infinity : r);
    if (ztN > bz || (ztN === bz && rr < br)) { best = nm; bz = ztN; br = rr; }
  }
  // 一条证据都没有（既无涨停也无资金排名）→ 交回调用方退回"取第一个"，别硬挑
  if (bz <= 0 && br === Infinity) return null;
  return best;
}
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
  try{if(typeof sectorOfStock==='function'){const value=sectorOfStock(row);if(validSector(value)&&!sectors.has(value.trim())){sectors.add(value.trim());sectorBasis.push({value:value.trim(),kind:'current-local-classification',source:'server.js#sectorOfStock',asOf:null,evaluatedAt:now});}}}catch{}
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
// ---- 个股题材归属（涨停分类纠偏：光看东财 hybk 行业会把题材股错标，如合富中国→应归"海峡两岸"而非"医疗服务"）----
// 宽泛/技术性板块黑名单：这类板块几乎所有个股都命中，不能作为炒作题材归类依据
const BOARD_BLACKLIST = ['融资融券', '沪股通', '深股通', '标准普尔', 'MSCI', '富时罗素', '转融券', '转融资', '融资标的',
  '两网及退市', '注册制次新股', '次新股', '含可转债', 'AH股', 'AB股', '基金重仓', '社保重仓', 'QFII', '机构重仓', '信托重仓',
  '券商相关', '券商持股', '保险重仓', '低价股', '破净股', '预盈预增', '高送转', '上证180', '上证380', '深成500',
  '中证500', '沪深300', '央视50', '标普概念', '参股保险', '参股银行', '参股券商', '送转填权',
  // 状态类/行情特征类标签：描述个股当日状态而非可炒作题材（会把涨停股全吸到一个"板块"里）
  '热股', '东方财富', '同花顺', '昨日', '上周', '今日', '振幅', '活跃', '绩优', '大盘股', '小盘股', '中盘股',
  '停牌', '换手', '强股', '龙头股', '新高', '新低', '腰斩', '贴现', '竞价', '首板', '连板', '炸板', '最近',
  // 过宽的资质类概念/财务状态类标签：成分股过多或描述财务状态，不构成当日联动题材
  '专精特新', '茅指数', '宁组合', '高股息', '低市盈率', '低价小盘', '智能制造', '人工智能+',
  // 破发/扭亏/预增等"财务状态"标签 + 市值风格标签：不是可炒作主线，会把涨停股散到一堆无用分组
  '破增发', '破发股', '破净', '扭亏', '首亏', '预增', '预减', '减持股', '高质押', '题材股',
  // ⚠️ 2026-10-01 用户点名：「市场主线分析央国企改革常年霸榜」。
  //    它是"股东背景"不是"当日题材" —— 成分股上千只，任何一天都会有一堆票蹭上，
  //    于是天天排第一，把真正的行业主线挤到后面。地域板块同理（见 GEO_BOARD_RE）。
  '央国企改革', '国企改革', '中字头', '央企改革', '地方国资', '国资改革', '央企国资',
  '小盘成长', '小盘价值', '大盘成长', '大盘价值', '中盘股的', '成长风格', '价值风格', '消费风格',
  '成长100', '深成500', '上证50', '中证1000', '转债标的', 'AB股', '微盘股'];
// 正则级排除：中报/年报业绩标签、e.g. "2026中报扭亏"、"25年报预增"
const BOARD_BLACK_RE = /^(20\d{2}|[0-9]{2})(年中报|中报|年报|一季|半年|三季)/;
S.stockBoards = S.stockBoards || new Map();
function boardsOf(code) {
  const c = S.stockBoards.get(code);
  if (!c || !c.boards) return null;
  // ⚠️ 地域板块必须在这里就滤掉（2026-10-01 用户点名：「主线分析不应该是行业板块吗，
  //    怎么还有地域」）。GEO_BOARD_RE 以前只用在 sectorOfStock 里，boardsOf 没用它，
  //    于是「浙江板块(BK0172)」「上海板块」「江苏板块」照样能当 z.sector 进主线聚合 ——
  //    注册地不是题材，一群不同行业的票被凑成"同一条主线"，主线分析就是这么失真的。
  const arr = c.boards.filter(b => b.name && b.name.length >= 2 &&
    !BOARD_BLACKLIST.some(k => b.name.includes(k)) && !BOARD_BLACK_RE.test(b.name) &&
    !GEO_BOARD_RE.test(b.name));
  return arr.length ? arr : null;
}

return {reviewRecommendationNews,newsRiskSnapshotView};
}
module.exports={openNews};
