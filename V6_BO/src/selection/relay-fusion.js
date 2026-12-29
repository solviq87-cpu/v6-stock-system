'use strict';
// f70ee237 server.js 2493–2573, 2778–2865, 2908–2938, 3613–3720.
// Keep the empirical and LEARNALL branches distinct. The original
// historical-only guard prevents use of a later learning library.
const probabilityContract=require('../core/probability-contract');
const LearningIntegrity=require('../core/learning-outcome-integrity');
const A=require('../../analysis');
const LEARNALL=require('../../learnall');
const EMP_MIN_N = 20, EMP_MIN_DAYS = 5;
const EMP_BIG_N = 150, EMP_BIG_DAYS = 3;
const EMP_REFU_N = 80, EMP_REFU_DAYS = 2, EMP_REFU_GAP = 25;
const empMidOf = b => b === '75+' ? 80 : b === '65-74' ? 70 : b === '55-64' ? 60 : b === '45-54' ? 50 : 40;
const EMP_CHASE = new Set(['buzhang', 'ztprob', 'similar', 'fastin', 'ztsent']);
const EMP_EARLY = new Set(['histzt', 'auczt', 'aucres', 'pre', 'pool', 'trendsig', 'bigmoney', 'bigmoney_repeat', 'trend', 'sector', 'bigmoney-B', 'yier', 'lianban']);
const PROB_KIND = {
  pool:  { kind: 'score', label: '精选池技术评分', why: 'scoreStock 的技术评分（0~100），不是涨停概率' },
  trend: { kind: 'score', label: '趋势票趋势分',   why: 'trendScore（0~100），分布与概率不同，不能同档统计' },
  pre:   { kind: 'score', label: '埋伏研究排序分', why: '手工条件与形态排序分（20~88），不是封板概率' }
};
function probKindOf(type) { const d = PROB_KIND[type]; return d ? d.kind : 'prob'; }
function empKeysOf(prob, type) {
  const b = empBucketOf(prob), g = empGroupOf(type);
  if (type === 'auczt') return ['auczt|' + b, '全部|' + b];
  return probKindOf(type) === 'prob' ? [g + '|' + b, '全部|' + b] : ['评分:' + g + '|' + b, '评分|' + b];
}
const empBucketOf = p => p >= 75 ? '75+' : p >= 65 ? '65-74' : p >= 55 ? '55-64' : p >= 45 ? '45-54' : '<45';
const empGroupOf = t => EMP_CHASE.has(t) ? '追高类' : (EMP_EARLY.has(t) ? '未启动类' : '其它');
const POST_HOC_TYPES = new Set(['zt','ztsent','review']);
const isBacktestSample = s => !!(s && (s.hist === true || s.type === 'histzt' || s.resolved?.mode === '历史回测' || s.nd?.mode === '历史回测'));
function isPostHocSample(s,now) {
  if (!s || isBacktestSample(s)) return false;
  return POST_HOC_TYPES.has(s.type) ||
    !!((s.type!=='auczt' || LearningIntegrity.validSameDay(s,now)) && s.resolved && s.resolved.limitUp && +(s.resolved.maxGain || 0) <= 0.5);
}
function ppTxt(v, signed) {
  if (v == null) return '-';                 // ⛔ 判空在转数字之前：Number(null)===0 会变成 "0pp"
  const n = Number(v);
  if (!Number.isFinite(n)) return '-';
  const r = Math.round(n * 10) / 10;
  return (signed !== false && r > 0 ? '+' : '') + r + 'pp';   // 同 signNum，只是单位是 pp
}
const AUCZT_PROB_HONEST_MAX = 20;
function isRetiredProbScale(s) {
  if (!s || s.type !== 'auczt') return false;
  // ⛔ h2 轮：新刻度上限 33 与旧刻度下沿 30~35 数值重叠，单靠数值已分不开两代刻度 →
  //    带版本标记(cal)的样本一律按「当前刻度」处理，不参与数值退役判据（自愈、幂等、与部署时刻无关）。
  //    无标记的老样本继续按数值判（>20 即退役），历史一行不动。
  if (s.cal) return false;
  return s.prob != null && isFinite(s.prob) && s.prob > AUCZT_PROB_HONEST_MAX;
}
function empiricalTable(signals,now) {
  const m = {};
  // ⛔ dv 轮：命中率的分母必须说清楚是谁。以前这两个 continue 静默跳过，
  //    面板上「55 档实测 60%（n=30）」的 n 是跳完之后剩下的，而样本库另外 1591 条去哪了没人知道。
  const sk = { scanned: 0, live: 0, by: {} };
  const bumpSkip = kk => { sk.by[kk] = (sk.by[kk] || 0) + 1; };
  const bump = (k, s) => {
    const rawDay = String(s.date || '').replace(/-/g, '');
    const parsedDay = /^\d{8}$/.test(rawDay) ? new Date(rawDay.slice(0,4) + '-' + rawDay.slice(4,6) + '-' + rawDay.slice(6,8) + 'T00:00:00Z') : null;
    const day = parsedDay && Number.isFinite(parsedDay.getTime()) && parsedDay.toISOString().slice(0,10).replace(/-/g, '') === rawDay ? rawDay : null;
    const record = (key, hit, limitUp, quality) => {
      const v = (m[key] = m[key] || { n: 0, hit: 0, lu: 0, luN: 0,
        strong: 0, ok: 0, fake: 0, qualityN: 0, _d: new Set(), _luD: new Set(), _qualityD: new Set() });
      if (typeof hit === 'boolean') { v.n++; if (hit) v.hit++; if (day) v._d.add(day); }
      if (typeof limitUp === 'boolean') { v.luN++; if (limitUp) v.lu++; if (day) v._luD.add(day); }
      if (['strong', 'ok', 'fake', 'miss'].includes(quality)) {
        v.qualityN++; if (day) v._qualityD.add(day);
        if (quality === 'strong') v.strong++; else if (quality === 'ok') v.ok++; else if (quality === 'fake') v.fake++;
      }
    };
    if (s.type === 'auczt') {
      const r = LearningIntegrity.validSameDay(s,now) ? s.resolved : null;
      // Missing same-day outcomes must not become observed failures merely
      // because the same signal already has a next-day result.
      const limitUp = r && typeof r.limitUp === 'boolean' ? r.limitUp : null;
      const quality = limitUp === true ? 'strong' : r && typeof r.hit === 'boolean' ? (r.hit ? 'ok' : 'miss') : null;
      if (limitUp !== null) record(k, limitUp, limitUp, quality);
      if (LearningIntegrity.temporalNext(s,now)) record('auczt-nd|' + empBucketOf(s.prob), s.nd.hit, s.nd.limitUp, s.nd.quality);
    } else if (s.nd) record(k, s.nd.hit, s.nd.limitUp, s.nd.quality);
  };
  for (const s of (signals)) {
    sk.scanned++;
    if(!s||typeof s!=='object'||Array.isArray(s)){bumpSkip('empNoNd');continue;}
    // ⚠️ 只认次日口径（sig.nd）："当日"回验混进来会污染预测力，详见 resolveNextDay 注释
    // ⛔ hx 轮例外：auczt 预测的是当日封板 → 用 resolved（当日）回验，其它类型仍用 nd。
    // ⛔ jy 轮：auczt 同时保留 nd（次日最高≥+3%）用于双口径展示，故 resolved 或 nd 有一个即可。
    const hasOutcome = s.type === 'auczt' ? (LearningIntegrity.validSameDay(s,now) || LearningIntegrity.temporalNext(s,now)) : LearningIntegrity.temporalNext(s,now);
    if (!hasOutcome) { bumpSkip('empNoNd'); continue; }
    if (s.void) { bumpSkip('empVoid'); continue; }
    if (!Number.isFinite(s.prob) || s.prob <= 1 || s.prob > 100) { bumpSkip('empNoProb'); continue; }
    // ⛔ 事后样本（历史回测倒推 / 已涨停后登记）不得进实测标定 —— 见 isLiveSample 注释。
    //    漏了这一句，未启动类 55~74 档会被虚高 31~44 个点，直接把推送闸门放宽。
    //    拆成两条分别计数：isLiveSample 只返回 true/false，看不出到底是哪一类被排除了。
    if (isBacktestSample(s)) { bumpSkip('empBacktest'); continue; }
    if (isPostHocSample(s,now)) { bumpSkip('empPostHoc'); continue; }
    // ⛔⛔ B1 轮（2026-10-17）：退役刻度样本不进概率桶。桶是按登记时的 prob 原值分的，
    //    ig 之前的旧/中两代 prob（30~56）与诚实刻度（9~20）不是同一把尺子 —— 混档会让
    //    新信号读到一套退役尺子算出来的"实测命中率"，prob 继续说假话（实测 198 条 auczt
    //    全是退役刻度、诚实刻度 n=0，校准表对新信号完全是另一套刻度）。按数值判据自愈合。
    if (isRetiredProbScale(s)) { bumpSkip('empRetiredScale'); continue; }
    sk.live++;
    const b = empBucketOf(s.prob);
    // ⛔ 评分类样本走自己的档（ds 轮）：它那个数不是概率，混进概率档会把校准系数拉歪
    const ks = empKeysOf(s.prob, s.type);
    bump(ks[0], s);
    // ⛔⛔ B1 轮：auczt 的回验目标是【当日封板】（hx 口径例外），其它类型是【次日命中】。
    //    两种目标混进同一个「全部|同档」池，pooled 率对两边都是错的：auczt 的当日封板率
    //    会被 yier 等当成次日命中率读，yier 的次日率也会污染 auczt 的兜底查档。
    //    auczt 只进自己的档 —— 不喂池、也不借池（hx 口径分离在查档端的延续）。
    if (s.type !== 'auczt') bump(ks[1], s);
  }
  for (const k of Object.keys(m)) {
    const v = m[k];
    v.rate = v.n ? Math.round(v.hit / v.n * 100) : null;
    v.luRate = v.luN ? Math.round(v.lu / v.luN * 100) : null;
    // ⛔ 2026-10-08 修：综合质量分层统计（strong=真正能吃到肉 / ok=有利润 / fake=追高被套）
    v.strongRate = v.qualityN ? Math.round(v.strong / v.qualityN * 100) : null;
    v.okRate = v.qualityN ? Math.round(v.ok / v.qualityN * 100) : null;
    v.fakeRate = v.qualityN ? Math.round(v.fake / v.qualityN * 100) : null;
    // 真实命中率 = strong + ok（排除 fake 这种"看起来命中实际亏钱"的样本）
    v.realRate = v.qualityN ? Math.round((v.strong + v.ok) / v.qualityN * 100) : null;
    v.days = v._d.size; v.luDays = v._luD.size; v.qualityDays = v._qualityD.size;
    const b = k.split('|')[1];
    const strong = (v.n >= EMP_BIG_N && v.days >= EMP_BIG_DAYS);
    const normal = (v.n >= EMP_MIN_N && v.days >= EMP_MIN_DAYS);
    const gap = empMidOf(b) - v.rate;
    const refu = (v.n >= EMP_REFU_N && v.days >= EMP_REFU_DAYS && gap >= EMP_REFU_GAP);
    v.locked = (strong || normal || refu) ? null
      : `证据不足（${v.n}条/跨${v.days}日：需 ${EMP_MIN_N} 条且跨 ≥${EMP_MIN_DAYS} 日，或 ${EMP_BIG_N} 条以上且跨 ≥${EMP_BIG_DAYS} 日）·暂不校准`;
    v.evidence = strong ? '大样本' : (normal ? '常规' : (refu ? `强证伪(实测比模型低${ppTxt(gap, false)})` : '不足'));
    delete v._d; delete v._luD; delete v._qualityD;
  }
  return {map:m,coverage:sk};
}
function empInfo(t,prob, type, target) {
  if (prob == null || !isFinite(prob)) return null;
  const ks = empKeysOf(prob, type), g = empGroupOf(type);
  const event = target || (type === 'auczt' ? 'ztToday' : 'up3Next');
  const select = v => {
    if (!v) return null;
    const sameDay = type === 'auczt';
    let rate, n, days;
    if (event === 'ztToday' && sameDay) { rate = v.luRate; n = v.luN; days = v.luDays; }
    else if (event === 'ztNext' && !sameDay) { rate = v.luRate; n = v.luN; days = v.luDays; }
    else if (event === 'up3Next' && !sameDay) { rate = v.rate; n = v.n; days = v.days; }
    else if ((event === 'qualityToday' && sameDay) || (event === 'qualityNext' && !sameDay)) {
      rate = v.realRate; n = v.qualityN; days = v.qualityDays;
    }
    else return null;
    if (!Number.isFinite(rate) || !Number.isInteger(n) || !Number.isInteger(days)) return null;
    const normal = n >= EMP_MIN_N && days >= EMP_MIN_DAYS;
    const big = n >= EMP_BIG_N && days >= EMP_BIG_DAYS;
    const gap = empMidOf(empBucketOf(prob)) - rate;
    const refuted = n >= EMP_REFU_N && days >= EMP_REFU_DAYS && gap >= EMP_REFU_GAP;
    if (!normal && !big && !refuted) return null;
    return { rate: v.rate, luRate: v.luRate, realRate: v.realRate,
      strongRate: v.strongRate, okRate: v.okRate, fakeRate: v.fakeRate,
      qualityN: v.qualityN, qualityDays: v.qualityDays,
      target: event, targetRate: rate, n, days,
      evidence: big ? '大样本' : normal ? '常规' : '强证伪', calibrationCertified: false };
  };
  const own = select(t[ks[0]]), all = type === 'auczt' ? null : select(t[ks[1]]);
  const found = own || all;
  return found ? {...found, group: own ? g : '全部'} : null;
}

// The upstream server owns the learning archive, never an HTTP client.
// Cache lifetime is one immutable scan, with no global model or timer.
function createFusion(state,now){
 const signals=Array.isArray(state.learn?.signals)?state.learn.signals:[];
 const modelDb=state.model&&Number.isSafeInteger(state.model.updatedAt)&&
  state.model.updatedAt>0&&state.model.updatedAt<=now&&LEARNALL.modelFingerprint(state.model)?state.model:null;
 const _laCache=new Map();
 let empirical;
 const table=()=> (empirical??=empiricalTable(signals,now)).map;
function laProb(code, name, rows, target) {
  const db = modelDb;
  if (!db || !db.n || !Array.isArray(rows) || rows.length < 6) return null;
  try {
    const f = LEARNALL.extractFeatures(rows, rows.length - 1, { limitPct: A.limitPctOf(code, name || ''), code, name });
    if (!f) return null;
    const pr = LEARNALL.predictML(f, db, target);
    if (!pr || !Number.isFinite(pr.p)) return null;
    return pr;
  } catch { return null; }
}
// 一行人话：把机器自己挖到的依据串成推送文案里的那句
function laWhy(pr, maxN) {
  if (!pr || !pr.rules || !pr.rules.length) return '';
  const n = maxN || 2;
  return pr.rules.slice(0, n)
    .map(r => `【${r.txt}】历史${r.n}例→${r.rate}%`)
    .join('、');
}
// 自学模型缓存：predictML 一次要查几十个统计立方格，推送闸门每分钟对几十只票各问一遍，
function laProbCached(code, name, rows, target) {
  if (!Array.isArray(rows) || rows.length < 6) return null;
  const db = modelDb;
  if (!db || !db.n) return null;
  const last = rows[rows.length - 1];
  const model = typeof LEARNALL.modelFingerprint === 'function' ? LEARNALL.modelFingerprint(db) : null;
  if (!model) return laProb(code,name,rows,target);
  let input;
  try {
    // Hash original input, including aliases/revisions, without repeating feature work.
    input = require('node:crypto').createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  } catch { return laProb(code,name,rows,target); }
  const key = JSON.stringify([code,name||'',rows.length,String(last?.date||''),target||'up3',model,input]);
  const hit = _laCache.get(key);

  if (hit) return hit.v;
  const v = laProb(code, name, rows, target);
  // Nonenumerable producer metadata leaves the prediction payload and original
  // cache identity unchanged. The model hash is already attached to the loaded
  // database by LEARNALL; do not manufacture it from this prediction's value.
  if(v&&typeof v==='object')try{Object.defineProperty(v,Symbol.for('v6.learnall.evaluated-identity'),{value:Object.freeze({
    modelFingerprint:model,inputFingerprint:input,code,target:target||'up3',evaluatedAt:now}),enumerable:false});}catch{}
  _laCache.set(key, { t: now, v });
  return v;
}
const LA_DELTA_CAP = 12;
function fusedProb(code, name, rows, type, modelProb, target, historicalOnly=false) {
  const event = probabilityContract.targetFor(type, target);
  const out = {
    prob: probabilityContract.bounded(modelProb, type),
    model: Number.isFinite(modelProb) ? modelProb : null,
    valueKind: probabilityContract.kind(type), modelKind: probabilityContract.kind(type), target: event,
    calibrationCertified: false, emp: null, empN: 0, empDays: 0, empGroup: '', empLu: null,
    empReal: null, empStrong: null, empOk: null, empFake: null, empQualityN: 0,
    la: null, laBase: null, delta: 0, src: '模型原值（未独立校准）', why: ''
  };
  out.learnedModelIdentity={source:'learnall-predictML',status:'not-used',modelFingerprint:null,inputFingerprint:null};
  // Never retrospectively correct an archived decision using today's learning library.
  if (historicalOnly || out.prob == null || out.valueKind === 'score') return out;
  const qualityTarget = type === 'auczt' ? 'qualityToday' : 'qualityNext';
  const diagnostic = empInfo(table(),out.model, type, qualityTarget);
  if (diagnostic) {
    out.empReal = diagnostic.realRate; out.empStrong = diagnostic.strongRate;
    out.empOk = diagnostic.okRate; out.empFake = diagnostic.fakeRate;
    out.empQualityN = diagnostic.qualityN;
    out.empQualityTarget = qualityTarget;
  }
  if (!event) { out.src = '事件目标未知，保留模型原值'; return out; }
  const ei = empInfo(table(),out.model, type, event);
  const shape = probabilityContract.shapeTarget(event);
  // LEARNALL has only next-day targets; it cannot correct today's sealing model.
  const pr = shape ? laProbCached(code, name, rows, shape) : null;
  if (pr && Number.isFinite(pr.p) && pr.p >= 0 && pr.p <= 1 &&
      Number.isFinite(pr.base) && pr.base > 0 && pr.base <= 1) {
    const identity=pr[Symbol.for('v6.learnall.evaluated-identity')];
    out.learnedModelIdentity=identity&&identity.code===code&&identity.target===shape&&/^[a-f0-9]{64}$/.test(identity.modelFingerprint||'')?
      {source:'learnall-predictML',status:'used',...identity}:{source:'learnall-predictML',status:'unknown',modelFingerprint:null,inputFingerprint:null};
    out.la = +(pr.p * 100).toFixed(1); out.laBase = +(pr.base * 100).toFixed(1);
    out.delta = Math.max(-LA_DELTA_CAP, Math.min(LA_DELTA_CAP, +((pr.p - pr.base) * 100).toFixed(1)));
    out.why = laWhy(pr, 2);
  }
  const shaped = probabilityContract.bounded(out.prob + out.delta, type);
  if (ei && ei.target === event && Number.isFinite(ei.targetRate)) {
    const useRate = ei.targetRate;
    const w = Math.max(0.35, Math.min(0.75, ei.n / (ei.n + 120)));
    let penalty = 1;
    if (useRate < 40 && out.model > 50) penalty *= 0.90;
    if (out.model - useRate > 25) penalty *= 0.92;
    out.prob = probabilityContract.bounded(Math.round((w * useRate + (1 - w) * shaped) * penalty), type);
    out.emp = useRate; out.empN = ei.n; out.empDays = ei.days; out.empGroup = ei.group; out.empLu = ei.luRate;
    out.valueKind = 'ranking-score';
    out.src = `${probabilityContract.label(event)}历史频率${useRate}%(n=${ei.n})与模型形成研究排序分（未独立校准）`;
  } else {
    out.prob = probabilityContract.bounded(Math.round(shaped), type);
    out.valueKind = out.la === null ? 'model-estimate' : 'ranking-score';
    out.src = out.la === null ? '无同事件经验，保留模型原值（未独立校准）' : '同事件形态研究排序分（未独立校准）';
  }
  return out;
}

 return Object.assign(fusedProb,{laProb:laProbCached,laWhy});
}
module.exports={createFusion};
