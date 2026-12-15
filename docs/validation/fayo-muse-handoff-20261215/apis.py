#!/usr/bin/env python3
"""Rebuild V6_BO endpoint inventory from an existing local Git checkout. No application execution or HTTP calls."""
import json, re, hashlib, subprocess, argparse
from pathlib import Path
parser=argparse.ArgumentParser()
parser.add_argument('repo', type=Path, help='v6-stock-system checkout')
parser.add_argument('out', type=Path, help='directory outside checkout for API.md and API.json')
parser.add_argument('--backend',default='3dea8e24a226b399869d637d1e4354f1d66476e8')
args=parser.parse_args()
def git(*cmd):
    return subprocess.check_output(['git','-C',str(args.repo),*cmd])
def at(sha,path):
    return git('show',sha+':V6_BO/'+path)
def digest(data): return hashlib.sha256(data).hexdigest()
ui='307e20869d2543eb124ac34bd2fd1348731975c0'
backend=git('rev-parse','--verify',args.backend+'^{commit}').decode().strip()
source=at(backend,'server.js')
page=at(ui,'public/nova/tianshu.html')
original=json.loads(at(backend,'docs/FAYO_FUNCTION_MIGRATION_20261115.json'))['capabilities']
assert len(original)==len({c['id'] for c in original})==117

ACORN=r"""'use strict';
const acorn = require('internal/deps/acorn/acorn/dist/acorn');
const walk = require('internal/deps/acorn/acorn-walk/dist/walk');
const fs=require('fs'),src=fs.readFileSync(0,'utf8');
const tree=acorn.parse(src,{ecmaVersion:'latest',sourceType:'script',locations:true});
const snip=x=>src.slice(x.start,x.end);
const fn=tree.body.find(x=>x.type==='FunctionDeclaration'&&x.id.name==='handle');
let result=[],strings=new Set(), keyName=k=>k?.value||k?.name;
function paths(root){
 let set=new Set();
 walk.simple(root,{Literal(node){if(typeof node.value==='string'&&node.value.startsWith('/api/'))set.add(node.value)}});
 return [...set];
}
function fields(expr){
 if(!expr)return [];
 if(expr.type==='ObjectExpression')return expr.properties.flatMap(k=>k.type==='SpreadElement'?fields(k.argument):k.computed?[]:[keyName(k.key)]).filter(Boolean);
 if(expr.type==='ConditionalExpression')return [...fields(expr.consequent),...fields(expr.alternate)];
 if(expr.type==='CallExpression'&&snip(expr.callee)==='Object.assign')return expr.arguments.flatMap(fields);
 return [];
}
for(const item of fn.body.body){
 if(item.type!=='IfStatement')continue;
 const list=paths(item.test).filter(p=>!p.endsWith('/'));
 if(!list.length||item.consequent.type!=='BlockStatement'&&!snip(item.test).includes('backtest/result'))continue;
 const h=snip(item.test), body=snip(item.consequent);
 if(list.includes('/api/source')&&list.includes('/api/config'))continue;
 const inputs=new Set(),outputs=new Set(),queries=new Set(),actions=new Set(),modules=new Set(),producers=new Set(),verbs=new Set();
 const bodyNames=new Set(['b','input','c','payload']);
 walk.simple(item.consequent,{VariableDeclarator(x){if(x.init&&/JSON\.parse\(body/.test(snip(x.init))&&x.id.name)bodyNames.add(x.id.name)}});
 walk.simple(item,{
  CallExpression(n) {
   const c=snip(n.callee),[a,b]=n.arguments;
   if(c==='require'&&a?.value?.startsWith('./'))modules.add(a.value.slice(2));
   if(c.endsWith('searchParams.get')||c.endsWith('searchParams.has')){if(a?.value)queries.add(a.value)}
   if(c==='Object.hasOwn'&&bodyNames.has(a?.name)&&b?.value)inputs.add(b.value);
   if(c==='json'||c==='reply'||c==='send'||c==='fin'){
    const arg=c==='fin'||!b?a:b;
    fields(arg).forEach(k=>outputs.add(k));
    if(arg?.type==='CallExpression'&&/^[\w.]+$/.test(snip(arg.callee)))producers.add(snip(arg.callee));
   }
  },
  MemberExpression(n) {
   if(bodyNames.has(n.object.name)&&!n.computed)inputs.add(keyName(n.property));
  },
  BinaryExpression(n) {
   if(/^(?:act|action|[bc]\.action|input\.action)$/.test(snip(n.left))&&typeof n.right.value==='string')actions.add(n.right.value);
  },
  Literal(n){if(['GET','POST','PATCH','PUT','DELETE'].includes(n.value))verbs.add(n.value)}
 });
 const local=body.match(/isLocalReq\(/g),editor=body.match(/(?:requireEditor|isEditorReq|roleOf|sessionHeaderToken|isTrustedFeishuEditor)\(/g);
 result.push({list,start:item.loc.start.line,end:item.loc.end.line,verbs:[...verbs],editor:!!editor,local:!!local,inputs:[...inputs],outputs:[...outputs],queries:[...queries],actions:[...actions],modules:[...modules],producers:[...producers]});
}
const projections={};
for (const [name,route] of [['buildDashboardState','state'],['buildMobileDigest','mobile-digest']]) {
 const producer=tree.body.find(n=>n.type==='FunctionDeclaration'&&n.id.name===name);
 const stmt=producer.body.body.find(n=>n.type==='ReturnStatement'&&n.argument.type==='ObjectExpression');
 projections[route]=fields(stmt.argument);
}
console.log(JSON.stringify({routes:result,literals:paths(fn),projections}));
"""
SPEC="""records GP E 云档案CAS
records/receipts/{requestId} G E 云档案回执
client-error P A 前端异常上报
diag G V 数据源诊断与投递存档状态
test-push P E 私密飞书实发自检
settings/feishu GP T 通道设置、验证及私密候选确认
feishu/probe P E 公共飞书探测
push-note P E 手动推送
release/sync-box P S 发布请求同步
release/requests G E 发布请求读取
release/update P E 请求状态变更
release/publish P E 发布排队
release/command G E 命令队列
release/command/status P S 发布状态写回
release/command/clear P S 发布指令归档
news-digest P E 新闻汇总
scan-now P E 即时扫描
learn-status GP E 学习状态与重算
push-log G E 推送流水与计划回溯
nextplan GP E 次日计划
myrules GP E 个人规则
trend-scan GP E 趋势扫描
steady-up GP E 连阳扫描
ztpre G V 涨停前形态
ztpre P E 涨停前扫描
kline-backfill P E 日线补齐
auction-log G V 竞价历史
auction-review G V 竞价复盘
decision-sector-context G V 交易日板块联动
selection-command/context G M 选股条件与决策背景
kline G V 日K与指定日分钟线
review-detail G V 复盘详情
kline-marks G M K线标注
search G V 代码名称检索
analyze G M 个股分析
stock-news-risk G V 新闻风险
quote-cross-check P E 个股报价交叉核验
smallyang G E 小阳线
learnall-status G E 全量学习状态
learn-fused G E 融合学习报告
learnall-ingest P E 学习入库
review-digest P E 复盘汇总
auction-strong P E 竞价强势
auction-digest P E 竞价汇总
stream G M SSE实时通知
devices G E 当前在线设备
sync/export G E 私有导出
lock/status G A 身份状态
heartbeat G A 实例心跳
lock/setup P A 初始化身份
lock/unlock P A 解锁
lock/change P T 口令变更
lock/pending-status G A 申请状态
lock/pending-list P E 待审设备
lock/pending-approve P E 批准或拒绝
lock/forgot P A 私密验证发起
lock/otp-delivery P A 验证码投递状态
lock/verify-code P A 验证码校验
lock/reset-pwd P A 找回重置
lock/bind-phone P T 更改找回标识
lock/phone G A 绑定状态（编辑可见掩码）
lock/trust P A 设备信任
lock/devices GP E 授权设备与清理
lock/revoke P E 撤销授权
auth/code P E 创建设备授权码
auth/redeem P A 兑换设备授权码
research/evolution GP E 演进研究
research/shortline GP E 短线研究档案
research/evidence-workbench GP E 证据工作台
participation-lifecycle GP E 参与计划、偏好与回执
research/manual-loop GP E 手工执行档案
research/workspace GP E 研究工作区
research/strategy36/observe P E 36策略观察
research/strategy36 GP E 策略目录与评估
research/news-evidence G E 新闻证据
research/order-account P E 研究账户与风控证据
research/stock-observation-status G E 个股观察任务
research/public-sectors GP E 板块存档与采集
research/observe-stock P E 个股采集
research/stock-observations G E 个股原观察
research/sector-capture-relations P E 板块关系
research/linked-intelligence P E 联动研究
research/stock-memory G E 个股记忆
research/public-context P E 公共资料采集
signals/evidence G E 信号证据
risk-workbench G E 风控证据
risk-workbench/alerts P E 风险提醒状态
research/deep G E 深度研究
research/deep/acceptance G E 研究验收读取
research/deep/capital-policy G E ETF份额与政策
research/deep/evidence P E 导入研究证据
research/deep/alternatives P E 冻结方案
research/risk-center G E 风险中心
research/learning-runtime GP E 学习运行状态
research/agent-status G E 研究进程状态
research/import-workbook P E 工作簿导入
research/public-factors P E 公开因子
research/adaptive-latest G E 最新自适应报告
research/adaptive-market P E 自适应市场分析
research/complete-run P E 组合研究
research/paper-account GP E 历史模拟账户
research/capabilities G E 研究能力与历史覆盖
research/disk-save P E 日K缓存存盘
research/disk-scan P E 磁盘扫描
research/disk-ledger P E 磁盘账本
research/history-refresh P E 历史补采
research/cache-scan P E 内存扫描
research/cache-ledger P E 内存账本
research/scan P E 研究数据扫描
research/ledger P E 研究账本推演
holdings GP E 申报持仓、估值、阈值与巡检
holdings/ops G E 持仓操作流水
holdings/restore P E 持仓恢复
source GP E 白名单源码
source-all G E 源码导出
srcpkg G V 源码包元数据
srcpkg P E 源码包写入
similar G M 相似标的
shortline G V 短线周期与候选
research/eastmoney-breadth P E 市场广度
research/live-market P E 研究行情
research/decision-pipeline P E 决策研究
research/automatic-evidence G E 自动证据
research/rule-comparison P E 规则比较
research/observed-regime P E 已观察环境
reference-strategy-research P E 参考策略研究
reference-strategy-stats G V 策略统计
strategy/dashboard G V 策略看板
close-review-evidence G E 收盘证据
system/readiness G E 系统就绪度
opportunity-radar/receiver GP V 雷达已读与关注
opportunity-radar G M 雷达研究与设置
opportunity-radar P E 雷达设置更新
state G M 行情主状态
decision-center/pick-review G E 选股复盘与冻结版本
decision-center/account-summary G E 账户概要
decision-center G M 决策中心与扫描阶段
decision-center/visuals G M 决策证据图
decision-center/feedback P E 决策反馈
decision-center/research G E 决策研究
fast-stock-moves G M 快速异动
fast-stock-moves/watch GP E 自选监控
reference-indexes G V 指数参照
mobile-digest G M 移动摘要
v6/matches G V 六规则快照分页
quant-picks G M 量化候选
quant-picks P E 量化强制重算
auction-resonance G M 竞价共振
auction-resonance P E 竞价强制重算
admin/enrich-industry P E 行业补充写入
admin/industry-file G E 行业表
preseal G E 封板前哨
intraday-strong G M 盘中强势
intraday-strong P E 强制刷新盘中强势
wash-trend GP E 洗盘趋势
abnormal-move GP E 涨幅异动
refresh P M 模块刷新
paper/orders/offline GP E 离线模拟指令
paper/ledger G E 模拟账务
paper/conditional-orders G E 模拟条件单
paper/execution-score G E 模拟执行评分
paper/execution-report G E 模拟执行报告
paper GP E 模拟账户操作
investment-assistant/history G E 助理投递历史
investment-assistant G E 助理状态
config GP E 用户设置
backtest P E 回测启动
backtest/result G V 回测结果
"""
# Explicit boundary corrections for shared branches, handlers and nested producers.
queries={
 'source':'file','stream':'dev dname','research/evolution':'symbol asOf horizon export',
 'research/evidence-workbench':'mode symbol runId asOf window board include',
 'research/workspace':'symbol runId compareId screenId asOf offset experimentOffset limit status minScore export',
 'research/observe-stock':'','research/sector-capture-relations':'','research/linked-intelligence':'','research/public-context':'',
 'investment-assistant/history':'limit cursor q status reportKey fromAt throughAt',
}
bodies={
 'records':'name title author content expectedRevision requestId',
 'client-error':'msg stack where ua url',
 'settings/feishu':'channel action expectedRevision webhook secret oldPassword otpToken recoveryCode ticket code',
 'release/update':'file stage detail','release/publish':'files','release/command/clear':'id',
 'learn-status':'force seed limit','lock/pending-list':'',
 'lock/change':'role password currentPassword newPassword otpToken','lock/bind-phone':'action phone password currentPassword otpToken',
 'lock/setup':'role password currentPassword otpToken','lock/unlock':'password role fp name otpToken',
 'lock/trust':'password name role fp otpToken','auth/redeem':'code name fp otpToken',
 'research/evolution':'action requestId expectedRevision value','research/shortline':'revision action payload',
 'research/evidence-workbench':'action + 模板/解释/反馈参数',
 'research/manual-loop':'action + 执行记录对象',
 'participation-lifecycle':'action requestId expectedRevision candidateKey shares planId reason positionId muted locked settings deliveryId receiptId receivedAt confirmed',
 'research/workspace':'action requestId symbol provider nativeEvidence runId prediction problemId expectedRevision evidence hypothesis validUntil value name revision',
 'research/strategy36':'stock asOf config','research/observe-stock':'symbol provider historyDays includeContext sectorCode',
 'research/sector-capture-relations':'sectorIds','research/linked-intelligence':'联动证据对象',
 'research/public-context':'symbol date sectorCode historyDays','risk-workbench/alerts':'action accountId accountEpoch rootCauseId classification mutedUntil expectedRevision',
 'research/deep/evidence':'requestId revision type + 材料','research/deep/alternatives':'requestId revision horizonDays selectedId alternatives',
 'research/import-workbook':'已解析工作簿对象','research/public-factors':'公开因子数据对象',
 'research/adaptive-market':'市场研究数据对象','research/complete-run':'history calendar paperConfig snapshots pythonEvidence',
 'research/cache-scan':'limit codes','research/cache-ledger':'limit codes',
 'opportunity-radar/receiver':'action revision items preferences focus','opportunity-radar':'action revision watch id feedback code day',
 'decision-center/feedback':'revision day proposalFingerprint',
 'refresh':'module tradeDate','paper/orders/offline':'离线模拟指令对象',
 'config':'expectedRevision investmentAssistant favoriteWorkspaces workbenchLayout optionalResearchWorkers cfgSet及cfgRange白名单键 qqMail currentPassword password otpToken 单通道兼容键',
}
responses={
 'records':'ok revision records writeContract readOnly accountRecoveryVerified','records/receipts/{requestId}':'ok receipt writeContract accountRecoveryVerified',
 'diag':'ok at ts backoff dayGuard financial notificationArchive',
 'settings/feishu':'ok revision requiresOtp public private diagnostics continuity pending stage gatewayStatus testedChannel',
 'learn-status':'ok status total voided resolved pending samples ran seeded',
 'stream':'text/event-stream',
 'kline':'ok code name rows n asOf hasMore nextEnd offlineTheme ma dataQuality',
 'analyze':'ok code name price pct asOf ma algo flow flowWhy wash brief paper paperHidden',
 'lock/forgot':'ok ticket expiresIn resendAfter deliveryStatus','lock/otp-delivery':'ok deliveryStatus expiresIn',
 'lock/verify-code':'ok otpToken expiresIn resetToken',
 'research/evolution':'ok result','research/shortline':'ok result','research/evidence-workbench':'ok result',
 'research/manual-loop':'ok result','research/workspace':'ok result','research/learning-runtime':'ok result',
 'research/deep':'ok result','research/deep/acceptance':'ok result','research/deep/capital-policy':'ok result',
 'research/deep/evidence':'ok result','research/deep/alternatives':'ok result',
 'research/disk-save':'ok saved skipped verifiedLive','research/disk-scan':'ok verifiedLive provenance selected skipped result',
 'research/disk-ledger':'ok verifiedLive provenance selected skipped result',
 'holdings':'ok items summary cfg allTags level time valuationStatus',
 'shortline':'strongPositiveRate cycle timing candidates generatedAt',
 'state':'dashboard now trading snapshotDay marketClock marketRecovery sectors external opportunityRadar exchangeListing auction auctionObservations dabanke intradayDiscoveries indexChannels',
 'decision-center/pick-review':'ok result','decision-center/feedback':'ok revision result',
 'v6/matches':'ok source scope completeForScope liveCertified coverage snapshotId asOf totalScanned totalStocks totalSignals offset limit items hasMore nextCursor',
 'quant-picks':'items count total note sentinel','intraday-strong':'items count total note sentinel',
 'auction-resonance':'items count note sentinel auctionObservations','wash-trend':'items count total note boardFallback',
 'investment-assistant/history':'ok readOnly canTrade schemaVersion scope coverage wholeHistoryComplete priorHistory query archiveRevision archiveDigest capturedTransitions matchedTransitions offset rows nextCursor receiverConfirmed',
 'config':'ok revision writable cfgSet cfgRange workbenchLayout mailReady favoriteWorkspaces investmentAssistant optionalResearchWorkers',
}
postResponses={
 'holdings':'ok msg muted fired time','config':responses['config']+' config','records':'ok revision receipt writeContract',
 'fast-stock-moves/watch':'ok items limit',
}
additionalActions={
 'settings/feishu':'save disable test confirm','lock/bind-phone':'bind unbind','research/evolution':'preferences diagnostics',
 'research/evidence-workbench':'save-template delete-template explain save-feedback','research/workspace':'review freeze-forecast register-research-problem preferences restore-preferences preset restore-preset',
 'opportunity-radar/receiver':'read preferences','opportunity-radar':'watch-save watch-remove feedback',
}
postResponses.update({'records':'ok revision appliedRevision reused writeContract','srcpkg':'ok sent url note','research/strategy36':'ok result'})
responses.update({
 'selection-command/context':'ok day until byCode financialByCode researchOnly canTrade status days expectedDays flowHistory',
 'stock-news-risk':'ok code schemaVersion status canRecommend matches reason scope',
 'quote-cross-check':'ok code mode ifindResearch ifindProbe',
 'signals/evidence':'ok schemaVersion canTrade records total',
 'research/adaptive-latest':'ok status revision reportFingerprint asOf ageDays maxAgeDays stale sourceStatus result',
 'release/update':'ok file stage detail',
 'mobile-digest':'dashboard now trading ready isSnapshot snapshotDay stocksAt stocksAgeSec mood auction ztPool marketRecovery',
 'investment-assistant':'ok readOnly canTrade revision preferences defaults session center rules deliveryReadiness preview runtime channel dispatch history historyStatus historyCoverage integration',
 'research/strategy36':'ok catalog',
})
for name in ('research/strategy36/observe research/public-sectors research/observe-stock research/stock-observations research/sector-capture-relations research/import-workbook research/public-factors research/adaptive-market research/complete-run decision-center/research').split():
    responses[name]='ok result'
for name in ('state','mobile-digest'):
    responses[name]+=' snapshotSchemaVersion sessionRole marketClock closeSession systemReadiness configRevisionHint learningRevision pushLogRevision'
responses['lock/forgot']+=' deliveryChannel note'
bodies['research/evolution']+=' symbol asOf horizon'
responses.update({'kline-marks':'ok code name asOf replica canSeePaper syncedAt algo flow flowWhy wash focus paper paperHidden',
 'review-detail':'ok code date name auction nextDayK','decision-center':'ok cards authority schemaVersion calculatedAt ruleVersion ruleFingerprint resonanceByCode conclusions qualityByCode evidenceByCode approvedFactorRanking authorityNote code day stage finishedAt poolFunds fundsArchive',
 'backtest/result':'recordedAt pending empty error','holdings/restore':'ok msg'})
responses['state']=' '.join(dict.fromkeys(responses['state'].split()))+' isSnapshot'
responses['preseal']='day sealedN preN preRate items note'
for pool in ('quant-picks','auction-resonance','intraday-strong','wash-trend','preseal','shortline'):
    responses[pool]+=' marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify'
responses['lock/status']='hasPassword hasViewPassword local role hasBoundPhone boundPhone appVer pushRole feishuReady gen viewGen viewIdleHours'
responses['holdings']+=' recordKind userConfirmed brokerVerified pnlBasis holdingPeriodKnown canTrade'
responses['state']+=' snapshotRetained snapshotCapturedAt snapshotSource canTrade stocksAt stocksAgeSec sectorsAt sectorsAgeSec sectorsDay fastStockMoves'

CARDS="""01|1996,2340,2739–2804|state diag|按 marketClock.trading 与快照日控制轮询。行情年龄取有效 quoteAt，收到 HTTP 只更新 receivedAt。勿将刷新倒计时当报价年龄。
02|2127–2143|state mobile-digest|用 dashboard.indices、dashboard.mood、snapshotDay。移除 live 的 MOCK.forms 和缺数转零，保留有据的 0。
03|2102–2165,3026–3053|quant-picks auction-resonance intraday-strong wash-trend preseal shortline v6/matches|分接口解析。短线取 candidates，六规则按 nextCursor 翻页，命中依据取 hit。locked、计算中、读失败或快照未就绪均不能显示扫描后零命中。
04|990,1948,2242|auction-log auction-review review-detail|用竞价历史及 code、date 查询 signal 和 outcome。次日选股复盘的日聚合不能代替竞价逐股证据。
05|2203–2215,3096|search|q 经 URLSearchParams 构造。items 至多 15 条。仅用于检索，未知价和涨幅允许 null，不覆盖原选股证据。
06|2105–2121,2171–2203,3118,3190–3212|analyze kline kline-marks stock-news-risk|保留同股不同上下文，K线按 nextEnd 补页。price、pct 为 null 时禁调 toFixed。brief 与 wash 不得覆盖冻结理由。
07|2273–2314,2382–2444,2609,2864,3272–3298,3986|config holdings fast-stock-moves/watch investment-assistant|助理开关仅控制相应业务。采用编辑起点 revision、typed patch 及服务端回读，静音读 muted。取消前端互斥删除，禁把量比等条件存为普通关注。
08|2221,2374,3420|holdings holdings/ops|申报估值可取 view=declared，读 items、summary 和 cfg。缺价、成本或未完成估值不算收益。持仓、风险、偏好可共用一次估值读取。
09|2232,2458,3439–3447|holdings risk-workbench risk-workbench/alerts|显示 summary.capital、positionPct 与 cfg.maxPosPct。GET 仅查状态，移除固定一项告警。主动巡检 POST action=check 可能实发，不能自动调用。
10|2238,3439|paper paper/ledger paper/execution-score paper/execution-report|sim 当前返回 null。模拟账务需取 paper.pool、paper.pre，分别显示。申报持仓不能补模拟账本。导航不执行账户写操作。
11|2258–2269,2449,3394–3411|push-log investment-assistant/history test-push|取 log、deliveryStatus、deliveryLabel 和 receiverConfirmed。自检只在 ok 为 true 且 gatewayStatus 为 accepted 时可报网关受理。
12|2316–2327,2464,3451–3492|diag|展开 backoff、dayGuard、financial、notificationArchive。新检查按键替换旧说明和状态。诊断 ok=false 保留错误体供展示。
13|2478,2556|lock/status lock/unlock lock/trust|身份以 role 为准，移除固定人名。edit 角色与受信设备不同。沿原入口登录和清理会话，退出后清空私有视图与在途请求。
14|2491–2504,3527–3559|lock/change lock/forgot lock/otp-delivery lock/verify-code|已受信编辑设备核验当前编辑密码。用途 change-password，验证码只认对应 ticket 和 otpToken。编辑密码改变后处理旧票失效。
15|2506–2541,3563–3608|lock/devices lock/pending-list lock/pending-approve lock/revoke auth/code|真实变更禁止显示模拟确认或模拟回执。撤销按 id，审批按 req。prune 不依赖某个设备 id。获取授权码前校验角色并确认。
16|2543–2555|lock/phone lock/bind-phone lock/forgot lock/verify-code|绑定或改绑用 bind-phone 验证用途。只显示 masked，ownershipVerified=false。当前有适配函数，未见改绑表单调用。
17|2128,2140,2341|state decision-sector-context reference-indexes|保留原数据日、指数来源及行业统计范围。sectors[].mainInflow 未知保留空值。两融说明取 external.items.margin.note。
18|1015,2560|research/deep/capital-policy|编辑专用。读取 result，来源日期及缺口按原值展示，研究结论不发信号。已声明函数不代表卡片有调用。
19|1019,2564|research/news-evidence stock-news-risk|公告按 symbol、asOf、offset、limit 分页，保留 retrievalCoverage。区分证据不可用与未发现风险。
20|2565,3644–3662|strategy/dashboard reference-strategy-stats reference-strategy-research|仪表盘和归属统计走专用读口，四体系研究须显式提交。通用 evidence-workbench 无法替代策略结果。
21|2566,3644–3662|research/agent-status research/public-factors research/learning-runtime|先读取能力与状态。公开因子计算是编辑 POST，不由浏览卡片触发。未配置模型时保留原状态。
22|2567,3644–3662|backtest backtest/result research/paper-account|启动为编辑 POST，结果读 pending、empty、error、recordedAt。未发现停止后台回测路由，取消客户端请求不能显示任务已停止。
23|2242,3648|decision-center/pick-review learn-status learnall-status learn-fused|只读学习用 GET，复盘按 rows[].windows[].days 取 changePct。复盘记账与处理到期证据分开。
24|2568,3649|research/workspace research/shortline research/evidence-workbench|阅读、比较、导出复用 workspace。写入按对应版本及请求编号，模板单独处理。区分正式、演示与自定义研究账本。
25|2449,3394–3416|settings/feishu config test-push|专用通道接口执行身份核验和私密候选阶段确认。test-push 是真实私密发送。当前通道变更按钮仅说明流程。
26|2569,3650|research/stock-observation-status research/stock-observations research/stock-memory research/observe-stock research/public-sectors research/sector-capture-relations research/eastmoney-breadth research/decision-pipeline research/import-workbook|先查状态、档案与记忆。采集、研究执行和导入由用户显式触发。不要将阅读页面当作启动采集的信号。
27|2575,3665|research/order-account paper/ledger|研究账户读取用 action=read 或 audit。模拟账本可只读 GET。配置、结算与模拟指令必须独立确认。
28|2581,3666|research/order-account|按 risk-evidence-status、preview-risk-evidence-import、import-risk-evidence-batch 区分。批次提交需匹配预检身份、证据列表和版本。
29|2570,3667|research/strategy36 research/strategy36/observe|GET 读 catalog，显式 POST 评估或观察。不修改正式策略、权重与阈值。
30|2571,3668|research/adaptive-latest research/adaptive-market research/complete-run|先读最新状态及 stale。实验是显式任务。未发现通用实验取消路由，超时后结果未知。
31|2582,3669|research/cache-scan research/cache-ledger research/disk-save research/disk-scan research/disk-ledger research/history-refresh|分离内存与磁盘，显式 codes、limit，显示 skipped 及 verifiedLive。不在导航时补采或写盘。
32|2583,3670|research/learning-runtime research/agent-status research/capabilities|用专门的运行、进程、容量读口。POST 仅允许显式 probeModel=true。不能以 diag 代替。
33|2584,3671|system/readiness lock/status|编辑读取 result。appVer 仅版本串，不能证明运行进程与源码一致。前端无权限时不可用。
34|2577,3672|source source-all|受控源码为高风险编辑功能。仅按白名单读取，不能把页面浏览当作保存或发布授权。
35|2578,3673|release/requests release/command release/update release/publish|只读区只查请求与队列，写请求及发布独立授权。未接线不代表发布完成。
36|3636|—|仅本机外观，无后台请求。
37|2133,2242,2374|decision-center decision-center/pick-review decision-center/account-summary|决策看 cards、conclusions、qualityByCode 与证据，选股复盘单独编辑可见。按 freezeHash 关联，不用现价回填。
38|2133,2423|state opportunity-radar opportunity-radar/receiver fast-stock-moves fast-stock-moves/watch|读取 opportunityRadar.items、scanProgress 与接收设置，替换固定空数组。已读与关注有独立 revision，不能代替订阅、推送或回执。
39|2572,3651|investment-assistant investment-assistant/history|读取 preferences、deliveryReadiness、runtime、historyCoverage。投递历史有范围限制，不将空表标为从未发送。
40|2573,3652|research/evidence-workbench signals/evidence close-review-evidence research/automatic-evidence research/deep|按来源分开查证。query.mode 选择模板、反馈或模型状态，工作台不能代替历史信号和收盘原档。"""
def cardMap():
    titles={i:(s,p) for i,s,p in re.findall(r'\["C(\d\d)","([^"]+)","(P[012])"',page.decode().split('var CARDS=[')[1].split('];')[0])}
    cards=[]
    for line in CARDS.splitlines():
        number,locations,targets,advice=line.split('|')
        urls=[] if targets=='—' else ['/api/'+p for p in targets.split()]
        assert not set(urls)-declared,urls
        cards.append(dict(id='C'+number,title=titles[number][0],priority=titles[number][1],uiLines=locations,targetRoutes=urls,notes=advice))
    assert len(titles)==len(cards)==len({c['id'] for c in cards})==40
    return cards

# Consumer-facing selected field types, separate from the historical 117-form payloads.
# Omission is allowed across versions and response branches. A type describes a value when present.
wire={
'state':{
 'snapshotSchemaVersion':'1','sessionRole':'edit | view','marketClock.day':'YYYY-MM-DD','marketClock.trading':'boolean','snapshotDay':'YYYYMMDD | empty | null',
 'dashboard.observedAt':'epoch ms | null','dashboard.indices[]':'observation','dashboard.mood.upRatio':'percentage points | null',
 'dashboard.rows[]':'candidate','opportunityRadar.items[]':'signal','external.items.margin.note':'string',
 'external.items.margin.rzBalance':'CNY | null','external.items.margin.rqBalance':'CNY | null','external.items.margin.totalBalance':'CNY | null',
 'external.items.margin.date':'string | null','external.items.margin.partial':'boolean','external.items.margin.sourceQuoteAt':'null',
 'closeSession':'object | null','closeSession.cards':'object','configRevisionHint':'integer | null'},
'diag':{'ok':'boolean','at':'epoch ms','ts':'ISO 8601','backoff':'object | null','dayGuard':'object | null','financial':'object | null','notificationArchive.receiverDeliveryCertified':'false'},
'test-push':{'ok':'boolean','gatewayStatus':'accepted | rejected | unknown','channel':'string','mask':'masked string','tip':'string'},
'push-log':{'log[]':'delivery','count':'integer','shown':'integer','sentToday':'integer','result':'plan notice detail only'},
'kline':{'code':'symbol','rows[].date':'date string','rows[].open':'price','rows[].close':'price','rows[].high':'price','rows[].low':'price','rows[].volume':'number | null','rows[].amount':'number | null','n':'integer','hasMore':'boolean','nextEnd':'YYYYMMDD | null','dataQuality.priceBasis':'string','dataQuality.learningEligible':'boolean','dataQuality.quoteAt':'null','dataQuality.amountMethod':'reported | close-times-volume-estimate'},
'search':{'items[]':'symbol and name, price and pct may be missing','items[].code':'symbol','items[].name':'string','items[].price':'price | null','items[].pct':'percentage points | null'},
'analyze':{'code':'symbol','name':'string','price':'price | null','pct':'percentage points | null','asOf':'last bar date','ma.ma5':'number | null','ma.ma10':'number | null','ma.ma20':'number | null','flowWhy':'string | null','paperHidden':'string'},
'lock/status':{'role':'edit | view | null','hasPassword':'boolean','hasViewPassword':'boolean','hasBoundPhone':'boolean','boundPhone':'masked string | null','appVer':'string'},
'lock/change':{'ok':'boolean','role':'edit | view','unchanged':'boolean','token':'private session string','purpose':'change-password'},
'lock/pending-list':{'list[].req':'request id','list[].name':'string','list[].ts':'epoch ms','stats.pending':'integer','recent[]':'prior decision'},
'lock/pending-approve':{'state':'allowed | denied','name':'string'},
'lock/forgot':{'ticket':'private string','expiresIn':'seconds','resendAfter':'seconds','deliveryStatus':'string','deliveryChannel':'private-feishu'},
'lock/verify-code':{'otpToken':'private string','resetToken':'private string only for reset-password','expiresIn':'seconds'},
'lock/bind-phone':{'bound':'boolean','masked':'masked string | null','ownershipVerified':'false'},
'lock/phone':{'bound':'boolean','masked':'masked string | null','ownershipVerified':'false'},
'lock/devices':{'items[].id':'opaque device id','items[].role':'edit | view','items[].ts':'epoch ms','items[].idleLeftHours':'number | null','viewIdleHours':'number'},
'lock/revoke':{'revoked':'integer, verify affected count and reread authorized devices'},
'auth/code':{'code':'private 6-digit string','role':'edit | view','expMin':'5 minutes'},
'research/evidence-workbench':{'ok':'boolean','result':'mode-specific object','result.templates[]':'template in templates mode'},
'research/deep/capital-policy':{'result':'object','result.mode':'string','result.researchOnly':'true','result.canNotify':'false','result.canTrade':'false'},
'holdings':{'items[]':'holding','valuationStatus':'pending | incomplete, may be omitted','summary.capital':'CNY','summary.positionPct':'percentage points | null','summary.market':'CNY | null','summary.profit':'CNY | null','cfg.maxPosPct':'percentage points','cfg.stopPct':'percentage points','cfg.reducePct':'percentage points','cfg.takePct':'percentage points','brokerVerified':'false','canTrade':'false'},
'shortline':{'candidates[]':'candidate','generatedAt':'epoch ms','timing':'object','cycle':'object'},
'opportunity-radar/receiver':{'result.receiver.status':'available | unavailable','result.receiver.revision':'integer | null','result.receiver.focus':'array<symbol> | null','result.receiver.preferences.minimumPriority':'1 | 2 | 3'},
'decision-center/pick-review':{'result.day':'YYYY-MM-DD | null','result.status':'string','result.asOf':'epoch ms','result.rows[].code':'symbol','result.rows[].freezeHash':'digest','result.rows[].price':'price | null','result.rows[].windows[]':'window'},
'fast-stock-moves/watch':{'items[].code':'symbol','items[].name':'string','items[].condition':'price condition, may be omitted','limit':'20'},
'v6/matches':{'snapshotId':'opaque string','totalScanned':'integer','totalStocks':'integer','totalSignals':'integer','hasMore':'boolean','nextCursor':'opaque string | null','items[]':'candidate','items[].hit[].id':'string','items[].hit[].text':'string','completeForScope':'true','liveCertified':'false'},
'preseal':{'day':'YYYYMMDD','sealedN':'integer | null','preN':'integer | null','preRate':'percentage points | null','items[].code':'symbol','items[].via':'string','items[].result':'string'},
'config':{'revision':'non-negative integer','writable':'boolean','investmentAssistant':'preferences','cfgSet':'server settings','cfgRange':'server ranges'},
}
for k in ('quant-picks','intraday-strong','auction-resonance','wash-trend'):
    wire[k]={'items[]':'candidate','count':'integer','boardFallback':'boolean','note':'string'}
    if k!='wash-trend':wire[k]['items[].currentCardObservation.quote']='observation | null'
for k in ('quant-picks','intraday-strong','auction-resonance','wash-trend','preseal','shortline'):
    wire[k].update({'marketFrozen':'boolean','freezeUnavailable':'boolean','snapshotRetained':'boolean','snapshotDay':'YYYYMMDD | null'})
writeWire={'holdings':{'muted':'boolean for mute response','fired':'integer for check response','time':'string'},'lock/devices':{'removed':'integer'}}
types={
 'symbol':'six-digit string including leading zeros',
 'epoch ms':'positive safe integer in milliseconds since Unix epoch',
 'price':'finite number in CNY per share, positive when usable',
 'observation':{'code':'string','name':'string','price':'price or index value | null','pct':'percentage points | null','quoteAt':'epoch ms | null','receivedAt':'epoch ms | null','tradeDate':'date string | null','quoteSource':'string | null'},
 'candidate':{'code':'symbol','name':'string','score':'number | null','pct':'percentage points | null','sector':'string','quoteAt':'epoch ms | null'},
 'signal':{'rootSignalId':'opaque string','revision':'signal version','code':'symbol','unread':'boolean | null','readVersion':'opaque string'},
 'holding':{'code':'symbol','cost':'CNY per share','shares':'number','price':'price | null','muted':'boolean','locked':'boolean','level':'string','acts':'array','quoteQuality':'object'},
 'window':{'days':'1 | 3 | 5 | 10 | 20 trading sessions','target':'date string | null','status':'string','changePct':'percentage points | null','netReturn':'null for descriptive observation','receivedAt':'epoch ms | null'},
 'delivery':{'time':'local display string','ts':'epoch ms','status':'legacy string','title':'string','channel':'string','deliveryStatus':'gateway-accepted | queued | not-sent | unconfirmed | unknown','deliveryLabel':'string','deliveryBasis':'string','gatewayAccepted':'boolean | null','receiverConfirmed':'false'},
 'price condition':{'direction':'above | below','price':'positive CNY','approachDistance':'0 <= distance < price','expiresAt':'epoch ms'},
 'preferences':{'enabled':'boolean','minimumPriority':'P0 | P1 | P2 | P3','quietHours.enabled':'boolean','quietHours.start':'HH:mm UTC+08','quietHours.end':'HH:mm UTC+08','maxOrdinaryPerDay':'integer 0..200','cooldownMinutes':'integer 0..10080','categories':'map<string,boolean>','mode':'enum'},
}

GUIDE=r"""
## 联调前结论

当前版本适合核对契约。真实设备、实时行情、推送送达、生产自动运行和未结原编号仍按各自证据判定。冻结页保持原样，正式入口仍由现有 Nova 提供。

1. **身份与写结果须先校正。** 现有隔离回执 `integration/contract.json` 记录 #1125 的 GET push-log、GET quant-picks、POST fast-stock-moves/watch 收到 HTTP 200、locked=true、needPassword=true，适配器均给出 ok。原生客户端拒绝未授权写请求。冻结页 2008–2058、2449–2455 行只带同源 Cookie，缺应用会话头。应统一通过 `public/nova/client.js` 的 createClient 读取现有会话。自定义 apiBase 与当前应用会话不应混用。第 4073–4082 行自定义基址分支只改内存模式，仍可能保留演示数据。
2. **禁止把真实操作标作模拟。** 设备批准、拒绝、撤销、授权码和订阅保存需明确影响、确认与回读。撤销对话框第 3594 行写“原型只模拟”，实际 live 会调 POST lock/revoke。撤销时必须使用服务器返回的完整设备 id 并先确认唯一，按 revoked 计数和设备重读核对结果。未验证的自选条件不可显示“已保存”。私密通道测试、手工巡检、OTP 和配置验证有真实外部影响。
3. **空数组需要解释。** 只读身份无权读取持仓和选股复盘。编辑身份在隔离数据下裸读 research/evidence-workbench 返回 422，必须指定有效 mode。v6/matches 的未发布快照不计入零命中。验证用的是隔离服务，不含外部数据。下面只继承该次结果，未执行生产请求。
4. **不能把未交付能力推给界面。** 在这版 HTTP 入口未找到通用回测或实验停止接口、覆盖全部通道的统一总开关、自选量比与证据分变化触发器、按自选单独配置的发送前预览。若原验收要求这些能力，仍属后台未交付。页面只能按当前真实能力展示，禁止用取消浏览器请求、局部设置或普通收藏冒充。

## 最小接入示例

在同源 Nova 模块内复用现有客户端。下例仅定义读取函数，调用者负责在身份失效时立即清空受保护视图并交回原登录入口。不要在页面日志、查询串和导出文件中保存口令、凭据、设备标识、私人账实数据。呈现来自服务端的文本用 textContent，现有拼接 innerHTML 的外部字段逐个转义。

```js
import {createClient, assertAuthoritySnapshot} from '/nova/client.js'

export function makeReader(onUnauthorized) {
  const {api, invalidate} = createClient({onUnauthorized})
  async function state() {
    const x = assertAuthoritySnapshot(await api('/api/state'))
    if (x.snapshotSchemaVersion !== 1) throw Error('未知快照协议')
    return x
  }
  async function editorRead(snapshot, path) {
    if (snapshot.sessionRole !== 'edit') throw Error('仅编辑可读')
    const x = await api(path)
    if (x?.ok !== true || x.hidden || x.locked) throw Error('未取得有效业务响应')
    return x
  }
  async function review(snapshot, day) {
    if (typeof day !== 'string') throw Error('缺少原数据日')
    day = day.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Error('原数据日无效')
    const q = '?' + new URLSearchParams({day})
    const {result} = await editorRead(snapshot, '/api/decision-center/pick-review' + q)
    if (!Array.isArray(result?.rows)) throw Error('复盘行不可用')
    return result
  }
  async function logs(snapshot) {
    const x = await editorRead(snapshot, '/api/push-log?n=50')
    if (!Array.isArray(x.log)) throw Error('无可核对的流水')
    return x.log
  }
  async function templates(snapshot) {
    return (await editorRead(snapshot, '/api/research/evidence-workbench?mode=templates')).result
  }
  return {state, review, logs, templates, invalidate}
}

export function followup(row, days) {
  const matches = (row.windows ?? []).filter(w => w.days === days)
  if (matches.length !== 1) return {status: matches.length ? 'conflict' : 'unknown', pct: null}
  const w = matches[0]
  return {status: w.status, target: w.target,
    pct: w.status === 'observed' && Number.isFinite(w.changePct) ? w.changePct : null}
}
```

先以应用原有的登出处理函数创建 `const reader = makeReader(onUnauthorized)`，再执行 `const snapshot = await reader.state()`。编辑用户按需 `await reader.review(snapshot, snapshot.snapshotDay)`、`await reader.logs(snapshot)` 或 `await reader.templates(snapshot)`。关闭页面调用 `reader.invalidate()`。原生 ApiError 的 status、body.code、body.purpose、body.error 可用于区分拒绝、版本冲突和验证挑战。诊断失败时保留错误体可见的诊断分项。网络失败且身份未变时才可保留标有日期的旧行情并标陈旧。有效回包中的空值、缺失及拒绝不能被浏览器旧值覆盖。敏感数据必须随身份变化清理。

## 字段与业务边界

### 行情、选股及评分

|对象|字段类型、单位和空值处理|
|---|---|
|通用|code 或 symbol 为六位字符串，保留前导零。北京时间交易日按接口区分 YYYY-MM-DD 与 YYYYMMDD，竞价或封板接口可用 YYYYMMDD。数字 quoteAt、receivedAt、publishedAt、ts 为毫秒。asOf 依接口取交易日或时间戳。来源时间、采集时间、服务端时钟及页面接收时间分别保留。未知值为 null 或缺字段，不能以 0 或当前时间补齐。|
|state|snapshotSchemaVersion 为 1，sessionRole 为 edit 或 view。marketClock 含 day、trading 和 nextOpenAt，snapshotDay 是原快照日期，常为 YYYYMMDD。传给复盘前须标准化为 YYYY-MM-DD。保留 isSnapshot、snapshotRetained 和 snapshotSource。closeSession 可空，非空时有 day 与 cards。systemReadiness、pushLogRevision、learningRevision 和 configRevisionHint 只供编辑，提示版本不能用于写配置。|
|dashboard|indices[] 含 code、name、price、pct 和观测元数据。指数为点位，个股价格为元，pct 为百分点。mood 含 label、advice、note、upN、downN、flatN、ztN、dtN 与 upRatio。upRatio 是百分制。rows[] 的 explanation、factorValues、factorEvidence、playbookAnalysis 对应候选依据。未知评分不作零分。|
|同股关联|研究行、持仓、搜索结果与冻结信号分开存。使用 code 关联当前报价，来源用 quoteSource 和 quoteAt。可选的 currentCardObservation 包含 publishedAt、snapshotVersion 和可空 quote。quote 的 tradeDate、quoteAt、receivedAt、price、pct、priceBasis、quoteStatus 与研究原行独立，verifiedLive、canTrade 与 canNotify 均不由前端提升。|
|两融|external.items.margin.note 是同一快照说明。date、scope、partial、stale、error 和 previousSummary 保留。rzBalance、rqBalance、totalBalance 为元或 null，0 有效。exchanges.sse 与 exchanges.szse 分所显示。只有 scope 为 sse+szse-summary-ex-bse、partial=false 且原日可核时才按沪深合计展示，北交所不在范围内。历史值不与新值拼接，sourceQuoteAt=null。详见 external_data.js。|
|机会池|quant-picks、auction-resonance、intraday-strong 读 items[]，board 为 all、main 或 gem，max 默认 20，上限 50。wash-trend 仅编辑，默认 12，上限 30。保留 boardFallback、completeForBoard、sourceBoard 及 note。shortline 的候选为 candidates[]，周期为 cycle，另有 timing、generatedAt。marketFrozen、freezeUnavailable、snapshotRetained 表明休市归档状态，归档不可用不得显示本日零命中。|
|preseal|开发者可读。day 为 YYYYMMDD。实时聚合中涨停池日期不符时 items=[]，sealedN、preN、preRate 均为 null。原日合格时 sealedN 为按代码去重的在池数，preN 仅含同池竞价记录或同日首次封板前已发生起涨／冲板的代码。preRate 为百分数，分母 0 时为 null。items 可包含未封事件，禁止用数组长度重算分子。休市读取冻结归档，标原日。|
|v6/matches|量化六规则的已完成扫描，limit 为 1–100，默认 50。cursor 透传 nextCursor，按 snapshotId 防止跨页混合。读取 totalScanned、totalStocks、totalSignals、coverage、items、hasMore。行含 hit[{id,text}]、hitIds、blocked、riskLevel。not-ready 保留未就绪，snapshot-changed 丢弃旧页从第一页读，liveCertified=false。|
|详情与日K|analyze.asOf 为最后日线日期。价格可空，paper 随权限裁剪。kline 的 n 默认 60，限制 20–240，n=600 只得最多 240 行。hasMore=true 时按 nextEnd 回传排他游标 end，按 date 升序去重。rows[] 含 date、open、high、low、close、volume、amount。dataQuality 提供 source、priceBasis、dailyFinality、amountMethod、amountUnit 等。金额若为 close-times-volume-estimate 必须标估算。月年汇总仅在同口径历史齐备时计算，未完整周期需注明。|
|决策中心|GET decision-center 返回 cards、qualityByCode、evidenceByCode、conclusions、calculatedAt 与 ruleVersion。scanCode 分支另取冻结阶段，扫描阶段、天气、风险排除和落选分别处理。strategy/dashboard 的 market 分值范围 0–100 或 null。|

### 持仓、信号、跟踪及复盘

- 申报簿 GET holdings?view=declared 的 items[] 字段包括 code、name、cost、shares、locked、muted、price、pct、level、acts、quoteQuality。summary.capital、market、cost、profit、dayPnl 为金额，positionPct 与 floatPct 为百分数。cfg 中 stopPct、reducePct、takePct、maxPosPct 为阈值，maxPosPct 是总仓控制。估值 pending 或 incomplete 时未知合计与单项保留空值。申报持仓不证明已成交。
- 持仓静音仅影响该持仓链。POST holdings 的 action=mute 接收 code 和布尔 muted，成功后读回 items[].muted。action=check 可能触发私密推送，成功回 fired、time，不能把发出候选条数称为实际送达数。risk-workbench 的 account 为 pool 或 pre，code 可选。alerts 是独立提醒状态，写入须核对 accountEpoch、rootCauseId 和 expectedRevision。
- 每日复盘 GET decision-center/pick-review 返回 ok、result。day 可选，asOf 为不晚于当前的正整数毫秒。查询历史版本需 day、code 及 64 位小写十六进制 revision。案例分页 caseOffset 允许 0–24000，caseLimit 为 1–100，可选 caseCode、caseCategory。类别允许 loss、missing、nonexecution、modelCounterexample、pending。
- result.status 为 calendar-unknown 或 no-freeze 时保留原因。result.rows[] 用 freezeHash、code、role 关联原选择或未选记录。保留 price、quoteAt、source、priceBasis、scanStage、scanStageStatus，跟踪按 windows[].days 的 1、3、5、10、20 个交易日定位。target、status、changePct、benchmark、execution、netReturn 独立。仅 observed 且有值才展示 changePct。冲突、停牌、缺K、等待收盘、尚未复盘、公司行动未核都不补零。价格涨跌不代表扣费收益。
- signals/evidence 按 date、code 及可选 id 定位冻结证据，records[]、total 与 canTrade 独立。参与记录只用自己的候选键、账户期间及回执标识，不以同股最新一次信号代替。POST participation-lifecycle 的 freeze、revise、preferences、settings、withdraw-plan 走 requestId 和 expectedRevision。confirm-received 单独绑定 deliveryId、receiptId、receivedAt、confirmed，仅在存在真实确认时可调用。

### 通知、配置与身份

- GET config 返回 revision（非负安全整数）、writable、投资助理设置、cfgSet 和 cfgRange。POST 必须提交编辑起点的 expectedRevision。409 表示重读并由操作者核对差异。禁止保存前先取最新版本强行覆盖。普通更新示例为 `{expectedRevision: loaded.revision, investmentAssistant: {enabled: false}}`，仅展示结构。布局和 optionalResearchWorkers 单独提交，通道配置单独处理。
- investmentAssistant.enabled 为布尔，minimumPriority 为 P0、P1、P2 或 P3。quietHours 含 enabled、start、end，北京时间 HH:mm，启用时起止不同。maxOrdinaryPerDay 为 0–200 整数，cooldownMinutes 为 0–10080 整数。60 分钟冷却不意味着整点合并。categories 逐键为布尔，键为 market、sector、stock、portfolio、research、operations、news、security。mode 支持 holdings-only、watchlist-only、industries-only、important-opportunities、risk-only、market-summary、ai-research、custom。计划和偏好完整约束见 src/core/investment-assistant-preferences.js。旧通道共享限额、静默和冷却，助理开关不覆盖全部原通知。
- fast-stock-moves/watch 返回 items 及 limit=20。写入 code、enabled 和可选 condition。条件对象含 direction（above 或 below）、price（正数）、approachDistance（非负且小于价格）、expiresAt（有效正整数毫秒）。单个价格穿越无法表达涨跌幅双向阈值。雷达 opportunity-radar 的 watch-save 可在独立版本控制下分别设置 pct 的 >=3 与 <=-3，规则最多 12 条，非上述单个订阅。receiver 的 read、preferences 使用各自 revision，focus 为最多 100 个唯一代码，minimumPriority 为 1–3 整数。雷达已读不证明飞书到达。
- GET push-log 默认 200，n 上限 500。取 log[]。按 ts、title、channel、deliveryStatus、deliveryLabel、deliveryBasis 与 gatewayAccepted 展示。deliveryStatus 可能为 gateway-accepted、queued、not-sent、unconfirmed、unknown。receiverConfirmed=false 不可提升为用户到达。planNotice 查询返回 result 分支。investment-assistant/history 的 rows、nextCursor、coverage、wholeHistoryComplete 与此流水独立。
- 锁页或鉴权失败先停用敏感视图。lock/status 的 role 可能为 edit、view 或 null。敏感修改由受信编辑设备、当前编辑口令与相应用途验证。lock/forgot 返回 ticket、expiresIn、resendAfter 和 deliveryStatus。lock/otp-delivery 查询票据，lock/verify-code 携带同一 purpose、ticket、code，取 otpToken。重置口令流程另有 resetToken。新设备还要保持同一 fp。私密通道不可用不回退公共通道。
- GET settings/feishu 返回脱敏 public、private、pending、requiresOtp、revision。save 或 disable 在原主实例按当前版本及原身份校验。私密候选 awaiting_confirmation 仍需按最新 revision、候选 ticket 和验证码另行 confirm，saved 才算保存。网关 accepted 与终端送达分开。test、probe、验证码与候选验证均可能实发，不得自动执行。
- GET research/evidence-workbench 必须指定 mode。templates、model-status 可独立读取。replay 限 symbol、runId、asOf、window、board，窗口为 7、14 或 30。evidence-gaps 的 include=similar 还需绑定有效 runId 和 asOf。写模板用 action=save-template、raw、requestId、expectedRevision。HTTP 层请求上限 8192 字节。不要为展示研究结果自动触发耗费性计算。

## 复核方式

`python3 apis.py <本地仓库路径> <仓外输出目录>`。需要现有 Git 对象与带内置 Acorn 的 Node 运行时，脚本不执行应用源码，不启动服务，不安装依赖。默认按上方后台 SHA 与冻结页生成。可另给 `--backend <提交SHA>` 重建新版本清单，变动后的人工语义说明需随源码复核。覆盖范围是 V6_BO/server.js 的 handle 函数及其已挂载 /api/ 子处理器。独立运维网关、静态资源、离线命令与历史副本不属于本表。原 117 项、天枢 40 卡与 80 项 452 条验收按各自编号保留，不能相加。

"""
data=json.loads(subprocess.check_output(['node','--expose-internals','-e',ACORN],input=source))
literal={p for p in data['literals'] if not p.endswith('/')}
allPaths={p for branch in data['routes'] for p in branch['list']}
assert literal==allPaths, ('unclassified literal',literal^allPaths)
extra={'/api/records/receipts/{requestId}':'/api/records'}
deep=at(backend,'src/server/deep-research-http.js').decode()
for path in re.findall(r"'(/[^']+)'",next(l for l in deep.splitlines() if '.includes(suffix)' in l)):
    extra['/api/research/deep'+path]='/api/research/deep'
assert 'RECEIPT_ROUTE' in at(backend,'src/server/cloud-records-http.js').decode()
lines=page.decode().splitlines()
uiNames={}
for n,line in enumerate(lines,1):
    if 1743<=n<=1761 or 2102<=n<=2103:
        for name,route in re.findall(r'(\w+):\s*"(/api/[^"]+)"',line):
            uiNames.setdefault(route,[]).append((name,n))
defs={'G':'GET','P':'POST'}
rows=[]
for line in SPEC.splitlines():
    if not line.strip():continue
    p,methods,role,label=line.split(None,3)
    path='/api/'+p
    root=extra.get(path,path)
    branches=[r for r in data['routes'] if root in r['list']]
    assert branches,path
    for method in (defs[k] for k in methods):
        r=branches[0] if len(branches)==1 else next(r for r in branches if method in r['verbs'])
        if r['verbs'] and method not in r['verbs']: assert p in ('quant-picks','auction-resonance','intraday-strong','wash-trend','abnormal-move'),path
        old=[c for c in original if c['endpoint']==path and c['method']==method]
        query=queries.get(p,' '.join(k for k in r['queries'] if k!='token'))
        if method=='POST' and p not in ('quote-cross-check','quant-picks','auction-resonance','intraday-strong','wash-trend','abnormal-move','risk-workbench/alerts','opportunity-radar/receiver'):
            query=''
        body=actions=''
        if method=='POST':
            body=bodies.get(p,' '.join(k for k in r['inputs'] if k!='token' and not k.startswith('_')))
            actions=additionalActions.get(p,' '.join(r['actions']))
        out=responses.get(p,' '.join(k for k in r['outputs'] if k!='error'))
        if method=='POST':out=postResponses.get(p,out)
        assert out or r['producers'],path
        rows.append(dict(path=path,method=method,access=role,feature=label,query=query,body=body,actions=actions,
            response=out,consumerFields=(writeWire if method=='POST' and p in writeWire else wire).get(p,{}),projectedKeys=data['projections'].get(p,[]),serverLines=[r['start'],r['end']],verbInBranch=method in r['verbs'],
            delegates=r['modules'],producerHints=r['producers'],originalIds=[c['id']for c in old],tianshuDeclarations=uiNames.get(path,[])))
assert len({(r['method'],r['path']) for r in rows})==len(rows)
declared={r['path']for r in rows}
assert allPaths|set(extra)==declared, (allPaths|set(extra))^declared
assert {c['id'] for c in original}=={i for r in rows for i in r['originalIds']}
assert uiNames and not set(uiNames)-declared
assert 'if (!retainedSentinelEvent(e,day,now))' in source.decode()
assert 'note:marginScopeNote(margin)' in at(backend,'external_data.js').decode()
counts={'paths':len(declared),'operations':len(rows),'originalIds':len(original),'tianshuPaths':len(uiNames)}
identity={'backend':backend,'serverSHA256':digest(source),'tianshu':ui,'tianshuSHA256':digest(page)}
assert set(uiNames)=={'/api/'+p for p in wire}
cards=cardMap()
counts['tianshuCards']=len(cards)
result={'cards':cards,'consumerTypes':types,'identity':identity,'counts':counts,'scope':'Static HTTP route and field index. Method conventions and intended access are manually reviewed. Original payloads are historical references only. No live certification.',
        'routes':rows,'historical117':[dict(id=c['id'],method=c['method'],path=c['endpoint'],label=c['label'],priorRole=c['role'],priorPayload=c['payload'],priorRoute=c['native']['route']) for c in original]}
md=['# 绯曜 FAYO 后台接口与天枢智策联调交接','',
    '后台源码 `'+backend+'`，V6_BO/server.js 的 SHA256 为 `'+digest(source)+'`。',
    '冻结页面 #1125 `'+ui+'`，V6_BO/public/nova/tianshu.html 的 SHA256 为 `'+digest(page)+'`。','',
    f"共 {len(declared)} 个 HTTP 路径模板，{len(rows)} 个方法与路径组合。原 117 项功能均定位到方法和路由。#1125 定义 {len(uiNames)} 个不同路径，均有后台分支。声明路径的数量不代表已调用或验收数量。",
    GUIDE,'## #1125 原 40 张卡片与后台功能','',
    '编号、标题和优先级取自冻结页 CARDS。表中路径省略 /api/ 前缀。所列为对应接口与最小调整建议，不表示页面已逐项调用。行号均指冻结的 tianshu.html。','',
    '|原编号|功能与定位|对应后台|消费差异与建议|','|---|---|---|---|',
    *['|'+c['id']+' · '+c['priority']+'|'+c['title']+'<br>'+c['uiLines']+'|'+('<br>'.join('`'+t[5:]+'`' for t in c['targetRoutes']) or '—')+'|'+c['notes'].replace('；','。')+'|' for c in cards],
    '','## 全部 HTTP 路由','', 
    '表中省略前缀 `/api/`。A 为登录或独立校验流程，V 为已授权查看，M 为按角色投影或分操作控制，E 为编辑，T 为受信编辑及敏感校验，S 为同步专用。所列角色是集成边界，细分校验以服务器为准。星号表示当前分支没有直接列出该方法，由独立处理器校验或按业务约定选择，不用于推断服务端拒绝其他方法。','',
    '输入列中 ? 表示查询参数，{} 表示 JSON 正文。字段为跨分支可见键并集，不能一次全部提交。响应列为主要字段，动态字段、证据对象及分支错误需结合所列源码行、委托模块和前文的条件说明。[API.json](API.json) 另含 action 取值、处理模块、原 117 项编号、历史表单定义与 #1125 路径声明位置。冻结页全部 32 条路径有消费字段类型说明，见 consumerFields 和 consumerTypes，按响应分支取值。主快照与移动摘要的直接投影键见 projectedKeys。','',
    '|方法|路径|权限|功能|输入|响应字段|server.js 行|','|---|---|---|---|---|---|---|']
for r in rows:
    v=r['method']+('' if r['verbInBranch'] else '＊')
    ins=('? '+r['query'] if r['query'] else '')+(' {} '+r['body'] if r['body'] else '')
    md.append('|'+ '|'.join([v,'`'+r['path'][5:]+'`',r['access'],r['feature'],ins or '—',r['response'] or ' '.join(r['producerHints']),'['+str(r['serverLines'][0])+'](https://github.com/solviq87-cpu/v6-stock-system/blob/'+backend+'/V6_BO/server.js#L'+str(r['serverLines'][0])+')'])+'|')
md+=['','## 原 117 项功能对应','',
    '对应原 V6_BO/docs/FAYO_FUNCTION_MIGRATION_20261115.json 的 ID。保留旧入口便于溯源。历史角色与旧参数示例不能覆盖当前敏感验证和版本控制。','','|原编号|功能|当前方法与路径|原入口|','|---|---|---|---|']
for c in result['historical117']:
    md.append('|'+ '|'.join(['`'+c['id']+'`',c['label'].replace('|','／'),'`'+c['method']+' '+c['path']+'`','`'+str(c['priorRoute'])+'`'])+'|')
args.out.mkdir(parents=True,exist_ok=True)
(args.out/'API.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n', encoding='utf-8')
(args.out/'API.md').write_text('\n'.join(md)+'\n', encoding='utf-8')
print(json.dumps({**identity,**counts}))
