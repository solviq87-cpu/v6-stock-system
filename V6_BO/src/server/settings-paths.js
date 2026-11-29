'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function userSettingsFile(appDir, name, env = process.env) {
  if (!['config.json', 'access.json'].includes(name)) throw Error('未知设置文件');
  const root = env.V6_USER_SETTINGS_DIR;
  if (root === undefined) return path.join(appDir, name);
  if (!path.isAbsolute(root) || path.resolve(root) === path.parse(root).root ||
      path.resolve(root).split(path.sep).includes('public') || fs.realpathSync(root) !== path.resolve(root) ||
      !fs.statSync(root).isDirectory()) throw Error('请指定已挂载的私有设置目录');
  return path.join(root, name);
}

// Stage and verify beside the authority file. Keep the previous inode available until
// the replacement and its directory entry are both verified. Neither filename enters the API.
function writePrivateSettings(file, text) {
  const dir = path.dirname(file);
  const base = path.join(dir, '.' + path.basename(file) + '-' + crypto.randomUUID());
  const temp = base + '.tmp', backup = base + '.bak';
  let staged = false, linked = false, replaced = false, keepBackup = false;
  const dirFd = fs.openSync(dir, 'r');
  try {
    const fd = fs.openSync(temp, 'wx', 0o600);
    staged = true;
    try {
      fs.writeFileSync(fd, text);
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    if (fs.readFileSync(temp, 'utf8') !== text) throw Error('配置临时文件读回失败');
    try {
      if (!fs.lstatSync(file).isFile()) throw Error('配置文件类型异常');
      fs.linkSync(file, backup);
      linked = true;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    fs.renameSync(temp, file);
    staged = false;
    replaced = true;
    fs.fsyncSync(dirFd);
    if (fs.readFileSync(file, 'utf8') !== text) throw Error('配置持久化读回失败');
  } catch (error) {
    if (replaced) {
      try {
        if (linked) { fs.renameSync(backup, file); linked = false; }
        else fs.unlinkSync(file);
        fs.fsyncSync(dirFd);
      } catch { keepBackup = true; throw Error('配置文件需要恢复，请核验私有备份'); }
    }
    throw error;
  } finally {
    fs.closeSync(dirFd);
    // Cleanup errors cannot turn an already verified commit into a failed write.
    if (staged || linked && !keepBackup) {
      try {
        if (staged) fs.rmSync(temp, {force:true});
        if (linked && !keepBackup) fs.rmSync(backup, {force:true});
      } catch { console.warn('[设置] 旧暂存文件清理失败，请在节点私有目录核验'); }
    }
  }
}

module.exports = {userSettingsFile, writePrivateSettings};
