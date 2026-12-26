import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {projectLearningProgress} from '../public/nova/learning-readout.mjs';
import {validateFeishuDraft} from '../public/nova/push-log-readout.mjs';
const read=name=>readFileSync(new URL('../public/nova/'+name,import.meta.url),'utf8');
const research=read('research.js'),risk=read('risk-workbench-view.mjs'),shell=read('product-shell.css'),css=read('fayo.css'),kline=read('kline-learning-view.js');
test('learning counts preserve genuine zero and reject missing or invalid counts',()=>{
 const project=n=>projectLearningProgress({ok:true,status:{outcomeVersion:'calendar-final-ohlcv-v1',
  counts:{pending:n,total:n,live:n,matured:0,invalid:0,backtest:0,posthoc:0,void:0,malformed:0},
  operation:{state:'idle'},evidenceReview:{canTrade:false,independentlyVerifiedStrategyEffect:null}}});
 for(const v of [null,undefined,'0',-1,1.5,Infinity,NaN,Number.MAX_SAFE_INTEGER+1])
  assert.throws(()=>project(v),/学习计数与原始回执不一致/);
 assert.equal(project(0).counts.pending,0);assert.equal(project(9).counts.pending,9);
});
test('palette remains geometry-free and business status styling is preserved',()=>{
 const index=css.lastIndexOf('/* FAYO shared pink-purple interaction palette (desktop + phone).');assert.ok(index>0);
 assert.match(css.slice(0,index),/\[data-operations-view\] \.fy-status:not\(:empty\)\{display:block/);
 assert.doesNotMatch(css.slice(index),/display\s*:|font-size\s*:|(?:min-|max-)?(?:width|height)\s*:/);
});
test('invalid webhook keeps readable original browser contract and redacts input',()=>{
 const value='https://example.invalid/not-a-real-secret';const issue=validateFeishuDraft(value,'',false);
 assert.match(issue,/完整的飞书机器人 HTTPS 地址/);assert.ok(!issue.includes(value));
 assert.equal(validateFeishuDraft('https://open.feishu.cn/open-apis/bot/v2/hook/fixture-only','',false),null);
});
test('risk reading retains original evidence and restrictions without granting permission',()=>{
 for(const text of ['当日买入限制','冻结数量','可卖数量','原回执的限制，不是下单许可','规则清单尚未返回','账户修订','查看完整依据','原订单','成交事件'])assert.ok(risk.includes(text),text);
});
test('learning reading retains original controls, evidence and limits',()=>{
 for(const text of ['历史K线样本','人工交易样本','战法校验与回测','已有学习进度','/api/learn-status','无效证据不是预测错误','成熟记录数不等于独立成熟样本数','完整学习记录、验证依据与限制','导出已选对照','已采用设计不等于已通过实测'])assert.ok(research.includes(text),text);
 assert.match(kline,/历史观察和冻结样本外结果，不是逐日实时预测/);
});
test('desktop and narrow reading layouts share the same scoped containers',()=>{
 assert.match(shell,/\[data-learning-reading\]/);assert.match(shell,/repeat\(auto-fit,minmax\(min\(230px,100%\),1fr\)\)/);
 assert.match(shell,/@media\(max-width:620px\)\{\s*\.fayo-app\.fy-product-shell \.fy-main :is\(\[data-learning-reading\],\[data-model-reading\],\.fy-risk-action-reading\)/);
 assert.match(shell,/min-height:44px/);
});
