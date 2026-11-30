'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { writePrivateSettings } = require('./settings-paths');
const { readPrincipalIdentity } = require('./assistant-principal-identity');

function readAccess(file) {
  let source;
  try { source = fs.readFileSync(file, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return null; throw new Error('无法读取私有认证配置，请核对持久卷和文件权限'); }
  try {
    const data = JSON.parse(source);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error();
    for (const entry of [data, data.view, data.phone]) {
      if (entry == null) continue;
      if (typeof entry !== 'object' || Array.isArray(entry) || Boolean(entry.salt) !== Boolean(entry.hash)) throw Error();
    }
    // Legacy accounts remain unbound; startup must never manufacture identity.
    // An existing corrupt identity cannot be regenerated as a different owner.
    readPrincipalIdentity(data);
    return data;
  } catch {
    throw new Error('私有认证配置无效，请从受控备份恢复后启动');
  }
}

function loadAccessSettings(file, appDir) {
  let data = readAccess(file);
  const legacy = path.join(appDir, 'access.json');
  if (!data && file !== legacy) {
    data = readAccess(legacy);
    if (data) writePrivateSettings(file, JSON.stringify(data));
  }
  if (data) data.devices ||= {};
  return data;
}

module.exports = { loadAccessSettings };
