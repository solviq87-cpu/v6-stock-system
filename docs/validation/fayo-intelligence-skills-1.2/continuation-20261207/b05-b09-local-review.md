# 原 141：B05 / B09 交叉审查及限定修复

## 结案建议

- B05 保留黄色。原剩余条件为双端全部相关卡片与正式模拟账户；本轮验证了一条真实批准模拟成交、估值、原执行清单和持久日报链，但未覆盖全部价格表面的双端渲染。
- B09 保留黄色。原同口径成员排序/分块/请求键复用改动合理；物理 TLS 测试声明的是同进程原消费链，跨进程共享与限额仍未解决。

## B05 确认的真实缺口

原 server.js 的 paperPrices 无口径过滤地按 stocks→trendPool→candidatePool 覆盖价格。真实隔离 HTTP 在原 pool 权威账户批准 100 股 × 10 的模拟成交后，未复权原报价为 12，候选池 qfq 历史信号为 8；GET /api/paper 实际返回 lastPrice=8、marketValue=800、valuationKind=observed-price。成交账本本身仍为 10。

新增原生反例使用原 preparePlan→executePlan，以真实生成的冻结计划与唯一权威账户完成 10.4 模拟成交，随后同样复现 qfq 信号 8 覆盖未复权报价 12。父源码新增测试 0/2，通过后 2/2。

## 限定改动（已经冻结）

仅修改 V6_BO/server.js 的 paperPrices 和 paperSnap：

1. 复用原 assertUnadjustedExecutionPriceBasis，拒绝显式 qfq/hfq、矛盾复权别名；原来源门禁拒绝撤回、冲突及非法时点。
2. 原报价和旧信号并存时按原 quoteAt 保留较新观察，不能仅因遍历较晚而被旧信号覆盖。
3. 估值 Map 携带所选行的独立标量投影，paperSnap 不再按“数值相等”误认成另一条复权/历史来源。
4. 原没有时间/口径的旧记录仍保持 unknown。原 readOnlyBackup 的未复权显示合同保留，但原成交权限、资金风控和风险执行门禁不变。无有效行情时仍是原沿用估值/成本参照，原历史不改写。

新增 V6_BO/tests/fayo-b05-paper-valuation.test.js。使用已有 v6-studio-fixture，只在临时 serverSource 注入上游事实；生产无新入口。通过原密码会话、计划准备与批准成交，再核对 /api/paper、/api/paper/ledger、/api/paper/execution-score、原 report store 和 /api/paper/execution-report。成交始终 10.4、当前未复权估值 12、qfq 信号 8 不混用；当前观察撤回后显示原沿用值 10.4、原时间未知，不借历史信号填补。全部读取后原账户字节不变。

测试跨过原编辑会话一小时上限后按原口令路由重新登录；没有延长或绕过授权。

## 现有双端 / 正式账户调用路径

| 表面 / 消费者 | 原路径 | 本轮范围 |
|---|---|---|
| 手机 / 电脑共用行情投影 | buildDashboardState / buildMobileDigest → dashboardView → currentCardQuotes | root 的 HTTP/浏览器验证，实际当前与历史行分离 |
| 首页候选、精选、量化、泛记录、复盘池卡片 | market.js stockCard → stockPriceReadout → projectCardPrices；review-pool 复用 stockCard | 同一原组件；已有浏览器仅部分页面 |
| 接力明细卡片 | market.js detailedStockCard → stockPriceReadout | 共用计算，未独立完成全部双视口渲染 |
| 指数和证券研究 | market.js 独立指数 ticker / 指数历史；原 stock panel 日 K；opportunity-stock / stock-timeline | 有独立历史及复权标签路径，本轮未全渲染 |
| 申报持仓 | operations.js 申报资产估值、成本、股数、估算盈亏 | 与原模拟账本分开，本轮未全渲染 |
| 正式模拟估值 | paperPrices → paperEquity / paperSnap → /api/paper、/api/state → operations.js | 已修复并以真实批准计划 HTTP 验证 |
| 正式模拟成交与成本 | paper-application-service → projectLegacy → paper-unified-view → /api/paper/ledger | 本轮确认成交与估值分开，原账本字节不变 |
| 风险与计划保护 | paperAuthorityQuotes → 原风险 / 计划消费者 → risk-workbench-view | 执行使用独立原报价门禁；本轮原回归覆盖，不代表全 UI |
| 原日用清单与持久日报 | 原已批准计划 + 原 book → paper-execution-checklist / report store → execution-score / execution-report | 本轮确认同一原 eventId、成交价、账本 fingerprint |
| 回放和手工记录 | evidence-workbench、manual-loop 原时间 / 事件 / 成交字段 | 独立历史与人工记录合同，本轮未全渲染 |

## 验证

Node v24.22.3。以下 12 文件组合原生 98/98，0 fail/cancel/skip/TODO：

```sh
node --test --test-reporter=tap \
 tests/fayo-b05-paper-valuation.test.js \
 tests/paper-original-quote-time.test.js \
 tests/paper-authority-quote-time.test.js \
 tests/paper-coherent-row.test.js \
 tests/paper-use-consistency.test.js \
 tests/account-price-ingress-contract.test.js \
 tests/market-consumer-contract.test.js \
 tests/paper-fill-evidence.test.js \
 tests/paper-decision-plan.test.js \
 tests/paper-decision-plan-http.test.js \
 tests/decision-evidence-server-contract.test.js \
 tests/quote-freshness-bj.test.js
```

node --check server.js、node --check 新测试、git diff --check 均通过。一次中间组合发现原 readOnlyBackup 估值显示被过度限制，随后在原估值读侧恢复该合同；旧测试未修改，权限仍拒绝。最终 98/98。

原始 TAP：

- b05-valuation-before.tap：SHA256 9eb0d90e021df227b24d7054054f214bbb24be52210df02ee0582bbeb8e537a7
- b05-valuation-after.tap：SHA256 dc577021f06bac3279d464454d796017b98dfeb18568aa4bce3e4f4e6a24e450

冻结时文件 SHA256：

- V6_BO/server.js：ed429e6a7a63fc69e692415a807c4d8edd9b950f101a95f95d3203abdf2acc95
- V6_BO/tests/fayo-b05-paper-valuation.test.js：c4f6b3584930d3a6eac4715cff5a70ede3d08196f60d54f11cfb1bcfaa1b02f7

未提交、未改总台账 / 配置 / HANDOFF / DEPLOYMENT，未触碰外部交易、通知或供数。本笔记是交叉审查与集成材料，不是正式验收回执。
