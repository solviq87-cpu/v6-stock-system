'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {randomBytes} = require('node:crypto');
const {readBoundedEvidenceBytes} = require('./bounded-evidence-json');

// One instance owns physical request starts for a supplier family. Callers must
// also put every retry and transport fallback through run(), then check the HTTP
// response before interpreting its body. This module never performs network I/O.
const RESTRICTION_CODE = 'MARKET_RESTRICTED';
const FAMILIES = new Set(['eastmoney', 'tencent', 'sina', 'ths', 'zzshare', 'other']);
// State V2 records this classification boundary. Repartitioning "other" again
// requires a reviewed migration; adding a family alone can discard a cooldown.
const MAX_STATE_BYTES = 16384;
const belongsTo = (host, domain) => host === domain || host.endsWith('.' + domain);

function requestIdentity(target) {
  let host, absoluteName;
  try {
    const url = new URL(target);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password)
      throw new TypeError('Invalid market request URL');
    host = url.hostname.toLowerCase();
    absoluteName = host.endsWith('.');
    if (absoluteName) host = host.slice(0, -1);
  } catch { throw new TypeError('Invalid market request URL'); }
  const provider = providerForHost(host);
  // Fixed historical hosts only. All aliases still share one physical budget,
  // cooldown state and provider-wide transport breaker.
  const history=host==='push2his.eastmoney.com'||host==='web.ifzq.gtimg.cn';
  return {provider, history, legacyOtherEligible: provider === 'zzshare' || host === 'fuyao.aicubes.cn' || absoluteName && provider !== 'other'};
}
function providerForHost(host) {
  // SDK aliases share this physical supplier. A restriction must not disable
  // unrelated official research sources in the conservative "other" bucket.
  if (host === 'api.zizizaizai.com') return 'zzshare';
  if (belongsTo(host, 'eastmoney.com')) return 'eastmoney';
  if (['gtimg.cn', 'gtimg.com', 'qq.com'].some(domain => belongsTo(host, domain))) return 'tencent';
  if (['sinajs.cn', 'sina.com.cn', 'sina.cn'].some(domain => belongsTo(host, domain))) return 'sina';
  if (belongsTo(host, '10jqka.com.cn') || host === 'quantapi.51ifind.com' || host === 'fuyao.aicubes.cn') return 'ths';
  // Unknown hosts share a conservative bucket; changing a hostname does not
  // create an unlimited collection of independent queues.
  return 'other';
}

function isMarketRestrictionError(error) {
  return !!error && error.code === RESTRICTION_CODE;
}

function restrictionError(provider, status, resumeAt, restrictionOrigin = 'provider-response') {
  return Object.assign(new Error('Market supplier temporarily restricted'), {
    name: 'MarketRestrictionError', code: RESTRICTION_CODE,
    provider, status, statusCode: status, resumeAt, restrictionOrigin,
    ...(restrictionOrigin === 'legacy-other-unattributed' ? {inheritedFrom: 'other'} : {})
  });
}

function unavailableError(provider) {
  const error = restrictionError(provider, null, Number.MAX_SAFE_INTEGER, 'state-unavailable');
  error.message = 'Market request state unavailable';
  error.stateUnavailable = true;
  return error;
}

function checkOwner(stat) {
  if (typeof process.getuid === 'function' && Number(stat.uid) !== process.getuid()) throw Error('Invalid state owner');
}

// Validate every existing path component so a symlink cannot move private state
// into another tree. Only the final private directory must have mode 0700;
// existing ancestors such as /tmp and the home directory may have normal modes.
function checkStateDirectory(stateFile, create) {
  if (typeof stateFile !== 'string' || !path.isAbsolute(stateFile)) throw Error('Invalid state path');
  const dir = path.dirname(stateFile), root = path.parse(dir).root;
  let current = root;
  for (const part of dir.slice(root.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    let stat;
    try { stat = fs.lstatSync(current); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      if (!create) return false;
      try { fs.mkdirSync(current, {mode: 0o700}); }
      catch (mkdirError) { if (mkdirError.code !== 'EEXIST') throw mkdirError; }
      stat = fs.lstatSync(current);
    }
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw Error('Invalid state directory');
    if (current === dir) {
      checkOwner(stat);
      if ((stat.mode & 0o777) !== 0o700) throw Error('Invalid state directory permissions');
    }
  }
  if (dir === root) throw Error('State directory must be private');
  return true;
}

// A successful writer publishes the very inode observed as its lock. Merely
// removing a stale lock, or finding an older valid file, proves nothing.
function publicationId(st) {
  return [st.dev, st.ino, st.birthtimeNs].join(':');
}
class PendingPublication extends Error {}
function readPrivateState(stateFile, {ownLock = false, pendingId = null} = {}) {
  const empty = () => ({providers: {}, legacyOther: null});
  if (!checkStateDirectory(stateFile, false)) {
    if (pendingId) throw Error('Missing observed restriction directory');
    return empty();
  }
  if (!ownLock) {
    let lock;
    try { lock = fs.lstatSync(stateFile + '.lock', {bigint:true}); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    // A crash may leave the lock before the first cooldown has been published.
    // Its absence from cooldown.json must not look like a fresh installation.
    if (lock) {
      checkOwner(lock);
      if (!lock.isFile() || lock.nlink !== 1n || (lock.mode & 0o777n) !== 0o600n ||
          !lock.ino || !lock.birthtimeNs) throw Error('Invalid state lock');
      throw new PendingPublication(publicationId(lock));
    }
  }
  let stat;
  try { stat = fs.lstatSync(stateFile); }
  catch (error) { if (!pendingId && error.code === 'ENOENT') return empty(); throw error; }
  if (stat.isSymbolicLink() || !stat.isFile() || stat.nlink !== 1) throw Error('Invalid state file');
  checkOwner(stat);
  if ((stat.mode & 0o777) !== 0o600 || stat.size > MAX_STATE_BYTES) throw Error('Invalid state file permissions or size');
  // Reuse the evidence reader: nonblocking open, size+1 bound and path/fd
  // identity checks prevent a changing state file from stalling all suppliers.
  const {raw, stat: opened} = readBoundedEvidenceBytes(stateFile, {
    maxBytes: MAX_STATE_BYTES, requireMode600: true
  });
  checkOwner(opened);
  if (opened.nlink !== 1n || opened.ino !== BigInt(stat.ino) || opened.dev !== BigInt(stat.dev))
    throw Error('Invalid opened state file');
  if (pendingId && publicationId(opened) !== pendingId) throw Error('Unconfirmed restriction publication');
  const input = raw.toString('utf8');
  if (!Buffer.from(input, 'utf8').equals(raw)) throw Error('Invalid state encoding');
  const parsed = JSON.parse(input);
  const version = parsed?.schemaVersion;
  const keys = version === 2 ? ['schemaVersion', 'providers', 'legacyOther'] : ['schemaVersion', 'providers'];
  if (!parsed || ![1, 2].includes(version) || Object.keys(parsed).some(key => !keys.includes(key)) ||
      (version === 2 && !Object.hasOwn(parsed, 'legacyOther')) ||
      !parsed.providers || typeof parsed.providers !== 'object' || Array.isArray(parsed.providers)) throw Error('Invalid state schema');
  const restriction = value => {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !['blockedUntil', 'status'].includes(key)) ||
        !Number.isSafeInteger(value.blockedUntil) || value.blockedUntil < 1 || ![403, 429].includes(value.status)) throw Error('Invalid provider state');
    return {blockedUntil: value.blockedUntil, status: value.status};
  };
  const result = {};
  for (const [family, value] of Object.entries(parsed.providers)) {
    if (!FAMILIES.has(family)) throw Error('Invalid provider state');
    result[family] = restriction(value);
  }
  // V1 cannot tell whether "other" came from a newly classified supplier.
  // Keep this uncertainty separately; never invent a provider response.
  const legacyOther = version === 1 ? result.other ?? null
    : parsed.legacyOther === null ? null : restriction(parsed.legacyOther);
  return {providers: result, legacyOther};
}

function queueError(code) {
  return Object.assign(new Error(code === 'MARKET_QUEUE_FULL'
    ? 'Market request queue is full' : 'Market request queue wait expired'), {code});
}

function retryAfterMs(headers, at) {
  try {
    let value;
    if (headers && typeof headers.get === 'function') value = headers.get('retry-after');
    else if (headers && typeof headers === 'object') {
      const key = Object.keys(headers).find(name => name.toLowerCase() === 'retry-after');
      if (key) value = headers[key];
    }
    if (Array.isArray(value)) value = value[0];
    if (typeof value !== 'string' && typeof value !== 'number') return 0;
    const text = String(value).trim();
    // Accept delay-seconds and HTTP-date formats, not arbitrary Date.parse
    // inputs (e.g. a bare year or ISO calendar date). An unreadable header
    // must never suppress the mandatory supplier cooldown.
    const standardDate = /^(?:[A-Za-z]{3}, \d{2} [A-Za-z]{3} \d{4}|[A-Za-z]+, \d{2}-[A-Za-z]{3}-\d{2}) \d{2}:\d{2}:\d{2} GMT$/.test(text);
    const asctime = /^[A-Za-z]{3} [A-Za-z]{3} (?: \d|\d{2}) \d{2}:\d{2}:\d{2} \d{4}$/.test(text);
    const milliseconds = /^\d+(?:\.\d+)?$/.test(text)
      ? Number(text) * 1000 : standardDate || asctime ? Date.parse(asctime ? text + ' GMT' : text) - at : 0;
    // A syntactically valid delay can exceed our clock representation. It must
    // reach checkResponse's fail-closed guard, never become a shorter cooldown.
    if (/^\d+(?:\.\d+)?$/.test(text) &&
        (!Number.isFinite(milliseconds) || milliseconds > Number.MAX_SAFE_INTEGER - at)) return Infinity;
    return Number.isFinite(milliseconds) && milliseconds > 0
      ? Math.ceil(milliseconds) : 0;
  } catch { return 0; }
}

// Timing is diagnostic only. Use a monotonic clock independent of the
// regulated wall clock, TTL policy and durable Retry-After state.
const elapsedClock=require('node:perf_hooks').performance;
// Same two transports as measurement.transports. A request contributes once
// at physical invocation, even while in flight. Never extrapolate a partial minute.
function invocationWindow(bucket,since){
 const at=elapsedClock.now(),edge=at-60000;
 const complete=!(bucket?.droppedStartAt>edge);
 return Object.freeze({durationMs:Math.min(60000,Math.floor(at-since)),complete,
  count:complete?(bucket?.recentStarts||[]).filter(t=>t>edge).length:null});
}
function timingWindow(bucket){
 const values=bucket?.recentAttempts||[],n=values.length;
 const p95=key=>n?Math.ceil(values.map(r=>r[key]).sort((a,b)=>a-b)[Math.ceil(n*.95)-1]):null;
 const success=values.filter(v=>v.completed).length;
 const timed=values.filter(v=>v.transfer!==null).length;
 return Object.freeze({limit:128,count:n,completed:success,completionPct:n?Math.round(success*10000/n)/100:null,
  transferSamples:timed,transferP95Ms:timed===n?p95('transfer'):null,
  consecutiveFailures:bucket?.consecutiveFailures??0,queueP95Ms:p95('queue'),transportP95Ms:p95('wire')});
}
// A PID alone is ambiguous across containers or a reboot. Unrecognized
// and legacy markers remain closed for offline verification.
function localStartScope() {
  if (process.platform !== 'linux') return null;
  try {
    const boot = fs.readFileSync('/proc/sys/kernel/random/boot_id','utf8').trim();
    const ns = fs.readlinkSync('/proc/self/ns/pid');
    return /^[0-9a-f-]{36}$/.test(boot) && /^pid:\[\d+\]$/.test(ns) ? boot + ':' + ns : null;
  } catch { return null; }
}
const startScope = localStartScope();
function publishStart(fd, lock, file, at) {
  const stamp = String(at);
  if (fs.writeSync(fd, stamp, 0, 'utf8') !== stamp.length) throw Error('Incomplete shared start');
  fs.ftruncateSync(fd, stamp.length);
  fs.fsyncSync(fd);
  const opened = fs.fstatSync(fd), named = fs.lstatSync(lock);
  if (opened.dev !== named.dev || opened.ino !== named.ino || opened.nlink !== 1)
    throw Error('Shared start marker changed');
  fs.renameSync(lock, file);
}
function priorStart(file, interval) {
  if (!fs.lstatSync(file, {throwIfNoEntry:false})) return null;
  const {raw,stat} = readBoundedEvidenceBytes(file,{maxBytes:16,requireMode600:true});
  checkOwner(stat);
  const stamp = raw.toString('utf8'), last = Number(stamp);
  if (stat.nlink !== 1n || !Number.isSafeInteger(last) || last < 0 ||
      String(last) !== stamp || last > Number.MAX_SAFE_INTEGER - interval)
    throw Error('Invalid shared market start');
  return last;
}
function rearmAbandonedStart(lock, file, interval, clock) {
  if (!startScope) return null;
  let fd;
  try {
    const st = fs.lstatSync(lock,{bigint:true});
    if (!st.isFile() || st.size===0n || st.size>128n || st.nlink!==1n || (st.mode&0o777n)!==0o600n) return null;
    checkOwner(st);
    // A live writer holds this marker only during synchronous dispatch.
    // Age limits probe overhead. It is never proof of death.
    if (Date.now()-Number(st.ctimeMs)<500) return null;
    fd=fs.openSync(lock,fs.constants.O_RDWR|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
    const bytes=Buffer.alloc(129);
    if (fs.readSync(fd,bytes,0,bytes.length,0)!==Number(st.size)) return null;
    const text=bytes.toString('utf8',0,Number(st.size));
    const [version,owner,...scope]=text.split(':');
    if (version!=='start-v1' || scope.join(':')!==startScope || !/^[1-9]\d{0,8}$/.test(owner)) return null;
    try { process.kill(Number(owner),0); return null; }
    catch (error) { if (error.code!=='ESRCH') return null; }
    // Only competing recoverers need flock. No subprocess on the normal path.
    const result=require('node:child_process').spawnSync('flock',['-n','3'],
      {stdio:['ignore','ignore','ignore',fd],timeout:500});
    if(result.error || result.status!==0) return null;
    for (const current of [fs.fstatSync(fd,{bigint:true}),fs.lstatSync(lock,{bigint:true})])
      if (current.dev!==st.dev || current.ino!==st.ino || current.ctimeNs!==st.ctimeNs) return null;
    const last=priorStart(file,interval);
    const now=clock();
    if (now===null || now>Number.MAX_SAFE_INTEGER-interval) return null;
    // Treat the unknown dispatch as if it just happened. Keep longer waits.
    const at=Math.max(now,last??0);
    publishStart(fd,lock,file,at);
    return at+interval;
  } catch { return null; }
  finally { if(fd!==undefined) fs.closeSync(fd); }
}

function createMarketRequestGovernor({
  now = Date.now, setTimeout: setTimer = global.setTimeout,
  clearTimeout: clearTimer = global.clearTimeout,
  minIntervalMs = 1000, maxActive = 1, maxQueue = 100, maxWaitMs = 30000,
  cooldown429Ms = 60000, cooldown403Ms = 15 * 60 * 1000,
  stateFile = null, sharedStarts = false
} = {}) {
  if (typeof sharedStarts !== 'boolean' || (sharedStarts && !stateFile)) throw TypeError('Invalid shared start configuration');
  if (typeof stateFile === 'string') stateFile = path.normalize(stateFile);
  if ([now, setTimer, clearTimer].some(fn => typeof fn !== 'function')) throw new TypeError('Invalid market request clock');
  for (const [name, value, minimum] of [
    ['minIntervalMs', minIntervalMs, 0], ['maxActive', maxActive, 1],
    ['maxQueue', maxQueue, 0], ['maxWaitMs', maxWaitMs, 1],
    ['cooldown429Ms', cooldown429Ms, 60000], ['cooldown403Ms', cooldown403Ms, 900000]
  ]) {
    if (!Number.isSafeInteger(value) || value < minimum) throw new TypeError('Invalid market request option: ' + name);
  }
  const buckets = new Map();
  const observedSince=elapsedClock.now();
  const observationId=randomBytes(12).toString('hex');
  const emptyTransport=()=>({attempts:0,responses:0,completedTasks:0,rejectedTasks:0});
  let legacyOther = null;
  let stateUnavailable = false, lastClockAt = null, pendingPublication = null;
  const clockHorizon = Math.max(minIntervalMs, maxWaitMs, cooldown429Ms, cooldown403Ms);
  // A queue uses one clock across all supplier families. A broken clock must
  // not revive a cooldown, skip start spacing or create an endless timer.
  // Keep the original fail-closed restriction until the operator restarts
  // this instance after verifying the environment; no faster retry path.
  function readClock() {
    if (stateUnavailable) return null;
    let at;
    try { at = now(); } catch { failClosed(); return null; }
    if (!Number.isSafeInteger(at) || at < 0 || at > Number.MAX_SAFE_INTEGER - clockHorizon ||
        (lastClockAt !== null && at < lastClockAt)) { failClosed(); return null; }
    lastClockAt = at;
    return at;
  }
  // Upstream fault isolation, shared with the physical start budget. Persisted 403/429 and state
  // failures always take precedence. No timer issues a speculative request.
  const failureLimit=3,recoveryDelay=30000,maxRecoveryDelay=900000;
  const newCircuit=()=>({lastFailureStatus:null,recoveryDelay,failures:0,resumeAt:null,probing:false,openings:0,recoveries:0,refused:0});
  // One private journal per supplier, separate from durable HTTP restrictions.
  // Serialize only mutations, never hold the guard over I/O to the supplier.
  // Keep the generation after recovery so a late completion cannot reopen it.
  const sharesCircuit=b=>sharedStarts&&minIntervalMs>0&&b.provider!=='other';
  const scopes=['circuit','historyCircuit'];
  function loadCircuits(b,file){
    let row;
    try{
      const {raw,stat}=readBoundedEvidenceBytes(file,{maxBytes:2048,requireMode600:true});
      checkOwner(stat);
      if(stat.nlink!==1n)throw Error('Invalid circuit link');
      row=JSON.parse(raw.toString('utf8'));
    }catch(error){
      if(error.code!=='ENOENT')throw error;
      row={};
      for(const name of scopes)row[name]={...newCircuit(),owner:null};
    }
    for(const name of scopes){
      const c=row[name],natural=n=>Number.isSafeInteger(n)&&n>=0;
      if(!c||![c.failures,c.openings,c.recoveries,c.recoveryDelay].every(natural)||
         c.recoveryDelay<recoveryDelay||c.recoveryDelay>maxRecoveryDelay||
         !(c.resumeAt===null||natural(c.resumeAt)&&c.resumeAt>0)||
         (c.resumeAt!==null)!==(c.failures>=failureLimit)||
         !(c.lastFailureStatus===null||natural(c.lastFailureStatus)&&c.lastFailureStatus<=599)||
         typeof c.probing!=='boolean'||(c.probing?(!c.resumeAt||!natural(c.owner)||!c.owner):c.owner!==null))
        throw Error('Invalid market circuit');
      if(c.probing){
        try{process.kill(c.owner,0);}
        catch(error){if(error.code!=='ESRCH')throw error;c.probing=false;c.owner=null;}
      }
      // Refusals count this process's requests only. Never expose a PID.
      for(const key of Object.keys(newCircuit()))if(key!=='refused')b[name][key]=c[key];
      b[name+'Owner']=c.owner;
    }
  }
  function journal(b,change){
    const file=stateFile+'.'+b.provider+'.circuit';
    const fd=require('./account-process-lock').acquireAccountGuard(file,undefined,{waitForReaders:true});
    try{
      loadCircuits(b,file);
      const encode=()=>JSON.stringify(Object.fromEntries(scopes.map(name=>[name,{
        ...b[name],refused:0,owner:b[name].probing?(b[name+'Owner']??process.pid):null
      }])));
      const before=encode(),result=change(),after=encode();
      if(before!==after){
        const tmp=file+'.'+randomBytes(12).toString('hex');
        fs.writeFileSync(tmp,after,{flag:'wx',mode:0o600});
        try{fs.renameSync(tmp,file);}catch(error){fs.unlinkSync(tmp);throw error;}
      }
      return result;
    }finally{fs.closeSync(fd);}
  }
  function readCircuits(b){
    try{loadCircuits(b,stateFile+'.'+b.provider+'.circuit');}
    catch{
      // A concurrent atomic replacement can invalidate the bounded reader's
      // identity check. Retry under the same guard as a writer.
      journal(b,()=>{});
    }
  }
  function reserveCircuit(bucket,at,history){
    const reserve=()=>{
      const held=circuitRefusal(bucket,at,history);
      if(held)return held;
      if(bucket.circuit.resumeAt!==null)bucket.circuit.probing=true;
      else if(history&&bucket.historyCircuit.resumeAt!==null)bucket.historyCircuit.probing=true;
      return null;
    };
    if(!sharesCircuit(bucket))return reserve();
    readCircuits(bucket);
    if(bucket.circuit.resumeAt===null&&(!history||bucket.historyCircuit.resumeAt===null))return null;
    return circuitRefusal(bucket,at,history)||journal(bucket,reserve);
  }
  function circuitRefusal(bucket,at,history=false){
    const family=bucket.circuit;
    const c=history&&(!family.resumeAt||!family.probing&&at>=family.resumeAt)?bucket.historyCircuit:family;
    if(!c.resumeAt||(!c.probing&&at>=c.resumeAt))return null;
    c.refused++;
    return restrictionError(bucket.provider,null,c.resumeAt,'transport-circuit');
  }
  function settleCircuit(bucket,c,generation,probe,status,published,started){
    // A late completion from before the trip cannot close the breaker.
    if(generation!==c.openings||bucket.provider==='other')return;
    if(probe)c.probing=false;
    if(!started&&!probe)return;
    if(published&&status>=200&&status<300){
      if(probe)c.recoveries++;
      c.failures=0;c.resumeAt=null;c.lastFailureStatus=null;c.recoveryDelay=recoveryDelay;return;
    }
    // Do not attribute a symbol error, validation refusal or credential
    // denial to an outage. A probe needs an observed successful response.
    if(!probe&&!(status>=500||(!published&&status===null))){
      c.failures=0;c.lastFailureStatus=null;c.recoveryDelay=recoveryDelay;return;
    }
    c.lastFailureStatus=status;
    if(++c.failures<failureLimit&&!probe)return;
    const at=readClock();
    if(at===null)return;
    // Back off past the 10 min sweep after sustained failure. Keep the first retry
    // interval, then back off repeated failed probes without starting any
    // new task. Only this provider is affected, regardless of URL wrapper.
    if(c.failures>failureLimit+1)c.recoveryDelay=Math.min(maxRecoveryDelay,2*c.recoveryDelay);
    c.resumeAt=at+c.recoveryDelay;c.openings++;
    cancelTimer(bucket);
    const historyOnly=c===bucket.historyCircuit;
    for(let i=0;i<bucket.queue.length;){
      if(historyOnly&&!bucket.queue[i].history){i++;continue;}
      bucket.queue.splice(i,1)[0].reject(circuitRefusal(bucket,at,historyOnly));
    }
  }
  function bucketFor(provider) {
    if (!buckets.has(provider)) buckets.set(provider, {
      provider, active: 0, queue: [],
      circuit:newCircuit(),historyCircuit:newCircuit(),
      lastStartAt: null, recentStarts:[], recentAttempts:[], consecutiveFailures:0,
      measurement:{submitted:0,dispatched:0,queued:0,rejectedBeforeStart:0,rejectedAfterStart:0,cooldownRejected:0,stateRejected:0,queueRejected:0,
        transports:{'node-https':emptyTransport(),curl:emptyTransport()}},
      responses403: 0, responses429: 0,
      cooldownUntil: 0, restrictionStatus: null, timer: null
    });
    return buckets.get(provider);
  }
  function cancelTimer(bucket) {
    if (bucket.timer !== null) clearTimer(bucket.timer);
    bucket.timer = null;
  }
  function startsAt(bucket) {
    return Math.max(bucket.sharedWake ?? -Infinity, bucket.lastStartAt === null ? -Infinity : bucket.lastStartAt + minIntervalMs);
  }
  function rejectRestrictedQueue(bucket) {
    cancelTimer(bucket);
    for (const item of bucket.queue.splice(0)) item.reject(requestRestrictionError(bucket.provider, effectiveRestriction(bucket, item.legacyOtherEligible)));
  }
  function failClosed() {
    stateUnavailable = true;
    rejectUnavailableQueue();
  }
  function rejectUnavailableQueue() {
    for (const bucket of buckets.values()) {
      cancelTimer(bucket);
      for (const item of bucket.queue.splice(0)) item.reject(unavailableError(bucket.provider));
    }
  }
  // Keep the cause attached to the effective longest cooldown. For equal
  // deadlines prefer 403, so independent readers converge deterministically.
  function mergeRestriction(bucket, until, status) {
    if (until > bucket.cooldownUntil || (until === bucket.cooldownUntil && status === 403)) {
      bucket.cooldownUntil = until;
      bucket.restrictionStatus = status;
    }
  }
  function effectiveRestriction(bucket, eligible) {
    let value = {resumeAt: bucket?.cooldownUntil ?? 0, status: bucket?.restrictionStatus ?? null,
      origin: bucket?.cooldownUntil ? 'provider-response' : null};
    if (eligible && legacyOther && (legacyOther.blockedUntil > value.resumeAt ||
        legacyOther.blockedUntil === value.resumeAt && legacyOther.status === 403 && value.status !== 403))
      value = {resumeAt: legacyOther.blockedUntil, status: legacyOther.status, origin: 'legacy-other-unattributed'};
    return value;
  }
  function requestRestrictionError(provider, value) {
    return restrictionError(provider, value.status, value.resumeAt, value.origin);
  }
  function mergeState(state) {
    for (const [family, value] of Object.entries(state.providers)) {
      const bucket = bucketFor(family);
      mergeRestriction(bucket, value.blockedUntil, value.status);
    }
    const incoming = state.legacyOther;
    if (incoming && (!legacyOther || incoming.blockedUntil > legacyOther.blockedUntil ||
        incoming.blockedUntil === legacyOther.blockedUntil && incoming.status === 403)) legacyOther = {...incoming};
  }
  function refreshState() {
    if (stateUnavailable) return false;
    if (stateFile === null) return true;
    try {
      const verified = readPrivateState(stateFile, {pendingId:pendingPublication});
      mergeState(verified);
      pendingPublication = null;
      return true;
    } catch (error) {
      if (error instanceof PendingPublication && (!pendingPublication || pendingPublication === error.message)) {
        pendingPublication = error.message;
        rejectUnavailableQueue();
      } else failClosed();
      return false;
    }
  }
  function persistRestriction() {
    if (stateFile === null) return;
    let lockDescriptor, published = false;
    const lockFile = stateFile + '.lock';
    try {
      checkStateDirectory(stateFile, true);
      // Serialize only restriction writes. An existing/stale lock fails closed;
      // it is never stolen and is not a cross-process request-start budget.
      lockDescriptor = fs.openSync(lockFile, fs.constants.O_WRONLY | fs.constants.O_CREAT |
        fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW || 0), 0o600);
      fs.fchmodSync(lockDescriptor, 0o600);
      mergeState(readPrivateState(stateFile, {ownLock: true}));
      const providers = {};
      for (const [family, bucket] of buckets) if (bucket.cooldownUntil > 0) {
        providers[family] = {blockedUntil: bucket.cooldownUntil, status: bucket.restrictionStatus};
      }
      const output = JSON.stringify({schemaVersion: 2, providers, legacyOther});
      if (Buffer.byteLength(output) > MAX_STATE_BYTES) throw Error('State output too large');
      fs.writeFileSync(lockDescriptor, output, 'utf8');
      fs.fsyncSync(lockDescriptor);
      const written = fs.fstatSync(lockDescriptor, {bigint:true});
      const named = fs.lstatSync(lockFile, {bigint:true});
      if (written.nlink !== 1n || publicationId(written) !== publicationId(named))
        throw Error('Restriction writer no longer owns the lock');
      fs.renameSync(lockFile, stateFile);
      published = true;
    } catch { failClosed(); }
    finally {
      // Cleanup errors must not turn a restriction into an ordinary transport
      // failure that could activate a caller's source fallback.
      try {
        if (lockDescriptor !== undefined) {
          try {
            if (!published && publicationId(fs.fstatSync(lockDescriptor,{bigint:true})) ===
                publicationId(fs.lstatSync(lockFile,{bigint:true}))) fs.unlinkSync(lockFile);
          } finally { fs.closeSync(lockDescriptor); }
        }
      } catch { failClosed(); }
    }
  }
  // All production transports enter here. Hold the family lock only across
  // synchronous dispatch, never during the HTTP wait. Publish the timestamp
  // by renaming the lock itself. Recovery must re-arm the whole interval.
  // Other families and the cooldown schema are untouched.
  function tryStart(bucket, item, at) {
    if (!sharedStarts || !minIntervalMs) {
      start(bucket, item, at);
      return true;
    }
    const file = stateFile + '.' + bucket.provider + '.start';
    const lock = file + '.lock';
    let fd;
    try {
      checkStateDirectory(stateFile, true);
      try { fd = fs.openSync(lock, 'wx', 0o600); }
      catch (error) {
        if (error.code !== 'EEXIST') throw error;
        item.waitingForOwner=true;
        let wake=null;
        if (at >= (bucket.nextOwnerProbe??0)) {
          bucket.nextOwnerProbe=at+500;
          wake=rearmAbandonedStart(lock,file,minIntervalMs,readClock);
        }
        if (wake!==null) { item.waitingForOwner=false; bucket.rearmedStarts=(bucket.rearmedStarts||0)+1; }
        bucket.sharedWake = wake ?? (at + Math.min(50, minIntervalMs));
        return false;
      }
      item.waitingForOwner=false;
      if (startScope) fs.writeFileSync(fd,'start-v1:'+process.pid+':'+startScope);
      const last=priorStart(file,minIntervalMs);
      if (last!==null) {
        bucket.sharedWake = last + minIntervalMs;
        // Only flag a future journal clock, not routine request spacing.
        if(last>at)bucket.deferredUntil=bucket.sharedWake;
        if (at < bucket.sharedWake) {
          fs.closeSync(fd); fd = undefined;
          fs.unlinkSync(lock);
          return false;
        }
      }
      start(bucket, item, at);
      if (!item.dispatched) {
        fs.closeSync(fd); fd = undefined;
        fs.unlinkSync(lock);
        return true;
      }
      const dispatchedAt = readClock();
      if (dispatchedAt === null) throw Error('Invalid market dispatch clock');
      publishStart(fd,lock,file,dispatchedAt);
      bucket.sharedWake = dispatchedAt + minIntervalMs;
      return true;
    } catch {
      // A broken family journal must not disable unrelated suppliers.
      bucket.startUnavailable = true;
      cancelTimer(bucket);
      for (const queued of bucket.queue.splice(0)) queued.reject(unavailableError(bucket.provider));
      if (!item.dispatched) item.reject(unavailableError(bucket.provider));
      return true;
    } finally {
      if (fd !== undefined) fs.closeSync(fd);
    }
  }
  function start(bucket, item, at) {
    item.detach();
    if(item.signal?.aborted){item.cancel();return;}
    if (!refreshState()) { item.reject(unavailableError(bucket.provider)); return; }
    at = readClock();
    if (at === null) { item.reject(unavailableError(bucket.provider)); return; }
    const restriction = effectiveRestriction(bucket, item.legacyOtherEligible);
    if (at < restriction.resumeAt) {
      item.reject(requestRestrictionError(bucket.provider, restriction));
      if (at < bucket.cooldownUntil) rejectRestrictedQueue(bucket);
      return;
    }
    if (at >= item.deadline) { item.reject(queueError('MARKET_QUEUE_TIMEOUT')); return; }
    let held;
    try{held=reserveCircuit(bucket,at,item.history);}
    catch{item.reject(unavailableError(bucket.provider));return;}
    if(held){item.reject(held);return;}
    const generation=bucket.circuit.openings,probe=bucket.circuit.resumeAt!==null;
    const historyGeneration=bucket.historyCircuit.openings;
    const historyProbe=item.history&&!probe&&bucket.historyCircuit.resumeAt!==null;
    let wireStatus=null,fetchStarted=false;
    // Reservation and invocation are synchronous: concurrent callers cannot all
    // observe the same old lastStartAt and wake into a burst.
    bucket.active++;
    bucket.lastStartAt = at;
    bucket.lastStartedFocus=item.focus;
    item.dispatched=true;bucket.measurement.dispatched++;
    let transport=null,responseSeen=false,settled=false,wireStart,wireEnd=null;
    const receipt=Object.freeze({
      start(kind){
        if(settled||transport||fetchStarted||!Object.hasOwn(bucket.measurement.transports,kind))throw Error('Invalid market transport observation');
        const wireAt=readClock();
        if(wireAt===null)throw unavailableError(bucket.provider);
        // A dispatch reservation and the actual transport call need not be
        // at the same time when the event loop is descheduled. Measure the
        // next interval from the later timestamp, not from preparation.
        bucket.lastStartAt=Math.max(bucket.lastStartAt,wireAt);
        wireStart=elapsedClock.now();transport=kind;bucket.measurement.transports[kind].attempts++;
        bucket.recentStarts.push(wireStart);
        if(bucket.recentStarts.length>128)bucket.droppedStartAt=bucket.recentStarts.shift();
        return wireAt;
      },
      endWire(){
        // Receipt of body/end/error precedes local decoding and governor checks.
        if(!settled&&transport&&wireEnd===null)wireEnd=elapsedClock.now();
      },
      // Native fetch is not a node-https or curl measurement.
      fetchStart(){
        if(settled||transport||fetchStarted)throw Error('Invalid fetch observation');
        const wireAt=readClock();
        if(wireAt===null)throw unavailableError(bucket.provider);
        bucket.lastStartAt=Math.max(bucket.lastStartAt,wireAt);
        fetchStarted=true;
      },
      fetchStatus(status){
        if(!settled&&fetchStarted&&wireStatus===null&&Number.isInteger(status)&&status>=100&&status<=599)wireStatus=status;
      },
      response(status){
        if(!settled&&transport&&!responseSeen&&Number.isSafeInteger(status)&&status>=100&&status<=599){
          wireStatus=status;responseSeen=true;bucket.measurement.transports[transport].responses++;
        }
      }
    });
    const complete=published=>{
      settled=true;
      // Attribute an observed HTTP result to the host that served it.
      // Unattributed loss and family recovery probes retain the original scope.
      const local=item.history&&!probe&&(historyProbe||wireStatus!==null);
      const settle=()=>{
        // A successful response disproves uninterrupted network loss, but
        // cannot clear another host's HTTP errors or an active family hold.
        if(local&&published&&wireStatus>=200&&wireStatus<300&&bucket.circuit.lastFailureStatus===null&&
           bucket.circuit.resumeAt===null&&bucket.circuit.openings===generation)bucket.circuit.failures=0;
        settleCircuit(bucket,local?bucket.historyCircuit:bucket.circuit,local?historyGeneration:generation,
          local?historyProbe:probe,wireStatus,published,transport!==null||fetchStarted);
      };
      if(!sharesCircuit(bucket))settle();
      else if(transport||fetchStarted||probe||historyProbe)try{
        // Healthy traffic needs no subprocess or disk write.
        if(published&&wireStatus>=200&&wireStatus<300&&!probe&&!historyProbe)
          readCircuits(bucket);
        if(!published||!(wireStatus>=200&&wireStatus<300)||bucket.circuit.failures||bucket.historyCircuit.failures)
          journal(bucket,settle);
      }catch{bucket.startUnavailable=true;}
      if(!transport)return;
      bucket.measurement.transports[transport][published?'completedTasks':'rejectedTasks']++;
      bucket.consecutiveFailures=published?0:bucket.consecutiveFailures+1;
      const recent=bucket.recentAttempts;
      recent.push({completed:published,queue:wireStart-item.submittedAt,transfer:wireEnd===null?null:wireEnd-wireStart,wire:elapsedClock.now()-wireStart});
      if(recent.length>128)recent.shift();
    };
    let result;
    try { result = item.task(receipt); }
    catch (error) { result = Promise.reject(error); }
    // The process may be suspended after start() but before https.get,
    // execFile or fetch is invoked. Match the shared journal's conservative
    // boundary at synchronous dispatch return, before awaiting the response.
    if (!sharedStarts && minIntervalMs && (transport || fetchStarted)) {
      const dispatchedAt = readClock();
      if (dispatchedAt !== null) bucket.lastStartAt = dispatchedAt;
    }
    Promise.resolve(result).then(
      value => {
        bucket.active--;
        // Successful wire completion is not publishable if the common clock
        // or persisted restriction state failed while this request was active.
        if(bucket.startUnavailable||readClock()===null||!refreshState()){complete(false);item.reject(unavailableError(bucket.provider));}
        else {complete(true);if(bucket.startUnavailable)item.reject(unavailableError(bucket.provider));else item.resolve(value);}
        pump(bucket);
      },
      error => {
        bucket.active--;
        complete(false);
        // A late transport error must not authorize a caller's supplier
        // fallback when the common state became unavailable or this family
        // entered cooldown while the request was in flight.
        const completedAt = refreshState() ? readClock() : null;
        if (bucket.startUnavailable || completedAt === null) item.reject(unavailableError(bucket.provider));
        else if (isMarketRestrictionError(error)) item.reject(error);
        else if (completedAt < effectiveRestriction(bucket, item.legacyOtherEligible).resumeAt)
          item.reject(requestRestrictionError(bucket.provider, effectiveRestriction(bucket, item.legacyOtherEligible)));
        else item.reject(error);
        pump(bucket);
      }
    );
  }
  function pump(bucket) {
    cancelTimer(bucket);
    if (!refreshState()) return;
    let at = readClock();
    if (at === null) return;
    if (at < bucket.cooldownUntil) { rejectRestrictedQueue(bucket); return; }
    // Deadlines are checked at dispatch, including after an event-loop stall.
    // Expired work is discarded, never sent late to the supplier.
    for (let i = 0; i < bucket.queue.length;) {
      const item = bucket.queue[i], restriction = effectiveRestriction(bucket, item.legacyOtherEligible);
      if (at < restriction.resumeAt) bucket.queue.splice(i, 1)[0].reject(requestRestrictionError(bucket.provider, restriction));
      else if (at >= item.deadline) bucket.queue.splice(i, 1)[0].reject(queueError('MARKET_QUEUE_TIMEOUT'));
      else i++;
    }
    while (bucket.queue.length && bucket.active < maxActive && at >= startsAt(bucket)) {
      // A historical backlog can outlive an entire focus cycle. Advance one
      // waiting monitor at the next permitted start, then serve the FIFO head.
      // Keep deadline order intact even if another process reserved the slot.
      const index=bucket.lastStartedFocus?0:Math.max(0,bucket.queue.findIndex(job=>job.focus));
      const [item]=bucket.queue.splice(index,1);
      if (!tryStart(bucket, item, at)) { bucket.queue.splice(index,0,item); break; }
      at = readClock();
      if (at === null || stateUnavailable) return;
      // A task can synchronously discover a restriction in checkResponse().
      if (at < bucket.cooldownUntil) { rejectRestrictedQueue(bucket); return; }
    }
    if (!bucket.queue.length) return;
    // A persisted start from a clock ahead of this process can put every
    // queued request beyond its deadline. Never alter that reservation or
    // bypass it. Refuse only jobs that cannot possibly start in time.
    if (bucket.sharedWake > at + minIntervalMs) {
      while (bucket.queue.length && bucket.sharedWake >= bucket.queue[0].deadline) {
        bucket.queue.shift().reject(Object.assign(queueError('MARKET_QUEUE_TIMEOUT'),
          {reason:'shared-start-in-future', earliestStartAt:bucket.sharedWake}));
      }
      if (!bucket.queue.length) return;
    }
    const deadline = Math.min(...bucket.queue.map(item => item.deadline));
    const wakeAt = bucket.active < maxActive ? Math.min(deadline, startsAt(bucket)) : deadline;
    // Node caps long timer durations. Waking early is safe because pump rechecks.
    bucket.timer = setTimer(() => { bucket.timer = null; pump(bucket); }, Math.min(0x7fffffff, Math.max(0, wakeAt - at)));
  }
  function run(target, task, {signal,focus} = {}) {
    let provider, history, legacyOtherEligible;
    try {
      ({provider, history, legacyOtherEligible} = requestIdentity(target));
      if (typeof task !== 'function') throw new TypeError('Market request task must be a function');
    } catch (error) { return Promise.reject(error); }
    // A Windows review installation is permitted to read the attached archive
    // only. Refuse even fallback and worker calls before touching the shared
    // provider budget. This is local policy, never a supplier response.
    if(process.env.V6_LOCAL_READONLY_MARKET==='1'){
      const error=restrictionError(provider,null,null,'local-readonly');
      error.message='本机仅供历史复盘，未向行情源发送请求';
      error.rejectedBeforeStart=true;
      return Promise.reject(error);
    }
    const bucket = bucketFor(provider);
    bucket.measurement.submitted++;
    return new Promise((resolve, reject) => {
      // While queued, cancellation releases only this reservation. After
      // dispatch the transport owns the signal until its body is consumed.
      let listener;
      const item={task,resolve,signal,history,focus:focus===true&&(provider==='tencent'||provider==='eastmoney'&&!history),
        detach(){listener?.[Symbol.dispose]();listener=null;},
        cancel(){item.reject(Object.assign(Error('行情请求在发送前已取消'),
          {name:'AbortError',code:'MARKET_QUEUE_ABORTED'}));},
        submittedAt:elapsedClock.now(),legacyOtherEligible,dispatched:false,reject(error){
        item.detach();
        // A queued or locally refused task received no supplier response of
        // its own. A persisted HTTP status is not a new observation.
        if(item.waitingForOwner && error?.code==='MARKET_QUEUE_TIMEOUT') bucket.ownerTimeouts=(bucket.ownerTimeouts||0)+1;
        if(!item.dispatched)Object.defineProperty(error,'rejectedBeforeStart',{value:true});
        bucket.measurement[item.dispatched?'rejectedAfterStart':'rejectedBeforeStart']++;
        if(error?.stateUnavailable)bucket.measurement.stateRejected++;
        else if(isMarketRestrictionError(error))bucket.measurement.cooldownRejected++;
        else if(['MARKET_QUEUE_FULL','MARKET_QUEUE_TIMEOUT','MARKET_QUEUE_ABORTED'].includes(error?.code))bucket.measurement.queueRejected++;
        reject(error);
      }};
      if(signal?.aborted){item.cancel();return;}
      const at=readClock();
      if(bucket.startUnavailable||at===null||!refreshState()){item.reject(unavailableError(provider));return;}
      const restriction=effectiveRestriction(bucket,legacyOtherEligible);
      if(at<restriction.resumeAt){item.reject(requestRestrictionError(provider,restriction));return;}
      if(sharesCircuit(bucket)&&(bucket.circuit.resumeAt||bucket.historyCircuit.resumeAt)){
        try{readCircuits(bucket);}catch{item.reject(unavailableError(provider));return;}
      }
      const held=circuitRefusal(bucket,at,item.history);
      if(held){item.reject(held);return;}
      item.deadline=at+maxWaitMs;
      if (!bucket.queue.length && bucket.active < maxActive && at >= startsAt(bucket)) {
        if (tryStart(bucket, item, at)) return;
      }
      if (bucket.queue.length >= maxQueue) item.reject(queueError('MARKET_QUEUE_FULL'));
      else {
        if(signal)listener=require('node:events').addAbortListener(signal,()=>{
          const index=bucket.queue.indexOf(item);
          if(index<0)return;
          bucket.queue.splice(index,1);
          item.cancel();
          pump(bucket);
        });
        bucket.measurement.queued++;bucket.queue.push(item);pump(bucket);
      }
    });
  }
  function checkResponse(target, status, headers) {
    const {provider, legacyOtherEligible} = requestIdentity(target);
    if (status !== 429 && status !== 403) return;
    if (!refreshState()) { failClosed(); throw unavailableError(provider); }
    const bucket = bucketFor(provider), at = readClock();
    if (at === null) throw unavailableError(provider);
    if (status === 403) bucket.responses403++;
    else bucket.responses429++;
    const minimum = status === 429 ? cooldown429Ms : cooldown403Ms;
    const until = at + Math.max(minimum, retryAfterMs(headers, at));
    if (!Number.isSafeInteger(until)) { failClosed(); throw unavailableError(provider); }
    mergeRestriction(bucket, until, status);
    rejectRestrictedQueue(bucket);
    persistRestriction();
    if (stateUnavailable) throw unavailableError(provider);
    const effective = effectiveRestriction(bucket, legacyOtherEligible);
    // Preserve the actual observed HTTP status even if a different, older
    // restriction determines the longer retry deadline.
    const error = restrictionError(provider, status, effective.resumeAt);
    error.cooldownStatus = effective.status;
    error.cooldownOrigin = effective.origin;
    throw error;
  }
  function state(target) {
    const {provider, legacyOtherEligible} = requestIdentity(target);
    refreshState();
    const at = readClock(), bucket = buckets.get(provider);
    const restriction = effectiveRestriction(bucket, legacyOtherEligible);
    const unavailable = stateUnavailable || !!pendingPublication || !!bucket?.startUnavailable;
    // A detached, frozen snapshot contains no URL, query, credentials or headers.
    return Object.freeze({
      provider, active: bucket ? bucket.active : 0, queued: bucket ? bucket.queue.length : 0,
      ...(!unavailable && at!==null && bucket?.deferredUntil>at
        ? {sharedStartDeferredUntil:bucket.deferredUntil,sharedStartWaitMs:bucket.deferredUntil-at} : {}),
      cooldownUntil: unavailable ? Number.MAX_SAFE_INTEGER : restriction.resumeAt,
      cooldownLeftMs: unavailable ? Number.MAX_SAFE_INTEGER : Math.max(0, restriction.resumeAt - at),
      restrictionStatus: restriction.status,
      restrictionOrigin: unavailable ? 'state-unavailable' : restriction.origin,
      responses403: bucket?.responses403 ?? 0, responses429: bucket?.responses429 ?? 0,
      lastStartAt: bucket ? bucket.lastStartAt : null, stateUnavailable:unavailable
    });
  }
  function measure(target){
    const {provider}=requestIdentity(target),bucket=buckets.get(provider);
    const shared=sharesCircuit({provider});
    let observed=bucket;
    if(shared){
      observed={provider,circuit:newCircuit(),historyCircuit:newCircuit()};
      for(const k of scopes)observed[k].refused=bucket?.[k].refused??0;
      try{if(checkStateDirectory(stateFile,false))readCircuits(observed);}
      catch{observed=null;}
    }
    const observedAttempts=['node-https','curl'].reduce((n,kind)=>n+(bucket?.measurement.transports[kind].attempts??0),0);
    return Object.freeze({scope:'this-governor-instance-since-start',observationId,provider,recent:timingWindow(bucket),starts:invocationWindow(bucket,observedSince),
        circuitScope:shared?'shared-provider-directory':'process',
        circuit:observed===null?null:Object.freeze({failureLimit,...(observed?.circuit??newCircuit())}),
        historyCircuit:observed===null?null:Object.freeze({failureLimit,...(observed?.historyCircuit??newCircuit())}),
        meaning:'transport attempts count actual API invocation; responses count observed HTTP status; completedTasks means transport callback returned under valid governor state, not business success',
        submitted:bucket?.measurement.submitted??0,dispatched:bucket?.measurement.dispatched??0,queued:bucket?.measurement.queued??0,
        rejectedBeforeStart:bucket?.measurement.rejectedBeforeStart??0,rejectedAfterStart:bucket?.measurement.rejectedAfterStart??0,
        cooldownRejected:bucket?.measurement.cooldownRejected??0,stateRejected:bucket?.measurement.stateRejected??0,queueRejected:bucket?.measurement.queueRejected??0,
        transports:Object.freeze(Object.fromEntries(['node-https','curl'].map(kind=>[kind,Object.freeze({...bucket?.measurement.transports[kind]??emptyTransport()})]))),
        unobservedDispatches:(bucket?.measurement.dispatched??0)-observedAttempts,
        observedConsumers:Object.freeze(['em.nodeGetBytes','em.curlGet']),businessSuccessObserved:false,
        rearmedStarts:bucket?.rearmedStarts??0,ownerTimeouts:bucket?.ownerTimeouts??0,
        crossProcessStartBudget:sharedStarts && minIntervalMs > 0,providerEntitlementVerified:false
    });
  }
  refreshState();
  return Object.freeze({run, checkResponse, state,measure});
}

const configuredDirectory = process.env.V6_MARKET_REQUEST_STATE_DIR;
const singletonStateFile = configuredDirectory
  ? path.isAbsolute(configuredDirectory) ? path.join(configuredDirectory, 'cooldown.json') : 'invalid-state-directory'
  : path.join(os.homedir(), '.v6-private', 'market-requests', 'cooldown.json');
const marketRequests = createMarketRequestGovernor({stateFile: singletonStateFile, sharedStarts:true});
module.exports = {marketRequests, createMarketRequestGovernor, isMarketRestrictionError};
