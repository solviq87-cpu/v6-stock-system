'use strict';
// f70ee237 V6_BO/server.js 6061–6071, 6205–6554. The existing owner
// worker supplies one immutable market generation, including receipts.
// No account, trading, acquisition or publication code is executed here.
const A=require('../../analysis'),BAZI=require('../../bazi');
const {createFusion}=require('./relay-fusion');
const {annotateSignalConditions:annotate}=require('./relay-factors');
const {capTooSmall,sectorOfStock,reviewSnapshotFields,fundsNumber}=require('./auction-common');
const {winLabel,winShort,scoreNoteOf,listedDaysAgo,signTxt,signNum}=require('./ranked-common');
const {prescreenCandidates,twoDayTurnover,scanCoverage,reconcileScanCoverage}=require('../core/candidate-scan-coverage');
const {createCandidateFundReview}=require('../core/candidate-fund-evidence');
const radarScoreVersion=require('node:crypto').createHash('sha256')
 .update(require('node:fs').readFileSync(require.resolve('../../bazi.js')))
 .update(require('node:fs').readFileSync(require.resolve('../../analysis.js'))).digest('hex');
function fundsWindowSum(rows, count, fields = ['main']) {
  if (!Array.isArray(rows) || rows.length < count) return null;
  const window = rows.slice(-count);
  if (!window.every(row => row && fields.every(field => fundsNumber(row[field]) !== null))) return null;
  return window.reduce((sum, row) => sum + fields.reduce((subtotal, field) => subtotal + row[field], 0), 0);
}
function applyObservedFunds(stock, flow) {
  stock.mainInflow = fundsNumber(flow.today); stock.mainPct = fundsNumber(flow.pct);
  for (const field of ['superNet', 'bigNet', 'midNet', 'smallNet']) stock[field] = fundsNumber(flow[field]);
  stock.fundsSource = flow.upstream === 'eastmoney' ? 'eastmoney' : null;
  stock.fundsMethod = flow.fundsMethod || null;
  stock.fundsUnit=flow.fundsUnit!=null&&flow.unit!=null&&flow.fundsUnit!==flow.unit?null:(flow.fundsUnit??flow.unit??null);
  stock.fundsRetrievedAt = fundsNumber(flow.retrievedAt);
  stock.fundsSourceTimestamp = fundsNumber(flow.sourceTimestamp);
}

function rebuildPool(S,now,{roster,listing,policyName,baseResearch,gaps}){
  const {day:tradeKey,stocks:universe,stocksAt:universeReceivedAt,model:scanModel}=S;
  const baseAt=baseResearch?now:null;
  const {laProb,laWhy}=createFusion(S,now);
  const annotateSignalConditions=(...args)=>annotate(...args,now);
  const scanUniverse=listing?universe.filter(row=>roster.codes.has(row?.code)).map(row=>({...row,name:policyName(row),listedDate:roster.listedDates.get(row.code)})):universe;
  const {all,set,exclusions:prescreenExclusions,reconcileFunds}=prescreenCandidates(scanUniverse,{baseAt,sourceAt:universeReceivedAt,publicationAt:baseAt===null?now:null,tradeDay:tradeKey,isJunkName:A.isJunkName,listedDaysAgo:date=>listedDaysAgo(date,universeReceivedAt),capTooSmall});

  const flowMiss=[...set.keys()].filter(code=>!S.fundDays.has(code));
  const poolFlowBatch=S.poolFlowBatch;
  const fundReview=createCandidateFundReview({
    day:tradeKey,asOf:now,eligible:flowMiss,batch:poolFlowBatch});
  const flowRanking=reconcileFunds(fundReview,applyObservedFunds);

  const missing=new Set(gaps);
  if(prescreenExclusions['base-quote-unavailable'])missing.add('缺少可用于选股的原始报价');
  if(['invalid-code','duplicate-source-security','missing-name','source-conflict','synthetic-or-simulated','price-unavailable']
    .some(key=>prescreenExclusions[key]))missing.add('同批次身份、价格或来源冲突');
  if(!all.length)missing.add('可判定的主板候选');
  if(flowRanking.conflicts)missing.add('资金证据冲突');
  const codes=[...set.keys()];
  const t2 = [];
  for (const s of set.values()) {
    const k=S.klines.get(s.code);

    if(s.imported||s.readOnlyBackup||!k||k.rows.at(-1)?.date!==tradeKey||k.rows.length<5||!Number.isFinite(s.pct)||
        !k.rows.slice(-90).every(row=>Number.isFinite(row.pct))){
      missing.add('同股同日前复权日线、真实涨幅');continue;
    }
    if(!(s.floatCap>0)){
      missing.add('人民币流通市值');continue;
    }
    if(!Number.isSafeInteger(s.quoteAt)||!Number.isSafeInteger(s.receivedAt)||
       s.receivedAt<s.quoteAt||s.receivedAt>universeReceivedAt){
      missing.add('同批次报价和接收时间');continue;
    }
    const t2d=twoDayTurnover(s,k?.rows,tradeKey);

    if(t2d===null)missing.add('两日换手率');
    if(t2d!==null)t2.push({s,t2d,k});
  }
  t2.sort((a, b) => b.t2d - a.t2d);
  const total = t2.length;
  const fundWindows=new Map();
  const scored = [];
  for (let i = 0; i < t2.length; i++) {
    const { s, k, t2d } = t2[i];
    const profitRatio = A.calcProfitRatio(k.rows);
    const zt90 = k.rows.slice(-90).filter(r => A.isLimitUp(s.code, s.name, r.pct)).length;
    const zt5 = k.rows.slice(-5).filter(r => A.isLimitUp(s.code, s.name, r.pct)).length;
    const { score, detail, basis: _scoreBasis } = A.scoreStock({
      rows: k.rows, profitRatio, turnoverRank2d: i + 1, total,
      mainPct: s.mainPct, pct: s.pct, zt90, zt5
    });
    const last5 = k.rows.slice(-5);
    const paths = [], pathWhy = {};
    const conditionPathInputs=[];
    const pushPath = (nm, why) => { paths.push(nm); pathWhy[nm] = why; };
    const prTxt = profitRatio == null ? '未知' : (profitRatio * 100).toFixed(0) + '%';
    const ma5 = +(last5.reduce((s2, r) => s2 + r.close, 0) / 5).toFixed(2);
    const up5 = last5.filter(r => r.pct > 0).length;
    if (profitRatio >= 0.7 && up5 >= 3) pushPath('温和连阳', `获利盘${prTxt}、近5日${up5}根阳线`);
    if (profitRatio >= 0.7 && i < 300) pushPath('高换手', `两日平均换手${t2d.toFixed(2)}%、排${i + 1}/${total}名`);
    if (profitRatio >= 0.85 && zt90 >= 2) pushPath('涨停基因', `${winLabel('zt90', k.rows.length)}内${zt90}次涨停${winShort('zt90', k.rows.length)}、获利盘${prTxt}`);
    if (k.rows.length >= 8) {
      const last8 = k.rows.slice(-8);
      const smallUp = last8.filter(r => r.pct > 0 && r.pct <= 5).length;
      const cum8 = last8.reduce((s2, r) => s2 + r.pct, 0);
      conditionPathInputs.push({path:'碎阳向上',kind:'alternative-all',rules:[[smallUp,5,'>='],[cum8,2,'>='],[cum8,15,'<='],[s.price,ma5,'>']],
        windowPct:last8.map(r=>r.pct),maxDailyPulse:6,smallUpDefinition:{minExclusive:0,maxInclusive:5}});
      if (smallUp >= 5 && cum8 >= 2 && cum8 <= 15 && !last8.some(r => r.pct > 6) && s.price > ma5)
        pushPath('碎阳向上', `近8日${smallUp}根小阳、累计${signTxt(cum8)}${cum8.toFixed(1)}%、无单日>6%脉冲、站上5日线${ma5}`);
    }
    if (k.rows.length >= 30) {
      const low95Rows = k.rows.slice(-95);
      const low95N = low95Rows.length;
      const low95 = Math.min(...low95Rows.map(r => r.low));
      const cum3 = k.rows.slice(-3).reduce((s2, r) => s2 + r.pct, 0);
      const volT = k.rows[k.rows.length - 1].volume, volY = k.rows[k.rows.length - 2].volume;
      conditionPathInputs.push({path:'低位启动',kind:'alternative-all',windowCount:low95N,rules:[[low95,0,'>'],[low95>0?s.price/low95:null,1.2,'<'],[cum3,4,'>'],[volY,0,'>'],[volT,volY*1.5,'>='],[s.price,ma5,'>']]});
      if (low95 > 0 && s.price / low95 < 1.2 && cum3 > 4 && volY > 0 && volT >= volY * 1.5 && s.price > ma5)
        pushPath('低位启动', `距${winLabel('low95', low95N)}低点仅${signNum(((s.price / low95 - 1) * 100), "%")}${winShort('low95', low95N)}、3日累涨${cum3.toFixed(1)}%、今日量能${(volT / volY).toFixed(1)}倍`);
    }
    const macd = A.calcMACD(k.rows);
    if (macd && macd.gold && macd.aboveWater)
      pushPath('MACD水上金叉', `DIF${(+macd.dif).toFixed(3)}上穿DEA${(+macd.dea).toFixed(3)}、零轴上方多头`);
    const wk = A.weeklyCross(k.rows);
    if (wk && wk.gold) pushPath('周线金叉', `周线MA5(${wk.ma5})上穿MA10(${wk.ma10})、中期趋势转多`);
    const hp = A.hengPanFangLiang(k.rows);
    if (hp && hp.ok) pushPath('横盘放量', `前10日振幅仅${hp.amp}%(平台整理)、今日量能${hp.volRatio}倍`);
    if (profitRatio != null && profitRatio < 0.11) pushPath('筹码峰<11%', `获利盘${(profitRatio * 100).toFixed(1)}%、低位筹码高度集中`);
    const {window:fd,evidence:poolFunds}=fundReview.review(s,S.fundDays.get(s.code),S.flow5d.get(s.code));
    if(fd.length)fundWindows.set(s.code,fd);
    if (fundsWindowSum(fd, 3, ['main', 'big', 'super']) !== null) {
      const weightedFlow = fd.slice(-3).reduce((a, d) => a + d.main * 0.6 + d.big + d.super, 0);
      const bigSuperNet3 = fundsWindowSum(fd, 3, ['big', 'super']);
      const cum3p = k.rows.slice(-3).reduce((a, r) => a + r.pct, 0);
      conditionPathInputs.push({path:'主力吸筹',kind:'alternative-all',rules:[[weightedFlow,0,'>'],[cum3p,6,'<']],rawFundsWindow:fd.slice(-3),mainWeight:0.6,bigWeight:1,superWeight:1,bigSuperNet3});
      if (weightedFlow > 0 && cum3p < 6)
        pushPath('主力吸筹', `3日大单+超大单净额${Math.round(bigSuperNet3 / 1e4)}万（供应商订单大小口径）、同期股价仅涨${cum3p.toFixed(1)}%`);
    }
    if (Number.isFinite(s.mainPct) && s.mainPct >= 8 && s.pct > 0 && s.pct < 7)
      pushPath('大单流入', `当日主力净占比${(+s.mainPct).toFixed(1)}%、净额${fundsNumber(s.mainInflow) === null ? '未知' : Math.round(s.mainInflow / 1e4) + '万'}、涨幅${(+s.pct).toFixed(2)}%未过热`);
    const focused = paths.length > 0 && !last5.some(r => A.isSurgeDay(s.code, s.name, r.pct, 1));

    const {adjustment:chipAdj,description:chipVolTxt}=require('../core/quant-history-conditions')
      .quantAdjustment(A,k.rows,s.price,k.priceBasis||k.adjust||null);
    const scoreAdj = Math.max(0, Math.min(100, Math.round((score + chipAdj) * 10) / 10));
    scored.push({
      ...reviewSnapshotFields(s,S,now),
      code: s.code, name: s.name, price: s.price, pct: s.pct,
      turnover: s.turnover, mainInflow: s.mainInflow, mainPct: s.mainPct, candidateFlow:s.candidateFlow,
      floatCap: s.floatCap, profitRatio: profitRatio == null ? null : +(profitRatio * 100).toFixed(1),
      poolFunds, zt90, score: scoreAdj, detail, paths, pathWhy, focused,
      chipAdj, chipVol: chipVolTxt, chipVolMiss: chipVolTxt ? null : 'K线样本不足（筹码需≥30根/量能需≥12根）·未作结论',
      basis: _scoreBasis, scoreNote: scoreNoteOf(scoreAdj, _scoreBasis),
      zt90Txt: winLabel('zt90', k.rows.length) + winShort('zt90', k.rows.length)
    });
    annotateSignalConditions(scored[scored.length-1],'rebuildPool.score',[
      ['price','原行价格',s.price,0,'>'],['kline-count','评分可得K线',k.rows.length,5,'>=']],
      ['PRESELECTION_RANK_UNION_AND_EXTERNAL_PATH_INTERNALS_NOT_FULLY_EXPANDED','SCORESTOCK_CHIP_WEEKLY_MACD_INTERNALS_NOT_EXPANDED'],
      {turnover2d:t2d,turnoverRank:i+1,universeCount:total,rawScore:score,chipAdj,scoreAfterChip:scoreAdj,detail,paths,pathWhy,profitRatio,zt90,zt5,
        evaluationBars:k.rows,additionalPathInputs:conditionPathInputs,externalPathResults:{macd,weekly:wk,hengPan:hp},
        alternativePathPredicates:[{path:'温和连阳',all:[[profitRatio,0.7,'>='],[up5,3,'>=']]},
          {path:'高换手',all:[[profitRatio,0.7,'>='],[i,300,'<']]},{path:'涨停基因',all:[[profitRatio,0.85,'>='],[zt90,2,'>=']]},
          {path:'筹码峰<11%',all:[[profitRatio,0.11,'<']]},{path:'大单流入',all:[[s.mainPct,8,'>='],[s.pct,0,'>'],[s.pct,7,'<']]}]});
  }
  const byScore = (a, b) => (b.focused - a.focused) || (b.score - a.score) || ((b.profitRatio || 0) - (a.profitRatio || 0));
  const byFinal = (a, b) => Number(b.selectionEvidenceStatus === 'sufficient') - Number(a.selectionEvidenceStatus === 'sufficient') || (b.focused - a.focused) || ((b.bazi ? b.bazi.total : 0) - (a.bazi ? a.bazi.total : 0)) || (b.score - a.score) || String(a.code).localeCompare(String(b.code));
  scored.sort(byScore);
  if(S.learn?.paths&&Object.keys(S.learn.paths).length&&
    (!Number.isSafeInteger(S.learn.updatedAt)||S.learn.updatedAt>now||
     !Object.values(S.learn.paths).every(path=>path?.adj==null||Number.isFinite(path.adj)))){
    missing.add('既有学习记录时点或调整值');
  }else if(S.learn?.paths&&Object.keys(S.learn.paths).length){
    for (const c of scored) {
      const adjs = (c.paths || []).map(pp => (S.learn.paths[pp] || {}).adj).filter(v => v != null && v !== 0);
      if (adjs.length) {
        c.learnAdj = Math.max(-15, Math.min(15, +adjs.reduce((acc, v) => acc + v, 0).toFixed(1)));
        c.score = Math.max(0, Math.min(100, Math.round((c.score + c.learnAdj) * 10) / 10));
      }
    }
  }
  const LOW_PATHS = ['筹码峰<11%', '低位启动', '周线金叉'];
  for (const c of scored) {
    if (c.paths.some(p => LOW_PATHS.includes(p))) {
      c.lowBonus = 8;
      c.score = Math.min(100, Math.round((c.score + c.lowBonus) * 10) / 10);
    }
  }
  const laBase = (scanModel && scanModel.base) || 0;   // 0 = 模型还没学出来（首次启动/刚重建），这步整段跳过
  const laRowsCache = new Map(t2.map(({s,k})=>[s.code,k.rows]));
  for (const c of scored) {
    if (laBase <= 0) break;
    const rows = laRowsCache.get(c.code);
    if (!rows || rows.length < 6) continue;
    const pr = laProb(c.code, c.name, rows, 'up3');
    if (!pr) continue;
    c.laP = +(pr.p * 100).toFixed(1);                 // 自学给的次日涨≥3%概率
    c.laBase = +(pr.base * 100).toFixed(1);           // 全市场基准
    c.laWhy = laWhy(pr, 2);
    const adv = (pr.p - pr.base) * 100;               // 相对基准的溢价（百分点）
    c.laAdj = Math.max(-7, Math.min(15, +Math.round(adv * 0.8 * 10) / 10));
    c.score = Math.max(0, Math.min(100, Math.round((c.score + c.laAdj) * 10) / 10));
  }
  scored.sort(byScore);
  const fund3dOf = c => {
    if(c.poolFunds)return c.poolFunds;
    const absent=!S.fundDays.has(c.code)&&!S.flow5d?.has(c.code);
    return {status:absent?'missing':'rejected',total:null,blocked:!absent};
  };
  const POOL_CAP = 50;           // 精选池上限
  const POOL_BAZI_WINDOW = 80;   // 八字闸门评估窗：比池上限宽，留出被闸门踢掉后的回填余量
  let picked = scored.filter(c => {
    const funding=fund3dOf(c),f3=funding.total;
    const fundIn = !funding.blocked&&((c.mainInflow || 0) > 0 || (f3 != null && f3 > 0));
    const missingMultiDay=funding.status==='missing';
    const VP_PATHS = ['碎阳向上', '低位启动', '横盘放量', '主力吸筹', 'MACD水上金叉', '周线金叉', '筹码峰<11%', '大单流入'];
    const vpNew = c.paths.some(p => VP_PATHS.includes(p));
    annotateSignalConditions(c,'rebuildPool.selection',[
      ['score','本次首选分支评分门',c.score,vpNew&&c.score>=58?58:65,'>='],
      ['funding-branch','本次资金或原缺失放行分支',Number(vpNew&&c.score>=58?(fundIn||missingMultiDay):fundIn),1,'==='],
      ...(!(vpNew&&c.score>=58)?[['focus-or-path','常规聚焦或形态门',Number(c.focused||c.paths.length>0),1,'===']]:[])],
      ['VP_OR_REGULAR_OR_FALLBACK_BRANCH_MUST_BE_READ_WITH_INPUTS','BAZI_AND_LEARNALL_INTERNALS_NOT_EXPANDED'],
      {branchUsed:vpNew&&c.score>=58?'volume-price':'regular',vpNew,fundIn,todayFlow:c.mainInflow??null,multiDayFlow:f3,
        funding,missingMultiDayAllowed:vpNew&&c.score>=58&&missingMultiDay,focused:c.focused,paths:c.paths,score:c.score,learnAdj:c.learnAdj??null,lowBonus:c.lowBonus??null,laAdj:c.laAdj??null,laP:c.laP??null,laBase:c.laBase??null});
    if (vpNew && c.score >= 58) return fundIn || missingMultiDay;
    return fundIn && c.score >= 65 && (c.focused || c.paths.length > 0);
  });
  const conditionFallbackTriggered = !picked.length;
  if (!picked.length) picked = scored.filter(c => !fund3dOf(c).blocked && ((c.mainInflow || 0) > 0 || c.paths.length > 0) && c.score >= 70); // 兜底：高分或命中任一形态
  for(const c of picked)annotateSignalConditions(c,'rebuildPool.fallback-context',conditionFallbackTriggered?[
    ['fallback-score','本次兜底分支评分门',c.score,70,'>=']]:[],[],{fallbackTriggered:conditionFallbackTriggered,poolBaziWindow:POOL_BAZI_WINDOW,poolCapacity:POOL_CAP});
  picked = picked.slice(0, POOL_BAZI_WINDOW);
  for (const c of picked) { // 补充三日主力净流入（万元）供面板展示
    const funding=fund3dOf(c);
    if (funding.days===3) c.fund3dSum = +(funding.total / 1e4).toFixed(0);
  }
  for (const c of picked) {
    try {
      const kk = S.klines.get(c.code);
      const rows = kk && kk.rows;
      if (!rows || rows.length < 25) { c.baziMiss = `K线仅${rows ? rows.length : 0}根（<25）·八字闸门未执行`; c.selectionEvidenceStatus = 'incomplete'; continue; }
      const sec = sectorOfStock({ code:c.code,name:c.name },S,now);
      const ztArr = (S.ztBySector || {})[sec] || [];
      const leaderPct = ztArr.length ? Math.max(...ztArr.map(z => +z.pct || 0)) : null;
      const r = BAZI.evaluate({
        code: c.code, name: c.name, rows, price: c.price,
        fundDays: fundWindows.get(c.code), mainInflow: c.mainInflow, floatCap: c.floatCap,
        sectorInfo: {
          secZT: ztArr.length,
          streak: null,  // 今日主线排名不能证明连续两日上榜；保留未知，不编造历史。
          leaderPct
        }
      });
      c.bazi = { version:radarScoreVersion, scoreWeights:r.scoreWeights, scoreCap:r.scoreCap, total: r.total, stage: r.stage, verdict: r.verdict, line: r.line, advise: r.advise,
        scoreKind: r.scoreKind, calibrationCertified: false, evidenceComplete: r.evidenceComplete,
        actionable: r.actionable, coverage: r.coverage, fundsEvidence: r.dims.fund.fundsEvidence || null };
      c.selectionEvidenceStatus = r.coverage.criticalMissing.length ? 'incomplete' : 'sufficient';
      c.baziDims = {
        trend: r.detail.trend, fund: r.detail.fund, position: r.detail.position, support: r.detail.support
      };
      c.baziWhy = { trend: r.dims.trend.why, fund: r.dims.fund.why, position: r.dims.position.why, support: r.dims.support.why };
      if (r.insufficient) c.baziMiss = r.insufficient;
    } catch { c.baziMiss = '八字计算失败·闸门未执行'; c.selectionEvidenceStatus = 'incomplete'; /* 单只算不出来不影响整池，但必须留痕 */ }
  }
  const baziBlocked = c => !!(c.bazi && (c.bazi.stage === '高位加速' || c.bazi.stage === '破位整理'));
  const baziUnknown = c => !c.bazi || c.selectionEvidenceStatus === 'incomplete';
  const unjudgedN = picked.filter(baziUnknown).length;
  picked = picked.filter(c => !baziBlocked(c));
  for(const c of picked)annotateSignalConditions(c,'rebuildPool.bazi',[],['BAZI_INNER_THRESHOLDS_AND_SAFE_FALLBACK_NOT_EXPANDED'],
    {bazi:c.bazi||null,baziDims:c.baziDims||null,baziMiss:c.baziMiss||null,excludedStages:['高位加速','破位整理']});
  if (!picked.length) {
    function rankFallback(scored) {
      const safe = scored.filter(c => !baziBlocked(c) && !baziUnknown(c)).sort(byFinal).slice(0, 20);
      return safe;
    }
    const safe = rankFallback(scored.filter(c => !fund3dOf(c).blocked));
    if (safe.length) {
      picked = safe;
    } else {
      picked = [];
    }
  }

  for(const c of picked)annotateSignalConditions(c,'rebuildPool.final-bazi',[],['BAZI_INNER_THRESHOLDS_AND_SECONDARY_FALLBACK_NOT_EXPANDED'],
    {bazi:c.bazi||null,baziDims:c.baziDims||null,baziMiss:c.baziMiss||null,excludedStages:['高位加速','破位整理'],poolCapacity:POOL_CAP});
  picked.sort(byFinal);
  picked = picked.slice(0, POOL_CAP);

  const stages=new Map();
  const coverage=scanCoverage({universe,prescreened:codes,scored},stages);
  reconcileScanCoverage(coverage,stages,{listing,published:picked});
  if(unjudgedN)missing.add('八字评分关键证据');
  if(scored.some(c=>!c.poolFunds?.days))missing.add('多日资金确认');
  if(scored.some(c=>c.poolFunds?.blocked))missing.add('异常或撤销的资金凭证');
  if(S.ztDayProbed!==true||S.ztDay!==tradeKey.replaceAll('-','')||!S.ztBySector)missing.add('同日涨停板块资料');
  const ranked={items:picked,status:!scored.length?'insufficient':missing.size?'partial':'complete',
    missing:[...missing],coverage,prescreenExclusions,scored:scored.length,flowRanking};
  return {ranked,t2};
}
module.exports={rebuildPool,fundsWindowSum,applyObservedFunds};
