const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const s = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
test('private/public webhook environment overrides are wired', () => {
 const {channelValues} = require('../src/server/feishu-settings');
 const base='https://open.feishu.cn/open-apis/bot/v2/hook/';
 const env={V6_FEISHU_PUBLIC_WEBHOOK:base+'public-fixture',V6_FEISHU_PRIVATE_WEBHOOK:base+'private-fixture',V6_FEISHU_PRIVATE_SECRET:'private-key'};
 assert.equal(channelValues({},env,'public').id,'public-fixture');
 assert.deepEqual(channelValues({},env,'private'),{webhook:env.V6_FEISHU_PRIVATE_WEBHOOK,id:'private-fixture',secret:'private-key',revision:0});
 assert.match(s,/feishuSettings\.channelValues\(S\.config \|\| \{\}, process\.env, channel\)/);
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
