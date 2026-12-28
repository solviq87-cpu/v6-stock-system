# 第四批业务差异和核对入口

2026-12-26 UTC。基准为 #1151 的 181e14e3e1db80d2a77c1abe603303ed328f5272。以下原行号相对该提交，路径相对 V6_BO。证据位于 proof/fourth。revision-map.json 给出源文件与 Git 对象。对合并后的单个提交，以其中 V6_BO 目录树和各文件摘要做内容比对。独立复验、运维和临时输入另包存放。没有改写 #168。

## 后续兼容性更正

**第四批后仅恢复了旧恢复页的冻结版本。** 远端 de213399 的 V6 CI 51938174813 在交接检查中触发原 research-cache-version-parity.test.js 第 42 行断言。旧 public/assets/app.js 必须匹配冻结字节及其受保护的输出。下表提及的旧页文案修改仅对应第四批，不在当前候选。原恢复页仍会将流通市值描述为市值，且提示大于 50 亿。实际规则剔除已知流通市值低于 50 亿的股票，正好 50 亿通过此项。恢复版本来自 181e14e3，保留此前模拟账本修复。原测试、冻结值和发布规则未改。天枢和当前 Nova 同批总市值、偏好标注、显式查询均保留。技术回执在 proof/recovery。第四批 revision-map.json 和原始取证保持历史身份。

## 看盘会遇到的问题

|优先级和编号|反例与影响|实际改动和取证|
|---|---|---|
|P0 · MD30、STATE03/04、C01、C02|public/nova/tianshu.html 3232、5877、6212、6250、6308、6852。设备倒退 30 秒，指数仍显示盘中，尚未到达的异动仍显示异动观察。北京时间 10:30:20 在洛杉矶显示成功 18:30:20。|实时页按北京时钟显示。倒退到行情或收件之前明确异常，异动待核回看。15 秒整可观察，多 1 毫秒失效。clock-before、refresh_clock 两个 JSON 对照。保留 10 分钟基础、5 秒监控目标、15 秒即时证据，不拿页面读数证明供应商送达。|
|P0 · C03、MD30、STATE04|public/nova/command-selection.mjs 231、341、357。明确查低于 50 亿时零元原来命中，冲突同股同刻按输入次序给不同答案。server.js 6133 的入选记录只带流通值。仅给 pool 补全，原首页及精选仍因优先读 dashboard.rows 缺值。|src/core/market-display-snapshot.js 293–301 核对发布票据及同证券、日、行情与收件时间、价、来源和原流通字段。只在实时显示副本附元值。dashboard-view.js 452、market.js 216、tianshu.html 2674/6577、原一句话入口共用该证据。未知和冲突只阻止用作明确查询条件。两身份实测 29 和 350.50 亿均保留，显式 50–300 亿含两端返回四行。错批时不标市值。见 fixed-v2、integration-swipe 及各自的 mismatch。合成数据覆盖接口与界面，未模拟真实策略命中。|
|P1 · C03、C06、UI03|public/assets/app.js 735–767 将趋势及小阳线的流通条件说成市值，等于 50 亿的边界提示错误。证据面原来未区分估算成交额，且给换手率加正号。|原 analysis.js 对 49.99、50、50.01 亿流通市值给 false、true、true，未知给 null。仅改旧页说明。总市值沿用复盘 capSummary 的区间标注，保持原排序。量额缺口标待核，估算明示，换手按比率展示。见 float-rule-fixed、last.tap。|
|P0 · R20、C20、C23、51.a–d|src/core/wb129-learning-ledger.cjs 477–520 取五日净变动，按到期日均值当成每日组合收益连乘。原 19 项通过，仍算出 −45.1418% 和回撤 49.8235%。缺逐日持仓和净值。没有证据证明旧凤凰页面直接显示这两个值。|保留五组标签均值、原费用假设及旧数值反例，禁作排名和组合绩效，净收益、回撤、日绩效观察数均为空。日报、历史查询和 wb129-eight-api-groups.cjs G2/G8 明示事后回放、原始采集日和名册偏差。逐行绑定冻结源档，错股、错价、错费率、插周六、漏交易日均不能当作成熟。见 red.tap、fixed-oracle、fixed-days、fixed-anomalies、pairs.csv、calendar-fixed。|
|P1 · EV15、C19、FLOW09|public/nova/c19-digest.mjs 51–97。旧版跨页读到首版后仍写需查首版，无法区分首次接收和修订。|用原 GET 的冻结前缀、来源、公告 ID、前版指针逐版回查，整页通过后才补首版时点。修订后的关联证券保持本版口径。两端 51 版隔离记录需两次 GET，前版关联不回填。见 revision-red、revision-after、revision.json。原档 C19 和个股另走 c19_real.py，未增加外部采集或通知。|
|P1 · C07、C25、UI04|tianshu.html 1417–1501、7440–7526。未配置仍展示模拟触发及完成，自选读取失败显示零项例外。|现按设置回包展示等级、上限、静默、冷却，删除实时页误导提示，未核清时禁用关联操作。保留演示及实际通道权限。fixed、fixed-exceptions、push_cancel 分别覆盖两角色和取消操作，未实发。|
|P1 · C06、STATE02/03、R23|远端 51934742923 的 browser-17bf5393aeab.log 在 tests/helpers/drawer-history-receipt-browser.cjs 35 传入负取得时间，仍等待正常日线。原图表在拦截后未准确说明时间冲突，旧复权名称也会被新校验拦截。|market.js 兼容抽屉只转换显示副本的 forward/backward，保留原始依据和学习资格。坏时点明确报错，必须无行情图、价格和可学习状态。合法与缺时点历史记录保持原正例。drawer.log 及独立包的重跑结果可复核。|

## 评价限制和复现

原始 C22 共 658 行，651 行有入场，608 条五日标签含 163 条首事件和 445 条延续，仅对应 364 个证券日。54 个到期日有 53 对相邻重叠窗口。341 条有同证券 WB122 日线可复算。名册为事后 24 只固定样本，不能证明当时入选、真实委托、正式费用、前向效果或全部股票。53.e 中未知环境及跨期标签的独立反例仍保留在交接包。改动该函数会改变冻结诊断清单，未启用该差异。

性能测量以 summary.csv 与 routes.csv 为准。df73f623 和 181e14e3 在同日 5582 行合成输入中分别用 10343.85 和 10132.60 毫秒强制扫描。后一轮同时采样编辑诊断 7 次，范围 37.23–105.22 毫秒。旧只读会话返回 HTTP 200 锁定提示时的 6–22 毫秒读数已撤回。每格单轮，含并行任务干扰，数据源未经认证，不推导线上速度或提速比例。

本轮先保留 181e14e3 的远端失败。未提交页面时 WB106-07 将工作区整页与 Git HEAD 比较失败。该测试未改。独立逐字比较发现 readinessText 全部 4847 字节未变，提交后重演成功。final-run.tap 为本地 0ef180312 同一批次集成核验，原命令所列文件见 integration.lst。后续变动的合同另有 last.tap、原抽屉脚本、双端翻页实测。不同轮次有重叠，不跨版本累计。现有历史回放资产环境变量 FAYO_DATA_ROOT 缺失，cold_state.py 只复用原 verify-state-entry.py 的断言在空安装上核对四视图，无外部连接。部分测试会重新生成原同名文件，须在独立检出中执行。表格和 TAP 的行尾按仓库要求整理，独立包保留原始回执。

在 V6_BO 内使用 Node 22.23.4、Python Playwright 和本机 Chromium 执行下列命令。完整 CI 必须回读对应源树的独立结果。

```sh
D=../docs/validation/fayo-unified-20261226
T=$(mktemp -d)
python "$D/tools/check_fourth.py"
node --test --test-concurrency=2 $(cat "$D/proof/fourth/integration.lst")
for tool in cold_state c19_revision c19_real push_cancel refresh_clock
do
  python "$D/tools/$tool.py" "$T/$tool.json" || exit 1
done
node scripts/sw-cache-version.js --check
```

回滚在干净候选副本反向应用本批差异，保留同版本的页面、动态模块及服务端投影。不要重写冻结行、模拟交易、私人设置或通知历史。原信号和诊断摘要见 signatures.json。真实设备、真实行情连续性、真实送达及持有期前向证据仍须单列。
