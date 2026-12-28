// 引入统一涨停口径；analysis.js 是纯函数模块、自身无任何 require，不会形成循环依赖
const A = require('./analysis');
const {holdingEvidence,asHoldingsAct}=require('./src/strategy/holding-signal-evidence');
const {quoteSnapshotFields,quoteUseEligibility,fundsObservationView}=require('./src/core/quote-observation-view');

// The declaration cost is a raw per-share amount. Reject explicit adjusted
// inputs and contradictory aliases, including when the full-market cache is used.
function declaredPriceBasis(row) {
  try {
    require('./src/core/historical-execution-price-basis').assertUnadjustedExecutionPriceBasis(row);
    return true;
  } catch { return false; }
}

// 取某只票的利空标题（与 goodTitles 对称，用于综合判断）
function badTitlesJoin(news, code) {
  if (!news || !news.badAll) return '';
  const out = [];
  for (const b of news.badAll) {
    if (b && Array.isArray(b.codes) && b.codes.includes(code) && b.title) out.push(String(b.title));
    if (out.length >= 2) break;
  }
  return out.join('｜');
}
// ---------------- 我的持仓：盯盘 · 风控 · 加减仓触发 ----------------
// 以「工厂函数」形式被 server.js 装载：依赖由主服务注入，避免循环 require。
// 存储 holdings.json = {capital, items:[{code,name,cost,shares,note,tags[],locked,addedAt}], stopPct, reducePct, takePct, maxPosPct}
// 权限由服务端校验。持仓仅供本人使用，受控副本限于同步协议。
// 门槛语义遵循全局约定：一律「超过」才触发（>），等于不算。
// 标签/锁仓：每个持仓可挂多个标签（长线/波段/打板…自定义）；locked=true 表示锁仓，
//           锁仓期间不自动建议卖出（减仓/止损/清仓降级为只提示），避免短线噪音打乱长线计划。
module.exports = function createHoldings(dep) {
  // privReady：私密通道（只有本人的机器人）是否已配置。2026-10-05 用户要求：
  //   仅核验本人绑定后才允许携带成本、金额和股数。未就绪时只生成脱敏内容，禁止外发。
  const { fs, path, dir, S, em, sseSend, sseSendEdit, pushAll, privReady, isReplica, nowDate, dataWindow, newsContext } = dep;
  const DECLARED_RECORD = Object.freeze({recordKind:'legacy-declared-estimate',userConfirmed:false,brokerVerified:false,
    pnlBasis:'declared-aggregate-cost-and-quantity-without-confirmed-fees',holdingPeriodKnown:false,canTrade:false});
  function readConfirmedPositionContext() {
    if(typeof dep.confirmedPositionContext!=='function')return {status:'not-configured',positions:[]};
    try {
      const value=dep.confirmedPositionContext();
      if(value?.status==='available'&&Array.isArray(value.positions)&&value.positions.every(p=>
        p&&typeof p.positionId==='string'&&/^[a-f0-9]{64}$/.test(p.positionId)&&
        /^\d{6}$/.test(p.symbol||p.code||'')&&(p.symbol==null||p.code==null||p.symbol===p.code)&&
        p.userConfirmed===true&&Number.isSafeInteger(p.quantity)&&p.quantity>=0))return value;
    } catch {}
    // A broken authoritative journal must not silently put the legacy route
    // back in charge of alerts for a possibly confirmed position.
    return {status:'unknown',positions:[]};
  }
  function notificationContext(code,context) {
    const positions=context.positions.filter(p=>(p.symbol||p.code)===code&&p.quantity>0),managed=positions.length>0;
    return {confirmedPositionContextStatus:context.status,confirmedPositionIds:positions.map(p=>p.positionId),
      notificationOwner:managed?'confirmed-participation-monitor':context.status==='unknown'?'unverified':'legacy-declared-estimate',
      legacyNotificationSuppressed:managed||context.status==='unknown'};
  }
  const declaredAct=a=>({...a,...DECLARED_RECORD,text:'申报估算：'+String(a.text||''),
    why:'按手工申报成本和数量核对，未确认本期成交及实际费用；'+String(a.why||'')});
  function declaredVerdict(code,result,context) {
    return {...result,...DECLARED_RECORD,...notificationContext(code,context),acts:result.acts.map(declaredAct)};
  }
  // Reuse the server's current journal projection. Legacy headline caches are
  // not evidence: an out-of-band correction must take effect without a poll.
  const readNewsContext = () => {
    try {
      const news = typeof newsContext === 'function' ? newsContext() : null;
      if (news && Array.isArray(news.goodAll) && Array.isArray(news.badAll) &&
          typeof news.goodCodes?.has === 'function' && typeof news.badCodes?.has === 'function' &&
          ['available','unknown'].includes(news.evidenceStatus)) {
        if (news.evidenceStatus!=='available'||typeof dep.unresolvedHoldingNews!=='function') return news;
        const unresolved=dep.unresolvedHoldingNews(news);
        if(unresolved)return {...news,unresolved};
      }
    } catch {}
    return {evidenceStatus:'unknown',goodAll:[],badAll:[],goodCodes:new Set(),badCodes:new Set()};
  };
  const newsStatusFor=(news,code)=>news.unresolved?.has(code)?'unknown':news.evidenceStatus;
  // Cache only the versions relevant to this security. Never serialize the
  // event identities or invalidate unrelated positions on every provider poll.
  function newsKey(news,code){
    return JSON.stringify([newsStatusFor(news,code),news.badCodes.has(code),news.goodCodes.has(code),
      ...[...news.badAll,...news.goodAll].filter(row=>row?.codes?.includes(code))
        .map(row=>[row.type,row.id,row.newsEvidence?.eventHash])]);
  }
  // ⛔ 可注入时钟（默认真实 Date）：watch() 用 getDay() 判「周末跳过止盈/回撤提醒」，
  //    单测若不注入就被"今天星期几"绑架（周六周日恒红、工作日恒绿）—— MEMORY §9 mute 漂红根因。
  //    生产不传 nowDate → 回落真实 Date，行为零变化。
  const _nowDate = typeof nowDate === 'function' ? nowDate : () => new Date();
  // la 轮：数据窗口闸（默认放行=不注入时行为零变化）。生产由 server.js 传 isDataWindow（9:15–15:40）：
  // watch() 的自动风控推送只在窗口内发，盘外只刷面板不打扰（凌晨价格是死的，告警零增量信息）。
  const _inDataWindow = typeof dataWindow === 'function' ? dataWindow : () => true;
  const _priv = () => { try { return typeof privReady === 'function' ? !!privReady() : false; } catch { return false; } };
  const HOLD_FILE = path.join(dir, 'holdings.json');
  const DEFAULTS = { capital: 0, items: [], stopPct: -8, reducePct: -4, takePct: 15, maxPosPct: 90 };
  // 常用标签：面板直接点击即可；也支持自定义输入
  const PRESET_TAGS = ['长线', '波段', '打板', '自选', '核心', '观察'];
  let HOLD = { ...DEFAULTS };
  try {
    const txt = fs.readFileSync(HOLD_FILE, 'utf8');
    try {
      const h = JSON.parse(txt);
      if (h && Array.isArray(h.items)) HOLD = Object.assign(HOLD, h);
    } catch (e) {
      // 半截持仓文件绝不能当成"没有持仓" —— 那正是用户两次遇到的「持仓又没有了」。
      // 留档坏文件，保持内存里的空结构，等面板/运维来恢复。
      try {
        const bad = HOLD_FILE + '.corrupt-' + Date.now();
        fs.renameSync(HOLD_FILE, bad);
        console.error(`[holdings] ⚠️ 持仓文件解析失败，已留档 ${bad}`);
      } catch {}
    }
  } catch {}
  let _cache = { t: 0, data: null };
  // ── 风控去重状态落盘（la 轮 2026-10-27）────────────────────────────────
  // 事故：watch() 的 30 分钟去重 pushed Map 与 oncePushed Set 原是纯内存 —— 线上托管容器
  // 每次回收/发布重启都清零，冷启动 25 秒后 watch 首跑必把还活着的风险条件原样再推一遍。
  // 10-23 晚 20:15–23:35 每 2~3 分钟一条「持仓风控警报」（pushlog 实证 40+ 条）就是
  // 「容器反复回收 × 内存去重清零」的放大结果；与 push_idem 轮修掉的 11 个「每日一条」
  // 内存闭锁是同一类病，这里是漏网的一只。现在跨重启持久化（只存 type:code→ts 与 once 键，
  // 不含成本/金额/股数，无脱敏红线）。
  const HOLD_PUSH_FILE = path.join(dir, '.holdings_push.json');
  const PUSH_STATE_TTL = 7 * 86400 * 1000;   // 过期条目自动清，防多年累积
  const _pushState = (() => {
    try {
      const o = JSON.parse(fs.readFileSync(HOLD_PUSH_FILE, 'utf8'));
      const now = Date.now();
      const rep = {};
      if (o && o.rep && typeof o.rep === 'object') {
        for (const k of Object.keys(o.rep)) {
          const t = Number(o.rep[k]) || 0;
          if (t && now - t < PUSH_STATE_TTL) rep[k] = t;   // 载入即剪枝：过期键不进内存
        }
      }
      const once = (o && Array.isArray(o.once)) ? o.once.filter(k => typeof k === 'string').slice(0, 500) : [];
      return { rep, once };
    } catch (e) {
      if (e && e.code === 'ENOENT') {
        // An optional first-use file is not a damaged holdings ledger. Creating
        // an empty file here would not recover any missing delivery history.
        if ((HOLD.items || []).length) {
          console.warn('[holdings] 风控去重记录缺失，无法确认既往提醒；当前风险照常核验，首次可能重推，请保留后续生成的状态文件');
        } else {
          console.info('[holdings] 风控去重记录尚未建立（当前未加载到持仓）；首次风险核验会按原规则保存，不预置发送历史');
        }
        return { rep: {}, once: [] };
      }
      // ⛔ hi 轮教训：初始化期失败不许空 catch 静默吞 —— 按空表启动但必须留日志
      console.error('[holdings] 风控去重状态载入失败（按空表启动，可能重启后重推一次）:', e && e.message);
      return { rep: {}, once: [] };
    }
  })();
  const savePushState = () => {
    // ⛔ 单一事实源是内存里的 pushed / oncePushed 两张表（watch 只改它们），
    //    落盘前必须整体回写 —— 只写初始化时的 _pushState.rep 会永远存出空表（首轮实测踩中）。
    //    savePushState 只在 watch 初始化完成后被调用，此处引用后声明的 const 无 TDZ 风险。
    const now = Date.now();
    const next = {rep:{}, once:[...oncePushed].slice(-500)};
    for (const [k, v] of pushed) { if (now - (v || 0) < PUSH_STATE_TTL) next.rep[k] = v; }
    const tmp = HOLD_PUSH_FILE + '.tmp';
    try {
      require('./src/server/settings-paths').writePrivateSettings(HOLD_PUSH_FILE, JSON.stringify(next), {io:fs, temporary:tmp});
      Object.assign(_pushState, next);
      return true;
    } catch {
      console.error('[holdings] 风控去重记录保存失败，本轮提醒未发送，保留原记录后重试');
      return false;
    }
  };
  // 原子写：先写 .tmp 再 rename，进程被 kill 时不会留下半截 JSON
  let committedHold = JSON.stringify(HOLD);
  const saveHold = () => {
    const tmp = HOLD_FILE + '.tmp';
    try {
      const next = JSON.stringify(HOLD);
      require('./src/server/settings-paths').writePrivateSettings(HOLD_FILE, next, {io:fs, temporary:tmp});
      committedHold = next;
    } catch (error) {
      Object.assign(HOLD, JSON.parse(committedHold));
      bust();
      throw new Error('持仓保存失败，请核对存储权限与可用空间', { cause: error });
    }
  };
  // ── 持仓写操作审计 + 自动快照（HOUTAI_AUDIT_V1，2026-09-30 新增）────────────
  // 事故背景：用户两次发现「持仓又没有了」，而 remove / removeMany / clear 这三条写路径
  // 以前是直接改写 items 然后 saveHold —— 既不记「删之前是哪几只」，也不留任何旧文件，
  // 事后只能干瞪眼。典型的静默失败：数据没了，系统里却找不到半个字的痕迹。
  // 现在两条硬保障：
  //   ① 所有写操作登记审计流水 .holdings_ops.json（含增删前后的票清单，最多 500 条）；
  //   ② 只要持仓【条数变少】或【被清空】，额外在 .holdings_bak/ 落一份完整快照（留最近 12 份），
  //      面板「持仓 → 变更记录」可一键还原，不用再去翻 git。
  const HOLD_BAK_DIR = path.join(dir, '.holdings_bak');
  const OPS_FILE = path.join(dir, '.holdings_ops.json');
  function readOps() {
    try {
      const list = JSON.parse(fs.readFileSync(OPS_FILE, 'utf8'));
      if (!Array.isArray(list)) throw Error();
      return list;
    } catch (err) {
      if (err.code === 'ENOENT') return [];
      throw Error('持仓历史读取失败，原记录保留');
    }
  }
  function writeOps(list) {
    require('./src/server/settings-paths').writePrivateSettings(OPS_FILE, JSON.stringify(list.slice(-500)),
      {io:fs, temporary:OPS_FILE + '.tmp'});
  }
  const _brief = items => (items || []).map(x => `${(x && x.code) || ''}${(x && x.name) ? '·' + x.name : ''}`).slice(0, 80);
  // ⛔⛔ 2026-10-06 修（本轮角度：错误分支里的资源与状态回滚 —— 而这里坏的是**回滚凭据本身**）：
  //    快照原来是 `JSON.stringify(HOLD)`，而 commit() 一律在【HOLD.items 已被改掉之后】才被调用，
  //    于是落下来的是**删完 / 清完**的那一份：
  //      · 删一只票 → 快照里只剩剩下的那些，被删的那只根本不在里面；
  //      · 一键清空 → 快照是空列表，还原出来还是空的（实测复现：2 只删 1 只，快照里只剩 1 只）。
  //    这套机制存在的全部意义就是「用户两次发现持仓又没有了，能自己救回来」，
  //    结果还原出来的是一个已经删完的状态 —— 按钮能点、流程走通、数据一条都回不来，
  //    而且比没有快照更糟：它会让人以为"存过档了"，从而不再去找别的补救办法。
  //    现在显式传入要保存的那一份（调用方一律传 before）：快照必须是**操作之前**的持仓。
  function snapshot(reason, items) {
    if (!fs.existsSync(HOLD_BAK_DIR)) fs.mkdirSync(HOLD_BAK_DIR,{mode:0o700});
    if (!fs.lstatSync(HOLD_BAK_DIR).isDirectory()) throw Error('快照目录异常');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = 'holdings_' + stamp + '_' + reason + '_' + require('node:crypto').randomUUID() + '.json';
    const snap = {...HOLD, items};
    require('./src/server/settings-paths').writePrivateSettings(path.join(HOLD_BAK_DIR,file), JSON.stringify(snap), {io:fs});
    return file;
  }
  function pruneSnapshots(keep) {
    try {
      const files = fs.readdirSync(HOLD_BAK_DIR).filter(f => f !== keep && /^holdings_.*\.json$/.test(f)).sort();
      for (const old of files.slice(0,-11)) fs.unlinkSync(path.join(HOLD_BAK_DIR,old));
    } catch { /* Never undo a successful primary write due to retention cleanup. */ }
  }
  // act / before / after / extra {removedCodes, addedCodes}
  function commit(act, before, after, extra) {
    before = before || []; after = after || [];
    // Preserve the pre-change backup, then record the operation only after the
    // main file commits. A failed save must not publish a removal to replicas.
    const original = committedHold;
    let backup, list;
    try {
      list = readOps();
      if (after.length < before.length) backup = snapshot(act, before);
      saveHold();
    } catch (error) {
      Object.assign(HOLD, JSON.parse(committedHold));
      bust();
      if (backup) try { fs.unlinkSync(path.join(HOLD_BAK_DIR,backup)); } catch {}
      throw error;
    }
    bust();
    try {
      const rec = { t: Date.now(), act, beforeCount: before.length, afterCount: after.length,
        added: (extra && extra.addedCodes) || [], removed: (extra && extra.removedCodes) || [],
        beforeBrief: _brief(before), afterBrief: _brief(after) };
      // ⛔ 传 before：快照要留的是"动手之前"那份，传 HOLD.items 就等于留了个已经删完的
      if (extra?.code) rec.code = extra.code;
      if (after.length < before.length) rec.snapshot = backup || '';
      list.push(rec); writeOps(list);
    } catch (error) {
      // No acknowledgement or replica publication before both durable writes.
      Object.assign(HOLD, JSON.parse(original));
      try { saveHold(); }
      catch { throw Error('变更记录保存失败且持仓回滚失败，请重新读取资产簿，勿重复提交'); }
      if (backup) try { fs.unlinkSync(path.join(HOLD_BAK_DIR,backup)); } catch {}
      throw new Error('变更记录保存失败，持仓已回滚', {cause:error});
    }
    if (backup) pruneSnapshots(backup);
  }
  // 面板/接口用：谁删的、删了啥、能不能救回来
  function ops(n) { const l = readOps(); return l.slice(-Math.max(1, Math.min(500, n || 30))); }
  // 清空变更记录（2026-10-06 新增：治「总有测试持仓」）
  // 起因：守门测试直接打本机 8787 的真实服务建仓/删仓，测试数据写进真实 holdings.json，
  //   又经 syncUpstream 转发到线上 —— 线上 500 条审计流水**全部**是 999999/900001-900003/
  //   600519/000001/300750 这些测试码，用户自己的记录被挤得一条不剩，
  //   面板「持仓 → 变更记录」一打开满屏测试票，看着就像"持仓里有测试数据"。
  //   测试末尾只能删持仓、清不掉流水，所以必须给一条显式清理通道。
  // ⛔ 只清流水与快照，**绝不动 items**（清持仓另有 clear/remove，语义不能混）。
  function purgeOps() {
    const n = readOps().length;
    writeOps([]);
    let snaps = 0;
    try {
      const files = fs.readdirSync(HOLD_BAK_DIR).filter(f => /^holdings_.*\.json$/.test(f));
      for (const f of files) { try { fs.unlinkSync(path.join(HOLD_BAK_DIR, f)); snaps++; } catch {} }
    } catch {}
    bust();
    return { ok: true, cleared: n, snapshots: snaps, msg: `已清空 ${n} 条变更记录与 ${snaps} 份快照（持仓本身未动）` };
  }
  function snapshots() {
    try {
      const files = fs.readdirSync(HOLD_BAK_DIR).filter(f => /^holdings_.*\.json$/.test(f)).sort();
      return files.slice(-12).map(f => {
        let it = [];
        try { it = (JSON.parse(fs.readFileSync(path.join(HOLD_BAK_DIR, f), 'utf8')).items) || []; } catch {}
        return { file: f, at: fs.statSync(path.join(HOLD_BAK_DIR,f)).mtimeMs, count: it.length, brief: _brief(it).slice(0, 12) };
      }).reverse();
    } catch { return []; }
  }
  function restore(file) {
    if (typeof file !== 'string' || !/^holdings_[A-Za-z0-9_-]+\.json$/.test(file))
      return {ok:false,error:'快照编号无效'};
    const fp = path.join(HOLD_BAK_DIR,file);
    try {
      if (!fs.lstatSync(HOLD_BAK_DIR).isDirectory() || !fs.lstatSync(fp).isFile()) throw Error('快照不可用');
      const h = JSON.parse(fs.readFileSync(fp, 'utf8'));
      if (!Array.isArray(h?.items) || !h.items.every(x=>typeof x?.code==='string' && /^\d{6}$/.test(x.code) &&
          Number.isFinite(x.cost) && x.cost>0 && Number.isFinite(x.shares) && x.shares>=0) ||
          new Set(h.items.map(x=>x.code)).size!==h.items.length)
        return { ok: false, error: '备份内容不是有效持仓' };
      const before = HOLD.items.slice();
      HOLD.items = h.items;
      commit('restore', before, HOLD.items, {});
      return { ok: true, count: h.items.length, msg: `已从备份恢复 ${h.items.length} 条持仓` };
    } catch (e) { return { ok: false, error: '读取备份失败: ' + ((e && e.message) || e) }; }
  }
  // 任何写操作后必须让汇总缓存失效，否则面板20秒内看到的还是旧数据
  // ⛔ 必须同时 bump _gen：只清 _cache 挡不住「删除前启动的慢重算跑完又把旧数据写回缓存」
  const bust = () => { _cache = { t: 0, data: null }; _gen = (_gen || 0) + 1; };

  // ---------- 基础读写 ----------
  const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
  // ---------- 标签：支持 "长线,波段" 字符串或数组，去重去空、限量 ----------
  function normTags(v) {
    const arr = Array.isArray(v) ? v : String(v || '').split(/[,，、\s]+/);
    const out = [];
    for (const t of arr) {
      const s = String(t || '').trim().slice(0, 6);
      if (s && !out.includes(s) && out.length < 6) out.push(s);
    }
    return out;
  }
  function declarationNumber(value) {
    const n = typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : value;
    return Number.isFinite(n) ? n : NaN;
  }
  function addItem(o) {
    const _beforeAdd = HOLD.items.slice();
    const code = String(o.code || '').trim();
    if (!/^\d{6}$/.test(code)) return { ok: false, error: '股票代码须为6位数字' };
    const cost = declarationNumber(o.cost), shares = declarationNumber(o.shares);
    if (!(Number(cost.toFixed(4)) > 0) || !Number.isFinite(cost*shares)) return { ok: false, error: '成本价须大于0' };
    if (!Number.isSafeInteger(shares) || shares <= 0) return { ok: false, error: '持仓股数须大于0' };
    const name = String(o.name || '').trim() || (S.stocks.find(s => s.code === code) || {}).name || code;
    const tags = normTags(o.tags);
    const locked = !!o.locked;
    const mute = !!o.mute;          // 暂停推送：只停手机提醒，面板照常看
    const hit = HOLD.items.find(x => x.code === code);
    if (hit) { // 已存在按加仓处理：加权平均成本
      const oldCost = num(hit.cost) * num(hit.shares);
      if (!Number.isSafeInteger(num(hit.shares)+shares) || !Number.isFinite(oldCost+cost*shares))
        return {ok:false,error:'加仓合计超出有效范围'};
      hit.shares = num(hit.shares) + shares;
      delete hit.costObservation;
      hit.cost = +((oldCost + cost * shares) / hit.shares).toFixed(4);
      if (o.note) hit.note = String(o.note).slice(0, 60);
      if (tags.length) hit.tags = normTags([...(hit.tags || []), ...tags]);
      // ⚠️ 加仓场景前端总是下发 locked/mute 布尔值（未勾选=false），直接覆盖会把
      //    用户之前设的锁仓/静音悄悄清掉。这里只允许「加」（false→true），不允许「减」；
      //    想解锁/恢复推送请走行内开关（setlocked/setmute）或「修改」流程（update 带明确意图）。
      if (locked) hit.locked = true;
      if (mute) hit.mute = true;
      // 只有当新名字不是「拿代码凑数的占位名」时才覆盖，别把已解析出的真实名称冲掉
      if (!(name === code && hit.name && hit.name !== code)) hit.name = name;
      hit.updatedAt = Date.now();
    } else {
      HOLD.items.push({ code, name, cost: +cost.toFixed(4), shares, note: String(o.note || '').slice(0, 60), tags, locked, mute, addedAt: Date.now() });
    }
    // 「用户到底加过没有」以前查不出 —— 现在增也留痕，配合删除流水可完整还原时间线
    commit('add', _beforeAdd, HOLD.items, { addedCodes: [code] });
    const tg = tags.length ? ` [${tags.join('/')}]` : '';
    const effL = hit ? hit.locked : locked, effM = hit ? hit.mute : mute;
    const ext = (effL ? '（已锁仓）' : '') + (effM ? '（🔇 已暂停推送）' : '');
    return { ok: true, msg: hit ? `${name} 已加仓，均价更新为 ${hit.cost}${tg}${ext}` : `${name} 已加入持仓盯盘${tg}${ext}` };
  }
  // 一键锁仓：只给「股票代码 + 仓位（股数）」即可锁定
  // 已存在 → 更新股数并置 locked=true；不存在 → 用当时现价建仓（浮盈从 0 起算）并锁定
  // ⛔ 2026-10-06 修：这是除 add 之外**唯一会往持仓里新增条目**的写路径，却走的是裸
  //    `saveHold(); bust();` —— 完全绕过 commit()，于是审计流水里**没有任何 add 记录**。
  //    后果：面板「持仓 → 变更记录」里凭空冒出一只票（线上实测 300750 反复出现），
  //    既查不到是谁加的、也查不到什么时候加的，用户删除它时流水只有 remove 没有 add，
  //    看起来就像「删不干净 / 不知道哪来的」。现在两条分支统一走 commit()。
  async function lockItem(o,expectedDeclaration) {
    const code = String(o.code || '').trim();
    if (!/^\d{6}$/.test(code)) return { ok: false, error: '股票代码须为6位数字' };
    const shares = declarationNumber(o.shares);
    if (!Number.isSafeInteger(shares) || shares <= 0) return { ok: false, error: '仓位（股数）须大于0' };
    const tags = normTags(o.tags);
    // Only a new declaration needs a quote. Re-read after I/O so a concurrent
    // addition retains its own cost and the operation history has the right scope.
    let snap;
    if (!HOLD.items.some(x => x.code === code)) {
      if (dep.isTradingTime?.() !== true) return {ok:false,error:'当前无法确认处于交易时段，请手动填写成本价。'};
      let rows;
      try { rows = await em.fetchBatchSnapshot([code]); } catch {}
      const matching = Array.isArray(rows) ? rows.filter(x => x?.code === code) : [];
      if (matching.length === 1) snap = matching[0];
    }
    if(expectedDeclaration!==undefined&&expectedDeclaration!==declarationRevision())
      return {ok:false,code:'DECLARATION_CHANGED',error:'申报资产簿已变化，请重新读取后再操作'};
    const before = HOLD.items.slice();
    const hit = HOLD.items.find(x => x.code === code);
    if (hit) {
      hit.shares = shares;
      hit.locked = true;
      if (o.mute != null) hit.mute = !!o.mute;
      if (tags.length) hit.tags = normTags([...(hit.tags || []), ...tags]);
      if (o.note) hit.note = String(o.note).slice(0, 60);
      hit.updatedAt = Date.now();
      commit('lock', before, HOLD.items, { code, addedCodes: [] });
      return { ok: true, msg: `🔒 ${hit.name}(${code}) 已锁仓 · ${shares} 股，期间不再自动给卖出建议` };
    }
    const observedAt = _nowDate().getTime();
    if (!snap || dep.isTradingTime?.() !== true || snap.priceBasis !== 'unadjusted' || !declaredPriceBasis(snap) || ['suspended','halted'].includes(snap.tradeStatus) ||
        !quoteUseEligibility(snap,observedAt).canTrade || +snap.price.toFixed(4) <= 0) {
      return { ok:false, error:'缺少该股唯一有效的未复权现价，请稍后重试或手动填写成本价。' };
    }
    const price = snap.price, nm = snap.name || '';
    const costObservation = {code, price, quoteSource:snap.quoteSource, quoteAt:snap.quoteAt,
      receivedAt:snap.receivedAt, priceBasis:snap.priceBasis, observedAt};
    HOLD.items.push({
      code, name: String(o.name || nm || code).slice(0, 20), costObservation, cost: +price.toFixed(4), shares,
      note: String(o.note || '').slice(0, 60), tags: tags.length ? tags : ['自选'], locked: true, mute: !!o.mute, addedAt: Date.now()
    });
    commit('lock', before, HOLD.items, { addedCodes: [code] });
    return { ok: true, msg: `🔒 ${nm || code}(${code}) 已按现价 ${price} 建仓并锁仓 · ${shares} 股` };
  }
  // ── 线上→本地 对账（2026-10-06：治「持仓总是删除不干净」）────────────────
  // 同步是单向的（本机副本 → 线上），线上改的东西本机永远看不见：
  //   手机上删掉一只票 → 线上删了，本机 holdings.json 原封不动 → 回到电脑面板票还在，
  //   于是「明明删了却还在」，反复出现。
  // 这里提供两个只补、不覆盖的入口，由 server.js 的回拉任务调用：
  //   ① applyRemoteRemoval —— 线上确实执行过 remove 的票，本机跟着删（记 remote-remove 流水）
  //   ② addRemoteItem      —— 线上有、本机没有的票，本机补一条（不覆盖本机已有的同名票）
  // 两者都只做"补齐"，绝不拿线上列表整体覆盖本机，本机未同步的新增票不会被冲掉。
  function applyRemoteRemoval(keepCodes, removedCodes) {
    const keep = new Set((keepCodes || []).map(c => String(c)));
    const before = HOLD.items.slice();
    const gone = before.filter(x => !keep.has(String(x.code)));
    if (!gone.length) return { removed: 0 };
    HOLD.items = before.filter(x => keep.has(String(x.code)));
    commit('remote-remove', before, HOLD.items, {
      removedCodes: (removedCodes && removedCodes.length ? removedCodes : gone.map(x => String(x.code)))
    });
    return { removed: gone.length, codes: gone.map(x => String(x.code)) };
  }
  // 线上有、本机没有 → 补进来（只增不覆盖，本机已有的 code 一律跳过）
  function addRemoteItem(it) {
    const code = String((it && it.code) || '').trim();
    if (!/^\d{6}$/.test(code)) return false;
    if (HOLD.items.some(x => String(x.code) === code)) return false;   // 本机已有：绝不覆盖
    const before = HOLD.items.slice();
    HOLD.items.push({
      code,
      name: String(it.name || code).slice(0, 20),
      cost: +num(it.cost).toFixed(4), shares: num(it.shares),
      note: String(it.note || '').slice(0, 60), tags: normTags(it.tags),
      locked: !!it.locked, mute: !!it.muted, addedAt: Date.now()
    });
    commit('remote-add', before, HOLD.items, { addedCodes: [code] });
    return true;
  }
  // 本机某只票最后一次「本地新增」的时间（没有 add 记录则返回 0）
  function lastAddAt(code) {
    let t = 0;
    try {
      for (const r of readOps()) {
        const ad = r && r.added;
        if (Array.isArray(ad) && ad.some(c => String(c) === String(code)) && (r.t || 0) > t) t = r.t || 0;
      }
    } catch {}
    return t;
  }
  // 本机某只票最后一次「本地删除」的时间（没有 remove 记录则返回 0）
  // ⛔ 2026-10-07 加：线上→本地对账原来只问「线上有没有这只票」，**不问本机是不是刚删过它**。
  //    于是本机删掉一只票、而这次删除没能同步到线上时（网络抖动 / 线上正好重启 /
  //    显式 _noSync），线上那份还在 → 下轮对账无条件补回来 → 用户看到的就是
  //    「删了又回来」，这正是 2026-10-06 想治的「持仓总是删除不干净」的另一半。
  function lastRemoveAt(code) {
    let t = 0;
    try {
      for (const r of readOps()) {
        const rm = r && r.removed;
        if (Array.isArray(rm) && rm.some(c => String(c) === String(code)) && (r.t || 0) > t) t = r.t || 0;
      }
    } catch {}
    return t;
  }
  function setLocked(code, on) {
    const it = HOLD.items.find(x => x.code === code);
    if (!it) return { ok: false, error: '未找到该持仓' };
    it.locked = !!on; it.updatedAt = Date.now();
    commit('setlocked', JSON.parse(committedHold).items, HOLD.items, {code});
    return { ok: true, msg: `${it.name} ${it.locked ? '🔒 已锁仓（不再自动建议卖出）' : '🔓 已解锁（恢复自动盯盘建议）'}` };
  }
  // 暂停推送（静音）：面板照样显示估值与建议，但不再往手机推任何提醒。
  // 与「锁仓」不同——锁仓是压制卖出类建议本身，静音只是不打扰，建议照算。
  function setMute(code, on) {
    const it = HOLD.items.find(x => x.code === code);
    if (!it) return { ok: false, error: '未找到该持仓' };
    it.mute = !!on; it.updatedAt = Date.now();
    commit('mute', JSON.parse(committedHold).items, HOLD.items, {code});
    // 静音期间清掉去重标记：解除后能重新提醒，不会"一直没动静"
    return { ok: true, muted: it.mute, msg: `${it.name} ${it.mute ? '🔇 已暂停推送（面板仍可查看，手机不再提醒）' : '🔔 已恢复推送'}` };
  }
  function setTags(code, tags) {
    const it = HOLD.items.find(x => x.code === code);
    if (!it) return { ok: false, error: '未找到该持仓' };
    it.tags = normTags(tags); it.updatedAt = Date.now();
    commit('tags', JSON.parse(committedHold).items, HOLD.items, {code});
    return { ok: true, msg: `${it.name} 标签已设为 ${it.tags.length ? it.tags.join('/') : '（无）'}` };
  }
  function updateItem(code, patch) {
    const it = HOLD.items.find(x => x.code === code);
    if (!it) return { ok: false, error: '未找到该持仓' };
    const cost = declarationNumber(patch.cost), shares = declarationNumber(patch.shares);
    if (patch.cost != null && !(Number(cost.toFixed(4)) > 0)) return { ok: false, error: '成本价须大于0' };
    if (patch.shares != null && (!Number.isSafeInteger(shares) || shares < 0)) return { ok: false, error: '股数须为非负整数' };
    if (!Number.isFinite((patch.cost==null ? it.cost : cost)*(patch.shares==null ? it.shares : shares)))
      return {ok:false,error:'持仓金额超出有效范围'};
    if (patch.name != null) it.name = String(patch.name).slice(0, 20);
    if (patch.cost != null && +cost.toFixed(4) !== it.cost) delete it.costObservation;
    if (patch.cost != null) it.cost = +cost.toFixed(4);
    if (patch.shares != null) it.shares = shares;
    if (patch.note != null) it.note = String(patch.note).slice(0, 60);
    if (patch.tags != null) it.tags = normTags(patch.tags);
    if (patch.locked != null) it.locked = !!patch.locked;
    if (patch.mute != null) it.mute = !!patch.mute;
    it.updatedAt = Date.now();
    commit('update', JSON.parse(committedHold).items, HOLD.items, {code});
    return { ok: true, msg: `${it.name} 已更新` };
  }
  function removeItem(code) {
    const n = HOLD.items.length;
    const before = HOLD.items.slice();
    HOLD.items = HOLD.items.filter(x => x.code !== code);
    if (HOLD.items.length === n) return { ok: false, error: '未找到该持仓' };
    commit('remove', before, HOLD.items, { removedCodes: [String(code)] });
    return { ok: true, msg: '已从持仓中移除' };
  }
  // 批量删除：一次勾掉好几条旧数据，不用一条一条点
  function removeMany(codes) {
    const set = new Set((codes || []).map(c => String(c || '').trim()).filter(Boolean));
    if (!set.size) return { ok: false, error: '没有选中任何持仓' };
    const n = HOLD.items.length;
    const before = HOLD.items.slice();
    HOLD.items = HOLD.items.filter(x => !set.has(String(x.code)));
    const removed = n - HOLD.items.length;
    if (removed > 0) commit('removeMany', before, HOLD.items, { removedCodes: before.filter(x => set.has(String(x.code))).map(x => String(x.code)) });
    return { ok: removed > 0, removed, msg: removed ? `已删除 ${removed} 条旧数据` : '没有匹配的持仓' };
  }
  // 清空全部持仓：总资金与风控参数保留（那是设置，不是"旧数据"）
  let _lastClearPushAt = 0;   // 清空提醒节流（见下方 2026-10-06 说明）
  function clearAll() {
    const n = HOLD.items.length;
    const before = HOLD.items.slice();
    HOLD.items = [];
    if (n > 0) {
      commit('clear', before, HOLD.items, { removedCodes: before.map(x => String(x.code)) });
      // 清空是最容易被误点、后果又最重的一步。留痕还不够，必须让本人立刻知道：
      // 万一不是他本人操作（别人拿了设备 / 误触），这条提醒就是唯一的止损时机。
      try {
        // ⛔ 2026-10-05 修：pushAll 的签名是 (text, force, opts)，原先把"明细正文"写在了第二参
        //    force 的位置 → 标题是 text、正文被当成 force=true 吃掉，手机只收到一行
        //    「═══ 🗑 持仓已清空 ═══」，被清掉了哪几只根本看不到 —— 这条推送等于废的。
        //    现在正文并入 text，force 显式置 true（清空是最重的操作，夜间静默也要送）。
        //    私密通道未核验时仅生成脱敏摘要，统一发送入口阻止外发。
        // ⛔ 2026-10-06 修（用户："不用总推持仓已清空"）—— 两条降噪规则：
        //    ① 副本实例一律不推。本机面板点清空会经 syncUpstream 转发到线上再执行一次，
        //       手机于是【一次操作收到两条】一模一样的通知（10/5 凌晨实测成对，相隔 2 秒）。
        //       线上那条才是权威，副本闭嘴即可。
        //    ② 30 分钟节流：误触连点 / 脚本循环反复清空时只提醒第一次。
        //       ⚠️ 只是不刷手机 —— commit 留痕照常，面板「变更记录」一条不少，照样能一键还原。
        const _repl = typeof isReplica === 'function' ? isReplica() : false;
        const _now = Date.now();
        if (_repl) {
          console.log('[holdings] 副本实例：清空提醒不外发（线上那条才是权威，避免一次操作来两份）');
        } else if (_now - _lastClearPushAt < 30 * 60 * 1000) {
          console.log('[holdings] 清空提醒 30 分钟内已发过，本次只留痕、不再刷手机');
        } else {
          _lastClearPushAt = _now;
          const priv = _priv();
          const lines = before.slice(0, 20).map(x => {
            const nm = `${(x && x.name) || ''}(${(x && x.code) || ''})`;
            return priv && num(x.cost) > 0 && num(x.shares) > 0
              ? `▪ ${nm} · 成本 ${num(x.cost)} × ${num(x.shares)} 股`
              : `▪ ${nm}`;
          }).join('\n');
          pushAll('═══ 🗑 持仓已清空 ═══\n' +
            `你的持仓里 ${n} 条已被清空：\n` + lines +
            `\n若不是你本人操作，到面板「持仓 → 变更记录」可一键还原（已自动留快照）。` +
            (priv ? '\n（本条只发你的私密机器人）' : ''),
            true, { private: true });
        }
      } catch {}
    }
    return { ok: true, removed: n, msg: n ? `已清空全部 ${n} 条持仓（总资金/风控参数保留）` : '持仓本来就是空的' };
  }
  function setCapital(v) {
    if (!Number.isFinite(v) || v < 0) return {ok:false,error:'请输入有效的非负总资金'};
    HOLD.capital = v; commit('capital', JSON.parse(committedHold).items, HOLD.items, {}); return { ok: true, msg: `总资金已设为 ${HOLD.capital}` }; }
  function setThresholds(o) {
    const fields=['capital','stopPct','reducePct','takePct','maxPosPct'];
    if (!o || typeof o !== 'object' || Array.isArray(o) || !fields.some(k=>Object.hasOwn(o,k)) ||
        fields.some(k=>Object.hasOwn(o,k)&&!Number.isFinite(o[k])) || o.capital<0 ||
        Math.abs(o.maxPosPct)>100) return {ok:false,error:'资金或风险参数无效，未保存'};
    if (o.capital != null) HOLD.capital = Math.max(0, num(o.capital));
    if (o.stopPct != null) HOLD.stopPct = -Math.abs(num(o.stopPct));     // 止损线存负数，便于直接比较
    if (o.reducePct != null) HOLD.reducePct = -Math.abs(num(o.reducePct)); // 减仓预警线存负数
    if (o.takePct != null) HOLD.takePct = Math.abs(num(o.takePct));
    if (o.maxPosPct != null) HOLD.maxPosPct = Math.min(100, Math.abs(num(o.maxPosPct)));
    commit('cfg', JSON.parse(committedHold).items, HOLD.items, {});
    return { ok: true, msg: '风控参数已更新' };
  }

  // ---------- 行情快照：东财优先，缺资金字段时用同花顺外盘/内盘兜底 ----------
  // The host owns persistence. Standalone adapters may only fill memory.
  async function klineOf(code) {
    try {
      if (dep.sharedDailyRows) return await dep.sharedDailyRows(code);
      const cur = S.klines.get(code);
      if (cur?.rows?.length) return cur.rows;
      const k = await em.fetchKline(code, 30);
      if (k?.rows?.length) { S.klines.set(code, k); return k.rows; }
    } catch {}
    return [];
  }
  // One bounded rendezvous with the existing focus producer. A private-only
  // symbol is never handed to a public strategy, chart, radar or watch list.
  // Keep the 30 s risk evaluation schedule separate from price acquisition.
  let focusBatch=null,holdingCursor=0;
  const activeOwner=()=>typeof isReplica==='function'&&isReplica()===false&&
    typeof dep.isContinuousTrading==='function'&&dep.isContinuousTrading()===true;
  function reserveFocus(occupied,seats) {
    if(!activeOwner()||seats<=0)return [];
    const {isWatchCode}=require('./src/core/fast-stock-watch');
    const free=[...new Set((HOLD.items||[]).map(h=>h.code).filter(c=>isWatchCode(c)&&!occupied.has(c)))].sort();
    if(free.length<=seats){holdingCursor=0;return free;}
    const at=holdingCursor%free.length;
    holdingCursor=(at+seats)%free.length;
    return [...free.slice(at),...free.slice(0,at)].slice(0,seats);
  }
  const validTick=row=>Number.isSafeInteger(row?.quoteAt)?row.quoteAt:0;
  async function collectFocus(publicCodes,extra,load) {
    if(!activeOwner()||!HOLD.items?.length)return load(publicCodes,[]);
    const owned=new Set(HOLD.items.map(h=>h.code));
    const publicSet=new Set(publicCodes);
    const hidden=extra.filter(c=>owned.has(c)&&!publicSet.has(c));
    const requested=[...publicCodes,...hidden],covered=new Set(requested.filter(c=>owned.has(c)));
    if(!covered.size)return load(publicCodes,[]);
    // Readers must join this receipt, even when it reports a missing or
    // disputed tick. Invalidate the previous valuation, not the declaration.
    bust();
    const at=_nowDate().getTime(),gen=_gen;
    const pending=Promise.resolve().then(()=>load(requested,hidden));
    const marks=new Map();
    const receipt=focusBatch={at,gen,covered,marks,pending:pending.then(rows=>{
      for(const q of rows||[])if(covered.has(q?.code)){
        const prior=marks.get(q.code);
        marks.set(q.code,!prior?{...q}:{sourceConflict:true,
          quoteAt:Math.max(validTick(prior),validTick(q))});
      }
      return marks;
    },()=>marks)};
    try{
      const rows=await pending;
      return hidden.length?rows.filter(row=>publicSet.has(row?.code)):rows;
    }finally{
      receipt.at=_nowDate().getTime();
      receipt.complete=true;
      if(gen!==_gen&&focusBatch===receipt)focusBatch=null;
    }
  }
  function activeEvidence(code,row,now){
    const {currentThsSnapshot}=require('./src/core/ths-snapshot-evidence');
    if(!row||row.code!==code||row.source!=='ths'||row.fundsMethod!=='vendor-active-order-estimate'||
       row.sourceTimestamp!=null||!currentThsSnapshot(row,now)||
       !Number.isSafeInteger(row.retrievedAt)||row.retrievedAt<row.providerUpdatedAt||row.retrievedAt>now||
       !Number.isFinite(row.netAmt)||![row.outer,row.inner,row.turnoverVol].every(v=>Number.isSafeInteger(v)&&v>=0)||
       row.outer+row.inner>row.turnoverVol||!Number.isFinite(row.amount)||row.amount<0)return null;
    const {netAmt,activePct,outer,inner,turnoverVol,amount,providerUpdatedAt,providerTradeDate,retrievedAt,providerTimePrecision}=row;
    return {code,source:'ths',fundsMethod:row.fundsMethod,netAmt,activePct:Number.isFinite(activePct)?activePct:null,
      outer,inner,turnoverVol,amount,providerUpdatedAt,providerTradeDate,retrievedAt,providerTimePrecision,
      sourceTimestamp:null,canTrade:false,canNotify:false};
  }
  function originalFunds(snap,at){
    if(!snap||snap.proxy||!Number.isSafeInteger(snap.fundsSourceTimestamp)||snap.fundsSource==='ths'||snap.fundsMethod!=='vendor-order-size-estimate')return null;
    const f=fundsObservationView(snap,at);
    return f.analysisEligible&&f.source===snap.fundsSource?f.analysisValue:null;
  }
  // A concurrent publication can veto this observation, never supply a
  // private mark. Keep a dated older estimate distinct from a live decision.
  function supersededQuote(row){
    const prior=S.lastPx?.get?.(row?.code);
    if(!prior||!Number.isSafeInteger(row?.quoteAt))return false;
    const action=require('./src/core/quote-publication-order').cacheAction(prior,row);
    return action==='conflict'||action==='hold'&&
      (prior.priceConflict||quoteUseEligibility(row,_nowDate().getTime()).canNotify);
  }
  async function quotes(codes,gen) {
    const out = new Map();
    if (!codes.length) return out;
    const receipt=focusBatch,now=_nowDate().getTime();
    const windowMs=require('./src/core/refresh-cadence').REFRESH_LAYERS.focus.producerMs;
    const gaps=new Set();
    if(receipt&&receipt.gen===_gen&&activeOwner()&&now>=receipt.at&&(!receipt.complete||now-receipt.at<windowMs)){
      const shared=await receipt.pending;
      if(receipt.gen!==_gen)return out; // A newer batch owns the next read.
      if(activeOwner())for(const c of codes){
        if(!receipt.covered.has(c))continue;
        const q=shared.get(c);
        if(q&&quoteUseEligibility(q,_nowDate().getTime()).canNotify)out.set(c,{...q});
        else gaps.add(c); // Do not overwrite a disputed/absent focus tick with an old base price.
      }
    }
    // Sharing ends after one producer tick. An earlier price must not
    // reappear merely because a new request or a base fallback is allowed.
    const followsFocus=(row,direct=false)=>{
      if(!receipt?.covered.has(row.code))return true;
      if(!receipt.complete||!Number.isSafeInteger(row.quoteAt))return false;
      const mark=receipt.marks.get(row.code);
      if(row.quoteAt>Math.max(receipt.at,validTick(mark)))return true;
      if(mark===undefined)return direct&&row.quoteAt===receipt.at;
      return mark&&quoteUseEligibility(mark,receipt.at).canNotify&&
        (row.quoteAt>mark.quoteAt||row.quoteAt===mark.quoteAt&&row.price===mark.price);
    };
    const pending=codes.filter(c=>!out.has(c)&&!gaps.has(c));
    if(pending.length){
      let snaps;
      try { snaps=await em.fetchBatchSnapshot(pending); } catch {}
      if(gen!==_gen)return out;
      for(const s of Array.isArray(snaps)?snaps:[])if(s&&pending.includes(s.code)&&followsFocus(s,true))
        out.set(s.code,{...s});
    }
    const needThs = [...out.keys()].filter(c => {
      const s = out.get(c);
      return !s || !s.price || (s.mainInflow == null && s.mainPct == null);
    });
    const miss = pending.filter(c => !out.has(c));
    // THS active sides and vendor order-size estimates are not interchangeable.
    // Keep a distinct, private observation. Never promote an untimed indicative
    // price to the quote used for valuation, nor overwrite a valid primary mark.
    const thsCodes = [...new Set([...needThs, ...miss])].slice(0, 60);
    const need=[];
    const attach=(code,row)=>{
      const active=activeEvidence(code,row,_nowDate().getTime());
      if(!active)return false;
      out.set(code,{...(out.get(code)||{code}),activeOrderObservation:active});
      return true;
    };
    for(const c of thsCodes){
      let cached;
      try{cached=em.readThsActiveObservation?.(c,now);}catch{}
      if(!attach(c,cached))need.push(c);
    }
    if(need.length)try{
      const batch=await em.fetchThsActiveBatch(need);
      for(const [c,v] of batch)if(need.includes(c))attach(c,v);
    }catch{}
    if(gen!==_gen)return out;
    // 兜底仍有缺口时，用全A快照补齐价格/名称
    for (const c of codes) {
      if (gaps.has(c) || out.get(c)?.price) continue;
      const st = S.stocks.find(s => s.code === c);
      if (st && followsFocus(st)) {
        const quality=quoteUseEligibility(st,_nowDate().getTime());
        // Carry the full veto set, including withdrawals and contradictory aliases.
        // Never combine the partial focus receipt with a different full-market tick.
        out.set(c,{...st,...quoteSnapshotFields(st),code:c,
          activeOrderObservation:out.get(c)?.activeOrderObservation,
          quoteMode:st.quoteMode||'full-a-fallback',canTrade:quality.canTrade,canNotify:quality.canNotify});
      }
    }
    for (const [code,row] of out) {
      if(!declaredPriceBasis(row))out.set(code,{...row,price:null,preClose:null,pct:null,
        priceBasisConflict:true,canTrade:false,canNotify:false});
    }
    return out;
  }

  // ---------- 判定：每一条都写明「触发了什么条件」 ----------
  // ctx: {positionPct} 总仓位占比，用于约束加仓建议
  function verdict(code, snap, rows, ctx) {
    const confirmedContext=ctx?.confirmedPositionContext||readConfirmedPositionContext();
    const finish=result=>declaredVerdict(code,result,confirmedContext);
    const it = (HOLD.items || []).find(h => h.code === code) || {};
    const cost = num(it.cost), shares = num(it.shares);
    if (snap && !declaredPriceBasis(snap))
      return finish({ level:'none',acts:[],note:'价格口径与申报成本不符，无法估算' });
    const price = num(snap && snap.price);
    if (!price || !cost) return finish({ level: 'none', acts: [], note: '缺少行情或申报成本价，无法估算' });
    const pct = Number.isFinite(snap?.pct)?snap.pct:null;
    const floatPct = +(((price - cost) / cost) * 100).toFixed(2);
    const profitAmt = Math.round((price - cost) * shares);
    const r = Array.isArray(rows) ? rows : [];
    const recent = r.slice(-5);
    const ma5 = recent.length === 5 && recent.every(x => typeof x?.close === 'number' && Number.isFinite(x.close) && x.close > 0)
      ? +(recent.reduce((s, x) => s + x.close, 0) / 5).toFixed(2) : null;
    const aboveMa5 = ma5 ? price > ma5 : null; // 严格站上（超过）才算站稳
    const mainIn = snap?.code===code?originalFunds(snap,ctx?.observedAt??_nowDate().getTime()):null;
    const mainPct = mainIn!==null&&Number.isFinite(snap.mainPct)?snap.mainPct:null;
    const news = ctx?.newsContext || readNewsContext();
    const newsStatus=newsStatusFor(news,code);
    const badNews = !!(news.badCodes && news.badCodes.has(code));
    // News remains inspectable context. Title keywords cannot relax an
    // existing stop, position constraint or other price-based risk rule.
    const goodNews = !!(news.goodCodes && news.goodCodes.has(code));
    const goodTitles = [];
    if (goodNews && news.goodAll) {
      for (const g of news.goodAll) {
        if (g && Array.isArray(g.codes) && g.codes.includes(code) && g.title) {
          goodTitles.push(String(g.title).slice(0, 60));
          if (goodTitles.length >= 2) break;
        }
      }
    }
    // Suspension belongs to the original quote/status record, not a title
    // that may say "不停牌", describe a future plan, or already be corrected.
    const suspended = snap?.suspended===true || snap?.halt===true || ['suspended','halted'].includes(snap?.tradeStatus);
    const goodNote = goodTitles.length ? goodTitles.join('｜') : (goodNews ? '有利好消息' : '');
    // 涨停判定必须按板块识别限幅（主板10% / 创业板·科创板20% / 北交所30%；ST 2026-04 起与主板同 ±10%）。
    // 以前写死 pct >= 9.8 → 创业板涨 10% 会被误判"涨停"，ST 的真涨停也看不见，
    // 而这直接决定持仓的"涨停可否卖出/持有观察"建议，判错就是给错操作指令。
    const isLimitUp = pct===null?null:A.isLimitUp(code, (snap && snap.name) || '', pct);

    // 🅰️ 停牌股：屏幕上所有量价/涨跌/资金信号都是【停牌前的静态快照】，
    //   什么"跌破5日线""主力净流出""自高点回撤5%"统统是旧数据在说话。
    //   2026-09-29 教训：三峡新材(600293) 19:51 公告筹划收购+停牌，系统第二天还在
    //   拿停牌前的 K 线催「从高点回撤 5.3%，建议分批止盈」—— 停牌期间根本没有成交，
    //   这条建议在物理上无法执行，逻辑上也不成立。现在遇到停牌一律中止技术面判定。
    if (suspended) {
      const side = floatPct > 0 ? `申报浮盈估算 ${floatPct}%（+${profitAmt} 元）` : `申报浮亏估算 ${Math.abs(floatPct)}%（${profitAmt} 元）`;
      return finish({
        level: 'info',
        acts: [{
          type: '停牌中', urgent: false, color: 'info', once: true,
          text: '🔔 报价携带停牌状态，先核对证券状态及最后成交时间；暂停根据静态量价给出执行建议。',
          why: `触发条件：原报价的停牌字段；来源 ${snap.quoteSource || '未知'}、原时点 ${snap.quoteAt || '未知'}。成本 ${cost}、所示价格 ${price}，${side}。`
        }, {
          type: '复牌待办', urgent: false, color: 'info', once: true,
          text: '📌 核实复牌状态后，按原风控条件和新的有效报价重新核对。',
          why: '停牌期间的判定无意义，推迟到复牌后第一笔真实成交数据出来再给结论'
        }],
        floatPct, profitAmt, ma5, aboveMa5, mainIn, mainPct, badNews, isLimitUp,
        locked: !!it.locked, tags: it.tags || [], drawdown: 0, hiRef: price,
        goodNews, goodNote, newsStatus, suspended: true
      });
    }

    const stop = HOLD.stopPct, reduce = HOLD.reducePct, take = HOLD.takePct, maxPos = HOLD.maxPosPct;
    const acts = [];

    // ① 止损：亏损「超过」止损线 → 强提示离场，先手规避继续扩大亏损
    if (floatPct < stop)
      acts.push({
        type: '止损', urgent: true, color: 'danger',
        text: `亏损已${Math.abs(floatPct)}%，越过 ${Math.abs(stop)}% 止损线，建议离场，避免亏损继续扩大`,
        why: `触发条件：浮动亏损 ${floatPct}% ＞ 止损线 ${Math.abs(stop)}%（当前 ${profitAmt} 元）`
      });
    // ② 减仓：进入预警区（亏损超过预警线但未到止损）+ 出现走弱证据 → 先减半仓锁风险
    else if (floatPct < reduce) {
      const evid = [];
      if (aboveMa5 === false) evid.push(`跌破5日线${ma5}`);
      if (mainIn < 0) evid.push(`主力净流出${Math.round(Math.abs(mainIn) / 1e4)}万`);
      if (pct < -3) evid.push(`当日大跌${pct}%`);
      if (badNews) evid.push('有利空消息');
      if (evid.length)
        acts.push({
          type: '减仓', urgent: true, dependsOnFunds:mainIn<0, color: 'warn',
          text: `建议先减半仓观察：${evid.join('、')}`,
          why: `触发条件：浮亏 ${Math.abs(floatPct)}% ＞ 预警线 ${Math.abs(reduce)}%（未到止损 ${Math.abs(stop)}%）且 ${evid.length} 项走弱证据同时成立`
        });
      else
        acts.push({
          type: '关注', urgent: false, color: 'warn',
          text: `浮亏已越过 ${Math.abs(reduce)}% 预警线，但还没有明确走弱信号，先设好防线盯紧（离止损线还剩 ${(Math.abs(stop) - Math.abs(floatPct)).toFixed(2)} 个点）`,
          why: `触发条件：浮亏 ${Math.abs(floatPct)}% ＞ 预警线 ${Math.abs(reduce)}%；走弱证据 0 项（未跌破5日线 / 主力未净流出 / 当日跌幅未超过3% / 无利空）`
        });
    }
    // These ten bars can precede the user's actual entry. Keep their structure
    // as an add-risk veto, never as a confirmed holding peak/profit protection.
    const _win = (rows || []).slice(-10);
    let hiRef = price;
    for (const r of _win) { const h = num(r && r.high); if (h > hiRef) hiRef = h; }
    const drawdown = hiRef > 0 ? +(((hiRef - price) / hiRef) * 100).toFixed(2) : 0;
    const DD_WARN = 3;
    const ddHit = drawdown >= DD_WARN;
    if (ddHit) {
      acts.push({
        type:'历史高点回落观察',urgent:false,quiet:true,canNotify:false,blocksAdding:true,color:'info',
        basis:'last-10-bars-not-confirmed-holding-period',
        text:`现价 ${price} 较近10根K线高点 ${hiRef} 回落 ${drawdown}%，保留为形态风险，暂停据此增加仓位。`,
        why:'历史高点可能发生在真实建仓之前，不能推断本期持仓利润回撤；本期利润保护仅由确认成交持仓监测维护'
      });
    }
    // Preserve the user's fixed threshold as a declared-cost estimate. The
    // historical-shape observation above cannot replace or rearm this rule.
    if (floatPct > take) {
      acts.push({
        type: '止盈', urgent: true, once: true, color: 'good',
        text:`按申报成本估算的价格涨幅 ${floatPct}% 越过已配置的 ${take}% 止盈提示线；请核对真实成交、费用和可卖数量后评估。`,
        why:`申报浮动盈利估算 ${floatPct}% ＞ 止盈线 ${take}%（估算 +${profitAmt} 元）；申报参考成本 ${cost}，现价 ${price}。到线只提醒一次，不代表已确认收益或已经卖出`
      });
    }
    // ④ 加仓：盈利中 + 站上5日线 + 当日温和上涨 + 资金净流入 + 总仓位未超限
    const posPct = ctx && ctx.positionPct != null ? ctx.positionPct : null;
    // ⚠️ 2026-10-02 改：加仓以前是 urgent:false，等于永远进不了手机推送（用户收不到加减仓提醒）。
    //    现在给 once:true —— 让 watch 的「加仓」分支可以一次性提醒：条件消失后允许再提醒，
    //    条件一直成立则不会反复刷屏（避免回到"推送太多像菜市场"的老毛病）。
    if (floatPct > 0 && aboveMa5 === true && pct > 0 && pct < 5 && mainIn > 0) {
      const at = ctx?.observedAt ?? _nowDate().getTime();
      const quality = quoteUseEligibility(snap, at);
      const funds = fundsObservationView(snap, at);
      const number = x => typeof x === 'number' && Number.isFinite(x);
      const validBudget = number(posPct) && posPct >= 0 && number(maxPos) && maxPos > 0 && maxPos <= 100 &&
        number(HOLD.capital) && HOLD.capital > 0 && number(it.shares) && it.shares > 0 &&
        number(snap?.price) && snap.price > 0;
      const headroom = validBudget ? Math.max(0, maxPos - posPct) : null;
      // Manual holdings and declared capital are research observations, not
      // authoritative available cash. Never use partial valuation as room.
      const maxAddPct = headroom === null ? null :
        Math.min(headroom, (snap.price * it.shares / HOLD.capital) * 100 / 3);
      const reasons = [];
      if (!quality.canNotify || !number(snap?.pct)) reasons.push('原量价或时点未核实');
      if (!funds.analysisEligible || !(funds.analysisValue > 0)) reasons.push('当前资金流入证据未核实');
      if (newsStatus !== 'available' || badNews) reasons.push('新闻风险尚未排除');
      if (acts.some(a => a.blocksAdding===true || ['止损','减仓','清仓','止盈','风险'].includes(a.type)))
        reasons.push('已有退出或风险提示');
      if (!validBudget || !number(maxAddPct)) reasons.push('申报资金或组合仓位证据不足');
      else if (Math.floor(maxAddPct * 100) <= 0) reasons.push('已达总仓位上限或剩余额度不足');
      if (reasons.length)
        acts.push({type:'持有观察',urgent:false,quiet:true,canNotify:false,color:'info',
          text:'个股出现原加仓观察条件，但暂不建议增加仓位。',
          why:reasons.join('；')});
      else
        acts.push({
          type: '加仓', urgent: false, once: true, color: 'good',
          text: `趋势及资金流入观察条件满足；研究增仓上限为组合申报资金的 ${Math.floor(maxAddPct * 100) / 100}%（同时不超过原仓位1/3）。`,
          why: `原观察条件：浮盈为正 ${floatPct}% + 站上5日线${ma5} + 当日温和涨 ${pct}% + 原时点资金净流入；已核对申报总仓位额度，不代表实际可用现金或交易许可`,
          researchMaxAddPct:Math.floor(maxAddPct * 100) / 100,
          researchOnly:true,canTrade:false
        });
    }
    // ⑤ 涨停持有
    if (isLimitUp)
      acts.push({
        type: '持有', urgent: false, color: 'info',
        text: '当日涨停，持有观察；次日若不能封板再考虑减',
        // 文案里不能再写死「≥9.8%」：创业板/科创板是 20%、北交所 30%、主板 ST 只有 5%，
        // 写死会让用户以为只有涨到 9.8% 才算涨停，进而怀疑系统判错。
        why: `触发条件：当日涨幅达到该股涨停限制（${A.limitPctOf(code, (snap && snap.name) || '')}%），强势股不轻易下车`
      });
    // ⑥ 风险提示：破位/资金撤离/利空，但还没到减仓线
    if (!acts.some(a => a.type === '减仓' || a.type === '止损')) {
      const risk = [];
      if (aboveMa5 === false) risk.push(`跌破5日线${ma5}`);
      if (mainIn < 0) risk.push(`主力净流出${Math.round(Math.abs(mainIn) / 1e4)}万`);
      if (badNews) risk.push('有利空消息');
      if (risk.length >= 2)
        acts.push({
          type: '风险', urgent: true, dependsOnFunds:mainIn<0, color: 'warn',
          text: `⚠️ 走弱信号累积（${risk.length} 项）：${risk.join('、')}，尚未到减仓线但需盯紧`,
          why: `触发条件：未触发减仓线时，出现 ${risk.length} 项走弱信号（破5日线/资金撤离/利空）即预警`
        });
      else if (badNews)
        acts.push({
          type: '风险', urgent: true, color: 'warn',
          text: '⚠️ 个股出现利空消息，注意回撤风险',
          why: '触发条件：利空雷达命中该股'
        });
    }

    // ⑧ 清仓：多重恶化同时成立（浮亏越过止损线 + 破5日线 + 主力净流出 + 当日大跌）→ 不再建议减半，直接清
    if (floatPct < stop && aboveMa5 === false && mainIn < 0 && pct < -3 && !acts.some(a => a.type === '清仓'))
      acts.push({
        type: '清仓', urgent: true, dependsOnFunds:mainIn<0, color: 'danger',
        text: `亏损 ${Math.abs(floatPct)}% 已越过止损线，且多重恶化同时成立：跌破5日线、主力净流出、当日大跌${pct}%，建议直接清仓，不要再等反弹`,
        why: `触发条件：浮亏 ${Math.abs(floatPct)}% ＞ 止损线 ${Math.abs(stop)}%，同时满足「跌破5日线${ma5} + 主力净流出${Math.round(Math.abs(mainIn) / 1e4)}万 + 当日跌 ${Math.abs(pct)}% ＞ 3%」`
      });

    // 📰 利好在案：让用户一眼看到「这张卡是看过新闻的，不是只看 K 线」。
    //    以前 K 线说的和数据说的互相打架，用户完全看不出系统到底依据了什么 —— 这就是
    //    「三峡新材收购停牌，系统还在催止损」被判定为不看事实的直接原因。
    if (goodNews)
      acts.push({
        type: '利好在案', urgent: false, color: 'info', once: true,
        text: `📰 新闻正向线索待核实：${goodNote}`,
        why: `财经快讯关联 ${code}；标题分类不确认事实或影响，不改变原止损、止盈、仓位及交易门禁`
      });

    // ⑦ 兜底结论：什么都没触发时也要说清楚"为什么没动"，让每张卡都有明确交代
    if (!acts.some(a => a.type !== '利好在案')) {
      const st = [];
      st.push(`浮${floatPct > 0 ? '+' : ''}${floatPct}%`);
      st.push(aboveMa5 === true ? `站上5日线${ma5}` : aboveMa5 === false ? `跌破5日线${ma5}` : '5日线暂无');
      st.push(mainIn > 0 ? `主力净流入${Math.round(mainIn / 1e4)}万` : mainIn < 0 ? `主力净流出${Math.round(Math.abs(mainIn) / 1e4)}万` : mainIn===0?'供应商大单净额为零':'资金流向暂无（非交易时段常见）');
      st.push(pct===null?'当日涨跌幅未取得':`当日${pct > 0 ? '+' : ''}${pct}%`);
      acts.push({
        type: '持有', urgent: false, color: 'info',
        text: '未触发任何加减仓条件，维持现有仓位继续观察',
        why: `当前状态：${st.join(' · ')}；未越过止损 ${Math.abs(stop)}% / 减仓预警 ${Math.abs(reduce)}% / 止盈 ${take}% 任何一条线`
      });
    }

    if (newsStatus !== 'available')
      acts.push({type:'新闻待核实',urgent:false,quiet:true,canNotify:false,color:'info',
        text:'新闻证据或采集覆盖未就绪，不能据此确认消息面风险已排除。',
        why:'沿用原行情与账户风控；失效、撤稿和未绑定的标题缓存不参与加减仓判断'});

    // 🔒 锁仓处理：锁定的票只做「告知」，不再给卖出类建议，也不再打扰手机
    // 这样长线仓/打板仓不会被短线止损噪音干扰，但价格、浮盈、风险信号照常显示
    if (it.locked) {
      const down = [];
      for (const a of acts) {
        // 「止盈」也是卖出类建议：锁仓的意思是「别催我卖」，漏了它就会出现
        // 卡片显示绿色没事、手机却收到「建议分批止盈」的矛盾。
        if (a.type === '止损' || a.type === '减仓' || a.type === '清仓' || a.type === '回撤止盈' || a.type === '回撤提醒' || a.type === '止盈') {
          const origin = a.type;                       // 先存原判定，改 type 后仍要回填文案
          down.push(origin);
          a.type = '锁仓提示'; a.urgent = false; a.color = 'info';
          a.text = `🔒 锁仓中：系统原本给出【${origin}】建议，已为你忽略 —— ${a.text}`;
          a.why = a.why + '；因已锁仓，仅作提示，不再计入风控也不推手机';
        }
      }
      const tail = (it.tags || []).length ? `标签：${it.tags.join('/')}` : '未设标签';
      acts.push({
        type: '已锁仓', urgent: false, color: 'info',
        text: `🔒 该股处于锁仓状态（${tail}）：不再自动推送减仓/止损建议，如需恢复请点卡片上的「解锁」`,
        why: '锁仓期间只跟踪盈亏与风险信号，卖出动作由你本人决定'
      });
    }

    // 等级只由"风控类"建议决定：止盈/持有/加仓这类中性提示不再把整仓标成「需关注」，
    // 否则一张赚钱的票会一直挂着一个提醒状态，等于变相的持续打扰。
    // Historical-shape warnings remain inspectable but cannot claim a loss of
    // the user's actual holding profit or create a second protection engine.
    const NEUTRAL = new Set(['止盈', '持有', '加仓', '已锁仓', '锁仓提示', '利好在案', '新闻待核实', '持有观察', '停牌中', '复牌待办']);
    const level = acts.some(a => a.color === 'danger') ? 'danger'
      : acts.some(a => a.urgent && !NEUTRAL.has(a.type)) ? 'warn'
        : acts.some(a => !NEUTRAL.has(a.type)) ? 'info' : 'ok';
    return finish({ level, acts, floatPct, profitAmt, ma5, aboveMa5, mainIn, mainPct, badNews, isLimitUp, locked: !!it.locked, tags: it.tags || [],
      drawdown,hiRef,historicalDrawdownPct:drawdown,historicalHigh:hiRef,drawdownBasis:'historical-last-10-bars',holdingDrawdownPct:null,
      goodNews, goodNote: goodNote || '', newsStatus, suspended: false });
  }

  // ---------- 汇总计算（20秒结果缓存：面板5秒轮询不会打爆行情接口） ----------

  // ⛔ 2026-10-06：连续写操作会并发触发多次**强制**重算（force=true 绕过 20 秒缓存）。
  //   每一次重算都要拉批量行情 + 逐票 K 线；而 kick() 在每次写操作后都调 compute(true)，
  //   用户在面板上连续改静音/改标签/逐条删除 → 同一瞬间并发好几轮全量重算，
  //   等于自己打自己的数据源 → 触发限流 → 数据反而更旧。
  //   这里做「进行中复用」：已有重算在跑就直接复用它的 promise，不再开新的一轮。
  //
  // ⛔⛔ 2026-10-06 补（治「持仓删不掉」的第二个根因，比同步那个更隐蔽）：
  //   「进行中复用」有个致命副作用 —— 一次重算要拉批量行情 + 逐票 K 线，**慢的时候要好几秒**。
  //   如果它是在用户点删除【之前】启动的，那么它读到的还是删除前的持仓；等它算完会把
  //   `_cache` 用这份**旧数据**覆盖，并盖上"刚刚算出来"的时间戳。
  //   → 接下来 20 秒内所有 GET /api/holdings 全部返回删除前的列表，
  //     面板上那只票好端端躺着，看着就是"删不干净"（其实早删了，只是接口在撒谎）。
  //   修法：写操作 bump 一个世代戳 `_gen`；重算启动时记下当时的世代，
  //   算完只有【期间没发生过任何写操作】才允许落缓存 —— 否则这份结果已经是脏的，直接丢弃。
  let _inflight = null;   // { gen, p, tok }
  let _gen = 0;
  async function compute(force) {
    if (!force && _cache.data && Date.now() - _cache.t < 20000) {
      const basis=noticeBasis.get(_cache.data);
      if(!basis)return _cache.data;
      if(![...basis.quotes.values()].some(supersededQuote)){
        const news=readNewsContext();
        if(_cache.data.items.every(x=>basis.news.get(x.code)===newsKey(news,x.code)))return _cache.data;
        // Reuse the original observations and expiry. A news correction is
        // neither a fresh market observation nor a reason to request one.
        return evaluate(_gen,HOLD.items,basis.quotes,basis.rowMap,news,_cache.t);
      }
    }
    if (_inflight && _inflight.gen === _gen) return _inflight.p;   // 期间无写操作 → 可复用
    const g = _gen;
    // ⛔⛔ 2026-10-06 修（本轮角度：状态锁的获取与释放是否对称 —— **只能释放自己那把锁**）：
    //   原来两个 handler 里都是无条件的 `_inflight = null`。可 `_inflight` 是**全模块唯一**的槽位，
    //   跨代并发时会同时存在新旧两轮重算（写操作 bump _gen → 新一轮启动并覆盖这个槽位），
    //   此时【旧】一轮算完照样把槽位置空 —— 抹掉的却是【新】一轮的锁。
    //   后果：下一次强制重算看到"没有进行中的"→ 又开一轮；用户在面板上连续改静音/改标签/删除
    //   每点一次就多并发一轮全量重算（拉批量行情 + 逐票 K 线），
    //   正好是上面那段注释要治的"自己打自己的数据源 → 触发限流 → 数据反而更旧"。
    //   现在每次启动领一个 token，算完只有槽位里还是自己这一轮才清空；别人的锁一概不动。
    const tok = {};
    const clear = () => { if (_inflight && _inflight.tok === tok) _inflight = null; };
    const p = _computeCore(g).then(r => { clear(); return g===_gen?r:pendingDeclaration(); },
                                   e => { clear(); throw e; });
    _inflight = { gen: g, p, tok };
    return p;
  }
  // A private browser can read its manual entries while the original shared
  // valuation is in flight. This projection never enters the valuation cache.
  function pendingDeclaration() {
    const items = HOLD.items.map(h => ({
      ...DECLARED_RECORD, code:h.code, name:h.name, cost:h.cost, shares:h.shares,
      ...(h.costObservation ? {costObservation:{...h.costObservation}} : {}),
      note:h.note, tags:[...(h.tags || [])], locked:!!h.locked, muted:!!h.mute,
      price:null, floatPct:null, profitAmt:null, weight:null, dayPnl:null,
      level:'unknown', valuationOnly:true, canNotify:false, acts:[]
    }));
    return {
      ...DECLARED_RECORD, valuationStatus:'pending', level:'unknown', items,
      allTags:[...new Set(items.flatMap(h => h.tags))],
      summary:{...DECLARED_RECORD,count:items.length,capital:HOLD.capital,
        market:null,profit:null,floatPct:null,positionPct:null,dayPnl:null},
      cfg:{stopPct:HOLD.stopPct,reducePct:HOLD.reducePct,takePct:HOLD.takePct,maxPosPct:HOLD.maxPosPct}
    };
  }

  // Compare the editable declaration only. Repricing and notice clocks must
  // never invalidate an unrelated draft. Use stable ordering across replicas.
  function declarationRevision(){
    const {capital,stopPct,reducePct,takePct,maxPosPct,items}=JSON.parse(committedHold);
    const positions=items.map(r=>[r.code,r.name,r.cost,r.shares,r.note||'',r.tags||[],!!r.locked,!!r.mute])
      .sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
    return require('node:crypto').createHash('sha256')
      .update(JSON.stringify([capital,stopPct,reducePct,takePct,maxPosPct,positions])).digest('hex');
  }
  async function readForDisplay({waitForValuation=false}={}) {
    const generation = _gen;
    let timer;
    try {
      let result = waitForValuation ? await compute() : await Promise.race([
        compute(),
        new Promise(resolve => { timer = setTimeout(resolve, 750); })
      ]);
      if (!result || generation !== _gen) return pendingDeclaration();
      // The legacy calculation uses zero as a numeric accumulator. A missing
      // mark cannot value a private row or establish the portfolio denominator.
      if (!result.items.length) return result;
      // A calculation can be cached longer than its live quote. Recheck the
      // original observations without mutating the calculation or fetching again.
      const basis=noticeBasis.get(result),at=_nowDate().getTime();
      if(!basis||basis.gen!==generation)return pendingDeclaration();
      const items=result.items.map(row=>{
        const snap=basis.quotes.get(row.code);
        const quality=quoteUseEligibility(snap,at);
        if(!row.quoteQuality.canNotify||quality.canNotify)return {...row,quoteQuality:{...row.quoteQuality,quoteAgeMs:quality.quoteAgeMs}};
        return {...row,quoteQuality:quality,valuationOnly:true,level:'info',acts:[]};
      });
      const expired=items.some((row,i)=>row.valuationOnly&&!result.items[i].valuationOnly);
      // Headroom depends on the entire book, including other securities.
      if(expired)for(const item of items)item.acts=item.acts.filter(a=>a.type!=='加仓');
      result={...result,items,...(expired?{level:'unknown',summary:{...result.summary,positionPct:null}}:{})};
      const priced=row=>{
        const snap=basis.quotes.get(row.code);
        if(!Number.isFinite(snap?.price)||snap.price<=0||snap.price!==row.price)return false;
        if(['withdrawn','revoked','retracted','superseded','invalidated'].some(k=>snap[k]===true))return false;
        if(snap.quoteAt!=null&&(!Number.isSafeInteger(snap.quoteAt)||snap.quoteAt<=0||snap.quoteAt>at))return false;
        if(snap.receivedAt!=null&&(!Number.isSafeInteger(snap.receivedAt)||snap.receivedAt<=0||snap.receivedAt>at||snap.receivedAt<snap.quoteAt))return false;
        return !['conflicting-quote-evidence','future-original-time','invalid-reception-time'].includes(row.quoteQuality.missingReason);
      };
      // Valued describes the declared book only. It cannot upgrade quote
      // eligibility, broker verification or the authority to trade.
      if (result.items.every(priced)) return {...result,valuationStatus:'valued'};
      return {
        ...result, valuationStatus:'incomplete',level:'unknown',
        items:result.items.map(row => priced(row) ? {...row,weight:null} : {
          ...row, price:null, pct:null, market:null, weight:null, floatPct:null,observedActs:[],
          profitAmt:null, dayPnl:null
        }),
        summary:{...result.summary,market:null,profit:null,floatPct:null,positionPct:null,dayPnl:null}
      };
    } finally {
      clearTimeout(timer);
    }
  }

  // The original observation belongs to this computation only. Never serialize
  // it or let a newer quote renew a decision made against an older price.
  const noticeBasis = new WeakMap();
  function currentBasis(result,x,type,at) {
    const basis=noticeBasis.get(result),snap=basis?.quotes.get(x.code);
    if(!basis||basis.gen!==_gen||!snap||snap.code!==x.code||x.valuationOnly||supersededQuote(snap)||
       !quoteUseEligibility(snap,at).canNotify)return false;
    if(type!=='加仓')return true;
    return basis.complete&&originalFunds(snap,at)!==null&&
      result.items.every(i=>!supersededQuote(basis.quotes.get(i.code))&&quoteUseEligibility(basis.quotes.get(i.code),at).canNotify);
  }
  function mayRearm(result,x,type,at) {
    if(!currentBasis(result,x,type,at)||x.suspended||!Number.isFinite(x.floatPct))return false;
    if(type==='止盈')return x.floatPct<=HOLD.takePct;
    if(type!=='加仓'||x.newsStatus!=='available'||x.aboveMa5==null)return false;
    const quote=noticeBasis.get(result).quotes.get(x.code);
    // Missing veto inputs or loss of authority are not a reset of the signal.
    return Number.isFinite(quote.pct)&&Number.isFinite(quote.mainInflow)&&
      (x.floatPct<=0||!x.aboveMa5||quote.pct<=0||quote.pct>=5||quote.mainInflow<=0);
  }
  // Always recheck *after* formatting and any disk operation. A pass either
  // returns, drops an action or downgrades it exactly once. No repeat fetch,
  // refresh of a timestamp, addition of a new signal or rearming on expiry.
  function prepareNotices(result,entries,manual,release) {
    const basis=noticeBasis.get(result);
    while(entries.length){
      const add=entries.some(f=>f.a.type==='加仓');
      const head=manual?(add?'═══ ⚖️ 持仓盯盘 · 手动巡检（加减仓） ═══':'═══ 📦 持仓盯盘 · 手动巡检 ═══'):
        entries.some(f=>['止损','减仓','清仓','回撤止盈'].includes(f.a.type))?'═══ 🚨 持仓风控警报 · 申报估算 ═══':
        add?'═══ ⚖️ 加减仓风险提醒 · 申报估算 ═══':'═══ 📦 持仓盯盘提醒 · 申报估算 ═══';
      const message=head+'\n'+entries.map(riskLine).join('\n')+pushTail();
      // A withdrawal can race formatting or dedupe persistence. Recheck only
      // actions whose original grounds or veto actually depend on news.
      const citesNews=({x,a,withoutNews})=>!withoutNews&&x.badNews&&['减仓','风险'].includes(a.type);
      const news=add||entries.some(citesNews)?readNewsContext():null;
      const context=readConfirmedPositionContext(),open=manual||_inDataWindow(),at=_nowDate().getTime();
      const next=[],removed=[];
      let changed=false;
      for(const entry of entries) {
        const {x,a}=entry;
        if(!open||x.muted||x.legacyNotificationSuppressed||
           notificationContext(x.code,context).legacyNotificationSuppressed||!currentBasis(result,x,a.type,at)){
          removed.push(entry);
        }else if(a.type==='加仓'&&(newsStatusFor(news,x.code)!=='available'||news.badCodes.has(x.code))){
          removed.push(entry);
        }else if(citesNews(entry)&&(!news.badCodes.has(x.code)||basis.bad.size&&
          !news.badAll.some(row=>row.codes?.includes(x.code)&&basis.bad.has(row.newsEvidence?.eventHash)))){
          // Keep a same-type alert independently justified by the original
          // price or funds. Do not substitute a newly arrived headline.
          const standalone=verdict(x.code,basis.quotes.get(x.code),basis.rowMap.get(x.code),{
            observedAt:at,confirmedPositionContext:context,newsContext:{...news,badCodes:new Set()}
          }).acts.find(candidate=>candidate.type===a.type&&pushable(candidate));
          if(standalone){next.push({x,a:standalone,withoutNews:true});changed=true;}
          else removed.push(entry);
        }else if(a.dependsOnFunds&&!(originalFunds(basis.quotes.get(x.code),at)<0)){
          const standalone=basis.independent.get(a.type+':'+x.code);
          if(standalone){next.push({x,a:standalone});changed=true;}
          else removed.push(entry);
        }else next.push(entry);
      }
      if(!removed.length&&!changed)return {message,fired:entries.length};
      if(removed.length&&release&&!release(removed,next.length))
        return {ok:false,reason:'holding-notice-rollback-failed',fired:0};
      entries=next;
    }
    return {ok:false,reason:'holding-notice-basis-expired',fired:0};
  }

  async function _computeCore(gen) {
    const items = HOLD.items || [];
    if (!items.length) {
      const empty = {
        ...DECLARED_RECORD,
        items: [], level: 'empty', valuationStatus:'empty', time: new Date().toLocaleTimeString('zh-CN'), allTags: [],
        summary: { ...DECLARED_RECORD, market: 0, cost: 0, profit: 0, floatPct: 0, dayPnl: 0, capital: HOLD.capital || 0, positionPct: 0, count: 0 },
        cfg: { stopPct: HOLD.stopPct, reducePct: HOLD.reducePct, takePct: HOLD.takePct, maxPosPct: HOLD.maxPosPct }
      };
      if (gen == null || gen === _gen) _cache = { t: Date.now(), data: empty };
      return empty;
    }
    const codes = items.map(h => h.code);
    const q = await quotes(codes,gen);
    if(gen!==_gen)return pendingDeclaration();
    // 逐股取 K 线（5日线是减仓/加仓判断的关键依据），优先走缓存
    const rowMap = new Map();
    for (const h of items) rowMap.set(h.code, await klineOf(h.code));
    if(gen!==_gen)return pendingDeclaration();
    for(const [code,row] of q)if(supersededQuote(row))q.delete(code);
    return evaluate(gen,items,q,rowMap,readNewsContext(),Date.now());
  }
  function evaluate(gen,items,q,rowMap,currentNews,cacheAt) {
    // 先按市值粗算总仓位，用于加仓建议的仓位约束
    let preMarket = 0;
    for (const h of items) preMarket += num((q.get(h.code) || {}).price) * num(h.shares);

    const confirmedContext=readConfirmedPositionContext();
    // Recheck the complete set after asynchronous K-line reads. Missing/stale
    // marks must not silently reduce the portfolio valuation for add advice.
    const observedAt = _nowDate().getTime();
    const number = x => typeof x === 'number' && Number.isFinite(x);
    const complete = number(HOLD.capital) && HOLD.capital > 0 && items.every(h => {
      const snap = q.get(h.code);
      return number(h.shares) && h.shares > 0 && snap?.code === h.code &&
        number(snap.price) && snap.price > 0 && quoteUseEligibility(snap, observedAt).canNotify;
    });
    const exactMarket = complete ? items.reduce((sum,h)=>sum+q.get(h.code).price*h.shares,0) : null;
    const calculatedPositionPct = number(exactMarket) ? exactMarket / HOLD.capital * 100 : null;
    const rawPositionPct = number(calculatedPositionPct) ? calculatedPositionPct : null;
    const positionPct = rawPositionPct === null ? null : +rawPositionPct.toFixed(1);
    let _nameDirty = false;   // 是否补到了真实名称（补到就回写，避免下次再查）
    const independent=new Map();
    const list = items.map(h => {
      const snap = q.get(h.code) || {};
      const quoteQuality=quoteUseEligibility(snap,observedAt);
      const rows = rowMap.get(h.code) || [];
      const inputs={positionPct:rawPositionPct,observedAt,newsContext:currentNews,confirmedPositionContext:confirmedContext};
      const v = verdict(h.code, snap, rows, inputs);
      // Use the very same rules and facts minus funds. Only an already
      // triggered action of the same type may survive with fewer reasons.
      if(quoteQuality.canNotify&&v.acts.some(a=>a.dependsOnFunds&&pushable(a)&&a.type!=='清仓')){
        const without=verdict(h.code,{...snap,fundsRetracted:true,fundsSourceTimestamp:null},rows,inputs);
        for(const a of without.acts)if(pushable(a)&&!a.dependsOnFunds&&v.acts.some(x=>x.type===a.type&&x.dependsOnFunds))
          independent.set(a.type+':'+h.code,a);
      }
      const researchRisk=holdingEvidence({code:h.code,bars:rows,quote:snap,
        announcements:[...currentNews.badAll,...currentNews.goodAll],
        now:observedAt});
      const patternAct=asHoldingsAct(researchRisk,{locked:!!h.locked});
      // Unlike the established price-based rules, invalid/stale pattern signals
      // remain visible ONLY, never enter the notification stream.
      const observedActs=patternAct?[...v.acts,declaredAct(patternAct)]:v.acts;
      const acts=quoteQuality.canNotify?observedActs.map(a=>({...a,canNotify:a.canNotify!==false})):[{
        type:'观察',urgent:false,quiet:true,canNotify:false,color:'info',
        text:'行情来源或原始时点证据不足，暂不给出交易动作',
        why:snap.priceBasisConflict?'价格口径与申报成本不符，无法估算':({'invalid-price':'缺少有效价格','missing-source':'未提供报价来源',
          'missing-original-time':'未提供供应商原始报价时点','missing-received-time':'未记录本次接收时点',
          'future-original-time':'原始报价时点晚于当前时刻','invalid-reception-time':'原始与接收时点顺序异常',
          'stale-original-time':'原始报价已超过15秒','different-trade-date':'报价属于其他交易日期',
          'observation-only-source':'该来源仅供观察','use-disabled-by-source':'本来源未允许交易提醒'})[quoteQuality.missingReason]||'报价使用条件尚未确认'}];
      const cost = num(h.cost), shares = num(h.shares);
      const price = num(snap.price);
      // Today's adjusted candle can be the last cached row. It is not
      // yesterday's reference. Bind day P&L only to this quote's own close.
      const prevClose=snap.priceBasis==='unadjusted'&&Number.isFinite(snap.preClose)&&snap.preClose>0?snap.preClose:null;
      const market = +(price * shares).toFixed(0);
      // 名称兜底：早年/手机录入时若留空名称，会把「代码」当成名字存下来（当时查不到名称）。
      // 存下来的假名字是 truthy，导致下面 snap.name 永远轮不上 → 手机上"只显示代码"。
      // 这里用行情快照里的真实名称覆盖这种假名字，并回写落盘，一劳永逸。
      let nm = h.name || '';
      if ((!nm || nm === h.code) && snap.name) {
        nm = snap.name;
        if (h.name !== nm) { h.name = nm; _nameDirty = true; }
      }
      // 浮动盈亏：缺行情或缺成本时不做"假装计算"（原来会拿 price=0 算出巨额假亏损、显示 null%）
      const okP = price > 0 && cost > 0;
      return {
        ...DECLARED_RECORD,...notificationContext(h.code,confirmedContext),
        code: h.code, name: nm || snap.name || '',
        cost, shares, ...(h.costObservation ? {costObservation:{...h.costObservation}} : {}), note: h.note || '', tags: h.tags || [], locked: !!h.locked, muted: !!h.mute,
        price, pct:Number.isFinite(snap.pct)?snap.pct:null, proxy: !!snap.proxy,quoteQuality,fundsQuality:fundsObservationView(snap,observedAt),
        activeOrderObservation:activeEvidence(h.code,snap.activeOrderObservation,observedAt),
        valuationOnly:!quoteQuality.canNotify,observedActs:quoteQuality.canNotify?undefined:observedActs,
        market, costAmt: +(cost * shares).toFixed(0),
        weight: preMarket ? +((market / preMarket) * 100).toFixed(1) : 0,
        profitAmt: okP ? Math.round((price - cost) * shares) : 0,
        floatPct: okP ? +(((price - cost) / cost) * 100).toFixed(2) : null,
        dayPnl:prevClose&&price>0?Math.round((price-prevClose)*shares):null,
        ma5: v.ma5, aboveMa5: v.aboveMa5,
        mainIn:Number.isFinite(v.mainIn)?Math.round(v.mainIn):null,
        mainPct:Number.isFinite(v.mainPct)?v.mainPct:null,
        badNews: v.badNews, isLimitUp: v.isLimitUp,
        // Compatibility aliases stay historical-only; no actual-period peak
        // or profit drawdown can be derived from this aggregate manual book.
        drawdown:v.drawdown,hiRef:v.hiRef,historicalDrawdownPct:v.historicalDrawdownPct??null,
        historicalHigh:v.historicalHigh??null,drawdownBasis:'historical-last-10-bars',holdingDrawdownPct:null,
        // 新闻为当前有效版本的待核实线索；停牌来自原报价状态。
        goodNews: !!v.goodNews, goodNote: v.goodNote || '', newsStatus:v.newsStatus, suspended: !!v.suspended,
        level:quoteQuality.canNotify?v.level:'info', researchRisk, acts
      };
    });
    if (_nameDirty) { try { saveHold(); } catch {} }   // 补到的真实名称立刻落盘
    const summary = list.reduce((a, x) => { a.market += x.market; a.cost += x.costAmt; a.profit += x.profitAmt; a.dayPnl=a.dayPnl==null||x.dayPnl==null?null:a.dayPnl+x.dayPnl; return a; }, { market: 0, cost: 0, profit: 0, dayPnl: 0 });
    summary.floatPct = summary.cost ? +((summary.profit / summary.cost) * 100).toFixed(2) : 0;
    summary.capital = HOLD.capital || 0;
    summary.positionPct = positionPct;
    summary.count = list.length;
    Object.assign(summary,DECLARED_RECORD);
    const level = list.some(x => x.level === 'danger') ? 'danger' : list.some(x => x.level === 'warn') ? 'warn' : 'ok';
    const ret = {
      ...DECLARED_RECORD,
      items: list, summary, level, time: new Date().toLocaleTimeString('zh-CN'),
      // 标签总表：面板据此渲染筛选 chip（预设标签在前，自定义标签追加在后）
      allTags: (() => {
        const s = new Set();
        for (const x of list) for (const t of (x.tags || [])) s.add(t);
        const custom = [...s].filter(t => !PRESET_TAGS.includes(t));
        return [...PRESET_TAGS.filter(t => s.has(t)), ...custom];
      })(),
      cfg: { stopPct: HOLD.stopPct, reducePct: HOLD.reducePct, takePct: HOLD.takePct, maxPosPct: HOLD.maxPosPct }
    };
    // ⛔ 只有"算的过程中没人改过持仓"才准落缓存（详见 compute 上方 2026-10-06 说明）
    const news=new Map(items.map(h=>[h.code,newsKey(currentNews,h.code)]));
    const bad=new Set(currentNews.badAll.map(row=>row.newsEvidence?.eventHash).filter(Boolean));
    noticeBasis.set(ret,{gen,complete,independent,news,bad,rowMap,quotes:new Map([...q].map(([code,row])=>[code,{...row}]))});
    if (gen == null || gen === _gen) _cache = { t: cacheAt, data: ret };
    return ret;
  }

  // ---------- 定时盯盘：触发即强推送到手机（同股同动作30分钟去重）+ 实时刷新面板 ----------
  // ── 推送脱敏与风险标签（2026-10-02 用户要求：持仓推送只报风险，不显示金额/股数/成本）──
  // 持仓的【成本、持仓金额、浮盈金额、股数】属于仓位隐私，一旦进聊天记录就永久留存可被转发；
  // 而风控推送真正要传达的是「该不该动手」，那只需要：哪只票、什么风险、触发依据、建议动作。
  const RISK_TAG = t => (/止损|清仓/.test(t) ? '🔴 强风险'
    : /减仓|回撤|风险|持有观察/.test(t) ? '🟠 需处理'
      : /止盈/.test(t) ? '🟢 落袋提示'
        : /加仓/.test(t) ? '🔵 加减仓提示' : '⚪ 提示');
  // 抹掉「元 / 股 / 成本」三类泄露项，百分比与技术依据全部保留
  const stripAmt = s => String(s == null ? '' : s)
    .replace(/（当前\s*[+-]?[\d.]+\s*元）/g, '')
    .replace(/[+-]?\d+(\.\d+)?\s*元/g, '')
    .replace(/成本\s*[0-9.]+/g, '')
    .replace(/\d+(\.\d+)?\s*股/g, '')
    .replace(/（\s*）/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  const lvlName = l => (l === 'danger' ? '危险' : l === 'warn' ? '警戒' : '正常');
  // 只推「这几类」动作：止损/减仓/清仓/回撤/风险/持有观察（风险类），以及 once 的加仓提示
  const pushable = a => a.quiet||a.canNotify===false ? false : a.urgent || (a.type === '加仓' && a.once);
  // 金额行：只有走私密通道才拼出来（2026-10-05）。缺行情/缺成本时不硬凑，
  // 否则 price=0 会算出 -成本×股数 的巨额假亏损，比不显示更糟。
  function amtLine(x) {
    const p = [];
    if (num(x.price) > 0) p.push(`现价 ${num(x.price)}`);
    if (num(x.cost) > 0) p.push(`申报成本 ${num(x.cost)}`);
    if (num(x.shares) > 0) p.push(`申报 ${num(x.shares)} 股`);
    if (num(x.market) > 0) p.push(`估算市值 ${num(x.market)} 元`);
    if (num(x.cost) > 0 && num(x.shares) > 0) p.push(`申报投入 ${num(x.costAmt)} 元`);
    if (num(x.cost) > 0 && num(x.price) > 0) p.push(x.profitAmt >= 0 ? `估算浮盈 +${x.profitAmt} 元` : `估算浮亏 ${x.profitAmt} 元`);
    if (x.floatPct != null && isFinite(x.floatPct)) p.push(`${x.floatPct > 0 ? '+' : ''}${x.floatPct}%`);
    if (num(x.dayPnl) !== 0) p.push(x.dayPnl > 0 ? `当日估算 +${x.dayPnl} 元` : `当日估算 ${x.dayPnl} 元`);
    return p.length ? `  💰 ${p.join(' · ')}` : '';
  }
  // ⚠️ 未核验私密通道时，站内摘要仍须使用 stripAmt 脱敏。
  //    绝不出现"配了私密却仍脱敏"（白配）或"没配却把金额发进群"（泄露）这两种错。
  const riskLine = ({ x, a }) => {
    const priv = _priv();
    const t = priv ? String(a.text || '') : stripAmt(a.text);
    const w = priv ? String(a.why || '') : stripAmt(a.why);
    const amt = priv ? amtLine(x) : '';
    return `▪ ${x.name}(${x.code}) ${RISK_TAG(a.type)}｜风险等级 ${lvlName(x.level)}｜申报估算（未经逐笔成交确认）\n` +
      `  【${a.type}】${t}\n` +
      `  依据：${w}` + (amt ? '\n' + amt : '');
  };
  // 尾注：私密通道已开就明说"金额已显示、仅本人可见"，没开就沿用"不显示金额"的旧说法。
  const pushTail = () => (_priv()
    ? '\n（含成本/金额/股数：本条只发你的私密机器人）'
    : '\n（本推送只报风险与动作；成本、金额、股数不在消息中显示，详见面板「我的持仓」）');

  // la 轮：两份去重表都改为「内存视图 + 落盘持久」（初始化时从 _pushState 恢复），
  // 重启后 30 分钟窗口照常有效，冷启动不再重放同一条风控。
  const pushed = new Map(Object.entries(_pushState.rep).map(([k, v]) => [k, Number(v) || 0]));   // "type:code" -> ts   （按固定间隔重复提醒，如止损/回撤≥5%）
  const oncePushed = new Set(_pushState.once.map(String)); // "type:code"        （只提醒一次，如到止盈线、回撤 3%~5%）
  let busy = false;
  async function watch() {
    if (busy || !(HOLD.items || []).length) return;
    busy = true;
    try {
      const r = await compute(true);
      // 无论是否推送都实时刷新面板（手机端能实时看到估值与建议变动）
      sseSendEdit('holding', {
        ...DECLARED_RECORD,
        time: r.time, level: r.level,
        items: r.items.map(i => ({ code: i.code, name: i.name, level: i.level, acts: (i.acts || []).map(a => a.type) }))
      });
      // A closed delivery window cannot consume a once or repetition key.
      if (!_inDataWindow() || noticeBasis.get(r)?.gen!==_gen) return;
      const confirmedContext=readConfirmedPositionContext();
      const suppressed=x=>x.legacyNotificationSuppressed||notificationContext(x.code,confirmedContext).legacyNotificationSuppressed;
      const now = Date.now();
      const fired = [];
      // 「只提醒一次」的类型：条件消失（回到阈值内）就清除标记，下次再触发可以再提醒
      // 静音中的票不进 curOnce → 它的"已提醒过"标记会被清掉，解除静音后能重新提醒
      // 周末不开盘：止盈/回撤这类"该落袋"的提醒周末不打扰，止损/清仓等风险类照常
      const _wd = _nowDate().getDay();
      const weekend = (_wd === 0 || _wd === 6);
      const weekendSkip = t => weekend && (t === '止盈' || t === '回撤提醒' || t === '回撤止盈');
      const previousPushed = new Map(pushed), previousOnce = new Set(oncePushed);
      const restoreDedupe=()=>{
        pushed.clear(); for (const [key, value] of previousPushed) pushed.set(key, value);
        oncePushed.clear(); for (const key of previousOnce) oncePushed.add(key);
      };
      let _stateDirty = false;
      const byCode=new Map(r.items.map(x=>[x.code,x]));
      for(const key of previousOnce){
        const [type,code]=key.split(':'),x=byCode.get(code);
        if(!x||x.muted||(!weekendSkip(type)&&!suppressed(x)&&
           !(x.acts||[]).some(a=>a.type===type&&a.once)&&mayRearm(r,x,type,_nowDate().getTime()))){
          oncePushed.delete(key);_stateDirty=true;
        }
      }
      for (const x of r.items) {
        if (x.muted||suppressed(x)) continue;   // Keep facts; the confirmed-position monitor owns its external alerts.
        for (const a of (x.acts || [])) {
          if (weekendSkip(a.type)) continue;   // 周末不提醒止盈/回撤
          if (!pushable(a)||!currentBasis(r,x,a.type,_nowDate().getTime())) continue;          // quiet=只面板；加仓靠 once 走一次性提醒
          const key = a.type + ':' + x.code;
          if (a.once) {                          // 到止盈线 / 回撤 3%~5%：只提醒一次
            if (oncePushed.has(key)) continue;
            oncePushed.add(key); _stateDirty = true;
          } else {                               // 止损/减仓/清仓/风险/回撤≥5%：30 分钟去重
            if (now - (pushed.get(key) || 0) < 30 * 60000) continue;
            pushed.set(key, now); _stateDirty = true;
          }
          fired.push({ x, a });
        }
      }
      if (_stateDirty && !savePushState()) {
        // No dispatch occurred. Restore the original in-memory dedupe view so
        // a storage recovery can retry this event instead of suppressing it.
        restoreDedupe();
        return {ok:false, reason:'holding-notice-state-save-failed', fired:0};
      }
      if (!fired.length) return;
      const dispatch=prepareNotices(r,fired,false,(removed,remaining)=>{
        if(!remaining)restoreDedupe();
        else for(const {x,a} of removed){
          const key=a.type+':'+x.code;
          if(a.once){if(previousOnce.has(key))oncePushed.add(key);else oncePushed.delete(key);}
          else if(previousPushed.has(key))pushed.set(key,previousPushed.get(key));
          else pushed.delete(key);
        }
        if(savePushState())return true;
        restoreDedupe();
        return false;
      });
      if(!dispatch.fired)return dispatch;
      pushAll(dispatch.message, false, { private: true });
    } catch {
      // Delivery may already have started. Never claim zero sends or retry here.
      console.error('[holdings] 持仓巡检异常，本轮结果未核实');
      return {ok:false,reason:'holding-watch-failed'};
    }
    finally { busy = false; }
  }

  // 手动点「立即盯一次」时可复用：忽略30分钟去重，只看当下有没有该处理的
  async function checkNow() {
    const r = await compute(true);
    const confirmedContext=readConfirmedPositionContext();
    sseSendEdit('holding', { ...DECLARED_RECORD,time: r.time, level: r.level, items: r.items.map(i => ({ code: i.code, name: i.name, level: i.level, acts: (i.acts || []).map(a => a.type) })) });
    const urgent = [];
    // 手动巡检同样只报 urgent 动作（面板提示类的 quiet 不占手机消息额度）；静音的票跳过
    for (const x of r.items) { if (x.muted||x.legacyNotificationSuppressed||notificationContext(x.code,confirmedContext).legacyNotificationSuppressed) continue; for (const a of (x.acts || [])) if (pushable(a)&&currentBasis(r,x,a.type,_nowDate().getTime())) urgent.push({ x, a }); }
    if(!urgent.length)return {ok:true,fired:0,time:r.time};
    const dispatch=prepareNotices(r,urgent,true);
    if(!dispatch.fired)return {...dispatch,time:r.time};
    pushAll(dispatch.message, true, { private: true });
    return { ok: true, fired: dispatch.fired, time: r.time };
  }

  return {
    ops, snapshots, restore, purgeOps,   // 持仓变更记录 / 备份列表 / 一键还原 / 清空流水（HOUTAI_AUDIT_V1）
    applyRemoteRemoval, addRemoteItem, lastAddAt, lastRemoveAt,   // 线上→本地对账（治「删不干净」）
    add: addItem, update: updateItem, remove: removeItem, removeMany, clearAll,
    lock: lockItem, setLocked, setMute, setTags, PRESET_TAGS, normTags,
    setCapital, setThresholds, compute, readForDisplay, pendingDeclaration, declarationRevision, watch, checkNow, verdict,
    reserveFocus, collectFocus,
    get raw() { return HOLD; }
  };
};
