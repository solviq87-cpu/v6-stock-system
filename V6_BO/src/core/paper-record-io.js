'use strict';

const fs = require('node:fs');
const {writePrivateSettings} = require('../server/settings-paths');

// Match each reader's byte limit, including UTF-8 and the trailing newline.
// Near the limit keep the complete JSON without optional indentation.
function encodePaperRecord(value, maxBytes) {
  const pretty = JSON.stringify(value, null, 2) + '\n';
  if (Buffer.byteLength(pretty) <= maxBytes) return pretty;
  const compact = JSON.stringify(value) + '\n';
  if (Buffer.byteLength(compact) > maxBytes) throw Error('模拟盘记录超过读取上限，拒绝写入');
  return compact;
}

// Use the same verified replacement and rollback as the combined account.
// Retain the original crash-injection boundary inside the temporary write.
function replacePaperRecord(file, text, faultInjector) {
  if (!faultInjector) return writePrivateSettings(file, text);
  const io = Object.create(fs);
  io.writeFileSync = (fd, data) => {
    const bytes = Buffer.from(data);
    const split = Math.floor(bytes.length / 2);
    fs.writeFileSync(fd, bytes.subarray(0, split));
    faultInjector('during-write');
    fs.writeFileSync(fd, bytes.subarray(split));
  };
  return writePrivateSettings(file, text, {io});
}

module.exports = {encodePaperRecord, replacePaperRecord};
