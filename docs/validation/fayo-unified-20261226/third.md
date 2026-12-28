# 第三批复核与业务差异

日期为 2026-12-26。相对 #1151 的 df73f62398d5493ee52ef29713a7ca87aca84c94，取证路径相对本目录 proof/third/。表中编号用于复查同一入口，已经签收的项目沿用原裁定。没有新增签收。所有账户均为隔离样本。

|级别及入口|实测问题|改动、复测和限制|
|---|---|---|
|P0 · 13/14/22 模拟委托|原 src/core/paper-application-service.js 350 行只核本次成交。现金 2005 元，限价 10 元买 200 股，容量只有 100 股。扣款 1005 后仍要冻结 1005，账面只剩 1000。另有报价已声明限价、停牌或过期却计成交。|POST /api/research/order-account 走原手续费引擎，把本次成交、该单余额费用、其他订单冻结都按分核算。src/core/paper-fill-evidence.js 在投影前拒绝矛盾声明。paper-red.tap.gz、paper.tap。含同日同单和逐笔最低佣金、差 1 分拒绝、降价后可成交，不回写历史订单。|
|P0 · 02/05/07 POOL03|src/core/v6-matches-snapshot.js 的 frozenVolume 误把时点冲突的量比当成换手倍数。page 恢复原件后，重启只隔 1 秒，盘中量比仍显示 2 倍。|/api/v6/matches 和首页沿同一 store 读。重启只保留当时测量，原始报价和量比同一时点、证券、交易日且有效才显示盘中值。保留旧格式、零换手和收盘日量倍数。volume-red.tap.gz、volume-green.tap、request.tap。未增加信号资格。|
|P0 · 11/12/15/16 C23|WB129 日报原 forwardForDay 只核目标日，跨越停牌、未解决公司行动、缺档、迟报的合成窗口仍作有效观察。|原 wb129-learning-ledger.cjs 逐日截止，不以后日收盘补齐缺口。同时处理逐笔、汇总与训练输入。ledger.tap 六日隔离反例一日保留 24，五日 24→18。独立原档复核见下。|
|P1 · 14/17/20 C09、C19|原 public/nova/tianshu.html 启动时保留持仓代码。另一端删除 003025 后，风险重读已空，公告仍显示 1 条。|复用申报原回包及版本，C19 手动重读仅编辑身份多读一次申报。删除后归零、重加恢复、跨日或失败待核、旧回包不得覆盖。402.json 和 1280.json，各 13 个观察点。跨设备需要重读，未增加轮询。两卡摘要可点高度 44 CSS 像素，仍非真机认证。|
|P1 · 18/21 UI04、C07、C25|原通道提示横跨多段粗体文本。逐节点替换漏掉了“不会真的发到你的飞书”，与原 server.js 的 POST /api/test-push 冲突。|直接更新整段告知，写明私密通道、取消行为和受理边界。push-before.json、push-after.json，原入口 390/1440，按钮取消零写请求、只读禁用。客户端拦截全部写入并断开服务端外联，从未测试真实发送。|
|P1 · 19/20 C06|天枢按周期合并之前缺少逐行一致性检查。错误日期、错股、价格非法等 8 种浏览器注入响应都能形成图表。|同一校验接入 tianshu.html 与 market.js 两套原入口，区分成交量 0 和缺失。chart-before.json 与 chart-final.json 是故障注入，原服务拒绝合成日线。另用仓库 V6_WEB/dist/assets/kline-600519.json 原字节经过本地原服务，在两端打开日周月年图。见 1280-edit-tianshu.json、402-view-drawer.json 和 fixed-contracts.json。原档仅五根日线，三种旧行级复权字段可显示，缺头部认证时仍标口径未知，不授予学习资格。|
|P1 · 30 工程验证|第二批远端 UI 51932088329 的 17907020249 工件 browser-1a0a92553b70.log 对应 browser-ci.log。250 只合成股票缺少成交量单位等，仍要求 completeForScope。|保留 scanner 与断言，只补 scripts/fayo-capability-market-browser-check.js 的模拟会话前收、股数单位与价格基准。scan-incomplete.json 和 scan-complete.json 是检查脚本打印的临时原接口投影。缺量证据分别为 250 和 0，前者仍有条件 3 命中。后者仅为已收范围内完整，fullMarketCertified 仍为 false。|

## 原件与复现

- report.json、daily.csv、gaps.json 核对 WB122 原始档与 WB128 版本。109 日 × 3 项健康记录吻合。首个冻结日还没有对应次日收益，余下 108 日共 2592 个配对，RankIC 独算相符。原账本逐日查询未因缺口修复改变。456 个冻结研究信号的四个期限中，1440 条为研究观察，384 条超出档期。五期限独立复盘到期 2064 项缺独立原源回执，全数排除。两组统计不混用。
- 标的、价格和时间判断均沿原实现。纸面订单两个源文件有变化，诊断目录仍为 456 项。source-delta.json 对比历史 4d7a387a。wb129-architecture-audit.test.mjs 反向复原 df73f623 和 4d7a387a 的完整摘要，拒绝旁路文件改动。25 项正式信号输入相对 df73f623 无变化。diags.tap 对应 495eda4d1，request.tap 对应 6558cf644，final-page.tap 对应 831714118。定向用例部分重叠，不能累加作全系统回归。
- 独立验收的 matrix.csv 来自较早时点。双端图表与申报删除、故障恢复在更新后另验。不同源码的原件均按各自时间保留。新版本完整回归以对应 GitHub 运行结果为准。
- 回退时可按单批差异反向应用到干净候选分支，先核对分支、历史摘要和受影响工作树。不冲销已经记账的模拟订单，不重写历史冻结或签收。仓库根进入 V6_BO 后使用以下命令，在隔离检出和新的私有临时目录执行。

```sh
D=../docs/validation/fayo-unified-20261226
T=$(mktemp -d)
node --test --test-concurrency=3 --test-timeout=300000 $(cat "$D/proof/third/diags") tests/fayo-141-independent-consumer-boundaries.test.js tests/fayo-paper-fill-boundaries.test.js
node --test tests/fayo-chart-page-boundary.test.mjs tests/fayo-matches-volume-clock.test.js tests/fayo-ledger-window-events.test.js tests/c19-declared-news.test.mjs
python "$D/tools/chart.py" "$T/chart.json"
python "$D/tools/push_cancel.py" "$T/cancel.json"
FAYO_CAPABILITY_MARKET_OUTPUT="$T/market.json" node scripts/fayo-capability-market-browser-check.js
node scripts/sw-cache-version.js --check
```
