import test from 'node:test';
import assert from 'node:assert/strict';
import {projectPushContent,pushReadingGroup,validateFeishuDraft,channelReadout} from '../public/nova/push-log-readout.mjs';
test('separate original message sections, internal and unknown history; never infer delivery from text',()=>{
 const row={title:'绯曜 FAYO · 持仓与账户风险',text:'绯曜 FAYO · 持仓与账户风险\n\n结论：原结论\n\n依据：原依据\n\n条件：原条件\n\n风险：原风险',codes:['600001','600001','invalid']};
 const before=JSON.stringify(row),r=projectPushContent(row);
 assert.equal(r.group,'holding-risk');assert.equal(r.summary,'原结论');assert.equal(r.basis,'原依据');assert.equal(r.risk,'原风险');assert.deepEqual(r.codes,['600001']);assert.equal(JSON.stringify(row),before);
 assert.equal(pushReadingGroup({title:'稳赚涨停'}),'history');
 assert.equal(pushReadingGroup({status:'🧠 学习完成',deliveryStatus:'unknown'}),'internal');
 assert.equal(pushReadingGroup({title:'绯曜 FAYO · 市场 · 收盘复盘'}),'daily');
});
test('validate Feishu draft before authorization, allow original blank and never expose credential text',()=>{
 assert.equal(validateFeishuDraft('','',true),null);assert.ok(validateFeishuDraft('','',false));
 assert.equal(validateFeishuDraft('https://open.feishu.cn/open-apis/bot/v2/hook/fixture-only','',false),null);
 assert.ok(validateFeishuDraft('https://example.invalid/fixture-only','',false));assert.ok(validateFeishuDraft('','a'.repeat(513),true));
 assert.ok(!validateFeishuDraft('invalid-credential-value','',false).includes('invalid-credential-value'));
});
test('configuration is separate from a receiving-device receipt',()=>{
 const result=channelReadout({status:'ready',settings:{ok:true,revision:1,private:{configured:true}}},null,'private',false,[]);
 assert.equal(result.status,'configured');assert.equal(result.lastDeviceReceiptAt,null);assert.equal(result.connection,'尚未验证当前连接');
});
