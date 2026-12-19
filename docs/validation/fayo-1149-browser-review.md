# #1149 工作台逐卡核验

2026-12-20 北京时间运行。交易日为 2026-12-18。基线为 4eb5e41b，结果对应本提交的工作树。使用原生 server.js、Chromium 和临时编辑账户。进入 /nova/muse-live.html 依次查询三股并展开各 36 条规则，再到 /nova/index.html#/settings/diagnostics 对 000001 执行逐卡检查。核对 1440 和 390 像素视口，未做真机验收。

[浏览器逐字段输出](fayo-1149-browser-review.json)记录页面原文、核验状态和缺项。[指标交叉复算](fayo-1149-close-comparisons.md)列出证券、价量口径及无法判定的原因。

## 核验范围

40 张卡共用 68 条只读路径。45 条取得可读取内容，其中状态接口剔除了未通过校验的独立子项。20 条未通过回包校验，3 条业务条件不足。22 张卡有逐字段契约，按卡累计符合 142/297 个字段位置，同名共享字段重复计算。其余 17 张卡仅有专项证据或字段提示，C36 只核对本机偏好。问题列仅指路由异常，不能替代字段判定。受控写入不由逐卡检查触发。

新浪名册含 5582 只。腾讯同日有量收盘覆盖 5577 只，上涨 1631、下跌 3725、平盘 221。301611、600180、603213、603359、688311 无成交量，保留在覆盖率分母中。C03 和 C20 的三股抽样仅可判条件 2 和 6，均未命中。C10 与 C27 对照的是新建模拟账户。C15 的临时设备不作为真实授权凭证。

临时账户在盘中异动页加入 000001，重载后能看到移除按钮，移除后再次重载显示零只。此操作只涉及本次临时自选列表。

| 卡片 | 页面核验摘要 | 未通过或业务拒绝的路径 |
|---|---|---|
| C01 刷新与时点状态胶囊 | 字段符合 10/27 | — |
| C02 市场脉冲 | 字段符合 4/20 · 问题 1 | `/api/mobile-digest` |
| C03 机会池（七池） | 字段符合 22/65 · 问题 1 | `/api/v6/matches` |
| C04 竞价复盘 | 无逐字段契约 · 问题 1 | `/api/auction-review` |
| C05 全局搜索 | 字段符合 5/5 | — |
| C06 个股详情 | 字段符合 22/25 · 问题 1 | `/api/stock-news-risk` |
| C07 自动推送偏好与实发 | 字段符合 16/21 · 问题 1 | `/api/investment-assistant` |
| C08 持仓资产簿 | 字段符合 10/12 | — |
| C09 风控巡检 | 字段符合 10/12 · 问题 1 | `/api/risk-workbench` |
| C10 模拟盘 | 查看专项核验 · 问题 3 | `/api/paper/execution-score`、`/api/paper/execution-report` |
| C11 推送记录与回执 | 字段符合 3/5 | — |
| C12 检测中心 | 字段符合 6/7 | — |
| C13 身份与访问 | 字段符合 5/6 | — |
| C14 口令安全（修改密码） | 无逐字段契约 | — |
| C15 设备授权与管理 | 字段符合 0/5 · 问题 1 | — |
| C16 找回手机 | 字段符合 2/3 | — |
| C17 板块主线与指数 | 字段符合 4/20 | — |
| C18 ETF 及大资金 | 字段符合 0/5 · 问题 1 | `/api/research/deep/capital-policy` |
| C19 政策事件与新闻公告 | 查看专项核验 · 问题 2 | `/api/stock-news-risk` |
| C20 策略竞争 | 查看专项核验 · 问题 2 | `/api/strategy/dashboard`、`/api/reference-strategy-stats` |
| C21 AI 研究与因子 | 查看专项核验 · 问题 2 | `/api/research/learning-runtime` |
| C22 历史回测 | 查看专项核验 | — |
| C23 复盘进化与学习 | 字段符合 0/7 · 问题 3 | `/api/decision-center/pick-review`、`/api/learnall-status`、`/api/learn-fused` |
| C24 研究档案 | 字段符合 2/3 · 问题 2 | `/api/research/workspace` |
| C25 通知路由与通道 | 字段符合 5/5 | — |
| C26 数据采集与研究证据 | 查看专项核验 · 问题 3 | `/api/research/stock-observation-status`、`/api/research/stock-observations`、`/api/research/public-sectors` |
| C27 权威账本 | 查看专项核验 · 问题 1 | — |
| C28 风险证据导入 | 无逐字段契约 | — |
| C29 36 规则 | 查看专项核验 | — |
| C30 自适应与完整实验 | 查看专项核验 | — |
| C31 缓存磁盘实验 | 无逐字段契约 | — |
| C32 模型运行与容量检测 | 查看专项核验 · 问题 2 | `/api/research/learning-runtime` |
| C33 系统就绪与版本 | 字段符合 5/6 · 问题 1 | `/api/system/readiness` |
| C34 受控源码 | 无逐字段契约 | — |
| C35 发布收件箱 | 查看专项核验 | — |
| C36 外观与本机偏好 | 本机偏好 | — |
| C37 决策中心与每日选股复盘 | 字段符合 0/7 · 问题 1 | `/api/decision-center/pick-review` |
| C38 机会雷达与异动盯盘 | 字段符合 9/28 | — |
| C39 投资助手 | 查看专项核验 · 问题 1 | `/api/investment-assistant` |
| C40 证据工作台与深度研究 | 字段符合 2/3 · 问题 3 | `/api/close-review-evidence`、`/api/research/automatic-evidence`、`/api/research/deep` |

## 回归范围

前端接线及卡片核验 3099/3099，含开启 LIVE 的公网取数用例。后台专项 90/90，覆盖行情归档、规则、扫描回执、权限、账本、重启及助手历史。单文件构建 20/20，实际构建为 3899568 字节。发布兼容性 37/37。服务工作线程缓存版本检查通过。两次带自选操作的浏览器输出逐字节相同。以上只覆盖本次执行的测试集，未运行仓库全部测试。

## 仍需整改

- 逐项处理以上 20 条回包。决策复盘和学习运行的通用检查返回 locked，其余为 rejected。需要核实拒绝发生在整个响应还是独立子项。局部可复核事实保留来源，不能据此将整条路由改为通过。
- 继续补齐复杂卡字段契约、数据生产、缺项归因、正式扫描快照与评分。交易时段全市场执行和跨日对账未完成。测试数量不冲抵 #168 的 307 项待核，正式签收仍为 453/1229。

## 外部依赖登记

- 缺少原时点的竞价、冻结名单、板块、席位、封单及部分历史换手资料。保留按交易日查询、证据缺失提示和拒绝准入逻辑。公开收盘数据不能重建当时的决策。
- 未接入生产私有账本、对账目录、私有研究服务或模型凭据。已保留授权读取、停用提示和历史起点，无法证明生产账本和推理结果。
- 未发送短信、飞书或其他外部消息，未实盘交易。真实送达回执、生产身份和真机交互尚无证据。未合并或部署。

## 只读归档接入

正式服务可以按需设置 V6_REVIEW_QUOTES_FILE 和 V6_LOCAL_BREADTH_DIR，分别对应下方 quotes/quotes.json 和 breadth 目录。两项配置均无默认数据。前者须为公开网站目录以外的私有普通文件，权限 0600。个股归档只能在休市时展示最近已结束且已跨日的交易日，已有同代码行情优先。广度来源需要完整名册、原始报价与汇总重算一致。两类记录均不得用于实盘执行。复验进程另行启用 V6_ISOLATED_BOOT_SMOKE 以停用无关后台任务，归档读取本身不依赖测试开关。

## 复验

在 V6_BO 目录使用支持环境代理的 Node、Python Playwright 和 Chromium。将 DAY 设为供应商仍能返回的最近完整交易日。历史日期不能靠改写收件时间复现。每次使用新的目录和报告文件。

```bash
set -eu
: "${DAY:?YYYY-MM-DD}"
work=$(mktemp -d)
mkdir "$work/breadth"
export NODE_USE_ENV_PROXY=1 NODE_USE_SYSTEM_CA=1
node --use-env-proxy scripts/audit-local-breadth.mjs "$DAY" "$work/breadth/$DAY.json"
node --use-env-proxy scripts/prepare-local-market.js "$work/quotes" "$DAY" 000001 600519 600000
node --use-env-proxy scripts/verify-local-close-research.js "$work/quotes" "$work/research"
python scripts/check-close-workbench.py "$work/quotes" "$work/research/observations" "$work/breadth" "$work/report.json"
```

复验脚本使用一次性账户和独立数据目录，退出时停止临时进程。原始行情、用户凭据及账本均不随报告提交。
