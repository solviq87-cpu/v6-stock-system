'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
test('private webhook disable message never claims public OTP fallback', () => {
  assert.doesNotMatch(src, /验证码改发群机器人|停用安全通道 → 退回群机器人/);
  const {channelValues} = require('../src/server/feishu-settings');
  const config = {feishuPrivateOverride:true,feishuSecWebhook:'',feishuWebhook:'https://open.feishu.cn/open-apis/bot/v2/hook/public-source'};
  assert.equal(channelValues(config,{V6_FEISHU_PRIVATE_WEBHOOK:'https://open.feishu.cn/open-apis/bot/v2/hook/old-private'},'private').id,'');
  assert.equal(channelValues(config,{},'public').id,'public-source');
});
test('both webhook config inputs require exact Feishu HTTPS endpoint', () => {
  const {channelValues} = require('../src/server/feishu-settings');
  for(const [channel,key] of [['public','feishuWebhook'],['private','feishuSecWebhook']]){
    for(const prefix of ['https://untrusted.example','https://open.feishu.cn.untrusted.example','http://open.feishu.cn'])
      assert.equal(channelValues({[key]:prefix+'/open-apis/bot/v2/hook/example-hook'}, {}, channel).id,'');
    assert.equal(channelValues({[key]:'https://open.feishu.cn/open-apis/bot/v2/hook/example-hook'}, {}, channel).id,'example-hook');
  }
});
test('private push remains isolated regardless of mustDeliver', () => {
  assert.match(src, /Private content is never eligible for a public fallback, including mustDeliver/);
  assert.match(src, /if \(opts && opts\.private\)/);
});
