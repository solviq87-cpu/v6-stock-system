// 423条第一轮自查整改回归：真实client契约/四态/绑定证据/研究动作编号
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {FOUR_STATE,BINDING_EVIDENCE,reportView} from '../public/nova/muse-wiring-batch16.mjs';
import {RESEARCH_ACTION_IDS,researchActionGuard} from '../public/nova/muse-wiring-batch13.mjs';
import {writeCardActions} from '../public/nova/muse-wiring-write.mjs';
test('四态合计423',()=>{assert.equal(FOUR_STATE.reduce((a,s)=>a+s.count,0),423);
 const r=reportView(FOUR_STATE.flatMap(s=>Array.from({length:s.count},()=>({module:'423',state:s.state}))));
 assert.equal(r.total,423);assert.equal(r.remaining,117);});
test('绑定证据覆盖无字面编号',()=>{for(const id of ['FN003','FN009','FN085','EV07','EV13','POOL01','POOL19','POOL22'])assert.ok(BINDING_EVIDENCE[id],id);
 assert.equal(Object.keys(BINDING_EVIDENCE).length,41);});
test('FN078/086/087研究动作守卫',()=>{assert.equal(RESEARCH_ACTION_IDS.FN086.route,'/api/research/public-context');
 assert.equal(RESEARCH_ACTION_IDS.FN087.route,'/api/research/linked-intelligence');
 assert.equal(researchActionGuard('capture','view').allowed,false);
 assert.equal(researchActionGuard('capture','edit').auto,false);});
test('雷达写动作归C38',()=>{assert.equal(writeCardActions('C38')[0].route,'/api/opportunity-radar/receiver');});
test('预览无不存在的client方法且b14按route过滤',()=>{
 const html=fs.readFileSync(new URL('../public/nova/muse-wiring-preview.html',import.meta.url),'utf8');
 assert.ok(!/client\.(get|post|request)\(/.test(html));
 assert.ok(html.includes("f.route==='/api/opportunity-radar/receiver'"));
 assert.ok(html.includes("f.route==='/api/research/deep/capital-policy'"));
 assert.ok(html.includes('devicesView')&&html.includes('configView')&&html.includes('uiStateView'));
 assert.ok(html.includes('reportView(FOUR_STATE'));});
