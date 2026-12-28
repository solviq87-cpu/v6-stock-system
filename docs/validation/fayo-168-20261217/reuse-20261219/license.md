# 源码与数据许可核验

2026-12-19 UTC 依据 [FAYO #1148 ac68578](https://github.com/solviq87-cpu/v6-stock-system/tree/ac685781c4f1c67c087f2943fe204d590b40b07f) 核对原 MD01、MD02、MD08、MD10、MD17、MD34、MD36、SYS38。核查结果不会给登记源授予权限，也不增加验收数。

- `tsp` 指 [shy3130/tick-stock-panel@1b4514013aa0769b1cd07800998a5a170b8e90e3](https://github.com/shy3130/tick-stock-panel/tree/1b4514013aa0769b1cd07800998a5a170b8e90e3)。按用户更正地址固定。
- `dsa` 指 [ZhuLinsen/daily_stock_analysis@bc82188b023a8f7080d2b6a9392ddd8aba913bd5](https://github.com/ZhuLinsen/daily_stock_analysis/tree/bc82188b023a8f7080d2b6a9392ddd8aba913bd5)。按其 `CITATION.cff` 列明 Zhu、Shi，[DSA: Evidence-Aware LLM-Agent Orchestration for Multi-Market Stock Research](https://arxiv.org/abs/2608.26990)，2026。结论按所列源码核对。

## 先区分工作台、引擎及外部权利

| 代码与证据 | 许可判读与本次处理 |
|---|---|
| TSP `LICENSE`、`CONTRIBUTING.md` §14、`frontend/src/components/OssLicenseDialog.tsx` | 工作台自有 MIT，复制实质部分要保留 Copyright (c) 2026 tick-stock-panel contributors 及完整许可文本。贡献者对维护者的再许可条款、未来协议规划不改变本提交已授予的 MIT。仅核原理，不带入引擎、界面素材或商标。 |
| TSP `backend/pyproject.toml`、`backend/uv.lock`、`packages/tivelo-{contracts,data,extensions,market-cn}/` 各自的 `pyproject.toml`、`LICENSE`、`LICENSE-MIT`、`NOTICE` | 本地四包均为 0.1.0a1，声明 `PolyForm-Noncommercial-1.0.0 AND MIT`。自有实现限许可用途。附加许可覆盖个人学习、研究、回测及本人账户自有资金决策，不含代客理财、企业或收费服务。MIT 权利仅随原有对应材料保留。2026-12-15 的 [4fef00a](https://github.com/shy3130/tick-stock-panel/commit/4fef00a8dbf1b13fc2d84a1b0a1c7e784474a78a) 进一步澄清范围。排除全部四包。 |
| TSP [1ca8b4e](https://github.com/shy3130/tick-stock-panel/commit/1ca8b4ea5b606e4ad746366638971a82653afcfa)、`backend/uv.lock`、[tivelo-backtest 0.1.0a8](https://pypi.org/pypi/tivelo-backtest/0.1.0a8/json) | 查锁内 macOS arm64、Linux aarch64/x86_64、Windows amd64 的四份 wheel，逐份匹配 SHA-256。仅读许可与元数据，无安装或执行。METADATA、LICENSE、LICENSE-MIT、LICENSE-NUM-BIGINT、NOTICE 统一换行后四平台逐文件一致。自有内核同上组合声明。NOTICE 要求超出许可的商业使用另获书面许可，当前工作台明确不提供。原 MIT 材料、原生模块链接的 num-bigint 不改变整包边界。排除本包，不复制、翻译、移植或改名。 |
| TSP `docs/engine-platform/extensions-and-releases.md`、`docs/secondary-development.md` | Tivelo Pro 为闭源个人扩展，普通策略动态复权需 ≥0.1.0a2。未取得签名包及其 `payload/license.json`，不能核实安装版本或自行分发。拒绝引入。 |
| TSP `frontend/public/third-party/lightweight-charts/{LICENSE,NOTICE}`、`packaging/ChineseSimplified.isl` | 图表库 Apache-2.0，保留 TradingView 署名与 NOTICE，另核展示义务。语言包标注第三方译者、网络资源及 Inno Setup 来源，未证实独立分发权限。均未复制。 |
| DSA `LICENSE`、`README.md` 免责声明、`THIRD_PARTY_NOTICES.md`、`src/services/screening/LICENSE` | 根 MIT，Copyright (c) 2026 ZhuLinsen。README 声明学习研究用途，未据此推导数据权利。筛选目录 33 个 Python/YAML 文件带 AlphaSift Apache-2.0 改编头，涉及修订 9f522747caafd3c0b1ddb7e14d5cf44c8580b6cf 和 21814f836af34237818c58c559a002e29dec640d。复制需保留许可、归属及变更说明等。另两份原创例外是 `factor_mapping.py`、`strategies/us_liquid_momentum.yaml`。本次未复制。 |

TSP 后端默认要求以上五个引擎包，工作台 MIT 无法隔离整个运行链。逐个目录统计 `backend/app` 下 91 个 Python 文件直接导入 Tivelo，含回测 29 个、研究任务 17 个，另有间接路径。无直接导入不代表可脱离引擎。FAYO 只保留已有自研计算与核验流程。工作台 Dockerfile 内的外部模型客户端、后端 SDK 和 DSA 多模型调用均不得进入 FAYO 运行依赖，按 `EXTERNAL_DEVELOPMENT_BOUNDARY.md` 核对。

## 与供数直接有关的决策

| 证据 | FAYO 接入判断 |
|---|---|
| TSP `backend/app/services/etf_access.py` 的 `Config.require_access`、`config`、`direct_sources`，`etf_rule_sync.py` 的 `refresh_etf_rules`、`scheduled_etf_rule_sync`，`docs/configuration.md` 192–198、226 行 | 专项源需部署端允许及使用者确认，路由改变时停用旧确认。规则联网有独立开关，发送前再查。仅借鉴权限与路由绑定。该模块导入受限市场包，交易所规则核对限非商业研究。保留 `V6_BO/src/core/data-source-lineage.js` 的 `catalogueIssue`、`sourceLineage`、`resolveUpstream` 防重复上游和默认禁用。MD01、MD08、MD17 暂不能据此增加一个实源。 |
| DSA `data_provider/tickplus_fetcher.py` 的 `_endpoint_ready`、`runtime_status`、`_request` | 端点冷却与成功标志分开，首次成功之前保持未知。请求在明文 HTTP 查询参数内携令牌，异常隐藏 URL 不能保护传输。未执行该请求。只独立采用状态区分，不采用其传输方式。 |
| FAYO `V6_BO/src/core/data-source-readiness-audit.js` 的 `integrationStage`、`ifind-stock-quote.js` 的 `createBudgetedIfindQuote`、`quote-cross-check.js`、`server.js`、`scripts/multi-source-quote.js` | iFinD 保留网关登记并单列已有条件诊断，预算与凭据仍受限，研究结果和公共结果分离。Choice 维持通用网关。MD01、MD02、MD10、SYS38 静态范围补正。独立运行 `data-source-readiness-audit.test.js` 24 项及 `ifind-{free-budget,stock-quote,stock-quote-wiring}.test.js` 40 项，均通过。无新网络调用、授权、提速或盘中覆盖结论。 |
| [上交所网站法律声明](https://www.sse.com.cn/home/legal/) 第三条、[yfinance 文档](https://ranaroussi.github.io/yfinance/)、[Tushare 权限页](https://tushare.pro/document/1?doc_id=290) | 本次实际读取的公开条款显示，上交所允许依声明非商业浏览下载，出售牟利用途需书面许可。yfinance 文档提醒 Yahoo API 面向个人使用。Tushare 分钟、公告等权限分开，积分或 SDK 不等于已开对应权限。无本项目的收费、再分发或高频授权证据，未调用这些行情。深交所、BaoStock 与 AKShare 本轮未取得足以确认预期用途的条款，保留缺口。MD34、MD36 仍须授权及自然盘中回执。 |

## 清单、验证方法与边界

- [目录索引](license-tree.csv) 按固定提交的 `git ls-files` 统计含直接文件的目录，TSP 135 目录 1,956 文件，DSA 156 目录 1,473 文件。按许可文件、NOTICE、第三方声明和源码头识别例外。无额外声明时仅标明根许可初筛结果。标识、截图、业务数据、字体、安装包及其他第三方权利需独立核对。
- [逐依赖清单](license-packages.csv) 2,062 行保留不同包位置、平台、版本和声明上下文。TSP 后端及 MCP 分别核 99、33 条锁定依赖，前端 pnpm 289 条。另查组件声明、构建及模板。DSA 三个 npm 锁分别核 Web 533、桌面 331、站点 440 条。锁文件中同一包名的多份安装独立登记。条目数不能视为独立组件数。
- DSA Python 无上游锁。按 `.github/requirements-ci.txt` 含 `requirements.txt` 以 Linux x86_64 Python 3.11 和 3.12 分别用 uv 静态解析 146、145 条，含 CI，禁止执行安装脚本。对仅源包的 futu-api、pytdx、google-search-results、jsonpath、sgmllib3k、tinysegmenter、feedfinder2、jieba3k，从 PyPI 校验源包摘要后读取 requires.txt 或 setup 声明，在隔离解析中提供依赖元数据。结果是两组可复核候选版本，未证明线上安装或跨平台一致性。核 fxmacrodata wheel 与原 SHA-256。Longbridge 4.5.0 元数据留白，回溯 [v4.5.0](https://github.com/longbridge/openapi/tree/68080b64ee02836e2fec625e9605dc5389abdb17) 核对 Python 声明及许可文本。pytdx 1.72、jieba3k 0.35.1 缺明确版本许可，暂停引入。Remix Icon、OFL、LGPL、MPL 等另核各自条件。
- [构建工具清单](license-build.csv) 读取两仓工作流 24 个不同 Action 标签的当次提交及对应 LICENSE。标签可移动，故记录实读提交。镜像、系统依赖、桌面打包工具无固定产物的单列，未验证镜像层和操作系统全部间接许可。清单中的备查版本不构成锁定或接入授权。
- 仅对上游公开锁文件的隔离副本做依赖健康检查。TSP 执行 `pnpm audit --json` 返回 36 条公告，其中 3 条 critical。DSA 三锁独立执行 `npm audit --ignore-scripts --package-lock-only --json`，Web、桌面、站点按包名分别报 26、23、7 项，critical 分别 2、2、0。两工具计数口径不同。逐包记录 PyPI 公告 ID，含 TSP 的 Pillow 12.2.0、Starlette 1.0.1 和 DSA 3.11 候选的 soupsieve 2.10。上游公告可能变化、重叠或仅影响开发环境，未推断 FAYO 运行受影响。没有自动升级、构建或引入上述依赖。
- 本清单区分作者声明、版本包元数据和实读许可文本，不构成全部依赖商用放行。无上游代码或依赖随本许可审查分发。没有独立业务销账。
