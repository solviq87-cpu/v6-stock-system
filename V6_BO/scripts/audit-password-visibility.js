'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const app=fs.readFileSync(path.join(root,'public/assets/app.js'),'utf8');
const statusStart=server.indexOf("if (p === '/api/lock/status')");
const statusEnd=server.indexOf("if (p === '/api/heartbeat')",statusStart);
assert.ok(statusStart>=0 && statusEnd>statusStart,'状态路由存在');
const status=server.slice(statusStart,statusEnd);
assert.equal(/\b(viewPwd|devPwd)\s*:/.test(status),false,'状态接口不得回显密码');
assert.equal(/_(view|dev)PwdHint\.pwd\s*=/.test(server),false,'不得缓存密码明文');
assert.equal(/const p = st\.(viewPwd|devPwd)/.test(app),false,'前端不得读取明文');
assert.equal(/安全起见不显示原密码/.test(app),true,'原控制器需要保留密码安全说明');
// The original controller above is retained for rollback. Audit both active
// entry points and their account controls independently of that old copy.
const retired=/\b(?:viewPwd|devPwd|hasViewPassword|viewPassword|viewIdleHours|feishuWebhook|feishuSecret|feishuSecWebhook|feishuSecSecret|V6_FEISHU_(?:PRIVATE|PUBLIC)_(?:WEBHOOK|SECRET))\b/i;
const retiredRoute=/\/api\/(?:feishu\/probe|lock\/pending-(?:approve|list|status))\b/;
function checkCurrent(source,name){
  // Avoid printing a matched source buffer, which could contain private data.
  assert.equal(retired.test(source),false,name+' 出现旧身份字段或通道凭据字段');
  assert.equal(retiredRoute.test(source),false,name+' 引用了已撤销的入口');
}
checkCurrent(status,'登录状态');
for(const file of ['index.html','tianshu.html','app.js','client.js','ui.js','operations.js','muse-live.js',
  'tianshu-session.mjs','home-session.mjs','access-receipts.mjs','device-timing.mjs']){
  checkCurrent(fs.readFileSync(path.join(root,'public/nova',file),'utf8'),file);
}
console.log('PASS 密码状态、原控制器及当前所有者入口检查');
