'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { userSettingsFile } = require('../src/server/settings-paths');
const { enroll } = require('../src/server/owner-recovery');

try {
  if (!process.stdin.isTTY || !process.stdout.isTTY || !process.stderr.isTTY || process.argv.length !== 3) {
    throw Error('请在部署服务账户的交互终端运行，参数为 reset-password 或 change-feishu。');
  }
  const accessFile = userSettingsFile(path.join(__dirname,'..'),'access.json');
  const tty = fs.openSync('/dev/tty','w');
  try {
    const result = enroll(accessFile,process.argv[2]);
    fs.writeSync(tty,'本次用途 ' + process.argv[2] + '。一次性应急密钥仅在此终端显示。\n' +
      result.code + '\n失效时间 ' + new Date(result.expiresAt).toISOString() + '\n');
  } finally { fs.closeSync(tty); }
} catch (error) {
  // Never include file contents, private paths or credentials in diagnostic output.
  process.stderr.write('签发失败。请核对用途、私有设置目录、系统账户及交互终端。\n');
  process.exitCode = 1;
}
