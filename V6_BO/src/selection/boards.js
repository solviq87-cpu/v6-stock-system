'use strict';
// Original f70ee237 board signals, server.js 23726–24083 and 24185–24304.
const A=require('../../analysis'),LOGIC=require('../../logic');
const {createFusion}=require('./relay-fusion');
const {dailySecurityIdentity,dailyProviderRowsValid,dailyKlineMetadataValid,dailyEvidenceAvailable}=require('../core/kline-source-continuity');
const {rejected}=require('../core/limit-receipt-gates');
const {tradeDay}=require('../core/settled-calendar');
const {classifySectorRoles}=require('./relay-theme');
const {annotateSignalConditions:annotate}=require('./relay-factors');
const {reviewSnapshotFields,fundsRounded,previousDay}=require('./auction-common');
function boardQuoteIndex(batch) {
  const index = new Map(),seen=new Set();
  for (const row of batch.rows || []) {
    if(!/^\d{6}$/.test(row?.code)||typeof row.code!=='string')continue;
    if(seen.has(row.code)){index.delete(row.code);continue;}
    seen.add(row.code);
    if (Number.isFinite(row.price) && row.price > 0 && Number.isFinite(row.pct)) index.set(row.code,row);
  }
  return index;
}
function boardQuoteRows(index, members, coverage, rankedAt, scope, publication) {
  const {baseQuoteEligibility,BASE_QUOTE_MAX_AGE_MS}=rankedAt==null?{}:require('../core/quote-observation-view');
  const {candidateRiskVeto}=rankedAt==null?{}:require('../core/candidate-entry-receipt');
  const rows=[], seen=new Set();
  for (const member of members) {
    const code=member?.code;
    if (seen.has(code)) continue;
    seen.add(code); coverage.members++;
    const row=index.get(code);
    if (!row) { coverage.missing++; continue; }
    coverage.matched++;
    if (scope&&!scope.accepts(code)) {
      coverage.unjudged++;coverage.membershipUnresolved=(coverage.membershipUnresolved||0)+1;continue;
    }
    if(rankedAt!=null){
      const gate=baseQuoteEligibility(row,rankedAt,publication?.originalAt);
      if(!gate.screeningEligible){coverage.unjudged++;continue;}
      if(candidateRiskVeto(row)){
        require('../core/board-pool-evidence').exclude(coverage,'securityPolicy',code);continue;
      }
      if(publication)publication.validUntil=Math.min(publication.validUntil??Infinity,
        gate.validUntil??Infinity,row.quoteAt+BASE_QUOTE_MAX_AGE_MS);
    }
    rows.push(row);
  }
  return rows;
}

// The breakout uses an intraday tail or the last completed session.
// Neither can take its receipt time from an unrelated quote publication.
function boardHistory(k,stock,day,now){
 const at=k?.receivedAt,rows=k?.rows;
 return Number.isSafeInteger(at)&&at<=now&&Array.isArray(rows)&&rows.length>=20&&
  dailySecurityIdentity(k,stock.code)==='matched'&&(k.name==null||k.name===stock.name)&&
  dailyProviderRowsValid(rows,at)&&dailyKlineMetadataValid(k)&&
  [day,previousDay(day)].includes(rows.at(-1).date)&&rows.every(r=>tradeDay(r.date))&&
  [k,...rows].every(r=>!rejected(r)&&dailyEvidenceAvailable(r,at)&&
   (r.sourceAt==null||Number.isSafeInteger(r.sourceAt)&&r.sourceAt>0&&r.sourceAt<=at)&&
   (r.receivedAt==null||Number.isSafeInteger(r.receivedAt)&&r.receivedAt>0&&r.receivedAt<=at));
}

function evaluateBoards(state,now){
 const annotateSignalConditions=(row,source,rules,missing,inputs)=>annotate(row,source,rules,missing,inputs,now);
 const S={...state,bkOfSector:name=>state.sectors?.find(s=>s.name===name)?.code};
 const prevTradeDay=()=>previousDay(S.day);
 const {laProb}=createFusion(S,now);
function newsTitlesFor(code, name) {
  const good = [], bad = [];
  const nm = String(name || '').trim();
  const match = x => {
    if (!x || !x.title) return false;
    if (Array.isArray(x.codes) && x.codes.indexOf(code) >= 0) return true;
    if (Array.isArray(x.stocks) && (x.stocks.indexOf(code) >= 0 || (nm && x.stocks.indexOf(nm) >= 0))) return true;
    return !!(nm && nm.length >= 2 && String(x.title).indexOf(nm) >= 0);
  };
  for (const x of (S.news && S.news.goodAll) || []) { if (x.type === 'good' && S.newsDecisionAllowsItem?.(x)===true && match(x) && good.length < 3) good.push(String(x.title).slice(0, 60)); }
  for (const x of (S.news && S.news.badAll) || []) { if (x.type === 'bad' && S.newsDecisionAllowsItem?.(x)===true && match(x) && bad.length < 3) bad.push(String(x.title).slice(0, 60)); }
  return { good, bad };
}
function boardQuotePublication(includeSectors=false) {
  const batch={rows:S.stocks,at:S.stocksAt,version:S.stocksVersion};
  if(includeSectors){
    const {ztDay,ztPool,ztBySector,sectors,ztPoolSourceStatus}=S;
    const {watchQuoteBatch}=require('../core/quote-batch-watch');
    const {chinaMarketWindowHint,continuousDeadline}=require('../core/market-snapshot-quote-time');

    batch.startedAt=now;
    const t=batch.at;
    const dated=Number.isSafeInteger(t)&&t>0&&t<=8e15&&(t>now||
      Math.floor((t+28800000)/86400000)===Math.floor((now+28800000)/86400000));
    batch.originalAt=dated||/^[a-f0-9]{64}$/.test(batch.version||'')?t??null:now;
    batch.validUntil=chinaMarketWindowHint(now).continuousTradingWindowHint?continuousDeadline(now):Infinity;
    batch.inputsCurrent=watchQuoteBatch([batch.rows,ztPool,ztBySector,sectors,ztPoolSourceStatus]);
    const aligned=()=>!ztPool?.length||S.ztGroupingSource===ztPoolSourceStatus&&
      (ztPoolSourceStatus!=null||S.ztDayProbed!==false);
    batch.currentBoards=()=>ztPoolSourceStatus===S.ztPoolSourceStatus&&aligned()&&ztDay===S.ztDay&&
      ztPool===S.ztPool&&ztBySector===S.ztBySector&&sectors===S.sectors;
  }
  return batch;
}
function boardQuotePublicationCurrent(batch,at=now,verifyInputs=true) {
  return !!batch && batch.rows===S.stocks && batch.at===S.stocksAt && batch.version===S.stocksVersion &&
    !(batch.startedAt>at||at>batch.validUntil)&&(!batch.currentBoards||batch.currentBoards())&&
    (!verifyInputs||(!batch.inputsCurrent||batch.inputsCurrent())&&
      (!batch.boardChecks||batch.boardChecks.every(check=>check(at))));
}
function preBreakoutInner(publication=boardQuotePublication(true)) {
  const index=boardQuoteIndex(publication);
  const currentBatch=()=>boardQuotePublicationCurrent(publication,now,false);
  if (!index.size||!boardQuotePublicationCurrent(publication,now,false)) {  return []; }
  const {baseMainFlowAtTick}=require('../core/quote-observation-view');
  const {sectorFlowReading,currentSectorReceipt}=require('../core/candidate-fund-evidence');
  const sectorFlowCurrent=(receipt,at)=>currentSectorReceipt(receipt,S.sectors,at);
  const {boardWindow,exclude,screenMember,finishBoardRows}=require('../core/board-pool-evidence');
  const boardChecks=[];
  const coverage={members:0,matched:0,missing:0,unavailableBoards:0,unjudged:0};
  const time = new Date(now+28800000).toISOString().slice(11,19);
  const nowMin = Math.floor((now+28800000)/60000)%1440;
  const isEarlyWindow = nowMin >= 570 && nowMin < 600; // 9:30–10:00 早盘起爆窗口
  const hot = [];
  const _bPct = new Map((S.sectors || []).map(x => [x.name, x.pct]));
  if (S.ztBySector && Object.keys(S.ztBySector).length) {
    for (const [sec, arr] of Object.entries(S.ztBySector)) {
      const n = (arr || []).length;
      if (!sec || !n) continue;
      if (arr.some(z=>!Number.isSafeInteger(z.limitUpCount)||z.limitUpCount<1||z.streakCont===false)){coverage.unavailableBoards++;continue;}
      const lb = Math.max(...arr.map(z => z.limitUpCount));
      if(n===1&&lb<2&&!Number.isFinite(_bPct.get(sec))){coverage.unavailableBoards++;continue;}
      const early = n >= 2 || (n === 1 && (lb >= 2 || (_bPct.get(sec) || 0) >= 2));
      if (!early) continue;
      hot.push({ sec, arr, ztN: n, lb, ztCodes: new Set(arr.map(z => z.code)), score: n * 10 + lb * 8 + (n >= 2 ? 0 : -6) });
    }
  }
  if (hot.length < 2) {
    const checkedAt=now;
    for (const s of (S.sectors || [])) {
      if (hot.length >= 8) break;
      if (!Number.isFinite(s.pct)) {coverage.unavailableBoards++;continue;}
      if (s.pct < 2.5 || hot.some(item=>item.sec===s.name)) continue;
      const sectorFlow=sectorFlowReading(s,checkedAt);
      if (!sectorFlow) {coverage.unavailableBoards++;continue;}
      if (sectorFlow.value<=0)continue;
      hot.push({ sec: s.name, ztN: 0, lb: 0, ztCodes: new Set(), score: +(s.pct * 6).toFixed(0), sectorFlow });
    }
  }
  hot.sort((a, b) => b.score - a.score);
  const cands = hot.slice(0, 6);
  if(!cands.length)return;

  const out = [];

  for (const c of cands) {
    const bk = S.bkOfSector(c.sec);
    if (!bk) { coverage.unavailableBoards++;  continue; }
    let list = [];
    list=S.boardMembers.get(bk)??[];
    if(!currentBatch())return [];
    if (!list.length) { coverage.unavailableBoards++;  continue; }
    const maxPct = isEarlyWindow ? 6 : 4;
    const rankedAt=now;
    const scope=boardWindow(S,c,bk,list,rankedAt);
    if(!scope){coverage.unavailableBoards++;continue;}
    boardChecks.push(scope.current);
    publication.validUntil=Math.min(publication.validUntil,scope.validUntil);
    if(c.sectorFlow&&!sectorFlowCurrent(c.sectorFlow,rankedAt)){coverage.unavailableBoards++;continue;}
    const liveMembers=boardQuoteRows(index,list,coverage,rankedAt,scope,publication);
    const wait = liveMembers.filter(s=>screenMember(s,scope,coverage,-1.5,maxPct,name=>A.isJunkName(name))).map(s=>({
        stock:s, rank:s.pct+2*(baseMainFlowAtTick(s,rankedAt)?s.mainPct??0:0)
      }));
    if (!wait.length) continue;
    wait.sort((a, b) => b.rank-a.rank);
    for(const {stock} of wait.slice(6))exclude(coverage,'rankLimit',stock.code);
    for (const [wi, {stock:s}] of wait.slice(0, 6).entries()) {
      const before=out.length;
      if(!currentBatch())return [];
      try {
        const file=S.klines.get(s.code);
        const receipt={meta:{targetDate:S.day,cacheLayer:'disk',snapshot:file}};
        const rows=file?.rows;
        if(!currentBatch())return [];
        if(!boardHistory(file,s,S.day,now)){
          coverage.unjudged++;
          continue;
        }
        const scoredAt=now;
        const snapshot=receipt.meta?.snapshot;
        const window=require('../core/decision-market-input').levelWindow([snapshot,...rows],
          s.code,snapshot?.receivedAt??scoredAt,scoredAt);
        if(!window){coverage.unjudged++;continue;}
        publication.validUntil=Math.min(publication.validUntil,window.validUntil??Infinity);
        boardChecks.push(require('../core/quote-batch-watch').watchQuoteBatch([snapshot,rows]));
        if(c.sectorFlow&&!sectorFlowCurrent(c.sectorFlow,scoredAt)){coverage.unavailableBoards++;coverage.unjudged+=Math.min(6,wait.length)-wi;break;}
        const boardLink=scope.read(s);
        if(!boardLink){coverage.unjudged++;continue;}
        const useFunds=baseMainFlowAtTick(s,scoredAt);
        const mainPct=useFunds?s.mainPct??null:null;
        const mainInflow=useFunds?s.mainInflow:null;
        const r5 = rows.slice(-5).map(x => x.close);
        const ma5 = r5.length >= 5 ? r5.reduce((a, b) => a + b, 0) / 5 : null;
        const aboveMa5 = ma5 ? s.price > ma5 : null;
        const meta=receipt.meta;
        const {volToday,vol5,volRatio,contraction}=require('../core/pre-breakout-volume').preBreakoutVolume({
          stock:s,rows,meta,now:scoredAt,previousTradeDay:typeof prevTradeDay==='function'?prevTradeDay:null});
        const win10 = rows.slice(-10);
        const amp = win10.length >= 10 ? +(((Math.max(...win10.map(x => x.high)) - Math.min(...win10.map(x => x.low))) / Math.min(...win10.map(x => x.low)) * 100).toFixed(1)) : null;
        let h20 = 0;
        for (const r of win10) if (r.high > h20) h20 = r.high;
        for (const r of rows.slice(-20)) if (r.high > h20) h20 = r.high;
        const gapToHigh20 = h20 > 0 ? +(((h20 - s.price) / h20) * 100).toFixed(1) : null;
        let prob = 30; const why = [];
        prob += Math.min(c.ztN * 3.5, 22); why.push(`板块【${c.sec}】${c.ztN}只涨停`);
        if (c.lb >= 2) { prob += Math.min((c.lb - 1) * 4, 12); why.push(`龙头${c.lb}连板扩散`); }
        if (volRatio != null && volRatio >= 1.5) { prob += 10; why.push(`成交额为前5日均额的${volRatio}倍`); }
        else if (volRatio != null && volRatio >= 1.2) { prob += 5; why.push(`成交额为前5日均额的${volRatio}倍`); }
        if (mainPct > 0) { prob += Math.min(mainPct * 1.5, 12); why.push(`主力净占比${mainPct.toFixed(1)}%`); }
        if (aboveMa5 === true) { prob += 6; why.push(`站上5日线${ma5 && ma5.toFixed(2)}`); }
        if (gapToHigh20 != null && gapToHigh20 >= 5) { prob += 6; why.push(`距20日高点还有${gapToHigh20}%空间`); }
        if (amp != null && amp <= 25) { prob += 5; why.push(`前10日振幅仅${amp}%平台整理`); }
        if (s.pct <= 1.5) { prob += 4; why.push(`当日仅${(+s.pct).toFixed(1)}%尚未启动`); }
        let chipScore = 0, chipVolTxt = '';
        try {
          const chip = (typeof A.chipPeakOf === 'function') ? A.chipPeakOf(rows, {price: s.price, priceBasis: 'unadjusted', historicalPriceBasis: (S.klines.get(s.code)?.priceBasis||S.klines.get(s.code)?.adjust||null)}) : null;
          const vol = (typeof A.volTenOf === 'function') ? A.volTenOf(rows) : null;
          if (chip) {
            if (!chip.usable) chipVolTxt += chip.chipText + ' ';
            else if (chip.aboveGapPct != null && chip.aboveGapPct <= 5) { chipScore -= 4; chipVolTxt += '现价上方近距离存在历史成交密集区，压力需核查 '; }
            else if (chip.dense && s.price >= chip.mainPeak * 1.02) { chipScore += 3; chipVolTxt += '价格站上历史成交密集峰（近似） '; }
          }
          if (vol) {
            if (vol.usable && vol.verdict === 'healthy') { chipScore += 2; chipVolTxt += '完整20日窗口下的量能条件正常'; }
            else if (vol.usable && vol.verdict === 'bad') { chipScore -= 4; chipVolTxt += '量能风险：' + vol.text; }
            else if (!vol.usable) chipVolTxt += '量能证据不足：' + vol.text;
            else if (vol.verdict === 'warn') { chipScore -= 2; chipVolTxt += '量能待核查：' + vol.text; }
          }
        } catch {}
        prob += chipScore;
        if (chipVolTxt) why.push(chipVolTxt.trim());
        let ztP = null;
        const prZ = laProb(s.code, s.name, rows, 'zt');
        if (Number.isFinite(prZ?.p)&&prZ.p>=0&&prZ.p<=1&&Number.isFinite(prZ.base)&&prZ.base>0&&prZ.base<=1) {
          ztP = +(prZ.p * 100).toFixed(1);
          const learnScore = Math.max(20, Math.min(95, Math.round(20 + ztP * 2.2)));
          prob = Math.round(prob * 0.45 + learnScore * 0.55);
          why.push(`自学历封板${ztP}%（基准${(prZ.base * 100).toFixed(1)}%）`);
          const rr = (prZ.rules || []).slice(0, 2).map(r => `【${r.txt}】${r.n}例→${r.rate}%`).join('、');
          if (rr) why.push(`学到了: ${rr}`);
        }
        const _nw = newsTitlesFor(s.code, s.name);
        const _at = LOGIC.attribute({
          code: s.code, name: s.name, pct: s.pct, sector: c.sec, secZT: c.ztN,
          sectorRank: wi + 1, boardCount: 0, turnover: s.turnover,
          mktCap: s.mktCap, goodTitles: _nw.good, badTitles: _nw.bad
        });
        if (_at.kind !== '不明') {
          why.push(`驱动:${_at.kind}(${_at.confidence}%)`);
          if (_at.evidence.length) why.push(_at.evidence.slice(0, 2).join('、'));
          why.push(_at.brief);
        }
        prob = Math.max(20, Math.min(Math.round(prob), 88));
        const _capYi = s.floatCap > 0 ? +(s.floatCap / 1e8).toFixed(1) : null;
        if ((_capYi || 0) < 35 && (ztP == null || ztP < 25) && prob < 80) {
          exclude(coverage,'floatCapException',s.code);continue;
        }
        out.push({
          ...reviewSnapshotFields(s,S,now),boardLink,
          code: s.code, name: s.name, sector: c.sec, price: s.price, pct: +(s.pct).toFixed(2),
          mainPct: fundsRounded(mainPct,1), mainInflow: fundsRounded(mainInflow),
          ...(c.sectorFlow?{sectorFlowReceipt:c.sectorFlow}:{}),
          secZT: c.ztN, leaderLb: c.lb, volRatio, volRatioBasis:'reported-amount', contraction, aboveMa5, gapToHigh20, amp, prob, ztP,
          probKind: 'score', eventTarget: null, calibrationCertified: false,
          ztPKind: 'historical-pattern-frequency', ztPTarget: 'ztNext',
          ztBase: ztP!=null ? +(prZ.base * 100).toFixed(1) : null,
          reason: why.join(' + ')
        });

        annotateSignalConditions(out[out.length-1],'preBreakoutInner',[
          ['return-low','埋伏涨幅下界',s.pct,-1.5,'>='],['return-high','原时段动态涨幅上界',s.pct,maxPct,'<='],['price','原价格',s.price,0,'>'],
          ['not-sealed','原成分股未封板',Number(scope.sealed.has(s.code)),0,'<='],
          ['capital-or-model','流通市值或历史模型例外的原组合',Number((_capYi||0)>=35||(ztP!=null&&ztP>=25)||prob>=80),1,'>=']],
          ['HOT_SECTOR_BRANCH_AND_LA_MODEL_CHIP_VOL_INTERNALS_NOT_FULLY_EXPANDED','LOGIC_AND_NEWS_ORIGINAL_EVIDENCE_NOT_FROZEN'],
          {evaluationBars:rows,isEarlyWindow,maxPct,sector:c.sec,sectorZT:c.ztN,leaderLb:c.lb,capYi:_capYi,volToday,vol5,volRatio,contraction,ma5,aboveMa5,gapToHigh20,amp,chipScore,ztP,
            learnedModel:prZ||null,logic:_at,rankWithinSector:wi+1,staleBoard:false,mainPct,mainInflow,
            fundsSourceAt:useFunds?s.fundsSourceTimestamp:null,fundsRetrievedAt:useFunds?s.fundsRetrievedAt:null,
            scoreBranchThresholds:{volume:[1.2,1.5],gapToHigh20:5,amplitude:25,lowReturn:1.5,capYi:35,exceptionZtP:25,exceptionScore:80,clamp:[20,88],learnBlend:[0.45,0.55]}});
      } catch(error) {
        if(!currentBatch())return [];
        out.length=before;
        coverage.unjudged++;
      }
    }
  }
  if(!currentBatch())return [];
  const publishedAt=now;
  publication.boardChecks=boardChecks;
  const {baseQuoteEligibility}=require('../core/quote-observation-view');
  const current=out.filter(row=>baseQuoteEligibility(index.get(row.code),publishedAt,publication.originalAt).screeningEligible &&
    (!row.sectorFlowReceipt||sectorFlowCurrent(row.sectorFlowReceipt,publishedAt)));
  coverage.unjudged+=out.length-current.length;
  current.sort((a, b) => b.prob - a.prob);
  if (!current.length && (coverage.missing || coverage.unavailableBoards || coverage.unjudged)) {  return []; }
  return { time, items:finishBoardRows(current,coverage),quoteCoverage:coverage,
    stockSnapshotVersion:publication.version,stockSnapshotAt:publication.at,publishedAt,baseResearchUntil:publication.validUntil };

}
function computeBuZhang() {
  const publication=boardQuotePublication(true),index=boardQuoteIndex(publication);
  if (!index.size||!boardQuotePublicationCurrent(publication,now,false)) {   return; }
  const {boardWindow,exclude,screenMember,finishBoardRows}=require('../core/board-pool-evidence');
  const boardChecks=[];
  const coverage={members:0,matched:0,missing:0,unavailableBoards:0,unjudged:0};
  const cands = Object.entries(S.ztBySector).map(([sec, arr]) => {
    const { leader } = classifySectorRoles(arr);
    const lb = leader?.limitUpCount ?? null;
    if(!Number.isSafeInteger(lb)||lb<1)coverage.unavailableBoards++;
    return { sec, arr, leader, lb, score: arr.length * 10 + lb * 20 };
  }).filter(x => x.lb >= 1).sort((a, b) => b.score - a.score).slice(0, 8);

  const out = [], boards=[];
  for (const c of cands) {
    const sec = S.sectors.find(x => x.name === c.sec);
    const bk = (sec && sec.code) || S.bkOfSector(c.sec);
    if (!bk) { coverage.unavailableBoards++;  continue; }
    const secObj = sec || (S.sectors || []).find(x => x.code === bk) || {};
    let list = [];
    list=S.boardMembers.get(bk)??[];
    if (!boardQuotePublicationCurrent(publication,now,false)) {   return; }
    if (!list.length) { coverage.unavailableBoards++;  continue; }
    boards.push({c,list,bk,secObj,memberCount:list.length});
  }
  const {baseMainFlowAtTick}=require('../core/quote-observation-view');
  const {sectorFlowReceipt,currentSectorReceipt}=require('../core/candidate-fund-evidence');
  const scoredAt=now;
  for(const {c,list,bk,secObj,memberCount} of boards){
    const scope=boardWindow(S,c,bk,list,scoredAt);
    if(!scope){coverage.unavailableBoards++;continue;}
    boardChecks.push(scope.current);
    publication.validUntil=Math.min(publication.validUntil,scope.validUntil);
    const liveMembers=boardQuoteRows(index,list,coverage,scoredAt,scope,publication);
    const receipt=sectorFlowReceipt(secObj,scoredAt);
    const sectorFlow=receipt&&currentSectorReceipt(receipt,S.sectors,scoredAt)?receipt:null;
    const ranked=liveMembers.filter(s=>screenMember(s,scope,coverage,-1,9,name=>A.isJunkName(name)))
      .map(stock=>{
        const valid=baseMainFlowAtTick(stock,scoredAt);
        const mainInflow=valid?stock.mainInflow:null, mainPct=valid?stock.mainPct??null:null;
        return {stock,mainInflow,mainPct,rank:(mainInflow??0)+(stock.amount||0)*0.02};
      }).sort((a,b)=>b.rank-a.rank);
    for(const {stock} of ranked.slice(10))exclude(coverage,'rankLimit',stock.code);
    const pool=ranked.slice(0,10);

    for (const {stock:s,mainPct,mainInflow} of pool) {
      const boardLink=scope.read(s);
      if(!boardLink){coverage.unjudged++;continue;}
      let prob = 35;
      const why = [`龙头${c.leader ? c.leader.name : ''}${c.lb}板扩散`, `板块${c.arr.length}只涨停`]; // 推算原因（与评分项一一对应）
      prob += Math.min((c.lb - 1) * 6, 18);                 // 龙头连板高度（空间扩散）
      prob += Math.min(c.arr.length * 4, 16);               // 板块涨停家数（板块效应）
      prob += (s.pct >= 2 && s.pct <= 6) ? 8 : 4;           // 涨幅黄金区（低位滞涨）
      why.push(s.pct >= 2 && s.pct <= 6 ? `涨幅${(+s.pct).toFixed(1)}%黄金区` : `涨幅${(+s.pct).toFixed(1)}%低位滞涨`);
      if(mainPct!=null)prob += Math.min(mainPct * 1.5, 12);         // 个股主力净占比（抢筹强度）
      if (mainPct>0) why.push(`主力净占比${mainPct.toFixed(1)}%抢筹`);
      if (sectorFlow) {                          // 板块主力净流入（承接）
        prob += 5;
        why.push(`板块净流入${sectorFlow.value >= 1e8 ? (sectorFlow.value / 1e8).toFixed(1) + '亿' : Math.round(sectorFlow.value / 1e4) + '万'}承接`);
      }
      prob = Math.max(30, Math.min(Math.round(prob), 92));
      if ((s.floatCap || 0) < 3.5e9 && c.lb < 2 && prob < 80) {
        exclude(coverage,'floatCapException',s.code);continue;
      }
      out.push({
        type: 'buzhang',
        ...reviewSnapshotFields(s,S,now),boardLink,
        code: s.code, name: s.name, sector: c.sec, price: s.price, pct: +s.pct.toFixed(1),
        leaderName: c.leader ? c.leader.name : '', leaderLb: c.lb,
        secZT: c.arr.length, mainInflow,mainPct,...(sectorFlow?{sectorFlowReceipt:sectorFlow}:{}),
        prob, reason: why.join(' + ')
      });
      annotateSignalConditions(out[out.length-1],'computeBuZhang',[
        ['leader-height','原板块龙头门',c.lb,1,'>='],['return-low','原个股涨幅下界',s.pct,-1,'>='],['return-high','原个股涨幅上界',s.pct,9,'<='],
        ['not-sealed','原成分未封板',Number(scope.sealed.has(s.code)),0,'<='],
        ['capital-or-height','流通市值或高度或评分例外的原组合',Number((s.floatCap||0)>=3.5e9||c.lb>=2||prob>=80),1,'>=']],
        ['BOARD_MEMBERSHIP_HISTORICAL_AVAILABILITY_AND_CLASSIFY_ROLES_NOT_CERTIFIED','RANK_TRIM_AND_JUNK_NAME_INTERNALS_NOT_EXPANDED'],
        {sector:c.sec,leader:c.leader?{code:c.leader.code,name:c.leader.name,limitUpCount:c.leader.limitUpCount}:null,
          sectorZT:c.arr.length,sectorMainInflow:sectorFlow?.value??null,sectorFlowAt:sectorFlow?.quoteAt??null,
          mainPct,mainInflow,fundsSourceAt:mainInflow!=null?s.fundsSourceTimestamp:null,floatCap:s.floatCap??null,staleBoard:false,
          scoreRules:{base:35,heightWeight:6,heightCap:18,sectorCountWeight:4,sectorCap:16,goldenRange:[2,6],goldenPoints:8,otherPoints:4,flowWeight:1.5,flowCap:12,sectorFlowBonus:5,clamp:[30,92]}});
    }
  }
  out.sort((a, b) => b.prob - a.prob);
  publication.boardChecks=boardChecks;
  if (!boardQuotePublicationCurrent(publication)) { return; }
  if (!out.length && (coverage.missing || coverage.unavailableBoards || coverage.unjudged)) {   return; }
  const publishedAt=now;
  if(publishedAt>publication.validUntil){return;}
  return {time:new Date(now+28800000).toISOString().slice(11,19),items:finishBoardRows(out,coverage),quoteCoverage:coverage,
    stockSnapshotVersion:publication.version,stockSnapshotAt:publication.at,publishedAt,baseResearchUntil:publication.validUntil};

}
 const read=fn=>{
  const missing=['需同批行情、板块资金、成分原件、龙头及日线'];
  if(!S.boardMembers?.size||!S.sectors?.length||!S.ztBySector||
     (Object.keys(S.ztBySector).length?!S.ztPool?.length:fn===computeBuZhang))return {items:[],status:'unavailable',missing};
  const r=fn(),c=r?.quoteCoverage;
  if(!c)return {items:[],status:'insufficient',missing};
  const partial=!!(c.unavailableBoards||c.unjudged||c.missing||
   r.items.some(item=>item.boardLink.status!=='observed'));
  return {...r,status:partial?'partial':'complete',missing:partial?missing:[]};
 };
 return {pre:read(preBreakoutInner),buzhang:read(computeBuZhang)};
}
module.exports={evaluateBoards};
