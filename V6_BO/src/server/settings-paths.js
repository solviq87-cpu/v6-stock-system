'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const MAX_AUTHORITY_SETTINGS_BYTES = 16 * 1024 * 1024;

// Windows can open a directory for inspection but rejects fsync on that handle.
// Keep file fsync, replacement readback and every other I/O error mandatory;
// only the unsupported directory-entry sync is unavailable on this platform.
function syncDirectory(io, fd) {
  try { io.fsyncSync(fd); }
  catch (error) {
    if (process.platform === 'win32' && ['EPERM','EINVAL','EISDIR'].includes(error?.code)) return false;
    throw error;
  }
  return true;
}

// Only the settings authority decides whether a volume was requested. An
// invalid or empty override must never fall back to the local account.
function hasSettingsVolume(env = process.env) {
  return env.V6_USER_SETTINGS_DIR !== undefined;
}

function userSettingsFile(appDir, name, env = process.env) {
  if (!['config.json', 'access.json'].includes(name)) throw Error('未知设置文件');
  const root = env.V6_USER_SETTINGS_DIR;
  const requireExisting = env.V6_REQUIRE_EXISTING_USER_SETTINGS;
  if (requireExisting !== undefined && !['0','1'].includes(requireExisting)) throw Error('私有设置连续性开关配置异常');
  if (!hasSettingsVolume(env)) {
    if (requireExisting === '1') throw Error('既有实例需要显式私有设置卷');
    return path.join(appDir, name);
  }
  if (!path.isAbsolute(root) || path.resolve(root) === path.parse(root).root ||
      path.resolve(root).split(path.sep).some(part => part.toLowerCase() === 'public') || fs.realpathSync(root) !== path.resolve(root) ||
      !fs.statSync(root).isDirectory()) throw Error('请指定已挂载的私有设置目录');
  // Existing production installations may opt into a fail-closed deployment
  // contract after a controlled first migration. Even if the entire mount
  // (including its local guards) disappears, an empty replacement directory
  // must not be interpreted as a new account. This is not a proof of durability.
  if (requireExisting === '1') {
    try {
      const dir = fs.lstatSync(root);
      if (!dir.isDirectory() || (dir.mode & 0o022)) throw Error();
      for (const entry of ['config.json','config.json.guard','access.json','access.json.guard']) {
        const st = fs.lstatSync(path.join(root,entry));
        if (!st.isFile() || (st.mode & 0o077) || (!entry.endsWith('.guard') && !st.size)) throw Error();
      }
    } catch { throw Error('既有私有配置或认证权威缺失或权限异常；停止初始化，核验原卷和受控备份'); }
  }
  return path.join(root, name);
}

// Keep the same permanent .guard convention as the original config store.
// Authentication must never be silently reimported from a stale code bundle
// after a previously initialized authority file disappears. This marker is not
// a substitute for the single writer or the private volume itself.
function markAccessSettingsInitialized(file, exclusive = false, io = fs) {
  const flags = io.constants.O_CREAT | io.constants.O_RDWR | (io.constants.O_NOFOLLOW || 0) |
    (io.constants.O_NONBLOCK || 0) | (exclusive ? io.constants.O_EXCL : 0);
  const fd = io.openSync(file + '.guard', flags, 0o600);
  try {
    if (!io.fstatSync(fd).isFile()) throw Error('私有认证配置标记无效，请核验受控备份');
    io.fsyncSync(fd);
  } finally { io.closeSync(fd); }
  const dirFd = io.openSync(path.dirname(file), 'r');
  try { syncDirectory(io, dirFd); } finally { io.closeSync(dirFd); }
}

// An interrupted rename must not strand two hard links in the owner's
// tree. The updater correctly refuses all aliasing. Copy to an exclusive
// private inode and check the original and the copy through their descriptors.
function sameVersion(a,b) {
  return a.isFile() && b.isFile() && ['dev','ino','size','mtimeNs','ctimeNs','nlink'].every(k=>a[k]===b[k]);
}
function copyPrevious(io,file,backup,created) {
  const options = {bigint:true};
  let entry;
  try { entry=io.lstatSync(file,options); }
  catch (error) { if(error.code==='ENOENT')return null;throw error; }
  if (!entry.isFile() || entry.size>BigInt(Number.MAX_SAFE_INTEGER)) throw Error('配置文件类型异常');
  const src = io.openSync(file,io.constants.O_RDONLY|(io.constants.O_NOFOLLOW||0)|(io.constants.O_NONBLOCK||0));
  try {
    if (!sameVersion(entry,io.fstatSync(src,options))) throw Error('配置原件已变化');
    const out = io.openSync(backup,'wx+',0o600);
    try {
      created(io.fstatSync(out,options));
      const chunk = Buffer.alloc(Math.min(Number(entry.size),128*1024)), actual = Buffer.alloc(chunk.length);
      const size = Number(entry.size);
      function read(fd,bytes,len,start) {
        for(let off=0;off<len;){
          const n=io.readSync(fd,bytes,off,len-off,start+off);
          if(!n)throw Error('配置原件或备份提前结束');
          off+=n;
        }
      }
      for(let start=0; start<size; start+=chunk.length) {
        const len=Math.min(chunk.length,size-start);
        read(src,chunk,len,start);
        for(let off=0;off<len;){
          const n=io.writeSync(out,chunk,off,len-off,start+off);
          if(!n)throw Error('配置备份写入失败');
          off+=n;
        }
      }
      io.fdatasyncSync(out);
      const receipt=io.fstatSync(out,options);
      if(receipt.size!==entry.size||receipt.nlink!==1n)throw Error('配置备份长度或链接异常');
      for(let start=0; start<size; start+=chunk.length) {
        const len=Math.min(chunk.length,size-start);
        read(src,chunk,len,start);read(out,actual,len,start);
        if(!chunk.subarray(0,len).equals(actual.subarray(0,len)))throw Error('配置备份读回失败');
      }
      if(!sameVersion(entry,io.fstatSync(src,options))||!sameVersion(entry,io.lstatSync(file,options))||
         !sameVersion(receipt,io.lstatSync(backup,options)))throw Error('配置原件或备份已变化');
      return receipt;
    } finally { io.closeSync(out); }
  } finally { io.closeSync(src); }
}

// Verify beside the authority file. Neither filename enters the API.
function writePrivateSettings(file, text, {beforeRename, io = fs, temporary, pair} = {}) {
  if (pair && !['holdings.json','.holdings_ops.json'].includes(path.basename(file))) throw Error('双文件提交只适用于资产簿');
  const expected = Buffer.from(text);
  const authority = ['access.json','config.json'].includes(path.basename(file));
  if (authority && (!expected.length || expected.length > MAX_AUTHORITY_SETTINGS_BYTES || !Buffer.from(expected.toString('utf8')).equals(expected)))
    throw Error('私有设置字节超限或编码无效');
  if (path.basename(file) === 'access.json') markAccessSettingsInitialized(file, false, io);
  const dir = path.dirname(file);
  const base = path.join(dir, '.' + path.basename(file) + '.' + crypto.randomUUID());
  let temp = temporary ?? base + '.tmp';
  const backup = base + '.bak';
  if (path.dirname(path.resolve(temp)) !== path.resolve(dir) || path.resolve(temp) === path.resolve(file)) throw Error('保存暂存路径无效');
  if (temporary !== undefined) {
    try {
      // An interrupted older writer may have left its fixed stage behind.
      // Preserve those bytes and use our own name; do not adopt or delete it.
      if (!io.lstatSync(temp).isFile()) throw Error('保存暂存路径异常，请核验私有目录');
      temp = base + '.tmp';
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  let staged = false, ownedBackup, receipt, replaced = false, keepBackup = false;
  const dirFd = io.openSync(dir, 'r');
  try {
    const fd = io.openSync(temp, 'wx', 0o600);
    staged = true;
    try {
      io.writeFileSync(fd, text);
      io.fsyncSync(fd);
    } finally { io.closeSync(fd); }
    if (!io.readFileSync(temp).equals(expected)) throw Error('配置临时文件读回失败');
    receipt = copyPrevious(io,file,backup,st=>{ownedBackup=st;});
    // A holdings transaction references this writer's private backup only
    // until its companion audit has committed. No extra ledger copy.
    if (pair) pair.prepare(temp, receipt ? backup : null);
    // Preserve the original final quote/role check after every staged disk I/O.
    if (beforeRename !== undefined) beforeRename();
    io.renameSync(temp, file);
    staged = false;
    replaced = true;
    syncDirectory(io, dirFd);
    if (!io.readFileSync(file).equals(expected)) throw Error('配置持久化读回失败');
    if (pair) pair.publish();
  } catch (error) {
    if (replaced) {
      try {
        if (pair && !pair.mayRollback()) throw Error('持仓或流水另有变更');
        if (receipt) {
          if(!sameVersion(receipt,io.lstatSync(backup,{bigint:true})))throw Error('配置备份发生变化');
          io.renameSync(backup,file);ownedBackup=null;
        }
        else io.unlinkSync(file);
        syncDirectory(io, dirFd);
        if(receipt){
          const restored=io.lstatSync(file,{bigint:true});
          if(!restored.isFile()||['dev','ino','size','mtimeNs','nlink'].some(k=>restored[k]!==receipt[k]))
            throw Error('配置恢复身份不一致');
        } else if(io.lstatSync(file,{throwIfNoEntry:false}))throw Error('配置恢复后仍有新文件');
      } catch {
        keepBackup = true;
        throw Object.assign(Error('配置文件需要恢复，请核验私有备份'),{code:'SETTINGS_RESTORE_UNCERTAIN'});
      }
    }
    throw error;
  } finally {
    io.closeSync(dirFd);
    // Cleanup errors cannot turn an already verified commit into a failed write.
    if (staged || ownedBackup && !keepBackup) {
      try {
        if (staged) io.rmSync(temp, {force:true});
        if (ownedBackup && !keepBackup) {
          const st=io.lstatSync(backup,{bigint:true});
          if(st.isFile()&&st.dev===ownedBackup.dev&&st.ino===ownedBackup.ino)io.rmSync(backup,{force:true});
        }
      } catch { console.warn('[设置] 旧暂存文件清理失败，请在节点私有目录核验'); }
    }
  }
}

module.exports = {hasSettingsVolume, userSettingsFile, writePrivateSettings, markAccessSettingsInitialized, syncDirectory, MAX_AUTHORITY_SETTINGS_BYTES};
