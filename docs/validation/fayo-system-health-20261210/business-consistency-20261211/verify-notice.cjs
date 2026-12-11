'use strict';
// Execute only original formatting functions; never load/start server or transport.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../../../..'),server=fs.readFileSync(path.join(root,'V6_BO/server.js'),'utf8');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function grab(start){const a=server.indexOf(start),b=server.indexOf('\n}\n',a);assert.ok(a>=0&&b>a);return server.slice(a,b+3);}
const functions=['function fuseLine(x) {','function buildYiErMessage(items) {'].map(grab).join('\n');
// Clock and empirical inputs are irrelevant formatting context, explicitly isolated.
// Only the funds line is inspected, not recommendation eligibility or complete message counts.
const api=new Function('S','todayStr','empTable','HIT_THR','probabilityContract',functions+';return {buildYiErMessage};')(
 {ztPool:[]},()=> '20261211',()=>({}),3,require(path.join(root,'V6_BO/src/core/probability-contract')));
const captured=JSON.parse(fs.readFileSync(path.join(__dirname,'observations.json')));
const original=captured.records.find(r=>r.source==='strategy_cards.json'&&r.path==='$.yierList[0]');assert.ok(original);
const rows=[{kind:'captured-real-scalar-projection',row:original.row},
 {kind:'synthetic-control-null-only',row:{...original.row,mainInflow:null}},
 {kind:'synthetic-control-absent-only',row:Object.fromEntries(Object.entries(original.row).filter(([k])=>k!=='mainInflow'))}];
const results=rows.map(({kind,row})=>{const message=api.buildYiErMessage([row]);return {kind,mainInflow:row.mainInflow??null,explicitlyPresent:Object.hasOwn(row,'mainInflow'),fundsLine:message.split('\n').find(r=>r.includes('主力净流入'))};});
assert.ok(results.every(r=>r.fundsLine.includes('主力净流入 0万')),'record actual original behavior; do not change source to pass');
const report={scope:'original-formatter-isolated-funds-line-only',serverSha256:hash(server),originalCode:original.row.code,originalRowSha256:original.originalRowSha256,
 results,notificationSent:false,productionMessageOrDeliveryCertified:false,
 conclusion:'原formatter将缺失/null同实际零都显示0万；真实捕获行没有资金来源/时间，不能认证其0为合法资金观测。只证明格式层行为和原producer缺失补0路径，不证明该消息实际发送或原上游资金必然缺失。修复交原C通知/资金owner，不在本验证改策略或生产。'};
fs.writeFileSync(path.join(__dirname,'notice-consumption.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
