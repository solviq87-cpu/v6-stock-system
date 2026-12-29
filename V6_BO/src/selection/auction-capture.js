'use strict';
// f70ee237 V6_BO/server.js:7052–7293, 7309, 7374–7476, 7506–7624.
// Data acquisition belongs to the market adapter. Only its dated batch can
// populate the original in-memory scope witness. No archives are re-certified.
const A=require('../../analysis');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {tradeDay}=require('../core/settled-calendar');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {projectTicks}=require('../core/fourteen-inputs');
const {auctionSourceRows}=require('../core/auction-source-rows');
const {rememberOpeningScope}=require('../core/auction-resonance-basis');
const {policyNames}=require('./ranked-roster');
const {listedDaysAgo}=require('./ranked-common');
const {numNeutral,fundsNumber,reviewSnapshotFields,previousDay}=require('./auction-common');
const {buildZTRoleMap,themeStrengthOf}=require('./relay-theme');
const {annotateSignalConditions}=require('./relay-factors');
function auctionPhase(now) {
  const d=new Date(now+28800000);
  const wd = d.getUTCDay();
  if (wd < 1 || wd > 5) return 0;
  if (!tradeDay(aShareCalendarDate(now))) return 0;
  const s = d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds();
  if (s >= 9 * 3600 + 15 * 60 && s < 9 * 3600 + 20 * 60) return 1;
  if (s >= 9 * 3600 + 20 * 60 && s < 9 * 3600 + 25 * 60) return 2;
  if (s >= 9 * 3600 + 25 * 60 && s < 9 * 3600 + 30 * 60) return 3;
  return 0;
}
function auctionPxOf(s, ph) {
  if (ph === 1 || ph === 2) return { px: s.price > 0 ? s.price : (s.open > 0 ? s.open : 0), src: '虚拟匹配价' };
  return { px: s.open > 0 ? s.open : (s.price > 0 ? s.price : 0), src: '开盘价' };
}
function auctionBlocked(s,now) {
  const n = String(s.name || '');
  if (A.isJunkName(n)) return 'ST/退市股（模型不适用）';
  const ago = listedDaysAgo(s.listedDate,now);
  if (ago != null && ago < 60) return '次新股（上市不足60日）';
  return '';
}
function ztDayTag(d,day) {
  const s = String(d || '');
  if (!/^\d{8}$/.test(s)) return '';
  const t = day.replaceAll('-','');
  if (t && s === t) return '今日';
  const pv = String(previousDay(day)||'').replaceAll('-','');
  if (pv && s === pv) return '昨日';
  return `${s.slice(4, 6)}-${s.slice(6, 8)}`;   // 更早的：直接把日期写出来，不用相对词
}
function auctionMktGate(upRatio) {
  if (upRatio == null || !isFinite(upRatio)) return 1;
  if (upRatio < 0.35) return 0.55;   // 普跌（上涨家数<35%）：强降权，宁漏勿重
  if (upRatio < 0.5) return 0.8;     // 偏弱（35%~50%）：温和降权
  return 1;                          // 正常/强势环境不降权
}
function auctionResonanceAdj(secZT) {
  if (secZT == null) return 0;
  return (secZT < 2) ? -8 : 0;
}
function auctionTrapOf(ticks, preClose) {
  if (!ticks || !ticks.bars || ticks.bars.length < 4) return { trap: false, score: 0, why: '' };
  const bars = ticks.bars, pre = (preClose && isFinite(preClose)) ? preClose : null;
  if (pre == null) return { trap: false, score: 0, why: '' };
  const before = bars.filter(b => b.t < '09:20'), after = bars.filter(b => b.t >= '09:20');
  if (!before.length || !after.length) return { trap: false, score: 0, why: '' };
  const beforeHigh = Math.max.apply(null, before.map(b => b.high || b.price));
  const afterLast = after[after.length - 1].price;
  const beforeGain = (beforeHigh - pre) / pre;
  const drop = (beforeHigh - afterLast) / (beforeHigh || 1);
  if (beforeGain >= 0.05 && drop >= 0.015) {
    return { trap: true, score: +(drop * 100).toFixed(1), why: `竞价指示价波动：9:20前冲高+${(beforeGain * 100).toFixed(1)}%→9:20后回落${(drop * 100).toFixed(1)}%` };
  }
  return { trap: false, score: 0, why: '' };
}
function auctionScoreOf(x, ctx) {
  const c = ctx || {};
  const why = [], risk = [], factors = [];
  let s = 0;
  const p = x.auctionPct || 0;
  if (p >= 2 && p <= 5.5) { s += 10; why.push(`竞价${p}%黄金区`); factors.push('竞价涨幅黄金区'); }
  else if (p > 5.5 && p <= 7) { s += 8; why.push(`竞价${p}%强势高开`); factors.push('竞价涨幅强势'); }
  else if (p > 7 && p <= 9) { s += 5; why.push(`竞价${p}%高位`); factors.push('竞价涨幅高位'); }
  else if (p > 9) { s += 2; why.push(`竞价${p}%近一字`); factors.push('竞价涨幅近一字'); risk.push('竞价近乎一字，开盘可能买不进'); }
  else { s += 4; why.push(`竞价${p}%温和`); factors.push('竞价涨幅温和'); }
  const q = (c.amtRank && c.amtRank.get(x.code));
  const pctile=Number.isInteger(q)&&q>=0&&c.n>q?q/c.n:null;
  if(pctile===null){
    risk.push('竞价额排名未知');
  }else{
    const amtScore=pctile<0.01?25:pctile<0.05?20:pctile<0.15?14:pctile<0.35?8:2;
    s+=c.amtReliable?amtScore:Math.round(amtScore*0.5);
    const percentile=pctile<0.01?1:pctile<0.05?5:pctile<0.15?15:pctile<0.35?35:null;
    if(percentile){const tag='本批金额居前'+percentile+'%';factors.push(tag);why.push(tag);}
  }
  if(p>7){
    if(pctile!==null&&pctile>0.05){s-=14;risk.push('高开量能不足，注意冲高回落');}
    else risk.push('高开较多，注意冲高回落');
  }
  const {mainPct:mp,mainInflow}=x.auctionFundsEvidence?x:{};
  if(Number.isFinite(mp)&&mp>0){s+=Math.min(+(mp*1.8).toFixed(1),15);why.push(`供应商大单净占比${mp.toFixed(1)}%`);factors.push('竞价大单净流入');}
  else if(Number.isFinite(mainInflow)&&mainInflow<0){s-=8;risk.push('供应商统计大单净流出');factors.push('竞价大单净流出');}
  else if(Number.isFinite(mp)&&Number.isFinite(mainInflow)){s-=6;risk.push('本批未见正向大单占比');factors.push('缺竞价抢筹');}
  else risk.push('竞价资金证据待核验');
  if (x.trap) { s -= 22; risk.push(x.trapWhy || '竞价指示价冲高回落'); factors.push('竞价指示价冲高回落'); }
  const r = (c.roleOf && c.roleOf.get(x.code));
  if (r&&Number.isSafeInteger(r.secZT)&&r.secZT>0) {
    s += Math.min(r.secZT * 3, 12); why.push(`${r.sector}${ztDayTag(r.secZTDay,c.day)}${r.secZT}只涨停`);
    const _ztToday = !!r.secZTDay && r.secZTDay === c.day.replaceAll('-','');
    factors.push(_ztToday ? '今日板块涨停效应' : '昨日板块涨停效应');
    if (r.role === 'leader') { s += 14; why.push('板块龙头地位'); factors.push('板块龙头'); }
    else if (r.role === 'deputy') { s += 10; why.push('板块龙二'); factors.push('板块龙二'); }
    else if (r.role === 'mid') { s += 8; why.push('板块中军'); factors.push('板块中军'); }
    if (r.lb >= 2) { s += Math.min((r.lb - 1) * 6, 16); why.push(`${r.lb}板连板惯性`); factors.push('连板惯性'); }
    if ((r.secZT || 0) < 2) { s += auctionResonanceAdj(r.secZT); risk.push('板块共振弱·孤板高开易一日游'); factors.push('板块共振弱'); }
  }
  const fc = x.floatCap || 0;
  if (fc >= 5e11) { s -= 16; why.push('流通盘超大·剔除拉升弹性'); factors.push('大盘股折价'); }
  else if (fc >= 2e11) { s -= 14; why.push('大盘·拉升需资金量大'); factors.push('大盘股折价'); }
  else if (fc >= 1e11) { s -= 13; why.push('中大盘·弹性偏弱'); factors.push('中大盘折价'); }
  else if (fc >= 3e10) { s -= 12; why.push('大市值·封板弹性弱'); factors.push('大市值折价'); }   // ← kv 轮实证补档
  else if (fc > 0 && fc < 5e9) { s += 12; why.push('小盘易拉升'); factors.push('小盘易拉'); }
  else if (fc > 0 && fc < 3e10) { s += 6; why.push('中小盘弹性好'); factors.push('中小盘'); }
  return { score: Math.max(0, Math.min(Math.round(s), 100)), factors, risk, why };
}
const AUCZT_PROB_CEIL = 45;
function aucztProbClamp(p) {
  if (p == null || !isFinite(p)) return p;      // 判不出来照原样返回（不拿 0/9 冒充）
  return Math.max(2, Math.min(Math.round(p), AUCZT_PROB_CEIL));
}
function inferZTProb(S,now) {
  if (!S.auction || !S.auction.strong) return;
  const paths = (S.learn && S.learn.paths) || {};
  const out = [];
  const _up = (S.breadth && typeof S.breadth.upRatio === 'number') ? S.breadth.upRatio : null;
  for (const x of S.auction.strong) {
    const sc = numNeutral('auctionScore', x.score);
    let prob;
    if (sc < 45) prob = 2 + sc * 0.2;
    else if (sc < 50) prob = -28 + sc * 0.9;
    else if (sc < 55) prob = -65 + sc * 1.8;
    else prob = -95 + sc * 2.4;
    const conditionMappedProb=prob;
    const conditionFactorInputs=(x.factors||[]).map(factor=>({factor,entry:paths[factor]||null}));
    let adj = 0;
    for (const f of (x.factors || [])) { const pv = paths[f]; if (pv && pv.adj) adj += pv.adj * 0.8; }
    prob += adj;
    if ((x.risk || []).some(r => /冲高回落/.test(r))) { prob *= 0.72; }
    const _mk = auctionMktGate(_up);
    if (_mk < 1) prob *= _mk;
    const _mood = S.marketMood;
    const _adv = _mood && _mood.advice;
    const _moodMul = _adv === '空仓' ? 0.6 : _adv === '减仓' ? 0.85 : _adv === '加仓' ? 1.05 : 1;
    if (_moodMul !== 1) prob *= _moodMul;
    const _th = themeStrengthOf({ sector: x.sector || '', reason: (x.why || []).join(' ') },{state:S,now});
    const _thKnown = !!(_th && !_th.incomplete && _th.theme && _th.theme !== '未知');
    const _ps = _thKnown ? (S.themePersistence?.[_th.theme]??{grade:null}) : { score: 0, grade: null, contLb: 0, maxLb: 1 };
    const thMul = !_thKnown ? 1 : (_th.grade === '强' ? 1.06 : _th.grade === '中' ? 1.0 : 0.92);
    prob *= thMul;
    if (_thKnown && Array.isArray(x.factors)) {
      if (_th.grade === '强' && !x.factors.includes('题材梯队强')) x.factors.push('题材梯队强');
      if (_th.grade === '弱' && !x.factors.includes('题材梯队弱')) x.factors.push('题材梯队弱');
    }
    out.push({ ...reviewSnapshotFields(x,S,now), code: x.code, name: x.name, price: x.price, auctionPct: x.auctionPct,
      score: x.score, mainInflow: typeof x.mainInflow==='number'&&Number.isFinite(x.mainInflow)?x.mainInflow:null,
      prob: aucztProbClamp(prob), probKind: 'model-estimate', eventTarget: 'ztToday', calibrationCertified: false,
      reason: (x.why || []).join(' + ') || '竞价放量高开',
      risk: ((x.risk || []).concat(_mk < 1 ? ['市场偏弱·竞价信号降权'] : [])).join(' | '), factors: x.factors || [],
      theme: _thKnown ? _th.theme : null, themeStrength: _thKnown ? _th.grade : null,
      themeScore: _thKnown ? _th.score : null, persist: _thKnown ? _ps.grade : null });
    annotateSignalConditions(out[out.length-1],'inferZTProb',[
      ['phase-low','学习登记竞价阶段下界',S.auction.phase,1,'>='],['phase-high','学习登记竞价阶段上界',S.auction.phase,3,'<=']],
      ['AUCTION_SCORE_PRODUCER_AND_FACTOR_HISTORY_ORIGINAL_EVIDENCE_NOT_EXPANDED','THEME_AND_MOOD_INTERNALS_NOT_EXPANDED'],
      {scoreRaw:x.score,scoreUsed:sc,mappedValue:conditionMappedProb,factorInputs:conditionFactorInputs,factorWeight:0.8,factorAdjustment:adj,riskDiscount:0.72,
        beforeClamp:prob,afterClamp:out[out.length-1].prob,clamp:{min:2,max:AUCZT_PROB_CEIL},
        riskInput:x.risk,marketUpRatio:_up,marketMultiplier:_mk,moodAdvice:_adv,moodMultiplier:_moodMul,
        themeInput:_th,themeKnown:_thKnown,themeMultiplier:thMul,themePersistence:_ps,
        scoreMapping:[{upperExclusive:45,offset:2,slope:0.2},{upperExclusive:50,offset:-28,slope:0.9},{upperExclusive:55,offset:-65,slope:1.8},{upperExclusive:null,offset:-95,slope:2.4}]},now);
  }
  out.sort((a, b) => b.prob - a.prob);
  S.auction.ztProbMap = {};
  for (const x of out) S.auction.ztProbMap[x.code] = { prob: x.prob, reason: x.reason, risk: x.risk, score: x.score };
  S.auction.ztInfers = out.slice(0, 10); // 概率Top10（>55%的推送手机）
}

function captureAuction(S,now,publishedAt=now){
  const _ph=auctionPhase(now),_inAuction=_ph===1||_ph===2;
  if(!_ph||!Array.isArray(S.stocks)||!S.stocks.length||S.day!==aShareCalendarDate(now))return null;
  const sourceRows=auctionSourceRows(S.stocks,_ph,now,S.auctionTape);
  const roster=S.roster;
  const nameOf=policyNames(roster,now);
  const valid=sourceRows.map(row=>{
    if(!roster||roster.receivedAt>now)return row;
    const listedDate=roster.listedDates?.get(row.code);
    return {...row,name:nameOf(row),listedDate:listedDate||null,listingIdentityUnknown:!listedDate};
  });
  if(!valid.length)return null;
  const {mainFlowAtTick}=require('../core/quote-observation-view');
  let items = valid.map(s => {
    const pxo = auctionPxOf(s, _ph),snapshot=reviewSnapshotFields(s,S,now);
    const useFunds=s.auctionEvidenceKind==='provider-opening-field-before-continuous'&&s.quoteSource==='eastmoney'&&
      mainFlowAtTick(s,now);
    return {
      ...((_inAuction || _ph === 3) && s.price > 0 && pxo.px === s.price ? snapshot
        : {quoteAt:null,receivedAt:null,quoteSource:null,canNotify:false,quoteMode:'historical-open-price'}),
      code: s.code, name: s.name,auctionEvidenceKind:s.auctionEvidenceKind,
      preClose: s.preClose,
      auctionPct: +(((pxo.px - s.preClose) / s.preClose) * 100).toFixed(2),
      auctionAmount: Number.isFinite(s.amount)?s.amount:null,
      fourteenAuctionEvidence: { ...snapshot, code:s.code, quoteAt:s.quoteAt, receivedAt:s.receivedAt,
        quoteSource:s.quoteSource, quoteMode:s.quoteMode, price:s.price, amount:s.amount,
        pct:+(((pxo.px - s.preClose) / s.preClose) * 100).toFixed(2) },
      floatCap: fundsNumber(s.floatCap), turnover: fundsNumber(s.turnover),
      pct: s.pct, price: pxo.px, pxSrc: pxo.src,
      mainInflow: useFunds?s.mainInflow:null, mainPct: useFunds?s.mainPct??null:null,
      auctionFundsEvidence:useFunds?{source:s.fundsSource,method:s.fundsMethod,unit:s.fundsUnit,
        sourceAt:s.fundsSourceTimestamp,receivedAt:s.fundsRetrievedAt,checkedAt:now}:null,
      sector: s.sector || ''
    };
  });
  items = items.filter(x => A.isMainOrGEM(x.code));
  const _amtReliable = (_ph === 3);
  const _byAmt = items.filter(row=>Number.isFinite(row.auctionAmount)).sort((a,b)=>b.auctionAmount-a.auctionAmount);
  const _amtRank = new Map(); _byAmt.forEach((x, i) => _amtRank.set(x.code, i));
  const _ok = new Set(), _blockedArr = [];
  let _blocked = 0, _noLd = 0;
  for (const s of valid) {
    const missingDate=listedDaysAgo(s.listedDate,now)==null;
    if(missingDate)_noLd++;
    const b=s.listingIdentityUnknown?'未匹配当时证券名册':missingDate?'上市日期待核验':auctionBlocked(s,now);
    if(b){
      _blocked++;if(_blockedArr.length<12)_blockedArr.push({code:s.code,name:s.name,auctionEvidenceKind:s.auctionEvidenceKind,why:b});
      continue;
    }
    _ok.add(s.code);
  }
  let strong = items.filter(x => _ok.has(x.code) && x.auctionPct >= 1.5);
  if (strong.length < 20) strong = items.filter(x => _ok.has(x.code) && x.auctionPct > 0.5);
  const roleOf = buildZTRoleMap(S);

  if(_ph>=2)for(const x of strong.slice(0,40)){
    const tk=projectTicks(S.auctionTicks?.[x.code]?.data,x.code,S.day,now);
    if(!tk||marketEvidenceAdverse(tk)||tk.imported||!Array.isArray(tk.bars)||
       !['eastmoney-auction','tencent-auction'].includes(tk.quoteSource)||
       tk.quoteSource==='tencent-auction'&&(!Number.isSafeInteger(tk.preCloseQuoteAt)||
         tk.preCloseQuoteAt>tk.receivedAt||aShareCalendarDate(tk.preCloseQuoteAt)!==S.day)||
       tk.preClose!=null&&tk.preClose!==x.preClose)continue;
    if(tk.bars.some((b,i)=>marketEvidenceAdverse(b)||b?.imported||!/^09:(1[5-9]|2[0-5])$/.test(b?.t)||
       b.quoteAt!==Date.parse(S.day+'T'+b.t+':00+08:00')||b.quoteAt>tk.receivedAt||
       i>0&&b.quoteAt<=tk.bars[i-1].quoteAt||
       !(Number.isFinite(b.price)&&b.price>0)||b.high!=null&&!(Number.isFinite(b.high)&&b.high>=b.price)))continue;
    const tr=auctionTrapOf(tk,x.preClose);
    if(tr.trap){x.trap=true;x.trapWhy=tr.why;}
  }
  strong = strong.map(x => ({ ...x, ...auctionScoreOf(x, { amtRank: _amtRank, n: _byAmt.length, amtReliable: _amtReliable, roleOf, day:S.day }) }))
    .sort((a, b) => b.score - a.score).slice(0, 60);
  strong = strong.filter(x => (x.floatCap || 0) >= 3.5e9 || x.auctionPct > 9 || (x.score || 0) >= 85);
  const _strongSet = new Set(strong.map(x => x.code));
  const subStrong = items.filter(x => !_strongSet.has(x.code) && (x.auctionPct || 0) >= 1 && (x.auctionPct || 0) <= 5
    && (x.auctionAmount || 0) > 3e6 && (x.floatCap || 0) >= 4e9 && !A.isJunkName(x.name)).slice(0, 120);
  const auction = {
    date:S.day.replaceAll('-',''),
    time:new Date(now+28800000).toISOString().slice(11,19), publishedAt, signalObservedAt:now, strong, validCount: valid.length,coverageScope:_inAuction?'typed-indicative-observations':'same-session-provider-opening-fields',
    subStrong,   // lz：次强档（温和高开留档，不推送）
    sectors: (S.sectors||[]).slice(0, 15), live: _ph >= 1 && _ph <= 2,
    phase: _ph, pxSrc: _inAuction ? '虚拟匹配价' : '开盘价',
    newGateUnknown: _noLd,   // 本批快照里缺上市日期的只数（>0 = 次新股闸门未生效，文案必须说明）
    amtReliable: _amtReliable, blocked: _blocked, blockedList: _blockedArr,
    stage: _ph === 1 ? '可撤单' : _ph === 2 ? '不可撤单' : (_ph === 3 ? '已撮合' : '')
  };

  // Finalize the original theme factors before sealing the in-memory witness.
  inferZTProb({...S,auction},now);
  // Replaying a persisted page cannot create the process-local scope
  // witness. An in-process complete round still has to pass every original
  // per-security gate and match the roster in auctionCountComplete.
  const round=S.round;
  if(!S.recovered&&!round||round?.active===true&&round.complete===true&&round.disputed===0&&
    round.receivedAt===now&&round.total===round.received&&round.total===valid.length&&
    Number.isSafeInteger(round.startedAt)&&round.startedAt<=now&&
    valid.every(r=>r.receivedAt>=round.startedAt&&r.receivedAt<=now))
   rememberOpeningScope(auction,valid);
  return auction;
}
module.exports={captureAuction,auctionPhase,auctionTrapOf,auctionScoreOf};
