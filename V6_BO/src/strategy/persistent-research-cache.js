'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {readBoundedEvidenceBytes} = require('../core/bounded-evidence-json');
const {withAccountLock} = require('../core/account-process-lock');
const {aShareCalendarDate, MAX_MARKET_INSTANT} = require('../core/a-share-calendar');
const {adaptCachedKline} = require('./cached-kline-adapter');
const {syncDirectory:syncDirectoryHandle} = require('../server/settings-paths');

const allowed = new Set(['imported','simulated','eastmoney-cache','akshare-cache','tonghuashun-cache']);
const codeOk = code => /^\d{6}$/.test(String(code));
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const readOptions = {maxBytes:500000};

function safeRoot(root) {
  const dir = path.resolve(root);
  if (dir === path.parse(dir).root) throw Error('不允许磁盘根目录');
  return dir;
}

// Keep only the original fields used by the K-line adapter's period, basis, risk
// and observation gates. Other in-memory state does not belong in a disk receipt.
function snapshotMetadata(snapshot){
  const metadata={};
  for(const flag of ['isST','suspended','tradable'])
    if(snapshot[flag]!==undefined&&typeof snapshot[flag]!=='boolean')throw Error('缓存证券状态无效');
  for(const key of ['adjust','adjustment','priceBasis','frequency','period','volumeUnit','sharesPerLot','amountUnit','amountMethod','volumeStatus','volumeUnitConflict','isST','suspended','tradable','provider','originalArchive','observationHash','complete','finalized','observedAt','receivedAt']){
    if(snapshot[key]!=null)metadata[key]=snapshot[key];
  }
  if(snapshot.priceAdjustment!=null)metadata.priceAdjustment={mode:snapshot.priceAdjustment?.mode};
  if(typeof snapshot.src==='string'&&/^[a-zA-Z0-9_.-]{1,60}$/.test(snapshot.src))metadata.src=snapshot.src;
  if(metadata.receivedAt==null&&metadata.observedAt!=null)metadata.receivedAt=metadata.observedAt;
  return metadata;
}

function checkedPacket(bytes, code) {
  const {hash,payload} = JSON.parse(bytes);
  if (payload?.schema !== 1 || payload.code !== code || !allowed.has(payload.origin) ||
      !Number.isSafeInteger(payload.cachedAt) || payload.cachedAt <= 0 || payload.verifiedLive !== false ||
      !Array.isArray(payload.rows) || payload.rows.length < 27 || payload.rows.length > 500)
    throw Error('缓存结构不合法');
  if (digest(JSON.stringify(payload)) !== hash) throw Error('校验和不匹配');
  return {hash,payload};
}

function existing(file, code) {
  try { return checkedPacket(readBoundedEvidenceBytes(file,readOptions).raw,code); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

function list(root,{limit=100,strict=false}={}) {
  const dir = safeRoot(root);
  if (strict) {
    const {noSymlinkAncestors,entry} = require('../core/private-output-directory');
    noSymlinkAncestors(dir);
    if (!entry(dir)) return []; // The first save creates the cache.
  }
  try {
    if (fs.realpathSync(dir) !== dir) throw Error('缓存目录不匹配');
    const entries = fs.readdirSync(dir,{withFileTypes:true});
    return entries.filter(entry => entry.isFile() && /^\d{6}\.json$/.test(entry.name))
      .map(entry => entry.name.slice(0,6)).sort().slice(0,Math.min(100,Math.max(1,limit)));
  } catch (error) {
    if (strict) throw error;
    return [];
  }
}

function createPersistentResearchCache(adapt) {
  // At most 32 validated stocks × 500 flattened OHLCV bars in each adapter.
  // Each access still reads the authorized file and fingerprints all its bytes.
  const recent = new Map();
  function store(root,input,options){
    const receipt=publish(root,input,options);
    // Validate the final path after temporary-link cleanup. A successful
    // flush alone does not prove the selected snapshot still owns the path.
    try{
      const packet=existing(path.join(safeRoot(root),receipt.code+'.json'),receipt.code);
      if(packet?.hash===receipt.hash)return receipt;
    }catch{/* Fail closed with the same published-but-unconfirmed outcome. */}
    throw Object.assign(Error('缓存发布后回读不符，未确认保存'),
      {code:'CACHE_PUBLICATION_UNCONFIRMED',receipt:Object.freeze({...receipt})});
  }
  function publish(root,{code,rows,name='',snapshot,cachedAt=Date.now(),origin='imported'}={}, {beforeCommit}={}) {
    const now=Date.now();
    let metadata={};
    if(snapshot!==undefined){
      if(!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot)||
          !require('./kline-bar-validation').barOwnersMatch({symbol:String(code),feed:snapshot.feed},[snapshot])||
          [snapshot.code,snapshot.symbol].some(id=>id!=null&&String(id)!==String(code)))
        throw Error('原始缓存证券标识不一致');
      // Check negative declarations before the bounded metadata projection.
      if(!require('../core/kline-source-continuity').dailyEvidenceAvailable(snapshot,snapshot.receivedAt??snapshot.observedAt??cachedAt))
        throw Error('原始缓存已撤回、存在冲突或时间无效');
      const cutoff=snapshot.receivedAt??snapshot.observedAt??cachedAt;
      if(!require('../core/historical-market-receipt').historicalReceiptOK(snapshot,cutoff))
        throw Error('原始缓存已撤回、存在冲突或时间无效');
      const invalid=require('./historical-receipt-validation').dailyMetadataError(snapshot,[],{code:String(code),cutoff});
      if(invalid)throw Error(invalid);
      rows=snapshot.rows;name=snapshot.name??name;
      metadata=snapshotMetadata(snapshot);
      if([snapshot.source,snapshot.src,snapshot.origin,snapshot.feed?.source].includes('simulated'))origin='simulated';
    }
    if(!Number.isSafeInteger(cachedAt)||cachedAt<=0||cachedAt>now||metadata.receivedAt>cachedAt)
      throw Error('缓存回执时序无效');
    if (!codeOk(code) || !allowed.has(origin) || !Array.isArray(rows) || rows.length<27 || rows.length>500) throw Error('缓存字段非法');
    code=String(code);
    const audit=adapt(code,{rows,name,...metadata},{cachedAt,now});
    if(audit.error)throw Error(audit.error);
    const dir=safeRoot(root);
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    if(fs.realpathSync(dir)!==dir)throw Error('缓存目录不能是符号链接');
    const payload={schema:1,code,name:String(name).slice(0,50),rows,cachedAt,origin,verifiedLive:false,...metadata};
    const raw=JSON.stringify(payload);
    if(Buffer.byteLength(raw)>400000)throw Error('缓存超过400KB');
    const hash=digest(raw),receipt={code,hash,cachedAt,origin,
      ...(snapshot===undefined?{}:{provider:metadata.src??null,priceBasis:audit.stock.priceBasis??null,
        observedAt:audit.stock.dataAudit.observedAt,from:rows[0].date,to:rows.at(-1).date,bars:rows.length})};
    const permit=()=>{
      if(beforeCommit!==undefined&&(typeof beforeCommit!=='function'||beforeCommit()!==true))
        throw Object.assign(Error('研究编辑授权已变化，原缓存保留'),{code:'WORKSPACE_AUTHORIZATION'});
    };
    const syncDirectory=()=>{
      const directory=fs.openSync(dir,fs.constants.O_RDONLY|(fs.constants.O_DIRECTORY||0));
      try{syncDirectoryHandle(fs,directory);}finally{fs.closeSync(directory);}
    };
    const file=path.join(dir,code+'.json');
    const publicationIssue=value=>Object.assign(Error('缓存已发布，持久性或清理未确认'),
      {code:'CACHE_PUBLICATION_UNCONFIRMED',receipt:Object.freeze({...value})});
    const identity=s=>[s.dev,s.ino,s.mode,s.nlink,s.size,s.mtimeNs,s.ctimeNs].join(':');
    function confirmExisting(value){
      // A prior failed directory flush leaves valid visible bytes. Their hash
      // alone cannot turn a retry into a confirmed save. Flush the exact same
      // bounded, checked inode without replacing it or changing its clocks.
      let handle,observed=false;
      try{
        const evidence=readBoundedEvidenceBytes(file,readOptions);
        if(checkedPacket(evidence.raw,code).hash!==value.hash)throw Error('缓存已变化，请重新核对');
        // Windows cannot fsync a read-only file handle. Use a writable handle only
        // to flush the already verified inode; no bytes are written or replaced.
        const access=process.platform==='win32'?fs.constants.O_RDWR:fs.constants.O_RDONLY;
        handle=fs.openSync(file,access|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0));
        const unchanged=()=>identity(fs.fstatSync(handle,{bigint:true}))===identity(evidence.stat)&&
          identity(fs.lstatSync(file,{bigint:true}))===identity(evidence.stat);
        if(!unchanged())throw Error('缓存身份已变化，请重新核对');
        observed=true;permit();fs.fsyncSync(handle);syncDirectory();
        if(!unchanged())throw Error('缓存身份已变化，请重新核对');
        return value;
      }catch(error){
        if(error.code==='WORKSPACE_AUTHORIZATION')throw error;
        if(observed)throw publicationIssue(value);throw error;
      }finally{if(handle!==undefined)fs.closeSync(handle);}
    }
    // Replay preserves the inode, original clock and no-writer-lease contract.
    const prior=existing(file,code);
    if(prior?.hash===hash)return confirmExisting(receipt);
    const temp=path.join(dir,'.'+code+'.'+process.pid+'.'+crypto.randomBytes(8).toString('hex')+'.tmp');
    const fd=fs.openSync(temp,'wx',0o600);
    let published=false;
    try {
      try{fs.writeFileSync(fd,JSON.stringify({hash,payload}));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
      if(!prior){
        // Only the first publisher can win this target; never replace a raced creation.
        try { permit();fs.linkSync(temp,file);published=true;syncDirectory();return receipt; }
        catch(error){if(error.code!=='EEXIST')throw error;}
      }
      return withAccountLock(file,()=>{
        const current=existing(file,code);
        if(!current)throw Error('缓存已变化，请重试');
        if(current.hash===hash)return confirmExisting(receipt);
        if((payload.originalArchive===true||current.payload.originalArchive===true)&&
           (payload.originalArchive!==current.payload.originalArchive||current.payload.src!==payload.src))
          throw Error('自动研究原档不覆盖其他来源或口径的磁盘缓存');
        const currentAt=current.payload.receivedAt??current.payload.cachedAt;
        const incomingAt=payload.receivedAt??cachedAt;
        if(current.payload.cachedAt>cachedAt||currentAt>incomingAt)throw Error('拒绝以旧回执覆盖较新缓存');
        if(currentAt===incomingAt){
          if(JSON.stringify({...payload,cachedAt:current.payload.cachedAt})===JSON.stringify(current.payload))
            return confirmExisting({...receipt,cachedAt:current.payload.cachedAt,hash:current.hash});
          // The same provider receipt may have been loaded as a shorter
          // trailing window. Only prepend dates, never replace a single field.
          const n=current.payload.rows.length;
          // Older packets omitted amount metadata. Permit only an additive
          // declaration on otherwise byte-identical source receipts and rows.
          const prior={...payload,cachedAt:current.payload.cachedAt,rows:rows.slice(-n)};
          let enriched=false;
          if(current.payload.amountUnit===undefined&&current.payload.amountMethod===undefined&&
             payload.amountUnit==='CNY'&&['reported','close-times-volume-estimate'].includes(payload.amountMethod)&&
             rows.every(row=>(row.amountUnit==null||row.amountUnit===payload.amountUnit)&&
               (row.amountMethod==null||row.amountMethod===payload.amountMethod))){
            delete prior.amountUnit;
            delete prior.amountMethod;
            enriched=true;
          }
          if(!payload.receivedAt||!payload.src||rows.length<n||rows.length===n&&!enriched||
             JSON.stringify(prior)!==JSON.stringify(current.payload))
            throw Error('同一时点缓存证据冲突，保留原文件');
        }else if(current.payload.cachedAt===cachedAt)throw Error('同一时点缓存证据冲突，保留原文件');
        if(current.payload.rows.at(-1)?.date>rows.at(-1).date)throw Error('拒绝以较旧交易日覆盖较新缓存');
        permit();fs.renameSync(temp,file);published=true;syncDirectory();
        return receipt;
      });
    } catch(error){if(published)throw publicationIssue(receipt);throw error;}
    finally { try{fs.unlinkSync(temp);}catch(error){if(error.code!=='ENOENT')throw published?publicationIssue(receipt):error;} }
  }

  function read(root,code,{now=Date.now()}={}) {
    if(!codeOk(code))return {stock:null,error:'代码无效'};
    code=String(code);
    let bytes;
    try { bytes=readBoundedEvidenceBytes(path.join(safeRoot(root),code+'.json'),readOptions).raw; }
    catch { return {stock:null,error:'磁盘缓存不存在或不安全'}; }
    try {
      // Raw fingerprint includes the schema, origin, all risk fields, receipt,
      // and stored checksum. mtime and size alone would miss in-place corruption.
      const key=code+'/'+digest(bytes);
      let entry=recent.get(key);
      const observedAt=entry?.stock.dataAudit.observedAt;
      const validClock=Number.isSafeInteger(now)&&now>0&&now<=MAX_MARKET_INSTANT;
      const today=validClock?aShareCalendarDate(now):null;
      if(entry&&(!today||now<entry.stock.dataAudit.cachedAt||now<observedAt||now-observedAt>86400000))
        return {stock:null,error:'缓存无可信采集时间或超过24小时，拒绝研究扫描'};
      if(!entry || entry.day!==today) {
        const {payload}=checkedPacket(bytes,code);
        if(payload.cachedAt>now||payload.receivedAt>payload.cachedAt)return {stock:null,error:'缓存回执时序无效'};
        const result=adapt(code,payload,{cachedAt:payload.cachedAt,now});
        if(!result.stock)return result;
        Object.assign(result.stock.dataAudit,{origin:'persisted-research-cache',declaredSource:payload.origin,...(payload.src?{provider:payload.src}:{})});
        if(payload.origin==='simulated')result.stock.feed.source='simulated';
        entry={day:today,stock:result.stock};
        recent.set(key,entry);
        if(recent.size>32)recent.delete(recent.keys().next().value);
      }
      const {stock}=entry;
      return {stock:{...stock,feed:{...stock.feed},bars:stock.bars.map(bar=>({...bar})),
        dataAudit:{...stock.dataAudit,cacheAgeMs:now-stock.dataAudit.observedAt}},error:null};
    }catch(error){return {stock:null,error:'缓存损坏：'+error.message};}
  }
  return {store,read,list};
}
module.exports={...createPersistentResearchCache(adaptCachedKline),createPersistentResearchCache};
