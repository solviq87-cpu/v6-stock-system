'use strict';
// 凤凰 UI 线批次C：GET-only 联调页死按钮只读禁用 + handoff。
// 纯判定函数从 muse-live.js 原样抽取，改坏映射即在此失败；
// research-extensions.js 侧核对优先级括号与只读禁用落点。
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const live=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
const html=fs.readFileSync(require.resolve('../public/nova/muse-live.html'),'utf8');
const candidate=fs.readFileSync(require.resolve('../public/nova/muse-candidate.html'),'utf8');
const ext=fs.readFileSync(require.resolve('../public/nova/research-extensions.js'),'utf8');

const pure=live.match(/\/\* phoenix-live-pure:start \*\/([\s\S]*?)\/\* phoenix-live-pure:end \*\//);
assert.ok(pure,'muse-live.js must keep the phoenix-live pure guard block');
const phoenixReadOnlyAction=new Function(pure[1]+';return phoenixReadOnlyAction;')();

test('write actions are disabled per card on the GET-only page',()=>{
  const dead=[
    ['C31','内存形态扫描'],['C31','磁盘形态扫描'],['C31','内存账本实验'],['C31','磁盘账本实验'],
    ['C31','保存指定历史到磁盘'],['C31','明确更新历史K线'],['C31','启动历史评分检验'],
    ['C21','计算公开因子'],
    ['C23','处理已到期证据'],['C23','核对本地模型摘要'],['C23','保存双端布局'],
    ['C26','读取冻结目录'],['C26','分析所选冻结板块'],['C26','加入关系实验'],['C26','移除 industry|BK0001'],
    ['C17','板块重算'],['C17','全球重算'],
    ['C10','创建当日模拟条件单'],['C10','撤销此条件单'],['C10','核对并确认模拟买入'],
    ['C07','保存'],['C07','确认保存'],['C07','发送测试消息'],
    ['C25','保存'],['C25','确认保存'],['C25','发送通道自检'],
    ['C09','立即巡检'],['C09','保存边界'],
    // 批次J：C08 资产簿 / C24 档案 / C35 发布 / C39 订阅 / C28 边界 / C38 价格观察 / C34 源码
    ['C08','记录持仓'],['C08','加入资产簿'],['C08','保存调整'],['C08','锁定一笔仓位'],['C08','确认锁仓'],
    ['C08','移除所选'],['C08','清空资产簿'],['C08','编辑'],['C08','暂停提醒'],['C08','恢复提醒'],
    ['C08','锁定仓位'],['C08','解除锁定'],['C08','移除'],['C08','立即巡检'],['C08','保存边界'],
    ['C08','保存计划参数'],['C08','静音该持仓提醒'],['C08','设置锁仓偏好'],['C08','确认执行'],
    ['C24','比较已存股票'],['C24','保存偏好'],['C24','恢复所选历史版本'],['C24','保存当前筛选为模板'],
    ['C24','恢复模板历史'],['C24','封存这份预测'],['C24','撤回此知识版本'],['C24','登记所选知识来源'],
    ['C35','发布所选请求'],['C35','更新所选处理阶段'],['C35','确认执行'],
    ['C39','保存'],['C39','确认保存'],
    ['C28','预览风险配置'],['C28','确认执行'],
    ['C38','保存观察条件'],['C38','移除条件'],
    ['C34','读取文件'],['C34','下载已读取文件'],['C34','下载源代码汇总'],['C34','预览保存'],
    // 批次L：真实标签（operations.js / research.js / evolution-view.js 原文）
    ['C10','预览本金调整'],['C10','重新开始账户'],['C10','改本金并清空记录'],
    ['C10','核对并修复仓位'],['C10','归档多余流水'],['C10','确认执行'],
    ['C21','对照四套规则'],['C21','采集并检验所选股票'],['C21','检验导入证据'],
    ['C29','对照四套规则'],['C29','采集并检验所选股票'],['C29','检验导入证据'],['C29','计算公开因子'],
    ['C23','运行因果与稳定性检查'],
    ['C23','对照四套规则'],['C23','运行完整实验'],['C23','恢复账本'],
    ['C31','运行完整实验'],['C31','仅扫描形态与条件'],['C31','仅重建研究账本'],
    ['C31','原策略历史对照'],['C31','原策略同条件回放'],['C31','多期限原回测'],
    ['C31','恢复账本'],['C31','追加历史至模拟账本']
  ];
  for(const [id,label] of dead)
    assert.equal(phoenixReadOnlyAction(id,label),label,`${id} ${label} must be read-only disabled`);
});

test('read actions stay enabled (no false disabling of GET reads)',()=>{
  const alive=[
    ['C31','读取已保存结果'],['C31','停止等待结果'],
    ['C21','读取代理状态'],['C21','读取当前因子依据'],
    ['C23','读取学习进度'],['C23','读取融合学习校验'],['C23','检查当前运行条件'],['C23','恢复已保存布局'],
    ['C26','读取数据能力'],
    ['C10','刷新条件单'],
    ['C07','查看投递记录'],['C25','重新核对配置'],
    ['C09','刷新本卡（只读）'],['C09','读取交叉风险证据'],
    ['C29','载入规则目录'],['C37','每日市场复盘与下一交易日观察'],
    // 批次J：读取/导出/本地草稿动作不得误禁
    ['C08','刷新'],['C08','重新读取资产簿'],['C08','清除全部选择'],['C08','查看已保存计划'],
    ['C24','读取研究档案'],['C24','导出当前证据'],['C24','应用模板到筛选'],['C24','撤销模板应用'],
    ['C24','保留草稿并重基'],['C24','载入服务端偏好'],['C24','导出固定输入与空模板'],['C24','封存证据'],
    ['C35','重新读取'],
    ['C39','查询已保存历史'],['C39','同步最新版本并保留草稿'],
    ['C28','读取账户'],['C28','读取拒单审计'],
    ['C38','核对接收配置与关注代码'],['C38','重新读取条件'],
    // 批次L：同卡只读读取不得误伤
    ['C21','当前标的规则结果'],['C21','核对收盘规则'],['C29','当前标的规则结果'],
    ['C23','刷新证据'],['C23','恢复已保存布局'],['C23','导出私有报告'],
    ['C31','查看本期历史数据'],['C31','读取数据能力'],
    ['C10','刷新条件单'],['C09','刷新本卡（只读）']
  ];
  for(const [id,label] of alive)
    assert.equal(phoenixReadOnlyAction(id,label),null,`${id} ${label} must stay enabled`);
  assert.equal(phoenixReadOnlyAction('C99','保存'),null);
  assert.equal(phoenixReadOnlyAction('C07',null),null);
});

test('guard is wired into mountPanel with handoff and sensitive-form lock',()=>{
  assert.match(live,/applyPhoenixReadOnlyGuard\(host,id,signal\)/);
  assert.match(live,/data-phoenix-handoff/);
  assert.match(live,/前往编辑工作区/);
  assert.match(live,/data-phoenix-sensitive-form/);
  assert.match(live,/MutationObserver/);
  // C32 挂既有 learning-runtime + capabilities（既有接口，不新增）
  assert.match(live,/\/api\/research\/learning-runtime/);
  assert.match(live,/\/api\/research\/capabilities/);
  assert.match(live,/上次成功预检/);
  // C23 默认落学习进度、C21/C29 焦点区分、C37 只读提示
  assert.match(live,/已有学习进度/);
  assert.match(live,/因子与研究代理/);
  assert.match(live,/战法实验台/);
  assert.match(live,/C37:'本页为只读联调/);
  // C09 刷新与时点
  assert.match(live,/刷新本卡（只读）/);
  assert.match(live,/本卡读取时点/);
});

test('batch J wiring: form locks, C34 auth, C33 source, C05 unmatched, input font',()=>{
  // 写表单整表只读（C28 边界 / C38 价格观察 / C39 订阅）+ 提交拦截
  assert.match(live,/data-phoenix-readonly-form/);
  assert.match(live,/统一新增仓位边界'\)lockForm/);
  assert.match(live,/自定义价格观察/);
  assert.match(live,/助理订阅设置'\)lockForm/);
  // C38 走 receiverStatus 提前返回，守卫须在该路径挂载
  assert.match(live,/const pending=receiverStatus\(host,ctx\);\s*applyPhoenixReadOnlyGuard\(host,id,signal\);/);
  // C34 ctx 补 auth（role+editableFiles），只显授权计数+handoff
  assert.match(live,/ctx\.auth=\{role:'edit',editableFiles:status\.editableFiles\}/);
  assert.match(live,/data-phoenix-auth-count|dataset\.phoenixAuthCount/);
  assert.match(live,/C34:'本页为只读联调：仅显示受控源码授权清单/);
  // C33 改读既有 lock/status.installedSource，弃不存在的 acceptance 路由，长期采样标后端阻塞
  assert.match(live,/status\.installedSource/);
  assert.doesNotMatch(live,/research\/deep\/acceptance/);
  assert.match(live,/长期采样','暂无长期采样记录/);
  // C05 有卡片命中时股票未匹配提示仍显示（优先级括号）
  assert.match(live,/box\.innerHTML=cards\+\(items\.length\?/);
  assert.match(live,/当前行情名册未匹配/);
  // muse-live.html 输入基础字号 ≥16px（防 iOS 聚焦缩放）
  assert.match(html,/input,select,textarea\{font-size:16px\}/);
  assert.match(html,/textarea\{[^}]*font-size:16px/);
  assert.doesNotMatch(html,/textarea\{[^}]*font-size:13px/);
});

test('research-extensions precedence and read-only locks',()=>{
  // 486 运算符优先级：desk/evidence 都须非只读且可编辑
  assert.match(ext,/\(route\.sub==='desk'\|\|route\.sub==='evidence'\)&&!ctx\.readOnlyPreview&&ctx\.canEdit/);
  assert.doesNotMatch(ext,/route\.sub==='desk'\|\|route\.sub==='evidence'&&/);
  // sectorRelations / nativeReplay / legacyBacktest 只读禁用
  assert.match(ext,/冻结板块目录与关系分析已禁用/);
  assert.match(ext,/逐日回放为 POST/);
  assert.match(ext,/start\.disabled=!editor\(ctx\)\|\|ctx\.readOnlyPreview===true/);
  // C09 partialErrors 主视图 + 读取时点
  assert.match(ext,/partialErrors/);
  assert.match(ext,/部分子接口未接通/);
  assert.match(ext,/本页读取完成/);
});

test('batch L wiring: write-form inputs locked, read inputs kept, candidate parity',()=>{
  // C09 阈值 / C10 本金整表只读（按真实表单标题定位）
  assert.match(live,/form\.querySelector\('h3'\)\?\.textContent\.trim\(\)==='风险边界'\)lockForm\(form\)/);
  assert.match(live,/form\.querySelector\('h3'\)\?\.textContent\.trim\(\)==='账户维护'\)lockForm\(form\)/);
  // C21/C29/C31/C23 导入证据文件/粘贴框禁用，代码文本读取输入不在禁用选择器内
  assert.match(live,/startsWith\('补充自己的历史资料'\)/);
  assert.match(live,/querySelectorAll\('input\[type="file"\],textarea'\)/);
  // 研究写输入按真实字段标签禁用
  for(const label of ['纳入研究','研究权重','验证公开规则','加入联动规则','加入质量规则',
    '股票代码（逗号分隔）','研究账户ID','本次最多处理','磁盘账本按共同交易日回测'])
    assert.ok(live.includes("'"+label+"'"),`lockFields must cover ${label}`);
  assert.match(live,/input\[aria-label\$="阈值"\]/);
  assert.match(live,/==='我的布局与筛选模板'/);
  // 只读读取输入标签不得出现在禁用清单
  for(const label of ['研究股票','收盘复核日期','档案证券代码（导入文件优先）','研究证券','候选搜索'])
    assert.ok(!live.includes("lockFields(['"+label),`${label} is a read input`);
  // muse-candidate.html 与 muse-live.html input 字号两行 parity
  for(const page of [html,candidate]){
    assert.match(page,/input,select,textarea\{font-size:16px\}/);
    assert.match(page,/textarea\{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:16px;resize:vertical\}/);
    assert.doesNotMatch(page,/textarea\{[^}]*font-size:13px/);
  }
  // formal-entry parity：除入口注释/标题/h1/sub 外两页逐字节一致，防双份漂移
  const normalize=page=>page
    .replace(/<!-- 正式入口[\s\S]*?-->\n/,'')
    .replace(/<title>.*<\/title>/,'<title/>')
    .replace(/<h1>.*<\/h1>/,'<h1/>')
    .replace(/<p class="sub">.*<\/p>/,'<p class="sub"/>');
  assert.equal(normalize(candidate),normalize(html));
});
