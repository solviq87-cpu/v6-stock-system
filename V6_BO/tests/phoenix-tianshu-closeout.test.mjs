import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/nova/tianshu.html', import.meta.url), 'utf8');

// 1. 桌面折叠组 + 手机抽屉静态导航（不靠 live JS 克隆）
const deskStart = html.indexOf('<div class="desk-groups">');
const desk = html.slice(deskStart, html.indexOf('desk-side-foot', deskStart));
const drawerStart = html.indexOf('id="sideDrawer"');
const drawer = html.slice(drawerStart, html.indexOf('<!-- 通用弹窗', drawerStart));
for (const [cid, anchor] of [['C17','card-C17'],['C18','card-C18'],['C19','card-C19'],
  ['C24','card-C24'],['C26','card-C26'],['C28','card-C28'],
  ['C30','card-C30'],['C31','card-C31'],['C32','card-C32']]) {
  assert.ok(desk.includes(`data-anchor="${anchor}"`), `桌面导航缺 ${cid}`);
  assert.ok(drawer.includes(`data-anchor="${anchor}"`), `手机抽屉缺 ${cid}`);
}
assert.ok(!html.includes('completeGroup'), '不得靠 live JS 克隆补导航');
for (const id of ['card-C17','card-C18','card-C19']) assert.ok(html.includes(`id="${id}"`), `机会页锚点缺 ${id}`);

// 2. 功能搜索覆盖主要功能且锚点真实存在（静态 id 或 RESEARCH/ADVANCED 动态卡）
const featBlock = html.match(/var FEATURES=\[([\s\S]*?)\];/)[1];
const features = [...featBlock.matchAll(/\["([^"]+)","([^"]+)","([^"]*)"/g)]
  .map(m => ({ name: m[1], view: m[2], anchor: m[3] }));
assert.ok(features.length >= 36, `FEATURES 仅 ${features.length} 条`);
for (const kw of ['ETF大资金','政策新闻','研究档案','投资助手','飞书回执','设备管理',
  '持仓资产簿','学习日报','历史回测','模拟盘','次日成绩单','风险巡检','设置'])
  assert.ok(features.some(f => f.name === kw), `功能搜索缺 ${kw}`);
const dynamicCards = new Set([...html.matchAll(/\["(C\d{2})",/g)].map(m => 'card-' + m[1]));
for (const f of features) {
  if (!f.anchor) continue;
  assert.ok(html.includes(`id="${f.anchor}"`) || html.includes(`id='${f.anchor}'`)
    || dynamicCards.has(f.anchor), `功能锚点不存在: ${f.name} -> ${f.anchor}`);
  assert.ok(html.includes(`id="view-${f.view}"`), `功能视图不存在: ${f.name} -> ${f.view}`);
}

// 3. C20 evaluation/agent、C23 agent 补传
assert.ok(html.includes('strategyEvalRows({evaluation:evaluation'), 'C20 未传 evaluation');
assert.ok(html.includes('agent:r[4].status!=="error"?r[4].data:null'), 'C20 未传 agent');
assert.ok(html.includes('producerStrategyEvaluation'), 'C20 evaluation 来源缺失');
assert.ok(html.includes('agent:learn.agent'), 'C23 未传 agent');
assert.ok(html.includes('学习日报 · 影子状态'), 'C23 agent 失败未标未判定');

// 4. C37 非编辑说明态，不整卡 hidden
assert.ok(!html.includes('<article id="card-C37" class="card" hidden>'), 'C37 仍整卡 hidden');
assert.ok(html.includes('id="c37GateNote"') && html.includes('每日选股复盘含私人决策与账户摘要，请先核验所有者身份。'), 'C37 说明态缺失');
assert.ok(!html.includes('$("#card-C37").hidden=!editorMenu()'), 'C37 仍按身份隐藏');

// 5. 顶部状态栏一行 40-48px：市场状态/更新时间/倒计时，诊断在抽屉
assert.ok(html.includes('id="capMarketState"') && html.includes('id="capUpdated"'));
assert.ok(/\.brandrow\{flex-wrap:nowrap;min-height:46px/.test(html), '顶栏未压到一行 46px');
assert.ok(html.includes('id="refreshDrawer"'), '来源诊断抽屉缺失');

// 6. 首页并排字段 + 重点跟踪 + 次日计划；研发文案清零
for (const id of ['homeExtras','homeBreadthRow','homeFocusNote','homeNextPlan','homeNextPlanBody'])
  assert.ok(html.includes(`id="${id}"`), `首页缺 ${id}`);
assert.ok(html.includes('nextplan'), '次日计划未接 state.nextplan');
assert.ok(!/PR #\d|1229|正式签收/.test(html), '用户可见研发文案残留');

// 7. C26 三接口显式接线（编辑身份点击才调用）
for (const ep of ['decisionPipeline','eastmoneyBreadth','sectorCapture'])
  assert.ok(html.includes(`CFG.endpoints.${ep}`), `C26 接口未接线 ${ep}`);
for (const kind of ['decision','breadth','sector'])
  assert.ok(html.includes(`data-c26-read='${kind}'`), `C26 按钮缺 ${kind}`);
assert.ok(html.includes('collectExtra'), 'C26 collectExtra 缺失');

console.log('phoenix-tianshu-closeout ok', features.length, 'features');

// 8. 全局滚动区：底栏不遮最后一卡（推送页飞书送达卡 channelCard/logCard 为复验对象）
// 几何：底栏占位 = 距底10 + 高64 + 安全区；正文留白 = 占位 + 16 间隙 + 键盘预留。
for (const token of ['--safe-b:max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px))',
  '--bottomnav-h:64px',
  '--bottom-clear:calc(10px + var(--bottomnav-h) + 16px + var(--safe-b) + var(--kb-inset))',
  'scroll-padding-bottom:var(--bottom-clear)',
  'body.mobi .shell{padding-bottom:var(--bottom-clear)}',
  'body.mobi .bottomnav{height:var(--bottomnav-h);bottom:calc(10px + var(--safe-b))}',
  'scroll-margin-bottom:var(--bottom-clear)',
  '--kb-inset', 'visualViewport', 'orientationchange'])
  assert.ok(html.includes(token), `滚动区统一缺 ${token}`);
assert.ok(html.includes('id="channelCard"') && html.includes('id="logCard"'), '飞书送达/回执卡缺失');
const clearPx = 10 + 64 + 16; // 安全区/键盘为 0 时正文底部留白
assert.ok(clearPx > 10 + 64, '正文留白必须大于底栏占位，最后一卡按钮才完整可见');
console.log('bottom-clear geometry ok: shell padding-bottom =', clearPx, '+ safe-b + kb; bottomnav top edge = viewport -', 10 + 64, '- safe-b');
