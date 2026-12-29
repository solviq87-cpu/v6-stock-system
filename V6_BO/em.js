// 东方财富及腾讯行情适配器。可访问性不代表已获自动化、存档或再分发授权。
const https = require('https');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { marketRequests, isMarketRestrictionError } = require('./src/core/market-request-governor');

// All physical attempts share the provider budget, including retries and curl.
function get(url, timeout = 10000, deadline = null) { return rawGet(url, timeout, deadline); }
const delay = ms => new Promise(r => setTimeout(r, ms));
let _emRateTriggers = 0, _emRateLastAt = 0;
function checkMarketResponse(url, status, headers) {
  try { marketRequests.checkResponse(url, status, headers); }
  catch (e) {
    if (isMarketRestrictionError(e)) { _emRateTriggers++; _emRateLastAt = Date.now(); }
    throw e;
  }
}
function classifyNetErr(msg) {
  if (/rate|限流/i.test(msg)) return 'rate';
  if (/hang up|timeout|ECONNRESET|ETIMEDOUT|ENOTFOUND|ECONNREFUSED|socket/i.test(msg)) return 'egress';
  return 'other';
}
// Console output may outlive the diagnostic window. Keep a fixed reason
// and provider context without copying supplier error text, URLs or paths.
function marketFailureClass(error){
  if(error?.rejectedBeforeStart===true&&!error.earlierDispatch)return 'not-dispatched';
  if(error?.code==='MARKET_RESTRICTED')return 'restricted';
  if(['ENOSPC','EACCES','ENOENT','EROFS','EIO'].includes(error?.code))return error.code;
  if(typeof error?.message==='string'&&/^market HTTP [1-5][0-9]{2}$/.test(error.message))return error.message;
  return classifyNetErr(typeof error?.message==='string'?error.message:'');
}
async function rawGet(url, timeout, deadline = null, recordBytes) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const remaining=deadline===null?timeout:Math.min(timeout,deadline-Date.now());
    if(remaining<=0)throw Error('重点行情主源时间已用完');
    try { return await doGet(url, remaining, deadline!==null, recordBytes); }
    catch (e) {
      // The governor describes the last attempt. Keep any earlier wire
      // failure in this logical read visible if a retry was refused locally.
      if(attempt>0&&e?.rejectedBeforeStart===true)Object.defineProperty(e,'earlierDispatch',{value:true});
      if (e && e.code === 'MARKET_RESTRICTED') throw e;
      if (isMarketRestrictionError(e) || classifyNetErr(String(e && e.message)) !== 'egress' || attempt === 2) throw e;
      const wait=300 * (attempt + 1) + Math.floor(Math.random() * 300);
      if(deadline!==null&&Date.now()+wait>=deadline)throw e;
      await delay(wait);
    }
  }
}

// 🔴 关键：Node 19+ 的 https.globalAgent 默认 keepAlive:true + LIFO 调度，
//    会优先复用「最近用过的」socket。东财 CDN 会关掉空闲长连接，复用到已关闭的
//    socket 就直接 socket hang up —— 实测交易时段约一半请求栽在这上面。
//    显式禁用 keep-alive，每次新建连接，断连率显著下降。
const EM_AGENT = new https.Agent({ keepAlive: false, maxSockets: 1, family: 4 });

function usesMarketProxy(env = {}) {
  // Node's native https client does not consume these proxy settings. Let the
  // existing bounded curl transport consume them, including NO_PROXY, unchanged.
  return ['https_proxy', 'HTTPS_PROXY', 'all_proxy', 'ALL_PROXY'].some(key =>
    typeof env[key] === 'string' && env[key].trim().length > 0);
}

// Process-local transport provenance. Neither supplier fields nor restored
// rows can supply this witness. Order separates starts within one clock tick.
const wireMarks=new WeakMap();
let wireSequence=0;
function startWire(attempt,kind){
  const startedAt=attempt?.start(kind);
  return Number.isSafeInteger(startedAt)&&startedAt>0?{startedAt,order:++wireSequence}:null;
}
function markWire(value,mark){
  if(mark&&value&&typeof value==='object')wireMarks.set(value,mark);
  return value;
}
// Queue time is part of a focus attempt's budget. Preserve the original
// per-transport timeouts for all background and on-demand consumers.
const FOCUS_EM_TIMEOUT=2500,FOCUS_TX_TIMEOUT=4000;
function focusAdmission(ms,queueMs=1500) {
  const focusStartedAt=Date.now();
  // Both quote routes can share a provider with a five-worker sweep.
  // Request the next fair slot without changing its rate or queue deadline.
  return {focus:true,focusStartedAt,deadline:focusStartedAt+ms,signal:AbortSignal.timeout(Math.min(ms,queueMs))};
}
function wireBudget(ms,admission) {
  if(!admission)return ms;
  const now=Date.now();
  if(admission.focusStartedAt!=null&&!sameFocusPeriod(admission.focusStartedAt,now))
    throw Object.assign(Error('重点行情已跨时段'),{rejectedBeforeStart:true});
  const left=Math.min(ms,admission.deadline-now);
  if(left<=0)throw Error('重点行情请求时间已用完');
  return left;
}
function nodeGetBytes(url, timeout = 10000, headers = {}, admission) {
  // Cancel only a still-queued focus read. Once admitted, the transport
  // completes under its own timeout and reports restrictions as usual.
  if (usesMarketProxy(typeof process === 'object' ? process.env : {})) {
    return curlGet(url, timeout, headers.Referer || headers.referer, true, admission);
  }
  return marketRequests.run(url, attempt => new Promise((resolve, reject) => {
    timeout=wireBudget(timeout,admission);
    let req,timer,settled=false;
    const finish=(error,bytes)=>{if(settled)return;attempt?.endWire?.();settled=true;clearTimeout(timer);error?reject(error):resolve(bytes);};
    const abort=error=>{finish(error);req?.destroy(error);};
    // Socket idle timeouts do not bound a lookup or connection that never
    // obtains a socket. Keep the original budget for the complete attempt.
    timer=setTimeout(()=>abort(new Error('market timeout')),timeout);
    try{
    const wire=startWire(attempt,'node-https');
    req = https.get(url, {
      family: 4, agent: EM_AGENT, headers, timeout
    }, res => {
      attempt?.response(res.statusCode);
      try { checkMarketResponse(url, res.statusCode, res.headers); }
      catch (e) { res.resume(); abort(e); return; }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume(); abort(new Error('market HTTP ' + res.statusCode)); return;
      }
      const chunks = [];
      let size = 0;
      res.on('data', d => {
        if(settled)return;
        size += d.length;
        if (size > 8e6) { abort(new Error('market response too large')); return; }
        chunks.push(d);
      });
      res.on('error', error=>finish(error));
      res.on('aborted', () => finish(new Error('market response aborted')));
      res.on('end', () => {if(!settled){attempt?.endWire?.();finish(null,markWire(Buffer.concat(chunks),wire));}});
    });}catch(error){finish(error);return;}
    req.on('timeout', () => abort(new Error('market timeout')));
    req.on('error', error=>finish(error));
  }),admission);
}
async function doGet(url, timeout = 10000, focus = false, recordBytes) {
  const bytes = await nodeGetBytes(url, timeout, {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    'Referer': 'https://quote.eastmoney.com/', 'Connection': 'close'
  },focus?focusAdmission(timeout):undefined);
  recordBytes?.('eastmoney', Buffer.from(bytes), Date.now());
  const text = bytes.toString('utf8');
  const m = text.match(/^\w*\((.*)\);?\s*$/s);
  try { return markWire(JSON.parse(m ? m[1] : text),wireMarks.get(bytes)); }
  catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e; throw new Error('bad market json'); }
}

/* Portions adapted from https://github.com/caolan/async/blob/85fb18f3d319d14d893ec24648929ff0eb908768/lib/internal/eachOfLimit.js
Copyright (c) 2010-2018 Caolan McMahon

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/
// 并发受限的批量执行
async function pool(items, worker, limit = 6) {
  // Adapted from async v3.2.6 eachOfLimit (MIT, notice above).
  // Promise settlement replaces callback guards. Close admission on error,
  // but keep the caller's slot until the final active receipt is accounted for.
  const {singleAttempt=false,admit,observe}=arguments[3]||{};
  if(observe){observe.started++;observe.active++;}
  const ret = new Array(items.length);
  let cursor=0, running=0, done=false, failure, failed=false;
  function stop(error){
    if(failed)return;
    failed=true;failure=error;done=true;
    if(observe&&error?.code==='MARKET_RESTRICTED'){
      observe.restricted++;
      observe.draining++;
    }
  }
  async function run(idx){
    for(let attempt=0;attempt<2&&!failed;attempt++){
      try { ret[idx]=await worker(items[idx],idx);return; }
      catch(error){
        if(singleAttempt||error?.code==='MARKET_RESTRICTED'){
          stop(error);
          return;
        }
        if(attempt===1)ret[idx]=null;
        else if(!failed)await delay(500);
      }
    }
  }
  await new Promise(resolve=>{
    function replenish(){
      while(running<limit&&!done){
        if(cursor>=items.length||(admit&&!admit(items[cursor]))){done=true;break;}
        running++;
        run(cursor++).then(finish,error=>{
          stop(error);
          finish();
        });
      }
      if(!running)resolve();
    }
    function finish(){running--;replenish();}
    replenish();
  });
  if(observe){
    observe.active--;
    if(failed&&failure?.code==='MARKET_RESTRICTED')observe.draining--;
  }
  if(failed)throw failure;
  return ret;
}

// ── 并发请求合并（inflight dedup）────────────────────────────────────────────
// 2026-10-06 修（新角度：异步竞态 / 同一份数据被重复打）。
//   全项目有 9 处 fetchKline、3 处 ensureSectorStocks（**全是裸调用不 await**，天然并发）、
//   2 处 ensureStockBoards，多个定时器在同一秒里要【同一份数据】是常态：
//     · 补涨龙 / 启动前埋伏 / 新闻关联 会拉同一个板块的成分股
//     · 大单扫描 与 板块刷新 会补同一批票的题材
//     · 回验 / 打分 / 模拟盘 会要同一只票的 K 线
//   而 em.js 里**没有任何请求合并** → N 路同时要就是 N 次网络，全部计入同一条限流计数。
//   ax 那轮刚给 fetchBoardStocks 加了退避（实测它被自己打封了一整天，补涨龙/启动前埋伏
//   整栏 0 输出），但退避只治「失败后继续猛打」，治不了「同一份数据被重复打」——
//   后者才是请求量的大头，也是把 IP 打封的主要推力。
// 做法：同一个 key 的并发请求复用同一个 Promise，落地（成功或失败）即注销。
//   ⚠️ 必须在 finally 里注销：失败时不注销会让这个 key 永久占着，之后所有请求都复用
//      一个已经 reject 的 Promise → 这只票/这个板块被永久判死，比重复请求严重得多。
//   ⚠️ 只合并「入参完全相同」的请求：days 不同就是不同的数据，不能混。
const _inflight = new Map();
const _inflightObserved={calls:0,reused:0,producers:0};
const _batchObserved={started:0,active:0,draining:0,restricted:0,historyDuplicates:0};
function dedup(key, fn) {
  _inflightObserved.calls++;
  const hit = _inflight.get(key);
  if (hit) {_inflightObserved.reused++;return hit;}
  _inflightObserved.producers++;
  // Register before the producer starts, while preserving its original
  // synchronous start. A synchronous throw settles the same registered flight.
  let resolveFlight, rejectFlight;
  const p = new Promise((resolve,reject)=>{resolveFlight=resolve;rejectFlight=reject;}).finally(()=>{
    if (_inflight.get(key) === p) _inflight.delete(key);
  });
  _inflight.set(key,p);
  try { resolveFlight(fn()); } catch(error) { rejectFlight(error); }
  return p;
}
const inflightSize = () => _inflight.size;   // 供测试/面板观测并发去重效果

const EM = 'https://push2.eastmoney.com';
const EMH = 'https://push2his.eastmoney.com';
const EMX = 'https://push2ex.eastmoney.com';

// 🔴 实测（2026-09-28 交易时段）：东财 push2/clist 在开盘期间约 50% 随机重置连接（socket hang up），
//    且与请求频率无关（间隔加到 300ms/8s 反而失败更多），是服务端侧的不稳定，不是 IP 限流。
//    旧逻辑「任一分页失败 → 整轮抛错 → 降级新浪」因此极度脆弱：新浪备用源在集合竞价期间
//    price/open 全是 0，一降级竞价统计就整个变空。
//    新逻辑三原则：① 部分成功即采用（拿到多少用多少） ② 每页独立重试 ③ 实在不够用腾讯批量补价。
const UNIVERSE_CACHE = path.join(__dirname, '.universe_cache.json');
const FULL_MIN_OK = 4000;   // 达到这个条数才认为全量拉取成功（⛔ 实测新浪 hs_a 全量=4600只含北交所；东财盘中部分页仅~2900~3200，必须高于此阈值才接受，否则会被部分页误当全集）
const FULL_MIN_USE = 800;   // 低于这个条数才认为彻底失败

function fetchAllStocks() {
  const options=arguments[0];
  return dedup('allStocks', () => fetchAllStocksOnce(options));
}

async function fetchAllStocksOnce() {
  const options=arguments[0];
  // A verified exchange roster replaces only the undated list request. It
  // supplies identities, never quotes, an inferred clock or a trading grant.
  const roster=options?.roster, start=Date.now();
  const listed=roster?.codes instanceof Set&&roster.codes.size>=FULL_MIN_OK&&roster.codes.size<=6000&&
    roster.changes?.status!=='differences-pending'&&Number.isSafeInteger(roster.receivedAt)&&roster.receivedAt<=start&&
    roster.day===new Date(start+28800000).toISOString().slice(0,10)&&
    roster.day===new Date(roster.receivedAt+28800000).toISOString().slice(0,10)&&
    [...roster.codes].every(c=>typeof c==='string'&&/^\d{6}$/.test(c))?[...roster.codes]:null;
  // ⛔ 2026-10-09 修（用户第4次投诉"市场温度只有2900只"）：
  //    根因 = 东财全A分页盘中约50%随机断连，只拿到~29页≈3190只，而旧代码 FULL_MIN_OK=2500
  //    把这份【部分页】当"全量"接受并写进 universe → 全市场广度永远只有~2900~3200只。
  //    修法：① 新浪 hs_a（沪深A+北交所全集，交易时段稳定、不受东财随机断连影响）改为【首选】全量源；
  //          ② FULL_MIN_OK 提到 4800，东财部分页不再被误判为全量；
  //          ③ 东财降为兜底，腾讯补价兜底。
  //    数据准确性：新浪 HQ 为实时行情标准源，pct/现价/流通市值均准确；北交所(8/4/92)一并纳入（全量）。
  let best = [], lastErr = null, restriction = null;
  // ① 首选：新浪全A（含北交所，全量、稳定）
  try {
    const s = listed ? [] : await fetchAllStocksSina();
    // This endpoint supplies a security list and undated price observations.
    // Complete coverage does not supply an original quote clock. Keep the
    // list for scope and let the existing independent quote fallback run.
    if (s && s.length >= FULL_MIN_OK) saveUniverse(s.map(x => x.code));
    if (s && s.length) {
      best = s;
      if(s.length<FULL_MIN_OK)console.error('[em] 新浪全A仅 ' + s.length + ' 只（不足' + FULL_MIN_OK + '），转东财兜底');
    }
  } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') restriction ||= e; console.error('[em] 新浪全A异常，转东财:', marketFailureClass(e)); }

  // ② 东财只跑一轮，分页器自带缺页重试。保留两路中覆盖较大的单源快照。
  let eastmoney = [];
  const stream=!!listed&&options?.incremental===true&&typeof options.onBatch==='function';
  const primaryStart=Date.now();
  const partial={};
  try {
    eastmoney = (await fetchAllStocksEM({partial,probeFirst:!!listed&&options?.incremental===true,
      ...(stream?{scope:new Set(listed),onBatch:options.onBatch}:{})})) || [];
    if (eastmoney.length >= FULL_MIN_OK && !listed && !options?.incremental) return eastmoney;
  } catch (e) {
    if (e?.code==='MARKET_RESTRICTED') {
      restriction ||= e;
      eastmoney=partial.rows||[];
    }
    lastErr=e;
  }
  if (eastmoney.length > best.length) best = eastmoney;
  // Bind the original attempt to this roster. A deduplicated caller with
  // no receipt cannot claim that the fallback rescued a primary miss.
  if(listed&&options?.onPrimary)options.onPrimary(eastmoney,roster,primaryStart,Date.now(),
    partial.probeHeld||(lastErr?'failed':'returned'));
  // ③ 腾讯使用已缓存的代码清单补价。资金字段仍以东财原记录为依据。
  if (listed || best.length || fs.existsSync(UNIVERSE_CACHE)) {
    try {
      const filled = await fetchAllStocksTx(eastmoney, best, stream?{...options,primaryStreamed:true}:options, listed, error=>{
        if(error?.code==='MARKET_RESTRICTED')restriction ||= error;
        console.error('[em] 腾讯补价失败，保留已核对主源');
      });
      // Once the roster owns scope, an empty filtered set is authoritative.
      // Raw pages may include duplicates and securities outside that scope.
      if(listed)best=filled||[];
      if (filled && filled.length >= FULL_MIN_OK) return filled;
      // The merged rows include original observations for missing codes.
      // A rescue or conflict can change evidence without adding a symbol.
      if (!listed && filled?.length && filled.length >= best.length) best = filled;
    } catch (e) {
      if(listed)best=[];
      if (e && e.code === 'MARKET_RESTRICTED') restriction ||= e;
      console.error('[em] 腾讯补价失败:', marketFailureClass(e));
    }
  }
  // A replay-verified exchange archive already supplies the complete
  // membership. An undated full list cannot fill its remaining quote gaps.
  // Preserve the existing list recovery for unverified legacy inventories.
  if (listed && roster.identity?.verifiedMembership !== true && best.length < FULL_MIN_USE && !restriction) {
    try {
      // A larger undated list can extend scope, never replace a dated
      // observation or import a security outside the verified roster.
      const observed=new Map(best.filter(r=>roster.codes.has(r.code)).map(r=>[r.code,r]));
      for(const row of await fetchAllStocksSina()||[]){
        if(roster.codes.has(row.code)&&!observed.has(row.code))observed.set(row.code,row);
      }
      best=listed.filter(code=>observed.has(code)).map(code=>observed.get(code));
    }
    catch(e){ if(e?.code==='MARKET_RESTRICTED')restriction=e; }
  }
  if (best.length >= FULL_MIN_USE) { console.error('[em] 全A仅取到 ' + best.length + ' 只，降级使用'); return best; }
  console.error('[em] 全A全渠道失败:', lastErr ? marketFailureClass(lastErr) : '样本不足');
  if (!best.length && restriction) throw restriction;
  return best;
}

// ⛔ 铁律③ 落盘失败不许静默（2026-10-28 数据源轮）：.universe_cache.json 是「全A代码全集」的唯一落盘，
//    东财分页不全时 ③「缓存全集 + 腾讯批量补价」这条兜底链**完全依赖它** —— 写失败会让兜底静默失效，
//    表现为全A快照只剩部分票（历史上"市场温度只有2900只"就是这类断链），却没有任何日志能说明为什么。
//    调用频率极低（每次全量刷新成功仅 1 次，非逐票循环），故直接留痕、无需限频。
function saveUniverse(codes) {
  try { fs.writeFileSync(UNIVERSE_CACHE, JSON.stringify(codes)); }
  catch (e) { console.error('[em] ⛔ 全A全集缓存写盘失败（东财不全时的补价兜底链将失效）:', marketFailureClass(e)); }
}
function loadUniverse() {
  try {
    if (!fs.existsSync(UNIVERSE_CACHE)) return [];   // 首次启动尚无缓存——正常状态，不打日志免噪音
    const a = JSON.parse(fs.readFileSync(UNIVERSE_CACHE, 'utf8'));
    return Array.isArray(a) ? a : [];
  } catch (e) {
    console.error('[em] ⛔ 全A全集缓存损坏/读取失败（东财不全时的补价兜底链将失效）:', marketFailureClass(e));
    return [];
  }
}

const EM_PAGE_URL = pn => `${EM}/api/qt/clist/get?pn=${pn}&pz=100&po=1&np=1&fltt=2&invt=2&fid=f20` +
  `&fs=m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23` +
  `&fields=f12,f13,f14,f2,f3,f5,f6,f8,f15,f16,f17,f18,f20,f21,f22,f26,f62,f184,f124,f10,f11,f66,f69,f72,f75,f78,f81,f84,f87`;
const EM_PAGES = 60;

// ① 并发抢页：交易时段东财约 50% 随机断连，串行 56 页要 30 秒以上；
//    先 5 路并发把大部分页拿到，再串行补漏 —— 部分成功即采用，绝不整轮作废。
// Keep both public observations behind the veto, without nesting or
// copying unrelated provider payloads. A third repetition cannot clear it.
function conflictPair(a,b){
 if(a.sourceConflict===true&&Array.isArray(a.quoteConflictEvidence))return a.quoteConflictEvidence;
 return [a,b].map(r=>({code:r.code,price:r.price,priceBasis:r.priceBasis,quoteSource:r.quoteSource,
  quoteAt:r.quoteAt,receivedAt:r.receivedAt,pct:r.pct,volume:r.volume,volumeUnit:r.volumeUnit,volumeShares:r.volumeShares,sharesPerLot:r.sharesPerLot,
  amount:r.amount,amountMethod:r.amountMethod,amountUnit:r.amountUnit,turnover:r.turnover,preClose:r.preClose,
  open:r.open,high:r.high,low:r.low,floatCap:r.floatCap,mktcap:r.mktcap,...require('./src/core/stock-measurements').providerWitness(r),
  mainPct:r.mainPct,mainInflow:r.mainInflow,fundsSource:r.fundsSource,fundsMethod:r.fundsMethod,
  fundsUnit:r.fundsUnit,fundsSourceTimestamp:r.fundsSourceTimestamp,fundsRetrievedAt:r.fundsRetrievedAt}));
}
// Use the detail view's canonical units and field witnesses. A missing
// intermediate packet cannot erase a zero or create a synthetic record.
function duplicateEvidence(witnesses,previous,row){
 let compare=witnesses.get(row.code);
 if(!compare){
  const standard=require('./src/core/stock-measurements').comparisonWitnesses(previous);
  // Only compare the same provider's additional raw fields. Two inconsistent
  // packages cannot be treated as identical. A price clock never dates funds.
  const extras=new Map();
  const checkExtras=r=>{
    if(r.quoteSource!=='eastmoney')return null;
    for(const key of ['speed','volumeRatio','fiveMinuteChangePct','mainInflow','mainPct','superNet','bigNet','midNet','smallNet','superPct','bigPct','midPct','smallPct']){
      if(!Number.isFinite(r[key]))continue;
      const first=extras.get(key);
      if(!first){extras.set(key,r);continue;}
      if(first[key]!==r[key])return [first,r];
    }
    return null;
  };
  checkExtras(previous);
  compare=r=>standard(r)||checkExtras(r);
  witnesses.set(row.code,compare);
 }
 return compare(row);
}
async function fetchAllStocksEM() {
  const CONC = 5;
  const T0 = Date.now();
  const BUDGET = 120000;                      // 60页在共享1秒预算下仍有完成机会；到期不再派页
  const left = () => BUDGET - (Date.now() - T0);
  const pages = new Array(EM_PAGES).fill(null);
  let total = 0, cursor = 0, consecutiveFailures = 0, stopped = false;
  // A local outage stops this sweep, retaining earlier receipts for the
  // fallback. Supplier denials and unavailable cooldown state still propagate.
  async function loadPage(i,timeout,attempts,probe=false,repairRound=0){
    const startedAt=Date.now();
    let data;
    try{data=await getPaged(EM_PAGE_URL(i+1),timeout,attempts);}
    catch(e){
      // Close admission before awaiting the failure receipt, not after it.
      if(e?.code==='MARKET_RESTRICTED'||e?.restrictionOrigin==='transport-circuit')stopped=true;
      // The first roster probe has a single admission. If refused by the
      // local breaker no request was sent. A later page can have prior tries.
      const held=!probe?null:e?.restrictionOrigin==='transport-circuit'?'circuit-held':
        e?.rejectedBeforeStart===true?'admission-held':null;
      if(held&&stream?.partial)stream.partial.probeHeld=held;
      if(stream?.scope&&stream.onBatch)await stream.onBatch([],{provider:'eastmoney',page:i+1,startedAt,
        ...(repairRound?{repairRound,newCodes:[]}:{}),receivedAt:null,attemptEndedAt:Date.now(),outcome:held||(e?.code==='MARKET_RESTRICTED'?'restricted':'failed')});
      if(e?.restrictionOrigin==='transport-circuit'){stopped=true;return;}
      if(probe||e?.code==='MARKET_RESTRICTED')throw e;
      if((!total||i<Math.ceil(total/100))&&++consecutiveFailures>=4)stopped=true;
      return;
    }
    return recordPage(i,data,startedAt,repairRound);
  }
  const validCode=c=>typeof c==='string'&&/^\d{6}$/.test(c);
  const observed=new Map(),witnesses=new Map(),denied=new Set(),deadlines=new Map();
  const belongs=row=>validCode(row?.f12)&&eastmoneyQuoteMarketMatches(row);
  const tick=x=>Number.isSafeInteger(x?.quoteAt)&&x.quoteAt>0&&x.quoteAt<=x.receivedAt?x.quoteAt:0;
  const stream=arguments[0];
  // Take the final primary observations only after all admitted pages drain.
  // Streamed winners alone omit same-tick disputes. Keep the restriction
  // intact and the partial result out of the universe cache.
  function restricted(error){
    if(error?.code==='MARKET_RESTRICTED'&&stream?.partial){
      const now=Date.now();
      stream.partial.rows=Array.from(observed.values(),row=>batchQuoteAtPublication(row,now));
    }
    throw error;
  }
  const recordPage = (i, j, startedAt, repairRound) => {
    const added=repairRound?new Set():null;
    const receivedAt=Date.now();
    // A later page may contradict a previously visible tick. Send its
    // identity on the same callback, never a rejected price or raw payload.
    const withdrawn=[];
    function revoke(code,key){
      denied.add(key);
      const prior=observed.get(code);
      if(prior&&code+'|'+prior.quoteAt===key){
        if(stream?.scope?.has(code))withdrawn.push({code,quoteAt:prior.quoteAt});
        observed.delete(code);witnesses.delete(code);
      }
    }
    const receipt=(rows,outcome)=>stream?.scope&&stream.onBatch?
      stream.onBatch(rows,{provider:'eastmoney',startedAt,receivedAt,page:i+1,attemptEndedAt:receivedAt,outcome,
        ...(withdrawn.length?{withdrawn}:{}),
        ...(added?{repairRound,newCodes:rows.filter(r=>added.has(r.code)).map(r=>r.code)}:{}),
        sourceRows:Array.isArray(j?.data?.diff)?j.data.diff.length:null}):undefined;
    if (j && (invalidSpotPayload(j)||invalidSpotPayload(j.data))) {
      // A later failed page can withdraw a duplicate, never a different tick.
      if(Array.isArray(j.data?.diff)){
        const {sourceQuoteTimeSeconds}=require('./src/core/market-snapshot-quote-time');
        for(const row of j.data.diff)if(belongs(row))revoke(row.f12,row.f12+'|'+sourceQuoteTimeSeconds(row.f124));
      }
      if(++consecutiveFailures>=4)stopped=true;
      return receipt([],'invalid');
    }
    if (Array.isArray(j?.data?.diff) && j.data.diff.length) {
      const batch=eastmoneySpotRows(j.data.diff,{receivedAt,envelope:[j,j.data],denied,deadlines,
        matches:belongs,noteInvalid:revoke});
      const reported=Number(j.data.total);
      if(Number.isSafeInteger(reported)&&reported>0)total=Math.max(total,reported);
      if(!batch.length){if(++consecutiveFailures>=4)stopped=true;return receipt([],'invalid');}
      const changed=new Set();
      for(const row of batch){
        const previous=observed.get(row.code);
        if(!previous)added?.add(row.code);
        if(!previous||tick(row)>tick(previous)){witnesses.delete(row.code);observed.set(row.code,row);}
        else if(tick(row)===tick(previous)&&!previous.sourceConflict){
          const pair=duplicateEvidence(witnesses,previous,row);
          if(pair||row.price!==previous.price||row.priceBasis!==previous.priceBasis)
           observed.set(row.code,{...previous,sourceConflict:true,quoteConflictEvidence:conflictPair(...(pair||[previous,row])),canTrade:false,canNotify:false});
          else{
            const merged=require('./src/core/quote-observation-view').supplementQuoteFields(previous,row,Date.now(),'base-analysis');
            observed.set(row.code,row.validUntil<(merged.validUntil??Infinity)?{...merged,validUntil:row.validUntil}:merged);
          }
        }
        if(previous!==observed.get(row.code))changed.add(row.code);
      }
      // Sorted pages can shift between attempts. Keep every observed identity,
      // including rows displaced by a shorter repair. The per-code book above
      // still owns timestamps, supplements and conflict resolution.
      const ids=pages[i]??=new Set();
      for(const row of batch)ids.add(row.code);
      consecutiveFailures = 0;
      if(stream?.scope&&stream.onBatch){
        // Only final reconciliation can publish a complete universe.
        const winners=[...changed].filter(code=>stream.scope.has(code)).map(code=>observed.get(code))
          .filter(row=>{
            if(!row.sourceConflict)return true;
            withdrawn.push({code:row.code,quoteAt:row.quoteAt});
            return false;
          });
        return receipt(winners.map(row=>({...row})),winners.length?'returned':'no-winner');
      }
    }else{
      if((!total||i<Math.ceil(total/100))&&++consecutiveFailures>=4)stopped=true;
      return receipt([],Array.isArray(j?.data?.diff)?'empty':'invalid');
    }
  };
  // When the day's roster is already known, check the first page before
  // queuing 5 workers with retries. A dead list endpoint should not occupy
  // the shared request queue ahead of the prices. Keep normal gap repair
  // when the supplier actually responds.
  if(arguments[0]?.probeFirst){
    await loadPage(0,5000,1,true);
    if(!pages[0])return [];
    cursor=1;
  }
  // getPaged owns all transport retries. Recheck the live page count and
  // remaining time before each admission, including after an early probe.
  await pool(Array.from({length:EM_PAGES-cursor},(_,i)=>i+cursor),
    i=>loadPage(i,5000,2),CONC,{singleAttempt:true,observe:_batchObserved,
      admit:i=>!stopped&&(!total||i<Math.ceil(total/100))&&left()>=2000}).catch(restricted);

  // A cross-page overlap after repair is harmless only when the unique
  // count agrees and every expected page contributed its required scope.
  const covered=()=>total>0&&total<=EM_PAGES*100&&observed.size===total&&
    pages.slice(0,Math.ceil(total/100)).every((ids,i)=>ids&&ids.size>=Math.min(100,total-i*100));

  // ② 串行补漏（最多 2 轮，只补真正需要的页，超预算就收工）
  for (let round = 0; round < 2 && left() > 2000 && !stopped; round++) {
    const needPages = total ? Math.min(EM_PAGES, Math.ceil(total / 100)) : EM_PAGES;
    const miss = [];
    const assigned=new Set();
    for(let i=0;i<needPages;i++){
      const ids=pages[i];
      if(!ids){miss.push(i);continue;}
      const expected=total?Math.min(100,total-i*100):null;
      if((expected!==null&&ids.size<expected)||Array.from(ids).some(code=>assigned.has(code)))miss.push(i);
      for(const code of ids)assigned.add(code);
    }
    if (!miss.length || covered()) break;
    for (const i of miss) {
      if (left() < 1500 || stopped || covered()) break;
      await loadPage(i,6000,3,false,round+1).catch(restricted);
      await delay(60);
    }
  }
  const codes=new Set();
  for(const page of pages)if(page)for(const code of page)codes.add(code);
  const out=Array.from(codes,code=>observed.get(code)).filter(Boolean);
  // Each page has its own receipt. Waiting for page 60 must never renew page 1.
  const now=Date.now();
  const rows = out.map(row=>batchQuoteAtPublication(row,now));
  console.error('[em] 东财全A分页：拿到 ' + rows.length + '/' + (total || '?') + ' 条');
  if (rows.length >= FULL_MIN_OK && covered() && !stopped) saveUniverse(rows.map(x => x.code));
  return rows;
}

// 分页每次重试也进入同一供应商预算；限制响应立即停止本轮。
async function getPaged(url, timeout = 9000, attempts = 3) {
  let last = null;
  for (let att = 0; att < attempts; att++) {
    try { return await doGet(url, timeout); }
    catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e; last = e; if (att < attempts - 1) await delay(120 + att * 120); }
  }
  throw last;
}

// 腾讯批量快照补价：拿东财已到手的代码 + 磁盘缓存的全集，向腾讯取整场行情
async function fetchAllStocksTx(base, universeRows = base) {
  const validCode = code => typeof code === 'string' && /^\d{6}$/.test(code);
  const hasConflict = row => row?.sourceConflict === true || row?.quoteSourceConflict === true || row?.conflict === true ||
    row?.quoteStatus === 'conflict' || row?.evidenceStatus === 'conflict';
  const supplied = [...(universeRows || []), ...(base || [])].map(row => row?.code).filter(validCode);
  const options=arguments[2],listed=arguments[3];
  let codes = listed ? [...listed] : [...new Set(supplied)];
  if (codes.length < FULL_MIN_OK) codes = [...new Set([...codes, ...loadUniverse().filter(validCode)])];
  if (codes.length < 1000) return [];
  codes = codes.slice(0, 6000);
  // Reuse only native, current quote rows. Unknown-date list prices still need a quote.
  const emMap = new Map(),witnesses=new Map();
  const time=r=>Number.isSafeInteger(r.quoteAt)&&r.quoteAt>0&&Number.isSafeInteger(r.receivedAt)&&
      r.quoteAt<=r.receivedAt&&r.receivedAt<=Date.now()?r.quoteAt:0;
  // Pagination can repeat a security. A later page is not proof of a
  // later original tick. Preserve same-tick disagreement across all copies.
  for(const x of base||[]){
    if(!validCode(x?.code))continue;
    const prev=emMap.get(x.code);
    if(!prev){emMap.set(x.code,x);continue;}
    const before=time(prev),next=time(x);
    if(next>before){witnesses.delete(x.code);emMap.set(x.code,x);continue;}
    if(next<before)continue;
    const pair=duplicateEvidence(witnesses,prev,x);
    if(pair||hasConflict(prev)||hasConflict(x)||prev.price!==x.price||prev.priceBasis!==x.priceBasis){
      emMap.set(x.code,{...prev,sourceConflict:true,quoteConflictEvidence:hasConflict(prev)?conflictPair(prev,x):hasConflict(x)?conflictPair(x,prev):conflictPair(...(pair||[prev,x])),canTrade:false,canNotify:false});
    }else{
      emMap.set(x.code,require('./src/core/quote-observation-view').supplementQuoteFields(prev,x,Date.now(),'base-analysis'));
    }
  }
  const originalMap = new Map();
  for(const row of [...(universeRows||[]),...emMap.values()])if(validCode(row?.code))originalMap.set(row.code,row);
  const now = Date.now();
  const quotes = new Map();
  for (const code of codes) {
    const row = emMap.get(code);
    if (row?.quoteSource === 'eastmoney' && !hasConflict(row) && (require('./src/core/quote-observation-view').baseQuoteEligibility(row,now).eligible ||
        (!require('./src/core/market-snapshot-quote-time').chinaMarketWindowHint(now).continuousTradingWindowHint &&
         batchQuoteAtPublication(row,now).quoteFreshness==='recent-unverified')) &&
        Number.isFinite(row.pct)) quotes.set(code, row);
  }
  const missing = codes.filter(code => !quotes.has(code));
  if(quotes.size&&options?.onBatch&&!options.primaryStreamed)await options.onBatch([...quotes.values()]);
  const onSpareFailure=arguments[4];
  let rows=[];
  if(missing.length){
    // A limit on a later block cannot erase earlier, separately completed
    // responses. Preserve them only for this acquisition and recheck at publish.
    let completedBlocks;
    const readOptions=options?.incremental&&typeof onSpareFailure==='function'?
      {...options,onRestrictedPrefix:prefix=>{completedBlocks=prefix;},
        // Complete the price row before the corresponding batch reaches
        // evaluation. Publication will retain the same two receipt IDs.
        completeFields:(row,at)=>{
          const other=emMap.get(row.code);
          return other?require('./src/core/quote-observation-view').supplementQuoteFields(row,other,at,'base-analysis'):row;
        }}:options;
    try{rows=await fetchBatchSnapshotTx(missing,readOptions);}
    catch(error){
      // Complete the same deduplication and publication checks even on failure.
      // The outer acquisition still propagates a restriction without usable rows.
      if(typeof onSpareFailure!=='function')throw error;
      onSpareFailure(error);
      if(error?.code==='MARKET_RESTRICTED'&&completedBlocks)rows=completedBlocks;
    }
  }
  for(const row of rows||[]){
    if(quotes.has(row.code))continue;
    const primary=emMap.get(row.code);
    // A spare copy cannot clear a known contradiction at the same instant.
    if(hasConflict(primary)&&Number.isSafeInteger(primary.quoteAt)&&
       (!Number.isSafeInteger(row.quoteAt)||row.quoteAt<=primary.quoteAt))continue;
    // Missing percent does not erase an observed price. A delayed
    // fallback must not roll the clock backwards or launder a conflict.
    if(primary&&Number.isFinite(primary.price)&&primary.price>0&&time(primary)>0){
      if(time(row)<time(primary)){
        quotes.set(row.code,{...primary,canTrade:false,canNotify:false});
        continue;
      }
      const pair=time(row)===time(primary)&&duplicateEvidence(witnesses,primary,row);
      if(time(row)===time(primary)&&(pair||primary.price!==row.price||primary.priceBasis!==row.priceBasis)){
        quotes.set(row.code,{...primary,sourceConflict:true,quoteConflictEvidence:conflictPair(...(pair||[primary,row])),canTrade:false,canNotify:false});
        continue;
      }
    }
    quotes.set(row.code,row);
  }
  // Retained row stamps never change. Reassess freshness after all batches finish.
  const completedAt = Date.now();
  return codes.filter(code => quotes.has(code)||originalMap.has(code)).map(code => {
    // Missing quotes remain original observations, with their own unknown or
    // stale clock. Never shrink the scanned scope or borrow a sibling's time.
    const r = quotes.get(code)||originalMap.get(code);
    const current = batchQuoteAtPublication(r, completedAt);
    // The full-A display keeps the dated contradictory observation, without
    // renewing its quality or use permissions at a later publication time.
    if (hasConflict(r)) Object.assign(current, {quoteFreshness:'unknown',canTrade:false});
    const quote = {...current, canNotify: current.canTrade && current.canNotify === true,
      quoteMissingReason: hasConflict(r) ? 'conflicting-quote-evidence' : current.quoteFreshness === 'recent-unverified' ? null : current.quoteFreshness};
    if (r === emMap.get(code)) return quote;
    // Keep receipt-only fund observations on their own clock. A Tencent price never renews them.
    const e = emMap.get(r.code);
    if (!e || hasConflict(e)||hasConflict(quote)) return quote;
    const supplemented=require('./src/core/quote-observation-view').supplementQuoteFields(quote,e,completedAt,'base-analysis');
    if (e.fundsRetrievedAt!=null&&(!Number.isSafeInteger(e.fundsRetrievedAt)||e.fundsRetrievedAt<=0||e.fundsRetrievedAt>completedAt||
        new Date(e.fundsRetrievedAt+28800000).toISOString().slice(0,10)!==new Date(completedAt+28800000).toISOString().slice(0,10)))return supplemented;
    const toObservedNumber = v => {
      if (v === null || v === undefined) return null;
      if (typeof v === 'string' && v.trim() === '') return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    return {
      ...supplemented,
      ...Object.fromEntries(['superNet','bigNet','midNet','smallNet','superPct','bigPct','midPct','smallPct']
        .map(key=>[key,toObservedNumber(e[key])])),
      mainInflow: toObservedNumber(e.mainInflow),
      mainPct: toObservedNumber(e.mainPct),
      fundsSource: e.fundsSource || null, fundsMethod: e.fundsMethod || null,
      fundsRetrievedAt: e.fundsRetrievedAt ?? null, fundsSourceTimestamp: e.fundsSourceTimestamp ?? null,
      fundsUnit:e.fundsUnit||null,
      listedDate: toObservedNumber(e.listedDate)
    };
  });
}

// Eastmoney encodes Shenzhen and Beijing stocks in the same market namespace.
// A missing legacy field supplies no independent market witness.
function eastmoneyQuoteMarketId(code) {
  return txMarket(code)==='sh'?1:0;
}
function eastmoneyQuoteMarketMatches(row) {
  const expected=eastmoneyQuoteMarketId(row.f12);
  return row.f13==null||row.f13===expected||row.f13===String(expected);
}
// Check Eastmoney spot and isolated auction data before provider metadata is stripped.
// Missing provenance never grants permission. An explicit failure vetoes this
// envelope only, or this instrument only when the flag belongs to a diff row.
function invalidSpotPayload(value,provider='eastmoney',receivedAt) {
  if(!value)return false;
  if(value.ok===false||value.success===false||value.rc!=null&&value.rc!==0&&value.rc!=='0')return true;
  if(['canTrade','canNotify'].some(k=>value[k]!==undefined&&value[k]!==true)||
     ['status','state'].some(k=>typeof value[k]==='string'&&/^(?:error|failed|rejected|unavailable|invalid)$/i.test(value[k].trim())))return true;
  const {quoteSourceIsLiveObservation,quoteSourceAllowsUse}=require('./src/core/quote-observation-view');
  // Normalize only after checking explicit restrictions. Otherwise projecting
  // f12/f124 drops any conflicting owner or provider clock attached to a tick.
  if(value.baseAnalysisAllowed!==undefined&&value.baseAnalysisAllowed!==true)return true;
  // Both fltt=2 projections publish f5 in lots and f6 in CNY. Do not
  // silently relabel another unit or market when constructing the quote.
  if(provider==='eastmoney'&&(value.volumeUnit!=null&&value.volumeUnit!=='lots'||
     value.amountUnit!=null&&value.amountUnit!=='CNY'))return true;
  if(provider==='eastmoney'&&value.f12!=null){
    if(value.eastmoneyMarketId!=null){
      if(typeof value.f12!=='string')return true;
      const market=eastmoneyQuoteMarketId(value.f12);
      if(value.eastmoneyMarketId!==market&&value.eastmoneyMarketId!==String(market))return true;
    }
    if((value.symbol!=null||value.code!=null||value.market!=null||value.exchange!=null)&&
       !require('./src/strategy/kline-bar-validation').barOwnersMatch({code:value.f12,feed:{source:provider}},[value]))return true;
    if(value.day!=null||value.tradeDate!=null||value.quoteAt!=null||value.sourceAt!=null||
       value.receivedAt!=null||value.knownAt!=null){
      const tick=require('./src/core/market-snapshot-quote-time').sourceQuoteTimeSeconds(value.f124);
      if(tick==null||!Number.isSafeInteger(receivedAt)||value.quoteAt!=null&&value.quoteAt!==tick)return true;
      const day=require('./src/core/a-share-calendar').aShareCalendarDate(tick);
      if(value.day!=null&&value.day!==day||value.tradeDate!=null&&value.tradeDate!==day)return true;
      const source=value.sourceAt??tick,received=value.receivedAt??receivedAt,known=value.knownAt??receivedAt;
      if(![source,received,known].every(Number.isSafeInteger)||source<tick||
         received<source||known<received||known>receivedAt)return true;
    }
  }
  // Compare each declaration with the contacted feed. Two consistent but
  // foreign aliases must not authenticate each other. A separate funds
  // stream is not a quote declaration.
  const source=value.source!==value.fundsSource?value.source:null;
  if ([value.quoteSource,value.quoteProvider,source,value.provider].some(label=>label!=null &&
      !quoteSourceIsLiveObservation({quoteSource:provider,quoteProvider:label})))return true;
  const wire=value.quoteSource==null&&(source!=null||value.quoteProvider!=null)
    ? {...value,quoteSource:source??provider} : value;
  return !quoteSourceAllowsUse(wire);
}
// Page, ordinary batch and monitored reads must enforce the same supplier
// declarations before any projection drops the original envelope. A page
// repair shares only the denied tick identities and their earliest deadlines.
function eastmoneySpotRows(data,{matches,envelope,receivedAt,monitor=false,wire,noteInvalid,
  denied=new Set(),deadlines=new Map()}) {
  const rows=[];
  const {quoteConstraints,quoteConstraintsBlock,quoteReceiptLayers}=require('./src/core/quote-observation-view');
  const {sourceQuoteTimeSeconds}=require('./src/core/market-snapshot-quote-time');
  const {aShareCalendarDate}=require('./src/core/a-share-calendar');
  const declaredLimits=(source,row)=>{
    const {code,quoteAt,quoteSource}=row;
    // Bind the outer declarations before using the stock as the reference
    // for its nested receipts. No wrapper may supply a different owner/time.
    if(quoteAt==null||[source.code,source.symbol].some(v=>v!=null&&v!==code)||
       source.quoteAt!=null&&source.quoteAt!==quoteAt)return null;
    const limits=quoteConstraints({...source,code,quoteAt,quoteSource,receivedAt,price:row.price});
    if(quoteConstraintsBlock(limits,receivedAt)||limits.canNotify===false)return null;
    for(const {part} of quoteReceiptLayers(source)){
      if(part!==source&&invalidSpotPayload({quoteAt,...part},quoteSource,receivedAt))return null;
      if(['authorized','available','usable','valid','complete','currentSourceConfirmed']
          .some(k=>part[k]===false)||part.quoteScreeningVeto===true||
         [part.day,part.tradeDate,part.sourceTradeDate].some(v=>v!=null&&v!==aShareCalendarDate(quoteAt)))return null;
      if([part.receivedAt,part.sourceAt,part.sourceTimestamp,part.firstObservedAt].some(v=>v!=null)){
        const time=v=>quoteConstraints({quoteAt,observedAt:v}).quoteAvailableAt;
        const receipt=part.receivedAt==null?receivedAt:time(part.receivedAt);
        if(!(receipt>=quoteAt&&receipt<=receivedAt)||
           part.receivedAt!=null&&part.knownAt!=null&&!(time(part.knownAt)>=receipt))return null;
        for(const stamp of [part.sourceAt,part.sourceTimestamp,part.firstObservedAt]){
          if(stamp==null)continue;
          const at=time(stamp);
          if(!(at>=quoteAt&&at<=receipt))return null;
        }
      }
    }
    return limits;
  };
  for(const d of data){
    if(!matches(d))continue;
    const key=d.f12+'|'+sourceQuoteTimeSeconds(d.f124);
    if(invalidSpotPayload(d,'eastmoney',receivedAt)){
      noteInvalid?.(d.f12,key);
      denied.add(key);
      continue;
    }
    const row=normalizeStock(d,{receivedAt,envelope});
    if(monitor&&['f2','f5','f6','f18','f124'].some(k=>row.fieldIssues?.[k])){
      noteInvalid?.(d.f12,key);denied.add(key);continue;
    }
    // One supplier instant can appear more than once. Keep its strictest
    // original receipt across copies and before projecting to spot fields.
    // Ordinary batch diagnostics retain undated observations as unknown.
    // The monitored path still requires an original timestamp.
    if(monitor||row.quoteAt!=null)for(const source of [...envelope,d]){
      const limits=declaredLimits(source,row);
      if(!limits){noteInvalid?.(d.f12,key);denied.add(key);break;}
      else if(limits.validUntil!=null)deadlines.set(key,Math.min(deadlines.get(key)??Infinity,limits.validUntil));
    }
    rows.push({key,row});
  }
  return rows.filter(({key})=>!denied.has(key)).map(({key,row})=>{
    if(deadlines.has(key))row.validUntil=deadlines.get(key);
    return wire?markWire(row,wire):row;
  });
}
function normalizeStock(d, receipt) {
  // Array.map passes an index here; only an explicit receipt object supplies the shared time.
  const receivedAt = receipt?.receivedAt ?? Date.now();
  let quoteAt = require('./src/core/market-snapshot-quote-time').sourceQuoteTimeSeconds(d.f124);
  // The fltt=2 contract supplies JSON numbers. Preserve nulls and real zeroes;
  // record only the registered field name and observed type for unexpected shapes.
  let fieldIssues;
  // The original fltt=2 row is authoritative. A wrapper may veto a
  // measurement but cannot provide a missing value, unit, clock or price.
  const {quoteReceiptLayers,measurementIssues}=require('./src/core/quote-observation-view');
  const flag=(field,reason)=>{(fieldIssues ||= {})[field]=reason;};
  for(const source of [...(receipt?.envelope||[]),d]){
    const layers=quoteReceiptLayers(source);
    if(!layers){flag('f2','invalid');continue;}
    const m=measurementIssues(source);
    if(m.pctStatus)flag('f3',m.pctStatus);
    if(m.volumeStatus)flag('f5',m.volumeStatus);
    if(m.amountStatus)flag('f6',m.amountStatus);
    if(m.turnoverStatus)flag('f8',m.turnoverStatus);
    if(m.floatCapStatus)flag('f21',m.floatCapStatus);
    for(const {part} of layers){
      if(part.fieldIssues?.f2||part.priceConflict!==undefined&&part.priceConflict!==false||
         [part.price,part.currentPrice].some(v=>v!=null&&v!==d.f2))flag('f2','conflict');
      if(part.fieldIssues?.f124){flag('f124','invalid');quoteAt=null;}
      if(part.fieldIssues?.f18||part.preClose!=null&&part.preClose!==d.f18)flag('f18','conflict');
      if(part.volumeUnitConflict===true||part.volume!=null&&part.volume!==d.f5||
         part.volumeShares!=null&&(!Number.isFinite(d.f5)||part.volumeShares!==d.f5*100))flag('f5','conflict');
      if([part.amount,part.amountYuan].some(v=>v!=null&&v!==d.f6))flag('f6','conflict');
    }
  }
  function numeric(field) {
    if(fieldIssues?.[field])return null;
    const raw = d[field];
    if (raw == null || raw === '-') return null;
    if (Number.isFinite(raw)) return raw;
    (fieldIssues ||= {})[field] = Array.isArray(raw) ? 'array' : typeof raw;
    return null;
  }
  const price = numeric('f2');
  if (d.f124 != null && d.f124 !== '-' && quoteAt === null)
    (fieldIssues ||= {}).f124 = Array.isArray(d.f124) ? 'array' : typeof d.f124;
  // These are original spot prices, as in the Tencent batch adapter. Preserve
  // that basis at ingestion so later radar reviews can freeze the original price.
  const observation = batchQuoteAtPublication({price,quoteSource:'eastmoney',priceBasis:'unadjusted',quoteAt,receivedAt,canTrade:true},receivedAt);
  return {
    code: d.f12, name: d.f14, eastmoneyMarketId:d.f13==null?null:Number(d.f13),
    price, pct: numeric('f3'),
    volume: numeric('f5'), volumeUnit:'lots', amount: numeric('f6'), amountUnit:'CNY', amountMethod:'reported',
    turnover: numeric('f8'),
    high: numeric('f15'), low: numeric('f16'), open: numeric('f17'), preClose: numeric('f18'),
    mktcap: numeric('f20'), floatCap: numeric('f21'), speed: numeric('f22'),
    // AKShare stock_hist_em.py @46b622e: three separately reported fields.
    volumeRatio:numeric('f10'),fiveMinuteChangePct:numeric('f11'),
    speedStatus:Number.isFinite(d.f22)?'reported':d.f22==null||d.f22==='-'?'missing':'invalid',
    ...(fieldIssues ? {fieldIssues} : {}),
    listedDate: d.f26,                // 上市日期 yyyymmdd
    mainInflow: observedFlowNumber(d.f62), mainPct: observedFlowNumber(d.f184),
    ...orderSizeFields(d),
    fundsSource: 'eastmoney', fundsMethod: 'vendor-order-size-estimate',fundsUnit:'CNY',
    fundsRetrievedAt: receivedAt, fundsSourceTimestamp: null, // 价格时间不能冒充资金原时点
    ...observation, baseAnalysisAllowed:true, quoteMode:'public-live-unverified',
    tradeDate:quoteAt?new Date(quoteAt+28800000).toISOString().slice(0,10):null,
    canNotify:observation.canTrade,
    quoteMissingReason:quoteAt===null?'source-time-unavailable':observation.quoteFreshness==='recent-unverified'?null:observation.quoteFreshness
  };
}

// Vendor order-size estimates are not investor identities. Missing values stay unknown.
function observedFlowNumber(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
// Same order-size schema as the existing batch flow adapter. Price time
// must never be assigned to these vendor estimates.
function orderSizeFields(d){
 return {
  superNet: observedFlowNumber(d.f66), superPct: observedFlowNumber(d.f69),
  bigNet: observedFlowNumber(d.f72), bigPct: observedFlowNumber(d.f75),
  midNet: observedFlowNumber(d.f78), midPct: observedFlowNumber(d.f81),
  smallNet: observedFlowNumber(d.f84), smallPct: observedFlowNumber(d.f87)
 };
}
function observedFlowCount(value) {
  const number = observedFlowNumber(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}
// A single contradictory duplicate invalidates that identifier's observation.
// Equal duplicates are harmless transport repetitions, not additional funds.
function uniqueFlowRows(response,retrievedAt,include,project){
  const {currentFlowMetadataOK,currentFlowOwnerOK}=require('./src/core/fund-batch-coverage');
  if(!currentFlowMetadataOK(response,retrievedAt)||!currentFlowMetadataOK(response.data,retrievedAt))return [];
  const accepted=new Map(),conflicts=new Set();
  for(const raw of response.data.diff){
    if(typeof raw?.f12!=='string'||!include(raw)||conflicts.has(raw.f12))continue;
    if(!currentFlowMetadataOK(raw,retrievedAt)||!currentFlowOwnerOK(raw)||
       ['mainNetInflow','mainInflow','mainInflowYuan','netInflowYuan','today'].some(k=>
         raw[k]!=null&&raw[k]!==observedFlowNumber(raw.f62))){
      accepted.delete(raw.f12);conflicts.add(raw.f12);continue;
    }
    const row=project(raw);
    const old=accepted.get(row.code);
    if(old&&JSON.stringify(old)!==JSON.stringify(row)){accepted.delete(row.code);conflicts.add(row.code);}
    else if(!old)accepted.set(row.code,row);
  }
  return [...accepted.values()];
}
function flowProvenance(retrievedAt) {
  return { source: 'eastmoney', upstream: 'eastmoney',
    fundsMethod: 'vendor-order-size-estimate', fundsUnit:'CNY', unit:'CNY',
    retrievedAt, sourceTimestamp: null, tradeDate:null, mode:'vendor-order-size-estimate',
    freshness:'unknown', missingReason:'missing-original-funds-time',canTrade:false,canNotify:false };
}

// 板块资金流。t:2 行业板块, t:3 概念板块
async function fetchSectorFlow(type) {
  const u = `${EM}/api/qt/clist/get?pn=1&pz=500&po=1&np=1&fltt=2&invt=2&fid=f62` +
    `&fs=m:90+t:${type}` +
    `&fields=f12,f14,f2,f3,f62,f66,f72,f104,f105,f128,f136,f140,f141`;
  const j = await get(u);
  if (!Array.isArray(j?.data?.diff)) return [];
  const retrievedAt = Date.now();
  return uniqueFlowRows(j,retrievedAt,d=>/^BK\d+$/.test(d.f12)&&typeof d.f14==='string'&&d.f14.trim(),d => {
    const upCount = observedFlowCount(d.f104), downCount = observedFlowCount(d.f105);
    return {
      code: d.f12, name: d.f14, pct: observedFlowNumber(d.f3),
      mainInflow: observedFlowNumber(d.f62), superInflow: observedFlowNumber(d.f66),
      bigInflow: observedFlowNumber(d.f72), upCount, downCount,
      // f105 is declining stocks, not total membership; flat/unquoted members are unknown.
      observedDirectionalCount: upCount !== null && downCount !== null ? upCount + downCount : null,
      totalCount: null,
      leader: d.f128, leaderCode: d.f140, leaderPct: observedFlowNumber(d.f136),
      ...flowProvenance(retrievedAt)
    };
  });
}

// 板块成分股（东财行业/概念板块 fs=b:BK代码）：补涨龙候选池来源
// 注：新浪板块仅49个大类，与东财细分板块名对不上，故补涨龙改走东财成分股（自带主力资金）
// ⚠️ 2026-09-29 实测：push2/clist 在某些网络环境下 Node 通道会连续 socket hang up
//    （代理人 refund 时东财侧直接断连，重试 3 次全挂），一旦挂掉，
//    依赖它的「补涨龙」和「板块效应·启动前埋伏」两个模块整天零输出 ——
//    这正是"今天涨停的你没有在涨停前就发现"的直接原因之一。
//    现在 Node 失败后自动走 curl 子进程（与 fflow 接口同款策略），两条路都不通才认输。
// ⛔ 板块成分股接口限流退避（2026-10-06 修）
// 背景（线上实测）：补涨龙一轮拉 8 个板块、启动前埋伏 6 个、新闻板块十几个，
//   每 8 分钟一轮 → 东财一旦开始限流，这里**没有任何退避**，照旧每轮猛打十几个请求，
//   等于自己把 IP 往死里封：限流 → 继续打 → 封得更久 → 两个模块整天零输出
//   （日志里满屏「成分股拉取失败」，面板上补涨龙/启动前埋伏两个栏位一整天是空的）。
//   竞价那路早就有 EM_BACKOFF，唯独这路漏了 —— 同一个数据源，待遇必须一致。
// 现在：连续失败就整体退避（阶梯 30s→60s→…→封顶 300s），期间直接快速失败不打网络，
//   恢复后自动回到正常频率。宁可这段时间栏目空着，也不能把数据源打封一整天。
const BOARD_BACKOFF = { fail: 0, until: 0 };
const boardBackoffLeft = () => Math.max(0, BOARD_BACKOFF.until - Date.now());
// ── 本地缓存反查兜底（2026-10-28 数据源轮，用户「有问题就修」）──────────────
// 根因：fetchBoardStocks 的「两条通道」（Node get / curl 子进程）都打同一个 push2.eastmoney.com，
//   host 一挂就全挂 —— 违反多源铁律「≥2 备选源链」。2026-10-28 实测 push2 整域拒连（http=000），
//   补涨龙/启动前埋伏双双 0 条（功能损伤实锤）。
// 兜底：stockBoards.json 是此前成功从东财拉取的「个股→板块归属」落盘（2314 只，随包发布、重启不丢），
//   反转即得板块→成分股。实测 BK0567（股权激励）可反查 91 只。名称从 stocks_snapshot.json 补。
// ⛔ 判不出不硬判：价格/资金字段留 null（不填 0），标注 stale:true 由调用方决定是否采用。
// ⛔ 只做兜底不做主源：东财可达时永远优先走实时数据。
function _boardMembersFromLocalCache(bkCode, num) {
  try {
    const f = path.join(__dirname, 'stockBoards.json');
    const arr = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!Array.isArray(arr) || !arr.length) return [];
    let nameMap = {};
    try {
      const sf = path.join(__dirname, 'stocks_snapshot.json');
      const sj = JSON.parse(fs.readFileSync(sf, 'utf8'));
      for (const r of (sj.rows || [])) { if (r.code && r.name) nameMap[r.code] = r.name; }
    } catch (e) { /* 名称拿不到就留空，不拦 */ }
    const out = [];
    for (const entry of arr) {
      const code = Array.isArray(entry) ? entry[0] : null;
      const data = Array.isArray(entry) ? entry[1] : null;
      if (!code || !data) continue;
      const boards = data.boards || [];
      if (boards.some(b => b && b.code === bkCode)) {
        out.push({ code, name: nameMap[code] || '', price: null, pct: null, amount: null, turnover: null, mainInflow: null, mainPct: null, stale: true, source: 'local-cache', receivedAt: Number.isFinite(data.time) ? data.time : null });
        if (out.length >= num) break;
      }
    }
    return out;
  } catch (e) { return []; }
}
async function fetchBoardStocks(bkCode, num = 50) {
  return dedup(`b:${bkCode}:${num}`, () => _fetchBoardStocksCore(bkCode, num));
}
async function _fetchBoardStocksCore(bkCode, num = 50) {
  if (boardBackoffLeft() > 0) {
    throw new Error(`board 退避中（${Math.round(boardBackoffLeft() / 1000)}s）`);
  }
  const u = `${EM}/api/qt/clist/get?pn=1&pz=${num}&po=1&np=1&fltt=2&invt=2&fid=f3` +
    `&fs=b:${bkCode}&fields=f12,f14,f2,f3,f6,f8,f62,f184,f124`;
  const parse = j => {
    if (!j || !j.data || !j.data.diff) return [];
    const receivedAt = Date.now();
    const {membershipFields}=require('./src/core/board-pool-evidence');
    return j.data.diff.map(d => ({
      code: d.f12, name: d.f14, price: observedFlowNumber(d.f2), pct: observedFlowNumber(d.f3),
      amount: observedFlowNumber(d.f6), turnover: observedFlowNumber(d.f8),
      mainInflow: observedFlowNumber(d.f62), mainPct: observedFlowNumber(d.f184),
      ...membershipFields(j,d,bkCode,receivedAt)
    }));
  };
  let gotResp = false;
  try {
    const j = await get(u);
    if (j) gotResp = true;
    const r = parse(j);
    if (r.length) { BOARD_BACKOFF.fail = 0; BOARD_BACKOFF.until = 0; return r; }
  } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e;}
  try {
    const j = await curlGet(u, 10000);
    if (j) gotResp = true;
    const r = parse(j);
    if (r.length) { BOARD_BACKOFF.fail = 0; BOARD_BACKOFF.until = 0; return r; }
  } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e;}
  // 东财两条传输都拿不到 → 本地缓存反查兜底（stockBoards.json 反转，随包落盘、重启不丢）
  const cached = _boardMembersFromLocalCache(bkCode, num);
  if (cached && cached.length) {
    _srcWarn(`board-cache:${bkCode}`, `东财成分股${gotResp ? '返回空' : '不可达'}，本地缓存反查兜底 ${cached.length} 只（stale）`);
    return cached;
  }
  // 全部源链都拿不到 → 记一次失败并退避；阶梯退避，封顶 5 分钟
  BOARD_BACKOFF.fail++;
  BOARD_BACKOFF.until = Date.now() + Math.min(BOARD_BACKOFF.fail * 30, 300) * 1000;
  console.log(`[board] ${bkCode} 全部源链失败（东财×2+本地缓存，连续${BOARD_BACKOFF.fail}次），退避 ${Math.round((BOARD_BACKOFF.until - Date.now()) / 1000)}s 后再试`);
  throw new Error('board ' + bkCode + ' 成分股全部源链失败');
}

// ── 数据源「静默失败」统一留痕（铁律③：兜底不许静默 / 判出不硬判）──────────────
// 多条源链共用：每个 tag 独立 60 秒限频 + 累计计数。
//   限频是必须的——这些源链多在全A循环/高频轮询里被调用，不限频会刷出几千行同款
//   日志，反而把真正的报错淹没（沿用 _emKlineBad「由通转断才打日志」的既有做法）。
// ⛔ 只加日志，不改任何返回语义：该返回 [] 仍返回 []、该返回 null 仍返回 null、
//   该返回 '' 仍返回 ''，绝不因为留痕就改成填 0 / 填假数据。留痕的目的是让下游能
//   区分「确实没有」与「拉不到」，而不是替下游做判断。
const _srcWarnT = Object.create(null);
function _srcWarn(tag, msg) {
  try {
    const now = Date.now();
    const s = _srcWarnT[tag] || (_srcWarnT[tag] = { n: 0, lastAt: 0 });
    s.n++;
    if (now - s.lastAt < 60000) return;
    s.lastAt = now;
    console.warn(`[em] ⚠️ ${tag}（累计 ${s.n} 次）：${msg}`);
  } catch (e) { /* 留痕本身绝不允许影响取数主流程 */ }
}

// 涨停池（含连板数/封单/炸板/行业）— 东财主源，挂了自动切同花顺
//
// ⚠️ 2026-10-02 修：原来这条是东财单源，一旦 EMX 不通就是静默空数组
//    （调用方用 Promise.allSettled 包着，reject 也被吞成 null），
//    直接后果：复盘首行「涨停几只+连板梯队+最高板+主线+封单最强」整天没有，
//    「板块效应/连板梯队/题材归类」三个模块同时零输出。现在补同花顺兜底。
async function fetchZTPool(date) {
  const normalizeDate = value => {
    const raw=String(value??''),iso=/^\d{8}$/.test(raw)?raw.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'):raw;
    return /^\d{4}-\d{2}-\d{2}$/.test(iso)&&Number.isFinite(Date.parse(iso))&&new Date(iso).toISOString().slice(0,10)===iso?iso:null;
  };
  const requestedDate=normalizeDate(date);
  if(!requestedDate)return [];
  const u = `${EMX}/getTopicZTPool?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt` +
    `&Pageindex=0&pagesize=1000&sort=fbt%3Aasc&date=${date}`;
  const parse = j => {
    if (!j || !j.data || !Array.isArray(j.data.pool)) return null;
    const requestedDay = String(date || '').replace(/-/g, '');
    const providerDay = String(j.data.qdate || '').replace(/-/g, '');
    if (!/^\d{8}$/.test(providerDay) || providerDay !== requestedDay) return null;
    const tradeDate=requestedDate,receivedAt=Date.now();
    // Keep provider total separately from returned rows; HTTP success is not completeness.
    const reported = j.data.tc;
    const poolEvidence = {source:'em', scope:'eastmoney-limit-up-pool',
      tradeDate:/^\d{8}$/.test(providerDay) ? providerDay : null,
      requestedDay, receivedAt,
      reportedCount:Number.isSafeInteger(reported) && reported >= 0 ? reported : null,
      returnedCount:j.data.pool.length,
      uniqueCount:new Set(j.data.pool.map(d => d && d.c).filter(c => /^\d{6}$/.test(c || ''))).size};
    // Provider blanks are not zero observations. A multi-day window is not a ladder level.
    const observed = v => {
      if (typeof v !== 'number' && !(typeof v === 'string' && /^\d+(?:\.\d+)?$/.test(v.trim()))) return null;
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? n : null;
    };
    const count = (v,min=0) => {
      const n = observed(v);
      return Number.isSafeInteger(n) && n >= min ? n : null;
    };
    const sealTime = v => {
      const time = String(v).padStart(6,'0');
      return /^(?:09|1[0-4])[0-5]\d[0-5]\d$|^150000$/.test(time) ? time : null;
    };
    const rows = j.data.pool.map(d => ({
      poolEvidence,
      code: d.c, name: d.n, price: observed(d.p)>0 ? Number(d.p)/1000 : null, pct: observed(d.zdp),
      amount: observed(d.amount), floatCap: observed(d.ltsz), totalCap: observed(d.tshare), turnover: observed(d.hs),
      limitUpCount: count(d.lbc,1), sealAmount: observed(d.fund), breakCount: count(d.zbc),
      sector: d.hybk, streak: count(d.zttj?.days,1), firstSeal: sealTime(d.fbt),
      src: 'em', tradeDate, sourceTradeDate: tradeDate, sourceDateStatus: 'matched', receivedAt
    }));
    rows.poolMeta = require('./src/core/limit-review-pool').auditLimitPoolRows(rows,{
      totalCount:j.data.tc,tradeDate,receivedAt});
    return rows;
  };
  let restriction = null;
  try {
    const r = parse(await get(u));
    if (r && r.length) return r;
  } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') restriction = e; }
  // Node 通道被反爬/断连 → curl 子进程（同 fetchBoardStocks 的策略）
  if (!restriction) try {
    const r = parse(await curlGet(u, 12000));
    if (r && r.length) return r;
  } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') restriction = e; }
  // 东财两条路都不通 → 同花顺涨停池
  // ⛔ 铁律③ 兜底不许静默：涨停池是全项目涨跌停计数的唯一权威源（东财封板池 tc）。
  //    三源（东财 Node 通道 → 东财 curl 通道 → 同花顺兜底）全空时返回 [] 本身是诚实的
  //    （不造假），但**原来没有任何一行日志** —— 下游无法区分「今日确实无涨停」与
  //    「三源都拉不到」，会把拉取失败直接当成「今日无涨停」，复盘/选股整片零输出。
  //    2026-10-02 补了同花顺兜底，但兜底也空时的静默没补，这里补齐。
  let t = [];
  try { t = await fetchZTPoolThs(date); } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e;
    _srcWarn('涨停池·同花顺兜底抛错', `东财双通道已不通，同花顺兜底又抛错：${marketFailureClass(e)} —— 返回空池，调用方须按「未确认」处理`);
    if (restriction) throw restriction;
    return [];
  }
  // This adapter has no supplier session field. Retain rows as unknown-date
  // observations, never turn the requested date into their source date.
  if (t.length) return t.map(row => ({...row, tradeDate: null, sourceTradeDate: null,
    sourceDateStatus: 'unknown', receivedAt: Date.now(), canTrade: false, canNotify: false}));
  _srcWarn('涨停池·三源全空', `东财 EMX 双通道 + 同花顺兜底均无数据（date=${date}）—— 返回空池，调用方须按「未确认」处理，⛔ 不可直接判今日无涨停`);
  if (restriction) throw restriction;
  return [];
}

// ⛔⛔ 跌停家数权威源（2026-10-29 用户「跌停128的依据是什么」深挖后补）：
//    摘要里的跌停数此前是 marketMood 自算 `pct<=-9.9` 一刀切 —— 20cm/30cm 票跌 9.9%+ 全被
//    误算成跌停（10-29 收盘实证：自算 128 vs 东财权威 tc=43，虚增 85 只/197%）。
//    跌停计数与涨停同一铁律：唯一权威 = 东财封板池 tc（涨停走 getTopicZTPool，跌停走
//    getTopicDTPool，两接口同 host 同 dpt 只是池子不同）。
//    只取 tc（家数）+ qdate（归属日），调用方拿不到（null）必须退回自算近似并显式标注，
//    不许拿 null 冒充 0、也不许静默用自算冒充权威。
async function fetchDTCount(date) {
  const u = `${EMX}/getTopicDTPool?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt` +
    `&Pageindex=0&pagesize=5&sort=fund%3Aasc&date=${date}`;
  const parse = j => (j && j.data && j.data.tc != null) ? { tc: +j.data.tc, qdate: j.data.qdate } : null;
  try { const r = parse(await get(u, 8000)); if (r) return r; } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e; }
  try { const r = parse(await curlGet(u, 12000)); if (r) return r; } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e; }
  _srcWarn('跌停池·双通道全空', `东财 getTopicDTPool 双通道均无数据（date=${date}）—— 返回 null，调用方退回自算近似并须标注，⛔ 不可判今日无跌停`);
  return null;
}

// ⛔ 探测「数据源最新交易日」：返回东财涨停池接口的 qdate（YYYYMMDD 纯数字）。
//    qdate 是接口自己回填的「最新有涨停数据的交易日」，比拿一只基准股 K 线末行日期更贴近
//    涨停池本身，且不依赖 K 线源的健康度（2026-10-19 实证：东财/腾讯 K 线源同时被反爬、
//    同花顺日K延迟 → dataTradeDay 用 K 线探测成 10-16，而本接口 qdate 明确返回 10-19）。
//    探测失败返回空串，调用方必须回退，绝不拿空串冒充「今天」。
async function fetchZTPoolLatestDay() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  const today = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
  const u = `${EMX}/getTopicZTPool?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt` +
    `&Pageindex=0&pagesize=1&sort=fbt%3Aasc&date=${today}`;
  let j = null;
  try { j = await get(u, 6000); } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e; }
  if (!j || !j.data || !j.data.qdate) { try { j = await curlGet(u, 12000); } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e; } }
  const q = j && j.data && j.data.qdate;
  // ⛔ 铁律③：探测失败返回空串是诚实的（绝不拿空串冒充今天），但原来一行日志都没有。
  //    归属日判不出会让调用方回退到 K 线探测（历史上因此探成 10-16 而实际是 10-19），
  //    不留痕则排查时看不到「回退是因为归属日探测本身挂了」。
  if (!q) _srcWarn('涨停池·归属日探测失败', `东财双通道（Node + curl）均未返回 qdate（today=${today}）—— 返回空串，调用方必须回退，⛔ 绝不拿空串冒充今天`);
  return q ? String(q).replace(/-/g, '') : '';
}

// ⚠️ 同花顺 high_days 是「N天M板」字符串，不是纯连板数：
//      "首板"  = 1          "2天2板" = 连续2板
//      "4天2板" = 4天里2个板（中间断过，不能当连板2用）
//    → 窗口涨停数取 M，只有明确连续才提供连板数。
function thsHighDays(s) {
  s = typeof s==='string' ? s.trim() : '';
  if (s === '首板') return { lbc: 1, days: 1, cont: true };
  const m = /^([1-9]\d*)天([1-9]\d*)板$/.exec(s);
  if (m && Number.isSafeInteger(+m[1]) && +m[2]<=+m[1])
    return { lbc: +m[2], days: +m[1], cont: +m[1] === +m[2] };
  const single = /^([1-9]\d*)连?板$/.exec(s);
  if (single && Number.isSafeInteger(+single[1]))
    return { lbc: +single[1], days: +single[1], cont: true };
  return { lbc: null, days: null, cont: null };
}

// 同花顺涨停池兜底（数据口径与东财有差异，标注 src='ths' 让调用方知道）
// 2026-10-02 实测 52/52：字段 code/name/latest(现价)/change_rate(涨跌幅)/
//   order_amount(封单额)/turnover_rate(换手%)/currency_value(流通市值)/reason_type(题材)/open_num(炸板)
// ⚠️ 两个已知差异，别当成东财数据用：
//   1) 没有成交额字段 → amount 用「流通市值 × 换手率」推算（600131 推算 4.14 亿，与量价自洽）
//   2) 没有行业字段 hybk → sector 留空，交给 server.js 的 secOfStock 四层归属去补
//   3) filter=HS,GEM2STAR 不含北交所 → 兜底时会少北交所的涨停票（东财源是全 A）
async function fetchZTPoolThs(date) {
  const d = String(date || '').replace(/-/g, '');
  if (!d) return [];
  const out = [];
  for (let page = 1; page <= 5; page++) {
    const u = 'https://data.10jqka.com.cn/dataapi/limit_up/limit_up_pool?page=' + page +
      '&limit=100&field=199112,10,9001,330324,133971,133970,1968584,3475914,9002,330329' +
      '&filter=HS,GEM2STAR&order_field=330324&order_type=0&date=' + d;
    let j = null;
    // ⛔ 铁律③：原 catch (e) { break; } 静默跳过 —— 同花顺整条兜底链挂了也一行日志没有，
    //    外层只看到空数组，分不清「同花顺也没涨停」还是「同花顺接口挂了」。
    try { j = await curlGet(u, 15000, 'https://data.10jqka.com.cn/'); } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e;
      _srcWarn('涨停池·同花顺兜底拉取失败', `第 ${page} 页请求失败：${marketFailureClass(e)}`);
      break;
    }
    const info = j && j.data && j.data.info;
    if (!Array.isArray(info) || !info.length) {
      if (page === 1) _srcWarn('涨停池·同花顺兜底无数据', `第 1 页即返回空（date=${d}）—— 可能当日确实无涨停，也可能接口改版/反爬，需人工核对`);
      break;
    }
    for (const x of info) {
      const code = String(x.code || '').trim();
      if (!code) continue;
      const hd = thsHighDays(x.high_days);
      const cap=observedFlowNumber(x.currency_value),turnover=observedFlowNumber(x.turnover_rate);
      const estimate=cap!==null&&turnover!==null&&cap>=0&&turnover>=0?cap*turnover/100:null;
      out.push({
        code, name: String(x.name || '').trim(),
        price: observedFlowNumber(x.latest), pct: observedFlowNumber(x.change_rate),
        // The original cap-times-turnover calculation is an estimate, not a
        // reported trade amount. Keep it separate from the actual amount field.
        amount: null,
        estimatedAmount: Number.isFinite(estimate)?Math.round(estimate):null,
        amountMethod:'market-cap-times-turnover-estimate',amountUnit:'CNY',
        floatCap: cap, turnover,
        limitUpCount: hd.cont === true ? hd.lbc : null, windowLimitCount: hd.lbc, streak: hd.days, streakCont: hd.cont,
        sealAmount: observedFlowNumber(x.order_amount),
        breakCount: observedFlowCount(x.open_num),
        sector: '',
        // hj2 轮：同花顺兜底源无首次封板时间字段（无 fbt）→ 显式置 null，让 nextDayLimitProb 落中性档不判。
        firstSeal: null,
        reason: String(x.reason_type || '').trim(),
        src: 'ths'
      });
    }
    if (info.length < 100) break;
  }
  if (out.length) console.warn(`[em] 涨停池走同花顺兜底 ${out.length} 只（东财 EMX 不可用）`);
  return out;
}

// ---------------- 龙虎榜（东财）+ 涨停原因（同花顺）----------------
// 2026-10-01 逐条 curl 亲验（不是猜的）：
//   · 同花顺【没有】龙虎榜：/dataapi/lhb/{lhb_list,lhb_detail,lhb_stock,ggzjl} 全 404
//   · 东财龙虎榜可用：RPT_DAILYBILLBOARD_DETAILSNEW（榜单）+ RPT_BILLBOARD_DAILYDETAILSBUY（买出席位）
//   · 同花顺涨停池带 reason_type（涨停原因/题材），9/30 实测 52/52 全有
// ⚠️ 龙虎榜是【收盘后】才公布（通常 18:00 后），盘中拿不到 —— 只能用于次日作战计划，
//    绝不能拿它给当日实时推送做判据（否则看到的是昨天的数据）。
//
// 知名游资席位关键词（公开信息，会过时）。
// ⚠️ 名录只作辅助判据：主判据是【净买额 + 该席位3日上涨概率】的量化组合，
//    名录失效也不会整体判错，只是少一条佐证。
// ⚠️ 只放【具体路名/营业部专名】，绝不放"XX分公司""XX营业部"这种宽泛词：
//    早期版本放了"上海分公司"，结果中金/中信的上海分公司（机构席位）全被判成游资 ——
//    机构与游资是两回事，跟着机构席位去做游资策略就是张冠李戴。
const WHALE_KEYS = ['桑田路', '溧阳路', '绿景路', '上塘路', '湖滨南路', '太平南路',
  '四季路', '中关村', '蛇口', '后海', '绍兴', '萧山市心', '福州湖东', '厦门湖滨',
  '宁波解放南', '杭州庆春', '深圳益田', '成都蜀金', '解放南', '庆春路', '益田路'];
// ⚠️ 东财拉萨系（团结路/东环路/金珠西路/金融城南）是**散户聚集的人气席位**，不是游资。
//    2026-09-30 实测这几席位的3日上涨概率只有 31%~42%，把它们当"大游资"去跟，
//    等于拿散户跟风冒充主力，与"不喂假数据"直接冲突 → 单列出来，只标注不采信。
const POPULAR_KEYS = ['拉萨', '团结路', '东环路', '金珠西', '金融城南'];
// 非营业部条目：科创板龙虎榜会把 "自然人/机构/中小投资者" 当席位列出，净额动辄几十亿，
// 混进判定会淹没真正的营业部信号 → 一律排除（缺真实席位 ≠ 有游资，绝不拿它凑数）。
const NON_DEPT_RE = /自然人|机构|沪股通|深股通|中小投资者|其他/;
// 判定单个席位是否算"大游资"：要么知名席位且金额够大，要么金额够大且席位胜率高。
// 返回带依据，便于在推送里写清楚"为什么算游资"，而不是丢一个黑盒结论。
function judgeWhale(d) {
  const {lhbNumber}=require('./src/core/lhb-evidence');
  const name = typeof d?.name==='string' ? d.name.trim() : '';
  const net = lhbNumber(d?.net);
  // ⚠️ 买入席位净额必须为正。实测出现过 -1.08 亿被判成游资（卖出席位混进买入明细），
  //    方向错了就是反指，宁可不判。
  if (!name || net===null || net <= 0) return { whale: false, named: false, popular: false, big: false, strong: false, net, reason: '净额非正或席位证据未知·不计' };
  if (NON_DEPT_RE.test(name)) return { whale: false, named: false, popular: false, big: false, strong: false, net, reason: '非营业部席位' };
  const popular = POPULAR_KEYS.some(k => name.indexOf(k) >= 0);
  const named = WHALE_KEYS.some(k => name.indexOf(k) >= 0);
  const big = net >= 3e7;                                   // 净买 ≥ 3000万
  // 胜率门槛提到 60%：40% 的胜率低于抛硬币，把它当"可跟随的游资"是自欺欺人
  const prob3=lhbNumber(d?.prob3);
  const strong = prob3!==null && prob3>=60 && prob3<=100;         // 该席位近3日上涨概率 ≥60%
  const whale = !popular && ((named && big) || (big && strong));
  return { whale, named, popular, big, strong, net, reason: whale ? '游资席位' : (popular ? '人气席位·非游资' : '未达门槛') };
}
// 东财龙虎榜·买入席位明细。date='YYYY-MM-DD'。返回 Map<code,{depts,netBuy,whale,whaleNames,why}>
async function fetchLhb(date, {onSeat, deadline=Infinity} = {}) {
  if (!date) return new Map();
  const {requestResearchBytes}=require('./src/core/research-curl-bytes');
  const {readLhbPages,groupLhbSeats}=require('./src/core/lhb-evidence');
  const url = n => 'https://datacenter-web.eastmoney.com/api/data/v1/get' +
    '?reportName=RPT_BILLBOARD_DAILYDETAILSBUY&columns=ALL&pageNumber=' + n +
    '&pageSize=500&sortColumns=BUY&sortTypes=-1&filter=(TRADE_DATE%3D%27' + date + '%27)';
  const batch=await readLhbPages(date,{deadline,clock:Date.now,request:(p,options)=>requestResearchBytes(url(p),options)});
  const {out,excludedSecurityCount}=groupLhbSeats(batch);
  // Do not publish a valid prefix when a later page fails.
  if(onSeat)for(const row of batch.seats)onSeat(row.raw);
  Object.defineProperty(out,'lhbEvidence',{value:Object.freeze({
    source:batch.source,requestedDate:date,sourceTradeDate:batch.tradeDate,
    receivedAt:batch.receivedAt,providerCount:batch.count,complete:batch.complete,
    excludedSecurityCount,quoteAt:null,providerPublishedAt:null,verifiedLive:false,canTrade:false
  }),enumerable:false});
  for (const v of out.values()) {
    // 只留真实营业部，且按净买额降序（买一在前）
    v.depts = v.depts.filter(d => !NON_DEPT_RE.test(d.name || '') && +(d.net || 0) > 0);
    v.depts.sort((a, b) => (b.net || 0) - (a.net || 0));
    v.whaleNames = []; v.popularNames = [];
    let hit = null;                                  // 命中的那个游资席位（名/额/胜率都取自它）
    for (const d of v.depts) {
      const j = judgeWhale(d);
      d.judge = j;
      if (j.whale) { v.whaleNames.push(d.name); if (!hit) hit = d; }
      else if (j.popular && v.popularNames.length < 2) v.popularNames.push(d.name);
    }
    v.whale = !!hit;
    v.whaleNet = hit ? hit.net : 0;
    v.whaleDept = hit ? hit.name : '';
    v.topDept = v.depts[0] ? v.depts[0].name : '';
    // ⚠️ 依据必须取自同一个席位：早期版本拿"命中席位的名"配"买一的额"，
    //    出现「华泰成都蜀金路 净买 -1.08亿」这种名字与数字对不上的假证据。
    const money = x => (x / 1e8).toFixed(2) + '亿';
    if (hit) {
      v.why = '龙虎榜「' + hit.name.slice(0, 18) + '」净买 ' + money(hit.net) +
        (hit.prob3 != null ? '，该席位3日上涨概率 ' + Math.round(hit.prob3) + '%' : '') +
        (hit.judge.named ? '（知名游资席位）' : '（大额且席位胜率高）');
    } else if (v.popularNames.length) {
      v.why = '买一为东财人气席位（' + v.popularNames[0].slice(0, 14) + '，散户聚集·跟随价值低）';
    } else if (v.depts.length) {
      v.why = '龙虎榜无游资席位（买一 ' + v.topDept.slice(0, 16) + ' 净买 ' + money(v.depts[0].net) +
        (v.depts[0].prob3 != null ? '，3日上涨概率 ' + Math.round(v.depts[0].prob3) + '%' : '') + '）';
    } else v.why = '上了龙虎榜但无营业部净买入';
  }
  return out;
}
// 同花顺涨停池：拿涨停原因/题材（reason_type）+ 连板 + 封单 + 首封时间。date='YYYYMMDD'
// ⛔ 2026-10-09 fy 轮：原来只拉 page=1 一页就收工 —— 云端实例实测只取到 12/69 只涨停原因
//    （本地同代码 69/69 全有）。涨停原因少一片 = 复盘里一片「同花顺未取到」。
//    改成与 fetchZTPoolThs 一致的分页拉取（最多 5 页 ×100），拿满为止。
async function fetchZtReason(date, {deadline=Infinity} = {}) {
  const out = new Map();
  const d = String(date || '').replace(/-/g, '');
  if (!d) return out;
  for (let page = 1; page <= 5; page++) {
    const u = 'https://data.10jqka.com.cn/dataapi/limit_up/limit_up_pool?page=' + page +       '&limit=100' +
      '&field=199112,10,9001,330324,133971,133970,1968584,3475914,9002,330329' +
      '&filter=HS,GEM2STAR&order_field=330324&order_type=0&date=' + d;
    let j = null;
    // ⛔ 铁律③：原 catch (e) { break; } 静默跳过 —— 涨停原因兜底链挂了无日志，
    //    表现为「涨停原因整列空白」，排查时查不到是接口挂还是当日无数据。
    const timeout = Math.min(15000, deadline - Date.now());
    if (timeout <= 0) break;
    try { j = await curlGet(u, timeout, 'https://data.10jqka.com.cn/'); } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e;
      _srcWarn('涨停原因·同花顺兜底拉取失败', `第 ${page} 页请求失败：${marketFailureClass(e)}`);
      break;
    }
    const info = j && j.data && j.data.info;
    if (!Array.isArray(info) || !info.length) {
      if (page === 1) _srcWarn('涨停原因·同花顺兜底无数据', `第 1 页即返回空（date=${d}）—— 可能当日无涨停，也可能接口改版/反爬，需人工核对`);
      break;
    }
    const {normalizeDay}=require('./src/core/limit-reason-evidence');
    const batchDay=normalizeDay(j.data.date),requestedDay=normalizeDay(d);
    for (const x of info) {
      const code = String(x.code || '').trim();
      if (!/^\d{6}$/.test(code)) continue;
      const lastSeal=Number(x.last_limit_up_time)*1000;
      const sealDay=Number.isSafeInteger(lastSeal)&&lastSeal>=946684800000&&lastSeal<=Date.now()
        ?new Date(lastSeal+28800000).toISOString().slice(0,10):null;
      if((batchDay&&batchDay!==requestedDay)||(sealDay&&sealDay!==requestedDay))continue;
      out.set(code, {
        name: String(x.name || '').trim(),
        reason: String(x.reason_type || '').trim(),   // 例："电力人工智能+能源数字化+股份划转完成"
        highDays: x.high_days,                        // "首板" / "2板" ...
        reasonTradeDate:batchDay||sealDay,
        sealAmount: +(x.order_amount || 0),           // 封单额(元)
        firstTime: x.first_limit_up_time ? new Date(+x.first_limit_up_time * 1000) : null
      });
    }
    if (info.length < 100) break;                     // 最后一页，不必再翻
  }
  return out;
}

// 个股所属板块（含题材概念）：spt=3 返回该股全部所属板块，用于把涨停股归到真实炒作题材而非仅行业
async function fetchStockBoards(code) {
  return dedup(`s:${code}`, () => _fetchStockBoardsCore(code));
}
async function _fetchStockBoardsCore(code) {
  const secid = (code.startsWith('6') || code.startsWith('9') && !code.startsWith('92')) ? `1.${code}` : `0.${code}`;
  const u = `${EM}/api/qt/slist/get?pn=1&pz=30&po=1&np=1&fltt=2&invt=2&spt=3` +
    `&secid=${secid}&fields=f12,f13,f14,f3`;
  const j = await get(u, 6000);
  if (!j.data || !j.data.diff) return [];
  const arr = Array.isArray(j.data.diff) ? j.data.diff : Object.values(j.data.diff);
  const receivedAt = Date.now();
  return arr.map(d => ({ code: d.f12, name: d.f14, pct: observedFlowNumber(d.f3), source: 'eastmoney', receivedAt })).filter(x => x.name);
}
// 日K线（前复权），取最近 n 天；东财限流时自动切换腾讯
// ⚠️ 东财 K 线熔断（2026-10-01）：实测 push2his 现在基本取不到数据，
//    每次都要「东财 6s 超时 ×3 次重试 + 8/16/24s 全局退避」约 **26 秒**才回落到腾讯，
//    而腾讯直连只要 ~143ms —— 全市场补齐 1480 只因此慢到几个小时都跑不完。
//    连续失败到阈值就在这段时间内**直接走腾讯**，不再白等。
let _emKlineFail = 0, _emKlineDownUntil = 0;
// The transport governor sees HTTP 200 even for an empty or malformed
// series. Let one real history read test recovery before queueing the rest.
let _emKlineGeneration = 0, _emKlineProbe = null;
const EM_KLINE_FAIL_MAX = 3, EM_KLINE_DOWN_MS = 5 * 60 * 1000;
function emKlineDown() { return Date.now() < _emKlineDownUntil; }
function _emKlineOk(generation) {
  if (generation !== _emKlineGeneration) return;
  _emKlineFail = 0;
  _emKlineDownUntil = 0;
}
function _emKlineBad(generation = _emKlineGeneration) {
  if (generation !== _emKlineGeneration) return;
  _emKlineFail++;
  if (_emKlineProbe || _emKlineFail >= EM_KLINE_FAIL_MAX) {
    // 只在「由通转断」这一刻打日志：否则全市场拉一圈要打几十行，把真正的报错淹了
    // （2026-10-01 实测：一轮 714 只刷了 29 行同样的告警）
    const wasDown = emKlineDown();
    _emKlineGeneration++;
    _emKlineDownUntil = Date.now() + EM_KLINE_DOWN_MS;
    _emKlineFail = 0;
    if (!wasDown) console.warn(`[em] 东财K线${_emKlineProbe ? '恢复探测失败' : '连续失败'+EM_KLINE_FAIL_MAX+'次'} → ${EM_KLINE_DOWN_MS / 60000}分钟内直连腾讯`);
  }
}

// ── 兜底源「当日行」守卫（2026-10-24 ks 轮）────────────────────────────────
// 根因：腾讯/同花顺兜底源会把**盘中未收盘**的当日 bar 当成收盘行写进来（实测三次：
//   10-19 六只、10-20 六只、10-23 八只。典型：920091 当日行 close 26.30 / high 26.71，
//   而真实收盘 33.51（30% 涨停）—— open/low 是对的，high/close 是截取时刻的值）。
//   这类行「自洽」：涨跌幅在限幅内、日期是今天、与前收也接得上，单看 K 线查不出来，
//   但它会静默污染形态/连板/复盘判定；更糟的是审计拿 K 线当尺子 → 反过来报「池里有错票」，
//   一次次把好池子判 FAIL（10-19/10-20/10-23 三次全是误报）。
// 判据（只在同时满足三条时才动手，宁可放过也不误杀）：
//   ① 来源是兜底源（src = tx/ths，东财源不拦）；② 已过收盘（15:05 后，盘中不校验）；
//   ③ 末行日期 = 今天，且东财全A快照（stocks_snapshot.json）新鲜（6 小时内）且含这只票。
//   → 末行 close 与快照收盘价偏差 >0.5%（且绝对差 >0.02 元，规避分币级舍入）即**丢弃当日行**，
//     历史行全保留。缺当日行由上层判「源滞后」下轮重试，比写一行假数据安全。
// ⛔⛔ 2026-10-27 le 轮（用户「每个数字可信」）：「丢弃」的副作用比收益大，改为「按快照重建」。
//   实测链路：11:01 盘中取数恰好成功 → 当日行 close=19.77（那一刻的涨停价）落盘 →
//   收盘真实 18.52 → 守卫判失真丢弃 → klineBackfill 见「无当日行」判源滞后**不写盘** →
//   缓存 mtime 冻在 11:01 永不自愈。于是 ① 池成员长期缺当日行（10-27 抽查 43 只）
//   ② 少数漏网的盘中行被审计/复盘当收盘价用（002995/002086 假漏票）。
//   根因不是判据错，是**处置方式**错：盘中有值、收盘有真值，正确做法是用东财全A快照
//   **重建**当日行（价格/量能/换手全换真值），而不是把整行删掉让自己无行可用。
//   重建前置「口径校验」：末二行 close 必须等于快照 preClose（≤0.2%）—— 前复权/除权票的
//   复权价与快照不复权价天然不同，此时一律不重建，退回原来的丢弃（宁可无行也不写错价）。
const _dayGuard = { dayKey: '', dropped: 0, rebuilt: 0, adjMismatch: 0, unverified: 0, noSnap: 0, appended: 0, lastDropped: [], lastRebuilt: [], lastAppended: [], lastAt: 0 };
let readClosingSnapshot;
function _snapRefMap() {
  readClosingSnapshot ??= require('./src/server/closing-snapshot-reference')
    .closingReference(path.join(__dirname,'stocks_snapshot.json'));
  return readClosingSnapshot();
}
// 快照 volume 单位换算到 K线行单位。东财快照是手、新浪及腾讯科创板是股；
// 无 volumeUnit 且来源未知时拒绝（返回 null），不猜单位写错 100 倍量能。
function _refVolumeInKlineUnit(rows, ref) {
  const raw = Number(ref && ref.volume);
  if (!(raw > 0)) return null;
  let refUnit = ref.volumeUnit;
  if (refUnit !== 'lots' && refUnit !== 'shares') {
    if (ref.quoteSource === 'eastmoney') refUnit = 'lots';
    else if (ref.quoteSource === 'tencent' && /^\d{6}$/.test(ref.code||''))
      refUnit = require('./src/core/public-market').tencentVolumeUnit(ref.code);
    else if (ref.quoteSource === 'sina') refUnit = 'shares';
    else return null;
  }
  const shares = refUnit === 'lots' ? raw * 100 : raw;
  return Math.round(shares / _volUnitOf(rows));
}
function _impliedAvgOk(volume, amount, low, high, rows) {
  if (!(volume > 0) || !(amount > 0)) return true; // 无成交额证据时不凭空拒绝
  const avg = amount / (volume * _volUnitOf(rows));
  return avg >= low * 0.9 && avg <= high * 1.1;
}
function _todayStr(now) {
  const d = now || new Date();   // mq 轮：允许注入时钟（补行/守卫的守门测试不许依赖真实时间）
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
// ① volume 的单位：东财 f56 是「手」，部分兜底源给「股」—— 用历史行的 amount/volume 反推均价，
//    落在该行 [low, high] 区间的那个单位才算命中（历史行是好的，只有当日行会坏，所以能当基准）。
function _volUnitOf(rows) {
  const seg = (rows || []).slice(-11, -1).filter(r => r && +r.volume > 0 && +r.amount > 0 && +r.high > 0 && +r.low > 0);
  if (!seg.length) return 100;                              // 判不出：按东财/腾讯/同花顺默认（手）
  let hand = 0, share = 0;
  for (const r of seg) {
    const avgH = (+r.amount) / ((+r.volume) * 100);          // volume 是手
    const avgS = (+r.amount) / (+r.volume);                  // volume 是股
    if (avgH >= r.low * 0.9 && avgH <= r.high * 1.1) hand++;
    if (avgS >= r.low * 0.9 && avgS <= r.high * 1.1) share++;
  }
  return hand >= share ? 100 : 1;
}
// Preserve a supplied zero. Number(null) and Number('') would manufacture it.
function observedTurnover(value) {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value))) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? +n.toFixed(2) : null;
}
// Preserve the source units and clocks separately from the converted bar.
function dayRowReference(ref){
  const fields=['code','tradeDate','quoteSource','quoteAt','receivedAt','priceBasis','quoteFreshness',
    'open','high','low','price','preClose','volume','volumeUnit','amount','amountUnit','amountMethod','turnover','pct'];
  return Object.fromEntries(fields.filter(key=>['string','number'].includes(typeof ref[key])).map(key=>[key,ref[key]]));
}
function changedDayCoverage(k) {
  // Also cover direct cache maintenance outside the provider selection loop.
  if (k.coverage) k.coverage = {...k.coverage, observed:k.rows.length,
    last:k.rows.at(-1)?.date ?? null, complete:false};
}
// ② 用东财全A快照重建当日行（价格/量能/换手全部换真值）。返回新行，判不出返回 null（调用方退回丢弃）。
function rebuildDayRow(rows, ref) {
  try {
    if (!Array.isArray(rows) || rows.length < 2 || !ref) return null;
    const last = rows[rows.length - 1], prev = rows[rows.length - 2];
    if (ref.tradeDate != null && ref.tradeDate !== last.date) return null; // 旧日快照不得冒当日收盘
    if (ref.quoteFreshness === 'stale' || ref.conflict === true || ref.sourceConflict === true) return null;
    const price = Number(ref.price), pre = Number(ref.preClose);
    if (!(price > 0) || !(pre > 0)) return null;
    // ③ 口径校验：末二行收盘必须等于快照前收 —— 不等就是前复权/除权票，两个价不可比，宁可不重建
    const pc = Number(prev && prev.close);
    if (!(pc > 0) || Math.abs(pc - pre) / pre > 0.002) return null;
    const high = Number(ref.high) > 0 ? Number(ref.high) : Math.max(price, Number(last.high) || price);
    const low = Number(ref.low) > 0 ? Number(ref.low) : Math.min(price, Number(last.low) || price);
    if (high < price - 0.001 || low > price + 0.001) return null;   // 快照自身不自洽 → 不信它
    const refVolume = _refVolumeInKlineUnit(rows, ref);
    if (Number(ref.volume) > 0 && refVolume === null) return null; // 单位未知不重建
    const amount = Number(ref.amount) > 0 ? Number(ref.amount) : (Number(last.amount) || 0);
    if (!_impliedAvgOk(refVolume ?? (Number(last.volume) || 0), amount, low, high, rows)) return null;
    const pct = Number.isFinite(Number(ref.pct)) ? +Number(ref.pct).toFixed(2) : +(((price / pre) - 1) * 100).toFixed(2);
    return {
      date: last.date,
      open: Number(ref.open) > 0 ? Number(ref.open) : (Number(last.open) || price),
      close: price,
      high, low,
      volume: refVolume ?? (Number(last.volume) || 0),
      amount,
      amp: +(((high - low) / pre) * 100).toFixed(2),
      pct,
      chg: +(price - pre).toFixed(2),
      turnover: observedTurnover(ref.turnover) ?? observedTurnover(last.turnover),
      ...(Number.isSafeInteger(ref.receivedAt)&&ref.receivedAt>0?{knownAt:ref.receivedAt}:{}),
      rebuilt: true                                   // 留痕：这一行不是数据源原文，是按快照重建的
    };
  } catch (e) { return null; }
}
// 当日行守卫计数按「自然日」清零：K线守卫是全天候累加的，累计到 92182/79374 会让「只」标签失真、
// 与市场 5566 只完全不可比。每天跨日自动归零，使 dropped/rebuilt 等代表「今日累计」，口径诚实可比。
function _dayGuardResetIfNewDay() {
  const t = _todayStr();
  if (_dayGuard.dayKey === t) return;
  _dayGuard.dayKey = t;
  _dayGuard.dropped = 0; _dayGuard.rebuilt = 0; _dayGuard.adjMismatch = 0; _dayGuard.unverified = 0; _dayGuard.noSnap = 0;
  _dayGuard.lastDropped = []; _dayGuard.lastRebuilt = []; _dayGuard.lastAppended = []; _dayGuard.appended = 0; _dayGuard.lastAt = 0;
}
function guardDayRow(code, k, now) {
  try {
    _dayGuardResetIfNewDay();
    if (!k || !k.rows || !k.rows.length) return k;
    // A qualified index has no matching equity row in the A-share snapshot.
    if (k.indexCode===code && /^[01]\.\d{6}$/.test(code)) return k;
    if (k.src === 'em') return k;                       // 东财是权威源，不拦
    if (!k.src) return k;                               // 没标源的不猜
    const d = now || new Date();   // ms 轮：允许注入时钟。守卫「盘中不校验」语义是对的，但守门测试若依赖真实时钟，则每天 00:00~15:05 恒红（发版闸门被误拦）；注入只服务于测试，默认行为与改动前完全一致
    if (d.getHours() * 60 + d.getMinutes() < 15 * 60 + 5) return k;   // 盘中：当日行本就是盘中值，不校验
    const last = k.rows[k.rows.length - 1];
    if (!last || last.date !== _todayStr(d)) return k;   // 末行不是今天（源滞后）：交给上层判陈旧
    const map = _snapRefMap();
    // ⛔ 2026-10-28 补（兜底不许静默）：没有「今天的收盘快照」当尺子时，守卫整体不工作 ——
    //    旧写法直接 return k、一行不留，于是「快照 15:05 后没更新（数据源断）」与「守卫跑过了、全部通过」
    //    在巡检上一模一样，失真行照样静默喂给形态/连板判定。这里只计数（处置不变，仍保留原行不硬判），
    //    由 runDataAccuracyMonitor ③ 把 noSnap 曝光成告警。
    if (!map) { _dayGuard.noSnap++; return k; }
    const ref = map.get(String(code).slice(0, 6));      // le 轮：ref 是整行快照，不只是 price
    if (!ref) { k.dayRowUnverified = true; _dayGuard.unverified++; return k; }   // 快照里没这只票：无尺子，保留但标记
    const c = Number(last.close), rc = Number(ref.price);
    if (!isFinite(c) || !isFinite(rc)) return k;
    const dev = Math.abs(c - rc), devPct = dev / Math.max(rc, 0.001);
    // 价格失真（>0.5% 且 >0.02 元，规避分币舍入）或 成交额失真（>25%：盘中写的行成交额必然偏小）
    const a1 = Number(last.amount) || 0, a2 = Number(ref.amount) || 0;
    const amtBad = a1 > 0 && a2 > 0 && Math.abs(a1 - a2) / a2 > 0.25;
    if ((devPct > 0.005 && dev > 0.02) || amtBad) {
      // ⛔ 口径先判：前复权价与快照（不复权）天然不同，末二行收盘对不上快照前收就说明这只票
      //    近期除权过 —— 那不是失真，**一个字都不许动**（10-27 实测 177 只疑似失真票里
      //    前收全部对得上，说明它们是真失真；但除权票迟早会遇到，必须先挡住）。
      const prev = k.rows[k.rows.length - 2];
      const pcV = Number(prev && prev.close), preV = Number(ref.preClose);
      if (!(pcV > 0) || !(preV > 0) || Math.abs(pcV - preV) / preV > 0.002) {
        k.dayRowAdjMismatch = { prevClose: pcV || null, refPreClose: preV || null };
        _dayGuard.adjMismatch++;
        return k;
      }
      const fixed = rebuildDayRow(k.rows, ref);
      if (fixed) {
        k.rows[k.rows.length - 1] = fixed;
        k.dayRowRebuilt = { original:last, reference:dayRowReference(ref), date: fixed.date, close: c, ref: rc, devPct: +(devPct * 100).toFixed(2),
                            amtDev: a2 > 0 ? +(((a1 - a2) / a2) * 100).toFixed(1) : null };
        _dayGuard.rebuilt++; _dayGuard.lastAt = Date.now();
        _dayGuard.lastRebuilt = [..._dayGuard.lastRebuilt.slice(-19), `${code} ${fixed.date} ${c}→${rc}`];
        console.warn('[em] 兜底源当日行失真，已按快照重建，累计',_dayGuard.rebuilt);
      } else {
        // 口径不一致/快照不全 → 退回丢弃（宁可当日无行等下一轮重取，也绝不写错价）
        k.rows = k.rows.slice(0, -1);
        changedDayCoverage(k);
        k.dayRowDropped = { original:last, reference:dayRowReference(ref), date: last.date, close: c, ref: rc, devPct: +(devPct * 100).toFixed(2) };
        _dayGuard.dropped++; _dayGuard.lastAt = Date.now();
        _dayGuard.lastDropped = [..._dayGuard.lastDropped.slice(-19), `${code} ${last.date} ${c}→ref ${rc}`];
        console.warn('[em] 兜底源当日行失真无法重建，已丢弃，累计',_dayGuard.dropped);
      }
    }
  } catch (e) { /* 守卫本身绝不能拦住取数 */ }
  return k;
}
// ⛔⛔ ③ 当日行「缺行补齐」（2026-10-28 mq 轮，用户「每个数字可信」）
// guardDayRow 只管「末行=今天但价格/成交额失真」的重建；末行还停在昨天时它直接 return
// （源码里写的就是「源滞后 → 交给上层判陈旧」）。于是收盘后兜底源不给当日行时，缓存永远
// 冻在昨天 —— 10-28 实测 66/74 只涨停池成员末行=10-27（src=ths），复盘形态/连板判定
// （reviewFlags 的 aboveMa5/brokeHighHold/volPriceUp/rangePos/cci）全是在陈旧行上算的。
// 这里补的是「缺行」不是「坏行」，口径判据与 rebuildDayRow 完全一致，宁可缺也不猜：
//   ① 只认非 em 源（em 是权威源，它没写就是真没有）
//   ② 收盘后（15:05）才补 —— 盘中快照的 price 是实时价，补进去就是下一根假行
//   ③ 快照必须是今天的且有真成交（price>0 && volume>0；停牌股 volume=0 一律跳过）
//   ④ 末行收盘 == 快照前收（≤0.2%），否则是除权/长期停牌复牌 → ⛔ 一个字不动
//   ⑤ 与末行日期相差 ≤5 个自然日 —— 长假/长期停牌回来后不补，避免把「隔了一个月」接成
//      连续两根（连板数、形态连续性都会因此失真）
// 返回同一对象，补成功时打 k.dayRowAppended 留痕（巡检可数）。
function appendDayRow(code, k, now, refMap) {   // refMap 仅供守门注入（生产不传=读今日全A快照）
  try {
    _dayGuardResetIfNewDay();
    if (!k || !Array.isArray(k.rows) || !k.rows.length) return k;
    if (k.src === 'em') return k;                 // 权威源不补
    if (!k.src) return k;                         // 没标源的不猜
    const d = now || new Date();
    if (d.getHours() * 60 + d.getMinutes() < 15 * 60 + 5) return k;    // 盘中不补
    const today = _todayStr(d);
    const last = k.rows[k.rows.length - 1];
    if (!last || !last.date) return k;
    if (String(last.date) === today) return k;                          // 已有当日行 → 走 guardDayRow
    const lt = new Date(String(last.date) + 'T00:00:00').getTime();
    if (!Number.isFinite(lt) || lt > d.getTime()) return k;             // 日期在未来：数据坏了
    if ((d.getTime() - lt) / 86400000 > 5) return k;                    // 隔太久：不接成连续两根
    const map = refMap || _snapRefMap();
    if (!map) return k;                                                 // 没有今日收盘快照：不补
    const ref = map.get(String(code).slice(0, 6));
    if (!ref) { k.dayRowUnverified = true; _dayGuard.unverified++; return k; }
    if (ref.tradeDate != null && ref.tradeDate !== today) return k; // 旧日快照不得补今日行
    if (ref.quoteFreshness === 'stale' || ref.conflict === true || ref.sourceConflict === true) return k;
    const price = Number(ref.price), pre = Number(ref.preClose);
    if (!(price > 0) || !(pre > 0) || !(Number(ref.volume) > 0)) return k;
    const lc = Number(last.close);
    if (!(lc > 0) || Math.abs(lc - pre) / pre > 0.002) {                // 除权/停牌：不可比
      k.dayRowAdjMismatch = { prevClose: lc || null, refPreClose: pre || null };
      _dayGuard.adjMismatch++;
      return k;
    }
    const high = Number(ref.high) > 0 ? Number(ref.high) : price;
    const low = Number(ref.low) > 0 ? Number(ref.low) : price;
    if (high < price - 0.001 || low > price + 0.001) return k;          // 快照自身不自洽
    const refVolume = _refVolumeInKlineUnit(k.rows, ref);
    if (refVolume === null) return k; // 单位未知不补行
    const amount = Number(ref.amount) > 0 ? Number(ref.amount) : 0;
    if (!_impliedAvgOk(refVolume, amount, low, high, k.rows)) return k;
    const open = Number(ref.open) > 0 ? Number(ref.open) : price;
    const pct = Number.isFinite(Number(ref.pct)) ? +Number(ref.pct).toFixed(2)
      : +(((price / pre) - 1) * 100).toFixed(2);
    k.rows.push({
      date: today, open, close: price, high, low,
      volume: refVolume,
      amount,
      amp: +(((high - low) / pre) * 100).toFixed(2),
      pct, chg: +(price - pre).toFixed(2),
      turnover: observedTurnover(ref.turnover),
      ...(Number.isSafeInteger(ref.receivedAt)&&ref.receivedAt>0?{knownAt:ref.receivedAt}:{}),
      rebuilt: true                                  // 留痕：不是数据源原文，是按快照补的
    });
    changedDayCoverage(k);
    k.dayRowAppended = { reference:dayRowReference(ref), date: today, close: price, preClose: pre, from: String(last.date) };
    _dayGuard.appended = (_dayGuard.appended || 0) + 1;
    _dayGuard.lastAt = Date.now();
    _dayGuard.lastAppended = [...(_dayGuard.lastAppended || []).slice(-19), `${code} +${today} ${price}`];
  } catch (e) { /* 补行失败绝不能拦住取数 */ }
  return k;
}
function dayGuardStats() {
  return { dropped: _dayGuard.dropped, rebuilt: _dayGuard.rebuilt, adjMismatch: _dayGuard.adjMismatch,
           unverified: _dayGuard.unverified, noSnap: _dayGuard.noSnap,
           appended: _dayGuard.appended || 0,
           lastDropped: _dayGuard.lastDropped.slice(), lastRebuilt: _dayGuard.lastRebuilt.slice(),
           lastAppended: (_dayGuard.lastAppended || []).slice(), lastAt: _dayGuard.lastAt };
}
// 2026-10-27 自检：退避/并发观测（供 server.js runDataAccuracyMonitor 采集，纯只读、不改任何取数行为）
function backoffStats() {
  const focusReadAt=Date.now();
  return {
    focusQuotes:focusQuoteSummary(focusReadAt),
    focusPricePreference:preferFocusBackup(focusReadAt)?'tencent':'eastmoney',
    batchWork:Object.freeze({..._batchObserved}),
    historyAdmission:Object.freeze({..._historyBudget,waiting:_historyWaiting.size}),
    emRateTriggers: _emRateTriggers,
    emRateLastAt: _emRateLastAt,
    emRateCooldownLeft: marketRequests.state(EM).cooldownLeftMs,
    marketRequests: ['https://push2.eastmoney.com', 'https://qt.gtimg.cn', 'https://vip.stock.finance.sina.com.cn', 'https://d.10jqka.com.cn'].map(u => ({...marketRequests.state(u),...(typeof marketRequests.measure==='function'?{measurement:marketRequests.measure(u)}:{})})),
    emKlineDown: emKlineDown(),
    emKlineProbing: _emKlineProbe !== null,
    emKlineDownLeft: Math.max(0, _emKlineDownUntil - Date.now()),
    klineUnavailableCount: _klineAllFail.n,
    klineUnavailableLastLoggedAt: _klineAllFail.lastAt || null,
    boardBackoffFail: BOARD_BACKOFF.fail,
    boardBackoffLeft: boardBackoffLeft(),
    thsKlineDown: thsKlineDown(),
    inflight: inflightSize(),
    logicalInflight:Object.freeze({scope:'all-em-dedup-consumers-since-start',..._inflightObserved,physicalRequestCount:false})
  };
}

// Reuse the running server's calendar. Standalone readers may exclude a
// weekend, but cannot certify a full exchange window without its calendar.
let providerCalendar, calendarRange;
function setProviderCalendar(check, range) {
  if (typeof check !== 'function') throw TypeError('交易日检查器无效');
  providerCalendar = check;
  calendarRange = range ? {from:Date.parse(range.from),to:Date.parse(range.to)} : null;
}
function providerDay(day) {
  const dow = new Date(day).getUTCDay();
  if (dow === 0 || dow === 6) return false;
  return typeof providerCalendar === 'function' ? providerCalendar(day) : null;
}
function providerCoverage(k, days) {
  const { rows, receivedAt } = k;
  const clock = new Date(receivedAt + 28800000);
  const today = clock.toISOString().slice(0,10);
  const minutes = clock.getUTCHours() * 60 + clock.getUTCMinutes();
  const last = rows.at(-1).date;
  if (last === today && minutes < 570) return null;
  let calendarKnown = true;
  for (const row of rows) {
    const open = providerDay(row.date);
    if (open === false) return null;
    if (open !== true) calendarKnown = false;
  }
  // Inspect only missing dates. A gap in known sessions must give the
  // independent sources a chance. Never splice bars across suppliers.
  const { SAME_DAY_DAILY_BAR_CUTOFF_MINUTES } = require('./src/core/a-share-calendar');
  const closed = minutes >= SAME_DAY_DAILY_BAR_CUTOFF_MINUTES;
  const end = closed ? Date.parse(today) : Date.parse(today) - 86400000;
  for (let i=0; i<rows.length; i++) {
    const until = i+1 < rows.length ? Date.parse(rows[i+1].date)-86400000 : end;
    const from = Date.parse(rows[i].date)+86400000;
    if (from > until) continue;
    if (!providerCalendar) { calendarKnown = false; continue; }
    // Skip only dates outside the declared calendar. An unknown earlier
    // year does not excuse a missing session in a later covered year.
    const start = calendarRange ? Math.max(from,calendarRange.from) : from;
    const stop = calendarRange ? Math.min(until,calendarRange.to) : until;
    if (start !== from || stop !== until) calendarKnown = false;
    for (let t=stop; t>=start; t-=86400000) {
      const open = providerDay(new Date(t).toISOString().slice(0,10));
      if (open === true) return null;
      if (open == null) calendarKnown = false;
    }
  }
  return { requested:days, observed:rows.length, last, calendarKnown,
    complete:calendarKnown && rows.length >= days && (last !== today || closed) };
}

// Admit complete daily-history reads before provider selection. A half-open
// failure otherwise releases every waiter into the same 30s provider queue.
// Keep the usual pool width (6) across simultaneous direct and bulk callers.
// Quotes bypass this FIFO; every physical start still uses marketRequests.
const _historyBudget={limit:6,maxWaiting:128,maxWaitMs:180000,active:0,deferred:0,full:0,expired:0};
const _historyWaiting=new Set();
function waitForHistorySlot(){
  const budget=_historyBudget;
  budget.deferred++;
  return new Promise(resolve=>{
    const queuedAt=Date.now();
    const expire=()=>{
      if(!_historyWaiting.delete(admit))return;
      budget.expired++;
      resolve(false);
    };
    const timer=setTimeout(expire,budget.maxWaitMs);
    function admit(){
      clearTimeout(timer);
      const now=Date.now();
      // A stalled event loop may run release before the timeout callback.
      if(!(now>=queuedAt && now-queuedAt<budget.maxWaitMs)){
        expire();
        return false;
      }
      _historyWaiting.delete(admit);
      budget.active++; // reserve before waking the consumer
      resolve(true);
      return true;
    }
    _historyWaiting.add(admit);
  });
}
async function fetchKline(code, days = 95) {
  const key=`k:${code}:${days}`, budget=_historyBudget;
  // Existing flights (including those still waiting) never need a new slot.
  if(_historyWaiting.size>=budget.maxWaiting&&!_inflight.has(key)){
    budget.full++;
    return null;
  }
  return dedup(key,async()=>{
    if(budget.active<budget.limit)budget.active++;
    else if(!await waitForHistorySlot())return null;
    try{return await _fetchKlineCore(code,days);}
    finally{
      budget.active--;
      for(const admit of _historyWaiting)if(admit())break;
    }
  });
}
// ⛔ 铁律③ 兜底不许静默（2026-10-28 数据源轮）：K线三源（东财→腾讯→同花顺）全失败必须留痕。
//    全A补K线是全市场逐票调用，不限频会在数据源整体故障时刷出几千行同款日志、把真正的报错淹掉
//    （沿用 _emKlineBad「由通转断才打日志」的既有做法），故 60 秒限频 + 累计计数。
const _klineAllFail = { n: 0, lastAt: 0 };
function _klineAllSrcFail(code, e) {
  _klineAllFail.n++;
  const now = Date.now();
  if (now - _klineAllFail.lastAt > 60000) {
    _klineAllFail.lastAt = now;
    console.warn(`[em] ⛔ K线三源(东财→腾讯→同花顺)全失败（累计 ${_klineAllFail.n} 次）：${marketFailureClass(e)} —— 该票本轮无K线，返回 null 不拿假数据冒充`);
  }
}
async function _fetchKlineCore(code, days = 95) {
  // A supplier restriction belongs to its governor family. It must not skip
  // independent, already configured sources; each physical call still goes
  // through that source's governor (including persisted cooldowns).
  const sources = [['em', fetchKlineEM], ['tx', fetchKlineTx], ['ths', fetchKlineThs]];
  let restriction = null, partial = null;
  for (const [source, fetch] of sources) {
    let finishProbe;
    if (source === 'em' && _emKlineDownUntil) {
      if (emKlineDown()) continue;
      if (_emKlineProbe) {
        // Share only the admission decision, never another symbol's prices.
        restriction = await _emKlineProbe;
        if (_emKlineDownUntil) continue;
      } else {
        _emKlineProbe = new Promise(resolve => { finishProbe = resolve; });
      }
    }
    const generation = _emKlineGeneration;
    try {
      // Guard once per physical result inside dedup, before deciding whether
      // another provider is needed. A removed close cannot count as coverage.
      const k = guardDayRow(code, await fetch(code, days));
      if (k && k.rows && k.rows.length) {
        const coverage = providerCoverage(k, days);
        if (!coverage) continue;
        k.coverage = coverage;
        if (source === 'em') {
          // Legacy code-less bars remain chartable, but cannot authenticate
          // recovery of this security or reset the failure count.
          if (k.code === code || k.indexCode === code) _emKlineOk(generation);
        } else k.fallback = true;
        // An IPO may have fewer rows. Prefer fuller coverage on the same
        // date and retain the price history even if no source has more.
        if (partial && coverage.last < partial.coverage.last) continue;
        if (k.rows.length >= days) return k;
        if (!partial || coverage.last > partial.coverage.last || k.rows.length > partial.rows.length) partial = k;
        continue;
      }
      if (source === 'em') _emKlineBad(generation);
    } catch (error) {
      if (error && error.code === 'MARKET_RESTRICTED') restriction ||= error;
      // A full or expired local queue says nothing about EM. Preserve the
      // wire failure if only a subsequent retry was refused before dispatch.
      else if (source === 'em' && (error?.rejectedBeforeStart !== true || error.earlierDispatch === true)) _emKlineBad(generation);
    } finally {
      // A calendar gap or a governor refusal leaves recovery inconclusive.
      // Release the slot for the next demand without resetting either gate.
      if (finishProbe) {
        _emKlineProbe = null;
        finishProbe(restriction);
      }
    }
  }
  if (partial) return partial;
  _klineAllSrcFail(code, '配置的独立日线来源均不可用');
  // Preserve the restriction for the bounded batch stop when no independent
  // source could serve the request. Never retry a blocked family via curl.
  if (restriction) throw restriction;
  return null;
}

// ── 批量拉取 K 线（全市场补齐专用）──────────────────────────────────────
// 原来的 klineBackfill 是**串行 + 每只 sleep 110ms**，一轮 200 只、4 分钟一轮，
// 1480 只缺口要跑大半天。这里并发跑，并且东财判死期间全程走腾讯（~143ms/只）。
// 返回 { ok, n, added, fail, failed: [code...] }
async function fetchKlineBulk(codes, days = 60, conc = 10) {
  const out = new Map(), failed = [];
  const unique=[...new Set(codes)];
  _batchObserved.historyDuplicates+=codes.length-unique.length;
  const limit=Number.isFinite(+conc)?Math.max(1,Math.min(Math.floor(+conc),24)):1;
  await pool(unique,async code=>{
    try {
      const k=await fetchKline(code,days);
      if(k?.rows?.length>=6)out.set(code,k);
      else failed.push(code);
    } catch(error) {
      if(error?.code==='MARKET_RESTRICTED')throw error;
      failed.push(code);
    }
  },limit,{singleAttempt:true,observe:_batchObserved});
  return {ok:true,n:codes.length,duplicates:codes.length-unique.length,added:out.size,fail:failed.length,map:out,failed};
}

async function fetchKlineEM(code, days = 95) {
  // ⛔ oa 轮（2026-10-29）：code 已带市场前缀（如 '1.000001' 上证指数）时直接用——
  //    否则会被拼成 '0.1.000001' 拿到错误数据（实测：fetchKline('000001') 拿到的是平安银行而不是上证指数）。
  const secid = /\./.test(code) ? code
    : (code.startsWith('6') || code.startsWith('9') && !code.startsWith('92')) ? `1.${code}` : `0.${code}`;
  const u = `${EMH}/api/qt/stock/kline/get?secid=${secid}&klt=101&fqt=1` +
    `&lmt=${days}&end=20500101&fields1=f1,f2,f3&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61`;
  const j = await get(u, 6000);
  if (!Array.isArray(j?.data?.klines)) return null;
  // Retain the response identity. Older responses without f1 can still
  // supply chart bars, but a requested symbol alone cannot certify them.
  const supplied=j.data.code,stock=/^\d{6}$/.test(code);
  if (supplied!=null&&(!(typeof supplied==='string'||Number.isSafeInteger(supplied))||
      String(supplied)!==secid.split('.').pop())) return null;
  if (j.data.market!=null&&j.data.market!==secid[0]&&j.data.market!==Number(secid[0])) return null;
  const isIndex=/^(?:1\.000|0\.399)\d{3}$/.test(code);
  // A bare 000001 response cannot distinguish a Shanghai index from a Shenzhen stock.
  if (isIndex&&(supplied==null||j.data.market==null)) return null;
  // Empty strings and provider placeholders are unavailable, never a zero trade.
  const observed = v => /^\d+(?:\.\d+)?$/.test(v) && Number.isFinite(+v) ? +v : null;
  const signed = v => /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(v) && Number.isFinite(+v) ? +v : null;
  const rows = j.data.klines.map(s => {
    const p = s.split(',');
    return {
      date: p[0], open: +p[1], close: +p[2], high: +p[3], low: +p[4],
      volume: observed(p[5]), amount: observed(p[6]), amp: observed(p[7]), pct: signed(p[8]),
      chg: signed(p[9]), turnover: observed(p[10])
    };
  });
  if(!require('./src/core/kline-source-continuity').dailyProviderRowsValid(rows,Date.now()))return null;
  return { ...(stock&&supplied!=null?{code:String(supplied)}:isIndex?{indexCode:secid}:{}),name: j.data.name, rows,src:'em',adjust:'qfq',frequency:'1d',receivedAt:Date.now(),
    volumeUnit:'lots',sharesPerLot:100,amountUnit:'CNY',amountMethod:'reported' };
}

// 集合竞价分时（东财 trends2 iscr=1）：取 09:15–09:25 每分钟的价/量，
// 供十四条体系的 ⑦竞价红绿柱 / ⑭尾盘抢筹上翘 使用。
// ⚠️ 实测（2026-10-09）：东财竞价段「成交额」(f57) 恒为 0，但「价」(f53) 与「量(手)」(f56)
//    每分钟都有 → 足够判价格方向上翘与量能放大（方向性红绿柱用「每分钟价 vs 昨收」近似，
//    真正的主动买卖方向东财竞价段不给，不硬凑）。trends2 不带 /get 会 404，必须 /get。
async function fetchAuctionTicksEM(code, targetTradeDate, recordBytes) {
  const secid = (code.startsWith('6') || code.startsWith('9') && !code.startsWith('92')) ? `1.${code}` : `0.${code}`;
  const f1 = "f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12,f13";
  const f2 = "f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61";
  const u = `${EMH}/api/qt/stock/trends2/get?secid=${secid}&fields1=${f1}&fields2=${f2}&iscr=1&ndays=1`;
  // An explicit isolated evidence read uses the same governed transport once.
  const j = recordBytes ? await doGet(u, 8000, false, recordBytes) : await get(u, 8000);
  const d = j && j.data;
  if (!d || (d.code!=null && d.code!==code) || !Array.isArray(d.trends) || !d.trends.length) return null;
  const number = value => {
    if (typeof value !== 'number' && (typeof value !== 'string' || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()))) return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  };
  const positive = value => { const n = number(value); return n !== null && n > 0 ? n : null; };
  const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  if (targetTradeDate !== undefined && !validDate(targetTradeDate)) return null;
  const preClose = positive(d.preClose), receivedAt = Date.now();
  const bars = [], dates = new Set(), minutes = new Set();
  for (const s of d.trends) {
    const p = String(s).split(',');
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(p[0])) continue;
    const tradeDate = p[0].slice(0, 10), hhmm = p[0].slice(11);
    if (hhmm < '09:15' || hhmm > '09:25') continue; // 只留集合竞价段
    if (!validDate(tradeDate) || providerDay(tradeDate) === false) continue;
    if (targetTradeDate !== undefined && tradeDate !== targetTradeDate) continue;
    const quoteAt = Date.parse(p[0].replace(' ', 'T') + ':00+08:00');
    if (!Number.isSafeInteger(quoteAt) || quoteAt > receivedAt) continue;
    const price = positive(p[2]);                    // f53 当前价/收盘
    if (price === null) continue;
    dates.add(tradeDate);
    if (dates.size > 1 || minutes.has(hhmm)) return null;
    minutes.add(hhmm);
    const volume = number(p[5]);
    bars.push({ t: hhmm, quoteAt, price, high: positive(p[3]), low: positive(p[4]),
      vol: volume !== null && volume >= 0 ? volume : null });
  }
  if (!bars.length) return null;
  bars.sort((a, b) => a.quoteAt - b.quoteAt);
  if (!require('./src/core/public-market').auctionPacketMatches('eastmoney',j,code,[...dates][0],receivedAt,bars.at(-1).quoteAt)) return null;
  // The supplier's session survives weekends; reception time never supplies its date.
  return { code, preClose, bars, tradeDate: [...dates][0], quoteSource: 'eastmoney-auction', receivedAt };
}

// 竞价备胎（腾讯分时）：东财 trends2 在 push2his（已知不稳）且原为单源。
// 腾讯 minute/query 行格式 "HHMM price volume amount"；只采 09:15–09:25，
// 无竞价段行诚实返回 null（unknown），不用 0 价或连续竞价行填充。
// ⚠️ 2026-12-15 盘后实测：minute/query 首行即 0930、无竞价段行；备胎仅在
// 腾讯竞价窗口内实际返回 0915–0925 行时生效（窗口内未实测），盘后/历史
// 补拉仍只有东财一源，不冒充已覆盖。
function parseTxAuctionMinute(j, code, targetTradeDate, receivedAt = Date.now()) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code) || !Number.isSafeInteger(receivedAt) ||
      receivedAt <= 0 || receivedAt >= 8e15 || (j?.code != null && j.code !== 0)) return null;
  const symbol = txMarket(code) + txRaw(code);
  const payload = j && j.data && j.data[symbol];
  const rows = payload && payload.data && payload.data.data;
  const rawDate = payload && payload.data && payload.data.date;
  if (!Array.isArray(rows) || typeof rawDate !== 'string' || !/^\d{8}$/.test(rawDate)) return null;
  const tradeDate = `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`;
  if (!Number.isFinite(Date.parse(tradeDate)) || new Date(tradeDate).toISOString().slice(0, 10) !== tradeDate) return null;
  if (targetTradeDate !== undefined && tradeDate !== targetTradeDate) return null;
  const qt = payload.qt && payload.qt[symbol];
  if (providerDay(tradeDate) === false || !Array.isArray(qt) || qt[2] !== code ||
      typeof qt[30] !== 'string' || !qt[30].startsWith(rawDate)) return null;
  let preCloseQuoteAt;
  try { preCloseQuoteAt = require('./src/core/public-market').timestamp(qt[30]); }
  catch { return null; }
  if (preCloseQuoteAt > receivedAt) return null;
  const num = v => typeof v === 'string' && /^\d+(?:\.\d+)?$/.test(v) ? Number(v) : NaN;
  const preCloseRaw = num(qt[4]);
  const bars = [], minutes = new Set();
  for (const row of rows) {
    const p = String(row).trim().split(/\s+/);
    if (!/^\d{4}$/.test(p[0] || '')) continue;
    const t = `${p[0].slice(0, 2)}:${p[0].slice(2, 4)}`;
    if (t < '09:15' || t > '09:25') continue;
    const price = num(p[1]);
    if (!Number.isFinite(price) || price <= 0) continue;
    if (minutes.has(t)) return null; // 重复分钟=歧义，与东财版一致整段拒绝
    const quoteAt = Date.parse(`${tradeDate}T${t}:00+08:00`);
    if (!Number.isSafeInteger(quoteAt) || quoteAt > receivedAt) continue;
    minutes.add(t);
    const vol = num(p[2]);
    bars.push({ t, quoteAt, price, high: null, low: null,
      vol: Number.isFinite(vol) && vol >= 0 ? vol : null });
  }
  if (!bars.length) return null;
  bars.sort((a, b) => a.quoteAt - b.quoteAt);
  if (!require('./src/core/public-market').auctionPacketMatches('tencent',j,code,tradeDate,
      receivedAt,bars.at(-1).quoteAt,symbol,preCloseQuoteAt)) return null;
  return { code, preClose: Number.isFinite(preCloseRaw) && preCloseRaw > 0 ? preCloseRaw : null,
    bars, tradeDate, quoteSource: 'tencent-auction', preCloseQuoteAt, receivedAt };
}
async function fetchAuctionTicksTx(code, targetTradeDate, recordBytes) {
  const symbol = txMarket(code) + txRaw(code);
  const url = `https://web.ifzq.gtimg.cn/appstock/app/minute/query?code=${symbol}`;
  if (recordBytes) {
    const bytes = await txGet(url), receivedAt = Date.now();
    recordBytes('tencent', Buffer.from(bytes), receivedAt);
    return parseTxAuctionMinute(JSON.parse(bytes.toString('utf8')), code, targetTradeDate, receivedAt);
  }
  const j = await txJSON(url);
  return parseTxAuctionMinute(j, code, targetTradeDate);
}
async function fetchAuctionTicks(code, targetTradeDate, recordBytes) {
  let primaryError;
  try {
    const primary = await fetchAuctionTicksEM(code, targetTradeDate, recordBytes);
    if (primary) return primary;
  } catch (e) { primaryError = e; }
  try {
    const fallback = await fetchAuctionTicksTx(code, targetTradeDate, recordBytes);
    if (fallback) return fallback;
  } catch (e) { if (!primaryError) primaryError = e; }
  if (primaryError) throw primaryError;
  return null;
}

// 常规分时（东财 trends2，不带 iscr=1 → 取 09:30–15:00 连续竞价段每分钟的价/均价/量）
// 批量实时快照（自选池用），含主力净流入；东财限流时切换腾讯
async function fetchBatchSnapshot(codes) {
  const requested = [...new Set(codes)], chosen = new Map();
  const txAttempted = new Set(),emAttempted=new Set(), fastMonitor=arguments[1]?.monitor===true;
  // Tick-local diagnostics only. Do not attach rejected rows to the published
  // array or persist private watch identities. A successful rescue wins.
  const dispatches=fastMonitor?arguments[1]?.dispatches:null;
  const fence=dispatches?wireSequence:0;
  const rejected=fastMonitor?arguments[1]?.rejected:null;
  const quality=fastMonitor?{eastmoney:new Map(),tencent:new Map()}:null;
  const timingRows=fastMonitor?new Map():null;
  const {nonMarketQuote,quoteSourceIsLiveObservation:timingBasis}=require('./src/core/quote-observation-view');
  // A second provider repeating an already disputed instant is not a repair.
  // Keep this clock local to the acquisition, including the read-only fallback.
  const disputedAt=new Map(),observationsOnly=new Map();
  const conflictTicks=fastMonitor?arguments[1]?.conflictTicks:null;
  const disputesEndpoint=fastMonitor?arguments[1]?.disputesEndpoint:null;
  const conflictOf=row=>row.sourceConflict===true||row.quoteSourceConflict===true||row.conflict===true||
    row.quoteStatus==='conflict'||row.evidenceStatus==='conflict'||row.quoteMissingReason==='conflicting-quote-evidence';
  const reject=(row,conflict=false,provider=row.quoteSource)=>{
    if(!quality)return;
    const kind=conflict||conflictOf(row)?'conflict':
     row.quoteFreshness!=='stale'?'invalid':
     batchQuoteAtPublication(row,row.receivedAt).quoteFreshness==='recent-unverified'?'expiredWaiting':'staleAtReceipt';
    const mark=map=>{
      const old=map.get(row.code);
      if(old==='conflict'||old==='expiredWaiting'&&kind!=='conflict'||old==='staleAtReceipt'&&kind==='invalid')return;
      map.set(row.code,kind);
    };
    if(rejected)mark(rejected);
    if(Object.hasOwn(quality,provider)&&quality[provider].has(row.code))mark(quality[provider]);
  };
  const blockedByDispute=new Set();
  // A request may cross 11:30, and a restart at 13:00 can receive a
  // timestamp from lunch. Neither is a continuous-session observation.
  const crossedBreak=now=>fastMonitor&&!sameFocusPeriod(routeDecision.selectedAt,now);
  let lastError, restriction, tencentRestricted=false,eastmoneyRestricted=false;
  const refresh = now => {
    const closed=crossedBreak(now);
    for (const [code, row] of chosen) {
      const current = batchQuoteAtPublication(row, now);
      if (current.quoteFreshness === 'recent-unverified'&&!closed&&(!fastMonitor||sameFocusPeriod(row.quoteAt,now))&&
          !(fastMonitor&&row.validUntil!=null&&row.validUntil<now)) chosen.set(code, current);
      else {reject(current);chosen.delete(code);}
    }
  };
  const missing = () => requested.filter(code => !chosen.has(code));
  const evidenceFields = ['price','preClose','pct','open','high','low','volume','amount','turnover','mktcap','floatCap','speed','volumeRatio','fiveMinuteChangePct','mainPct','mainInflow','superNet','bigNet','midNet','smallNet','superPct','bigPct','midPct','smallPct','priceBasis','volumeUnit','amountUnit','canTrade','canNotify'];
  // This index is local to one monitor request. Record corrections before
  // latest-per-code reduction, even when an endpoint is no longer live.
  const endpoints=fastMonitor?new Map():null;
  // Permissions expire between wire receipt and aggregate publication.
  // Do not mistake that local revocation for a provider correction.
  const originalFields=evidenceFields.filter(k=>k!=='canTrade'&&k!=='canNotify');
  // Only the three optional observations have an equivalent raw-field
  // contract. A missing value is not a correction. Keep the first witness
  // of each value so a sparse third copy cannot hide either side of a clash.
  const optionalFields=new Set(['speed','volumeRatio','fiveMinuteChangePct']);
  const differs=(first,next,key)=>!Object.is(first[key]??null,next[key]??null);
  const mergeRepeat=(first,next,now)=>{
    const changed=evidenceFields.filter(k=>differs(first,next,k));
    if(!changed.length)return first;
    if(first.quoteSource!=='eastmoney'||changed.some(k=>!optionalFields.has(k)||
      first[k]!=null&&next[k]!=null))return null;
    const {supplementQuoteFields,providerQuoteEvidence,quoteUseEligibility,quoteRecordId}=require('./src/core/quote-observation-view');
    if(!quoteUseEligibility(first,now).canNotify||!quoteUseEligibility(next,now).canNotify||!quoteRecordId(next))return null;
    const merged=supplementQuoteFields(first,next,now);
    // A sparse third copy may confirm an earlier supplemented row, but must
    // never relay a second-hand field or erase a known parsing error.
    for(const k of changed){
      const proof=providerQuoteEvidence(merged,k,now);
      if(!proof||next.fieldIssues?.[proof.field]||k==='speed'&&next.speedStatus==='invalid')return null;
    }
    if(dispatches&&wireMarks.get(first)===wireMarks.get(next))markWire(merged,wireMarks.get(first));
    return merged;
  };
  const noteEndpoint=(row,provider)=>{
    if(!endpoints||provider==='research'||row.quoteSource!==provider||
       !['recent-unverified','stale'].includes(row.quoteFreshness)||
       nonMarketQuote(row))return;
    const {code,quoteAt}=row,key=provider+'|'+code+'|'+quoteAt;
    const prior=endpoints.get(key);
    if(prior===null)return;
    const retainedConflict=typeof disputesEndpoint==='function'&&disputesEndpoint(row);
    if(retainedConflict&&(!disputedAt.has(code)||quoteAt>disputedAt.get(code).row.quoteAt))
      disputedAt.set(code,{row,blocked:true,contradiction:true});
    if(conflictOf(row)||retainedConflict||prior&&originalFields.some(k=>{
      if(provider!=='eastmoney'||!optionalFields.has(k))return differs(prior.first,row,k);
      if(row[k]==null)return false;
      const previous=prior.witnesses.get(k);
      if(!previous){prior.witnesses.set(k,row);return false;}
      return differs(previous,row,k);
    })){
      if(Array.isArray(conflictTicks))conflictTicks.push({code,quoteAt,quoteSource:provider});
      // Retain same-source contradictions even if aggregation has just
      // moved both copies outside the window. A later valid tick still wins.
      if(quality?.[provider]?.has(code))reject(row,true,provider);
      endpoints.set(key,null);
    }else if(!prior)endpoints.set(key,{first:row,witnesses:new Map(
      [...optionalFields].filter(k=>row[k]!=null).map(k=>[k,row]))});
  };
  const collect = (rows, wanted, now, provider) => {
    if (!Array.isArray(rows)) return;
    const allowed = new Set(wanted), observations = new Map();
    for (const row of rows) {
      if (!row || !allowed.has(row.code)) continue;
      const current = batchQuoteAtPublication(row, now);
      noteEndpoint(current,provider);
      if (current.quoteFreshness !== 'recent-unverified') {if(provider!=='research')reject(current,false,provider);continue;}
      // A wrong source label cannot establish recovery of the primary route.
      const blocked = provider !== 'research' && current.quoteSource !== provider ||
        nonMarketQuote(row) || conflictOf(row);
      if (provider === 'research') Object.assign(current,{canTrade:false,canNotify:false,verifiedLive:false,canTrain:false});
      const prior = observations.get(row.code);
      if (!prior || current.quoteAt > prior.row.quoteAt) observations.set(row.code, {row:current,blocked,original:row});
      else if (current.quoteAt === prior.row.quoteAt) {
        const merged=blocked||current.quoteSource!==prior.row.quoteSource?null:mergeRepeat(prior.row,current,now);
        if(merged&&!prior.blocked)prior.row=merged;
        else if(!merged){
          prior.blocked = prior.contradiction = true;
          prior.other??=current;
        }
      }
    }
    for (const [code, result] of observations) {
      const current = result.row, previous = chosen.get(code);
      const priorConflict=disputedAt.get(code);
      if((result.contradiction||conflictOf(current))&&(!priorConflict||current.quoteAt>priorConflict.row.quoteAt))
        disputedAt.set(code,result);
      const dispute=disputedAt.get(code);
      const unresolved=dispute&&current.quoteAt<=dispute.row.quoteAt;
      if(result.blocked||unresolved){
        if(provider!=='research')reject(current,unresolved,provider);
        if(quality&&unresolved&&!result.blocked&&provider==='tencent'&&dispute.row.quoteSource==='eastmoney')blockedByDispute.add(code);
        // D06 preserves a separate same-instant witness, never as a live recovery.
        if(!fastMonitor&&!result.blocked&&provider==='tencent'&&current.quoteAt===dispute.row.quoteAt){
          const isolated={sourceConflict:true,quoteFreshness:'unknown',quoteMissingReason:'conflicting-quote-evidence',
            canTrade:false,canNotify:false,canTrain:false,verifiedLive:false};
          const evidence=[dispute.row,dispute.other].filter(Boolean).map(r=>({
            ...Object.fromEntries(['code','quoteSource','quoteAt','receivedAt',...evidenceFields].map(k=>[k,r[k]])),
            reportedCanTrade:r.canTrade,reportedCanNotify:r.canNotify,...isolated}));
          observationsOnly.set(code,{...current,quoteConflictEvidence:evidence,...isolated});
        }
        continue;
      }
      if(quality&&provider!=='research')quality[provider].set(code,'inWindow');
      if (!previous || (previous.quoteSource === current.quoteSource && current.quoteAt > previous.quoteAt)) {
        chosen.set(code, current);
        if(timingRows)timingRows.set(code,provider!=='research'&&timingBasis(result.original));
      }
    }
  };
  // The isolated opening collector retains wire receipts, never reconstructed
  // quotes. Keep the callback local to this batch and out of monitor results.
  const evidenceOptions = typeof arguments[1]?.recordBytes==='function' ? {recordBytes:arguments[1].recordBytes} : undefined;
  // This hook only copies fresh public originals. Never give a display
  // consumer a mutable reference to the selected batch or wait for it.
  const display=fastMonitor&&dispatches&&arguments[1]?.focusDisplay;
  const scheduled=fastMonitor&&dispatches&&typeof arguments[1]?.noteReceipt==='function';
  const publicCodes=display&&Array.isArray(display.codes)?new Set(display.codes):null;
  if(publicCodes)for(const code of arguments[1]?.privateOnly||[])publicCodes.delete(code);
  const offered=publicCodes?.size?new Map():null;
  // noRow starts as a diagnostic default. A prior public display also
  // needs a first-hand, recognizable reply on both routes in this round.
  const originals=offered&&typeof display.missing==='function'?{eastmoney:new Map(),tencent:new Map()}:null;
  const offerDisplay=(provider,wanted,rows,startedAt,invalid)=>{
    try{
      const now=Date.now();
      if(!officialFocusSession(now)||crossedBreak(now))return;
      const requestedCodes=wanted.filter(c=>publicCodes.has(c));
      if(!requestedCodes.length)return;
      const allowed=new Set(requestedCodes),blocked=new Map(invalid);
      for(const tick of conflictTicks||[])if(allowed.has(tick.code)&&tick.quoteAt>(blocked.get(tick.code)||0))
        blocked.set(tick.code,tick.quoteAt);
      const withdrawn=[];
      for(const [code,quoteAt] of blocked)if(allowed.has(code))withdrawn.push({code,quoteAt});
      const accepted=[];
      for(const row of rows){
        if(!allowed.has(row?.code)||row.quoteSource!==provider||conflictOf(row)||nonMarketQuote(row)||
           disputedAt.get(row.code)?.row.quoteAt>=row.quoteAt||blocked.get(row.code)>=row.quoteAt)continue;
        const mark=wireMarks.get(row);
        if(!mark||mark.order<=fence||mark.startedAt<startedAt||mark.startedAt>row.receivedAt||
           offered.get(row.code)===mark.order)continue;
        offered.set(row.code,mark.order);
        accepted.push(row);
      }
      if(accepted.length||withdrawn.length)display.receive(structuredClone(accepted),{
        provider,requestedCodes,startedAt,attemptEndedAt:now,withdrawn,
        outcome:accepted.length?'returned':'invalid'})?.catch?.(()=>{});
    }catch{/* A display failure must not change monitoring or fallback. */}
  };
  const fetchMissing = async (provider, fetchRows, wanted) => {
    if (!wanted.length||crossedBreak(Date.now())) return;
    const spare=provider==='tencent',report=quality?.[provider];
    if(spare?tencentRestricted:eastmoneyRestricted){
      if(report)for(const code of wanted)report.set(code,'notDispatched');
      return;
    }
    // A primary can resume sooner after a split batch. Pace a repeated
    // backup on its own public originals, before the unchanged admission.
    if(spare&&scheduled&&priorFocusBatch.regularDue){
      const {producerMs,maxGapMs}=require('./src/core/refresh-cadence').REFRESH_LAYERS.focus;
      const at=Date.now(),hidden=new Set(arguments[1]?.privateOnly||[]);
      let earliest=Infinity,latest=0;
      for(const code of wanted){
        const prior=!hidden.has(code)&&priorFocusBatch.rows.tencent?.get(code);
        if(!prior?.dispatched||prior.receivedAt>at)continue;
        earliest=Math.min(earliest,prior.receivedAt);
        latest=Math.max(latest,prior.receivedAt);
      }
      let ready=latest+producerMs;
      // Several earlier packets can collapse into a single next request.
      // If one full timeout cannot fit all their windows, retain the original
      // backup schedule instead of extending the oldest wait for the newest.
      if(ready+FOCUS_TX_TIMEOUT>earliest+maxGapMs)
        ready=Math.min(ready,at+Math.max(0,priorFocusBatch.regularDue-routeDecision.selectedAt));
      if(ready>at&&sameFocusPeriod(at,ready)){
        await delay(ready-at);
        if(crossedBreak(Date.now()))return;
      }
    }
    if(report)for(const code of wanted)report.set(code,'noRow');
    // A matched but unusable wire row is distinct from a missing row.
    // Count it in this provider's existing diagnostics only. Later valid
    // observations, conflicts and transport outcomes take precedence.
    const previewAt=offered?Date.now():null,invalid=offered?new Map():null;
    const noteInvalid=(code,key)=>{
      if(previewAt&&publicCodes.has(code)&&typeof key==='string'&&key.startsWith(code+'|')){
        const quoteAt=Number(key.slice(code.length+1));
        if(Number.isSafeInteger(quoteAt)&&quoteAt>(invalid.get(code)||0))invalid.set(code,quoteAt);
      }
      if(report?.get(code)==='noRow')report.set(code,'invalid');
    };
    for(const code of wanted)(spare?txAttempted:emAttempted).add(code);
    const trace=spare&&report?{states:new Map()}:null;
    const noteOriginal=originals?(codes,wire,rows)=>{
      const confirmed=wire?.order>fence&&wire.startedAt>=previewAt&&rows?.some(r=>
        publicCodes.has(r.code)&&r.quoteSource===provider&&r.receivedAt>=wire.startedAt&&
        r.quoteFreshness==='recent-unverified'&&r.canTrade&&r.canNotify);
      const seen=originals[provider];
      for(const code of codes)if(publicCodes.has(code))seen.set(code,!seen.has(code)&&!!confirmed);
    }:undefined;
    if(trace&&previewAt)trace.beforeRepair=(rows,codes)=>offerDisplay(provider,codes,rows,previewAt,invalid);
    const reconcile=aborted=>{
      if(!trace?.started)return;
      for(const code of wanted){
        const outcome=trace.states.get(code);
        if(!outcome)report.set(code,'notDispatched');
        else if(outcome==='unavailable')report.set(code,'unavailable');
        else if(aborted&&outcome==='returned')report.set(code,'withheld');
      }
    };
    try {
      const rows = await fetchRows(wanted,fastMonitor?{monitor:true,noteEndpoint,noteInvalid,trace,noteOriginal}:evidenceOptions), now = Date.now();
      reconcile(false);
      refresh(now);
      collect(rows, wanted, now, provider);
      // Fully resolved batches publish directly. A later leg may still
      // need missing originals or a row that expired during the first repair.
      if(previewAt&&(invalid.size||conflictTicks?.length||
         requested.some(code=>!chosen.has(code)&&(!emAttempted.has(code)||!txAttempted.has(code)))))
        offerDisplay(provider,wanted,chosen.values(),previewAt,invalid);
    } catch (e) {
      if(e?.code==='MARKET_RESTRICTED'){restriction ||= e;if(spare)tencentRestricted=true;else eastmoneyRestricted=true;}
      lastError = e;
      if(trace?.started)reconcile(true);
      else if(report)for(const code of wanted)
        report.set(code,e?.rejectedBeforeStart===true&&!e.earlierDispatch?'notDispatched':'unavailable');
      batchQuoteWarn(provider, wanted, classifyNetErr(String(e && e.message || e)));
    }
  };
  // Only reorder the two existing routes on independently timed, same-session
  // evidence. Do not start a probe or change a provider rate / access gate.
  const routeDecision=fastMonitor?{selectedAt:Date.now()}:null;
  const preferTx=fastMonitor&&preferFocusBackup(routeDecision.selectedAt,routeDecision);
  if(routeDecision)routeDecision.first=preferTx?'tencent':'eastmoney';
  const routes=[['eastmoney',fetchBatchSnapshotEM],['tencent',fetchBatchSnapshotTx]];
  for (const [provider, fetchRows] of preferTx?routes.reverse():routes) {
    refresh(Date.now());
    await fetchMissing(provider, fetchRows, missing());
  }
  // A slow secondary request can expire a primary row that did not need the
  // secondary at its start. Give only these never-requested symbols one chance.
  refresh(Date.now());
  const second=routes[1],attempted=preferTx?emAttempted:txAttempted;
  await fetchMissing(...second,missing().filter(code=>!attempted.has(code)));
  refresh(Date.now());
  const remaining = missing().filter(code=>!disputedAt.has(code));
  if (remaining.length&&!crossedBreak(Date.now())) {
    try {
      const rows = require('./src/core/six-photo-backups').photoQuoteFallback(remaining);
      const now = Date.now();
      refresh(now);
      collect(rows, remaining, now, 'research');
    } catch (e) {
      if(e?.code==='MARKET_RESTRICTED')restriction ||= e;
      lastError = e;
      batchQuoteWarn('research', remaining, 'unavailable');
    }
  }
  // One clock for the entire published batch, after every request/backup read.
  const publishedAt=Date.now();
  refresh(publishedAt);
  if(dispatches)for(const row of chosen.values()){
    const mark=wireMarks.get(row);
    if(mark&&mark.order>fence)dispatches.set(row,mark.startedAt);
  }
  for(const [code,row] of observationsOnly)if(batchQuoteAtPublication(row,publishedAt).quoteFreshness!=="recent-unverified"||
    crossedBreak(publishedAt)||fastMonitor&&!sameFocusPeriod(row.quoteAt,publishedAt))observationsOnly.delete(code);
  if(quality){
    // Private-only marks never enter the public focus timing window.
    for(const code of arguments[1]?.privateOnly||[]){
      quality.eastmoney.delete(code);quality.tencent.delete(code);blockedByDispute.delete(code);
    }
    const arrived=recordFocusQuotes(quality,publishedAt,blockedByDispute,chosen,timingRows,routeDecision,dispatches);
    const noteReceipt=arguments[1]?.noteReceipt;
    if(arrived&&typeof noteReceipt==='function'){
      const end=require('./src/core/market-snapshot-quote-time').continuousDeadline(arrived);
      const period=require('./src/core/refresh-cadence').REFRESH_LAYERS.focus.producerMs;
      // Keep auctions and session boundaries on the original schedule.
      if(end!==null&&arrived+period<=end){
        const now=Date.now(),first=priorFocusBatch.primaryArrival;
        // Once the secondary work spans more than one backup timeout, the
        // earliest primary receipt must bound the next primary's start.
        if(first&&arrived-first>FOCUS_TX_TIMEOUT){
          const {maxGapMs}=require('./src/core/refresh-cadence').REFRESH_LAYERS.focus;
          priorFocusBatch.regularDue=Math.min(routeDecision.selectedAt+maxGapMs,arrived+period);
          noteReceipt(now-arrived,now-first,FOCUS_EM_TIMEOUT);
        }else noteReceipt(now-arrived);
      }
    }
  }
  if(rejected)for(const [code,row] of chosen)if(row.canTrade===true||row.canNotify===true)rejected.delete(code);
  if (!chosen.size && (restriction || lastError)) throw restriction || lastError;
  if(originals&&!restriction&&!lastError&&!crossedBreak(publishedAt)){
    const omissions=remaining.filter(code=>publicCodes.has(code)&&!chosen.has(code)&&!rejected?.has(code)&&
      !disputedAt.has(code)&&!conflictTicks?.some(t=>t.code===code)&&
      originals.eastmoney.get(code)&&originals.tencent.get(code)&&
      quality.eastmoney.get(code)==='noRow'&&quality.tencent.get(code)==='noRow');
    try{if(omissions.length)display.missing(omissions)?.catch?.(()=>{});}catch{/* Display only. */}
  }
  return requested.map(code => chosen.get(code)||observationsOnly.get(code)).filter(Boolean);
}

function batchQuoteAtPublication(row, now) {
  const validTime = value => Number.isSafeInteger(value) && value > 0 && value <= 8e15;
  const day = value => new Date(value + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const quoteAt = row && row.quoteAt, receivedAt = row && row.receivedAt;
  let quoteFreshness = 'unknown';
  if (row && typeof row.price === 'number' && Number.isFinite(row.price) && row.price > 0 &&
      typeof row.quoteSource === 'string' && row.quoteSource.trim() &&
      validTime(quoteAt) && validTime(receivedAt) && validTime(now)) {
    // A timestamp that was future at receipt never becomes valid merely by waiting.
    if (quoteAt > receivedAt || receivedAt > now) quoteFreshness = 'future';
    else if (now - quoteAt > 15000 || day(quoteAt) !== day(now)) quoteFreshness = 'stale';
    else quoteFreshness = 'recent-unverified';
  }
  const recent=quoteFreshness==='recent-unverified'&&(row.validUntil==null||validTime(row.validUntil)&&row.validUntil>=now);
  // A later batch may outlive this tick. Never retain its original grant or
  // infer a fresh notification grant from trading eligibility.
  const published={ ...row, quoteFreshness, canTrade: row?.canTrade === true && recent,
    ...(row?.canNotify!==undefined?{canNotify:row.canNotify===true&&recent}:{}) };
  if(typeof wireMarks!=='undefined')markWire(published,wireMarks.get(row));
  return published;
}
// Retain only aggregate history. The preceding logical batch holds timestamps
// for pairing and is replaced even when neither supplier produced a quote.
const focusWindows={eastmoney:[],tencent:[]};
const latestFocusExpiry={};
let priorFocusBatch={asOf:null,session:null,rows:{}};
const focusTimingCounts=()=>({reusedReceipt:0,abnormalOrder:0,received5To10:0,receivedOver10:0,sourceRepeated:0,advancedReceived5To10:0});
const focusTimingRanges=()=>Object.fromEntries(['receivedGapMs','sourceAdvanceMs','receiveDelayMs']
  .map(key=>[key,{count:0,min:null,max:null}]));
function mergeFocusRange(range,count,min,max){
  if(!count)return;
  range.count+=count;
  range.min=Math.min(range.min??min,min);
  range.max=Math.max(range.max??max,max);
}
// Keep auction dispatches on their original schedule. A focus request may
// not cross lunch or the local trading date, even if the reply looks new.
function sameFocusPeriod(start,now){
  const {aShareCalendarDate}=require('./src/core/a-share-calendar');
  if(now<start||aShareCalendarDate(start)!==aShareCalendarDate(now))return false;
  const {chinaMarketWindowHint}=require('./src/core/market-snapshot-quote-time');
  const first=chinaMarketWindowHint(start).window,last=chinaMarketWindowHint(now).window;
  const morning=window=>['pre-market','pre-open-or-auction-window','morning-continuous-window'].includes(window);
  return first!=='lunch-break'&&last!=='lunch-break'&&morning(first)===morning(last);
}
function focusTradingSession(at){
  const {aShareCalendarDate,MAX_MARKET_INSTANT}=require('./src/core/a-share-calendar');
  const {chinaMarketWindowHint}=require('./src/core/market-snapshot-quote-time');
  if(!Number.isSafeInteger(at)||at<=0||at>MAX_MARKET_INSTANT)return null;
  const hint=chinaMarketWindowHint(at);
  return hint.continuousTradingWindowHint?{day:aShareCalendarDate(at),window:hint.window}:null;
}
function officialFocusSession(at){
  const session=focusTradingSession(at);
  try{if(session&&providerDay(session.day)===true)return session;}catch{/* Calendar unavailable. */}
  return null;
}
function recordFocusQuotes(quality,asOf,blockedByDispute,chosen,timingRows,routeDecision,dispatches){
  let lastArrival=null,primaryArrival=null;
  // Compare after removing private symbols. The ephemeral token carries no
  // identifiers and cannot collide with another completion in the same ms.
  const pairToken=quality.eastmoney.size&&quality.eastmoney.size===quality.tencent.size&&
    [...quality.eastmoney.keys()].every(code=>quality.tencent.has(code))?Symbol():null;
  const {MONITOR_CAPACITY}=require('./src/core/monitor-capacity');
  const {quoteObservationView,QUOTE_NOTIFY_MAX_AGE_MS,quoteConstraints}=require('./src/core/quote-observation-view');
  const session=officialFocusSession(asOf);
  const sameSession=at=>{
    const observed=session&&focusTradingSession(at);
    return observed&&observed.day===session.day&&observed.window===session.window;
  };
  const prior=priorFocusBatch;
  const samePrevious=session&&prior.session?.day===session.day&&prior.session.window===session.window&&prior.asOf<=asOf;
  const nextRows={};
  for(const [provider,window] of Object.entries(focusWindows)){
    const current=quality[provider];
    const next=nextRows[provider]=new Map();
    if(!current.size)continue;
    const counts={requested:current.size,inWindow:0,conflict:0,staleAtReceipt:0,expiredWaiting:0,invalid:0,noRow:0,unavailable:0,notDispatched:0,withheld:0,blockedByDispute:0};
    if(provider==='tencent')for(const code of blockedByDispute)if(current.get(code)==='conflict')counts.blockedByDispute++;
    const timing={eligible:0,outsideSession:0,unverified:0,counts:focusTimingCounts(),ranges:focusTimingRanges()};
    const receiptDelayMs={count:0,min:null,max:null};
    // Keep only expiry counts for the latest provider batch. Reading cannot
    // renew an observation or infer permission from a valid original clock.
    const expiries=new Map(),receipts=new Map(),early=[];
    const effectiveLifetimeMs={count:0,min:null,max:null};
    for(const [code,reason] of current){
      counts[reason]++;
      if(reason!=='inWindow')continue;
      const row=chosen.get(code);
      if(row?.quoteSource!==provider||!timingRows.get(code)){
        timing.unverified++;
        continue;
      }
      const {quoteAt,receivedAt}=row;
      if(!sameSession(quoteAt)||!sameSession(receivedAt)){
        timing.outsideSession++;
        continue;
      }
      if(quoteObservationView(row,asOf).missingReason!==null){
        timing.unverified++;
        continue;
      }
      timing.eligible++;
      // Only an eligible public row whose transport began in this call can
      // pace the next scheduled request. A shared prior response is evidence
      // for diagnostics only, and cannot move the deadline.
      const sent=dispatches?.get(row);
      const dispatched=Number.isSafeInteger(sent)&&sent>0&&sent<=receivedAt&&!!sameSession(sent);
      if(dispatched){
        lastArrival=Math.max(lastArrival??0,receivedAt);
        if(provider==='eastmoney'&&routeDecision?.first===provider)primaryArrival=receivedAt;
      }
      const receiveDelay=receivedAt-quoteAt;
      mergeFocusRange(receiptDelayMs,1,receiveDelay,receiveDelay);
      const expiry=quoteAt+QUOTE_NOTIFY_MAX_AGE_MS;
      // Keep the original clocks. A shorter supplier lifetime never resets
      // them and cannot count a later ordinary expiry a second time.
      const until=Math.min(expiry,quoteConstraints(row).validUntil??Infinity);
      if(until<expiry)early.push({until,expiry});
      mergeFocusRange(effectiveLifetimeMs,1,until-asOf,until-asOf);
      expiries.set(expiry,(expiries.get(expiry)??0)+1);
      receipts.set(receivedAt,(receipts.get(receivedAt)??0)+1);
      const previous=samePrevious&&prior.rows[provider]?.get(code);
      const receivedGap=previous?receivedAt-previous.receivedAt:null;
      const sourceAdvance=previous?quoteAt-previous.quoteAt:null;
      if(previous&&(receivedGap<0||sourceAdvance<0||receivedGap===0&&sourceAdvance!==0)){
        timing.counts.abnormalOrder++;
        continue;
      }
      if(next.size<MONITOR_CAPACITY)next.set(code,{quoteAt,receivedAt,dispatched});
      if(!previous)continue;
      if(receivedGap===0){
        timing.counts.reusedReceipt++;
        continue;
      }
      mergeFocusRange(timing.ranges.receivedGapMs,1,receivedGap,receivedGap);
      const inTarget=receivedGap>=5000&&receivedGap<=10000;
      if(inTarget)timing.counts.received5To10++;
      else if(receivedGap>10000)timing.counts.receivedOver10++;
      if(sourceAdvance===0){
        timing.counts.sourceRepeated++;
        continue;
      }
      if(inTarget)timing.counts.advancedReceived5To10++;
      mergeFocusRange(timing.ranges.sourceAdvanceMs,1,sourceAdvance,sourceAdvance);
      mergeFocusRange(timing.ranges.receiveDelayMs,1,receiveDelay,receiveDelay);
    }
    if(asOf<window.at(-1)?.asOf)window.length=0;
    const batch={asOf,counts,timing,session,receiptDelayMs,pairToken,routeDecision};
    window.push(batch);
    latestFocusExpiry[provider]={batch,expiries,receipts,early,effectiveLifetimeMs};
    if(window.length>128)window.shift();
  }
  // Adjacent quote timings skip empty rounds. Pair only identical public
  // request sets from this completion, never unrelated fallback subsets.
  if(pairToken){
    const a=focusWindows.eastmoney.at(-1),b=focusWindows.tencent.at(-1);
    a.pairedEmpty=b.pairedEmpty=a.counts.inWindow===0&&b.counts.inWindow===0;
  }
  priorFocusBatch={asOf,session,rows:nextRows,primaryArrival};
  return lastArrival;
}
// Absolute times from the last public batch only. Never recreate arrival
// times from request completion or from the extrema of unrelated intervals.
function focusAgesAt(expiry,now){
  const {QUOTE_NOTIFY_MAX_AGE_MS}=require('./src/core/quote-observation-view');
  const receiptAgeMs={count:0,min:null,max:null},sourceAgeMs={count:0,min:null,max:null};
  let receiptsOver10s=0,eligible15s=0;
  for(const [at,count] of expiry.receipts){
    const age=now-at;
    mergeFocusRange(receiptAgeMs,count,age,age);
    if(age>10000)receiptsOver10s+=count;
  }
  for(const [at,count] of expiry.expiries){
    const age=now-(at-QUOTE_NOTIFY_MAX_AGE_MS);
    mergeFocusRange(sourceAgeMs,count,age,age);
    if(now<=at)eligible15s+=count;
  }
  const ages={receiptAgeMs,sourceAgeMs,receiptsOver10s};
  if(!expiry.early.length)return {eligible15s,ages};
  let expiredBySource=0;
  for(const {until,expiry:ordinary} of expiry.early)if(until<now&&now<=ordinary)expiredBySource++;
  ages.sourceOver15s=sourceAgeMs.count-eligible15s;
  ages.effectiveLifetimeMs={...expiry.effectiveLifetimeMs};
  return {eligible15s:eligible15s-expiredBySource,expiredBySource,ages};
}
function preferFocusBackup(now,trace){
  const decide=(reason,prefer=false)=>{
    if(trace)trace.reason=reason;
    return prefer;
  };
  // Three pairs of real completions. A single bad batch, a supplier
  // contradiction, a timer firing, or a transport 200 never shifts priority.
  const source=focusWindows.eastmoney,spare=focusWindows.tencent;
  if(source.length<3||spare.length<3)return decide('insufficient-history');
  if(now-source.at(-1).asOf>=30000)return decide('expired-primary-history');
  const session=focusTradingSession(now);
  if(!session)return decide('outside-session');
  const good=b=>b&&b.asOf<=now&&now-b.asOf<60000&&b.counts.requested>0&&
    b.timing.eligible===b.counts.requested&&b.counts.inWindow===b.counts.requested&&
    !b.timing.counts.abnormalOrder&&!b.timing.counts.sourceRepeated&&!b.timing.counts.reusedReceipt;
  const last=spare.at(-1);
  if(!good(last)||now-last.asOf>10000||last.timing.counts.advancedReceived5To10!==last.counts.requested)return decide('backup-timing-unverified');
  // A publication can wait on a slower supplier. Its completion time is
  // neither an original quote clock nor the receipt for every constituent.
  if(priorFocusBatch.asOf!==null){
    const expiry=latestFocusExpiry.tencent;
    if(!officialFocusSession(now)||expiry?.batch!==last||priorFocusBatch.asOf!==last.asOf||
       priorFocusBatch.rows.tencent?.size!==last.counts.requested)return decide('backup-timing-unverified');
    const {eligible15s,ages}=focusAgesAt(expiry,now);
    if(eligible15s!==last.counts.requested||ages.receiptAgeMs.count!==last.counts.requested||
       ages.receiptsOver10s>0)return decide('backup-timing-unverified');
  }
  const previous=source.slice(-3);
  const eligible=previous.every((b,i)=>{
    const w=focusTradingSession(b.asOf);
    if(w?.day!==session.day||w.window!==session.window||b.counts.inWindow||b.counts.conflict||
       b.counts.invalid||b.counts.withheld||b.counts.notDispatched||i&&b.asOf<=previous[i-1].asOf)return false;
    if(!b.pairToken)return false;
    const pair=spare.findLast(r=>r.pairToken===b.pairToken&&r.asOf===b.asOf);
    return good(pair)&&pair.counts.requested===b.counts.requested&&
      (i===0||pair.timing.counts.advancedReceived5To10===pair.counts.requested);
  });
  return eligible?decide('three-paired-recoveries',true):decide('paired-recovery-unverified');
}
function focusQuoteSummary(readAt=Date.now()){
  const session=officialFocusSession(readAt);
  const result={};
  for(const [provider,window] of Object.entries(focusWindows)){
    const history=summarizeFocusWindow(window);
    const last=window.at(-1);
    if(last?.routeDecision)history.lastRoute={...last.routeDecision,
      publishedAt:last.asOf,samePublicSample:!!last.pairToken};
    history.currentSession=null;
    result[provider]=history;
    if(!session)continue;
    const batches=window.filter(batch=>batch.asOf<=readAt&&batch.session?.day===session.day&&batch.session.window===session.window);
    const receiptDelayMs={count:0,min:null,max:null};
    for(const batch of batches){
      const {count,min,max}=batch.receiptDelayMs;
      mergeFocusRange(receiptDelayMs,count,min,max);
    }
    const expiry=latestFocusExpiry[provider];
    let latest=null,latestAges=null;
    if(expiry&&expiry.batch===batches.at(-1)){
      const {eligible15s,expiredBySource,ages}=focusAgesAt(expiry,readAt);
      latestAges=ages;
      const {requested,unavailable,notDispatched,withheld}=expiry.batch.counts;
      latest={requested,auditable:requested-unavailable-notDispatched-withheld,eligible15s};
      if(expiredBySource!==undefined)latest.expiredBySource=expiredBySource;
    }
    history.currentSession={...session,readAt,...summarizeFocusWindow(batches),receiptDelayMs,latest,latestAges};
  }
  return result;
}
function summarizeFocusWindow(window){
  const sums={pairedBatches:0,pairedEmpty:0,batches:window.length,asOf:window.at(-1)?.asOf??null,consecutiveEmpty:0,consecutiveUnavailable:0,coveragePct:null};
  const timing={eligible:0,outsideSession:0,unverified:0,...focusTimingCounts(),...focusTimingRanges()};
  for(const [index,batch] of window.entries()){
    if(batch.pairToken){
      sums.pairedBatches++;
      if(batch.pairedEmpty)sums.pairedEmpty++;
    }
    const {counts,timing:sample}=batch;
    for(const [key,count] of Object.entries(counts))sums[key]=(sums[key]??0)+count;
    sums.consecutiveEmpty=counts.inWindow?0:sums.consecutiveEmpty+1;
    sums.consecutiveUnavailable=counts.requested===counts.unavailable+counts.notDispatched+counts.withheld?sums.consecutiveUnavailable+1:0;
    timing.eligible+=sample.eligible;
    timing.outsideSession+=sample.outsideSession;
    timing.unverified+=sample.unverified;
    // Both ends of every pair must belong to the retained window.
    if(index===0)continue;
    for(const [key,count] of Object.entries(sample.counts))timing[key]+=count;
    for(const [key,{count,min,max}] of Object.entries(sample.ranges))mergeFocusRange(timing[key],count,min,max);
  }
  if(sums.requested>sums.unavailable+sums.notDispatched+sums.withheld)sums.coveragePct=Math.round(10000*sums.inWindow/sums.requested)/100;
  timing.withoutPrevious=timing.eligible-timing.reusedReceipt-timing.abnormalOrder-timing.receivedGapMs.count;
  sums.timing=timing;
  return sums;
}
function batchQuoteWarn(provider, codes, reason) {
  // The membership of a private watch list is not a public identifier.
  _srcWarn(`批量报价·${provider}`, `${reason}；本批${codes.length}只；保留其他有效行`);
}

async function fetchBatchSnapshotEM(codes) {
  // Leave time for the other provider within the five-second focus cycle.
  // Keep the same in-flight key and governor, including shared restrictions.
  const monitor=arguments[1]?.monitor===true;
  const recordBytes=arguments[1]?.recordBytes;
  // Member order is a consumer presentation choice, not a different supplier
  // quote contract. Keep the outer caller's order while sharing one wire read.
  const requested = new Set(codes);
  const secids = [...requested].sort().map(c => `${eastmoneyQuoteMarketId(c)}.${c}`).join(',');
  const u = `${EM}/api/qt/ulist.np/get?secids=${secids}&fltt=2&invt=2&np=1` +
    `&fields=f12,f13,f14,f2,f3,f5,f6,f8,f15,f16,f17,f18,f20,f21,f22,f62,f66,f184,f124,f10,f11,f69,f72,f75,f78,f81,f84,f87`;
  // 普通传输故障可试现有 curl；限制响应直接退出，不切换传输。
  const noteOriginal=monitor&&arguments[1]?.noteOriginal;
  const before=noteOriginal?wireSequence:0;
  const {data, receivedAt, wire, envelope} = await dedup('em-batch-quote|' + u, async () => {
    let j = null;
    const deadline=monitor?Date.now()+FOCUS_EM_TIMEOUT:null;
    try {
      j = recordBytes ? await rawGet(u,10000,null,recordBytes)
        : monitor ? await get(u,FOCUS_EM_TIMEOUT,deadline) : await get(u);
    } catch (e) {
      if (e?.code === 'MARKET_RESTRICTED'||e?.rejectedBeforeStart===true) throw e;
    }
    if (j && (invalidSpotPayload(j)||invalidSpotPayload(j.data))) throw new Error('Eastmoney quote rejected');
    if (!j || !j.data || !j.data.diff){
      const remaining=monitor?Math.min(FOCUS_EM_TIMEOUT,deadline-Date.now()):8000;
      if(remaining<=0)throw Error('重点行情主源时间已用完');
      try { j = monitor?await curlGet(u,remaining,undefined,false,
        focusAdmission(remaining)):await curlGet(u,8000,undefined,false,undefined,recordBytes); }
      catch(e){
        if(e?.rejectedBeforeStart===true)Object.defineProperty(e,'earlierDispatch',{value:true});
        throw e;
      }
    }
    if (!j || !j.data || !j.data.diff) throw new Error('snapshot EM+curl 双通道均无数据');
    if (!Array.isArray(j.data.diff)) throw new Error('Eastmoney batch quote shape unavailable');
    if (invalidSpotPayload(j)||invalidSpotPayload(j.data)) throw new Error('Eastmoney quote rejected');
    return {data:j.data.diff, envelope:[j,j.data],receivedAt:Date.now(),wire:typeof wireMarks!=='undefined'&&wireMarks.get(j)};
  });
  const matches=d=>typeof d?.f12==='string'&&/^\d{6}$/.test(d.f12)&&requested.has(d.f12)&&eastmoneyQuoteMarketMatches(d);
  const rows=eastmoneySpotRows(data,{matches,receivedAt,envelope,monitor,wire,
    noteInvalid:monitor?arguments[1]?.noteInvalid:undefined});
  // Shared earlier reads, ambiguous starts and malformed identities cannot
  // prove absence. They still follow the ordinary quote selection unchanged.
  if(noteOriginal&&wire?.order===before+1&&envelope[0].rc===0&&data.every(matches))
    noteOriginal(requested,wire,rows);
  return rows;
}

// 个股资金流历史（日K级），返回最近 n 天主力净流入
// 注：fflow 接口拒绝 Node TLS 指纹（ECONNRESET），Node 失败时自动走 curl 子进程
async function fetchFundFlowDays(code, days = 6) {
  const secid = (code.startsWith('6') || code.startsWith('9') && !code.startsWith('92')) ? `1.${code}` : `0.${code}`;
  const u = `${EMH}/api/qt/stock/fflow/daykline/get?lmt=${days}&klt=101&secid=${secid}` +
    `&fields1=f1,f2,f3,f7&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61,f62,f63,f64,f65`;
  const parse = j => {
    if (!Array.isArray(j?.data?.klines) || !j.data.klines.length || j.data.code!=null&&j.data.code!==code) return null;
    const retrievedAt = Date.now();
    const today=new Date(retrievedAt+28800000).toISOString().slice(0,10),seen=new Set();
    const rows=[];
    for(const s of j.data.klines){
      if(typeof s!=='string')return null;
      const p = s.split(',');
      // f51日期；f52主力=f55大单+f56超大单，仅为供应商订单大小分类估计。
      const day=p[0],at=Date.parse(day+'T00:00:00Z');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(at)||new Date(at).toISOString().slice(0,10)!==day||day>today||seen.has(day))return null;
      seen.add(day);
      rows.push({ date: day, main: observedFlowNumber(p[1]), small: observedFlowNumber(p[2]),
        mid: observedFlowNumber(p[3]), big: observedFlowNumber(p[4]), super: observedFlowNumber(p[5]),
        ...flowProvenance(retrievedAt) });
    }
    return rows.sort((a,b)=>a.date.localeCompare(b.date));
  };
  try {
    const j = await doGet(u, 6000);
    const r = parse(j);
    if (r) return r;
  } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e;}
  // 普通传输故障可试现有 curl；限制响应已在上一层立即抛出。
  try {
    const r2 = parse(await curlGet(u, 8000));
    if (r2) return r2;
  } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e;}
  // ⛔ 铁律③：两条通道都取不到 → 返回 null 是诚实的（不拿 0 冒充），但原来静默无日志，
  //    表现为「资金流门槛整列空白/全不达标」，排查时看不到是接口挂还是该票真无资金流。
  _srcWarn('资金流日线·两通道均失败', `fflow 日线 Node/curl 双通道均无数据 —— 返回 null，调用方须按「无资金流」处理，⛔ 不拿 0 冒充`);
  return null;
}

// curl 子进程 GET：每次真实请求使用同一供应商预算，不轮换域名
// referer 可覆盖；保留现有代理环境，限制响应不会切换域名或传输方式。
function curlGet(u, timeoutMs = 8000, referer, asBytes = false, admission, recordBytes) {
  // Prepare files before reserving a start. The run callback reaches execFile
  // synchronously, so slow local preparation cannot consume the wire interval.
  const os = require('os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v6-market-'));
  const headerFile = path.join(dir, 'headers');
  const bodyFile = path.join(dir, 'body');
  return marketRequests.run(u, async attempt => {
      timeoutMs=wireBudget(timeoutMs,admission);
      let wire;
      const transfer = await new Promise(resolve => {
        wire=startWire(attempt,'curl');
        execFile('curl', ['--disable', '--silent', '--show-error', '--max-redirs', '0', '--max-time', String(admission?timeoutMs/1000:Math.ceil(timeoutMs / 1000)),
          '--max-filesize', '8000000', '--proto', '=https', '--dump-header', headerFile,
          '--output', bodyFile, '--write-out', '%{http_code}',
          ...(String(u).startsWith('https://api.ashareapi.com/v1/kline?')?
            ['-H','User-Agent: FAYO/1.0 (historical research)','-H','Accept: application/json']:
            ['-H', 'User-Agent: Mozilla/5.0', '-H', 'Referer: ' + (referer || 'https://quote.eastmoney.com/')]), u],
          { maxBuffer: 65536, timeout: timeoutMs + 1000, windowsHide: true }, (err, stdout) => {
            attempt?.endWire?.();
            // curl may fail its body transfer after receiving a restriction header.
            const code = Number(String(stdout || '').trim());
            resolve({ status: code >= 100 && code <= 599 ? code : 0, failed: !!err });
          });
      });
      attempt?.response(transfer.status);
      let headers = {}, status = transfer.status,connectHeaderOnly=false;
      try {
        if (fs.statSync(headerFile).size > 65536) throw new Error('market headers too large');
        const text = fs.readFileSync(headerFile, 'utf8');
        // Only the last HTTP block applies (e.g. after a proxy CONNECT response).
        const block = text.trim().split(/\r?\n\r?\n/).filter(b => /^HTTP\//.test(b)).pop() || '';
        connectHeaderOnly=/^HTTP\/\S+\s+200\s+connection established(?:\r?\n|$)/i.test(block);
        if (!status) status = Number((/^HTTP\/\S+\s+(\d{3})/.exec(block) || [])[1]) || 0;
        for (const line of block.split(/\r?\n/).slice(1)) {
          const at = line.indexOf(':');
          if (at > 0 && line.slice(0, at).toLowerCase() === 'retry-after') headers['retry-after'] = line.slice(at + 1).trim();
        }
      } catch (e) {
        // A missing/oversized header cannot erase a restriction already reported
        // by curl's bounded status output. Use the conservative default cooldown.
        checkMarketResponse(u, status, {});
        throw e;
      }
      if(!connectHeaderOnly)attempt?.response(status);
      checkMarketResponse(u, status, headers);
      if (transfer.failed) throw new Error('market curl transport failed');
      if (status < 200 || status >= 300) throw new Error('market HTTP ' + status);
      if (fs.statSync(bodyFile).size > 8e6) throw new Error('market response too large');
      if (asBytes) return markWire(fs.readFileSync(bodyFile),wire);
      const body=fs.readFileSync(bodyFile,recordBytes?undefined:'utf8');
      recordBytes?.('eastmoney',Buffer.from(body),Date.now());
      return markWire(JSON.parse(body.toString('utf8')),wire);
  },admission).finally(() => {
      try { fs.rmSync(dir, { recursive: true, force: true }); }
      catch { console.warn('[em] market temporary cleanup failed'); }
  });
}

// 批量个股主力资金（push2 快照通道）：当日 f62 / 5日 f164 / 10日 f174 主力净流入（元）
// fflow 历史接口被反爬时，用此接口兜底供给"资金净流入"硬门槛
//
// ⚠️ 2026-09-29 补四级资金（超大单/大单/中单/小单）—— 用户质问："你推的大单流入，
//    可也有大单流出啊，到底是流入多还是流出多？" 只报一个净额确实答不上这个问题。
//    东财字段实测确认（2026-09-29 对 600293/000001/605366 三只验证）：
//      f62  主力净流入 = f66 + f72              （净额，已扣除对应级别的流出）
//      f66  超大单净额   f69 超大单净占比
//      f72  大单净额     f75 大单净占比
//      f78  中单净额     f81 中单净占比
//      f84  小单净额     f87 小单净占比
//    恒等式：f66+f72+f78+f84 === 0（买到的金额必然等于卖出的金额）
//    四级正负反映供应商订单大小分类下的净额，不能识别实际投资者身份：
//      超大单 + 小单 -  = 超大单净流入、小单净流出
//      超大单 - 大单 +  = 超大单净流出、大单净流入
//    以前只推 f62 这一个数字，等于把"主力内部打架"这种关键信息直接丢掉。
async function fetchBatchFlowEM(codes) {
  const requested=[...new Set((Array.isArray(codes)?codes:[]).filter(code=>typeof code==='string'&&/^\d{6}$/.test(code)))];
  const wireCodes=[...requested].sort(), startedAt=Date.now();
  const chunks = [];
  for (let i = 0; i < wireCodes.length; i += 100) chunks.push(wireCodes.slice(i, i + 100));
  const one = async batch => {
    const secids = batch.map(c => (c.startsWith('6') || c.startsWith('9') && !c.startsWith('92')) ? `1.${c}` : `0.${c}`).join(',');
    const u = `${EM}/api/qt/ulist.np/get?secids=${secids}&fltt=2&invt=2&np=1&fields=f12,f62,f164,f174,f184,f66,f69,f72,f75,f78,f81,f84,f87`;
    const {j,retrievedAt} = await dedup('em-batch-funds|' + u, async () => {
      let j = null;
      try { j = await get(u, 8000); } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e;}
      if (!Array.isArray(j?.data?.diff)) j = await curlGet(u, 8000); // Node 被拒时走 curl
      return {j,retrievedAt:Date.now()};
    });
    if (!Array.isArray(j?.data?.diff)) {
      // This batch has no usable response. The outer receipt records failure;
      // a wholly unavailable request must not look like a successful zero set.
      _srcWarn('批量资金流·来源响应不可用', `同一东财来源的现有传输未返回有效响应；本批${batch.length}只，记录采集失败，不当作净流入为0`);
      return [];
    }
    const wanted=new Set(batch);
    return uniqueFlowRows(j,retrievedAt,d=>wanted.has(d.f12),d => ({
      code: d.f12, today: observedFlowNumber(d.f62), d5: observedFlowNumber(d.f164),
      d10: observedFlowNumber(d.f174), pct: observedFlowNumber(d.f184),
      ...orderSizeFields(d),
      ...flowProvenance(retrievedAt)
    }));
  };
  // The generic pool discards all completed batches when one worker is
  // restricted and hides ordinary terminal failures as null. Own the outcome
  // here while retaining that pool's original bound and ordinary retry limit.
  let restriction=null;
  const failures=new Map(),attempts=new Map();
  const results=await pool(chunks,async (batch,index)=>{
    if(restriction){if(!attempts.has(index))failures.set(index,'NOT_STARTED_SOURCE_RESTRICTED');return [];}
    attempts.set(index,(attempts.get(index)||0)+1);
    try{
      const rows=await one(batch);failures.delete(index);
      if(!rows.length)failures.set(index,'NO_USABLE_ROWS');
      else if(rows.length<batch.length)failures.set(index,'PARTIAL_RESPONSE');
      else if(rows.some(row=>!Number.isFinite(row.today)||!Number.isFinite(row.pct)))failures.set(index,'INCOMPLETE_TODAY_FIELDS');
      return rows;
    }catch(error){
      const limited=error?.code==='MARKET_RESTRICTED';
      failures.set(index,limited?'SOURCE_RESTRICTED':
        /timeout|ECONN|ENOTFOUND|socket/i.test(String(error?.code||'')+' '+String(error?.message||''))?'TRANSPORT_FAILURE':'RESPONSE_UNAVAILABLE');
      if(limited){restriction ||= error;return [];}
      throw error; // Only ordinary failures retain the existing bounded retry.
    }
  },4);
  const byCode=new Map(results.filter(Array.isArray).flat().map(row=>[row.code,row]));
  const rows=requested.map(code=>byCode.get(code)).filter(Boolean);
  const completeToday=rows.filter(row=>Number.isFinite(row.today)&&Number.isFinite(row.pct)).length;
  const observed=rows.filter(row=>['today','pct','d5','d10','superNet','bigNet','midNet','smallNet'].some(key=>Number.isFinite(row[key]))).length;
  const batches=chunks.map((codes,index)=>Object.freeze({index,codes:Object.freeze(codes.slice()),
    attempts:attempts.get(index)||0,reasonCode:failures.get(index)||null,
    returned:codes.filter(code=>byCode.has(code)).length,
    missingCodes:Object.freeze(codes.filter(code=>!byCode.has(code))),
    incompleteTodayCodes:Object.freeze(codes.filter(code=>byCode.has(code)&&
      (!Number.isFinite(byCode.get(code).today)||!Number.isFinite(byCode.get(code).pct))))}));
  const coverage=Object.freeze({schemaVersion:1,provider:'eastmoney',startedAt,finishedAt:Date.now(),
    status:!requested.length?'empty-request':!rows.length?'unavailable':completeToday===requested.length?'observed':'partial',
    requested:requested.length,returned:rows.length,observedMetricRows:observed,completeTodayRows:completeToday,
    originalTimeKnownRows:rows.filter(row=>Number.isSafeInteger(row.sourceTimestamp)&&row.sourceTimestamp>0).length,
    currentUseCertified:false,batches:Object.freeze(batches)});
  if(requested.length&&!rows.length){
    const error=Object.assign(new Error(restriction?'Market supplier temporarily restricted':'Eastmoney funds source unavailable'),
      {code:restriction?'MARKET_RESTRICTED':'FUNDS_SOURCE_UNAVAILABLE',provider:'eastmoney',fundsCoverage:coverage});
    if(restriction)for(const key of ['status','statusCode','resumeAt','stateUnavailable','restrictionOrigin']){
      const value=restriction[key];
      if(typeof value==='number'&&Number.isFinite(value)||typeof value==='boolean'||typeof value==='string'&&/^[a-z-]{1,60}$/.test(value))error[key]=value;
    }
    throw error;
  }
  // Compatible array API. Receipt clocks never replace a supplier funds clock.
  Object.defineProperty(rows,'fundsCoverage',{value:coverage,enumerable:false});
  return rows;
}

// 供应商订单大小分类的净额对比；净额不能证明投资者身份或总参与度。
// dir: 'in'主力口径净流入 / 'out'主力口径净流出 / 'mixed'分类分歧 / 'flat'净额较小
function flowBalance(t = {}) {
  const sup = observedFlowNumber(t?.superNet), big = observedFlowNumber(t?.bigNet);
  const mid = observedFlowNumber(t?.midNet), sml = observedFlowNumber(t?.smallNet);
  if ([sup, big, mid, sml].some(value => value === null)) {
    return { dir: 'unknown', label: '订单大小分类净额缺失，无法判断净流入方向',
      main: sup !== null && big !== null ? sup + big : null,
      superNet: sup, bigNet: big, midNet: mid, smallNet: sml, consistent: null };
  }
  const main = sup + big;
  const sum = sup + big + mid + sml;
  // 数据自检：四级净额数学上必须归零，偏差过大说明接口字段串位或被限流返回脏值
  const gross = Math.abs(sup) + Math.abs(big) + Math.abs(mid) + Math.abs(sml) || 1;
  const consistent = Math.abs(sum) / gross < 0.02;
  const midSmall = mid + sml;
  let dir = 'flat', label = '主力口径净额相对较小，不能据此判断总成交参与度';
  if (!consistent) {
    // 恒等式被打破 = 接口字段串位 / 被限流返回脏值，此时说什么"买多卖少"都是编的
    dir = 'unknown'; label = '⚠️ 四级净额不守恒（数据源疑似串位或限流脏值），买卖力量判不出来，本条仅作线索';
  } else if (Math.abs(main) < gross * 0.08) { dir = 'flat'; }
  else if (main > 0 && sup <= 0 && big > 0) { dir = 'mixed'; label = '超大单净额非正、大单净流入 → 主力口径净流入，分类方向分歧'; }
  else if (main < 0 && sup < 0 && big > 0) { dir = 'mixed'; label = '超大单净流出、大单净流入 → 主力口径净流出，分类方向分歧'; }
  else if (main > 0 && sup > 0 && midSmall < 0) { dir = 'in'; label = '超大单净流入、中小单合计净流出 → 主力口径净流入'; }
  else if (main < 0 && sup < 0 && midSmall > 0) { dir = 'out'; label = '超大单净流出、中小单合计净流入 → 主力口径净流出'; }
  else if (main < 0 && sup >= 0 && big < 0) { dir = 'mixed'; label = '超大单净额非负、大单净流出 → 主力口径净流出，分类方向分歧'; }
  else if (main > 0) { dir = 'in'; label = '大单与超大单合计净流入（供应商主力口径）'; }
  else { dir = 'out'; label = '大单与超大单合计净流出（供应商主力口径）'; }
  return { dir, label, main, superNet: sup, bigNet: big, midNet: mid, smallNet: sml, consistent };
}

// ---------- 备用数据源：腾讯/新浪（共享各供应商预算）----------
function txGet(url, referer = 'https://gu.qq.com', monitor = false) {
  // The spare shares provider starts with indices and the roster sweep. Allow
  // two one-second slots ahead of it, still within a single focus period.
  const timeout=monitor?FOCUS_TX_TIMEOUT:8000;
  return nodeGetBytes(url,timeout,{ 'User-Agent': 'Mozilla/5.0', 'Referer': referer },
    monitor?focusAdmission(timeout,2800):undefined);
}
function requestQuoteBytes(url, {withReceipt=false,focusWire=false}={}) {
  // The server's index consumers share this same transport and supplier budget.
  // Do not expose a general URL fetcher through their fixed quote request path.
  let target;
  try { target = new URL(url); } catch { return Promise.reject(Error('行情请求地址无效')); }
  if (target.protocol !== 'https:' || target.hostname !== 'qt.gtimg.cn' || target.port || target.username || target.password || target.search || target.hash ||
      url.length > 8192 || !/^\/q=(?:s_)?(?:sh|sz|bj)\d{6}(?:,(?:s_)?(?:sh|sz|bj)\d{6})*$/.test(target.pathname))
    return Promise.reject(Error('仅允许固定腾讯报价端点'));
  const contract=target.origin+'/q='+[...new Set(target.pathname.slice(3).split(','))].sort().join(',');
  return dedup('quote-bytes|' + contract, async()=>({bytes:await txGet(url,undefined,focusWire===true),receivedAt:Date.now()}))
    .then(packet=>withReceipt?{bytes:Buffer.from(packet.bytes),receivedAt:packet.receivedAt,wire:typeof wireMarks!=='undefined'&&wireMarks.get(packet.bytes)}:Buffer.from(packet.bytes));
}
const txJSON = async url => JSON.parse((await txGet(url)).toString('utf8'));

function txMarket(code) {
  // ⛔ oa 轮（2026-10-29）：支持东财带点格式指数代码——'1.000001'=上证(sh)、'0.399001'=深成(sz)。
  //    不带点维持原个股判据（txRaw 负责剥前缀）。
  if (/\./.test(code)) return code.startsWith('1.') ? 'sh' : code.startsWith('0.') ? 'sz' : 'sh';
  if (code.startsWith('4') || code.startsWith('8') || code.startsWith('92')) return 'bj';
  if (code.startsWith('6') || code.startsWith('9') || code.startsWith('68')) return 'sh';
  return 'sz';
}
// 剥掉东财市场前缀取纯数字代码（个股原样返回）
function txRaw(code) { return /\./.test(code) ? code.split('.')[1] : code; }

// 腾讯日K线（前复权）：date/open/close/high/low/volume；pct与turnover由调用方补
async function fetchKlineTx(code, days = 95) {
  const m = txMarket(code);
  const raw = txRaw(code);
  const j = await txJSON(`https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${m}${raw},day,,,${days},qfq`);
  if (j?.code != null && j.code !== 0) return null;
  // The provider key includes the exchange. Do not reduce an index such as
  // sh000001 to a bare stock identity on the returned history.
  const key=Object.keys(j?.data||{}).find(k=>k===m+raw);
  if(!key)return null;
  const payload=j.data[key]||{};
  const supplied=key.slice(m.length),stock=/^\d{6}$/.test(code);
  if(supplied!==raw||[payload.code,payload.qt?.[key]?.[2]].some(v=>v!=null&&v!==supplied&&v!==key))return null;
  const adjusted=Array.isArray(payload.qfqday)&&payload.qfqday.length>0;
  // An index has no dividend adjustment. A stock's raw day series must not masquerade as qfq.
  const isIndex=/^(?:1\.000|0\.399)\d{3}$/.test(code);
  const arr=adjusted?payload.qfqday:isIndex?payload.day:null;
  if(!Array.isArray(arr)||!arr.length||arr.some(row=>!Array.isArray(row)||row.length<6||
    row.slice(1,6).some(v=>!(typeof v==='number'&&Number.isFinite(v)&&v>=0 ||
      typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v)))))return null;
  // ⚠️ 2026-10-02 实测修：腾讯对【科创板】(688xxx / 689xxx) 返回的成交量单位是「股」，
  //    其它板块一律是「手」，差整整 100 倍。原来这里无差别按「手」处理并 ×100 算成交额，
  //    结果科创板票的量能被放大 100 倍、成交额算成几千亿（688008 实为 54 亿，算出 5434 亿）。
  //    凡是「放量/缩量/量比/大单流入」的判断，科创板票全是错的。
  //    判据：同花顺 amount/(volume*close) 在科创板上同样是 ≈100（即同花顺是「手」），
  //    而腾讯 688 段的 amount/(vol*close) ≈ 1。以下按板块归一到「手」。
  const isSTAR = require('./src/core/public-market').tencentVolumeUnit(raw)==='shares';
  // Keep integer lots for legacy strategies; preserve odd shares for measurements.
  const unitFix = isSTAR ? 0.01 : 1;
  const rows = arr.map(r => ({
    date: r[0], open: +r[1], close: +r[2], high: +r[3], low: +r[4],
    ...(isSTAR ? {reportedVolumeShares:+r[5]} : {}),
    volume: Math.round(+r[5] * unitFix), amountMethod:'close-times-volume-estimate', turnover: null
  }));
  // The original estimate does not require a prior bar. Include the first row.
  for (const row of rows) {
    const amount = (row.reportedVolumeShares ?? row.volume * 100) * row.close;
    if (!Number.isFinite(amount)) return null;
    row.amount = amount;
  }
  if(!require('./src/core/kline-source-continuity').dailyProviderRowsValid(rows,Date.now()))return null;
  return { ...(stock?{code:supplied}:isIndex?{indexCode:code}:{}),name: '', rows:require('./src/core/kline-source-continuity').dailyProviderChanges(rows), src: 'tx', adjust: adjusted?'qfq':'unadjusted',frequency:'1d',receivedAt:Date.now(),
    volumeUnit:'lots',sharesPerLot:100,amountUnit:'CNY',amountMethod:'close-times-volume-estimate' };
}

// ---------------- 同花顺日K（数据源第二梯队，腾讯之外再兜一层）----------------
// 2026-10-02 实测三源健康度：
//   · 东财 push2his：HTTP 200 但 rc:102 / data:null（被拒，不是网络问题）；push2 快照直接连不上
//   · 腾讯 web.ifzq.gtimg.cn：正常（当前唯一在用的降级源，单点风险）
//   · 同花顺 d.10jqka.com.cn：正常 —— 补进来做第三源，别把命全押在腾讯上
// 接口：https://d.10jqka.com.cn/v6/line/hs_<code>/01/last.js
//   ⚠️ 路径编号 = [周期][复权]：0=日 1=周 2=月；复权位 0/1/2。
//      实测「01」= 日K + 前复权，OHLC 与腾讯 qfq 完全一致（600000 9/30：开9.22 高9.49 低9.16 收9.48）。
//      「11」是周K、「21」是月K —— 千万别当成日K取（踩过：last180.js 看着像日K其实是周间隔）。
//   返回 JSONP，data 是字符串：`日期,开,高,低,收,成交量(股),成交额(元),换手率,,,0`
//   ⚠️ 顺序是 开/高/低/收（不是腾讯那种 开/收/高/低），且成交量单位是「股」不是「手」。
const THS_LINE = 'https://d.10jqka.com.cn/v6/line/hs_';
let _thsKFail = 0, _thsKDownUntil = 0;
const THS_K_FAIL_MAX = 5, THS_K_DOWN_MS = 5 * 60 * 1000;
function thsKlineDown() { return Date.now() < _thsKDownUntil; }
async function fetchKlineThs(code, days = 95) {
  // This hs_ adapter can authenticate only six-digit stock payloads.
  // Never strip an index's market prefix or spend a request it cannot parse.
  if (!/^\d{6}$/.test(code) || thsKlineDown()) return null;
  try {
    const text = await thsGet(`${THS_LINE}${code}/01/last.js`, 12000);
    const m = /^\s*quotebridge_v6_line_hs_(\d{6})_01_last\(([\s\S]*)\);?\s*$/.exec(text);
    if (!m||m[1]!==code) return null;
    const o = JSON.parse(m[2]);
    if(o?.code!=null&&o.code!==m[1]&&o.code!=='hs_'+m[1])return null;
    const raw = String(o.data || '').split(';').filter(Boolean);
    if (!raw.length||raw.some(s=>!/^\d{8},/.test(s))) return null;
    const observed = v => /^\d+(?:\.\d+)?$/.test(v) && Number.isFinite(+v) ? +v : null;
    let arr = raw.map(s => s.split(',')).map(f => ({
      date: `${f[0].slice(0, 4)}-${f[0].slice(4, 6)}-${f[0].slice(6, 8)}`,
      open: +f[1] || 0, high: +f[2] || 0, low: +f[3] || 0, close: +f[4] || 0,
      reportedVolumeShares: observed(f[5]),
      volume: observed(f[5])==null ? null : Math.round(+f[5] / 100),
      amount: observed(f[6]),
      turnover: observed(f[7]),
    })).filter(r => r.close > 0 && r.volume > 0);
    // ⚠️ 2026-10-19 it2：过滤条件加 `r.volume > 0`——同花顺对「当天成交未结算」的票会返回
    //   close 有值但 volume=0 的半成品柱（is 轮奥士康实证：10-19 那根 close=75 但 vol=0，
    //   且同花顺随后把 10-19 整根撤回、最新退回 10-16）。这种柱 close 也可能是盘中价不是收盘价，
    //   整根不可信，必须丢弃等数据源就绪重拉，绝不能写进 .kline_cache 再被 volPricePattern 等当「缩量」误判。
    if (days > 0 && arr.length > days) arr = arr.slice(-days);
    if(!require('./src/core/kline-source-continuity').dailyProviderRowsValid(arr,Date.now()))return null;
    _thsKFail = 0;
    return { code:m[1],name: o.name || '', rows: require('./src/core/kline-source-continuity').dailyProviderChanges(arr), src: 'ths', adjust: 'qfq',frequency:'1d',receivedAt:Date.now(),
      volumeUnit:'lots',sharesPerLot:100,amountUnit:'CNY',amountMethod:'reported' };
  } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e;
    if (++_thsKFail >= THS_K_FAIL_MAX) {
      _thsKDownUntil = Date.now() + THS_K_DOWN_MS;
      _thsKFail = 0;
      console.warn(`[em] 同花顺K线连续失败${THS_K_FAIL_MAX}次 → ${THS_K_DOWN_MS / 60000}分钟内不再重试`);
    }
    return null;
  }
}

// Full-market and priority reads share the same governor and physical request
// coalescing as the legacy 60-code route. No parallel supplier starts here.
function tencentBlockOrder(requested,options){
  const focus=new Set((options.focus||[]).slice(0,220));
  // Focus symbols finish close to publication. Rotate the rest on successive
  // sweeps so that an outage does not repeatedly starve the same suffix.
  // Keep the original focus suffix in place. C03 can only use spare
  // capacity on a complete sweep; never defer gaps or change a focus tick.
  const pools=new Set(options.incremental&&!options.monitor&&!options.priorCovered?.size&&Array.isArray(options.poolFocus)?
    options.poolFocus.slice(0,220-focus.size):[]);
  const sorted=[...requested].sort(), regular=sorted.filter(c=>!focus.has(c)&&!pools.has(c));
  const offset=Number.isSafeInteger(options.offset)&&options.offset>=0?options.offset%Math.max(1,regular.length):0;
  let order=[...regular.slice(offset),...regular.slice(0,offset)];
  // Same roster, one round only. A truncated sweep must not repeatedly
  // serve the overlapping prefix. Never carry prices or change focus order.
  const prior=options.priorCovered;
  if(options.incremental&&!options.monitor&&prior?.size)
    order=[...order.filter(c=>!prior.has(c)),...order.filter(c=>prior.has(c))];
  if(pools.size)order.push(...sorted.filter(c=>pools.has(c)&&!focus.has(c)));
  return order.concat(sorted.filter(c=>focus.has(c)));
}
async function collectTencentBlocks(requested,options){
  const todo=tencentBlockOrder(requested,options);
  const focusStart=options.monitor?Date.now():null;
  const chosen=new Map();
  let limit=options.monitor?220:600,consecutive=0,completed=0,lastError;
  const sparse=[],trace=options.monitor?options.trace:null;
  if(trace)trace.started=true;
  const read=async codes=>{
    const startedAt=Date.now();
    if(options.monitor&&!sameFocusPeriod(focusStart,startedAt))return;
    // Only the original full sweep can bind an actual backup request to
    // its frozen roster. The callback consumes these codes in memory.
    const request=options.incremental&&!options.monitor?{requestedCodes:[...codes]}:{};
    let rows,failed=false,notDispatched=false;
    try{
      rows=await fetchBatchSnapshotTx(codes,{wire:true,noteEndpoint:options.noteEndpoint,focusWire:options.monitor===true,
        noteInvalid:options.monitor===true?options.noteInvalid:undefined,noteOriginal:options.noteOriginal});
      if(trace){
        for(const code of codes)trace.states.set(code,'noRow');
        for(const r of rows)trace.states.set(r.code,'returned');
      }
      completed++;
    }catch(error){
      options.noteOriginal?.(codes);
      // A refused repair did not dispatch. Keep the original block's
      // outcome, including a missing row or an earlier wire failure.
      if(trace&&error?.rejectedBeforeStart!==true)
        for(const code of codes)if(!trace.states.has(code))trace.states.set(code,'unavailable');
      if(error?.code==='MARKET_RESTRICTED'){
        if(options.onBatch)await options.onBatch([],{provider:'tencent',startedAt,requested:codes.length,...request,outcome:'restricted',
          notDispatched:error?.rejectedBeforeStart===true,attemptEndedAt:Date.now()});
        if(!options.monitor&&chosen.size&&typeof options.onRestrictedPrefix==='function')options.onRestrictedPrefix([...chosen.values()]);
        throw error;
      }
      failed=true;notDispatched=error?.rejectedBeforeStart===true;lastError=error;rows=[];
    }
    if(!rows.length){
      if(options.onBatch)await options.onBatch([],{provider:'tencent',startedAt,requested:codes.length,...request,attemptEndedAt:Date.now(),notDispatched,outcome:failed?'failed':'empty'});
      consecutive++;return;
    }
    consecutive=0;
    if(options.completeFields){
      const at=Date.now();
      rows=rows.map(row=>options.completeFields(row,at));
    }
    for(const row of rows)chosen.set(row.code,row);
    if(options.onBatch)await options.onBatch(rows.map(r=>({...r})),{provider:'tencent',startedAt,requested:codes.length,...request,attemptEndedAt:Date.now(),outcome:'returned'});
  };
  for(let i=0;i<todo.length&&consecutive<4;){
    const block=todo.slice(i,i+limit);
    i+=block.length;
    await read(block);
    const missing=block.filter(c=>!chosen.has(c));
    if(!missing.length||block.length<=60)continue;
    if(trace?.beforeRepair)trace.beforeRepair(block.map(c=>chosen.get(c)).filter(Boolean),block);
    // One absent security per page used to add a round trip to every
    // page. Pool sparse retries only for full sweeps, never for monitors.
    if(missing.length*4<block.length&&options.incremental&&!options.monitor){
      sparse.push(...missing);
      continue;
    }
    if(missing.length*4>=block.length)limit=limit>220?180:60;
    for(let j=0;j<missing.length&&consecutive<4;j+=60){
      const repair=missing.slice(j,j+60);
      await read(repair);
      if(trace?.beforeRepair&&j+60<missing.length&&consecutive<4)
        trace.beforeRepair(repair.map(c=>chosen.get(c)).filter(Boolean),repair);
    }
  }
  for(let j=0;j<sparse.length&&consecutive<4;j+=60)await read(sparse.slice(j,j+60));
  if(!completed&&lastError)throw lastError;
  const now=Date.now();
  return requested.filter(code=>chosen.has(code)).map(code=>{
    const row=chosen.get(code);
    return row.sourceConflict?row:batchQuoteAtPublication(row,now);
  });
}

// Legacy consumers retain the 60-code contract. Larger governed blocks are
// opt-in for the original market acquisition and focused monitor only.
async function fetchBatchSnapshotTx(codes) {
  const requested = [...new Set(codes)], out = [];
  const options=arguments[1];
  if(options?.incremental===true||options?.monitor===true)return collectTencentBlocks(requested,options);
  const wireLimit=options?.wire===true?600:60;
  const wireCodes=[...requested].sort();
  let lastError, completed = 0, consecutiveFailures = 0;
  for (let i = 0; i < wireCodes.length; i += wireLimit) {
    const batchCodes = wireCodes.slice(i, i + wireLimit);
    try {
      const batch = batchCodes.map(c => txMarket(c) + c).join(',');
      const {bytes,receivedAt,wire}=await requestQuoteBytes(`https://qt.gtimg.cn/q=${batch}`,{withReceipt:true,focusWire:options?.focusWire===true});
      options?.recordBytes?.('tencent',Buffer.from(bytes),receivedAt);
      const text = new TextDecoder('gbk').decode(bytes);
      const re = /v_(?:sh|sz|bj)(\d{6})="([^"]*)"/g;
      const wanted = new Set(batchCodes);
      let m,unexpected=false;
      while ((m = re.exec(text))) {
        const f = m[2].split('~');
        // A Shanghai index and a Shenzhen equity can share the same six digits.
        if (!wanted.has(m[1]) || m[0].slice(2, 4) !== txMarket(m[1])) {unexpected=true;continue;}
        if (f.length < 46 || f[2] !== m[1]) {options?.noteInvalid?.(m[1]);continue;}
        const price = observedFlowNumber(f[3]);
        if (price === null || price <= 0) {options?.noteInvalid?.(m[1]);continue;}
        const scaled = (value, places = 0) => {
          const number = observedFlowNumber(value);
          if(number===null||places===0)return number;
          // Move the decimal point in the wire text before converting units.
          // Multiplying a binary float can invent a cross-provider discrepancy.
          const [significand,exponent='0']=value.trim().split(/e/i);
          const result=Number(`${significand}e${Number(exponent)+places}`);
          return Number.isFinite(result) ? result : null;
        };
        let quoteAt = null;
        try { quoteAt = require('./src/core/public-market').timestamp(f[30] || ''); } catch {}
        const quoteFreshness = quoteAt === null ? 'unknown' : quoteAt > receivedAt ? 'future' : receivedAt - quoteAt > 15000 ? 'stale' : 'recent-unverified';
        // Same full quote already in hand. Field offsets match EasyQuotation
        // 7778c1b9, easyquotation/tencent.py L76-85. Keep unconfirmed values
        // in this process only. No JSON persistence, f10 alias or strategy use.
        const extra=f.length>=50?Object.freeze({code:m[1],price,quoteAt,receivedAt,
          upper:scaled(f[47]),lower:scaled(f[48]),ratio:scaled(f[49])}):null;
        const parsed={
          ...(extra?{[Symbol.for('fayo.tx.quoteCheck')]:extra}:{}),
          quoteSource: 'tencent', priceBasis:'unadjusted', quoteAt, receivedAt, quoteFreshness, baseAnalysisAllowed:true, canTrade:quoteFreshness === 'recent-unverified',
          quoteMode:'public-live-unverified',tradeDate:quoteAt?new Date(quoteAt+28800000).toISOString().slice(0,10):null,
          canNotify:quoteFreshness==='recent-unverified',
          code: m[1], name: f[1], price, pct: scaled(f[32]),
          volume: scaled(f[6]), volumeUnit:require('./src/core/public-market').tencentVolumeUnit(m[1]),
          amount: scaled(f[37], 4), amountUnit:'CNY', amountMethod:'reported', turnover: scaled(f[38]),
          high: scaled(f[33]), low: scaled(f[34]), open: scaled(f[5]), preClose: scaled(f[4]),
          mktcap: scaled(f[45], 8), floatCap: scaled(f[44], 8),
          speed: null, speedStatus:"no-verified-field", listedDate: null, mainInflow: null, mainPct: null
        };
        out.push(wire?markWire(parsed,wire):parsed);
      }
      if(options?.noteOriginal)options.noteOriginal(batchCodes,
        !unexpected&&/^[;\s]*$/.test(text.replace(re,''))?wire:null,out);
      completed++;
      consecutiveFailures = 0;
    } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e;
      lastError = e;
      consecutiveFailures++;
      batchQuoteWarn('tencent', batchCodes, classifyNetErr(String(e && e.message || e)));
      // Full-A callers can request thousands of stocks. A provider outage must
      // not turn one failed request into hundreds of serial timeout waits.
      if (consecutiveFailures >= 4 && i + wireLimit < wireCodes.length) {
        batchQuoteWarn('tencent', wireCodes.slice(i + wireLimit), 'consecutive-failures');
        break;
      }
    }
  }
  if (!completed && lastError) throw lastError;
  // Direct full-A/display callers retain dated rows, with their real final status.
  const now = Date.now(), selected = new Map();
  const priority = row => row.quoteFreshness === 'recent-unverified' ? 2 : row.quoteFreshness === 'stale' ? 1 : 0;
  const originalTime = row => Number.isSafeInteger(row.quoteAt) && row.quoteAt > 0 ? row.quoteAt : -Infinity;
  const evidenceFields = ['price','preClose','pct','open','high','low','volume','amount','turnover','mktcap','floatCap'];
  for (const row of out) {
    const current = batchQuoteAtPublication(row, now), entry = selected.get(row.code), previous = entry?.row;
    options?.noteEndpoint?.(current,'tencent');
    if (!previous || priority(current) > priority(previous) ||
        (priority(current) === priority(previous) && originalTime(current) > originalTime(previous))) selected.set(row.code, {row:current,conflict:false});
    else if (priority(current) === priority(previous) && originalTime(current) === originalTime(previous) &&
        evidenceFields.some(key => !Object.is(current[key], previous[key]))) {entry.conflict=true;entry.pair??=conflictPair(previous,current);}
    else if(priority(current)===priority(previous)&&originalTime(current)===originalTime(previous)){
      // A contradictory candidate is withdrawn, not allowed to invalidate
      // an otherwise identical price or be reinstated by a third packet.
      const key=Symbol.for('fayo.tx.quoteCheck'),a=previous[key],b=current[key];
      if(a&&b&&['upper','lower','ratio'].some(k=>a[k]!==b[k]))delete previous[key];
    }
  }
  // Keep the conflict beside the selected raw tick until all duplicates have
  // been examined. A third equal copy cannot clear it; a newer valid tick can.
  return requested.map(code => {
    const entry = selected.get(code);
    if (!entry) return null;
    return entry.conflict ? {...entry.row,sourceConflict:true,quoteSourceConflict:true,quoteConflictEvidence:entry.pair,
      quoteFreshness:'unknown',quoteMissingReason:'conflicting-quote-evidence',canTrade:false,canNotify:false} : entry.row;
  }).filter(Boolean);
}

// 新浪全A列表（⛔ 2026-10-09 起改【首选】全量源）：
//   node=hs_a 实测包含 沪深主板 / 创业板 / 科创板 / 北交所 全集（首条即 bj920000），
//   交易时段稳定、不受东财随机断连影响。⛔ 旧代码 `startsWith('8'|'4'|'92')` 把北交所~260只
//   错误剔除 → 全量不全；现已去掉该过滤，保留全部 A股（含北交所）。
async function fetchAllStocksSina() {
  const out = [];
  for (let page = 1; page <= 70; page++) {
    let text;
    try {
      text = (await txGet(`https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData?page=${page}&num=100&sort=symbol&asc=1&node=hs_a`)).toString('utf8');
    } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e; break; }
    let arr;
    try { arr = JSON.parse(text); } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e; break; }
    if (!Array.isArray(arr) || !arr.length) break;
    for (const d of arr) {
      const code = d?.code;
      if (typeof code !== 'string' || !/^\d{6}$/.test(code)) continue;   // 仅过滤非6位代码；8/4/92（北交所）与 688（科创）均保留 = 全量
      const name = String(d.name || '');
      const price = observedFlowNumber(d.trade);
      const amount = observedFlowNumber(d.amount);
      // ⛔ jj 轮（2026-10-21）：数据源会夹带已退市/未股改股（S 开头、S*ST、退市），这些票
      //    没有真实交易意义，在源头剔除；价格为 0/成交额为 0 的同样剔（停牌无成交）。
      // ⛔⛔ jn 轮（2026-10-21）：ST/*ST 【不再】在源头剔除 —— 2026-04 沪深规则修订后风险警示板
      //    与主板同限幅 ±10%，是正常交易股票；且涨停补漏 deriveLimitUpMissed（server.js）
      //    正是靠这份全A快照，把两源接口侧（东财 getTopicZTPool / 同花顺 limit_up_pool 都按名
      //    排除 ST）漏掉的 ST 封板票补进池。jj 轮的源头过滤把这个口子堵死了：快照里 ST 一只不剩，
      //    只剩正则 `\\*ST`（双反斜杠=零或多个反斜杠+ST，永远匹配不上 *ST）漏洞漏过的 *ST。
      //    选股侧的 ST 排除不受影响——20+ 处消费点统一走 A.isJunkName（口径未变，见其注释）。
      const JUNK_NAME_RE = /^S[^T]|退/i;   // S*ST/未股改 + 退市；ST/*ST 保留（jn 轮）
      if (!name || JUNK_NAME_RE.test(name)) continue;
      if (!Number.isFinite(price) || price <= 0) continue;
      if (!Number.isFinite(amount) || amount <= 0) continue;
      const cap = observedFlowNumber(d.mktcap), floatCap = observedFlowNumber(d.nmc);
      out.push({
        code, name,
        quoteSource:'sina',quoteAt:null,receivedAt:Date.now(),tradeDate:null,
        quoteMode:'public-observation',quoteFreshness:'unknown',canTrade:false,canNotify:false,
        quoteMissingReason:'source-date-unavailable',
        price, pct: observedFlowNumber(d.changepercent),
        volume: observedFlowNumber(d.volume), volumeUnit:'shares', amount, amountUnit:'CNY', amountMethod:'reported',
        turnover: observedFlowNumber(d.turnoverratio),
        high: observedFlowNumber(d.high), low: observedFlowNumber(d.low), open: observedFlowNumber(d.open), preClose: observedFlowNumber(d.settlement),
        mktcap: cap === null ? null : cap * 1e4, floatCap: floatCap === null ? null : floatCap * 1e4,
        speed: null, speedStatus:"no-verified-field", listedDate: null, mainInflow: null, mainPct: null
      });
    }
    await delay(150);
  }
  console.error('[em] 新浪全A：' + out.length + ' 只');
  return out;
}
// International layouts lack an authenticated market-local time convention.
function externalObservedNumber(value) {
  if(typeof value!=='string'||!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim()))return null;
  const n=Number(value);return Number.isFinite(n)?n:null;
}
// Instrument-reference metadata describes only the fixed symbol allowlist.
 // It must never be used to interpret an undocumented provider timestamp,
 // infer a current trading session or convert an index level into money.
const EXTERNAL_INSTRUMENT_REFERENCE=Object.freeze({
  usDJI:['US','index','America/New_York'],usIXIC:['US','index','America/New_York'],usINX:['US','index','America/New_York'],
  hkHSI:['HK','index','Asia/Hong_Kong'],hkHSTECH:['HK','index','Asia/Hong_Kong'],
  usNVDA:['US','equity','America/New_York'],usAAPL:['US','equity','America/New_York'],usTSLA:['US','equity','America/New_York'],
  nikkei:['JP','index','Asia/Tokyo'],KOSPI:['KR','index','Asia/Seoul'],dax30:['DE','index','Europe/Berlin'],
  ftse:['GB','index','Europe/London'],SENSEX:['IN','index','Asia/Kolkata']
});
function externalQuoteRow(code,name,price,pct,source,receivedAt,providerTimeRaw=null){
  if(!Number.isFinite(price)||price<=0||typeof name!=='string'||!name.trim()||!Number.isSafeInteger(receivedAt)||receivedAt<=0)return null;
  const reference=Object.hasOwn(EXTERNAL_INSTRUMENT_REFERENCE,code)?EXTERNAL_INSTRUMENT_REFERENCE[code]:null;
  if(!reference||((code.startsWith('us')||code.startsWith('hk'))?'tencent-global':'sina-global')!==source)return null;
  const [instrumentMarket,instrumentKind,instrumentTimeZone]=reference;
  return {code,name:name.trim(),price,pct:Number.isFinite(pct)&&pct>=-100?pct:null,
    instrumentMarket,instrumentKind,instrumentTimeZone,referencePriceUnit:instrumentKind==='index'?'index-points':'USD',
    sourcePriceUnitVerified:false,quoteDelayMs:null,quoteDelayStatus:'unknown-provider-delay',
    quoteSource:source,receivedAt,providerTimeRaw:typeof providerTimeRaw==='string'&&providerTimeRaw.trim()?providerTimeRaw.slice(0,80):null,
    quoteAt:null,tradeDate:null,sourceTimeZone:null,sourceTimeStatus:'unknown-provider-time-contract',
    quoteMode:'external-descriptive-unverified',verifiedLive:false,canTrade:false,canNotify:false,decisionEligible:false};
}
function uniqueExternalQuotes(rows){
  const seen=new Map(),blocked=new Set();
  for(const row of rows){
    if(blocked.has(row.code))continue;
    const previous=seen.get(row.code);
    if(previous&&['price','pct','quoteSource','providerTimeRaw','name'].some(k=>previous[k]!==row[k])){
      seen.delete(row.code);blocked.add(row.code);
    }else if(!previous)seen.set(row.code,row);
  }
  return [...seen.values()];
}
async function fetchGlobal() {
  const codes = ['usDJI', 'usIXIC', 'usINX', 'hkHSI', 'hkHSTECH'];
  const out = [];
  try {
    const buf = await txGet(`https://qt.gtimg.cn/q=${codes.join(',')}`);
    const text = new TextDecoder('gbk').decode(buf);
    const re = /v_(\w+)="([^"]*)"/g;
    let m;const receivedAt=Date.now();
    while ((m = re.exec(text))) {
      if(!codes.includes(m[1]))continue;
      const f=m[2].split('~');
      const row=externalQuoteRow(m[1],f[1],externalObservedNumber(f[3]),externalObservedNumber(f[32]),'tencent-global',receivedAt,f[30]);
      if(row)out.push(row);
    }
  } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e;
    // ⛔ 铁律③：外围行情（美股/港股）整条腾讯通道挂了原来一行日志没有，
    //    表现为大盘情绪卡「外围」整行空白，排查时看不到是网络问题还是真无数据。
    _srcWarn('外围行情·腾讯通道失败', `qt.gtimg.cn 拉取失败：${marketFailureClass(e)} —— 美股/港股行本轮为空`);
  }
  // 多国扩展：日/韩/德/英/印（新浪 int_/znb_ 国际指数，格式: 名称,价格,涨跌额,涨跌幅）
  try {
    const sina = 'int_nikkei,znb_KOSPI,int_dax30,int_ftse,znb_SENSEX';
    const buf2 = await txGet(`https://hq.sinajs.cn/list=${sina}`, 'https://finance.sina.com.cn');
    const text2 = new TextDecoder('gbk').decode(buf2);
    const re2 = /hq_str_(?:int|znb)_(\w+)="([^"]*)"/g;
    const NAME = { nikkei: '日经225', KOSPI: '韩国KOSPI', dax30: '德国DAX', ftse: '英国富时100', SENSEX: '印度SENSEX' };
    let m2;const receivedAt=Date.now();
    while ((m2 = re2.exec(text2))) {
      if(!Object.hasOwn(NAME,m2[1]))continue;
      const f=m2[2].split(','),chg=externalObservedNumber(f[3]);
      const row=externalQuoteRow(m2[1],NAME[m2[1]],externalObservedNumber(f[1]),chg===null?null:+chg.toFixed(2),'sina-global',receivedAt);
      if(row)out.push(row);
    }
  } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e;
    _srcWarn('外围行情·新浪国际指数失败', `hq.sinajs.cn 拉取失败：${marketFailureClass(e)} —— 日/韩/德/英/印行本轮为空`);
  }
  return uniqueExternalQuotes(out);
}

// ⛔ if 轮：A股四大指数实时快讯（qt.gtimg.cn 单请求，15s 刷新也不心疼）。
//    用途 = 市场情绪卡的「大盘实时」行：全A快照 2 分钟一轮（数据源限制），
//    指数是秒级的，两路各标各的数据时刻，谁也不冒充谁。
//    取不到返回 []（调用方按「没有实时」处理，⛔ 不拿旧值顶替）。
async function fetchIdxRt() {
  const symbols = { sh000001: '1.000001', sz399001: '0.399001', sz399006: '0.399006', sh000688: '1.000688' };
  const NAME = { '1.000001': '上证', '0.399001': '深成', '0.399006': '创业板', '1.000688': '科创50' };
  try {
    const {bytes:buf,receivedAt}=await requestQuoteBytes(`https://qt.gtimg.cn/q=${Object.keys(symbols).join(',')}`,{withReceipt:true});
    const text = new TextDecoder('gbk').decode(buf);
    const re = /v_((?:sh|sz)\d{6})="([^"]*)"/g;
    const out = [], rejected = new Set();
    const {matchesTencentIndex}=require('./src/core/public-market');
    let m;
    while ((m = re.exec(text))) {
      const f = m[2].split('~');
      if(!matchesTencentIndex(m[1],f)){rejected.add(symbols[m[1]]);continue;}
      const code = symbols[m[1]], price = /^[+]?(?:\d+\.?\d*|\.\d+)$/.test(f[3]) ? Number(f[3]) : null;
      if (f.length > 32 && Number.isFinite(price) && price > 0 && code) {
        let quoteAt=null;
        try { quoteAt=require('./src/core/public-market').timestamp(f[30]||''); } catch {}
        const observation=batchQuoteAtPublication({price,quoteSource:'tencent-index',quoteAt,receivedAt,canTrade:false},receivedAt);
        const pct = /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(f[32]) && Number.isFinite(Number(f[32])) ? Number(f[32]) : null;
        // Tencent's price/volume/turnover triplet reports exchange turnover in yuan.
        const amount = /^\d+$/.test(f[35]?.split('/')[2]||'') ? Number(f[35].split('/')[2]) : null;
        const turnoverAmountYuan=Number.isSafeInteger(amount)&&amount>0?amount:null;
        out.push({code,name:NAME[code],pct,turnoverAmountYuan,...observation,quoteMode:'index-observation',canNotify:false,
          tradeDate:quoteAt?new Date(quoteAt+28800000).toISOString().slice(0,10):null});
      }
    }
    return out.filter(row=>!rejected.has(row.code));
  } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e; return []; }
}

// ---------- 外围联动：美股/港股代表标的 + 新浪行业板块及成分股（东财板块被限流时的备用） ----------
// 外围代表标的：映射A股板块用
async function fetchExtQuotes() {
  const codes = ['usNVDA', 'usAAPL', 'usTSLA', 'usIXIC', 'usINX', 'usDJI', 'hkHSI', 'hkHSTECH'];
  const text = new TextDecoder('gbk').decode(await txGet(`https://qt.gtimg.cn/q=${codes.join(',')}`));
  const out = [];
  const re = /v_(us\w+|hk\w+)="([^"]*)"/g;
  let m;
  const receivedAt=Date.now();
  while ((m = re.exec(text))) {
    if(!codes.includes(m[1]))continue;
    const f=m[2].split('~'),price=externalObservedNumber(f[3]),pre=externalObservedNumber(f[4]);
    const delta=price!==null&&pre!==null&&price>0&&pre>0?(price/pre-1)*100:null;
    const row=externalQuoteRow(m[1],f[1],price,Number.isFinite(delta)?+delta.toFixed(2):null,'tencent-global',receivedAt,f[30]);
    if(row)out.push(row);
  }
  return uniqueExternalQuotes(out);
}

// 新浪行业板块列表（含板块涨跌幅）
async function fetchSinaSectors({request = txGet, clock = Date.now} = {}) {
  const bytes = await request('https://vip.stock.finance.sina.com.cn/q/view/newSinaHy.php');
  const receivedAt = clock();
  const text = new TextDecoder('gb18030', {fatal:true}).decode(bytes);
  const object = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  return require('./src/core/e2-public-market-adapters').projectSinaSectors(object, receivedAt).rows;
}

// 新浪板块成分股（按涨幅降序）
async function fetchSinaSectorStocks(node, num = 60, {request = txGet, clock = Date.now} = {}) {
  if (typeof node !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(node) ||
      !Number.isInteger(num) || num < 1 || num > 1000) throw Error('新浪板块或页长无效');
  const bytes = await request(`https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData?page=1&num=${num}&sort=changepercent&asc=0&node=${node}`);
  const receivedAt = clock();
  const rows = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes));
  return require('./src/core/e2-public-market-adapters').projectSinaStocks(rows, receivedAt).rows;
}

// ---------------- 同花顺备用源（东方财富资金流接口被限流时兜底）----------------
// 接口：https://d.10jqka.com.cn/v6/realhead/hs_<code>/last.js  （JSONP，无需鉴权）
// 关键字段：10=最新价 7=今开 8=最高 9=最低 13=成交量(股) 14=外盘(主动买) 15=内盘(主动卖) 19=成交额
// 按外盘和内盘股数差及当日平均成交价估算主动净额，保留独立的供应商口径。
const THS_HEAD = 'https://d.10jqka.com.cn/v6/realhead/hs_';
function thsGet(url, timeout = 8000) {
  return nodeGetBytes(url, timeout, {
    'User-Agent': 'Mozilla/5.0', 'Referer': 'https://stockpage.10jqka.com.cn/'
  }).then(bytes => bytes.toString('utf8'));
}
// Retain original bytes and receipt clock for the bounded offline close importer.
async function fetchThsCloseHead(code){
  if(!/^\d{6}$/.test(code))throw Error('invalid close symbol');
  const raw=await thsGet(THS_HEAD+code+'/last.js',12000);
  return {raw,receivedAt:Date.now()};
}
const thsActiveObservations = new Map();
const THS_ACTIVE_OBSERVATION_LIMIT = 50;
const THS_ACTIVE_WITNESS_FIELDS = ['outer','inner','turnoverVol','amount','price'];

function thsActiveProviderAllows(row) {
  const market = marketRequests.state(THS_HEAD);
  return !market.stateUnavailable&&!(market.cooldownLeftMs>0)&&!(market.cooldownUntil>=row.providerUpdatedAt);
}
function retainThsActiveState(code,state) {
  if(!thsActiveObservations.has(code)&&thsActiveObservations.size>=THS_ACTIVE_OBSERVATION_LIMIT){
    thsActiveObservations.delete(thsActiveObservations.keys().next().value);
  }
  thsActiveObservations.set(code,state);
}

async function fetchThsActive(code) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  return dedup('ths:active:'+code, async () => {
    const previous = thsActiveObservations.get(code);
    const suspend = () => { if(previous)retainThsActiveState(code,{...previous,available:false}); };
    let row;
    try {
      row = await fetchThsActiveOnce(code);
    } catch(error) {
      suspend();
      throw error;
    }
    if(row?.providerUpdatedAt==null){
      suspend();
      return row; // Legacy untimed receipt is diagnostic only.
    }
    const {currentThsSnapshot,thsSnapshotThrough} = require('./src/core/ths-snapshot-evidence');
    const from=row.providerUpdatedAt,through=thsSnapshotThrough(row);
    if(previous&&through<previous.from){
      suspend();
      return null;
    }
    const overlapping=previous&&from<=previous.through;
    const witness={...(overlapping?previous.witness:{})};
    const disputed=overlapping&&(previous.disputed||THS_ACTIVE_WITNESS_FIELDS.some(k=>
      witness[k]!=null&&row[k]!=null&&witness[k]!==row[k]));
    if(disputed){
      retainThsActiveState(code,{...previous,through:Math.max(previous.through,through),disputed:true,available:false});
      return null;
    }
    if(!currentThsSnapshot(row,row.retrievedAt)||!thsActiveProviderAllows(row)){
      suspend();
      return null;
    }
    for(const key of THS_ACTIVE_WITNESS_FIELDS)if(witness[key]==null&&row[key]!=null)witness[key]=row[key];
    // Keep the receipt of the first valid observation at an indistinguishable
    // provider time. A replay cannot renew its clock or upgrade its precision.
    const accepted=(overlapping?previous.row:null)??(row.netAmt!=null?Object.freeze({...row}):null);
    const available=row.netAmt!=null&&!!accepted&&currentThsSnapshot(accepted,row.retrievedAt)&&thsActiveProviderAllows(accepted);
    retainThsActiveState(code,{from:overlapping?Math.min(previous.from,from):from,
      through:overlapping?Math.max(previous.through,through):through,witness,row:accepted,available});
    return available?accepted:row.netAmt==null?row:null;
  });
}

function readThsActiveObservation(code, now = Date.now()) {
  const observation=thsActiveObservations.get(code);
  if(!observation?.available)return null;
  const row=observation.row;
  const {currentThsSnapshot} = require('./src/core/ths-snapshot-evidence');
  // A provider cooldown also supersedes an observation accepted earlier.
  return currentThsSnapshot(row,now)&&thsActiveProviderAllows(row)?row:null;
}

async function fetchThsActiveOnce(code) {
  const text = await thsGet(`${THS_HEAD}${code}/last.js`);
  const retrievedAt = Date.now();
  const snapshot = require('./src/core/ths-snapshot-evidence').parseThsRealhead(text, code, retrievedAt);
  if (!snapshot) return null;
  const {items, providerUpdatedAt, providerTradeDate, providerTimePrecision} = snapshot;
  const outer = observedFlowCount(items['14']);   // 外盘（主动买入股数）
  const inner = observedFlowCount(items['15']);   // 内盘（主动卖出股数）
  const vol = observedFlowCount(items['13']);     // 成交量(股)
  const nonNegative = value => {
    const number = observedFlowNumber(value);
    return number !== null && number >= 0 ? number : null;
  };
  const amount = nonNegative(items['19']);        // 成交额(元)
  const price = nonNegative(items['10']);
  let netAmt = null, activePct = null;
  // 不用缺失的一侧或最后成交价补造主动净额；估算均价须有成交额和成交量依据。
  if (outer !== null && inner !== null && vol !== null && amount !== null && outer<=vol-inner) {
    if (vol > 0 && amount > 0) {
      const estimate = Math.round((outer - inner) * (amount / vol));
      const percentage = estimate / amount * 100;
      if (Number.isFinite(estimate) && Number.isFinite(percentage)) {
        netAmt = estimate;
        activePct = +percentage.toFixed(2);
      }
    } else if (vol === 0 && amount === 0 && outer === 0 && inner === 0) {
      netAmt = 0; // 显式零成交可知净额为零，但零分母没有可解释的占比。
    }
  }
  return {
    code, price, amount, turnoverVol: vol,
    outer, inner, netAmt,
    // 估算主动净买占比 = 估算主动净买额 / 当日成交额。
    activePct,
    source: 'ths', upstream: 'ths', fundsMethod: 'vendor-active-order-estimate',
    retrievedAt, providerUpdatedAt, providerTradeDate, providerTimePrecision, sourceTimestamp: null,
    canTrade:false, canNotify:false
  };
}
// 批量拉取（限制并发，避免被网关 502）
async function fetchThsActiveBatch(codes, limit = 8) {
  const uniq = [...new Set(codes)];
  const rs = await pool(uniq, c => fetchThsActive(c), limit);
  const m = new Map();
  const now=Date.now(),{currentThsSnapshot}=require('./src/core/ths-snapshot-evidence');
  for (const r of rs) if (r && observedFlowNumber(r.netAmt) !== null) {
    // Keep the old untimed batch diagnostics, but never re-publish an old
    // dated quote invalidated while this batch was waiting for other symbols.
    const retained=thsActiveObservations.get(r.code);
    if(r.providerUpdatedAt==null||currentThsSnapshot(r,now)&&thsActiveProviderAllows(r)&&
       (!retained||retained.available&&retained.row===r))m.set(r.code,r);
  }
  return m;
}

// mj：全 A 官方行业拉取（东财 push2 clist f100 字段）——本机网络对 push2 拒连，仅供【线上容器】调用
// （/api/admin/enrich-industry 一次性任务，落 stock_industry.json 后随发布同步回本地）。
// 多源铁律：clist 失败时退回同花顺板块归属批量（fetchStockBoards 逐票，慢但可达）。
async function fetchIndustryAll(progress) {
  const out = {};
  const fsSegs = ['m:0+t:6', 'm:0+t:80', 'm:1+t:2', 'm:1+t:23'];
  let pages = 0;
  // ⛔ 主源必须整段 try/catch：clist 抛 socket hang up 时不许冲出函数——要落到下面的新浪兜底链。
  try {
    for (const seg of fsSegs) {
      let pn = 1;
      for (;;) {
        const u = `https://push2.eastmoney.com/api/qt/clist/get?pn=${pn}&pz=100&po=1&np=1&fltt=2&invt=2&fid=f3` +
          `&fs=${encodeURIComponent(seg)}&fields=f12,f14,f100`;
        const j = await getPaged(u, 15000, 2);   // mj：get(url, timeoutNumber) 传对象会炸 TypeError
        const list = j && j.data && j.data.diff;
        if (!list || !list.length) break;
        for (const d of list) { if (d.f12 && d.f100) out[d.f12] = d.f100; }
        pages++;
        if (list.length < 100) break;
        pn++;
        await delay(250);
      }
    }
  } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e; console.log('[industry] 东财 clist 主源异常：' + (e && e.message)); }
  if (progress) progress({ pages, n: Object.keys(out).length });
  // ⛔ 多源铁律（东财 clist 线上也 socket hang up 实证）：clist <1000 → 退新浪行业链
  //   （fetchSinaSectors 全板块 + 逐板块成分股反查 code→行业，约 60-90 次调用）。
  if (Object.keys(out).length < 1000) {
    console.log('[industry] 东财 clist 不可用（' + Object.keys(out).length + '），退新浪行业链…');
    const secs = await fetchSinaSectors();
    let done = 0, fail = 0;
    for (const s of secs) {
      try {
        const list = await fetchSinaSectorStocks(s.node, 300);
        for (const st of (list || [])) { if (st && st.code && !out[st.code]) out[st.code] = s.name; }
      } catch (e) { if (e && e.code === 'MARKET_RESTRICTED') throw e;
        // ⛔ 铁律③ 兜底不许静默：逐板块失败必须计数留痕——否则整条新浪兜底链挂掉无人知晓，
        //    运维只看到「行业映射少了一截」，查不到是两源皆挂还是个别板块抖动。
        fail++;
      }
      done++;
      if (progress) progress({ src: 'sina', secs: done, total: secs.length, n: Object.keys(out).length });
      await delay(120);
    }
    if (fail) console.warn(`[industry] 新浪行业兜底链 ${fail}/${secs.length} 个板块拉取失败（已跳过，行业映射可能残缺）`);
  }
  // ⛔ 铁律③+⑨ 判不出不硬判：两源皆不可用必须显式留痕，绝不拿残缺映射冒充权威
  //   （返回内容不变；调用方 /api/admin/enrich-industry 按 n>1000 阈值不落盘，残缺地图不会污染 stock_industry.json）
  const _indN = Object.keys(out).length;
  if (_indN < 1000) console.warn(`[industry] ⛔ 两源皆不可用：东财 clist + 新浪行业链兜底后仅 ${_indN} 只（<1000）——行业映射残缺，调用方按阈值不落盘`);
  return out;
}

// Operator-initiated, anonymous historical research in an isolated process.
// No startup hook, route, scheduler, client, portfolio or watch list can
// trigger a request. At most one pair per process, even on denial or error.
// The supplier aggregates unknown upstreams and cannot qualify as independent.
let dailyReviewRequest=null,dailyReviewReceipt=null;
function stageDailyReview(codes) {
  if(process.env.V6_ISOLATED_BOOT_SMOKE!=='1'||!Array.isArray(codes)||codes.length!==2||
     new Set(codes).size!==2||!codes.every(c=>typeof c==='string'&&/^(?:00[0123]|30[01]|60[0135]|688)\d{3}$/.test(c)))
    throw Error('HISTORICAL_RESEARCH_SCOPE');
  const lineage=require('./src/core/data-source-lineage').sourceLineage('ashareapi');
  if(!lineage.known||lineage.access!=='registered-only'||!lineage.upstreamAmbiguous||
     lineage.verifiedIndependent||lineage.active||lineage.canTrade)throw Error('HISTORICAL_RESEARCH_CATALOGUE');
  const symbols=[...codes].sort().map(code=>txMarket(code)+code);
  const key=symbols.join(',');
  if(dailyReviewRequest){
    if(dailyReviewRequest.key!==key)throw Error('HISTORICAL_RESEARCH_BUDGET');
    return dailyReviewRequest.promise;
  }
  const promise=dedup('ashareapi:closed:'+key,async()=>{
    // A single-symbol response has no security ID. The documented batch
    // path carries a qualified symbol on every row. Never infer by order.
    const url='https://api.ashareapi.com/v1/kline?code='+key+'&period=day&count=3';
    const bytes=await nodeGetBytes(url,10000,{'User-Agent':'FAYO/1.0 (historical research)','Accept':'application/json'});
    const receivedAt=Date.now();
    if(!bytes.length||bytes.length>32768)throw Error('HISTORICAL_RESEARCH_SIZE');
    let message;
    try{message=JSON.parse(bytes.toString('utf8'));}catch{throw Error('HISTORICAL_RESEARCH_FORMAT');}
    const rows=message?.data;
    if(message?.ok!==true||message.tier!=='free'||message.endpoint!=='kline'||message.source!=='multi'||
       !Array.isArray(rows)||rows.length<2||rows.length>6||
       rows.some(x=>!symbols.includes(x?.symbol)||typeof x.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||
        Object.keys(x).some(k=>!['date','symbol','open','last','high','low','volume','amount','turnover'].includes(k)))||
       symbols.some(s=>{const n=rows.filter(x=>x.symbol===s).length;return n===0||n>3;})||
       new Set(rows.map(x=>x.symbol+'/'+x.date)).size!==rows.length)throw Error('HISTORICAL_RESEARCH_UNBOUND');
    dailyReviewReceipt=Object.freeze({source:'ashareapi',scope:'historical-research',tier:'free',upstream:'multi',
      receivedAt,rows:Object.freeze(rows.map(r=>Object.freeze(r)))});
    return Object.freeze({receivedAt,count:rows.length,independent:false,canTrade:false,canNotify:false});
  });
  dailyReviewRequest={key,promise};
  return promise;
}
function readDailyReview(code,now) {
  const r=dailyReviewReceipt;
  if(!r||process.env.V6_ISOLATED_BOOT_SMOKE!=='1'||!Number.isSafeInteger(now)||now<r.receivedAt||
     !r.rows.some(x=>x.symbol===txMarket(code)+code))return null;
  return r;
}

module.exports = { get, delay, pool, tencentBlockOrder, fetchThsCloseHead, stageDailyReview, readDailyReview, classifyNetErr, invalidSpotPayload, fetchAllStocks, fetchAllStocksEM, fetchKlineEM, fetchKlineTx, fetchKlineThs, guardDayRow, rebuildDayRow, appendDayRow, dayGuardStats, thsKlineDown, fetchKlineBulk, emKlineDown, fetchSectorFlow, fetchZTPool, fetchZTPoolThs, fetchZTPoolLatestDay, fetchDTCount, thsHighDays, fetchKline, fetchBatchSnapshot, fetchFundFlowDays, fetchBatchFlowEM, flowBalance, fetchGlobal, fetchIdxRt, fetchBatchSnapshotTx, fetchExtQuotes, fetchSinaSectors, fetchSinaSectorStocks, fetchBoardStocks, fetchStockBoards, fetchThsActive, fetchThsActiveBatch, readThsActiveObservation, fetchLhb, judgeWhale, fetchZtReason, WHALE_KEYS, dedup, inflightSize, backoffStats, fetchAuctionTicks, parseTxAuctionMinute, fetchIndustryAll };

module.exports.setProviderCalendar = setProviderCalendar;
module.exports.requestQuoteBytes = requestQuoteBytes;
