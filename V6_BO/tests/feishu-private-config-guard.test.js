'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {channelValues}=require('../src/server/feishu-settings');
const read=value=>channelValues({},{V6_FEISHU_PRIVATE_WEBHOOK:value},'private').id;
test('only the exact private Feishu endpoint is recognized without whitespace or redirects',()=>{
 const path='/open-apis/bot/v2/hook/'+'synthetic-recipient';
 const valid='https://open.feishu.cn'+path;
 assert.equal(read(valid),'synthetic-recipient');
 for(const value of [' '+valid,valid+'\n',valid+'?extra',valid+'#extra','https://untrusted.example'+path,
   'https://open.feishu.cn.untrusted.example'+path,'http://open.feishu.cn'+path,'https://owner@open.feishu.cn'+path])
   assert.equal(read(value),'');
});
test('old public channel cannot be enabled or used for a private delivery',()=>{
 const env={V6_FEISHU_PUBLIC_WEBHOOK:'unused'};
 assert.throws(()=>channelValues({},env,'public'));
 assert.equal(channelValues({},env,'private').id,'');
});
