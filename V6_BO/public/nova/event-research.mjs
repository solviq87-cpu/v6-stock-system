// Bounded original-text clues only. No security-master or trading qualification.
export function projectSecurityIdentity(e,{active=true,inactiveReasons=[]}={}){
  const flags={sourceVerified:false,canQualify:false,canTrade:false,canTrain:false,canNotify:false};
  const labels={'ordinary-a-share':'普通股A股','preferred-share':'优先股',etf:'ETF基金','convertible-bond':'可转换债券'};
  const reasonLabels={superseded:'该截点已被后续版本替代','association-removed':'本次查询的证券关联已移除',retracted:'来源已撤稿','incomplete-chain':'本页修订链不完整，待核对','unknown-revision-time':'原件修订时间未知',unconfirmed:'使用条件未确认，待核对'};
  const codes=active?[]:[...new Set((Array.isArray(inactiveReasons)?inactiveReasons.slice(0,8):[]).filter(c=>typeof c==='string'&&Object.hasOwn(reasonLabels,c)))];
  if(!active&&!codes.length)codes.push('unconfirmed');
  const reasons=codes.map(code=>({code,label:reasonLabels[code]}));
  const unknown=()=>({status:'unknown',rows:[],note:'原文范围或证券关联无效',...flags});
  if(!e||typeof e.body!=='string'||e.body.length>50000||!Array.isArray(e.securities)||e.securities.length>100||
    Array.from(e.securities,(c,i)=>!Object.hasOwn(e.securities,i)||typeof c!=='string'||!/^\d{6}$/.test(c)).some(Boolean)||new Set(e.securities).size!==e.securities.length)return unknown();
  if(e.title!=null&&(typeof e.title!=='string'||e.title.length>1000))return unknown();
  const body=e.body,title=typeof e.title==='string'?e.title:'',claims=new Map();
  const add=(symbol,type,quote)=>{
    if(!e.securities.includes(symbol))return;
    if(!claims.has(symbol))claims.set(symbol,[]);
    claims.get(symbol).push({type,quote:quote.trim().slice(0,240)});
  };
  // A type on one row cannot be assigned to other codes in the same document.
  if(/股票种类[ \t]+股票上市交易所[^\n]{0,200}股票代码/.test(body)){
    for(const match of body.matchAll(/^(普通股[ \t]*A[ \t]*股|优先股)[ \t]{2,}[^\n]{0,180}?[ \t]{2,}(\d{6})(?:[ \t]{2,}|$)/gm)){
      const end=body.indexOf('\n',match.index),line=body.slice(match.index,end<0?body.length:end);
      const codes=[...line.matchAll(/(?:^|\D)(\d{6})(?!\d)/g)].map(m=>m[1]);
      if(codes.length===1)add(match[2],match[1].startsWith('普通股')?'ordinary-a-share':'preferred-share',line);
    }
  }
  for(const match of body.matchAll(/^[ \t]*(优先股代码|转债代码|可转换公司债券代码)[：:][ \t]*([^\n]{1,100}(?:\n[ \t]*\d{6}[ \t]*){0,3})/gm)){
    const value=match[2].split(/(?:优先股简称|转债简称|证券简称|公告编号)[：:]/,1)[0];
    const tokens=value.trim().split(/[\s、,，;；]+/);
    if(tokens.length&&tokens.length<=10&&tokens.every(c=>/^\d{6}$/.test(c)))
      for(const code of tokens)add(code,match[1]==='优先股代码'?'preferred-share':'convertible-bond',match[0]);
  }
  const fundDocument=/交易型开放式指数证券投资基金/.test(title.replace(/\s/g,''))&&
    /交易型开放式指数证券投资基金/.test(body.slice(0,2000).replace(/\s/g,''));
  const funds=[...new Set([...body.matchAll(/基金(?:主)?代码[：:]?[ \t]*(\d{6})(?!\d)/g)].map(m=>m[1]))];
  if(fundDocument&&funds.length===1)add(funds[0],'etf',title+'\n'+body.match(/[^\n]*基金(?:主)?代码[^\n]*/)?.[0]);
  const ambiguousFund=fundDocument&&funds.length>1;
  const review=/传闻|谣言|澄清|否认|撤回|更正/.test(title);
  const rows=e.securities.map(symbol=>{
    const found=claims.get(symbol)||[],types=[...new Set(found.map(x=>x.type))];
    const conflict=types.length>1||ambiguousFund&&funds.includes(symbol);
    const type=types.length===1&&!conflict?types[0]:null;
    return {symbol,type,typeConflict:conflict,label:conflict?'类型冲突，待核对':type?labels[type]:'未从该文档绑定类型',
      status:!active?'inactive':conflict?'conflict':review?'manual-review':type?'source-claim':'unknown',
      quotes:[...new Set(found.map(x=>x.quote))].slice(0,3)};
  });
  return {status:!active?'inactive':rows.some(x=>x.type)?'source-mentions':'unknown',rows,inactiveReasons:reasons,
    note:'仅该版本的原文类型字样；未核实交易所、板块、生效区间或交易资格。摘要/节选须核对完整原文。',...flags};
}

function sourceCalendarDay(year,month,day){
  const value=year+'-'+month.padStart(2,'0')+'-'+day.padStart(2,'0');
  return Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value?value:null;
}
const hasReportedShareExecution=text=>/已(?:累计)?(?:回购|增持|减持|解禁)|已通过(?:集中竞价|大宗交易|协议转让)(?:交易)?方式(?:累计)?(?:回购|增持|减持)/.test(text);

// A calendar of source statements, not an index master or a fund-flow estimate.
// Keep this inside the existing offline module: evidence reads need no new asset or service.
function projectIndexAdjustment(e,asOf,inactiveReasons){
  if(typeof e.body!=='string'||e.body.length>50000||typeof e.title!=='string'||e.title.length>1000)return null;
  const text=e.title+'\n'+e.body;
  if(!/指数[^\n。]{0,20}(?:样本|成分)[^\n。]{0,12}调整/.test(text))return null;
  const date=sourceCalendarDay;
  const dates=[...e.body.matchAll(/(?:于|自)\s*(\d{4})年(\d{1,2})月(\d{1,2})日\s*(收市后|起)?\s*(?:生效|实施)/g)]
    .map(m=>({date:date(m[1],m[2],m[3]),phase:m[4]==='收市后'?'after-close':'date-only',quote:m[0]}));
  const unique=new Set(dates.map(x=>x.date+'|'+x.phase));
  const declared=dates.length&&dates.every(x=>x.date)&&unique.size===1?dates[0]:null;
  const announced=[...e.body.matchAll(/公告日期[：:]\s*(\d{4})年(\d{1,2})月(\d{1,2})日/g)].map(m=>date(m[1],m[2],m[3]));
  const announcementDate=announced.length&&announced.every(Boolean)&&new Set(announced).size===1?announced[0]:null;
  // A retained date can be superseded by postponement without a replacement date.
  const review=/澄清|否认|不属实|取消|延期|暂停|撤销|撤回|推迟|延后|顺延|暂缓|择期(?:实施|生效|调整)|另行通知|不再(?:实施|生效|执行|调整)|暂不(?:实施|生效|执行|调整)/.test(text);
  const day=new Date(asOf+8*3600000).toISOString().slice(0,10);
  // A declared announcement date is not a receipt, but an impossible or
  // contradictory chronology must never be treated as a routine event.
  const chronologyConflict=announced.length>0&&(!announcementDate||announcementDate>day||
    declared&&declared.date<announcementDate);
  const status=inactiveReasons.length?'inactive':review||chronologyConflict?'manual-review':!declared?'unknown-date':
    declared.date>day?'future-date':declared.date===day?'date-reached-unverified':'date-passed-unverified';
  const lines=e.body.split(/\r?\n/),headings=[];
  for(let i=0;i<lines.length;i++){
    const m=lines[i].trim().match(/^([\p{Script=Han}A-Za-z0-9 \t]{1,50}指数)\s*(?:样本|成分)调整名单[：:]$/u);
    if(m)headings.push({indexName:m[1].replace(/\s/g,''),line:i});
  }
  const tables=[];
  // Unsupported layouts remain raw evidence. Never guess direction or propagate a table.
  for(let h=0;h<Math.min(headings.length,20);h++){
    const heading=headings[h],block=lines.slice(heading.line+1,headings[h+1]?.line??lines.length).map(s=>s.trim()).filter(Boolean);
    const removals=[],additions=[],seen=new Set();
    let valid=headings.filter(x=>x.indexName===heading.indexName).length===1&&
      block[0]?.replace(/\s/g,'')==='调出名单调入名单'&&block[1]?.replace(/\s/g,'')==='证券代码证券名称证券代码证券名称'&&
      block.length>=3&&block.length<=102&&Array.isArray(e.securities)&&e.securities.length<=100;
    for(const line of valid?block.slice(2):[]){
      const cells=line.split(/\s{2,}|\t+/);
      if(cells.length!==4||![cells[0],cells[2]].every(c=>/^\d{6}$/.test(c)&&e.securities.includes(c)&&!seen.has(c))||
        cells[0]===cells[2]||![cells[1],cells[3]].every(n=>/^[\p{Script=Han}A-Za-z0-9*（）()·\-]{1,40}$/u.test(n))){valid=false;break;}
      seen.add(cells[0]);seen.add(cells[2]);
      removals.push({symbol:cells[0],name:cells[1]});additions.push({symbol:cells[2],name:cells[3]});
    }
    tables.push({indexName:heading.indexName,status:valid?'source-excerpt':'unknown',
      removals:valid?removals:[],additions:valid?additions:[],fullListVerified:false});
  }
  return {status,announcementDate,plannedDate:declared?.date??null,phase:declared?.phase??null,quote:declared?.quote??null,
    effectiveAt:null,tables,inactiveReasons:[...inactiveReasons],implementationConfirmed:false,actualFlow:null,weights:null,trackingAssets:null,
    note:'仅本页已归档材料中的调样计划与名单节选；日期到达不代表实施完成。权重、跟踪规模、实际配置和成交未知。',
    sourceVerified:false,canQualify:false,canTrade:false,canTrain:false,canNotify:false};
}

// Keep financial statements in their declared basis. Never sum cumulative disclosures,
// infer an execution from a plan, or write issuer disclosures into an account ledger.
function projectCapitalActivity(e,asOf,inactiveReasons){
  if(typeof e.body!=='string'||e.body.length>50000||typeof e.title!=='string'||e.title.length>1000)return null;
  const text=e.title+'\n'+e.body;
  const moneyMarket=/逆回购|正回购|债券回购|质押式回购|回购利率/.test(text);
  const shareBuyback=/股份回购|股票回购|回购(?:公司|本公司)?(?:股份|股票|A股|B股)/.test(text);
  const actions=[['buyback',/回购/],['increase',/增持/],['disposal',/减持/],['unlock',/解禁/]]
    .filter(([action,re])=>re.test(text)&&(action!=='buyback'||!moneyMarket||shareBuyback));
  if(!actions.length)return null;
  const flags={independentlyVerified:false,canQualify:false,canTrade:false,canTrain:false,canNotify:false};
  const symbols=Array.isArray(e.securities)?e.securities:[];
  const codes=[...new Set([...e.body.matchAll(/证券代码[：:][ \t]*(\d{6})(?!\d)/g)].map(m=>m[1]))];
  const bound=symbols.length===1&&/^\d{6}$/.test(symbols[0])&&codes.length===1&&codes[0]===symbols[0]&&actions.length===1;
  const declaredDates=[...e.body.matchAll(/截至\s*(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/g)].map(m=>sourceCalendarDay(m[1],m[2],m[3]));
  const today=new Date(asOf+8*3600000).toISOString().slice(0,10);
  const badDates=declaredDates.some(d=>!d||d>today)||new Set(declaredDates).size>1;
  const reportedThrough=declaredDates.length&&!badDates?declaredDates[0]:null;
  // A document's declared day is neither publication time nor receipt time.
  const documentDays=[...e.body.matchAll(/(?:文件落款日期|文件日期)[：:]\s*(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/g)]
    .map(m=>sourceCalendarDay(m[1],m[2],m[3]));
  const badDocument=documentDays.length>8||documentDays.some(d=>!d||d>today)||new Set(documentDays).size>1;
  const documentDate=documentDays.length&&!badDocument?documentDays[0]:null;
  const documentDateStatus=badDocument?'conflict':documentDate?'declared-date':'unknown';
  const periods=[];
  for(const line of e.body.split(/[。\n]+/).slice(0,100)){
    if(line.length>1600||/拟|计划|预计|将于|意向/.test(line)||!hasReportedShareExecution(line))continue;
    for(const m of line.matchAll(/在\s*(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*至\s*(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日期间/g))
      periods.push({start:sourceCalendarDay(m[1],m[2],m[3]),end:sourceCalendarDay(m[4],m[5],m[6])});
  }
  const badPeriod=periods.length>8||periods.some(p=>!p.start||!p.end||p.start>p.end||p.end>today||documentDate&&p.end>documentDate||reportedThrough&&p.end>reportedThrough)||new Set(periods.map(p=>p.start+'/'+p.end)).size>1;
  const executionPeriod=periods.length&&!badPeriod?{...periods[0],precision:'date-only'}:null;
  const executionPeriodStatus=badPeriod?'conflict':executionPeriod?'declared-range':'unknown';
  const cutoffAfterDocument=documentDate&&reportedThrough&&reportedThrough>documentDate;
  const noun={buyback:'回购',increase:'增持',disposal:'减持',unlock:'解禁'}[actions[0][0]];
  const completed=bound&&new RegExp(noun+'(?:股份)?(?:计划|方案)?(?:已实施完毕|已完成)|已完成本次'+noun).test(text);
  const unfinished=bound&&new RegExp(noun+'(?:股份)?(?:计划|方案)?(?:尚未|未)实施完毕').test(text);
  const sourceCompletion=completed&&unfinished?'conflict':unfinished?'in-progress':completed?'completed':'unknown';
  const review=badDates||badDocument||badPeriod||cutoffAfterDocument||sourceCompletion==='conflict'||/澄清|否认|不属实/.test(text)||/取消|终止|撤销/.test(e.title);
  const status=inactiveReasons.length?'inactive':!bound?'ambiguous-subject':review?'manual-review':'source-claims';
  const allLines=[...new Set(e.body.split(/[。\n]+/).map(s=>s.trim()).filter(Boolean))],lines=allLines.slice(0,100),rows=[];
  let truncated=allLines.length>100;
  for(const [lineIndex,quote] of bound?lines.entries():[]){
    if(quote.length>1600){truncated=true;continue;}
    if(/逆回购|正回购|质押式回购|回购利率|国债|债券|基金份额|再贷款/.test(quote))continue;
    const quantities=[];
    for(const m of quote.matchAll(/(?<![\d.,+\-])((?:\d{1,3}(?:,\d{3})+|0|[1-9]\d*)(?:\.\d+)?)(?![\d.,])\s*(万港元|亿港元|港元\/股|元\/股|亿元|万元|港元|元|亿股|万股|股|%|％|个月)/g)){
      if(m[1].length>24)continue;
      const unit=m[2],money=/元/.test(unit),measure=unit.endsWith('/股')?'price':money?'money':unit.endsWith('股')?'shares':unit==='个月'?'duration':'ratio';
      const prefix=quote.slice(Math.max(0,m.index-12),m.index).replace(/\s/g,'');
      const bound=/(?:不低于|不少于|下限)[：:]?(?:为)?(?:人民币)?$/.test(prefix)?'lower':/(?:不超过|不高于|至多|上限)[：:]?(?:为)?(?:人民币)?$/.test(prefix)?'upper':null;
      quantities.push({text:m[1],unit,measure,bound,currency:/港元/.test(unit)?'HKD':money&&/人民币$/.test(prefix)?'CNY':null});
      if(quantities.length>8){truncated=true;break;}
    }
    if(!quantities.length)continue;
    const plan=/计划|拟|上限|下限|不少于|不低于|不超过|额度|意向/.test(quote),cumulative=/累计/.test(quote),period=/本月|本期|当期|报告期内/.test(quote);
    const negative=/(?:尚未|暂未|未)(?:实施|进行|发生|回购|增持|减持|解禁)(?!完毕)/.test(quote);
    const reported=hasReportedShareExecution(quote);
    const role=quantities.length>8?'mixed-or-unknown':negative?'not-executed':Number(plan)+Number(cumulative)+Number(period)>1?'mixed-or-unknown':plan?'plan':cumulative?'cumulative':period?'period':reported?'reported':'mixed-or-unknown';
    rows.push({role,quote,quantities:role==='mixed-or-unknown'?[]:quantities,feeBasis:/不含[^。]{0,30}费用/.test(quote)?'excludes-fees':'unknown'});
    if(rows.length===12){truncated=truncated||lineIndex<lines.length-1;break;}
  }
  return {status,action:actions.length===1?actions[0][0]:null,issuerSymbol:bound?symbols[0]:null,reportedThrough,sourceCompletion,rows,
    documentDate,documentDateStatus,executionPeriod,executionPeriodStatus,
    timeWarnings:[badDocument?'材料落款日期冲突、非法或晚于研究截点':null,badPeriod?'执行区间冲突、倒置或晚于材料/研究截点':null,cutoffAfterDocument?'报告截止日晚于材料落款日':null].filter(Boolean),
    inactiveReasons:[...inactiveReasons],truncated,actorVerified:false,periodIncrement:null,actualMarketFlow:null,
    note:'仅本页材料声明；计划、累计、本期及已披露执行分开。金额保留原单位与币种，不加总、不自动差分；不是当日市场净流量或账户成交。',...flags};
}

// Archive cutoffs are inclusive to the millisecond. Two batches can land in
// the same second. Keep the exact +08:00 clock used by the replay input.
export function evidenceClock(value,separator=' '){
 return Number.isSafeInteger(value)&&value>0&&value+28800000<253402300800000?
  new Date(value+28800000).toISOString().slice(0,23).replace('T',separator):'原始时间未知';
}
// The first record in a local chain can already be a corrected edition.
const correctionAt=e=>e?.firstObservedEditionRevisedAt??e?.revisedAt??null;
// Validate the server page before interpreting an empty or historical result.
// A filtered page can skip unrelated journal entries: its first hash need not
// be the global journal head.
export function projectNewsPage(r,{asOf,now=Date.now(),symbol=null,offset=0,limit=50,expectedHead}={}){
  if(r?.schemaVersion!==1||r.mode!=='news-evidence-readonly'||r.readonly!==true||
     r.canTrade!==false||r.canTrain!==false||r.canNotify!==false||
     !Number.isSafeInteger(asOf)||asOf<=0||asOf>now||r.asOf!==asOf||
     r.attention?.asOf!==asOf||r.attention.symbol!==symbol||
     symbol!==null&&(typeof symbol!=='string'||!/^\d{6}$/.test(symbol)))
    throw Error('新闻回执的证券、模式或截点未通过核验。');
  if(!Number.isSafeInteger(r.total)||r.total<0||!Number.isSafeInteger(offset)||offset<0||offset>r.total||
     !Number.isSafeInteger(limit)||limit<1||limit>200||r.offset!==offset||r.limit!==limit||
     !Array.isArray(r.rows)||r.rows.length!==Math.min(limit,r.total-offset)||
     r.nextOffset!==(offset+limit<r.total?offset+limit:null)||
     expectedHead!==undefined&&expectedHead!==r.headHash||
     (r.total>0||r.headHash!==null)&&!/^[a-f0-9]{64}$/.test(r.headHash)||
     !offset&&!symbol&&r.headHash!==(r.rows[0]?.eventHash??null)||
     r.rows.some((row,i)=>row?.canTrade!==false||row.canTrain!==false||row.canNotify!==false||
       typeof row.current!=='boolean'||!Array.isArray(row.evidence?.securities)||
       row.associated!==(symbol===null||row.evidence.securities.includes(symbol))||
       row.eligibleForResearchSupport!==row.usableAsResearchSupport||
       row.eligibleForResearchSupport===true&&(!row.current||!row.associated||row.evidence.kind==='retracted')||
       i>0&&(row.sequence>=r.rows[i-1].sequence||row.recordedAt>r.rows[i-1].recordedAt)))
    throw Error('新闻回执的证券、模式、分页或截点未通过核验。');
  const result=projectNewsEvents(r.rows,asOf,now,{symbol});
  return r.rows.length&&!result.rows.length?{...result,status:'unknown',missing:[...result.missing,'本页原件未通过核验，证据未知']}:result;
}
// Read-only, point-in-time view of existing news journal receipts. No trade or notification API.
export function projectNewsEvents(rows,asOf,now=Date.now(),{symbol=null}={}){
  const validTime=(v)=>Number.isSafeInteger(v)&&v>0&&v<=now;
  const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
  if(!validTime(asOf)||!Array.isArray(rows)||rows.length>200)return {status:'unknown',rows:[],missing:['截点或新闻证据范围无效'],canTrade:false};
  const seen=new Map(),conflicted=new Set();let excluded=0;
  for(const row of rows){
    const e=row?.evidence;
    const key=e&&JSON.stringify([e.source,e.eventId]),corrected=correctionAt(e);
    if(!e||!hash(row.eventHash)||!Number.isSafeInteger(row.sequence)||row.sequence<1||
      typeof e.source!=='string'||!e.source||typeof e.eventId!=='string'||!e.eventId||
      !['original','revised','retracted'].includes(e.kind)||!validTime(e.receivedAt)||!validTime(row.recordedAt)||
      row.recordedAt<e.receivedAt||row.recordedAt>asOf||
      Object.hasOwn(e,'firstObservedEditionRevisedAt')&&(e.kind!=='original'||!validTime(e.firstObservedEditionRevisedAt))||
      e.kind==='original'&&e.revisedAt!=null||
      [e.publishedAt,corrected].some(v=>v!=null&&(!validTime(v)||v>e.receivedAt))||
      e.publishedAt!=null&&corrected!=null&&corrected<e.publishedAt||
      !Array.isArray(e.securities)||e.securities.some(s=>typeof s!=='string'||!/^\d{6}$/.test(s))||
      symbol!==null&&row.associated!==e.securities.includes(symbol)){
      // Never let an invalid newer record reactivate its earlier edition.
      // Records archived after the requested cutoff have no such effect.
      if(key&&validTime(row?.recordedAt)&&row.recordedAt<=asOf)conflicted.add(key);
      excluded++;continue;
    }
    if(!seen.has(key))seen.set(key,new Map());
    const versions=seen.get(key);
    if(versions.has(row.sequence)){conflicted.add(key);continue;}
    versions.set(row.sequence,row);
  }
  const projected=[];
  for(const [key,versions] of seen){
    if(conflicted.has(key)){excluded+=versions.size;continue;}
    const chain=[...versions.values()].sort((a,b)=>a.sequence-b.sequence);
    const row=chain.at(-1),e=row.evidence,revisionAt=correctionAt(e);
    let priorRevision=0;
    const ordered=chain.every(item=>{
      const at=correctionAt(item.evidence);
      if(at==null)return true;
      if(at<priorRevision)return false;
      priorRevision=at;return true;
    });
    // A returned page is a bounded archive slice, not a complete event history.
    const chainComplete=ordered&&chain[0].evidence.kind==='original'&&chain[0].evidence.supersedes===null&&
      chain.slice(1).every((v,i)=>v.evidence.kind!=='original'&&chain[i].evidence.kind!=='retracted'&&
        v.evidence.supersedes===chain[i].eventHash&&v.recordedAt>=chain[i].recordedAt&&
        v.evidence.receivedAt>=chain[i].evidence.receivedAt&&v.evidence.publishedAt===chain[i].evidence.publishedAt);
    if(symbol!==null&&chainComplete&&row.current===true&&!chain.some(v=>v.evidence.securities.includes(symbol))){
      excluded+=chain.length;continue;
    }
    const body=typeof e.body==='string'?e.body:'',title=typeof e.title==='string'?e.title:'';
    const clueText=title+'\n'+body;
    const clues=[
      ['否认线索',/不属实|并无此事|否认|澄清|不存在上述/],
      ['传闻线索',/传闻|网传|据传|市场消息|未经证实/],
      ['披露字样（未核实）',/公告|正式披露|董事会决议|交易所披露/],
      ['进展字样',/已完成|已签署|正在推进|终止|延期|变更|修订/],
      ['事件类型线索',/重大合同|订单|中标|并购|重组|回购|减持|增持|业绩预告|立案|处罚|停牌|复牌|分红/]
    ].flatMap(([label,re])=>{const match=clueText.match(re);return match?[{label,quote:match[0]}]:[];});
    const amounts=[...body.matchAll(/[+-]?\d+(?:\.\d+)?\s*(?:亿元|万元|元|万股|亿股|%|％)/g)].slice(0,8).map(m=>m[0]);
    const officialHosts=new Set(['cninfo.com.cn','www.cninfo.com.cn','sse.com.cn','www.sse.com.cn','szse.cn','www.szse.cn','bse.cn','www.bse.cn']);
    let originalHost='';try{originalHost=new URL(e.url).hostname;}catch{}
    const disclosure=officialHosts.has(originalHost)&&e.bodyScope==='declared-body'?'正式披露来源声明（未独立核实）':'未独立核实';
    const declaredDates=e.bodyScope==='declared-body'?[...body.matchAll(/(?:自\s*(\d{4})年(\d{1,2})月(\d{1,2})日(?:起)?(?:生效|实施|执行)|(?:生效日期|生效日|实施日期)[：:]?\s*(\d{4})年(\d{1,2})月(\d{1,2})日)/g)].map(m=>{const d=(m[1]||m[4])+'-'+(m[2]||m[5]).padStart(2,'0')+'-'+(m[3]||m[6]).padStart(2,'0');return Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d?{date:d,quote:m[0]}:null;}).filter(Boolean):[];
    const effective=new Set(declaredDates.map(d=>d.date)).size===1?declaredDates[0]:null;
    const missing=['独立正式披露核验、主体名称及行业归属待核对','金额与有效时间必须由原文语境核验，不能由关键词认定','持仓、冻结计划及交易状态未接入本新闻投影'];
    if(!chainComplete)missing.push('返回范围内缺少完整修订链');
    if(row.current===false)missing.push('此版本在服务器所选截点已被后续版本替代；不能作为该截点的新催化');
    if(row.associated===false)missing.push('该截点的最新修订已移除此证券关联');
    if(!e.publishedAt)missing.push('原始发布时间未知');
    if(e.kind!=='original'&&revisionAt===null)missing.push('该版本的修订或撤稿时间未知');
    if(!body||e.bodyScope==='provider-summary')missing.push('完整原文待核对');
    const inactiveReasons=[row.current===false?'superseded':null,row.associated===false?'association-removed':null,
      e.kind==='retracted'?'retracted':null,!chainComplete?'incomplete-chain':null,
      e.kind==='revised'&&revisionAt===null?'unknown-revision-time':null].filter(Boolean);
    projected.push({row,versions:chain,knownAt:row.recordedAt,revisionAt,
      editionAt:e.kind==='original'&&revisionAt===null?e.publishedAt??null:revisionAt,subjects:[...e.securities],clues,amounts,
      securityIdentity:projectSecurityIdentity(e,{active:inactiveReasons.length===0,inactiveReasons}),
      indexAdjustment:projectIndexAdjustment(e,asOf,inactiveReasons),
      capitalActivity:projectCapitalActivity(e,asOf,inactiveReasons),
      effectiveAt:null,effectiveDate:effective?.date??null,effectiveQuote:effective?.quote??null,formalDisclosure:disclosure,chainComplete,missing,
      revisionStatus:row.current===false?'已被后续版本替代':row.associated===false?'证券关联已移除':e.kind==='retracted'?'已撤稿':e.kind==='revised'?'已修订':revisionAt!==null?'首次收录即为修订版':'原始记录',
      researchOnly:true,canTrade:false,canNotify:false});
  }
  return {status:'bounded-evidence',rows:projected.sort((a,b)=>b.row.sequence-a.row.sequence),excluded,
    missing:['仅使用本次返回的档案版本；不代表全部新闻或完整历史',...(excluded?['部分档案无法核对来源、证券或时点，已排除']:[])],canTrade:false};
}

 // A47: link the existing editor-only historical news receipt to the exact
 // visible market frame. This is a bounded clue projection, not attribution.
export function projectHotspotCatalysts(result,frame,sector,now=Date.now()){
 const flags={researchOnly:true,canTrade:false,canNotify:false,cause:'unknown',independentSourcesVerified:false};
 const unknown=reason=>({status:'unknown',reason,items:[],...flags});
 const time=t=>Number.isSafeInteger(t)&&t>=946684800000&&t<4102444800000&&t<=now;
 if(!time(frame?.at)||typeof sector!=='string'||sector.length<2||sector.length>80||sector==='未知'||
    frame.day!==new Date(frame.at+28800000).toISOString().slice(0,10)||
    !Array.isArray(frame.groups)||frame.groups.filter(g=>g?.name===sector).length!==1)return unknown('market-frame-unavailable');
 const group=frame.groups.find(g=>g.name===sector);
 if(!result||result.mode!=='news-evidence-readonly'||result.asOf!==frame.at||result.readonly!==true||
    result.canTrade!==false||result.canNotify!==false||result.offset!==0||
    !Array.isArray(result.rows)||result.rows.length>200||!Number.isSafeInteger(result.total)||result.total<result.rows.length||
    (result.nextOffset!==null&&(result.nextOffset!==result.rows.length||result.total<=result.rows.length||!result.rows.length))||
    (result.nextOffset===null&&result.total!==result.rows.length))return unknown('news-receipt-unavailable');
 const projected=projectNewsEvents(result.rows,frame.at,now);
 if(projected.status!=='bounded-evidence')return unknown('news-projection-unavailable');
 const leaders=new Set((Array.isArray(group.leaders)?group.leaders:[]).slice(0,3).map(x=>x?.code).filter(x=>typeof x==='string'&&/^\d{6}$/.test(x)));
 const items=[];
 for(const p of projected.rows){
  const row=p.row,e=row.evidence;
  const title=typeof e.title==='string'?e.title.slice(0,1000):'';
  const codes=[...new Set(e.securities.filter(code=>leaders.has(code)))];
  const titleMatch=title.includes(sector);
  // A correction may remove every original keyword and security association.
  // Retain that verified local revision link as inactive evidence, not as a
  // new catalyst. Never infer the earlier association from an incomplete chain.
  const prior=p.chainComplete?p.versions.slice(0,-1).findLast(v=>
    (typeof v.evidence.title==='string'&&v.evidence.title.slice(0,1000).includes(sector))||
    v.evidence.securities.some(code=>leaders.has(code))):null;
  if(!titleMatch&&!codes.length&&!prior)continue;
  const removedAssociation=!!prior&&!titleMatch&&!codes.length;
  const clocks=[e.publishedAt,e.receivedAt,row.recordedAt];
  const edition=p.revisionAt;
  let status='timely-clue';
  if(row.current!==true||row.associated===false||e.kind==='retracted'||removedAssociation)status='inactive';
  else if(!p.chainComplete||!clocks.every(time)||e.publishedAt>e.receivedAt||e.receivedAt>row.recordedAt||
     row.recordedAt>frame.at||(e.kind==='revised'&&!time(edition))||
     (edition!=null&&(!time(edition)||edition<e.publishedAt||edition>e.receivedAt||edition>frame.at)))status='unknown';
  else if(e.publishedAt<frame.at-86400000)status='older';
  let url=null;try{const u=new URL(e.url);if(['http:','https:'].includes(u.protocol)&&!u.username&&!u.password)url=u.href;}catch{}
  items.push({title,source:e.source,eventHash:row.eventHash,publishedAt:e.publishedAt??null,receivedAt:e.receivedAt,recordedAt:row.recordedAt,
   editionAt:edition??null,status,bodyScope:e.bodyScope,sourceDeclaredSupport:status==='timely-clue'&&row.eligibleForResearchSupport===true,
   titleMatch,leaderCodes:codes,removedAssociation,
   priorMatch:prior?{eventHash:prior.eventHash,title:prior.evidence.title}:null,clues:p.clues.map(c=>c.label),url});
 }
 return {status:'bounded-clues',asOf:frame.at,sector,marketRelative:Number.isFinite(group.relative)?group.relative:null,
  inspected:result.rows.length,total:result.total,partial:result.nextOffset!==null||projected.excluded>0||projected.rows.some(p=>!p.chainComplete),
  matching:items.length,items:items.slice(0,12),...flags};
}
