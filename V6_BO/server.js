// A-share schedules and legacy local date constructors use exchange time on every host.
process.env.TZ = 'Asia/Shanghai';
// 绯曜 · 个人策略选股工作台。原账户、安全和本机恢复链继续共用。
// Unhandled faults leave process state untrusted. Do not flush possibly corrupt
// in-memory state or allow subsequent decisions, writes or outbound messages.
// Expected task errors remain handled at the original local catch boundaries.
function exitAfterFatalRuntimeFault(kind) {
  try { require('node:fs').writeSync(2, '[fatal-runtime] ' + kind + '; exiting for independent recovery\n'); } catch {}
  process.exit(1);
}
process.on('uncaughtException', () => exitAfterFatalRuntimeFault('uncaughtException'));
process.on('unhandledRejection', () => exitAfterFatalRuntimeFault('unhandledRejection'));
const console=require('./src/server/client-error-diagnostics').diagnosticConsole(globalThis.console);
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const {classifyFeishuReceipt} = require('./src/core/feishu-receipt');
const feishuSettings = require('./src/server/feishu-settings');
const {preparePrincipalIdentity}=require('./src/server/assistant-principal-identity');
const LearningSampleAudit = require('./src/core/learning-sample-audit');
const LearningIntegrity = require('./src/core/learning-outcome-integrity');
function fundsObservationDay(at) {
  if (!Number.isSafeInteger(at) || at <= 0 || at > 8e15) return null;
  return new Date(at + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
const A = require('./analysis');
const createHoldings = require('./holdings');
const NP = require('./nextplan');
const { mergePushLogs } = require('./_pushlog_durable.js');
const PORT = process.env.PORT || 8787;
const HOST = process.env.HOST || '0.0.0.0';
// 请求体体积上限（字节）：超出直接回 413，不再往下走任何业务逻辑。
// 取 8 MB —— server.js 现 745 KB、JSON 转义后约 1 MB，在线改源码留了近 8 倍余量。
const BODY_LIMIT = 8 * 1024 * 1024;
// 容量登记表需在启动期学习治理之前初始化；启动治理会经 recomputeBuckets 读取它。
const DATA_CAP = {pushLog:1500};
function dataCapOf(k) { return Number(DATA_CAP[k]) || 0; }
// 口令长度上限：真实口令不可能到这个长度，超了一律判错（见 pwdOk 里的说明）。
const PWD_MAXLEN = 200;
// 外部可控整数参数的统一钳制：NaN / 负数 / 天文数字一律落回合法区间内的默认值。
// 路由里那些 `Number(b.n) || 30` 看着有兜底，其实只挡了 NaN 与 0 ——
// 负数照样穿过去（slice(0, -5) 与"取前 5 名"是两回事），1e9 也照样穿过去。
function _clampInt(v, lo, hi, dflt) {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.max(lo, Math.min(hi, Math.round(n)));
}
const APP_VER = '20261229-personal';
const RUNNING_RELEASE = require('./src/core/release-provenance').captureRunningRelease({appRoot:__dirname,appVersion:APP_VER});
const { userSettingsFile, writePrivateSettings } = require('./src/server/settings-paths');
const { openUserConfigStore } = require('./src/server/user-config-store');
const CFG_FILE = userSettingsFile(__dirname, 'config.json');
// ---------------- 全局状态 ----------------
const S = {
  config:{}, fastinRepeat:new Map(), stocks:[], candidatePool:[],
  sectors:[], sectorsInd:[], sectorsAt:0, sectorsDay:'', ztPool:[], ztBySector:{}, ztDay:'',
  idxRt:null, global:[], dtPool:{day:'',tc:0,at:0}
};
function sectorMktFlow() {
  const ind=Array.isArray(S.sectorsInd)?S.sectorsInd:[],now=Date.now(),day=S.sectorsDay||'';
  if(!ind.length)return null;
  // Historical vendor estimates are display evidence, not current scores.
  const projection=require('./src/core/decision-sector-context').projectSectors({day,rows:ind,ind},{day,now});
  if(projection.rows.length!==ind.length||projection.rows.some(r=>!Number.isFinite(r.mainInflow))||
     new Set(projection.rows.map(r=>r.source)).size!==1||new Set(projection.rows.map(r=>r.name)).size!==ind.length)return null;
  const sum=projection.rows.reduce((n,r)=>n+r.mainInflow,0);
  if(!Number.isFinite(sum))return null;
  const {fundsObservationView}=require('./src/core/quote-observation-view');
  const observations=ind.map(r=>fundsObservationView(r,now));
  const normalizedDay=String(day).replace(/-/g,'');
  const current=normalizedDay===fundsObservationDay(now)?.replace(/-/g,'')&&observations.every(v=>v.analysisEligible);
  return {v:+(sum/1e8).toFixed(1),day:normalizedDay,at:Math.max(...projection.rows.map(r=>r.retrievedAt)),
    analysisValue:current?sum/1e8:null,validUntil:current?Math.min(...observations.map(v=>v.quoteAt+15000)):null,
    status:current?'recent-unverified':'dated-or-unqualified',scope:'observed-industry-rows',
    observedIndustries:projection.rows.length,fullMarketCertified:false};
}
// 指数按供应商原时点判新鲜度；本地刚收到旧包也不能标为当前报价。
function idxRtLine() {
  const r = S.idxRt;
  if (!r || !r.at || !Array.isArray(r.items) || !r.items.length) return null;
  const now=Date.now();
  const items=r.items.filter(x=>typeof x.price==='number'&&Number.isFinite(x.price)&&x.price>0&&
    typeof x.pct==='number'&&Number.isFinite(x.pct)&&typeof x.quoteSource==='string'&&x.quoteSource.trim()&&
    Number.isSafeInteger(x.quoteAt)&&x.quoteAt>0&&Number.isSafeInteger(x.receivedAt)&&
    x.quoteAt<=x.receivedAt&&x.receivedAt<=now&&now-x.quoteAt<=15000&&
    new Date(x.quoteAt+28800000).toISOString().slice(0,10)===new Date(now+28800000).toISOString().slice(0,10));
  if(!items.length)return null;
  return `大盘报价：${items.map(x=>`${x.name}${x.pct>0?'+':''}${(+x.pct).toFixed(2)}%（原时点${new Date(x.quoteAt+28800000).toISOString().slice(11,19)}）`).join(' · ')} · 未认证`;
}
function boardQualityOf(pool) {
  const p = Array.isArray(pool) ? pool : [];
  const withBrk = p.filter(z => z && Number.isSafeInteger(z.breakCount) && z.breakCount >= 0);
  const hard = withBrk.filter(z => +z.breakCount === 0).length;
  const weak = withBrk.length - hard;
  const missing = p.length - withBrk.length;
  const hardRate = withBrk.length ? Math.round(hard / withBrk.length * 100) : null;
  return { hard, weak, missing, hardRate };
}
function marketMood() {
  const globalRows=Array.isArray(S.global)?S.global:[];
  if(!globalRows.length&&!Array.isArray(S.stocks))return null;
  // The currently connected public international sources do not establish
  // comparable original session times. Keep their descriptive values only.
  const avg=codes=>{
    const rows=globalRows.filter(g=>g&&codes.includes(g.code)&&Number.isFinite(g.pct)&&g.pct>=-100);
    const valid=rows.filter(g=>globalRows.filter(x=>x?.code===g.code).length===1);
    return valid.length?valid.reduce((sum,g)=>sum+g.pct,0)/valid.length:null;
  };
  const usAvg=avg(['usIXIC','usINX','usDJI']),cnAvg=avg(['hkHSI','hkHSTECH']);
  const externalDecisionEligible=false,externalEvidenceStatus=globalRows.length?'unverified-session-display-only':'unknown';
  // ⛔ 真正的全市场温度：基于全A实时快照，不是精选池前60只的删减版
  const stocks = S.stocks || [],marketPublication=S.marketAcquisition;
  const marketRoster=marketPublication?.listings?.day&&typeof exchangeRoster!=='undefined'
    ?exchangeRoster.forDay(marketPublication.listings.day):null;
  const {rows:valid,quality:breadthQuality}=require('./src/core/market-breadth').currentMarketRows(stocks,Date.now(),{
    roster:marketRoster,acquisition:marketPublication,snapshotVersion:S.stocksVersion,stockSnapshotAt:S.stocksAt});
  const upN = valid.filter(s => s.pct > 0).length;
  const downN = valid.filter(s => s.pct < 0).length;
  const flatN = valid.length - upN - downN;
  const ztN = valid.filter(s => A.isLimitUp(s.code, s.name, s.pct)).length;
  // ⛔⛔ 跌停口径修正（2026-10-29 用户「跌停128依据」深挖后改）：
  //    旧写法 `pct<=-9.9` 一刀切把 20cm/30cm 票跌 9.9%+ 全误算成跌停（10-29 收盘：自算 128 vs
  //    东财权威 43，虚增 85 只）。新口径两级：① 东财跌停池 tc（refreshSectorsZT 同 tick 拉，
  //    与涨停同铁律「唯一权威=东财封板池」）→ ② 拿不到才自算近似，且自算按板块限幅对称判据
  //    （pct <= -(limitPctOf-0.3)，与 isLimitUp 的 lp-0.3 容差同尺），绝不静默用自算冒充权威。
  const _dtAuth = (S.dtPool && S.dtPool.day === todayStr() && Number.isSafeInteger(S.dtPool.tc) && S.dtPool.tc >= 0 &&
    Number.isSafeInteger(S.dtPool.at) && S.dtPool.at <= Date.now() && Date.now() - S.dtPool.at < 15 * 60 * 1000)
    ? S.dtPool.tc : null;
  const dtSelf = valid.filter(s => s.pct <= -(A.limitPctOf(s.code, s.name) - 0.3)).length;
  const dtN = _dtAuth != null ? _dtAuth : dtSelf;
  const dtSrc = _dtAuth != null ? '东财跌停池' : '自算近似';
  const avgPct = valid.length ? valid.reduce((s, x) => s + x.pct, 0) / valid.length : 0;
  const medPct = valid.length ? valid.sort((a, b) => a.pct - b.pct)[Math.floor(valid.length / 2)].pct : 0;
  // ⛔ if 轮：主力净流入改走行业板块合计（见 sectorMktFlow），null=数据暂缺
  const _mf = sectorMktFlow();
  const displayedMktFlow = _mf?.v ?? null;
  const mktFlow = _mf?.analysisValue ?? null;
  const bullish = mktFlow === null ? null : mktFlow > 0;
  const bearish = mktFlow !== null && mktFlow < 0;
  // 综合温度：外围(30%) + 全A涨跌比(40%) + 资金(30%)；
  // ⛔ 资金缺数据时按「外围+涨跌比」重新归一化（缺项不是 0 分，也不是照原权重少算一项）
  const upRatio = valid.length ? upN / valid.length : 0.5;
  // Remove the unavailable external component, preserving the original 4:3
  // relative domestic breadth/flow weights, not an invented flat observation.
  if(!valid.length)return {mood:'未判定',advice:'观望',verdict:'市场资料待核验',why:'尚无符合原时效及来源门禁的行情样本',
    upN:null,downN:null,flatN:null,ztN:null,dtN:null,avgPct:null,medPct:null,breadthQuality,snapAt:null,
    usAvg,cnAvg,externalDecisionEligible,externalEvidenceStatus,usAnalysisAvg:null,cnAnalysisAvg:null,
    mktFlow:displayedMktFlow,mktFlowAnalysisValue:null,bullish:null,evidence:['行情缺失、过期和冲突不作平盘或中性输入'],note:'当前行情样本不可用；历史数据保留原日期'};
  const wBrd=mktFlow!=null?4/7:1,wFlow=mktFlow!=null?3/7:0;
  const tempScore=(upRatio-0.5)*100*wBrd
    +(mktFlow!=null?Math.min(mktFlow,50)/50*10*wFlow:0);
  const mood = !breadthQuality.decisionEligible ? '未判定' : tempScore > 3 ? '偏暖' : tempScore < -3 ? '偏冷' : '中性';
  // ── 市场情绪操作建议（盘面总览卡片用）──
  let advice = '观望';
  const evidence = [];
  const fmtExternal=x=>x===null?'未知':(x>0?'+':'')+x.toFixed(2)+'%';
  evidence.push(`外围观察：美股${fmtExternal(usAvg)} · 港股${fmtExternal(cnAvg)}（原交易时段未核验，不参与当前温度评分）`);
  evidence.push(`有效报价样本：涨${upN} / 跌${downN} / 平${flatN}（涨跌比 ${Math.round(upRatio * 100)}%；采集${breadthQuality.uniqueSymbols}只，排除${breadthQuality.excludedSymbols}只；非全市场认证）`);
  evidence.push(breadthQuality.universeSize===null
    ? '名册覆盖：缺少同批已核验交易所名册，仅作样本观察；市值独立分母未知'
    : `名册覆盖：${valid.length}/${breadthQuality.universeSize}（${Math.round(breadthQuality.coverage*100)}%），逐板块同门核验；市值独立分母未知`);
  evidence.push(`样本涨跌停：涨停${ztN}家 · 跌停${dtN}家（${dtSrc}）`);
  // ── 涨停池封板质量（硬板/开板回封）—— 只作情绪展示，不进 envCold 降级判据（不放宽/收紧推送闸门）──
  const _bq = boardQualityOf(S.ztDay === todayStr() ? S.ztPool : []);
  if (_bq.hardRate != null) evidence.push(`涨停池封板：硬板${_bq.hard}只 · 开板回封${_bq.weak}只${_bq.missing ? `（${_bq.missing}只缺炸板数据）` : ''} · 硬板率${_bq.hardRate}%`);
  const _mfStale = _mf && _mf.day && _mf.day !== todayStr();
  evidence.push(`主力流向：${displayedMktFlow != null
    ? (displayedMktFlow > 0 ? '净流入 +' : displayedMktFlow < 0 ? '净流出 ' : '净额 ') + Math.abs(displayedMktFlow) + '亿' +
      (_mfStale ? `（${_mf.day.slice(4, 6)}-${_mf.day.slice(6, 8)} 历史累计·非今日）` : '') +
      (mktFlow===null?'（原始时点或新鲜度未满足，未参与当前评分）':'（已观测行业估算，非全市场认证）')
    : '数据暂缺'}`);
  evidence.push(`个股均幅：${avgPct > 0 ? '+' : ''}${avgPct.toFixed(2)}%（中位${medPct > 0 ? '+' : ''}${medPct.toFixed(2)}%）`);
  const _idx = idxRtLine();
  if (_idx) evidence.push(_idx);
  if (mood === '偏暖' && bullish && upRatio > 0.45 && ztN >= dtN) {
    advice = '加仓';
  } else if (mood === '偏冷' && bearish && upRatio < 0.35) {
    advice = '空仓';
  } else if (mood === '偏冷' || (mood === '中性' && !bullish && upRatio < 0.4)) {
    advice = '减仓';
  }
  // ── 一句话结论（手机速览页第一屏大字用）：动作词 → 「今天能不能做」 + 一句话真实理由 ──
  // ⛔ 只做展示层翻译，不改 advice 判定逻辑（那是仓位/推送闸门口径，另案处理）。
  const _verdictMap = { '加仓': '今天能做', '减仓': '今天谨慎', '空仓': '今天别做', '观望': '今天观望' };
  const verdict = breadthQuality.decisionEligible ? (_verdictMap[advice] || '今天观望') : '市场资料待核验';
  const why = breadthQuality.decisionEligible
    ? [mood, `样本涨${upN}/跌${downN}/平${flatN}`, mktFlow != null ? (mktFlow > 0 ? '资金净流入' : mktFlow < 0 ? '资金净流出' : '资金净额为零') : '', '样本涨停' + ztN + '家'].filter(Boolean).join('，')
    : `未判定，样本涨${upN}/跌${downN}/平${flatN}，${breadthQuality.decisionMissingReason||'覆盖证据不足'}`;
  return {
    usAvg:usAvg===null?null:+usAvg.toFixed(2),cnAvg:cnAvg===null?null:+cnAvg.toFixed(2),mood,
    externalDecisionEligible,externalEvidenceStatus,usAnalysisAvg:null,cnAnalysisAvg:null,temperatureBasis:'domestic-evidence-only',
    upN, downN, flatN, ztN, dtN, dtSrc, breadthQuality,
    turnoverSample:require('./src/core/market-breadth').turnoverSample(valid),
    avgPct: +avgPct.toFixed(2), medPct: +medPct.toFixed(2),
    mktFlow: displayedMktFlow,mktFlowAnalysisValue:mktFlow,mktFlowStatus:_mf?.status??'unknown',
    mktFlowValidUntil:_mf?.validUntil??null,mktFlowScope:_mf?.scope??null,
    mktFlowDay: _mf ? _mf.day : '',   // ⛔ if 轮：资金数据的归属日（跨天=另一周期的累计值）
    bullish, advice, verdict, why, evidence,
    boardHard: _bq.hard, boardWeak: _bq.weak, boardBrkMissing: _bq.missing, boardHardRate: _bq.hardRate,
    // 各分量的数据时刻：面板据此标注「哪部分是实时的、哪部分是几分钟前的」
    snapAt: breadthQuality.oldestQuoteAt, sectAt: _mf ? _mf.at : 0, idxAt: (S.idxRt && S.idxRt.at) || 0,
    note: `有效报价样本 ${valid.length}只（非全市场认证，排除${breadthQuality.excludedSymbols}只）：涨${upN}/跌${downN}/平${flatN}，涨停${ztN}跌停${dtN}${_dtAuth != null ? '' : '(近似)'}, 均幅${avgPct.toFixed(2)}%中位${medPct.toFixed(2)}%，主力${mktFlow != null ? (mktFlow > 0 ? '+' : '') + mktFlow + '亿' : '数据暂缺'}，温度${mood}，建议${advice}`
  };
}
let _envColdCache={t:0,until:0,v:false};
function envCold(){
  const now=Date.now();
  if(now>=_envColdCache.t&&now<_envColdCache.until&&_envColdCache.sectors===S.sectorsInd&&_envColdCache.sectorsAt===S.sectorsAt)return _envColdCache.v;
  let v=false,until=now+60000;
  try{const m=marketMood();v=!!(m&&m.mood==='偏冷');
    if(Number.isSafeInteger(m?.mktFlowValidUntil))until=Math.min(until,m.mktFlowValidUntil+1);
  }catch{v=false;}
  _envColdCache={t:now,until,v,sectors:S.sectorsInd,sectorsAt:S.sectorsAt};
  return v;
}
const ENV_COLD_UPLIFT = 8;
function pushMinProbEff() {
  const base = pushMinProb();
  return (base > 0 && envCold()) ? Math.min(100, base + ENV_COLD_UPLIFT) : base;   // 0=不限，不抬
}
// ── 原子落盘 + 损坏留档（2026-10-06 补）───────────────────────────────────
// 托管实例闲置就被回收（kill），而 fs.writeFileSync 是"先清空文件、再逐块写入"：
// 进程恰好死在写入窗口 → 磁盘上只剩半截 JSON → 下次启动 JSON.parse 抛错 →
// 被 catch 吞掉 → 整库静默重置为空库（自学模型几十万条样本、推送流水、复盘、
// 模拟盘账目全部归零，且没有任何一条推送告诉你数据没了）。本项目注释里反复痛批的
// "静默失败"，这是最严重的一处。
//   ① 写 .tmp 再 rename：同一分区内 rename 是原子操作，读者只会看到完整的旧版或完整的新版。
//   ② 解析失败时把坏文件改名留档 + 明确告警，绝不静默当成"还没有数据"。
// 可选第三参只回传失败原因，既有两参调用仍使用原布尔返回合同。
function atomicWrite(file, text, onFailure) {
  try {
    // Share the private snapshot writer's exclusive staging, fsync, rollback
    // and byte-for-byte verification. Never truncate a stale or foreign .tmp.
    require('./src/server/settings-paths').writePrivateSettings(file,text,{io:fs,temporary:file+'.tmp'});
    return true;
  } catch (e) {
    if(typeof onFailure==='function')try{onFailure(e);}catch{}
    console.error('[atomicWrite] 落盘失败:', file, (e && e.message) || e);
    return false;
  }
}
const _diskFailN = {};
function _diskFail(tag, publicationPreserved = false) {
  _diskFailN[tag] = (_diskFailN[tag] || 0) + 1;
  console.error('[落盘失败] ' + tag + '（第 ' + _diskFailN[tag] + ' 次）：' + (publicationPreserved
    ? '保存未确认，未推进全A数据发布；请核验私有存储与备份'
    : '内存已改、磁盘未变 —— 重启后这部分改动会丢失'));
  return false;
}
const CORRUPT_KEEP = 3;
const CORRUPT_MAX_AGE = 7 * 24 * 3600 * 1000;
function sweepCorrupt(dir, base) {
  try {
    const pre = base + '.corrupt-';
    const all = fs.readdirSync(dir).filter(f => f.indexOf(pre) === 0);
    if (!all.length) return 0;
    const now = Date.now();
    const aged = [], fresh = [];
    for (const f of all) {
      let mt = 0;
      try { mt = fs.statSync(path.join(dir, f)).mtimeMs || 0; } catch (e) { mt = 0; }
      (now - mt > CORRUPT_MAX_AGE ? aged : fresh).push(f);
    }
    // 先清过期的，剩下的按时间从新到旧只留最近 CORRUPT_KEEP 份
    const drop = aged.concat(fresh.sort().reverse().slice(CORRUPT_KEEP));
    let n = 0;
    for (const f of drop) { try { fs.unlinkSync(path.join(dir, f)); n++; } catch (e) {} }
    return n;
  } catch (e) { return 0; }
}
// 读 JSON：文件不存在返回 null（正常首次启动）；解析失败则留档坏文件并告警后返回 null
function readJsonSafe(file, tag) {
  let txt;
  try { txt = fs.readFileSync(file, 'utf8'); } catch { return null; }
  try { return JSON.parse(txt); }
  catch (e) {
    try {
      const bad = file + '.corrupt-' + Date.now();
      fs.renameSync(file, bad);
      const _sw = sweepCorrupt(path.dirname(file), path.basename(file));
      console.error(`[readJsonSafe] ⚠️ ${tag || file} 解析失败，坏文件已留档 ${bad} —— 数据还在，别当没有`
        + (_sw ? `（已自动清理 ${_sw} 份更旧的留档）` : ''));
    } catch (e2) {}
    return null;
  }
}
// ---------------- 机器学习校准：信号回验 → 命中率统计 → 概率/阈值自动修正 ----------------
const STAT_FILE = path.join(__dirname, 'stats.json');
const LEARN_HIST_FILE = path.join(__dirname, 'learn_history.json');
S.learn = readJsonSafe(STAT_FILE, 'stats.json（信号样本/分桶校准/A-B 实验）') || { signals: [], buckets: {}, scoreThreshold: 75, samples: 0, hits: 0 };
// 自主改善留档：每次自动修正（条件评分/推送阈值/概率校准）都落档，可查每次改善了啥
S.learnHistory = readJsonSafe(LEARN_HIST_FILE, 'learn_history.json（自主改善留档）') || [];
// ── 实测重标定（2026-10-01）：模型概率越高，实测命中率反而越低 ──────────────
// 事故（用户一句「评分那么高最后都涨了吗」挖出来的）：
//   全样本按概率分档的实测命中率 —— <45:20% / 45-55:68% / 55-65:66% / 65-75:49% / ≥75:28%。
//   概率≥75 的票次日真涨停率只有 4.6%，45~70 档却有 22.9%，差 5 倍。
//   根因：高分票基本是补涨龙/相似走势这类**已经涨过的追高票**，未启动票（histzt/auczt）反而准。
//   而闸门和排序都按模型概率走 → 等于专挑命中率往下走的那一截推给你。
// 修法：用「同族群 + 同概率档」的历史实测命中率，替换模型概率去判门槛和排序。
//   ⚠️ 证据不足就绝不改：档内 <20 条 或 跨 <5 个交易日 → 沿用原概率。
//      宁可不改，也不能拿三五天的噪声把系统改坏（这条与 learnall 的"证据不够不下结论"同源）。
// 两级证据标准：
//   · 常规：≥20 条 且 跨 ≥5 个交易日（小样本必须跨够天数，三五天的噪声不能改系统）
//   · 大样本放宽：≥150 条 且 跨 ≥3 日 —— 样本大到这个程度，实测率与基准差一倍以上时
//     （如 75+ 档 285 条实测 28% vs 全局基准 51%），再以"天数不够"为由不改，就是拿规矩害自己：
//     不校准 = 继续按模型 97% 放行这批实测只有 28% 的票。
const EMP_MIN_N = 20, EMP_MIN_DAYS = 5;
const EMP_BIG_N = 150, EMP_BIG_DAYS = 3;
// 第三级「强证伪」：样本够大、且与模型声称差得离谱时，天数不足也必须生效。
//   反例：75+ 档 118 条实测 36%，模型却声称 75%~97%（档中值 80）——差 44 个点，
//   而 118 条的标准误只有 4.4 个点。这么大的鸿沟不可能是"两天噪声"造成的，
//   此时再以天数不够为由沿用它，就是拿规矩把已知的错误保留下来。
//   ⚠️ 单向：只在【实测远低于模型】时生效。实测远高于模型时不放行（那更可能是噪声抬分，
//      且放行只会让门槛变松、多推票，与"宁可不改"的保守取向一致）。
const EMP_REFU_N = 80, EMP_REFU_DAYS = 2, EMP_REFU_GAP = 25;
// 档中值 = 模型在这一档"声称"的概率，用来比对实测差了多少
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
function isPostHocSample(s) {
  if (!s || isBacktestSample(s)) return false;
  return POST_HOC_TYPES.has(s.type) ||
    !!((s.type!=='auczt' || LearningIntegrity.validSameDay(s)) && s.resolved && s.resolved.limitUp && +(s.resolved.maxGain || 0) <= 0.5);
}
const SKIP_RULE = {
  empNoNd: '缺次日回验口径（sig.nd）',
  empVoid: '样本已作废',
  empNoProb: '缺原始概率',
  empBacktest: '历史回测样本（事后倒推，按设计不进实测标定）',
  empPostHoc: '事后样本（登记时已封板 / zt / review）',
  empRetiredScale: 'prob 退役刻度样本（ig 前旧/中两代标定，与新刻度不是同一把尺子）',
  buyHeld: '已持有（同票不重复买）',
  buyNoPrice: '取不到有效价',
  buyTacticCap: '环境不允许：战法仓位上限为空仓',
  buyStalePrice: '没有实时行情（陈旧价不成交）',
  buyMonitorCapacity: '持仓已达监控容量（暂停自动买入）',
  buySealed: '已封涨停（一字板买不进）',
  buyLowerLimit: '报价触及或低于跌停，模拟盘不成交',
  buyNoCash: '现金不足一手',
  buyOverCash: '现金不足（含手续费）',
  ztNoCache: 'K线缓存读取失败',
  ztNoKline: 'K线不足 40 根',
  ztBadKline: '日线身份、时序、收盘或成交证据不足',
  ztJunk: 'ST／退市／次新等名称过滤',
  ztCheap: '股价低于 2 元',
  ztSealed: '已封板（追不进去）',
  ztLianban: '4 连板以上不推',
  ztNoFeat: '形态特征不足',
  ztNoPred: '模型无输出',
  trNoCache: 'K线缓存读取失败',
  trNoKline: 'K线不足 25 根',
  trBadKline: '日线身份、时序、收盘或成交证据不足',
  trJunk: 'ST／退市名称过滤',
  trCheap: '股价低于 2 元',
  trSealed: '已封板（追不进去）',
  trLianban: '4 连板以上不推',
  trHyg: '流通市值不足 50 亿 / 20 日内上蹿下跳',
  trNoFeat: '形态特征不足',
  trNoPred: '模型无输出',
  suRun:'连续收涨不足 3 天',
  suGentle:'连续区间单日涨幅不在 0 至 7% 规则内',
  suCum:'累计涨幅不在 2% 至 25% 范围',
  suMa:'未满足 20 日均线价格或走势条件',
  suMissing:'收涨区间或均线输入不足'
};
const _skipTally = { n: 0, by: {}, at: 0 };
function skipAdd(kind, n) {
  const k = String(kind || '');
  if (!SKIP_RULE[k]) return 0;                 // ⛔ 未登记的跳过原因不许悄悄混进来
  const add = Number.isFinite(Number(n)) ? Math.max(1, Math.round(Number(n))) : 1;
  _skipTally.n += add;
  _skipTally.by[k] = (_skipTally.by[k] || 0) + add;
  _skipTally.at = Date.now();
  return add;
}
let _empSkip = { scanned: 0, live: 0, by: {} };
let _empCache = { t: 0, map: {}, done: false };
function empTable() {
  const now = Date.now();
  if (_empCache.done && now >= _empCache.t && now - _empCache.t < 5 * 60 * 1000) return _empCache.map;
  const m = {};
  // ⛔ dv 轮：命中率的分母必须说清楚是谁。以前这两个 continue 静默跳过，
  //    面板上「55 档实测 60%（n=30）」的 n 是跳完之后剩下的，而样本库另外 1591 条去哪了没人知道。
  const sk = { scanned: 0, live: 0, by: {} };
  const bumpSkip = kk => { sk.by[kk] = (sk.by[kk] || 0) + 1; skipAdd(kk); };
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
  for (const s of (S.learn.signals || [])) {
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
    if (isPostHocSample(s)) { bumpSkip('empPostHoc'); continue; }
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
  _empCache = { t: now, map: m, done: true };
  _empSkip = sk;
  return m;
}
// One shared lock protects manual, scheduled and startup requests.
let learningOperation = {state:'idle',kind:null,startedAt:null,finishedAt:null,beforeMatured:null,afterMatured:null,fetched:0,attempted:0,newOutcomes:0,error:null};
function learningStatus(){
  const now=Date.now();
  return {...LearningIntegrity.status(S.learn.signals,learningOperation,now),quality:LearningSampleAudit.summary(S.learn,now)};
}
const userConfigStore = openUserConfigStore(CFG_FILE, path.join(__dirname, 'config.json'));
Object.assign(S.config, userConfigStore.initial);
delete S.config.wecomWebhook;
const exchangeRoster = require('./src/server/exchange-roster').createExchangeRoster(__dirname);
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
};
const CFG_RANGE = {
  probThreshold:      { def: 0.82, min: 0, max: 1,           hint: '0~1 的比例（0.82 = 82%，不是 82）' },
  pushMinProb:        { def: 52,   min: 0, max: 100,         hint: '百分数 0~100（0 = 不限）' },
  pushMinProbPre:     { def: 40,   min: 0, max: 100,         hint: '百分数 0~100（0 = 不限）' },
  simGate:            { def: 55,   min: 0, max: 100,         hint: '相似度 0~100' },
  bigMoneyPct:        { def: 6,    min: 0, max: 100,         hint: '百分数 0~100' },
  activePctThreshold: { def: 6,    min: 0, max: 100,         hint: '百分数 0~100' },
  pushMaxPerDay:      { def: 350,  min: 0, max: 2000,        hint: '条/天（0 = 不限）' },
  pushDailyMsgs:      { def: 15,   min: 0, max: 200,         hint: '条/天（0 = 不限）' },
  pushMaxPerCode:     { def: 3,    min: 0, max: 100,         hint: '次/天（0 = 不限）' },
  pushCooldownMin:    { def: 30,   min: 0, max: 7 * 24 * 60, hint: '分钟（0 = 不冷却）' }
};
const _govCfg = k => {
  const d = CFG_RANGE[k];
  const v = S.config ? S.config[k] : undefined;
  // ⛔ 「没配过」不等于 0：`Number(null)` 和 `Number('')` 都是 0，而 0 在这些键上是有实义的
  //    （pushMinProb=0 → 完全不限 / pushCooldownMin=0 → 不冷却 / probThreshold=0 → 不限）。
  //    手改 config.json 写成 null 或空串，本意是"没配"，照 Number 转会被当成"我要不限"——
  //    这正是 bn 轮在**写入端**已经堵过的那个坑，读取端当时漏了同一条。
  if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) return d ? d.def : 0;
  const n = Number(v);
  if (!d) return Number.isFinite(n) && n >= 0 ? n : 0;      // 未登记的键：沿用旧行为，不改动语义
  return Number.isFinite(n) && n >= d.min && n <= d.max ? n : d.def;
};
// 「概率推送线」唯一读取口（量纲是 0~1 的比例，与上面那些 0~100 的百分数键不是一回事）：
//   以前四处**裸读** S.config.probThreshold —— 键被删了或值坏了就是 undefined，
//   `* 100` 之后变 NaN，判定式 `probC > NaN` 恒 false → 整个模块永久静默，日志一行不报；
//   另一处 `(S.config && S.config.probThreshold) || null` 又把**合法的 0**（= 不限，CFG_RANGE
//   明写下界就是 0）静默吞成 null —— 同一个键的"空值 / 零值"在两个入口下结论正好相反。
const probThreshold = () => _govCfg('probThreshold');
// 唯一出口：v 为 null/undefined/非数字 → '-'（不许显示成 0pp 冒充"没有差距"）
// opt.signed=false 时不带正号（前面已有「低/高」这类方向词的场合用）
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
const { createFastStockWatch, isWatchCode, MAX_WATCH } = require('./src/core/fast-stock-watch');
const fastStockWatch = createFastStockWatch(path.join(__dirname, 'data', 'fast-stock-watch.json'));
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
      const {fundsObservationView}=require('./src/core/quote-observation-view');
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
// ── 双实例去重：本地(开发调试)与线上(生产)是两套进程，若都发飞书 = 同一条提醒来两份 ──
// config.json 里 pushRole='replica' 的实例只更新面板、不外发（本机默认这么配）；
// 线上实例不带该字段（或 'primary'）→ 由它独挑推送。这样电脑开着也不会重复打扰。
// ⚠️ 不能看 force：定时任务普遍用 pushAll(text, true) 来跳过夜间静默，
//    若副本只拦 !force，这些定时推送照样会外发 → 重复推送照旧。
//    副本不能通过启动环境覆盖外发权限，隔离验证使用本地信箱。
const isReplica = () => S.config?.pushRole === 'replica';
// ---------------- 推送节流器（Push Governor）：不给ListView式轰炸 ----------------
// 2026-09-29 用户质问："你今天推送了那么多样本我怎么看的过来你考虑过没有？"
// 查了 stats.json 的真实数据，情况比想象的严重：
//   平时每天只登记 11~21 条信号，而 2026-09-28 一天登记了 366 条 / 涉及 207 只票。
//   更要命的是重复率 43.5% —— 同一只票被 2~5 个模块各推一遍
//   （605177 被 fastin/ztprob/pool/trend/bigmoney 五个模块各推一次）。
// 根因：每个模块各自维护自己的去重表（S.lastPush / S.bigMoneyPushed / S.simPushed …），
//       模块之间互不通气，也没有任何日额度，结果就是"每个模块都觉得自己只推了几条"。
// 解法：在出口前统一加一道节流器 —— ①每日名额 ②每票每日上限 ③跨类型去重 ④冷却期 ⑤强势信号预留席位
const PUSH_GOV = { day: '', codes: new Map(), total: 0, dropped: 0, lowProb: 0, noScore: 0, follow: 0, negEv: 0 };
function pushGovBlocked() {
  const dropped = Math.max(0, +PUSH_GOV.dropped || 0);
  const lowProb = Math.min(Math.max(0, +PUSH_GOV.lowProb || 0), dropped);
  // ⛔ 五类互不包含（dc 轮「三类互不包含」的延续，go 轮加第四类：跟风涨停；ig 轮加第五类：EV 为负）——
  //    noScore 是第三类（取不到质量分被拦），follow 是 go 轮 C3 的第四类
  //    （当日涨停池角色=跟风，按用户设置不推），negEv 是 #261 的第五类
  //    （同型信号实盘 EV 显著为负，ig 轮），都不许被算进 throttled 里冒充"重复/冷却"。
  const follow = Math.min(Math.max(0, +PUSH_GOV.follow || 0), Math.max(0, dropped - lowProb));
  const noScore = Math.min(Math.max(0, +PUSH_GOV.noScore || 0), Math.max(0, dropped - lowProb - follow));
  const negEv = Math.min(Math.max(0, +PUSH_GOV.negEv || 0), Math.max(0, dropped - lowProb - follow - noScore));
  return { dropped, lowProb, follow, noScore, negEv, throttled: Math.max(0, dropped - lowProb - follow - noScore - negEv) };
}
// 「今日推了几只票」：total 是一条**推送**记一次（同票不同模块各记一次，上限 pushMaxPerCode），
//   而"只"是股票的量词 —— 这两个数不是一回事，日志里以前两个都叫"只"。
function pushGovCodesN() {
  let n = 0;
  try { for (const r of PUSH_GOV.codes.values()) if (r && (+r.n || 0) > 0) n++; } catch { }
  return n;
}
// ---------------------------------------------------------------------------
// ⚠️ 2026-09-29 重大纠偏：曾经把「每天最多推 30 只」当成闸门，是**方向性错误**。
// 那天线上实测数据是：全天只放出去 30 只，**却被闸掉了 257 只**；
// 而放出去的那 30 只是**先到先得**抢到名额的，压根不是当天最强的 ——
// 于是用户问：「今天上涨的你为什么没提前发现？」
//   答案很刺眼：发现了，但被我自己这道额度墙拦在门里。
// 用户原话：「我不是要你一天只推三十条，你可以推，但命中率要高。」
// → 额度退居**兜底**位置（默认 350，配成 0 即不限），主闸门换成**预估胜率门槛**，
//   并且在名额紧张时按质量从高到低分配，而不是按来的先后顺序。
//   2026-09-29 用户追加：「推送数量还可以追加到 350」—— 既然主闸门已是胜率门槛，
//   额度只是防止极端行情下被刷爆的安全网，放宽到 350 既给了空间又不会失控。
// ---------------------------------------------------------------------------
const pushQuota = () => {
  const n = _govCfg('pushMaxPerDay');
  // ⛔ 不许再写 `Math.max(3, n)`（2026-10-06 修）：填 1 或 2 会被静默抬成 3 ——
  //    写入端 CFG_RANGE 的下界是 0、上界 2000，1 和 2 是它明确接受的值，
  //    使用端却换成另一个数，用户看到"已保存"实际生效的是 3，还不报错。
  //    要设下限就在**写入端**用 CFG_RANGE 挡（挡得住、说得清），不要在使用端偷偷改。
  return n <= 0 ? Infinity : n;   // 0 / 负数 = 不限量（注意：不能写成 `||默认`，0 是真配置项）
};
// 预估胜率门槛：低于此值的一律不发。这是"命中率"的主闸门。
const pushMinProb = () => _govCfg('pushMinProb');
const _modDay = { day: '', n: {} };
function pushGovStat() {
  try { govResetIfNewDay(); } catch {}
  const q = pushQuota();
  return {
    // Infinity 不能进 JSON（会变 null），这里显式转成 0 表示"不限"
    quota: q === Infinity ? 0 : q, unlimited: q === Infinity,
    // ⛔ 面板与推送脚注读同一份口径（pushGovBlocked / pushGovCodesN），不许各拼一份：
    //    used=条、codes=只、throttled=真·重复冷却（不含胜率不足），三者互不重叠。
    used: PUSH_GOV.total, codes: pushGovCodesN(), left: q === Infinity ? -1 : Math.max(0, q - PUSH_GOV.total),
    dropped: pushGovBlocked().dropped, lowProb: pushGovBlocked().lowProb, follow: pushGovBlocked().follow, negEv: pushGovBlocked().negEv, throttled: pushGovBlocked().throttled,
    // gq 轮（go 轮 C2 的收尾）：minProb 给**当前真正生效的胜率门**，不再是原始配置值。
    //   go 轮只改了面板「承诺区」显示生效值，统计脚注（本字段）还是老口径 ——
    //   偏冷日承诺区写「胜率门 60%」、脚注写「胜率门 52%」，同一屏两个数，
    //   正是「同一份数据两个口径」的老毛病（memory 里踩过 5 次的那类）。
    //   envCold 判不出（缺温度数据）时两者相同，不制造差异。
    minProb: (typeof pushMinProbEff === 'function') ? pushMinProbEff() : pushMinProb(),
    minProbCfg: pushMinProb(),          // 原始配置值（面板要显示「配置 52 / 生效 60」时用）
    // ⛔ 这里给的是**原始配置值**：0 就写 0（= 不限），不许 Math.max(1,…) 美化成 1，
    //    否则面板/接口看到的上限与真正生效的上限不是同一个数（写入端与校验端一致）
    day: PUSH_GOV.day, maxPerCode: _govCfg('pushMaxPerCode'), cooldownMin: _govCfg('pushCooldownMin'),
    // 「少而精」条数闸门：今日已发几条、每类几条、拦了几条
    msgs: { total: MSG_STAT.total, cap: _govCfg('pushDailyMsgs'), by: MSG_STAT.by || {}, blocked: MSG_STAT.blocked || 0, caps: MSG_CAP },
    emp: empTable()   // 实测重标定表：各族群×各概率档的真实命中率（供面板核对模型准不准）
  };
}
// ── 当日推送闸门的持久化（2026-10-06 修，本轮新角度：**改了内存但没落盘**）────────────
// 这类故障不报错、不崩，只是「闸门悄悄失效」，而它守的恰恰是用户最反感的那件事。
// PUSH_GOV（今日已推几只 / 每只票今天推过几次 / 冷却到几点）与
// _modDay（每个模块今天还剩几条额度）是**当日防刷屏的全部状态**，原来是纯内存、从不落盘：
//   · 今天已经推过 80 只 → 重启 → 名额"满了"又能再推 80 只；
//   · 某只票今天已推 2 次（到上限）或 30 分钟前刚推过 → 重启 → 次数与冷却全忘，立刻再推一遍；
//   · 某模块今天已用满额度 → 重启 → 从头再来一轮。
// 而线上实例会被平台回收后**冷启动**（不发版也会发生），于是这道 2026-10-01 专门为治
// 「推送跟菜市场一样全是票」加的闸，**每次冷启动后都要失效一次**。
// 现在落盘，按 day 恢复；day 变了自动重置，与内存里原有的换日逻辑完全一致。
// ⚠️ PUSH_GOV.dropped / lowProb 是纯统计（脚注里的数字），不落盘 —— 它们每轮都变，
//    跟着一起写会把落盘频率拉高一个量级，而丢掉只影响文案里的计数、不影响闸门。
// New candidate implementation. Replace the original PUSH_GOV_FILE block
// through its immediate loadPushGov(); call; keep that first load in place.
const PUSH_GOV_FILE = path.join(__dirname, 'pushgov.json');
// MSG_STAT is declared later. Stage its disk state here rather than reading a
// lexical binding inside its temporal dead zone.
const _pushGovPersistence = { loaded: false, text: null, document: null, error: '',
  quota: null, quotaBlocked: '', legacyQuotaDay: '', quotaTarget: null,
  assistantHistory: null, assistantHistoryBlocked: '' };
function pushGovDay(value) {
  if (typeof value !== 'string' || !/^(?:\d{8}|\d{4}-\d{2}-\d{2})$/.test(value)) return '';
  const raw = value.replace(/-/g, '');
  const iso = raw.slice(0, 4) + '-' + raw.slice(4, 6) + '-' + raw.slice(6, 8);
  const time = Date.parse(iso + 'T00:00:00.000Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === iso ? raw : '';
}
function pushGovIsoDay(value) {
  const day = pushGovDay(value);
  return day ? day.slice(0, 4) + '-' + day.slice(4, 6) + '-' + day.slice(6, 8) : '';
}
function messageQuotaRecord(raw) {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.version !== 1 || !pushGovDay(raw.day) ||
      Object.keys(raw).sort().join(',') !== 'blocked,by,day,total,version' ||
      !Number.isSafeInteger(raw.total) || raw.total < 0 || !Number.isSafeInteger(raw.blocked) || raw.blocked < 0 ||
      !raw.by || typeof raw.by !== 'object' || Array.isArray(raw.by) || Object.keys(raw.by).length > 64) return null;
    const by = {}; let total = 0;
    for (const [key, count] of Object.entries(raw.by)) {
      if (!key || key.length > 80 || /[\x00-\x1f\x7f]/.test(key) || ['__proto__', 'prototype', 'constructor'].includes(key) ||
        !Number.isSafeInteger(count) || count < 0) return null;
      total += count; if (!Number.isSafeInteger(total)) return null;
      by[key] = count;
    }
    if (total !== raw.total) return null;
    return { version: 1, day: raw.day, total: raw.total, by, blocked: raw.blocked };
  } catch { return null; }
}
function assistantDispatchIndexRecord(state) {
  try {
    if (!state || Object.keys(state).some(key => !['version', 'day', 'entries', 'blocked', 'legacyUnknownDay'].includes(key))) return null;
    return require('./src/server/assistant-dispatch-index').normalizeIndex({
    version: state.version, day: state.day, entries: state.entries }); } catch { return null; }
}
function blockPushGovStorage(reason) {
  _pushGovPersistence.error = reason;
  if (PUSH_GOV.assistantMessages) PUSH_GOV.assistantMessages = { ...PUSH_GOV.assistantMessages, blocked: reason };
  return false;
}
function verifyPushGovStorage() {
  if (!_pushGovPersistence.loaded || _pushGovPersistence.error) return false;
  try {
    const disk = fs.readFileSync(PUSH_GOV_FILE, 'utf8');
    return disk === _pushGovPersistence.text || blockPushGovStorage('pushgov-content-changed');
  } catch (error) {
    if (error?.code === 'ENOENT' && _pushGovPersistence.text === null) return true;
    return blockPushGovStorage('pushgov-storage-unavailable');
  }
}
function bindMessageQuota(target) {
  _pushGovPersistence.quotaTarget = target;
  const record = _pushGovPersistence.quota;
  if (record) Object.assign(target, { day: record.day, total: record.total, by: { ...record.by }, blocked: record.blocked });
}
function loadPushGov() {
  const today = typeof todayStr === 'function' ? todayStr() : '';
  const day = pushGovDay(today), iso = pushGovIsoDay(today);
  if (!day) return blockPushGovStorage('pushgov-clock-invalid');
  if (_pushGovPersistence.loaded && !verifyPushGovStorage()) return false;
  let raw = null, text = null;
  try { text = fs.readFileSync(PUSH_GOV_FILE, 'utf8'); raw = JSON.parse(text); }
  catch (error) {
    if (error?.code !== 'ENOENT') { _pushGovPersistence.loaded = true; return blockPushGovStorage('pushgov-corrupt-or-unreadable'); }
  }
  if (text !== null) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !pushGovDay(raw.day) || pushGovDay(raw.day) > day ||
      !Number.isSafeInteger(raw.total) || raw.total < 0 || !Array.isArray(raw.codes) || !Array.isArray(raw.fastin) ||
      !raw.modDay || typeof raw.modDay !== 'object' || Array.isArray(raw.modDay) ||
      !raw.modDay.n || typeof raw.modDay.n !== 'object' || Array.isArray(raw.modDay.n) ||
      (raw.modDay.day && (!pushGovDay(raw.modDay.day) || pushGovDay(raw.modDay.day) > day))) {
      _pushGovPersistence.loaded = true; return blockPushGovStorage('pushgov-record-invalid');
    }
    const seen = new Set();
    for (const pair of raw.codes) {
      const [code, item] = Array.isArray(pair) ? pair : [];
      if (!Array.isArray(pair) || pair.length !== 2 || typeof code !== 'string' || !/^\d{6}$/.test(code) || seen.has(code) ||
        !item || !Number.isSafeInteger(item.n) || item.n < 0 || !Number.isSafeInteger(item.ts) || item.ts < 0 ||
        !Array.isArray(item.types) || item.types.some(type => typeof type !== 'string')) {
        _pushGovPersistence.loaded = true; return blockPushGovStorage('pushgov-record-invalid');
      }
      seen.add(code);
    }
    if (Object.values(raw.modDay.n).some(value => !Number.isSafeInteger(value) || value < 0) ||
      raw.fastin.some(pair => !Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string' || !pair[1] || typeof pair[1] !== 'object')) {
      _pushGovPersistence.loaded = true; return blockPushGovStorage('pushgov-record-invalid');
    }
  }
  _pushGovPersistence.loaded = true; _pushGovPersistence.text = text; _pushGovPersistence.document = raw;
  const oldDay = raw ? pushGovDay(raw.day) : '';
  const quotaPresent = raw && Object.hasOwn(raw, 'messageQuota');
  let quota = quotaPresent ? messageQuotaRecord(raw.messageQuota) : null;
  _pushGovPersistence.quotaBlocked = ''; _pushGovPersistence.legacyQuotaDay = '';
  if (quotaPresent && (!quota || pushGovDay(quota.day) > day)) {
    _pushGovPersistence.quotaBlocked = 'message-quota-record-invalid'; quota = null;
  } else if (!quotaPresent && raw && oldDay === day) {
    _pushGovPersistence.quotaBlocked = 'message-quota-legacy-unknown';
    _pushGovPersistence.legacyQuotaDay = oldDay;
  } else if (!quota || pushGovDay(quota.day) < day) quota = { version: 1, day: today, total: 0, by: {}, blocked: 0 };
  _pushGovPersistence.quota = quota;
  if (_pushGovPersistence.quotaTarget && quota) bindMessageQuota(_pushGovPersistence.quotaTarget);

  const indexPresent = raw && Object.hasOwn(raw, 'assistantMessages');
  let index = null;
  try { if (indexPresent) index = require('./src/server/assistant-dispatch-index').normalizeIndex(raw.assistantMessages); } catch {}
  if (indexPresent && (!index || index.day > iso || Object.values(index.entries).some(row => row.at > Date.now()))) {
    PUSH_GOV.assistantMessages = { blocked: 'assistant-history-invalid', legacyUnknownDay: '' };
  } else if (!indexPresent && raw && oldDay === day) {
    PUSH_GOV.assistantMessages = { blocked: 'assistant-history-legacy-unknown', legacyUnknownDay: iso };
  } else {
    PUSH_GOV.assistantMessages = { ...(index || { version: 1, day: iso, entries: {} }), blocked: '', legacyUnknownDay: '' };
  }
  // Capture only this writer's five scheduled reports. Earlier history remains
  // unknown; neither the current index nor the trimmed display log proves it.
  _pushGovPersistence.assistantHistory = null;
  _pushGovPersistence.assistantHistoryBlocked = '';
  const captureIndex = !PUSH_GOV.assistantMessages.blocked && assistantDispatchIndexRecord(PUSH_GOV.assistantMessages);
  const capture = require('./src/server/assistant-delivery-history');
  if (raw && Object.hasOwn(raw, 'assistantHistory')) {
    const history = captureIndex && capture.normalizeAssistantDeliveryHistory(raw.assistantHistory, { index: captureIndex });
    if (!history || history.coverage.throughAt > Date.now())
      _pushGovPersistence.assistantHistoryBlocked = 'assistant-capture-history-invalid';
    else _pushGovPersistence.assistantHistory = history;
  } else if (captureIndex) {
    const started = capture.beginAssistantDeliveryHistory({ index: captureIndex, at: Date.now() });
    if (started.ok) _pushGovPersistence.assistantHistory = started.history;
    else _pushGovPersistence.assistantHistoryBlocked = 'assistant-capture-source-unavailable';
  }
  // Preserve legacy counters on the same day. Only valid dated old records can
  // take the existing daily-reset path; malformed storage never becomes zero.
  PUSH_GOV.day = today; PUSH_GOV.total = oldDay === day ? raw.total : 0;
  PUSH_GOV.codes = new Map(oldDay === day ? raw.codes.map(([code, item]) => [code, { ...item, types: new Set(item.types) }]) : []);
  _modDay.day = today; _modDay.n = raw && pushGovDay(raw.modDay.day) === day ? { ...raw.modDay.n } : {};
  if (raw) for (const [code, record] of raw.fastin) if (pushGovDay(record.d) === day) S.fastinRepeat.set(code, record);
  return true;
}
function savePushGov() {
  if (typeof isReplica === 'function' && isReplica()) return false;
  if (!verifyPushGovStorage()) return false;
  const today = typeof todayStr === 'function' ? todayStr() : '';
  const day = pushGovDay(today), iso = pushGovIsoDay(today);
  if (!day || pushGovDay(PUSH_GOV.day) > day || pushGovDay(_modDay.day) > day) return blockPushGovStorage('pushgov-clock-invalid');
  try {
    const prior = _pushGovPersistence.document || {};
    const sameDay = pushGovDay(PUSH_GOV.day) === day;
    const doc = { ...prior, day: today, total: sameDay ? PUSH_GOV.total : 0,
      codes: sameDay ? [...PUSH_GOV.codes.entries()].map(([code, item]) => [code, { n: item.n, ts: item.ts, types: [...(item.types || [])] }]) : [],
      modDay: { day: today, n: pushGovDay(_modDay.day) === day ? { ..._modDay.n } : {} },
      fastin: [...S.fastinRepeat.entries()] };
    if (!_pushGovPersistence.quotaBlocked) {
      const target = _pushGovPersistence.quotaTarget || _pushGovPersistence.quota;
      const quota = target && messageQuotaRecord({ version: 1, day: target.day, total: target.total, by: target.by, blocked: target.blocked });
      if (!quota || pushGovDay(quota.day) > day) return blockPushGovStorage('message-quota-record-invalid');
      doc.messageQuota = quota;
    }
    let state = PUSH_GOV.assistantMessages;
    if (state?.blocked === 'assistant-history-legacy-unknown' && state.legacyUnknownDay && state.legacyUnknownDay < iso) {
      state = { version: 1, day: iso, entries: {}, blocked: '', legacyUnknownDay: '' };
      PUSH_GOV.assistantMessages = state;
    }
    if (state && !state.blocked) {
      const index = assistantDispatchIndexRecord(state);
      if (!index || index.day > iso || Object.values(index.entries).some(row => row.at > Date.now()))
        PUSH_GOV.assistantMessages = { ...state, blocked: 'assistant-history-invalid' };
      else if (!_pushGovPersistence.assistantHistoryBlocked) {
        const capture = require('./src/server/assistant-delivery-history');
        let history = _pushGovPersistence.assistantHistory;
        if (!history && !Object.hasOwn(prior, 'assistantHistory')) {
          const started = capture.beginAssistantDeliveryHistory({ index, at: Date.now() });
          if (started.ok) history = started.history;
        }
        history = capture.normalizeAssistantDeliveryHistory(history, { index });
        if (!history || history.coverage.throughAt > Date.now())
          _pushGovPersistence.assistantHistoryBlocked = 'assistant-capture-history-invalid';
        else {
          // Index and every retained transition are one atomic commit. A quota
          // write must never advance the index while leaving its archive behind.
          doc.assistantMessages = index;
          doc.assistantHistory = history;
          _pushGovPersistence.assistantHistory = history;
        }
      }
    }
    // If only an optional domain is unknown/corrupt, preserve its exact stored
    // presence/value. Ordinary valid quotas must not erase or unlock that domain.
    const text = JSON.stringify(doc);
    if (atomicWrite(PUSH_GOV_FILE, text) !== true) return blockPushGovStorage('pushgov-write-unconfirmed');
    // Windows 对只读文件句柄执行 fsync 会返回 EPERM；刚完成原子替换的文件须用可写句柄同步。
    const fd = fs.openSync(PUSH_GOV_FILE, process.platform === 'win32' ? 'r+' : 'r'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    const dir = fs.openSync(path.dirname(PUSH_GOV_FILE), 'r');
    try {
      try { fs.fsyncSync(dir); } catch (error) {
        // Windows 不支持经 Node fsync 目录项；仍实际尝试，EIO 等其他错误继续失败关闭。
        if (process.platform !== 'win32' || !['EACCES', 'EPERM', 'EINVAL', 'EISDIR'].includes(error?.code)) throw error;
      }
    } finally { fs.closeSync(dir); }
    if (fs.readFileSync(PUSH_GOV_FILE, 'utf8') !== text) return blockPushGovStorage('pushgov-readback-unconfirmed');
    _pushGovPersistence.text = text; _pushGovPersistence.document = doc;
    if (doc.messageQuota && !_pushGovPersistence.quotaBlocked) _pushGovPersistence.quota = doc.messageQuota;
    return true;
  } catch { return blockPushGovStorage('pushgov-write-unconfirmed'); }
}
loadPushGov();
function govResetIfNewDay() {
  const d = (typeof todayStr === 'function') ? todayStr() : '';
  if (PUSH_GOV.day !== d) {
    // ⛔ 统计类的数必须跟着一起清零：漏掉 lowProb 时它就成了"自进程启动以来的累计"，
    //    而脚注写的是「今日 N 条因预估胜率不足被挡」—— 一个跨天不清零的数被当成今天的数报出去。
    PUSH_GOV.day = d; PUSH_GOV.codes = new Map(); PUSH_GOV.total = 0; PUSH_GOV.dropped = 0; PUSH_GOV.lowProb = 0; PUSH_GOV.noScore = 0; PUSH_GOV.follow = 0; PUSH_GOV.negEv = 0;
    console.log(`[gov] 新交易日，推送额度重置：名额 ${pushQuota()} 条/天`);
    savePushGov();   // 换日也要落盘：否则重启后读到的还是昨天的 day（会被判跨日丢弃，等于白记一天）
  }
}
// ---------------- 推送流水：让「到底发没发出去」可查，不再靠猜 ----------------
// 背景：定时推送（9:25竞价 / 15:30复盘 / 21:00新闻）以前失败了只在服务器日志里留一行，
//       你在手机前只能凭"好像没收到"来判断 —— 正是这类静默失败最容易让人错过行情。
// 现在每条 pushAll 都记一条流水（标题/时间/通道/结果），面板与 /api/push-log 都能拉到。
const PUSH_LOG = [];
const PUSH_LOG_FILE = path.join(__dirname, 'pushlog.json');
// ④ 本地耐久化（用户「先连本地看看效果再决定」）：pushlog 每次 flush 同时镜像到本地 durable/ 目录，
//    启动时把 durable 副本合并回内存（按 ts+标题+状态 去重），恢复被 500 容量上限裁掉的早期证据。
//    本地副本在用户机器磁盘上随进程重启/回收存活——先本地验证，再决定是否上云。
const DURABLE_DIR = path.join(__dirname, 'durable');
const _pushLogOriginalArchive=require('./src/server/pushlog-original-archive').createPushLogArchive(path.join(DURABLE_DIR,'pushlog-original-audit.json'));
const _pushLogArchiveHealth={ready:null,lastSuccessAt:null,lastFailureAt:null,reason:null,rejectedCalls:0,retryAfter:0};
function preservePushLogOriginals(records) {
  const now=Date.now();
  if(!Number.isSafeInteger(now)||now<=0||now>8640000000000000){Object.assign(_pushLogArchiveHealth,{ready:false,reason:'ARCHIVE_CLOCK_INVALID'});return false;}
  if(now<_pushLogArchiveHealth.retryAfter){_pushLogArchiveHealth.rejectedCalls=Math.min(Number.MAX_SAFE_INTEGER,_pushLogArchiveHealth.rejectedCalls+1);return false;}
  try{
    if(_pushLogOriginalArchive.capture(records)!==true)throw Error('archive not confirmed');
    Object.assign(_pushLogArchiveHealth,{ready:true,lastSuccessAt:now,reason:null,retryAfter:0});return true;
  }catch(error){
    Object.assign(_pushLogArchiveHealth,{ready:false,lastFailureAt:now,retryAfter:now+1000,
      reason:/^[A-Z0-9_]{1,64}$/.test(error?.code||'')?error.code:'ARCHIVE_UNAVAILABLE',
      rejectedCalls:Math.min(Number.MAX_SAFE_INTEGER,_pushLogArchiveHealth.rejectedCalls+1)});
    // Never report this failure through pushLog/the same broken notification path.
    try{console.error('[pushlog] 原件档案不可用，已拒绝投影改写及新派发；核对站内自检');}catch{}
    try{require('./src/core/runtime-trace').begin('notification.dispatch').end('blocked','SOURCE_UNAVAILABLE');}catch{}
    return false;
  }
}
Object.defineProperty(PUSH_LOG,'archiveOriginal',{value:preservePushLogOriginals});
const {safeNotificationRecord}=require('./src/core/notification-delivery-view');
Object.defineProperty(PUSH_LOG,'safeRecord',{value:row=>safeNotificationRecord(row,redactSecrets)});
Object.defineProperty(PUSH_LOG,'archivedToday',{value:(titleRe,day)=>{
  try{return require('./src/server/feishu-archive-admission').archivedDailyReportHold(_pushLogOriginalArchive,{
    day,dayOf:dayKeyOf,matches:title=>{titleRe.lastIndex=0;return titleRe.test(title);},isOutRecord:row=>pushIsOutStatus(row?.status)});
  }catch{
    Object.assign(_pushLogArchiveHealth,{ready:false,reason:'ARCHIVE_DAILY_RECOVERY_UNVERIFIED',lastFailureAt:Date.now()});
    // An unverifiable old dispatch is a hold, never permission to replay it.
    return true;
  }
}});
function mirrorDurable() {
  try {
    if (!fs.existsSync(DURABLE_DIR)) fs.mkdirSync(DURABLE_DIR, { recursive: true });
    if(typeof PUSH_LOG.archiveOriginal!=='function'||PUSH_LOG.archiveOriginal(PUSH_LOG)===true)
      atomicWrite(path.join(DURABLE_DIR, 'pushlog.json'), JSON.stringify(PUSH_LOG));
    atomicWrite(path.join(DURABLE_DIR, 'marketBeta.json'), JSON.stringify(S.marketBeta || {}));
  } catch (e) { console.error('[durable] 镜像失败（本地耐久降级，不影响主流程）:', e && e.message); }
}
// ⚠️ 以前 PUSH_LOG 是纯内存数组 —— 一发布/重启就清零，等于没有历史：
//    用户问「昨天涨停那么多你怎么没推送」，我拿不出任何证据证明推过/没推过（2026-09-30 踩到）。
//    现在落盘保留 500 条，跨重启可追溯；写盘做 3 秒节流，避免高频推送把磁盘写爆。
let _pushLogTimer = null;
function pushLogFlush() {
  if(typeof PUSH_LOG.archiveOriginal==='function'&&PUSH_LOG.archiveOriginal(PUSH_LOG)!==true){mirrorDurable();return false;}
  const saved=atomicWrite(PUSH_LOG_FILE, JSON.stringify(PUSH_LOG.slice(0, dataCapOf('pushLog'))));
  if(saved===true)try{Object.defineProperty(PUSH_LOG,'readRevision',{value:(PUSH_LOG.readRevision||0)+1,writable:true,configurable:true});}catch{/* A read hint cannot interrupt original persistence. */}
  mirrorDurable(); // ④ 每次落盘同步镜像到本地 durable/（失败静默降级）

}
try {
  const _loaded = readJsonSafe(PUSH_LOG_FILE, 'pushlog.json（推送流水）');
  // ⛔⛔ hi 轮修 TDZ 静默故障（gb 轮 10-09 引入、潜伏 5 天）：
  //    本块在**模块初始化期**执行，而 dataCapOf() 函数体读的 DATA_CAP 是 L8506 的 const ——
  //    在这里调用它 = ReferenceError(Cannot access 'DATA_CAP' before initialization)，
  //    被空 catch {} 吞掉 → 每次启动 PUSH_LOG 都是空数组：
  //      · 磁盘流水没载入内存（「500 条跨重启可追溯」名存实亡）；
  //      · 面板 /api/push-log 只剩本次进程新写的几条，历史证据看不见；
  //      · tier-2 pushedToday（落盘流水判据，sentToday 的②）重启后恒 false → 防重复只剩
  //        内存闭锁+③ 起步时刻启发式，正是「重复推送」投诉的根因土壤；
  //      · 下一次 flush 用「仅本次进程的新记录」整体覆盖磁盘 → 旧记录被静默销毁。
  //    容量不在这里裁：pushLogFlush（L6881）与入队处（L6917）都在**运行时**按 dataCapOf 裁，
  //    载入阶段全量进内存、由运行时统一收敛，避免同一容量两个口径。
  if (Array.isArray(_loaded)) {
    PUSH_LOG.archiveOriginal(_loaded);
    for (const _r of _loaded) PUSH_LOG.push(_r);
  }
  console.log('[pushlog] 已载入历史推送流水 ' + PUSH_LOG.length + ' 条');
} catch (e) { console.error('[pushlog] ⚠️ 载入推送流水失败（面板流水与 tier-2 判据将降级）:', e && e.message); }
try {
  const _dp = path.join(DURABLE_DIR, 'pushlog.json');
  const _dur = readJsonSafe(_dp, 'durable/pushlog.json（本地耐久副本）');
  if (Array.isArray(_dur) && _dur.length) {
    if(typeof PUSH_LOG.archiveOriginal==='function'&&
      (PUSH_LOG.archiveOriginal(PUSH_LOG)!==true||PUSH_LOG.archiveOriginal(_dur)!==true))throw Error('原件档案不可用，未执行启动合并');
    const _before = PUSH_LOG.length;
    // helper 缺省 cap=500；两个已读数组的总长覆盖完整去重并集，不在启动期裁历史。
    // 不读取后置 DATA_CAP；运行期 pushLog/flush 的原容量和压实规则保持不变。
    const _merged = mergePushLogs(PUSH_LOG, _dur, PUSH_LOG.length + _dur.length);
    PUSH_LOG.length = 0;
    for (const _r of _merged) PUSH_LOG.push(_r);
    if (PUSH_LOG.length > _before) console.log('[durable] 启动从本地副本恢复 ' + (PUSH_LOG.length - _before) + ' 条推送流水');
  }
} catch (e) { console.error('[durable] ⚠️ 启动合并本地副本失败（降级）:', e && e.message); }
function pushTitle(text) {
  const s = String(text || '').replace(/<[^>]+>/g, '');
  const line = (s.split('\n').find(x => x.trim()) || '').trim();
  return line.slice(0, 40) || '(空消息)';
}
const SECRET_LINE_RE = /((?:开发者|观看|新|旧|临时|一级|二级)?(?:密码|口令|密钥|秘钥|token|Token|pwd|PWD)\s*[:：]\s{0,2})(\S{3,})/g;
function redactSecrets(s) {
  let raw = String(s == null ? '' : s).replace(/https?:\/\/open\.feishu\.cn\/open-apis\/bot\/v2\/hook\/[^\s"']+/ig,'[私密地址已隐藏]');
  for(const value of [process.env.V6_FEISHU_PRIVATE_SECRET,process.env.V6_FEISHU_PUBLIC_SECRET,S.config.feishuSecSecret,S.config.feishuSecret]){
    if(typeof value==='string' && value)raw=raw.replaceAll(value,'[签名已隐藏]');
  }
  if (!raw) return raw;
  const out = raw.replace(SECRET_LINE_RE, (m, head, val) => {
    // 「****」「（已设置，未变更）」「-」这类本来就不是明文，不重复打码
    if (/^[*·•]+$/.test(val) || /^[（(]/.test(val) || val === '-') return m;
    return head + '****（已打码）';
  });
  if (out !== raw) console.warn('[安全] 出网消息触发凭据打码，原文已被替换（请检查是否有人在推送文案里写了明文密码）');
  return out;
}
function stripHtmlTags(s) {
  return String(s == null ? '' : s).replace(/<\/?(?:b|i|u|em|strong|br|hr|p|div|span|font|a|code|pre)\b[^>]*>/gi, '');
}
function pushIsOutStatus(st) {
  const s = String(st == null ? '' : st);
  if (!s) return false;
  if (s.indexOf('未发送') >= 0) return false;
  return s.indexOf('\u2705') === 0 || s.indexOf('送达结果未知') >= 0;
}
function pushLog(status, text, extra) {
  try {
    const title = pushTitle(typeof PUSH_LOG.safeRecord==='function'?PUSH_LOG.safeRecord(text):text);
    const input = { time: new Date().toLocaleString('zh-CN'), ts: Date.now(), status, title, ...extra };
    const rec = typeof PUSH_LOG.safeRecord==='function'?PUSH_LOG.safeRecord(input):input;
    if(typeof PUSH_LOG.archiveOriginal==='function'&&PUSH_LOG.archiveOriginal([...PUSH_LOG,rec])!==true)return false;
    PUSH_LOG.unshift(rec);
    // ⛔ du 轮：上限走登记（这份流水是「今天已发」唯一的落盘证据，容量变了必须一处生效）
    // ⛔ hw 轮：写入路径**保持原样不动**（十几个守门套件把它的函数体抠出来用 new Function
    //    真跑，往里加任何新符号都会让沙箱 ReferenceError、被 catch {} 吞成"一条没记"）。
    //    降噪与证据保护改由 compactPushLog（启动 + 每 5 分钟）承担，效果一样、零侵入。
    if (PUSH_LOG.length > dataCapOf('pushLog')) PUSH_LOG.length = dataCapOf('pushLog');
    // ⛔⛔ 2026-10-08 彻底修（重复推送链条的最后一环）：
    //    这些 ✅ 记录是「今天已经发过没」的**唯一落盘证据**，而写盘原本一律 3 秒节流 ——
    //    复盘 15:30 刚送达，紧接着就发布/重启（一天发好几个版本是常态），那条 ✅ 还没落盘
    //    就随内存一起没了 → 重启后 pushedToday 查不到 → 判「今天还没发」→ **再推一遍**。
    //    ⚠️ 注意 sentLockFromPushLog 与 sentToday 共用同一个 pushedToday，这条证据一丢，
    //    两道闸一起失效 —— 所以「内存闭锁收口」还差这一步才算真的堵死。
    //    真实送达频率很低（每天几条），多写一次盘的代价远小于给用户重推一遍。
    //    （用 indexOf 不用正则字面量：守门套件取函数体时会被抹掉）
    //    ⛔ hw 轮：判据仍写在这里（不换成 pushIsOutStatus）—— 见上方"写入路径保持原样"那条注释：
    //       十几个守门套件把本函数体抠出来用 new Function 真跑，加新符号会让沙箱静默失效。
    //       「✅ 开头 且 不含未发送」与 pushIsOutStatus 同义，由 _test_push_evidence 钉住不漂移。
    // ⛔ hw 轮补：判据补上「送达结果未知」这一类 ——
    //   pushedToday 早就认它算「已外发过」（fz 轮：超时那条多半真送到了，不能重推），
    //   而这里只认 ✅，于是同一条记录在两个口径下被当成两种东西：
    //   「算已发」却只走 3 秒节流 → 这 3 秒里进程一死，证据没了、去重却当它发过 →
    //   既可能漏推（判据查不到）又可能重复（内存闭锁在、证据不在）。现在两侧同义。
    const _st0 = String(status || '');
    // 拒绝回执也要在应答前保存，重启后可查。它不属于已受理或未知的外发证据。
    const rejectedPrivate = rec.channel==='飞书·私密' && rec.detail==='rejected';
    const securityReceipt = rec.channel==='飞书·私密' && (rec.status==='验证码(私密飞书)' || rec.status==='口令变更通知(私密飞书)');
    if (rejectedPrivate || securityReceipt || (_st0.indexOf('\u2705') === 0 && _st0.indexOf('未发送') < 0) || _st0.indexOf('送达结果未知') >= 0) {
      if (_pushLogTimer) { clearTimeout(_pushLogTimer); _pushLogTimer = null; }
      pushLogFlush();
      return;
    }
    if (!_pushLogTimer) _pushLogTimer = setTimeout(() => { _pushLogTimer = null; pushLogFlush(); }, 3000);
    // Local archive confirmation only. It never certifies a transport result.
    return typeof PUSH_LOG.archiveOriginal==='function';
  } catch {}
}
const MSG_CAP = { 健康告警: 5, 盘中: 6, 补涨龙: 2, 大单: 2, 冲板: 3, 埋伏: 1, 相似: 1, 涨停挖掘: 1, 竞价: 2, 竞价预览: 1, 竞价梯队: 4, 竞价共振: 5, 模拟盘: 1, 异动: 4, 趋势: 6, 持仓: 3, 消息: 2, 外围: 1, 一进二: 1, 连板接力: 1, 洗盘: 2, 其它: 1 };
// Retain the original literal so the existing isolated legacy gates can still
// read their own counter. In production the earlier disk load binds here.
const MSG_STAT = { day: '', total: 0, by: {}, blocked: 0 };
// ---------------- 模拟盘动态：分笔买入/卖出攒成一条汇总，不再一笔一条 ----------------
// 实测 10:06:12 卖出、10:10:52 买入、10:11:32 买入 各来一条，和盘中快报叠在一起很吵。
// Every business, recovery and security notification shares the same
// persisted principal. An unavailable or inconsistent volume denies dispatch.
function privateOwnerRoute(now=Date.now(),eventAt) {
  try {
    if(isReplica() || S.config.pushRole==='replica')return null;
    return feishuSettings.ownerRoute({store:userConfigStore,access:accessSecret,accessFile:ACCESS_FILE,now,eventAt});
  } catch {return null;}
}
function feishuChannel(channel) {
  return channel==='private' && privateOwnerRoute()?.channel || {id:'',secret:'',revision:0};
}
function feishuSecId() {
  return feishuChannel('private').id;
}
function feishuSecReady() {
  return !!feishuSecId();
}
function feishuProbeSend(id, secret, text, _https, beforeRequest) {
  const current=feishuChannel('private');
  if(!id || id!==current.id || secret!==current.secret || !text)
    return Promise.resolve({ok:false,status:'rejected',notSent:true,msg:'私密收件人未核验，未发送'});
  return new Promise(resolve => {
    let settled = false, req, response, deadline;
    const done = r => { if (!settled) { settled = true; clearTimeout(deadline); resolve(r); } };
    const stop = msg => {
      if(settled)return;
      done({ok:false,status:'unknown',msg:'送达结果未知：'+msg});
      try{response?.destroy();}catch{}
      try{req?.destroy();}catch{}
    };
    let mod;
    try { mod = _https || require('https'); }
    catch (e) { return done({ ok: false, notSent:true, msg: '无法发起网络请求' }); }
    const payload = { msg_type: 'text', content: { text: stripHtmlTags(text) } };
    if (secret) {
      try {
        const ts = Math.floor(Date.now() / 1000);
        payload.timestamp = String(ts);
        // Feishu signs an empty message with timestamp + newline + secret as the HMAC key.
        payload.sign = crypto.createHmac('sha256', ts + '\n' + secret).update('').digest('base64');
      } catch (e) { return done({ ok: false, notSent:true, msg: '签名密钥异常' }); }
    }
    const buf = Buffer.from(JSON.stringify(payload), 'utf8');
    try {
      // Same original 8s budget, now including DNS/connect and a dribbling response.
      deadline=setTimeout(()=>stop('飞书请求超过8秒完整期限'),8000);
      // No network activity before the final synchronous eligibility check.
      // The channel read and payload preparation can outlive a frozen quote.
      if(beforeRequest!==undefined){
        let allowed=false;
        try{allowed=beforeRequest(current.revision)===true;}catch{}
        if(!allowed)return done({ok:false,status:'rejected',notSent:true,msg:'私密通道或原始推荐证据失效，未发送'});
      }
      req = mod.request({
        hostname: 'open.feishu.cn', path: '/open-apis/bot/v2/hook/' + id, method: 'POST', timeout: 8000,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': buf.length }
      }, res => {
        if(settled){try{res.destroy();}catch{}return;}
        response=res;
        const chunks=[];let bytes=0;
        res.on('data', d => {
          if(settled)return;
          const size=Buffer.isBuffer(d)?d.length:Buffer.byteLength(d);
          if(size>65536-bytes){stop('飞书响应超过64KiB上限');return;}
          bytes+=size;if(size)chunks.push(Buffer.isBuffer(d)?d:Buffer.from(d));
        });
        res.on('end', () => {
          if(settled)return;
          let j = null; try { j = JSON.parse(Buffer.concat(chunks,bytes).toString('utf8')); } catch (e) {}
          done(classifyFeishuReceipt(res.statusCode, j));
        });
        res.on('aborted', () => stop('响应中断'));
        res.on('error', () => stop('响应流错误'));
      });
    } catch (e) { return done({ ok: false, msg: '请求构造失败' }); }
    req.on('timeout', () => stop('请求超时（8 秒无响应）'));
    req.on('error', e => stop('网络异常'));
    try { req.end(buf); } catch { stop('飞书请求异常'); }
  });
}
function feishuProbeAuthority() {
  try {
    const revision=userConfigStore.verify(),epoch=require('./src/research/shortline-notice-scheduler').noticeAuthorityVersion();
    if(isReplica()||S.config?.pushRole==='replica'||!Number.isSafeInteger(revision)||revision<0||
      !Number.isSafeInteger(epoch)||epoch<0)return null;
    return {revision,epoch};
  }catch{return null;}
}
function feishuProbe(id, secret, text, _https, beforeSend) {
  const captured=feishuProbeAuthority();
  const blocked=()=>({ok:false,status:'rejected',notSent:true,msg:'飞书通道或发送权限已变化，未发送'});
  if(!captured)return Promise.resolve(blocked());
  return new Promise(resolve=>{
    feishuTransportScheduler.schedule({key:id,priority:'P1',
      run(){
        const current=feishuProbeAuthority();
        if(!current||current.revision!==captured.revision||current.epoch!==captured.epoch){resolve(blocked());return;}
        if(beforeSend!==undefined){
          let checked;
          try{checked=typeof beforeSend==='function'?beforeSend():false;}catch{checked=false;}
          if(checked&&typeof checked.then==='function'){Promise.resolve(checked).catch(()=>{});checked=false;}
          if(checked!==true){resolve(blocked());return;}
        }
        const finalAuthority=feishuProbeAuthority();
        if(!finalAuthority||finalAuthority.revision!==captured.revision||finalAuthority.epoch!==captured.epoch){resolve(blocked());return;}
        // No await between the shared platform slot, final authority check
        // and the raw request; queue users already obtain their own slot.
        return feishuProbeSend(id,secret,text,_https).then(resolve,
          ()=>resolve({ok:false,status:'unknown',msg:'送达结果未知：飞书体检请求异常'}));
      },reject(message,outcome){resolve({ok:false,status:outcome==='unknown'?'unknown':'rejected',msg:message});}
    });
  });
}
const feishuTransportScheduler=require('./src/server/feishu-transport-scheduler').createFeishuTransportScheduler({minGap:1200});
// ---------------- 次日作战计划（nextplan.js · 2026-10-01 正式挂载） ----------------
// 🔴 事故背景：nextplan.js 早在 2026-09-29 就写完了（文件头记着用户原话——"筛选第二天能干的票，
//    要附加选股逻辑和条件，把逻辑讲清楚，让他能看懂、能复盘、能自己上手"），但 server.js 里
//    从头到尾没有 require 它：无 API、无定时、无面板入口，等于躺在硬盘上三天一次都没跑过。
//    用户 2026-10-01 凌晨质问「为什么没推送今天涨停的票让我买」——系统推的是"复盘/归因"
//    （为什么涨停、封单多少），从来不是"明天买谁、多少钱进、跌到哪算错"。差的正是这一块。
// 定位区分：复盘 = 解释昨天；作战计划 = 安排明天（带进场/止损/失效条件/次日验证）。
S.nextplan = S.nextplan || { date: null, applyDate: null, time: null, plan: null, text: null, cand: 0, universeN: 0, missKline: 0 };
// ── 封板哨兵（lk）：盘中封板/冲板事件实时推送——根治「每日涨停票没推送、没发现」 ──
// 根因复盘：①涨停池知道谁封了，但「新封板→推送」没有事件管线（只有 15:00 复盘回头望）；
// ②盘中冲板（距板≤2%）无任何告警；③偏冷环境推送减半+盘中条数闸，涨停信息排不进去。
// 方案：45 秒差分涨停池=封板事件；主线/热门板块+封单额排序每轮最多2只当日去重；冲板预警10分钟窗口合并一条。
// 封板是既成事实（不像预测有误判成本）→ 不受偏冷减半约束，仍走私密通道+夜间静默。
// mj：全 A 官方行业表（stock_industry.json，线上 /api/admin/enrich-industry 任务产出；1h 缓存）
const INDUSTRY_FILE = path.join(__dirname, 'stock_industry.json');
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
function dayKeyOf(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}
// ---------------- 4.6 消息面：利空雷达 + 利好消息近3日归档（东财7×24 · 关键词分类 · stockList代码联动） ----------------
const NEWS_FILE = path.join(__dirname, 'news.json');
const NEWS_EVIDENCE_ROOT=process.env.V6_NEWS_EVIDENCE_DIR||path.join(__dirname,'data','news-evidence');
const newsRetrievalCoverage=require('./src/core/news-retrieval-coverage').createTracker({now:()=>Date.now()});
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
    const journal=require('./src/core/news-evidence-journal');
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
      const review=require('./src/strategy/issuer-event-linkage').reviewArchivedIssuerBody({...current,current:true,associated:true});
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
try { S.review = JSON.parse(fs.readFileSync(path.join(__dirname, 'review.json'), 'utf8')); } catch {}
try { // 板块快照持久化：重启/夜间限流后板块栏与补涨龙仍有数据可用
  // ⚠️ 2026-09-29 教训：以前持久化的是 all.slice(0,120)（按主力净流入排序的头部），
  //    于是每次重启 S.sectors 只剩 120 条行业板块，**概念板块几乎全丢** ——
  //    实测 2026-09-28 涨停池涉及的「通用设备/软件开发/化学制药」等全部查不到，
  //    补涨龙（唯一专门在热点板块里找还没涨的票的模块）因此整天输出 0 条，
  //    这正是"今天涨停的你没有在涨停前就发现"的直接原因之一。
  //    现在改为全量持久化（行业+概念，去掉 120 条上限）。
  // ⛔ if 轮：落盘格式升级为 {at, day, rows, ind}（旧格式是裸数组，仍兼容）——
  //    行业板块与拉取时刻一并持久化，重启后「全市场主力流向」仍讲得出是哪一天的资金。
  const sj = JSON.parse(fs.readFileSync(path.join(__dirname, 'sectors.json'), 'utf8'));
  const _rows = Array.isArray(sj) ? sj : (sj && Array.isArray(sj.rows) ? sj.rows : null);
  if (_rows && _rows.length) {
    S.sectors = _rows;
    const _ind = !Array.isArray(sj) && sj && Array.isArray(sj.ind) ? sj.ind : null;
    if (_ind && _ind.length && sj.at) { S.sectorsInd = _ind; S.sectorsAt = sj.at; S.sectorsDay = sj.day || ''; }
  }
} catch {}
// 板块名 → BK 代码：除了精确匹配，还要能吃下被截断的板块名。
// 东财涨停池的 hybk 字段经常被截断成 4 个字（如「汽车零部」「光学光电」），
// 以前碰到这种名字 secCodeMap 直接 miss → 整个板块的成分股拉不到 → 该板块的埋伏票全部漏掉。
S.bkOfSector = name => {
  if (!name) return '';
  if (S.secCodeMap.has(name)) return S.secCodeMap.get(name);
  // ① 截同名前缀匹配：「汽车零部」→「汽车零部件」
  for (const [k, v] of S.secCodeMap) if (k.length > 3 && String(name).length >= 3 && k.startsWith(String(name).slice(0, 3))) return v;
  for (const [k, v] of S.secCodeMap) if (String(name).startsWith(k.slice(0, 3)) && Math.abs(k.length - String(name).length) <= 2) return v;
  // ② S.sectors 里精确找（资金榜里有 code）
  const hit = (S.sectors || []).find(x => x.name === name);
  return (hit && hit.code) || '';
};
S.secCodeMap = new Map();
try {
  const sc = JSON.parse(fs.readFileSync(path.join(__dirname, 'sectorCodes.json'), 'utf8'));
  if (Array.isArray(sc)) S.secCodeMap = new Map(sc);
} catch {}
try { // 个股题材归属（涨停分类纠偏用，个股概念变动慢，长期缓存）
  const sb = JSON.parse(fs.readFileSync(path.join(__dirname, 'stockBoards.json'), 'utf8'));
  if (Array.isArray(sb)) {
    S.stockBoards = new Map(sb);
    // 反挖「板块名→BK代码」：板块资金流接口被限流时，仍能用缓存代码直查成分股（补涨龙/新闻关联共用）
    for (const [, v] of S.stockBoards) {
      for (const b of (v && v.boards) || []) {
        if (b && b.code && b.name && !S.secCodeMap.has(b.name)) S.secCodeMap.set(b.name, b.code);
      }
    }
  }
  // ⛔ 2026-10-06 修（本轮角度：内存与磁盘的一致性）：原来是**直接覆盖目标文件 + 空 catch**。
  //    非原子写意味着"写到一半进程被回收/磁盘满"会在磁盘上留下一个截断的半个 JSON，
  //    下次启动 JSON.parse 直接失败 → 板块码表整张空掉（表现为板块栏与补涨龙无源）。
  //    改走 atomicWrite（先写 .tmp 再 rename，不存在中间态），并让失败有日志可查。
  { if (!atomicWrite(path.join(__dirname, 'sectorCodes.json'), JSON.stringify([...S.secCodeMap]))) _diskFail('sectorCodes.json（板块码表）'); }
} catch {}
// 题材纠偏映射：东财归属与市场共识炒作题材不一致时手动指定，格式 {"股票代码":"题材名"}
// 例：合富中国(603122) 东财只有"医疗服务"，但市场炒作海峡两岸题材 → 强制归到"海峡两岸"
// One classifier for intake, archive repair, display and decision gates.
function newsIsBad(title, summary) {
  return require('./src/core/news-sentiment').assessNews(title || '', summary || '').type === 'bad';
}
// 板块成分股缓存（新闻间接关联个股用）：板块名 → {time, list:[{code,name,pct,price}]}
// 新闻只点名直接个股；"间接影响"= 新闻提到的板块 → 东财BK直查成分股Top30（按涨幅降序），面板显示板块关联股
S.secStocks = S.secStocks || new Map();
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
// ---------------- HTTP 服务 ----------------
const MIME = { '.json': 'application/json; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
// ---------------- 实时推送通道（SSE）：大单流入/涨停候选一旦命中立刻推到面板，不等5秒轮询 ----------------
const SSE = new Set();
const SSE_CLIENTS = new Map();
function _devUa(ua) {
  const s = String(ua || '');
  if (/iPhone|iPad|iPod/i.test(s)) return '📱 iPhone/iPad';
  if (/Android/i.test(s)) return '📱 Android';
  if (/Macintosh/i.test(s)) return '💻 Mac';
  if (/Windows/i.test(s)) return '🖥 Windows';
  if (/Linux/i.test(s)) return '🖥 Linux';
  return '🌐 其他';
}
function deviceList() {
  const now = Date.now(), out = [];
  // 同一个浏览器开多个标签页会占多条 SSE：按设备短 ID 去重，只留最近活跃的那条，
  // 否则「在线设备」里同一个电脑会重复出现好几次（用户反馈的"IP 栏太多"另一半原因）
  const best = new Map();
  for (const m of SSE_CLIENTS.values()) {
    if (now - m.at > 180000) continue;    // 3 分钟无心跳视作已离开
    const k = (m.id || '') + '|' + (m.ip || '');
    const prev = best.get(k);
    if (!prev || m.at > prev.at) best.set(k, m);
  }
  for (const m of best.values()) {
    out.push({ id: m.id, role: m.role, name: m.name || '', dev: _devUa(m.ua), ip: m.ip, at: m.at, ts: m.at, local: !!m.local });
  }
  out.sort((a,b)=>b.at-a.at);
  return out;
}
function _write(set, evt, data) {
  if (!set.size) return;
  // Opaque per-broadcast transport identity, not a business revision or replay cursor.
  // No sequence gaps reveal private events; retain existing event name and data.
  // A comment is ignored by older SSE clients. A matching reader can fetch
  // only the visible quote batch. Final publications always cause full reads.
  const lane=evt==='market'&&data?.incremental===true&&data.changed===true?': fayo-display-only\n':'';
  const payload = `event: ${evt}\ndata: ${JSON.stringify(data || {})}\nid: fayo1-${require('node:crypto').randomUUID()}\n${lane}\n`;
  for (const res of [...set]) {
    // 每次广播前重新验证云端设备会话，避免撤权后直到下一次心跳前仍接收推送。
    // 对没有通过本路由登记的旧连接保守拒绝，避免越权。
    const meta = SSE_CLIENTS.get(res);
    if (meta?.role !== 'edit' || roleOf(meta.authToken, meta.authIp) !== 'edit') {
      SSE.delete(res); SSE_CLIENTS.delete(res);
      try { res.end(); } catch {}
      continue;
    }
    try { res.write(payload); }
    catch { SSE.delete(res); SSE_CLIENTS.delete(res); try { res.end(); } catch {} }
  }
}
// 设备撤权和短会话失效后同步清理已有 SSE，不等待下一次心跳或广播。
function closeRevokedSseConnections() {
  let closed = 0;
  for (const [res, meta] of [...SSE_CLIENTS]) {
    if (meta?.role === 'edit' && roleOf(meta.authToken, meta.authIp) === 'edit') continue;
    SSE.delete(res); SSE_CLIENTS.delete(res);
    try { res.end(); } catch {}
    closed++;
  }
  return closed;
}
function sseSend(evt, data) { _write(SSE, evt, data); }
function sseSendEdit(evt, data) { _write(SSE, evt, data); }
// The original holdings journal remains the sole owner of position records.
const HD=createHoldings({fs,path,dir:__dirname,S,sseSend,sseSendEdit,
  pushAll:()=>false,privReady:()=>false,isReplica,dataWindow:()=>false});
function kick(){sseSendEdit('holding',{changed:true,ts:Date.now()});}
const personalDaily=require('./src/server/personal-daily-route').createDailyRoute(path.join(__dirname,'data','personal-daily.json'));
// ---------------- 6 位授权码登录：给"粘贴不了密码"的设备一条不用粘贴的路 ----------------
// ⚠️ 必须放在模块顶层！旧版把 AUTH_CODES 写在 createServer 的回调里，等于每个 HTTP 请求
//    都重建一次 Map：生成请求一返回码就没了，另一台设备来兑换时必然查不到 → 一直提示
//    「授权码无效」。在原进程内保留请求，最长五分钟；重启不恢复在途授权。
const AUTH_CODES = new Map();
function _genCode() {
  for (let i = 0; i < 50; i++) {
    const c = String(crypto.randomInt(100000, 1000000));
    if (!AUTH_CODES.has(c)) return c;
  }
  // Collisions must never replace secure randomness with a predictable clock.
  return '';
}
function _sweepCodes() {
  let now;try { now = Date.now(); } catch { AUTH_CODES.clear();return; }
  if (!Number.isSafeInteger(now) || now < 0 || now > 8e15) { AUTH_CODES.clear();return; }
  for (const [c, v] of AUTH_CODES) if (!v || v.exp <= now) AUTH_CODES.delete(c);
}
function authCodeAccountBinding() {
  userConfigStore.verify();
  const channel = feishuChannel('private');
  return privateOtp.hash('authorization-code', accessSecret?.hash, accessSecret?.gen,
    phoneStore()?.hash,
    channel.id, channel.secret, channel.revision);
}
function currentAuthCode(code) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  const grant = AUTH_CODES.get(code);
  if (!grant) return null;
  let now;try { now = Date.now(); } catch { AUTH_CODES.delete(code);return null; }
  if (!Number.isSafeInteger(now) || !Number.isSafeInteger(grant.issuedAt) || now < grant.issuedAt ||
      !Number.isSafeInteger(grant.exp) || now >= grant.exp || grant.exp - grant.issuedAt !== 300000 ||
      grant.purpose !== 'new-device' || typeof grant.isCurrent !== 'function') {
    // An observed expiry or clock failure must not revive after wall recovery.
    AUTH_CODES.delete(code);return null;
  }
  try {
    const active = grant.isCurrent();
    let completedAt;try { completedAt = Date.now(); } catch { AUTH_CODES.delete(code);return null; }
    if (!Number.isSafeInteger(completedAt) || completedAt < now || completedAt >= grant.exp) {
      AUTH_CODES.delete(code);return null;
    }
    return active === true && AUTH_CODES.get(code) === grant ? grant : null;
  } catch { return null; }
}
// 设备台账按 IP 归类：同一个 IP = 同一台电脑/同一个网络出口，统一折叠成一组，
// 组内按最近活跃排序，前台只渲染组标题（默认收起），解决「IP 栏显示太多」。
function groupByIp(items) {
  const m = new Map();
  for (const it of items || []) {
    const k = String((it && it.ip) || '').trim() || '未知 IP';
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(it);
  }
  return [...m.entries()].map(([ip, list]) => {
    list.sort((a, b) => (b.ts || 0) - (a.ts || 0));
    return {
      ip, n: list.length,
      edit: list.filter(x => x.role === 'edit').length,
      last: Math.max(0, ...list.map(x => x.ts || 0)),
      names: [...new Set(list.map(x => x.name || '未命名设备'))].slice(0, 3),
      items: list
    };
  }).sort((a, b) => b.last - a.last);
}
// ── u 版 H1：跨站请求拦截（CSRF 根治）────────────────────────────────────
// 旧版两个问题叠加：① 所有响应都带 ACAO:*；② 本机请求恒为管理员。
// 于是用户浏览器里任何一个恶意网页都能用 text/plain 简单请求打本机 API
// （包括在线改源码的接口），服务端看到 127.0.0.1 就放行 → 远程执行。
// 规则：浏览器 Origin/Referer 的协议、主机、端口必须匹配直接访问源或显式配置的
//       QD_PUBLIC_URL/RENDER_EXTERNAL_URL；不采信客户端转发头，不一致的 /api/ 请求直接 403。非浏览器客户端（curl/urllib，
//       不带 Origin）不受影响；CORS 头也只对同源 Origin 反射，不再 *。
const { sameOriginOk, initialSetupAuthorized } = require('./src/server/request-security');
// ── v 版：区分「手动触发」与「定时任务」的推送上下文 ──────────────────────
// 场景：用户在本地面板点「立即巡检 / 手动推送」，副本实例却把它拦了 → 手机上毫无动静，
//       看起来就像推送坏了。但定时任务若也照发，线上和本地会同时推，手机一次来两份。
// 做法：用 AsyncLocalStorage 标记「这次调用链源自一个 HTTP 请求」——
//       手动操作都在请求处理里（含其异步延续），定时任务跑在 setInterval 里没有这个上下文。
const { createDashboardServer } = require('./src/server/bootstrap');
const _httpBootstrap = createDashboardServer({
  handle,
  sameOriginOk,
  bodyLimit: BODY_LIMIT,
  port: PORT,
  host: HOST,
  onListen: () => {
    const boundPort=_httpBootstrap.server.address().port;
    console.log(`绯曜 · 个人选股工作台 http://127.0.0.1:${boundPort}`);
    // Test workers must learn their own bound port before sending credentials.
    if(PORT==='0'&&HOST==='127.0.0.1'&&process.env.V6_ISOLATED_BOOT_SMOKE==='1'&&process.send)
      process.send({type:'dashboard-listening',port:boundPort});
    // Daily calculations are lazy and shared. No intraday, execution or research clocks.
  }
});
_httpBootstrap.server.on('error', e => {
  if (e.code === 'EADDRINUSE') { console.log(`[init] ${e.port} 端口已有实例运行，本实例退出`); process.exit(0); }
  throw e;
});
// ---------------- 所有者锁：改源码/改配置/清盘前必须验证密码 ----------------
// 密码只用 scrypt 派生 + 加盐哈希保存在 access.json，绝不存明文；校验用 timingSafeEqual 防时序探测
const ACCESS_FILE = userSettingsFile(__dirname, 'access.json');
const crypto = require('crypto');
let {initial:accessSecret, writePrivateSettings:writeAccessSettings} = require('./src/server/access-settings').openAccessStore(ACCESS_FILE, __dirname);
// After a failed replacement AND failed rollback, neither in-memory
// generation is safe to serve. Only a cold read of the authority can resume.
let accessWriteUncertain = false;
function denyUncertainAccess(res) {
  if (!accessWriteUncertain) return false;
  if (res.destroyed || res.writableEnded) return true;
  if (res.headersSent) { res.destroy(); return true; }
  res.writeHead(503, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store'});
  res.end(JSON.stringify({ok:false,locked:true,code:'ACCESS_RECOVERY_REQUIRED',
    error:'认证记录写入后未能确认恢复，已暂停访问。请核验本机私有卷和备份后重启，再确认设备授权状态。'}));
  return true;
}
function saveAccess() {
  if (accessWriteUncertain) return false;
  try { writeAccessSettings(ACCESS_FILE, JSON.stringify(accessSecret)); return true; }
  catch (error) {
    if (error?.code === 'SETTINGS_RESTORE_UNCERTAIN') {
      accessWriteUncertain = true;
      _tokens.clear(); _editSessionDevices.clear(); _passwordOnlyEditSessions.clear();
      closeRevokedSseConnections();
      invalidateSensitiveOtp();
      require('./src/research/shortline-notice-scheduler').revokeNoticeAuthority();
      console.error('[lock] 认证配置无法确认恢复，已暂停访问，请核验私有卷及备份后重启');
    } else console.error('[lock] 认证配置保存失败，请核对私有卷');
    return false;
  }
}
// 设备台账修改先在内存实施，写盘失败必须恢复到原快照，不能出现
// “接口报未撤销、内存却已经删了设备”的状态分叉。只供同步设备台账操作使用。
function saveAccessOrRestore(previousAccess) {
  if (saveAccess()) return true;
  accessSecret = previousAccess;
  return false;
}
// ── 所有者会话 ──
// The established wire role "edit" belongs only to the owner. Bootstrap and
// password changes can provide a generation-bound one-hour recovery session.
const _tokens = new Map();
const _editSessionDevices = new Map();
const _passwordOnlyEditSessions = new Map();
function hashPwd(pwd, salt) {
  return crypto.scryptSync(String(pwd), salt, 32).toString('hex');
}
// 设备令牌摘要：只存 sha256，不落明文，泄露文件也无法反推凭证
const devDigest = dt => crypto.createHash('sha256').update(String(dt)).digest('hex');
// Owner device credentials require both an authentic signature and an
// authorized device record. A signature alone cannot recreate revoked access.
// 新方案：密钥优先取环境变量 QD_MACHINE_KEY，其次取 access.json.machineKey
//       （首次用到时随机生成并随 access.json 落盘；该文件不进发布包、不入库）。
// ⚠️ 与旧硬编码密钥彻底切割：旧密钥签发的设备令牌全部失效，各设备需重新登录一次。
let _runtimeMK = '';
function machineKey() {
  if (process.env.QD_MACHINE_KEY) return process.env.QD_MACHINE_KEY;
  if (accessSecret && accessSecret.machineKey) return accessSecret.machineKey;
  if (!_runtimeMK) _runtimeMK = crypto.randomBytes(24).toString('hex');
  if (accessSecret && accessSecret.machineKey !== _runtimeMK) {
    accessSecret.machineKey = _runtimeMK;
    if (!saveAccess()) { delete accessSecret.machineKey; throw new Error('设备签名设置保存失败'); }
  }
  return _runtimeMK;
}
const _hmac = s => crypto.createHmac('sha256', machineKey()).update(String(s)).digest('hex');
// 口令世代、签名、撤销状态和所有者设备登记共同生效。
function _devGen() {
  return Number(accessSecret?.gen ?? 0);
}
function _devGenBump() {
  const next = _devGen()+1;
  if (!Number.isSafeInteger(next) || next < 1) throw Error('设备授权世代无效');
  return next;
}
function mkDeviceToken(role) {
  if (role !== 'edit') throw Error('仅支持所有者设备');
  const gen = _devGen();
  if (!Number.isSafeInteger(gen) || gen < 0) throw Error('设备授权世代无效');
  const body = 'e' + gen + '_' + crypto.randomBytes(32).toString('hex');
  return body + '.' + _hmac(body).slice(0, 24);
}
function verifyDeviceToken(t) {
  try {
    if (typeof t !== 'string' || !hasDev()) return null;
    const parts = /^(e(?:(0|[1-9]\d*)_)?[a-f0-9]{64})\.([a-f0-9]{24})$/.exec(t);
    if (!parts || Number(parts[2] || 0) !== _devGen()) return null;
    const expected = Buffer.from(_hmac(parts[1]).slice(0, 24), 'hex');
    return crypto.timingSafeEqual(expected, Buffer.from(parts[3], 'hex')) ? 'edit' : null;
  } catch { return null; }
}
const _revokedBag = () => (accessSecret.revoked = accessSecret.revoked || {});
const DEVICE_GRACE_MS = 24 * 3600000;
const isRevoked = t => {
  const bag = accessSecret?.revoked;
  const digest = devDigest(t);
  return !!bag && Object.hasOwn(bag, digest) && !inDeviceGrace(digest);
};
function inDeviceGrace(digest) {
  const entry = accessSecret?.revoked?.[digest];
  if (!entry || typeof entry !== 'object' ||
      (Object.hasOwn(entry,'role') && entry.role !== 'edit')) return false;
  const now = Date.now(), until = entry.graceUntil;
  return Number.isSafeInteger(now) && Number.isSafeInteger(until) &&
    until > now && until <= now + DEVICE_GRACE_MS;
}
// Touch only an existing owner record. Missing devices must be authorized again.
const _devTouch = new Map();
function touchDevice(t, role, ip) {
  if (role !== 'edit') return;
  try {
    const d = devDigest(t), record = accessSecret?.devices?.[d];
    if (record?.role !== 'edit' || Date.now() - (_devTouch.get(d) || 0) < 300000) return;
    const previousAccess = structuredClone(accessSecret);
    record.ts = Date.now();
    record.at = new Date().toLocaleString('zh-CN');
    if (ip) record.ip = ip;
    if (saveAccessOrRestore(previousAccess)) _devTouch.set(d, Date.now());
  } catch { console.error('[lock] 设备台账更新失败'); }
}
const hasDev = () => !accessWriteUncertain && !!(accessSecret && accessSecret.salt && accessSecret.hash);
const SYSTEM_FP = new Set(require('./src/core/maintenance-fingerprints'));
function revokeEditSessionsForDevices(digests) {
  const removed = new Set(digests);
  for (const token of _tokens.keys()) {
    const bound = _editSessionDevices.get(token);
    if (!bound || removed.has(bound)) {
      _tokens.delete(token); _editSessionDevices.delete(token); _passwordOnlyEditSessions.delete(token);
    }
  }
}
function issueToken(role, deviceToken, { passwordOnly = false } = {}) {
  if (role !== 'edit') throw Error('仅支持所有者会话');
  if (!deviceToken && !passwordOnly) throw Error('所有者会话必须绑定授权设备');
  const t = crypto.randomBytes(24).toString('hex');
  _tokens.set(t, Date.now() + 60 * 60 * 1000);
  if (deviceToken) _editSessionDevices.set(t, devDigest(deviceToken));
  else _passwordOnlyEditSessions.set(t, _devGen());
  return t;
}
// 长期设备令牌：每台设备独立登记，均属于同一所有者。
// fp = 浏览器侧的本机指纹：同一次安装只认一个 fp，重复登录只更新那一条，
//      不再像旧版那样每解锁一次就堆一条新记录（用户看到的「已授权设备太多了」就是这么来的）。
function issueDevice(meta, role) {
  const dt = mkDeviceToken(role);
  const previousAccess = structuredClone(accessSecret);
  const bag = accessSecret;
  if (!bag.devices) bag.devices = {};
  const fp = (meta && meta.fp) ? String(meta.fp).slice(0, 40) : '';
  if (fp) {
    const _rev = _revokedBag();
    for (const k of Object.keys(bag.devices)) {
      const v = bag.devices[k];
      if (v && v.fp === fp) {
        delete bag.devices[k];   // 同一台物理设备：旧记录作废，只留最新一条
        // ⛔⛔ go 轮 F3（2026-10-13）根治「设备台账无限堆积」的第一处根因：
        //    自证令牌（verifyDeviceToken）验签根本不查设备台账 —— 只验签名 + revoked 名单。
        //    所以这里光删台账，旧令牌照样能自证通过 → 每次口令登录签一枚新令牌，
        //    旧令牌全都还活着 → 下次旧令牌一用，touchDevice 见 !bag[d] 就补一条
        //    「已授权设备（自动恢复）」占位（不带 fp、无法归并）→ 台账只涨不消。
        //    修法：作废旧记录时，把旧令牌摘要（台账键本身就是 devDigest，与 revoked 名单同口径）
        //    同步写进 revoked 名单，旧令牌当场死亡，占位链从源头断掉。
        //    ⚠️ FPUBLISH01（_post_publish.py 的本地同步身份）也是这条路签的：
        //       每次发布作废上一本、签新的一本，新令牌当场写回 config.json 并重启副本，
        //       旧令牌此后无人引用 —— 行为正确且台账恒为 1 条。
        //    ⛔ #291（dz+ 轮）：同 fp 重签**不再当场踢死** —— 给 24 小时宽限。
        //       用户反复抱怨「频繁踢设备下线」：同一台电脑开两个浏览器/两个标签，
        //       新登录会把旧令牌立刻作废，另一个页面下一次请求就弹回登录门。
        //       宽限只给「同 fp 重签」这一条路（同一台物理设备），
        //       人工撤销 / 一键清理仍然当场生效（见 /api/lock/revoke 与 prune）。
        //       ⛔ 词条写成对象并带 graceUntil，isRevoked 才判得出「到期」；
        //          老格式一律按永久撤销，不把历史撤销记录放回活人。
        if (!_rev[k]) _rev[k] = { at: new Date().toLocaleString('zh-CN'), reason: '同一设备(fp)重新签发，旧令牌 24 小时宽限后作废', fp, role: 'edit', graceUntil: Date.now() + DEVICE_GRACE_MS };
      }
    }
    // ⛔ hz 轮补漏：同一设备之前用旧令牌走过 touchDevice → 创建了不带 fp 的 restored 占位，
    //    现在用新令牌（有 fp）再走 issueDevice → 有 fp 记录与无 fp 占位共存 → 面板显示两条。
    //    根治：新设备有 fp 时，把同 role 下所有无 fp 的 restored 占位一并清掉。
    for (const k of Object.keys(bag.devices)) {
      const v = bag.devices[k];
      if (v && v.restored && !v.fp) {
        delete bag.devices[k];
        if (!_rev[k]) _rev[k] = { at: new Date().toLocaleString('zh-CN'), reason: '有fp设备登录后清除旧占位', fp: '(none)' };
      }
    }
  }
  bag.devices[devDigest(dt)] = {
    name: (meta && meta.name) || '未命名设备', ip: (meta && meta.ip) || '',
    at: new Date().toLocaleString('zh-CN'), ts: Date.now(),
    fp: fp || undefined,
    ...(process.env.V6_ISOLATED_BOOT_SMOKE === '1' && /^FAYO_QA_[A-Z0-9_-]{1,25}$/.test(fp) ? {acceptance:{schemaVersion:1,kind:'isolated-fixture',fp}} : {}),
    role: 'edit'
  };
  if (!saveAccessOrRestore(previousAccess)) throw new Error('授权设备登记保存失败，请检查私有卷后重试');
  return dt;
}
// Private device ledger compatibility is intentionally narrow. An invalid
// signed token, a stale generation or a removed credential cannot be retried
// as an unsigned token. A grace record requires the live replacement device.
function authorizedDevice(t) {
  if (!hasDev() || typeof t !== 'string' || !t || t.length > 256 || isRevoked(t)) return null;
  const signed = verifyDeviceToken(t) === 'edit';
  if (!signed && !/^[a-f0-9]{64}$/.test(t)) return null;
  const digest = devDigest(t), device = accessSecret.devices?.[digest];
  if (device) return device.role === 'edit' && !Object.hasOwn(accessSecret.revoked || {}, digest) ? device : null;
  if (!signed || !inDeviceGrace(digest)) return null;
  const grace = accessSecret.revoked?.[digest], fp = grace?.fp;
  // Legacy grace entries had no role. Only a signed e-token with the same
  // live owner device can use one. No maintenance or retired-role grace.
  if (!fp || SYSTEM_FP.has(fp)) return null;
  for (const [key, current] of Object.entries(accessSecret.devices || {})) {
    if (current?.role === 'edit' && current.fp === fp && !accessSecret.revoked[key]) return current;
  }
  return null;
}
function roleOf(t, ip) {
  if (!hasDev() || !t || typeof t !== 'string') return null;
  const syncToken = S.config?.syncUpstream?.token;
  if (t === syncToken) return null;
  if (_tokens.has(t)) {
    const exp = _tokens.get(t), now = Date.now();
    const digest = _editSessionDevices.get(t);
    const passwordOnly = _passwordOnlyEditSessions.has(t) && _passwordOnlyEditSessions.get(t) === _devGen();
    const record = digest && accessSecret.devices?.[digest];
    if (!Number.isSafeInteger(now) || !Number.isSafeInteger(exp) || now >= exp || now < exp - 3600000 ||
        (!digest && !passwordOnly) || (digest && (record?.role !== 'edit' ||
        SYSTEM_FP.has(record.fp) || accessSecret.revoked?.[digest] ||
        (typeof syncToken === 'string' && syncToken && devDigest(syncToken) === digest)))) {
      _tokens.delete(t); _editSessionDevices.delete(t); _passwordOnlyEditSessions.delete(t);
      return null;
    }
    return 'edit';
  }
  const device = authorizedDevice(t);
  if (!device || SYSTEM_FP.has(device.fp)) return null;
  touchDevice(t, 'edit', ip || '');
  return hasDev() ? 'edit' : null;
}
function checkToken(t) { return roleOf(t) === 'edit'; }
function tokenRejectReason(t) {
  if (!t || typeof t !== 'string') return '';          // 压根没带令牌 = 正常未登录
  const exp = _tokens.get(t);
  if (exp) return Date.now() >= exp ? 'expired' : '';
  const selfRole = verifyDeviceToken(t);
  if (selfRole) return isRevoked(t) ? 'revoked' : '';
  // 自证令牌验真失败、但长得像设备令牌（e|v + 世代 + .sig）→ 世代号不符（口令已重设）
  // 或 machineKey 变了。签名本身不对的情况也归到这里：对外不能说"你这枚令牌是伪造的"，
  // 统一给"旧登录已失效"这个安全且真实的说法。
  if (t.indexOf('.') > 10 && (t[0] === 'e' || t[0] === 'v')) return 'superseded';
  return '';
}
function tokenRejectMsg(why) {
  if (why === 'expired') return '登录已超时，请重新验证所有者口令';
  if (why === 'revoked') return '这台设备的授权已被撤销（可能是在别的设备上操作，或被人收回了权限）；确认是你本人的话，重新输入口令即可重新授权这台设备';
  if (why === 'superseded') return '口令已更改，这台设备上保存的旧登录已失效，请用新口令重新登录';
  return '该设备需验证口令后才能查看数据';
}
function pwdOk(pwd, role) {
  if (role !== 'edit' || typeof pwd !== 'string' || !pwd) return false;
  const st = accessSecret;
  if (!st || !st.salt || !st.hash) return false;
  // ⛔ 2026-10-06 补（本轮角度：外部可控参数的边界）：校验走的是 **scryptSync** ——
  //    同步执行、吃满一个核，而口令长度完全由请求方决定。任何能访问到这个端口的人
  //    发一个几十 MB 的"密码"，HMAC 就要在这段数据上反复迭代，整个进程**同步卡死**：
  //    面板打不开、定时推送全停 —— 从外面看既不是报错也不是崩溃，就是"服务假死"，最难排查。
  //    真实口令不可能超过 PWD_MAXLEN 位，超了直接判错，根本不去碰那次昂贵的派生。
  //    （只影响"校验"，不影响"设置"：设置侧另有长度上限校验，见 /api/lock/setup 等三处。）
  if (String(pwd == null ? '' : pwd).length > PWD_MAXLEN) return false;
  try {
    const h = hashPwd(pwd, st.salt);
    return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(st.hash, 'hex'));
  } catch { return false; }
}
const boundPhoneOf = () => String(process.env.QD_BOUND_PHONE
  || (typeof S !== 'undefined' && S && S.config && S.config.boundPhone) || '');
const normPhone = p => String(p || '').replace(/[^\d]/g, '').replace(/^0*86/, '');
const phoneStore = () => (accessSecret && accessSecret.phone) || null;
const hasPhone = () => !!(phoneStore() && phoneStore().salt && phoneStore().hash);
function phoneMasked(p) {
  const s = String(p || '');
  if (s.length <= 4) return s.replace(/\d/g, '*');
  return s.slice(0, 3) + '*'.repeat(Math.max(2, s.length - 5)) + s.slice(-2);
}
function phoneOk(p) {
  const st = phoneStore();
  if (!st || !st.salt || !st.hash) return false;
  try {
    const h = crypto.scryptSync(normPhone(p), st.salt, 32).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(st.hash, 'hex'));
  } catch { return false; }
}
// 验证码池 + 限流：必须在 bindPhone 之前声明，否则首次自动绑定时会踩 TDZ
// 验证码和授权凭据仅存带密钥摘要，重启后在途凭证失效。
const _otp = new Map();
const _otpHit = new Map();
const { createPrivateOtp, PURPOSES: privateOtpPurposes } = require('./src/server/private-otp');
const privateOtp = createPrivateOtp({ records: _otp, hits: _otpHit });
function otpPurpose(input) {
  const purpose = input === undefined ? 'reset-password' : input;
  return typeof purpose === 'string' && Object.hasOwn(privateOtpPurposes, purpose) ? purpose : '';
}
function sensitiveOtpScope(req, purpose, binding = '', res = null) {
  if (!otpPurpose(purpose) || !feishuSecReady() || S.config?.pushRole === 'replica' || isReplica()) return null;
  let authorityEpoch;
  try {
    userConfigStore.verify();
    authorityEpoch = require('./src/research/shortline-notice-scheduler').noticeAuthorityVersion();
    if (!Number.isSafeInteger(authorityEpoch) || authorityEpoch < 0) return null;
  } catch { return null; }
  if (purpose === 'new-device' && (typeof binding !== 'string' || !binding || binding.length > 40)) return null;
  const ip = clientIp(req);
  const token = req.__tok || '';
  const anonymous = purpose === 'reset-password' || purpose === 'new-device';
  if (!anonymous && roleOf(token, ip) !== 'edit') return null;

  // Separate simultaneous unauthenticated browsers behind the same NAT. This
  // nonce identifies the challenge requester; it never grants a login/session.
  const cookie = String(req.headers?.cookie || '').match(/(?:^|;\s*)fayo_otp_origin=([0-9a-f]{48})(?:;|$)/);
  let client = anonymous ? cookie?.[1] : token;
  if (!client && anonymous && res) {
    client = crypto.randomBytes(24).toString('hex');
    const secure = req.socket?.encrypted || process.env.QD_CLOUD === '1';
    res.setHeader('Set-Cookie', 'fayo_otp_origin=' + client + '; HttpOnly; SameSite=Strict; Path=/api; Max-Age=900' + (secure ? '; Secure' : ''));
  }
  if (!client) return null;
  const channel = feishuChannel('private');
  const account = privateOtp.hash(accessSecret?.hash, accessSecret?.gen,
    phoneStore()?.hash, channel.id, channel.secret, channel.revision, authorityEpoch);
  return { account, purpose, ip, client: privateOtp.hash(client), binding: purpose === 'new-device' ? binding : '' };
}
function checkSensitiveOtp(req, body, purpose, binding = '') {
  return privateOtp.grant(sensitiveOtpScope(req, purpose, binding), body?.otpToken, false);
}
function consumeSensitiveOtp(req, body, purpose, binding = '') {
  return privateOtp.grant(sensitiveOtpScope(req, purpose, binding), body?.otpToken, true);
}
function reserveOwnerRecovery(code, purpose, req) {
  // The standalone desktop uses replica mode to block outbound delivery.
  // Only its local account can redeem the OS owner's one-use reset key.
  if (S.config?.pushRole === 'replica' || isReplica() || process.env.V6_WINDOWS_OWNER_RECOVERY) {
    if (!windowsOwnerRecoveryRequest(req)) return false;
  }
  return require('./src/server/owner-recovery').reserve(ACCESS_FILE, accessSecret, purpose, code);
}
// Only offer local recovery where the existing one-use key may be redeemed.
function windowsOwnerRecoveryRequest(req) {
    const upstream = S.config?.syncUpstream;
    const authority = '127.0.0.1:' + PORT;
    const headers = req?.headers || {};
    if (process.env.V6_WINDOWS_OWNER_RECOVERY !== '1' || process.env.V6_ISOLATED_BOOT_SMOKE === '1' ||
        S.config?.pushRole !== 'replica' || upstream?.enabled !== false || upstream.url || upstream.token ||
        require('./src/server/settings-paths').hasSettingsVolume(process.env) || process.env.QD_TRUSTED_PROXY_IPS ||
        HOST !== '127.0.0.1' || process.env.QD_PUBLIC_URL !== 'http://' + authority ||
        req?.socket?.localAddress !== HOST || req.socket.remoteAddress !== HOST || req.socket.localPort !== Number(PORT) ||
        headers.host !== authority || Object.keys(headers).some(name => /^(?:forwarded$|x-forwarded-|x-real-ip$)/.test(name)) ||
        !sameOriginOk(req, {})) return false;
    return true;
}
function invalidateSensitiveOtp() {
  privateOtp.clear();
}
// 绑定或改绑找回标识需验证已授权所有者设备、原口令和私密验证码。
function bindPhone(num, boundBy = 'user') {
  const n = normPhone(num);
  if (!/^[+()\d\s-]+$/.test(String(num)) || !/^\d{7,15}$/.test(n)) return { ok: false, error: '手机号格式不正确' };
  const salt = crypto.randomBytes(16).toString('hex');
  const previousAccessSecret = structuredClone(accessSecret);
  accessSecret = accessSecret || { devices: {} };
  // boundBy：'user' = 用户在面板里自己绑的，任何默认逻辑都不许再覆盖它
  delete accessSecret.phoneUnboundByUser;
  accessSecret.phone = { salt, hash: crypto.scryptSync(n, salt, 32).toString('hex'), masked: phoneMasked(n), boundAt: new Date().toISOString(), boundBy };
  if (!saveAccessOrRestore(previousAccessSecret)) return { ok: false, error: '找回手机号保存失败，本次改绑已回滚；原绑定与在途验证保持有效，请检查磁盘后重试。' };
  // 换号立即作废在途验证码/重置凭证，避免旧验证码在新号体系下继续可用
  invalidateSensitiveOtp();
  return { ok: true, masked: accessSecret.phone.masked };
}
// 首次启动默认绑定用户指定的号码，保证「忘记密码」开箱可用（之后可在面板改绑）。
// 只在「从未绑定过」时兜底；用户一旦自己改绑，boundBy 变成 user，默认值永不再覆盖 ——
// 旧版正是因为这里每次都把 10 位的错号写回去，才出现「改了又变回尾号 34」。
if (!hasPhone() && !accessSecret?.phoneUnboundByUser) {
  const _p0 = boundPhoneOf();
  if (!_p0) {
    console.warn('[phone] ⚠️ 未配置找回手机号（环境变量 QD_BOUND_PHONE 或 config.boundPhone）——' +
      '「忘记密码」通道不可用。号码不写死在源码里是刻意的：源码包一旦外发就等于交出找回通道。');
  } else {
    try {
      bindPhone(_p0, 'default');
    } catch (e) { console.error('[phone] 默认绑定失败', e && e.message); }
  }
}
// 自愈：早期版本把默认号写成 10 位（少一位），掩码尾号就永远是 34 —— 用户改都改不回来。
// 这里拿盐重新算一遍哈希，确认存的还是那个错号就静默纠正为 11 位，不需要用户手动改。
// 注：早期版本曾把默认号写成 10 位（少一位），导致掩码尾号永远是 34 —— 那段自愈代码
//     曾在这里拿硬编码的 10 位错号比对哈希。它已完成使命（线上早就是正确的 11 位），
//     且把号码片段留在源码里本身就是泄露，故移除。真再出现位数问题，走上面的告警排查。
// ── u 版：内存凭证类 Map 定期清扫 + 硬上限（长跑不再无界增长）─────────────────
// _tokens（会话令牌）、_otp（验证码/重置凭证）、AUTH_CODES（授权码）、
// _otpHit/_authFail（限流计数）都只增不扫的话，跑几个月内存里全是尸体。
setInterval(() => {
  const now = Date.now();
  try { for (const [t, exp] of _tokens) if (exp < now) { _tokens.delete(t); _editSessionDevices.delete(t); _passwordOnlyEditSessions.delete(t); } } catch {}
  try { for (const [k, v] of _otp) if (!v || (v.exp || 0) < now) _otp.delete(k); } catch {}
  try { _sweepCodes(); } catch {}
  try { for (const [k, v] of _otpHit) if (now - ((v && v.t) || 0) > 10 * 60 * 1000) _otpHit.delete(k); } catch {}
  try { for (const [k, v] of _authFail) if (now - ((v && v.t) || 0) > AUTH_WIN) _authFail.delete(k); } catch {}
  // ⛔ 2026-10-07 补（本轮角度：造出来就该消失的东西）：_devTouch 是**每枚令牌一条**的
  //    「写盘节流表」（touchDevice 用它做 5 分钟去重），键是令牌摘要 —— 而用口令登录每次都会
  //    签一枚新令牌，令牌 1 小时后过期、这条记录却**永远留着**，全项目 0 处 delete。
  //    它当初漏在这份清扫清单外，正是"同一件事（凭证类 Map 定期清扫）在不同地方不是一个口径"。
  //    6 小时足够（节流窗口只有 5 分钟），过期的一律清掉。
  try { for (const [k, t] of _devTouch) if (now - (t || 0) > 6 * 3600 * 1000) _devTouch.delete(k); } catch (e) {}
  for (const m of [_tokens, _otp, AUTH_CODES, _otpHit, _authFail, _devTouch]) {   // 兜底硬上限
    try { if (m.size > 5000) { const ks = [...m.keys()].slice(0, m.size - 2500); for (const k of ks) m.delete(k); } } catch {}
  }
  for (const t of _editSessionDevices.keys()) if (!_tokens.has(t)) _editSessionDevices.delete(t);
  for (const t of _passwordOnlyEditSessions.keys()) if (!_tokens.has(t)) _passwordOnlyEditSessions.delete(t);
}, 10 * 60 * 1000).unref();
let _feishuSecurityQueue=null;
function feishuSecurityQueue() {
  return _feishuSecurityQueue??=require('./src/server/feishu-security-queue').createFeishuSecurityQueue({
    channel:()=>feishuChannel('private'),
    authority:()=>{
      const current=feishuProbeAuthority();
      return current?{primary:true,epoch:current.epoch,revision:current.revision}:{primary:false};
    },
    transportScheduler:feishuTransportScheduler,
    send:(id,secret,text)=>feishuProbeSend(id,secret,text)
  });
}
function pushVerifyCode(code, minutes, onDelivery, purposeLabel = '找回密码', dispatchGuard) {
  // OTP must never be routed to the public bot, even on delivery failure.
  if (S.config?.pushRole === 'replica' || isReplica()) {
    pushLog('副本拦截(验证码不外发)', '[验证码已隐藏]', { note: '副本禁止真实推送' });
    if (typeof onDelivery === 'function') onDelivery('blocked');
    return false;
  }
  if (!feishuSecReady()) {
    pushLog('🔒 验证码未发送', '[验证码已隐藏]', { note: '私密机器人未配置，绝不退回公共群' });
    if (typeof onDelivery === 'function') onDelivery('unavailable');
    return false;
  }
  const tail = (phoneStore() && phoneStore().masked) || '';
  const secText = `🔐 绯曜身份验证 · ${purposeLabel}\n账户找回标识：${tail || '未绑定'}\n本次验证码：${code}\n有效期 ${minutes} 分钟，仅可使用一次。`;
  return feishuSecurityQueue().send({text:secText,expiresAt:dispatchGuard?.expiresAt,isCurrent:dispatchGuard?.isCurrent},state => {
    const status=['accepted','failed','blocked','unknown'].includes(state)?state:'unknown';
    if (typeof onDelivery === 'function') onDelivery(status);
    const note = status === 'accepted' ? '网关已受理，设备送达待确认' :
      status === 'failed' ? '私密发送失败' : status === 'blocked' ? '请求、时效或私密通道已失效，未发送' : '网关状态未知';
    pushLog('验证码(私密飞书)', '[验证码已隐藏]', { channel:'飞书·私密',
      detail:status==='failed'?'rejected':status,receiverConfirmed:false,note });
  });
}
// 所有者口令的变更通知只报结果，不报明文；沿用专用私密机器人。
async function sendPwdCard(recoveryMethod) {
  const record=detail=>{
    pushLog('口令变更通知(私密飞书)','所有者密码已重置',{channel:'飞书·私密',detail,receiverConfirmed:false,
      note:{accepted:'网关已受理，设备送达待确认',unknown:'结果未知，未重复发送',blocked:'当前通道不可用，未发送',rejected:'私密发送失败，未重发'}[detail]});
    return detail==='blocked'?'not_sent':detail;
  };
  if (S.config?.pushRole === 'replica' || isReplica() || !feishuSecReady()) return record('blocked');
  const message = '绯曜所有者口令已重置。身份核验方式：' + recoveryMethod + '。如非本人操作，请检查设备授权。';
  const channel = feishuChannel('private');
  try {
    const receipt = await feishuProbe(channel.id, channel.secret, redactSecrets(message));
    if (receipt?.ok===true && receipt.status==='accepted') return record('accepted');
    if (receipt?.ok===false && receipt.status==='rejected') return record('rejected');
  } catch {}
  return record('unknown');
}
// 接口响应统一出口。手机端「刷新慢」的一大主因是 /api/state 这类响应动辄几百 KB，
// 4G 下拉取+解析都很吃力。这里对超过 1KB 的响应做 gzip（通常能压到 1/5 ~ 1/10），
// 只在客户端声明支持时才压，压缩失败自动回退明文，不影响任何调用方。
let _gzipOn = true;
let _curReq = null;
function json(res, obj, req) {
  // Market and detail responses can outlive their session during a read or asynchronous compression.
  if (res.authorityDenied?.() || res.stockReadDenied?.()) return;
  let s;
  try { s = JSON.stringify(res.marketCardTransform?res.marketCardTransform(obj):obj); } catch { s = '{"ok":false,"error":"序列化失败"}'; }
  // 调用方多数只传 (res, obj)，这里兜底读当前请求：不改几百处调用也能拿到 accept-encoding
  const _r = req || (res.stockReadDenied && res.req) || _curReq;
  const ae = (_r && _r.headers && _r.headers['accept-encoding']) || '';
  if (_gzipOn && s.length > 1024 && /\bgzip\b/.test(ae)) {
    try {
      zlib.gzip(Buffer.from(s, 'utf8'), (err, buf) => {
        if (res.authorityDenied?.() || res.stockReadDenied?.()) return;
        try {
          if (err || !buf) throw new Error('gzip failed');
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Encoding': 'gzip', 'Vary': 'Accept-Encoding',
            'Cache-Control': /(?:^|,)\s*private\s*(?:,|$)/i.test(res.getHeader?.('Cache-Control') || '')
              ? 'private, no-store' : 'no-store'
          });
          res.end(buf);
        } catch {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(s);
        }
      });
      return;
    } catch { /* 落到下面的明文分支 */ }
  }
  if (res.authorityDenied?.() || res.stockReadDenied?.()) return;
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(s);
}
// A route may confirm a credential already admitted at the request gate.
// Loopback, forwarded addresses and the development environment confer no identity.
function isEditorReq(req, tok) {
  if (tok && req?.__tok && tok !== req.__tok) return false;
  const token = req?.__tok || tok || '';
  return roleOf(token, clientIp(req)) === 'edit';
}
function confirmAccountSetting(req, res, body, purpose) {
  if (!requireEditor(res, body.token, req)) return false;
  if (!isTrustedFeishuEditor(req)) {
    json(res, { ok: false, error: '请先在已授权的所有者设备上登录' });
    return false;
  }
  if (authThrottle(req, purpose) || !pwdOk(body.currentPassword || body.password, 'edit')) {
    authFail(req, purpose);
    json(res, { ok: false, error: '请验证当前所有者密码' });
    return false;
  }
  authOk(req, purpose);
  if (!feishuSecReady()) {
    json(res, { ok: false, code: 'OTP_CHANNEL_UNAVAILABLE', purpose, error: '私密飞书绑定不可核验，未更改账户设置' });
    return false;
  }
  if (!checkSensitiveOtp(req, body, purpose)) {
    json(res, { ok: false, code: 'OTP_REQUIRED', purpose, error: '需要私密飞书验证码' });
    return false;
  }
  return true;
}
function ownerAuthInput(p, raw) {
  if (!p.startsWith('/api/lock/') && !p.startsWith('/api/auth/')) return null;
  let input;
  try { input = JSON.parse(raw || '{}'); } catch { return null; }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  // Authentication payloads are flat. JSON.parse alone would silently
  // replace a conflicting identity, device or refusal with the last value.
  let keyCount=0;
  for (const field of String(raw||'').matchAll(/"(?:[^"\\]|\\.)*"\s*(:?)/g))
    if (field[1]) keyCount++;
  if (keyCount!==Object.keys(input).length || Object.values(input).some(value=>value!==null && typeof value==='object')) return null;
  const legacyAuto = ['/api/lock/unlock','/api/lock/trust'].includes(p) && input.role === 'auto';
  if (Object.hasOwn(input,'role') && input.role !== 'edit' && !legacyAuto) return null;
  return input;
}
function validOwnerFingerprint(fp) {
  return typeof fp === 'string' && fp.length > 0 && fp.length <= 40 &&
    fp.trim() === fp && !/[\x00-\x1f\x7f]/.test(fp) && !SYSTEM_FP.has(fp);
}
function confirmDevice(req, res, raw, role, fp) {
  const token = req.__tok || '';
  const digest = _editSessionDevices.get(token) || devDigest(token);
  const known = accessSecret?.devices?.[digest];
  if (role === 'edit' && fp && known?.fp === fp && isTrustedFeishuEditor(req)) return true;
  const purpose = 'new-device';
  const body = JSON.parse(raw || '{}');
  if (!feishuSecReady()) {
    json(res, { ok: false, code: 'OTP_CHANNEL_UNAVAILABLE', purpose,
      ...(windowsOwnerRecoveryRequest(req) ? { recovery: 'windows-local' } : {}),
      error: '私密飞书绑定不可核验，请使用已授权设备或独立恢复凭据' });
    return false;
  }
  if (consumeSensitiveOtp(req, body, purpose, fp)) return true;
  json(res, { ok: false, code: 'OTP_REQUIRED', purpose, error: '请验证本次设备授权的私密飞书验证码' });
  return false;
}
function requireEditor(res, tok, req, reply) {
  if (!isEditorReq(req, tok)) {
    if(typeof reply==='function'){
      reply(403,{ok:false,locked:true,readOnly:true,error:'需要当前编辑会话'});
      return false;
    }
    json(res, { ok: false, error: '需要已授权的所有者会话', locked: true, readOnly: true });
    return false;
  }
  return true;
}
// 认证限流和设备审计仅采信直连地址，或显式可信代理提交的完整转发链。
// 未配置 QD_TRUSTED_PROXY_IPS 时，无论客户端发什么 XFF/X-Real-IP 都不能轮换限流 IP。
const { clientIp } = require('./src/server/trusted-proxy-ip');
const { sessionHeaderToken } = require('./src/server/session-header-token');
// ── u 版 H3：认证接口限流（原来零限流，口令/6位授权码可被在线爆破）──────────────
// 同一 IP 对同一认证接口 10 分钟内失败 10 次 → 锁定 10 分钟；成功即清零。
const _authFail = new Map();
const AUTH_WIN = 10 * 60 * 1000, AUTH_MAX = 10;
function authThrottle(req, path) {
  const r = _authFail.get(clientIp(req) + '|' + path);
  if (r && Date.now() - r.t < AUTH_WIN && r.n >= AUTH_MAX) return Math.max(1, Math.ceil((r.t + AUTH_WIN - Date.now()) / 1000));
  return 0;
}
function authFail(req, path) {
  const k = clientIp(req) + '|' + path, now = Date.now(), r = _authFail.get(k);
  if (r && now - r.t < AUTH_WIN) { r.n++; return; }
  _authFail.set(k, { n: 1, t: now });
}
function authOk(req, path) { _authFail.delete(clientIp(req) + '|' + path); }
// Sensitive settings always require a registered editor device, including on loopback.
function isTrustedFeishuEditor(req) {
  const token = req.__tok;
  if (!token) return false;
  const digest = _editSessionDevices.get(token) || devDigest(token);
  const device = accessSecret?.devices?.[digest];
  return !!device && device.role === 'edit' && !device.restored &&
    roleOf(token, clientIp(req)) === 'edit';
}
function handleFeishuSettings(req,res) {
  const reply=(status,data)=>{
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(JSON.stringify(data));
  };
  if(isReplica() || S.config.pushRole==='replica' || !isTrustedFeishuEditor(req))
    return reply(403,{ok:false,code:'FEISHU_EDITOR_REQUIRED',error:'请使用本人已授权设备登录主实例。'});
  if(req.method!=='GET')return reply(405,{ok:false,error:'通道凭据仅限安全部署环境管理。'});
  try {
    const {value,revision}=userConfigStore.readPrivateRoute();
    const route=privateOwnerRoute();
    return reply(200,feishuSettings.view(value,process.env,revision,route?.configRevision===revision));
  } catch {return reply(503,{ok:false,code:'FEISHU_SETTINGS_UNAVAILABLE',error:'私密通道无法核验。'});}
}
// Reject unsupported verbs before an archive lookup, supplier read or worker dispatch.
const readOnlyMarketRoutes=new Set(['/api/state','/api/mobile-digest','/api/kline','/api/learn-status',
  '/api/push-log','/api/nextplan','/api/stock-news-risk','/api/stream']);
function handle(req, res, u, body) {
  _curReq = req;               // json() 兜底用它读 Accept-Encoding（决定是否 gzip）
  let p = u.pathname;
  if (p.startsWith('/api/') || p.startsWith('/srcpkg/')) {
    res.authorityDenied = () => denyUncertainAccess(res);
    if (res.authorityDenied()) return;
  }
  const headerToken = sessionHeaderToken(req);
  const bodyToken = (() => {
    if (req.method !== 'POST' || !body) return '';
    try { const t=JSON.parse(body)?.token; return typeof t === 'string' ? t : ''; }
    catch { return ''; }
  })();
  req.__tok = headerToken || bodyToken;
  if (headerToken && bodyToken && headerToken !== bodyToken) {
    res.writeHead(400,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    return res.end(JSON.stringify({ok:false,locked:true,error:'会话凭据不一致，请重新登录'}));
  }
  // URL credentials must never authorize a request or turn a copied link
  // into a login. Existing clients may repeat a matching, independently
  // authenticated value for a route's own consistency check.
  if (u.searchParams.has('token') && (!req.__tok || u.searchParams.get('token') !== req.__tok ||
      u.searchParams.getAll('token').length !== 1)) {
    res.writeHead(req.__tok ? 400 : 403,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    return res.end(JSON.stringify({ok:false,locked:true,needPassword:true,error:'链接不能用于登录，请使用原会话'}));
  }
  const isAsset = !p.startsWith('/api/') && !p.startsWith('/srcpkg/') && (
    p === '/' || p === '/m' || p === '/nova/' || p === '/manifest.json' || p === '/sw.js' ||
    /^\/[a-z0-9-]+\.html$/.test(p) || p === '/assets/model-library-catalog.json' ||
    /^\/nova\/(?:index|tianshu|muse-candidate|muse-live|muse-wiring-preview)\.html$/.test(p) ||
    p === '/nova/shortline/catalog.json' || p === '/nova/shortline/sample-kline.csv' ||
    /^\/(?:nova|assets)\/.+\.(?:js|mjs|css|svg|ico|png|jpg|jpeg|gif|woff2?)$/.test(p) ||
    /^\/[a-zA-Z0-9_-]+\.(?:ico|png|svg)$/.test(p));
  const isAuth = p === '/api/lock/status' || p === '/api/lock/setup' || p === '/api/lock/unlock' ||
    p === '/api/lock/trust' || p === '/api/lock/forgot' || p === '/api/lock/otp-delivery' ||
    p === '/api/lock/verify-code' || p === '/api/lock/reset-pwd' || p === '/api/auth/redeem';
  if (!isAsset && !isAuth) {
    const tok = req.__tok;
    const why = tokenRejectReason(tok);
    if (!checkToken(tok)) {
      if (res.authorityDenied?.()) return;
      if (tok) {
        res.writeHead(403, {'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store'});
        return res.end(JSON.stringify({ok:false,locked:true,needPassword:true,reason:why || 'invalid',error:tokenRejectMsg(why)}));
      }
      return json(res, {ok:false, locked:true, needPassword:true, reason:'none', msg:tokenRejectMsg(why)});
    }
  }
  if (readOnlyMarketRoutes.has(p)) {
    res.setHeader('Cache-Control','private, no-store');
    if (req.method !== 'GET') {
      res.writeHead(405, {'Allow':'GET','Content-Type':'application/json; charset=utf-8'});
      return res.end(JSON.stringify({ok:false,error:'仅允许 GET'}));
    }
    for(const key of ['symbol','code','date','day','scope','provider','scanCode','scanDay','cursor','view','period']){
      if(u.searchParams.getAll(key).length>1){
        res.writeHead(400,{'Content-Type':'application/json; charset=utf-8'});
        return res.end(JSON.stringify({ok:false,error:'查询标识重复'}));
      }
    }
  }
  function bindReadRole(credential,current){
    const admitted = isEditorReq(req, credential);
    res.stockReadDenied=()=>{
      if (res.destroyed || res.writableEnded) return true;
      if (admitted && isEditorReq(req, credential) && (!current || current())) return false;
      res.writeHead(401,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify({ok:false,locked:true,needPassword:true,error:'会话已变更，请重新读取'}));
      return true;
    };
  }
  const owner=()=>!accessWriteUncertain&&roleOf(req.__tok,clientIp(req))==='edit';
  const personalLocal=()=>owner()&&process.env.V6_LOCAL_READONLY_MARKET==='1'&&windowsOwnerRecoveryRequest(req);
  if(p==='/api/selection/daily'||p==='/api/kline'&&u.searchParams.get('scope')==='daily'){
    if(!requireEditor(res,req.__tok,req))return;
    return personalDaily.serve({req,res,u,body,owner,canImport:personalLocal,changed:()=>sseSendEdit('close-snapshot',{changed:true})});
  }
  if(p==='/api/state'||p==='/api/mobile-digest'){
    bindReadRole(req.__tok,owner);
    const authenticated=owner();
    return json(res,{ok:authenticated,authenticated,sessionRole:authenticated?'edit':null,
      personal:true,intradayOpen:false,appVersion:APP_VER,canImport:personalLocal(),replica:isReplica(),
      canEditWatch:authenticated&&(!isReplica()||personalLocal()),
      marketStatus:'unavailable',completeForScope:false,count:null},req);
  }
  if(['/api/auction-resonance','/api/intraday-strong','/api/quant-picks','/api/kline'].includes(p)){
    bindReadRole(req.__tok,owner);
    return json(res,{ok:false,status:'unavailable',completeForScope:false,count:null,
      error:'盘中行情尚未开放，请使用已核实日期的日线。'},req);
  }
  if (p === '/api/settings/feishu') return handleFeishuSettings(req,res);
  if(['/api/devices','/api/lock/phone'].includes(p)){
    res.setHeader('Cache-Control','private, no-store');
    if(req.method!=='GET'){
      res.writeHead(405,{'Allow':'GET','Content-Type':'application/json; charset=utf-8'});
      return res.end(JSON.stringify({ok:false,error:'请使用 GET 读取设置状态'}));
    }
    const params=u.searchParams;
    if([...params.keys()].some(k=>!['token','_'].includes(k)||params.getAll(k).length!==1)||
       params.has('token')&&params.get('token')!==req.__tok||
       params.has('_')&&!/^[0-9]{13}$/.test(params.get('_')))
      return json(res,{ok:false,error:'设置读取参数重复或会话不一致'});
    if(p!=='/api/lock/phone'&&!requireEditor(res,req.__tok,req))return;
    if(p!=='/api/lock/phone'||isEditorReq(req,req.__tok))bindReadRole(req.__tok);
  }
  if(p==='/api/learn-status'){
    if(!requireEditor(res,req.__tok,req))return;
    const reply=require('./src/server/research-read-reply').createResearchReadReply(res,owner);
    if(u.searchParams.size)return reply(400,{ok:false,error:'学习记录不接受链接参数'});
    const response=extra=>{const status=learningStatus(),c=status.counts;return {ok:true,status,total:c.total,voided:c.void,resolved:c.matured,pending:c.pending,samples:S.learn.samples||0,hits:S.learn.hits||0,hitRate:S.learn.samples?Math.round(S.learn.hits/S.learn.samples*100):0,buckets:S.learn.buckets||{},groups:S.learn.groups||null,scoreThreshold:S.learn.scoreThreshold||null,probThreshold:probThreshold(),byType:status.byType,...extra};};
    return reply(200,response());
  }
  // 推送流水查询：验证「定时推送到底发没发出去」（竞价/复盘/新闻/盘中快报都记在这里）
  if (p === '/api/push-log' && req.method === 'GET') {
    bindReadRole(req.__tok,owner);
    res.setHeader('Cache-Control','private, no-store');
    let lTok = (u.searchParams && u.searchParams.get('token')) || '';
    if (!requireEditor(res, lTok, req)) return;
    const params=u.searchParams;
    if([...params.keys()].some(k=>!['token','n','only'].includes(k)||params.getAll(k).length!==1)||
       params.has('token')&&lTok!==req.__tok||
       params.has('only')&&!['sent','accepted'].includes(params.get('only').toLowerCase())||
       params.has('n')&&!/^\d{1,9}$/.test(params.get('n'))){
      res.writeHead(400,{'Content-Type':'application/json; charset=utf-8'});
      return res.end(JSON.stringify({ok:false,error:'请核对投递列表范围或单条计划凭据'}));
    }
    const _pn = parseInt((u.searchParams && u.searchParams.get('n')) || '', 10);
    const _n = Math.max(1, Math.min(500, (typeof _pn === 'number' && isFinite(_pn)) ? _pn : 200));
    const _only = String((u.searchParams && u.searchParams.get('only')) || '').toLowerCase();
    const {projectPushLogDelivery}=require('./src/core/notification-delivery-view');
    const log=[];
    for (const row of PUSH_LOG) {
      if (_only==='sent' && !pushIsOutStatus(row?.status)) continue;
      const view=projectPushLogDelivery(row,typeof redactSecrets==='function'?redactSecrets:undefined);
      if (_only==='accepted' && view.deliveryStatus!=='gateway-accepted') continue;
      log.push(view);
      if (log.length===_n) break;
    }
    let _sentToday = 0;
    try {
      const _ds = todayStr();
      for (const r of PUSH_LOG) {
        const ts = Number(r && r.ts) || 0;
        if (ts > 0 && dayKeyOf(ts) === _ds && pushIsOutStatus(r.status)) _sentToday++;
      }
    } catch {}
    return json(res, { ok: true, replica: isReplica(), count: PUSH_LOG.length, sentToday: _sentToday,
      shown: log.length, log, gov: pushGovStat() });
  }
  if (p === '/api/nextplan' && req.method === 'GET') {
    const npTok = req.__tok;
    if (!requireEditor(res, npTok, req)) return;
    bindReadRole(req.__tok,owner);
    const _npSend = () => {
      const np = NP.planReadout(S.nextplan);
      // ⛔ applyDate（适用日）必须一并下发：面板与推送都靠它说清"这份计划是给哪天的"，
      //    只发 date（生成日）会让两个接口对同一份计划给出两种日期 —— 前后端字段不许分叉。
      const message=np.message||np.text||(!np.applyDate||np.applyDate==='下一交易日'?
        '适用交易日待核验，仅可查阅原记录。':'生成于 '+np.date+'，适用 '+np.applyDate+'。请按原名单逐项核验参与条件。');
      json(res,{ok:true,...np,message});
    };
    return _npSend();
  }
  if(p==='/api/stock-news-risk'){
    res.setHeader('Cache-Control','private, no-store');
    const selectors=['code'];
    const rejectRead=(status,error)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify({ok:false,error}));};
    if(req.method!=='GET'){
      res.setHeader('Allow','GET');
      return rejectRead(405,'只允许 GET 读取');
    }
    if(body||Number(req.headers['content-length'])>0||req.headers['transfer-encoding'])
      return rejectRead(400,'读取请求不接受正文');
    if([...u.searchParams.keys()].some(k=>u.searchParams.getAll(k).length!==1||
       (k==='token'?u.searchParams.get(k)!==req.__tok:!selectors.includes(k))))
      return rejectRead(400,'查询参数不明确或与当前会话不一致');
    bindReadRole(req.__tok);
  }
  if (p === '/api/stock-news-risk' && req.method === 'GET') {
    res.setHeader('Cache-Control','no-store');
    const code=u.searchParams.get('code');
    if(!/^\d{6}$/.test(code||''))return json(res,{ok:false,error:'需要六位股票代码'});
    const row=S.candidatePool.find(row=>row.code===code)||S.stocks.find(row=>row.code===code)||{code};
    const checkedAt=Date.now();
    const review=reviewRecommendationNews(row,checkedAt);
    return json(res,{ok:true,...review,coverage:newsRiskSnapshotView(checkedAt)},req);
  }
  if (p === '/api/stream') {
    const _streamToken = req.__tok;
    const _role = roleOf(_streamToken, clientIp(req));
    if (_role !== 'edit') {
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: false, error: 'SSE 连接需要有效的设备会话令牌', readOnly: true }));
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'private, no-store', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' });
    try { res.write(': connected\n\n'); } catch {}
    SSE.add(res);
    const _q = (u.searchParams || {});
    const _ip = clientIp(req);
    const _meta = {
      id: String(_q && _q.get ? (_q.get('dev') || '') : '').slice(0, 24) || ('anon-' + Math.random().toString(36).slice(2, 8)),
      role: _role,
      name: String(_q && _q.get ? (_q.get('dname') || '') : '').slice(0, 20),
      ua: req.headers['user-agent'] || '',
      ip: String(_ip).replace(/^::ffff:/, ''),
      at: Date.now(),
      local: false,
      authToken: _streamToken,
      authIp: clientIp(req)
    };
    SSE_CLIENTS.set(res, _meta);
    const iv = setInterval(() => {
      try {
        // 不能仅在建立连接时鉴权：设备被撤权或会话过期后，旧连接必须停止接收推送。
        if (roleOf(_streamToken, clientIp(req)) !== _role) {
          clearInterval(iv);
          SSE.delete(res); SSE_CLIENTS.delete(res);
          res.end();
          return;
        }
        res.write(': ping\n\n');
        const m = SSE_CLIENTS.get(res); if (m) m.at = Date.now();
      }
      catch { clearInterval(iv); SSE.delete(res); SSE_CLIENTS.delete(res); }
    }, 25000);
    req.on('close', () => { clearInterval(iv); SSE.delete(res); SSE_CLIENTS.delete(res); });
    return;
  }
  // 所有者当前在线设备
  if (p === '/api/devices') {
    const list = deviceList();
    return json(res, {
      ok: true,
      time: new Date().toLocaleTimeString('zh-CN'),
      edit: list.filter(x => x.role === 'edit').length,
      items: list, groups: groupByIp(list), ips: new Set(list.map(x => x.ip || '未知')).size
    });
  }
  // ---- 唯一所有者：首设、解锁、改密、恢复与设备管理 ----
  const authInput = ownerAuthInput(p, body);
  if (req.method === 'POST' && (p.startsWith('/api/lock/') || p.startsWith('/api/auth/')) && !authInput)
    return json(res, {ok:false,error:'所有者验证请求无效'});
  if (p === '/api/lock/status') {
    res.setHeader('Cache-Control','private, no-store');
    if(req.method!=='GET'){
      res.writeHead(405,{'Allow':'GET','Content-Type':'application/json; charset=utf-8'});
      return res.end(JSON.stringify({ok:false,error:'仅支持 GET 查询'}));
    }
    const tok0 = req.__tok;
    const role0 = roleOf(tok0, clientIp(req));
    const _diagGen = role0 === 'edit' ? { gen: _devGen() } : null;
    if(role0==='edit')bindReadRole(tok0);
    const _devOnly = (role0 === 'edit') ? {
      installedSource:RUNNING_RELEASE.status==='captured-installed-source'&&RUNNING_RELEASE.processId===process.pid
        &&/^[a-f0-9]{40}$/.test(RUNNING_RELEASE.sourceSha||'')?RUNNING_RELEASE.sourceSha:null
    } : null;
    return json(res, Object.assign({ hasPassword: hasDev(), local: false, role: role0 || null, hasBoundPhone: hasPhone(), boundPhone: role0 === 'edit' ? (phoneStore()?.masked || null) : null, appVer: APP_VER, recoveryAppVer: '20261115dc', pushRole: isReplica() ? 'replica' : 'primary', feishuSecReady: feishuSecReady() }, _diagGen || {}, _devOnly || {}));
  }
  if (p === '/api/lock/setup' && req.method === 'POST') {
    const pwd = typeof authInput.password === 'string' ? authInput.password.trim() : '';
    if (!hasDev() && !initialSetupAuthorized(req, authInput)) {
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: false, error: '首次设置需要私有初始化凭证', code: 'SETUP_AUTHORIZATION_REQUIRED' }));
    }
    if (pwd.length < 4 || pwd.length > PWD_MAXLEN) return json(res,{ok:false,error:'密码至少 4 位，且不超过 200 位'});
    if (authInput.fp !== undefined && !validOwnerFingerprint(authInput.fp))
      return json(res,{ok:false,error:'请核对设备标识'});
    if (hasDev()) return json(res, { ok: false, error: '密码已设置，请走解锁流程' });
    const salt = crypto.randomBytes(16).toString('hex');
    const previousAccessSecret = accessSecret;
    let identity;
    try {
      identity=preparePrincipalIdentity(accessSecret,{verifiedAction:'initial-setup',verifiedAt:Date.now(),
        verify:()=>accessSecret===previousAccessSecret&&!hasDev()&&initialSetupAuthorized(req,JSON.parse(body||'{}'))}).identity;
    } catch { return json(res,{ok:false,code:'ASSISTANT_IDENTITY_UNAVAILABLE',error:'账户身份记录未能核验，本次设置未保存。'}); }
    accessSecret = {
      ...previousAccessSecret, identity, salt, hash: hashPwd(pwd,salt),
      setAt: new Date().toISOString(), devices: {},
      machineKey: previousAccessSecret?.machineKey || _runtimeMK ||
        (process.env.QD_MACHINE_KEY ? undefined : crypto.randomBytes(24).toString('hex')),
      gen: _devGen()
    };
    // A bootstrap capability can enroll only the first device. Persist the
    // account and that registration together, before returning either token.
    if (authInput.fp) {
      let deviceToken;
      try {
        deviceToken = issueDevice({name:String(authInput.name || '所有者设备').slice(0,40),ip:clientIp(req),fp:authInput.fp},'edit');
      } catch {
        accessSecret = previousAccessSecret;
        return json(res,{ok:false,error:'首次设置和设备登记未能保存'});
      }
      return json(res,{ok:true,role:'edit',deviceToken,token:issueToken('edit',deviceToken)});
    }
    if (!saveAccessOrRestore(previousAccessSecret)) return json(res,{ok:false,error:'首次设置未能保存'});
    return json(res, {
      ok:true,role:'edit',token:issueToken('edit',null,{passwordOnly:true}),
      note:'密码已设置，本次登录 1 小时内有效，尚未登记设备。'
    });
  }
  if ((p === '/api/lock/unlock' || p === '/api/lock/trust') && req.method === 'POST') {
    const pwd = typeof authInput.password === 'string' ? authInput.password.trim() : '';
    const fp = authInput.fp, name = String(authInput.name || '所有者设备').slice(0,40);
    if (!hasDev()) return json(res,{ok:false,error:'请先完成所有者初始化',needSetup:true});
    const throttleKey = '/api/lock/unlock', wait = authThrottle(req,throttleKey);
    if (wait) return json(res,{ok:false,error:`尝试次数过多，请 ${wait} 秒后再试`});
    if (!pwdOk(pwd, 'edit')) {
      authFail(req,throttleKey);
      return json(res,{ok:false,error:'所有者密码错误'});
    }
    if (!validOwnerFingerprint(fp)) return json(res,{ok:false,error:'请核对设备标识'});
    if (!confirmDevice(req,res,body,'edit',fp)) return;
    authOk(req,throttleKey);
    try {
      const deviceToken = issueDevice({name,ip:clientIp(req),fp},'edit');
      return json(res,{ok:true,role:'edit',deviceToken,token:issueToken('edit',deviceToken)});
    } catch {
      return json(res,{ok:false,error:'设备登记未能保存，请核对私有存储'});
    }
  }
  if (p === '/api/lock/change' && req.method === 'POST') {
    const npwd = typeof authInput.newPassword === 'string' ? authInput.newPassword.trim() : '';
    if (npwd.length < 4 || npwd.length > PWD_MAXLEN) return json(res,{ok:false,error:'新密码至少 4 位，且不超过 200 位'});
    if (!confirmAccountSetting(req, res, authInput, 'change-password')) return;
    const salt = crypto.randomBytes(16).toString('hex');
    const previousAccessSecret = structuredClone(accessSecret);
    const verifiedAccess=accessSecret;
    let identity;
    try {
      // confirmAccountSetting has already checked this request's original
      // password, editor and private OTP. No await or second OTP consumption.
      identity=preparePrincipalIdentity(accessSecret,{verifiedAction:'change-password',verifiedAt:Date.now(),
        verify:()=>accessSecret===verifiedAccess}).identity;
    } catch { return json(res,{ok:false,code:'ASSISTANT_IDENTITY_UNAVAILABLE',error:'账户身份记录未能核验，本次修改未保存。'}); }
    // Retain owner identity and recovery. Invalidate all previous devices.
    accessSecret = { ...previousAccessSecret, identity, salt, hash: hashPwd(npwd,salt),
      setAt: new Date().toISOString(), devices: {}, gen: _devGenBump() };
    //    这一步没落盘的话，重启后旧密码与旧令牌一并复活 —— 用户以为已经改掉，实际没有。
    if (!saveAccessOrRestore(previousAccessSecret)) return json(res, { ok: false, error: '所有者密码保存失败，本次修改已回滚；原密码与设备授权保持有效，请检查磁盘后重试。' });
    invalidateSensitiveOtp();
    _tokens.clear(); _editSessionDevices.clear(); _passwordOnlyEditSessions.clear();
    closeRevokedSseConnections();
    // ⛔ 2026-10-07 补（本轮角度：对外承诺的时限要说清）：改口令会 bump 世代 + 清空已授权设备，
    //    这里同样拿不到指纹，所以只发 1 小时短令牌（理由同 setup 那条）。必须讲明白两件事：
    //    ① 其它设备已全部掉线，这是**预期行为**不是故障；② 本机这个登录也只有 1 小时。
    //    否则用户在手机上改完密码，回头发现电脑端掉了，会以为改密码把系统改坏了。
    return json(res, {
      ok: true, role: 'edit', purpose:'change-password', unchanged:false, token: issueToken('edit', null, { passwordOnly: true }),
      note: '密码已更新：其它设备上的登录已全部失效（这是预期行为），本机本次登录 1 小时内有效。想长期免密，请在登录框里正常登录一次（会绑定指纹）'
    });
  }
  // ---------------- 忘记密码：手机号验证通道 ----------------
  // 流程 ①号 /api/lock/forgot  提交绑定手机号 → 验证码经飞书直推本人手机
  //      ②号 /api/lock/verify-code 校验验证码 → 换取一次性重置凭证
  //      ③号 /api/lock/reset-pwd  用重置凭证设定新所有者密码（不需要旧密码）
  // 全程：号码加盐哈希比对（仅绑定号可用）+ 5分钟有效 + 1次即焚 + 错3次作废 + IP 限流
  if (p === '/api/lock/forgot' && req.method === 'POST') {
    let b;
    try { b = JSON.parse(body || '{}'); } catch {}
    res.setHeader('Cache-Control', 'no-store');
    if (!b || typeof b !== 'object') return json(res, { ok: false, error: '验证请求无效' });
    const purpose = otpPurpose(b.purpose);
    if (!purpose) return json(res, { ok: false, error: '验证用途无效' });
    if (!feishuSecReady() || S.config?.pushRole === 'replica' || isReplica()) return json(res, { ok: false, code: 'OTP_CHANNEL_UNAVAILABLE',
      error: '私密飞书通道当前不可用，请使用已授权设备或联系部署管理员恢复身份。' });
    if (!privateOtp.takeBudget('origin-request', clientIp(req), 5))
      return json(res, { ok: false, error: '请求过于频繁，请 10 分钟后再试' });
    const ph = typeof b.phone === 'string' && b.phone.length <= 32 ? b.phone.trim() : '';
    if (purpose === 'reset-password' && (!ph || !phoneOk(ph))) {
      return json(res, { ok: false, error: '请核对已绑定的找回标识' });
    }
    if (purpose === 'new-device') {
      if (!validOwnerFingerprint(b.fp)) return json(res,{ok:false,error:'请核对本人设备标识'});
      const issuedCode = currentAuthCode(b.authCode);
      const passwordMatches = typeof b.password === 'string' && b.password && pwdOk(b.password, 'edit');
      if (!issuedCode && !passwordMatches && !(ph && phoneOk(ph))) {
        return json(res, { ok: false, error: '请先确认原密码、有效设备授权码或已绑定的找回标识' });
      }
    }
    const scope = sensitiveOtpScope(req, purpose, b.fp, res);
    if (!scope) return json(res, { ok: false, error: '请求来源、设备或授权状态无效' });
    if (purpose !== 'new-device' && purpose !== 'reset-password' && ph && !phoneOk(ph)) {
      return json(res, { ok: false, error: '请核对已绑定的找回标识' });
    }
    return json(res, privateOtp.issue(scope, pushVerifyCode));
  }
  if (p === '/api/lock/otp-delivery' && req.method === 'POST') {
    let b = {};
    try { b = JSON.parse(body || '{}') || {}; } catch {}
    res.setHeader('Cache-Control', 'no-store');
    return json(res, privateOtp.status(sensitiveOtpScope(req, otpPurpose(b.purpose), b.fp), b.ticket));
  }
  if (p === '/api/lock/verify-code' && req.method === 'POST') {
    let b = {};
    try { b = JSON.parse(body || '{}') || {}; } catch {}
    res.setHeader('Cache-Control', 'no-store');
    return json(res, privateOtp.verify(sensitiveOtpScope(req, otpPurpose(b.purpose), b.fp), b.ticket, b.code));
  }
  if (p === '/api/lock/reset-pwd' && req.method === 'POST') {
    let rt = '', recoveryCode = '', npwd = '', kick = false, _rfp = '', _rnm = '';
    try {
      const b = JSON.parse(body || '{}');
      rt = (b.resetToken || '').trim(); recoveryCode = b.recoveryCode || ''; npwd = (b.newPassword || '').trim();
      kick = (b.kick === true || b.kick === 'true');   // 显式要求「全网下线」
      _rfp = String(b.fp || '').slice(0, 40); _rnm = String(b.name || '').slice(0, 40);
    } catch {}
    res.setHeader('Cache-Control', 'no-store');
    if (npwd && (npwd.length < 4 || npwd.length > PWD_MAXLEN)) return json(res, { ok: false, error: '新密码至少 4 位，且不超过 200 位' });
    let recoveryReservation;
    if (recoveryCode) {
      if (rt || !npwd || kick || !(recoveryReservation = reserveOwnerRecovery(recoveryCode, 'reset-password', req))) {
        return json(res, { ok: false, error: '请核对本次用途的一次性应急密钥、有效时间和新密码。' });
      }
    } else {
      const resetScope = sensitiveOtpScope(req, 'reset-password');
      if (!privateOtp.grant(resetScope, rt, false)) return json(res, { ok: false, error: '重置凭证无效或已过期，请重新验证。' });
    }
    // 重置票据只有在新口令成功持久化后才核销；磁盘失败允许同一会话安全重试。
    // 不填新密码 → 自动生成高强度易读密码：去掉 0/O/1/I/l 等易混字符，手机上不容易打错
    if (!npwd) {
      const AB = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let s = '';
      for (let i = 0; i < 8; i++) s += AB[crypto.randomInt(0, AB.length)];
      npwd = 'QD' + s;
    }
    // Owner recovery preserves device registrations unless explicitly signed out.
    const salt = crypto.randomBytes(16).toString('hex');
    const keepDevices = (accessSecret && accessSecret.devices) || {};
    const keepGen = Number((accessSecret && accessSecret.gen) || 0);
    const oldPhone = (accessSecret && accessSecret.phone) || null;
    const keptN = Object.keys(keepDevices).length;
    // ⚠️ revoked（已手动撤销过的令牌名单）必须接着传下去：自证令牌不查台账只验签名，
    //    名单一丢，被撤销过的旧令牌下次访问就会把自己"复活"回设备台账。
    const keepRevoked = (accessSecret && accessSecret.revoked) || null;
    const previousAccessSecret = structuredClone(accessSecret);
    const verifiedAccess=accessSecret;
    let identity;
    try {
      // The original reset grant/recovery reservation was verified above.
      // Keep its no-await, save-before-consume contract and the same writer.
      identity=preparePrincipalIdentity(accessSecret,{verifiedAction:'reset-password',verifiedAt:Date.now(),
        verify:()=>accessSecret===verifiedAccess}).identity;
    } catch {
      try { recoveryReservation?.release(); } catch {}
      return json(res,{ok:false,code:'ASSISTANT_IDENTITY_UNAVAILABLE',error:'账户身份记录未能核验，本次重置未保存。'});
    }
    accessSecret = {
      ...previousAccessSecret, identity, salt, hash: hashPwd(npwd, salt), setAt: new Date().toISOString(),
      devices: kick ? {} : keepDevices,
      phone: oldPhone, revoked: keepRevoked || undefined,
      machineKey: (accessSecret && accessSecret.machineKey) || _runtimeMK || undefined,
      gen: kick ? _devGenBump() : keepGen
    };
    if (!accessSecret.phone) delete accessSecret.phone;
    if (!accessSecret.revoked) delete accessSecret.revoked;

    // ⛔ 2026-10-06 补（同"改密码"那条）：找回密码同样是"内存里旧哈希当场作废 / 世代 bump / 可全网下线"，
    //    这一步没落盘的话，重启后旧密码复活、刚刚被下线的设备也跟着回来 ——
    //    用户明明走完了找回流程、也看到了新密码，重启后却全都不算数。
    if (!saveAccess()) {
      accessSecret = previousAccessSecret;
      // Never reissue a grant when the new password may already be live.
      if (res.authorityDenied?.()) return;
      try { recoveryReservation?.release(); } catch {}
      return json(res, { ok: false, error: '新密码保存失败，原密码及设备授权保持有效；请检查磁盘后使用同一恢复凭证重试。' });
    }
    // No await between grant validation and durable save. All earlier
    // challenges become invalid when the account password changes.
    invalidateSensitiveOtp();
    _tokens.clear(); _editSessionDevices.clear(); _passwordOnlyEditSessions.clear(); // 本人的旧短会话作废
    closeRevokedSseConnections();
    // 找回的这台设备当场签发长期令牌：省掉前端「再用新密码调一次 trust」的往返 ——
    // 那一步一旦撞上 IP 限流窗口就会失败，表现为「明明找回成功，还是被留在登录页」。
    let devTok = '';
    try {
      if (!kick && validOwnerFingerprint(_rfp)) devTok = issueDevice({ name: (_rnm || '找回后自动信任').slice(0, 40), ip: clientIp(req), fp: _rfp }, 'edit');
    } catch (e) { console.error('[reset] 签发设备令牌失败', e && e.message); }
    const t = issueToken('edit', devTok || null, { passwordOnly: !devTok });
    void sendPwdCard(recoveryCode ? '部署账户所有者应急凭据' : '私密飞书验证码')
      .catch(() => console.error('[reset] 私密通知状态未知'));
    return json(res, {
      ok: true, role: 'edit', token: t, deviceToken: devTok, kicked: !!kick, keptDevices: kick ? 0 : keptN,
      note: kick ? '所有者密码已重置，已授权设备已下线。' : `所有者密码已重置，已保留 ${keptN} 台设备授权。`
    });
  }
  if (p === '/api/lock/bind-phone' && req.method === 'POST') {
    let b;
    try { b = JSON.parse(body || '{}'); } catch {}
    if (!b || !['bind', 'unbind', undefined].includes(b.action)) return json(res, { ok: false, error: '找回标识操作无效' });
    if (!confirmAccountSetting(req, res, b, 'bind-phone')) return;
    if (b.action === 'unbind') {
      const previousAccess = structuredClone(accessSecret);
      delete accessSecret.phone;
      accessSecret.phoneUnboundByUser = true;
      if (!saveAccessOrRestore(previousAccess)) return json(res, { ok: false, error: '解除绑定保存失败，原找回标识仍然有效' });
      invalidateSensitiveOtp();
      return json(res, { ok: true, bound: false, masked: null, ownershipVerified: false });
    }
    const r = bindPhone(b.phone);
    if (!r.ok) return json(res, r);
    return json(res, { ok: true, bound: true, masked: r.masked, ownershipVerified: false, note: '找回标识已更新' });
  }
  if (p === '/api/lock/phone' && req.method === 'GET') {
    return json(res, { ok: true, bound: hasPhone(), masked: isEditorReq(req, req.__tok) ? (phoneStore()?.masked || null) : null, ownershipVerified: false });
  }
  if (p === '/api/lock/devices' && req.method === 'GET') {
    if (!requireEditor(res,req.__tok,req)) return;
    res.setHeader('Cache-Control','private, no-store');
    bindReadRole(req.__tok);
    const devices = Object.entries(accessSecret?.devices || {}).filter(([,v])=>v?.role === 'edit');
    const prefixes = new Map();
    for (const [key] of devices) {
      const prefix = key.slice(0,8);
      prefixes.set(prefix,(prefixes.get(prefix)||0)+1);
    }
    const items = devices.map(([d,v])=>({
      id:d.slice(0,prefixes.get(d.slice(0,8))===1?8:16),
      role:'edit',name:v.name||'',fp:v.fp,ts:v.ts,at:v.at,ip:v.ip||'',
      maintenance:SYSTEM_FP.has(v.fp)
    })).sort((a,b)=>(b.ts||0)-(a.ts||0));
    return json(res,{ok:true,items,groups:groupByIp(items),ips:new Set(items.map(x=>x.ip||'未知')).size,idleAsOf:Date.now()});
  }
  if (p === '/api/lock/revoke' && req.method === 'POST') {
    if (authInput.confirm !== true) return json(res,{ok:false,code:'CONFIRM_REQUIRED',error:'请确认本次设备操作'});
    let id = '', tok = '';
    try { const b = JSON.parse(body || '{}'); id = (b.id || '').trim(); tok = b.token; } catch {}
    if (!isEditorReq(req, tok)) return json(res, { ok: false, error: '需要所有者权限才能撤销设备授权', readOnly: true });
    // ⛔⛔ 2026-10-06 补（本轮角度：外部可控参数的边界）：id 原来是**唯一没有任何校验**的入参，
    //    而下面判的是 `d.startsWith(id)` —— 空串是所有字符串的前缀，`startsWith('')` 恒真。
    //    于是 `{token, id: ''}`（甚至干脆不带 id 字段，JSON.parse 出来就是空串）
    //    会把台账里的每一台设备全部删光，并逐条写进 revoked 名单。
    //    撤销是写名单的，重启也不会回来；发起操作的这台自己也在这份名单里，当场被踢下线。
    //    一次空 id 的请求 = 全站设备清零 + 自己锁死在门外，且没有任何二次确认。
    if (!id) return json(res, { ok: false, error: '未指定要撤销的设备（id 不能为空；空 id 会被当成"匹配所有设备"，已按非法请求拒绝）' });
    if(!/^[a-f0-9]{8,64}$/.test(id))return json(res,{ok:false,error:'设备标识无效，请重新读取设备列表'});
    const targets=Object.keys(accessSecret?.devices||{}).filter(key=>key.startsWith(id));
    if(targets.length!==1)return json(res,{ok:false,revoked:0,error:targets.length?'设备标识不唯一，请刷新列表':'授权不存在或已撤销，请刷新列表'});
    const beforeRevoke = structuredClone(accessSecret);
    const rev = _revokedBag();
    const [digest] = targets;
    const fp = accessSecret.devices[digest]?.fp;
    delete accessSecret.devices[digest];
    rev[digest] = Date.now();
    // Explicit revocation ends all historical grace periods of this device.
    if (fp) for (const [key,item] of Object.entries(rev)) {
      if (item?.fp === fp && item.graceUntil) rev[key] = Date.now();
    }
    // 自证令牌不依赖 access.json 验真，撤销必须同时写进 revoked 名单，否则撤了还能进
    // ⛔ 2026-10-06 补：撤销没落盘 = 只是从内存里删掉，重启后这台设备原样回来，
    //    而用户这边看到的是"已撤销 N 台" —— 收回访问权这种事必须确认真的写进去了。
    if (!saveAccessOrRestore(beforeRevoke)) return json(res, { ok: false, error: '撤销未能持久化，已回滚本次修改；请检查磁盘状态后重试。' });
    revokeEditSessionsForDevices([digest]);
    closeRevokedSseConnections();
    return json(res, { ok: true, revoked: 1 });
  }
  // 一键清理重复/过期设备：同一台电脑反复登录会留下多条记录，按指纹合并成一条
  if (p === '/api/lock/devices' && req.method === 'POST') {
    if (authInput.confirm !== true) return json(res,{ok:false,code:'CONFIRM_REQUIRED',error:'请确认本次设备操作'});
    let tok = '', act = '', days = 30;
    // ⛔ 2026-10-06 补：days 原样进了 `cut = Date.now() - days * 86400000` ——
    //    传负数就把"过期线"推到未来，于是**每一台设备都被判成过期**并清掉（还写进 revoked 名单），
    //    等价于一次不留痕的全网下线；传个天文数字则相反，永远什么都清不掉。钳到 1~3650 天。
    try { const b = JSON.parse(body || '{}'); tok = b.token || ''; act = (b.action || '').trim(); days = _clampInt(b.days, 1, 3650, 30); } catch {}
    if (!isEditorReq(req, tok)) return json(res, { ok: false, error: '需要所有者权限才能整理授权设备', readOnly: true });
    if (act !== 'prune') return json(res, { ok: false, error: '未知操作' });
    const beforePrune = structuredClone(accessSecret);
    const prunedEditDigests = [];
    let removed = 0;
    const cut = Date.now() - days * 86400000;
    // u 版：被清理的记录必须同步进 revoked 名单——自证令牌验真不查设备台账，
    // 只删台账不写名单的话，旧令牌下次访问会自动把自己"复活"回台账，清理等于白做。
    const rev = _revokedBag();
    {
      const bag = accessSecret.devices || {};
      const keys = Object.keys(bag);
      const seenFp = new Map();   // fp -> 保留的那条（时间最新）
      const stale = [];
      for (const k of keys) {
        const v = bag[k] || {};
        if (SYSTEM_FP.has(v.fp)) continue; // 维护凭据仅允许所有者逐项明确撤销
        if (v.ts && v.ts < cut) { stale.push(k); continue; }   // 太久没露面
        if (v.fp) {
          const keep = seenFp.get(v.fp);
          if (!keep) { seenFp.set(v.fp, k); continue; }
          const kk = bag[keep];
          if ((v.ts || 0) > (kk && kk.ts || 0)) { seenFp.set(v.fp, k); stale.push(keep); }
          else stale.push(k);
        }
      }
      // ⛔ 2026-10-07 补：上面那段只按 v.fp 归并，而「已授权设备（自动恢复）」这类占位
      //    **恰恰没有指纹** —— 于是它们永远不会被合并，面板点「整理授权设备」也清不掉，
      //    线上实测台账 19 条里 9 条是它（用户 2026-10-03 就问过"那些 N 台都是我的吗"）。
      //    现在按 IP + 角色归并，与 touchDevice 新建时那道判据同一套口径（新建归并 + 存量归并，
      //    缺一边都不够：只改新建，旧的那堆照样在那儿；只改存量，下次登录又堆起来）。
      const seenPh = new Map();   // ip|role -> 保留的那条（时间最新）
      for (const k of keys) {
        if (stale.indexOf(k) >= 0) continue;
        const v = bag[k] || {};
        if (!v.restored || v.fp) continue;          // 只动占位，绝不动真设备
        const key = (v.ip || '-') + '|' + (v.role || '');
        const keep = seenPh.get(key);
        if (!keep) { seenPh.set(key, k); continue; }
        const kk = bag[keep] || {};
        if ((v.ts || 0) > (kk.ts || 0)) { seenPh.set(key, k); stale.push(keep); }
        else stale.push(k);
      }
      const prunedFingerprints = new Set();
      for (const k of new Set(stale)) {
        if (bag[k]?.fp) prunedFingerprints.add(bag[k].fp);
        delete bag[k]; rev[k] = Date.now(); removed++; prunedEditDigests.push(k);
      }
      // A later enrollment with the same fingerprint must not revive an
      // older credential after a deliberate owner cleanup.
      for (const [key,item] of Object.entries(rev))
        if (item?.graceUntil && prunedFingerprints.has(item.fp)) rev[key] = Date.now();
    }
    // ⛔ 同"撤销设备"那条：清掉的只是内存里的记录，没落盘就等于没清理 ——
    //    用户看到"已清理 N 条"，重启后那 N 条原样回来。
    if (!saveAccessOrRestore(beforePrune)) return json(res, { ok: false, error: '清理未能持久化，已回滚本次修改；请检查磁盘状态后重试。' });
    if (prunedEditDigests.length) revokeEditSessionsForDevices(prunedEditDigests);
    if (removed) closeRevokedSseConnections();
    return json(res, { ok: true, removed, note: removed ? `已合并/清理 ${removed} 条重复或 ${days} 天未露面的记录` : '没有需要清理的记录' });
  }
    // ---------------- 6 位授权码登录：给"粘贴不了密码"的设备一条不用粘贴的路 ----------------
  // 已登录的手机/电脑生成一个 6 位数字码，另一台设备手打这 6 位数就能授权登录（5 分钟内有效）
  // 生成授权码（需所有者权限）
  if (p === '/api/auth/code' && req.method === 'POST') {
    if (authInput.confirm !== true) return json(res,{ok:false,code:'CONFIRM_REQUIRED',error:'请确认本次设备操作'});
    let tok = '', role;
    try { const b = JSON.parse(body || '{}'); tok = b.token || ''; role = b.role; } catch {}
    if (!requireEditor(res, tok, req)) return;
    res.setHeader('Cache-Control', 'no-store');
    if (role !== 'edit' || !isTrustedFeishuEditor(req)) return json(res,{ok:false,error:'请使用已授权的所有者设备'});
    if (!feishuSecReady()) return json(res,{ok:false,code:'OTP_CHANNEL_UNAVAILABLE',error:'私密通道不可核验，未生成新设备授权码'});
    if (S.config?.pushRole === 'replica' || isReplica())
      return json(res, { ok: false, error: '请在正式主实例生成设备授权码' });
    _sweepCodes();
    let code, account, authorityEpoch;
    try {
      code = _genCode(); account = authCodeAccountBinding();
      authorityEpoch = require('./src/research/shortline-notice-scheduler').noticeAuthorityVersion();
    } catch {}
    if (!code || !account || !Number.isSafeInteger(authorityEpoch))
      return json(res, { ok: false, error: '当前无法安全生成授权码，请稍后重试' });
    let issuedAt, issuedMonotonic;
    try { issuedAt = Date.now();issuedMonotonic = require('node:perf_hooks').performance.now(); } catch {}
    if (!Number.isSafeInteger(issuedAt) || issuedAt < 0 || issuedAt > 8e15 - 300000 ||
        !Number.isFinite(issuedMonotonic) || issuedMonotonic < 0 || issuedMonotonic > 8e15 - 300000)
      return json(res, { ok: false, error: '当前无法安全生成授权码，请稍后重试' });
    const expiresAt = issuedAt + 5 * 60 * 1000, expiresMonotonic = issuedMonotonic + 300000;
    let clockLive = true, lastWall = issuedAt, lastMonotonic = issuedMonotonic;
    const clockCurrent = () => {
      let wall, monotonic;
      try { wall = Date.now();monotonic = require('node:perf_hooks').performance.now(); } catch {}
      if (!clockLive || !Number.isSafeInteger(wall) || wall < lastWall || wall >= expiresAt ||
          !Number.isFinite(monotonic) || monotonic < lastMonotonic || monotonic >= expiresMonotonic)
        return clockLive = false;
      lastWall = wall;lastMonotonic = monotonic;return true;
    };
    const grant = { role, issuedAt, exp: expiresAt, purpose:'new-device', by: clientIp(req), name: '授权码登录' };
    grant.isCurrent = () => clockCurrent() && AUTH_CODES.get(code) === grant && grant.issuedAt === issuedAt &&
      grant.exp === expiresAt && grant.role === role && grant.purpose === 'new-device' &&
      S.config?.pushRole !== 'replica' && !isReplica() &&
      require('./src/research/shortline-notice-scheduler').noticeAuthorityVersion() === authorityEpoch &&
      authCodeAccountBinding() === account && isEditorReq(req, tok) && clockCurrent();
    AUTH_CODES.set(code, grant);
    // 同时推到手机：人在电脑前操作时，手机上也能直接看到这 6 位数
    try {
      // Use the original private security lane, not ordinary message quotas or
      // their outstanding network response. Delivery and redemption share this
      // exact request's original five-minute deadline and account/issuer binding.
      pushVerifyCode(code, 5, undefined, '授权码登录', {
        expiresAt,
        isCurrent: () => currentAuthCode(code) === grant
      });
    } catch {}
    return json(res, { ok: true, code, role, expMin: 5 });
  }
  // 本人新设备须通过绑定私密通道验证，单独持有授权码不能登录
  if (p === '/api/auth/redeem' && req.method === 'POST') {
    let code = '', name = '', fp = '';
    try {
      const b = JSON.parse(body || '{}');
      code = typeof b.code === 'string' && /^\d{6}$/.test(b.code) ? b.code : '';
      name = (b.name || '').trim(); fp = String(b.fp || '').slice(0, 40);
    } catch {}
    res.setHeader('Cache-Control', 'no-store');
    _sweepCodes();
    const _w3 = authThrottle(req, p);
    if (_w3) return json(res, { ok: false, error: `尝试次数过多，本 IP 已临时锁定，请 ${_w3} 秒后再试` });
    const hit = currentAuthCode(code);
    // ⛔ 2026-10-06 修：原话只给了一条路「在已登录的设备上重新生成一个」——
    //    可如果这台正是唯一设备、而用户恰恰是登不上才用授权码，这条路就不存在，
    //    提示到此为止等于把人晾死。补上不依赖"已有登录设备"的自救通道（绑定手机号收验证码）。
    if (!hit) { authFail(req, p); return json(res, { ok: false, error: '授权码不存在、已失效或已过期（5 分钟）；请在任意一台已登录的设备上重新生成一个，或用绑定的找回标识经私密飞书验证身份' }); }
    authOk(req, p);
    // ⛔ 2026-10-06 补（本轮角度：错误分支里的资源与状态回滚）：
    //    原来是「先烧码、后签发令牌」。签发这一步要写设备台账、要签名，
    //    一旦抛异常，码已经被删掉而令牌一个也没签出来 —— 用户手里那 6 位数当场作废，
    //    设备上什么都没拿到，接口连个回包都没有（异常直接冒到外层，表现为点了兑换页面卡住）。
    //    而生成一次授权码要往手机推一条私密消息、有效期只有 5 分钟，白烧一次就得再来一轮。
    //    现在改成「先签发、确认真拿到了再烧码」：签发失败就把码原样还回去，可以立刻重试。
    if (hit.role !== 'edit' || !validOwnerFingerprint(authInput.fp)) return json(res,{ok:false,error:'请核对本人设备标识'});
    if (!confirmDevice(req, res, body, hit.role, fp)) return;
    if (currentAuthCode(code) !== hit)
      return json(res, { ok: false, error: '本次设备确认期间授权码或签发身份已失效，请重新生成' });
    let _dt = '', _tk = '';
    try {
      _dt = issueDevice({ name: (name || '授权码登录').slice(0, 40), ip: clientIp(req), fp }, hit.role);
      _tk = issueToken(hit.role, _dt);
    } catch (e) {
      console.error('[auth/redeem] 签发设备令牌失败:', (e && e.message) || e);
      return json(res, { ok: false, error: '兑换失败：' + ((e && e.message) || '签发设备令牌出错') + '。这个授权码没有被消耗，可以再试一次' });
    }
    if (!_dt || !_tk) return json(res, { ok: false, error: '兑换失败：没能签出登录令牌。这个授权码没有被消耗，可以再试一次' });
    AUTH_CODES.delete(code);   // 用后即焚：确认真的签出来了才烧
    return json(res, { ok: true, role: hit.role, deviceToken: _dt, token: _tk });
  }
  if (['/api/holdings','/api/holdings/ops','/api/holdings/restore'].includes(p)) {
    res.setHeader('Cache-Control','private, no-store');
    const allowed=p.endsWith('/ops')?['GET']:p.endsWith('/restore')?['POST']:['GET','POST'];
    if(!allowed.includes(req.method)){
      res.setHeader('Allow',allowed.join(', '));
      res.writeHead(405,{'Content-Type':'application/json; charset=utf-8'});
      return res.end(JSON.stringify({ok:false,error:'不支持的资产簿操作'}));
    }
  }
  if (p === '/api/holdings' && req.method === 'GET') {
    const tok = req.__tok || (u.searchParams && u.searchParams.get('token')) || '';
    if (!isEditorReq(req,tok))
      return json(res, { ok: false, error: '持仓仅可由所有者查看', hidden: true });
    const reply=require('./src/server/research-read-reply').createResearchReadReply(res,()=>isEditorReq(req,tok));
    const views=u.searchParams.getAll('view');
    if(views.length>1 || views.length===1 && views[0]!=='declared')
      return reply(400,{ok:false,error:'资产簿视图无效'});
    const version=HD.declarationRevision();
    return reply(200,{ok:true,...HD.pendingDeclaration(),declarationRevision:version});
  }
  if (p === '/api/holdings' && req.method === 'POST') {
    let b;
    try { b = JSON.parse(body || '{}'); } catch {}
    const tok = b?.token || (u.searchParams && u.searchParams.get('token')) || '';
    if (!requireEditor(res, tok, req)) return; // 持仓写入再次检查本人权限
    const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
    if (!record(b) || (Object.hasOwn(b, 'action') && typeof b.action !== 'string'))
      return json(res, { ok: false, error: '持仓操作格式错误' });
    const act = (b.action ?? 'add').trim();
    // 行内静音用 muted，新增、锁仓和编辑表单用 mute。不能把缺字段或字符串 "false" 当作开启。
    const switches = ['mute', 'muted', 'locked', 'lock'];
    const invalidSwitch = () => json(res, { ok: false, error: '持仓静音或锁仓字段错误，请按操作传入布尔值' });
    if (act === 'mute' || act === 'setlocked') {
      const field = act === 'mute' ? 'muted' : 'locked';
      if (typeof b[field] !== 'boolean' || switches.some(k => k !== field && Object.hasOwn(b, k)) ||
          Object.hasOwn(b, 'item') || Object.hasOwn(b, 'data')) return invalidSwitch();
    } else if (act === 'add' || act === 'lock' || act === 'update') {
      const edit = act === 'update';
      const draft = edit ? b.data : Object.hasOwn(b, 'item') ? b.item : b;
      if (!record(draft) || Object.hasOwn(b, edit ? 'item' : 'data') ||
          (draft !== b && switches.some(k => Object.hasOwn(b, k))) ||
          Object.hasOwn(draft, 'muted') || Object.hasOwn(draft, 'lock') ||
          ['mute', 'locked'].some(k => Object.hasOwn(draft, k) && typeof draft[k] !== 'boolean') ||
          (act === 'lock' && draft.locked === false)) return invalidSwitch();
    }
    if(Object.hasOwn(b,'expectedDeclaration')&&b.expectedDeclaration!==HD.declarationRevision())
      return json(res,{ok:false,code:'DECLARATION_CHANGED',error:'申报资产簿已变化，请重新读取后再操作'});
    try {
      if(isReplica()&&!personalLocal())return json(res,{ok:false,error:'此副本只读'});
      if(!b.expectedDeclaration)return json(res,{ok:false,error:'请先读取最新的本人记录'});
      const fin=r=>{if(r?.ok){r.declarationRevision=HD.declarationRevision();kick();}return json(res,r);};
      if (act === 'add') { fin(HD.add(b.item || b)); return; }
      if (act === 'update') { fin(HD.update(String(b.code || ''), b.data || {})); return; }
      if (act === 'capital') { fin(HD.setCapital(b.capital)); return; }
      if (act === 'cfg') { fin(HD.setThresholds(b.cfg || {})); return; }
      if (act === 'setlocked') { fin(HD.setLocked(String(b.code || ''), b.locked)); return; }
      // 🔇 暂停推送 / 🔔 恢复推送（单只票静音：面板照常看，手机不再提醒）
      if (act === 'mute') { fin(HD.setMute(String(b.code || ''), b.muted)); return; }
      if (act === 'tags') { fin(HD.setTags(String(b.code || ''), b.tags)); return; }
      if (act === 'remove') {
        // 删除必须"秒回"：不等行情重算，先把结果回给前端；重算放到后台，算完由 SSE 推给面板
        fin(HD.remove(String(b.code || '')));   // 后台重算 + 实时推送，用户侧感觉不到等待
        return;
      }
      return json(res, { ok: false, error: '未知操作: ' + act });
    } catch (e) { return json(res, { ok: false, error: (e && e.message) || '操作失败' }); }
  }
  // 持仓变更记录 / 快照 / 一键还原（2026-09-30 新增，HOUTAI_AUDIT_V1）
  // 背景：用户两次发现「持仓又没有了」，而系统对持仓的增删改从来没有留过痕，
  // 事后连「那条数据到底存在于这个世界上过吗」都无法回答。这里把审计流水和备份快照暴露出来，
  // 并且在面板上一键还原 —— 数据再丢也能自己救回来，不用翻 git、不用重录。
  if (p === '/api/holdings/ops' && req.method === 'GET') {
    const tok = (u.searchParams && u.searchParams.get('token')) || '';
    if (!requireEditor(res, tok, req)) return;
    const reply=require('./src/server/research-read-reply').createResearchReadReply(res,()=>isEditorReq(req,tok));
    const limits=u.searchParams.getAll('n');
    if(limits.length>1 || limits.length===1 && (!/^[1-9]\d{0,2}$/.test(limits[0]) || Number(limits[0])>500))
      return reply(400,{ok:false,error:'变更记录条数无效'});
    try {
      return reply(200, {ok:true,ops:HD.ops(Number(limits[0]||30)),snapshots:HD.snapshots(),
        count:(HD.raw.items||[]).length,declarationRevision:HD.declarationRevision()});
    } catch { return reply(200, {ok:false,error:'读取变更记录失败'}); }
  }
  if (p === '/api/holdings/restore' && req.method === 'POST') {
    let draft;
    try { draft = JSON.parse(body || '{}'); } catch {}
    if (!requireEditor(res, draft?.token || '', req)) return;
    const reply=require('./src/server/research-read-reply').createResearchReadReply(res,()=>isEditorReq(req,draft?.token||''));
    if (typeof draft?.file!=='string'||!draft.file)
      return reply(400,{ok:false,error:'未指定备份文件'});
    // The confirmation belongs to the book shown when history was opened.
    if(draft.expectedDeclaration!==HD.declarationRevision())
      return reply(409,{ok:false,code:'DECLARATION_CHANGED',error:'申报资产簿已变化，请刷新后重新确认恢复'});
    if(isReplica()&&!personalLocal())return reply(403,{ok:false,error:'此副本只读'});
    const r = HD.restore(draft.file);
    if(r.ok) r.declarationRevision=HD.declarationRevision();
    if (r && r.ok) kick();
    return reply(200, r);
  }
  if (p === '/api/fast-stock-moves/watch') {
    res.setHeader('Cache-Control', 'no-store');
    const reply=(status,data)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(data));
    };
    if (!requireEditor(res,req.__tok,req,reply)) return;
    bindReadRole(req.__tok,owner);
    if (!['GET','POST'].includes(req.method)) {
      res.setHeader('Allow','GET, POST');
      return reply(405,{ok:false,error:'请求方法无效'});
    }
    try {
      if (req.method === 'GET') return json(res, { ok:true, items:fastStockWatch.read(), limit:MAX_WATCH });
      if (isReplica()&&!personalLocal()) return reply(403,{ok:false,error:'仅本人本机可修改自选'});
      const input = JSON.parse(body || '{}');
      if (!isWatchCode(input?.code) || typeof input.enabled !== 'boolean')
        return json(res, { ok:false, error:'请选择有效的 A 股代码与关注状态' });
      const code = input.code;
      const name=require('./src/server/personal-daily-store').security(code)?.name;
      if(input.enabled&&!name)return reply(422,{ok:false,error:'未核实的证券代码'});
      const items=fastStockWatch.set(code,input.enabled,name,input.condition);
      sseSendEdit('watch',{changed:true});
      return json(res,{ok:true,items,limit:MAX_WATCH});
    } catch (error) {
      return json(res, { ok:false, error:error.message==='watch capacity' ? '自选监控最多 '+MAX_WATCH+' 只' : '自选监控暂不可用' });
    }
  }
  if(p.startsWith('/api/')||p.startsWith('/srcpkg/')){
    res.writeHead(404,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    return res.end(JSON.stringify({ok:false,error:'此功能未开放'}));
  }
  // FAYO owns every current product entry; former documents are recovery-only.
  const fayoEntries = new Set(['/', '/m', '/index.html', '/mobile.html', '/picks.html', '/auction-picks.html', '/research.html', '/model-library.html', '/v6-studio.html', '/v6-matches.html', '/v6-research.html', '/v6-validation.html', '/v6-paper.html', '/v6-market-radar.html', '/reference-dashboard.html', '/nova/']);
  if (fayoEntries.has(p)) p = '/nova/tianshu.html';
  // In-place upgrades can leave removed public files on disk. Historical reports are API-only.
  if (/^\/nova\/data\/(?:close-review-\d{8}|tactics)\.js$/.test(p)) {
    res.writeHead(404,{'Cache-Control':'no-store'});return res.end();
  }
  const full = path.join(__dirname, 'public', path.normalize(p).replace(/^([.][.][\\/])+/, ''));
  const publicRoot=path.resolve(__dirname,'public');
  if (full!==publicRoot && !full.startsWith(publicRoot+path.sep)) { res.writeHead(403); return res.end(); }
  const relative = path.relative(publicRoot,full).split(path.sep).join('/').toLowerCase();
  if (relative.startsWith('legacy/') || relative === 'assets/app.js' || relative === 'nova/muse-wiring-preview.html' ||
      relative.endsWith('.html') && !relative.startsWith('nova/')) {
    res.writeHead(404,{'Cache-Control':'no-store'});
    return res.end();
  }
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not Found'); }
    const ext = path.extname(full);
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
    // HTML、JS、CSS 与 Service Worker 每次重新获取：保证前端修复（角色自动识别 / 精选池缩小 / 持仓显示 / SW 版本）即时生效，不被浏览器旧缓存挡住。
    // sw.js 原随其它 .js 走 else 分支 max-age=300，发布新版本后 SW 脚本更新最多延迟 5 分钟（微信 WebView / PWA standalone 尤甚）；现与 HTML 同列 no-store（H1，保活链路·刷新与本地存活专项）。
    if (ext === '.html' || ext === '.js' || ext === '.mjs' || ext === '.css' || p === '/' || p === '/sw.js') {
      headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
      headers['Pragma'] = 'no-cache';
      headers['Expires'] = '0';
    } else {
      headers['Cache-Control'] = 'public, max-age=300';
    }
    res.writeHead(200, headers);
    res.end(data);
  });
}
