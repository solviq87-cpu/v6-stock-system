# B02 续核：原历史执行消费者的最小价格档位

缺陷 `S4-B02-HIST-001`，仍归原第四阶段 B02，不另增任务或重复计数。基线 `e4abc680fa61b18c1aef89d9171ecc2ee99149fb`。量化线只读提供线索，由账户线唯一修复；总管负责最终组合与全量验收。

原 `V6_BO/src/strategy/historical-session.js:atLockedLimit` 尚以 `Math.round(reference * (100 ± limit) + 1e-9) / 100` 计算历史开盘界限，未消费此前 B02 已修正的最小一档规则。`market: main`、证券 `600000`、日期 `2026-12-03`、前收/开盘均 `0.02` 时，上下界均得到 `0.02`，平价开盘被错误列为触及涨跌停。原 `research-v2-position-ledger-backtest` 的买入队列因该结果完全不成交。独立冻结输入先执行，新增两条原路径测试均失败，Node 实际 exit 1，见 `account-close.historical-b02-before.log.gz`。

官方证据复用本轮已冻结并重新核对字节哈希的材料，没有抓网页就自动改变规则：

| 证据 | 已核内容 | 原始文件 SHA-256 |
| --- | --- | --- |
| [上交所 2026 规则正文](https://www.sse.com.cn/lawandrules/sselawsrules2025/stocks/exchange/c/10816482/files/e3a3b98e36894edca77841837936e006.docx)，3.3.11、3.3.17 | A 股价格最小变动单位 0.01 元；限幅与基准差不足一档时增减一档，绝对价格低于一档则取一档；适用本轮已核 2026-07-06 生效规则 | `fc922c433438b2636cb631eab25cca405209712acbb6aaded768c45456ff8888` |
| [深交所 2026 正文](https://docs.static.szse.cn/www/lawrules/rule/trade/current/W020260424690713155663.pdf)，3.3.19 | 同上最小档位与价格下界，按其有效日期使用 | `9b66f8b0db70f84a25ef1ccb4ee2351001724e408117552d75f6d8993483c586` |

修复只复用原 `a-share-price-limit.roundToTickCents` 与 `minimumChangeApplies`，**不调用 `rateBpFor`/`exactLimitPrices` 的制度比例表**。仍由原调用者 `limitPct` 确定比例。只有沪深已知代码、原 main/chinext/star 市场及有效日期满足原规则时启用最小档位。明确的 `upperLimit`/`lowerLimit` 保持原权威；原除权参考价继续优先于普通前收。无法表示为安全整数分或整数基点的输入拒绝撮合，不伪造一个近似界限。

本批没有认证旧日期/BSE 的新制度，也不改原 ST 比例、无涨跌幅限制状态、硬风险、15 秒、四连板及下单权限。回归明确保留：2026-07-03/无日期/非法日期、未知代码、无证券身份的最小位移旧行为；BSE 未认证位移行为；原 ST 仍 5%、显式创业板 10% 仍用 10%；一分钱绝对下界、恰好触及界限、明确单侧界限和除权参考路径。

原 Web 研究引擎已经消费 `V6_WEB/src/vendor/historical-session.js`，且原门禁要求它与后台逐字相同。同步这两份；新增 `V6_WEB/src/core/a-share-price-limit.js` 为既有后台纯模块的**逐字镜像**，原测试同时核对两对文件字节相等。无需新包、动态 CDN、try fallback 或另一套公式；没有改变 `V6_WEB/scripts/build.mjs` 或其版本字段。

## 实际回执

Node 最低支持 **22.6.0**（原 `--experimental-require-module` 兼容旗），在 `V6_BO` 执行：

```sh
/home/agent/.npm/_npx/5ca9cbacda008a4c/node_modules/node/bin/node --test tests/phase4-execution-limit-integrity.test.js tests/a-share-price-limit-b.test.js tests/parallel-market-risk.test.js tests/ashare-t1-backtest.test.js tests/fayo-historical-instant-integrity.test.js
```

**76/76**，fail/cancelled/skipped/TODO 均 0。真实原 ledger 测试不是只 import helper：冻结原日历和两分日 K、发原收盘候选、次日排队买 500 股、T+1 卖出、检查费用和净损益为 0、权益守恒 10 元、输入未改。该夹具只验证历史执行语义，不代表任何实际股票价格、成交可行性或策略收益。

在 `V6_WEB` 用同 Node 与兼容旗执行原 `scripts/build.mjs`，实际 exit 0；再执行原 `tests/strategy-research.test.mjs`，**22/22**，各异常计数均 0。只读复用原锁定 esbuild **0.25.12**，没有改依赖锁或安装服务。两组定向共 **98/98**，不是全仓全量回归。

构建后的原 `V6Research.runStrategyResearch` 又在真实 Chromium **156.0.8078.79** 中运行，脚本为本目录 `account-close.historical-browser.cjs`：

```sh
NODE_PATH=/tmp/fayo-stage2/browser-driver/node_modules /home/agent/.npm/_npx/5ca9cbacda008a4c/node_modules/node/bin/node --experimental-require-module docs/validation/fayo-stage4-20261203/account-close.historical-browser.cjs
```

模拟 20 日突破后，原下一开盘消费者于 2026-11-19 以 0.03 买 100 股；收盘止损后 2026-11-25 以 0.02 卖出，费用 0、净损益 **-1**、最终权益 **9**。这是刻意保留的失败研究样本及撮合回归，**不是收益证据**。`autoTrade/liveVerified` 均 false；0 网络请求、0 页面错误、原输入未改。此脚本验证新打包的实际计算路径，不替代正式界面操作、真机或自然交易日验收。

原 Web 分析束从 91,430 增至 **94,852 字节**（+3,422），SHA-256 `38ad3b42906ef60477a6c5d54398a744e003b6b617010f9c2ef0f4d821aaf369`。构建束保存在外部隔离证据目录，核对哈希后仅恢复本轮改写的单个 tracked 生成文件；不把中间分支产物冒充最终集成产物。原 WorkBuddy 2 MiB 门禁没有放宽，由总管在准确最终组合 SHA 重建与核验。固定数量的原整数档位运算不新增扫描、队列或供应商请求，未声称测得线上延迟/长期资源曲线。

原始 before、Node 22.6、Web 单测、原 build、Chromium 日志均压缩保存，机器回执及所有源码/日志哈希在 `account-close.historical-b02.json`。完整后台、正式双端操作、准确组合 SHA 全量与实际发布尚由总管统一执行；无生产配置/用户账户读写、真实交易、真实通知或付费操作。

回滚：撤销本批两份 session、Web helper 镜像及对应测试并重建原 Web 束；不回滚合法新账户、通知或研究档案。保留原 generic helper 的前次有效 B02 成果，不以回滚本消费者为由退回旧错误公式模块。
