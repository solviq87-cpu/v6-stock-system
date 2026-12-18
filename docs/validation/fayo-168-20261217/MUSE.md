# 绯曜 FAYO · Muse 前端交接
2026-12-18 北京时间 · 由主工程集成，沿用 [#168 原评论](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7801310973)

## 从这里开工

共同代码基线为 [`e9815c2d85f4ea8dd964feb727359515181d9d35`](https://github.com/solviq87-cpu/v6-stock-system/commit/e9815c2d85f4ea8dd964feb727359515181d9d35)，基于 dev `e59f7a0`。主工程在 [#1148](https://github.com/solviq87-cpu/v6-stock-system/pull/1148) 的 `integration/fayo-1147-delivery-20261218-276d6cb` 继续。**Muse 只在 [feat/fayo-muse-ui-168](https://github.com/solviq87-cpu/v6-stock-system/tree/feat/fayo-muse-ui-168) 提交**。该分支从共同基线切出，交接提交只增加本文。#1147 保留历史及其 CI 修复，不作为本轮开发基线。

在独立工作副本中操作，先读两级 AGENTS.md。以下命令用于第一次取得分支，已有工作副本先检查未提交改动，不覆盖其他人的工作。

```bash
git fetch origin feat/fayo-muse-ui-168 integration/fayo-1147-delivery-20261218-276d6cb
git switch feat/fayo-muse-ui-168
git merge-base --is-ancestor e9815c2d85f4ea8dd964feb727359515181d9d35 HEAD
git status --short --branch
```

只在隔离服务打开 `/nova/muse-live.html`。布局、图表、交互和双端设计按 [#1146 冻结九件](https://github.com/solviq87-cpu/v6-stock-system/tree/fd1d89804c6746978c1002d67ba6f060532c1205/docs/validation/fayo-ui-handoff-20261217) 延续。先读原交接，直接复用 [现有页面](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js)。冻结目录在交接分支，切勿把演示 index.html 复制到运行入口。

## 文件归属

| 唯一修改方 | 可修改范围 |
|---|---|
| Muse | `V6_BO/public/nova/muse-live.html`、`muse-live.js`、`muse-charts.js`。确需拆分时，仅在同目录添加仅该入口引用的 `muse-*.js`、`muse-*.mjs`、`muse-*.css`。 |
| Muse | `V6_BO/tests/muse-brief-scope.test.js`、`muse-focus-receipt.test.js` 与新增的纯页面 `V6_BO/tests/muse-ui-*.test.js`。原断言保留。 |
| 主工程 | 其余文件，含 server.js、em.js、src、数据源及调度、策略、22 池、模拟盘、风险、学习、复盘、通知、权限、存储、CI、发布、共享测试、文档和台账。主工程不在并行期改上述 Muse 文件。 |

共享前端 `client.js`、`market.js`、`ui.js`、`research-extensions.js`、`operations.js`、证据组件和全局 CSS 只读复用。发现共享层缺口，由主工程在原编号下处理。禁止改正式入口、认证、令牌和权限校验，禁止直接请求行情供应商、另设轮询、复制后台计分、伪造缺值、放宽阈值或引入付费依赖。不得操作真实账户、外发、部署或自行合并。

## 同一份接口契约

用 [client.js](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/client.js#L60) 的 createClient 和现有 api、取消机制与身份失效处理。以下为常用读路径。完整对照见 [原 117 功能和字段表](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/docs/validation/fayo-muse-handoff-20261215/FAYO.xlsx)、[接口约定](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/docs/validation/fayo-muse-handoff-20261215/API.md)、[既有更正](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/docs/validation/fayo-muse-handoff-20261215/API_CURRENT.md)、[原编号及方法路径](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/docs/validation/fayo-168-20261217/items.csv)。旧稿与最新响应不一致时，记录差异和原编号交主工程确认，禁止前端猜造字段。

| 原编号 | 读取与展示职责 |
|---|---|
| FN001 / RT099 | GET `/api/state`。核对 sessionRole、marketClock.day、snapshotDay、exchangeListing、marketAcquisition、fastStockMoves。基础每 10 分钟，重点股目标 5–10 秒，瞬时资格用 15 秒原时点。三种口径分列。 |
| FN012 / RT093 | GET `/api/search?q=`。items[] 的 code 保留六位，name、price、pct 和 currentQuote 对照同股。价格可空，pct 为百分点，真零保留。 |
| FN013 / RT001 | GET `/api/analyze?code=`。核 currentQuote 的 quoteRecordId、quoteAt、receivedAt、quoteSource、priceBasis 和 sourceFields。冲突显示双方，不取平均。 |
| FN014–015 / RT022–023 | GET `/api/kline?code=&period=&n=120&end=`，end 按现有游标选传。GET `/api/kline-marks?code=&date=`。按证券、日期和复权核对，历史切换不得带回当前证据。 |
| C06、C38 / RT015 | 复用现有 state 重点批，按需要复用 `/api/fast-stock-moves`。nativeTicks 可缺，f22、f11、f10 与 minuteSpeeds、fiveMinuteReturns 分列。不能把自算动量或资金排行标为上游原始异动。 |
| C22 / FN020 / RT007 | GET `/api/backtest/result`。展示 runId、pendingRunId 对应的历史成功与当前任务。停止查看不代表后台已取消。 |
| C10、C11、C13–16、C40 | 沿用原方法与角色裁剪。只读不能显示编辑私有值。仅隔离身份、隔离数据验证操作和回读。C16 待验证码不得显示已换绑，网关受理不能标成用户实收。没有安全隔离的写入口保留待验。 |

**每次接口变更**由主工程在原 #168 对应编号标注路径、方法、旧新字段、类型、单位、可空性、角色、时间含义、生效 SHA 和兼容区间，同时在当前联调 PR 同步。Muse 回填消费提交与读屏差异；未经确认不切换新契约。双方按 SHA 对齐后再做联合检查。只读契约不能由前端自行升级为写权限。

## 交付顺序及核对

先打通 C01–06、C17、C38、C40 的市场、选股、个股和证据路径。其后按下表覆盖其余卡片。优先复用已有结果链和可安全回读的功能。FN012、FD033–037 已有 [本批证据](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/docs/validation/fayo-168-20261217/search-20261218.json)，仅在影响其结果时回归。C05 快速连搜乱序和真实手机操作仍须验证。

原台账中的 FN001–117、FD001–268、RT001–105 按“关联路径”和“同路径编号”反查。ACT01–17、STATE01–08、EV01–15、UI01–14 核对原操作与证据。POOL01–22、R01–24、REVIEW01–13 仅迁移展示及操作，计算归主工程。下表直接取自现有目录和台账。415 次字段关联对应 268 个唯一字段，跨卡共享不重复计数。“见原功能”表示原字段表没有单列该卡字段，仍须按原功能、路由和冻结稿逐项核对。

| 原卡片 | 既有独立核验要求 | 对应 FD 编号 |
|---|---|---|
| [C01 刷新与时点状态胶囊](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L14) | 交易日、行情时点、收件时间分列，切后台再返回不能刷新旧时点 | 001–007、132–151 |
| [C02 市场脉冲](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L15) | 同一批次核对两端指数、涨跌家数、样本范围和更新时间，缺数保留未判定 | 132–151 |
| [C03 机会池（七池）](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L16) | 七池分别核日期、状态、分母、分页与去重。锁页、未发布、快照和零命中可区分 | 116–123、167–258 |
| [C04 竞价复盘](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L17) | 同代码与竞价日核对冻结信号、日线字段和下个交易日，缺档显示原因 | 见原功能 |
| [C05 全局搜索](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L18) | 保留六位代码前导零，快速连搜只显示最后一次的结果 | 033–037 |
| [C06 个股详情](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L19) | 日线与标注按所选日期对齐。无成交量或资金流保持未知，只读不展示私有成交 | 018–032、038–047 |
| [C07 自动推送偏好与实发](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L20) | 按通道和规则展示实际范围，配置版本冲突须重读，未经确认不得外发 | 101–115、159–166、259–268 |
| [C08 持仓资产簿](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L21) | 持仓申报与其他账户分开。资本、仓位与缺价状态一致，修改受权限与回读保护 | 101–115 |
| [C09 风控巡检](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L22) | 静音按 muted 布尔值回读，风险证据缺失时不报安全，巡检与通知分别核对 | 101–115 |
| [C10 模拟盘](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L23) | 按独立模拟账户及原始交易日核委托、成交和拒绝。杜绝切换后显示上一账户结果 | 见原功能 |
| [C11 推送记录与回执](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L24) | 以 log 和单条真实回执为准。受理、拒绝、超时、未知与终端确认分列 | 008–017 |
| [C12 检测中心](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L25) | 采集退避、行情覆盖、归档状态及上次成功时点与原始应答一致 | 001–007 |
| [C13 身份与访问](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L26) | 退出或失效时立即清除受保护状态，旧请求返回不得恢复旧身份数据 | 048–053 |
| [C14 口令安全（修改密码）](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L27) | 校验原操作步骤和权限，未完成验证前不得提示修改成功。使用隔离身份 | 054–058、066–073 |
| [C15 设备授权与管理](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L28) | 批准、拒绝及撤销按真实动作二次确认，核对目标唯一性、返回计数并回读 | 059–065、080–089 |
| [C16 找回手机](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L29) | 校验绑定状态与脱敏展示。隔离验证取消、过期和错码，禁止实发 | 066–079 |
| [C17 板块主线与指数](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L30) | 板块日期只传一次，与成分生效范围、个股、指数交易日匹配 | 132–151 |
| [C18 ETF 及大资金](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L31) | 资金金额和比例带单位、来源、时钟，不能把估计值当作成交记录 | 096–100 |
| [C19 政策事件与新闻公告](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L32) | 区分发布时间与可知时间，撤回、失效、缺源时不得生成确定判断 | 见原功能 |
| [C20 策略竞争](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L33) | 按策略版本和样本量展示竞争结果，未校准分值不称为胜率 | 见原功能 |
| [C21 AI 研究与因子](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L34) | 当前模型、样本外验证、缺失因子与未启用功能分别列示 | 见原功能 |
| [C22 历史回测](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L35) | 核对任务身份和结果归属，查询取消不能显示已停止后台作业 | 见原功能 |
| [C23 复盘进化与学习](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L36) | 按原交易日和 days 键核对五期限，未到期、无法估值与已观察零变化分列 | 152–158 |
| [C24 研究档案](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L37) | 指定工作台 mode 后再读，标明原件、来源与不可用原因 | 090–095 |
| [C25 通知路由与通道](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L38) | 公共与私密通道独立。编辑需版本和验证，失败与超时不得自动重发或换通道 | 008–012、259–268 |
| [C26 数据采集与研究证据](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L39) | 股票代码与 provider 同时提供。区分已有档案读取和主动采集、导入，核实影响 | 见原功能 |
| [C27 权威账本](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L40) | 以各自权威账本为准，模拟、申报和正式账户不可拼接或互写 | 见原功能 |
| [C28 风险证据导入](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L41) | 导入校验、拒绝和重复提交给出实际结果，未接入能力不生成成功提示 | 见原功能 |
| [C29 36 规则](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L42) | 各规则观察记录与正式选股分列，未运行、无证据和零命中分列 | 见原功能 |
| [C30 自适应与完整实验](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L43) | 验证任务、进度、失败和完成时点，关闭页面不等于终止后台任务 | 见原功能 |
| [C31 缓存磁盘实验](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L44) | 区分扫描、缓存及持久化，写入须确认并回读，失败保留原状态 | 见原功能 |
| [C32 模型运行与容量检测](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L45) | 资源不足时展示拒绝原因和上次成功，实验可用性与生产就绪分列 | 见原功能 |
| [C33 系统就绪与版本](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L46) | 页面版本、服务运行版本、部署提交独立显示。未知版本不能标为已更新 | 048–053 |
| [C34 受控源码](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L47) | 核对授权显示与受限状态，不抓取受控源码作为页面示例，不在附件保留内容 | 见原功能 |
| [C35 发布收件箱](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L48) | 本阶段只对照权限与流程，不入发布队列或触发命令。正式部署仅限 WorkBuddy | 见原功能 |
| [C36 外观与本机偏好](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L49) | 只核本机偏好与不同屏幕适配，保留定版设计，不声称云端同步 | 见原功能 |
| [C37 决策中心与每日选股复盘](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L50) | 按决策、批次和版本追踪入选、拒绝、待回验及实际到账结果，保留分母 | 152–158 |
| [C38 机会雷达与异动盯盘](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L51) | 雷达接收与异动订阅区分。目标身份、启用状态和支持的触发条件必须可回读 | 124–151、159–166 |
| [C39 投资助手](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L52) | 只读预览与配置保存分开。历史不可用或分页变化时不显示空历史与送达 | 见原功能 |
| [C40 证据工作台与深度研究](https://github.com/solviq87-cpu/v6-stock-system/blob/e9815c2d85f4ea8dd964feb727359515181d9d35/V6_BO/public/nova/muse-live.js#L53) | 提供代码、日期和实际模式，区分长任务超时和查无证据，确认回包归属后展示 | 090–095 |

## 每批交接，不等最后一次

- Muse 只跑本批相关页面测试。按需选用 Node 22 的 `node --test V6_BO/tests/muse-brief-scope.test.js` 或 `node --test V6_BO/tests/muse-focus-receipt.test.js`。不运行 npm test、全量回归、发布或重复打包。
- 在隔离新版入口用实际数据操作对应卡片，按读者和编辑两种身份核对。记录电脑与手机宽度、操作、实际返回、原时点和页面值，注明真机或仿真。查不到数据时保留原因、影响与原编号。禁止提交原始行情、账户数据、口令或令牌。
- 每批将同一分支的提交和原编号通过现有联调交接，按“结果、证据、剩余卡点”提交。交接前用 `git diff --name-only origin/integration/fayo-1147-delivery-20261218-276d6cb...HEAD` 检查文件范围，初始交接文档由主工程创建，Muse 不编辑。
- 主工程逐批在临时工作副本合入两方精确提交，检查文件边界、受影响接口和页面、角色裁剪及真实读回。发现冲突退给文件归属方，不覆盖、不强推。主工程唯一负责 #168 记账、集成、最终全量回归和正式验收。最终失败先集中修复再确认，未签收不放行。
