// 423条自查整改回归：四态清单独立核对/绑定证据/研究动作编号/预览统一请求层
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {FOUR_STATE,FOUR_STATE_ITEMS,BINDING_EVIDENCE,reportView} from '../public/nova/muse-wiring-batch16.mjs';
import {RESEARCH_ACTION_IDS,researchActionGuard} from '../public/nova/muse-wiring-batch13.mjs';
import {writeCardActions} from '../public/nova/muse-wiring-write.mjs';
test('四态由423逐项清单计算并与凭据文档独立核对',()=>{
 assert.equal(FOUR_STATE_ITEMS.length,423);
 assert.equal(new Set(FOUR_STATE_ITEMS.map(x=>x.id)).size,423);
 const r=reportView(FOUR_STATE_ITEMS);
 assert.equal(r.total,423);assert.equal(r.remaining,117);assert.equal(r.counts.unknown,0);
 for(const s of FOUR_STATE)assert.equal(s.count,r.counts[s.state],s.state);
 const doc=fs.readFileSync(new URL('../../docs/validation/fayo-frontend-wiring-batch16-20261218.md',import.meta.url),'utf8');
 const mp={'已完成视图层':'done-view','待验证':'pending-verify','待后台':'pending-backend','未开发':'not-developed'};
 const docItems=[...doc.matchAll(/^- \[(已完成视图层|待验证|待后台|未开发)\] (\S+)/gm)]
   .map(m=>({id:m[2],state:mp[m[1]]}));
 assert.equal(docItems.length,423);
 const byId=new Map(FOUR_STATE_ITEMS.map(x=>[x.id,x.state]));
 for(const d of docItems)assert.equal(byId.get(d.id),d.state,d.id);
});
test('绑定证据覆盖无字面编号',()=>{for(const id of ['FN003','FN009','FN085','EV07','EV13','POOL01','POOL19','POOL22'])assert.ok(BINDING_EVIDENCE[id],id);
 assert.equal(Object.keys(BINDING_EVIDENCE).length,41);});
test('FN078/086/087研究动作守卫',()=>{assert.equal(RESEARCH_ACTION_IDS.FN086.route,'/api/research/public-context');
 assert.equal(RESEARCH_ACTION_IDS.FN087.route,'/api/research/linked-intelligence');
 assert.equal(researchActionGuard('capture','view').allowed,false);
 assert.equal(researchActionGuard('capture','edit').auto,false);});
test('雷达写动作归C38',()=>{assert.equal(writeCardActions('C38')[0].route,'/api/opportunity-radar/receiver');});
test('预览全部查询走layer.api+permissionFor且无死代码',()=>{
 const html=fs.readFileSync(new URL('../public/nova/muse-wiring-preview.html',import.meta.url),'utf8');
 assert.ok(!/client\.(get|post|request|api)\(/.test(html),'预览不得直连 client.api');
 assert.ok(html.includes('layer.api(route'));
 assert.ok(html.includes('permissionFor(role,method,route)'));
 assert.ok(html.includes('EDITB.has(route)'),'bboard EDITB 须真用');
 assert.ok(!html.includes('window.__b'),'bbindall 死代码须删除');
 assert.ok(html.includes('bindingDispatchSummary({})'));
 assert.ok(html.includes('12类通用判定覆盖329编号未逐条验收'));
 assert.ok(html.includes("f.route==='/api/opportunity-radar/receiver'"));
 assert.ok(html.includes("f.route==='/api/research/deep/capital-policy'"));
 assert.ok(html.includes('devicesView')&&html.includes('configView')&&html.includes('uiStateView'));
 assert.ok(html.includes('reportView(FOUR_STATE_ITEMS)'));
 assert.ok(!html.includes('FOUR_STATE.flatMap'),'四态不得循环自证');
});
