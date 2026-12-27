const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const s = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
test('private route is bound by the server and the public probe is absent',()=>{
 assert.match(s,/feishuSettings\.ownerRoute\(/);
 assert.doesNotMatch(s,/\/api\/feishu\/probe|function feishuSendOnce\(/);
});
test('OTP never uses public fallback', () => {
 const section=s.slice(s.indexOf('function pushVerifyCode('), s.indexOf('function pushVerifyCode(')+1450);
 assert.match(section, /feishuSecReady\(\)/);
 assert.match(section, /feishuSecurityQueue\(\)\.send/);
 const factory=s.slice(s.indexOf('function feishuSecurityQueue('),s.indexOf('function pushVerifyCode('));
 assert.match(factory, /channel:\(\)=>feishuChannel\('private'\)/);
 assert.match(factory, /transportScheduler:feishuTransportScheduler/);
 assert.match(factory, /send:\(id,secret,text\)=>feishuProbeSend\(id,secret,text\)/);
 assert.doesNotMatch(section, /feishuSend\(|pushAll\(/);
});
