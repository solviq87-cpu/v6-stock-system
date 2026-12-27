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

// Stage and verify beside the authority file. Keep the previous inode available until
// the replacement and its directory entry are both verified. Neither filename enters the API.
function writePrivateSettings(file, text, {beforeRename, io = fs, temporary} = {}) {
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
  let staged = false, linked = false, replaced = false, keepBackup = false;
  const dirFd = io.openSync(dir, 'r');
  try {
    const fd = io.openSync(temp, 'wx', 0o600);
    staged = true;
    try {
      io.writeFileSync(fd, text);
      io.fsyncSync(fd);
    } finally { io.closeSync(fd); }
    if (!io.readFileSync(temp).equals(expected)) throw Error('配置临时文件读回失败');
    try {
      if (!io.lstatSync(file).isFile()) throw Error('配置文件类型异常');
      io.linkSync(file, backup);
      linked = true;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    // Preserve the original final quote/role check after every staged disk I/O.
    if (beforeRename !== undefined) beforeRename();
    io.renameSync(temp, file);
    staged = false;
    replaced = true;
    syncDirectory(io, dirFd);
    if (!io.readFileSync(file).equals(expected)) throw Error('配置持久化读回失败');
  } catch (error) {
    if (replaced) {
      try {
        if (linked) { io.renameSync(backup, file); linked = false; }
        else io.unlinkSync(file);
        syncDirectory(io, dirFd);
      } catch { keepBackup = true; throw Error('配置文件需要恢复，请核验私有备份'); }
    }
    throw error;
  } finally {
    io.closeSync(dirFd);
    // Cleanup errors cannot turn an already verified commit into a failed write.
    if (staged || linked && !keepBackup) {
      try {
        if (staged) io.rmSync(temp, {force:true});
        if (linked && !keepBackup) io.rmSync(backup, {force:true});
      } catch { console.warn('[设置] 旧暂存文件清理失败，请在节点私有目录核验'); }
    }
  }
}

module.exports = {hasSettingsVolume, userSettingsFile, writePrivateSettings, markAccessSettingsInitialized, syncDirectory, MAX_AUTHORITY_SETTINGS_BYTES};
