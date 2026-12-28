# 绯曜 FAYO｜WB-126 原 1229 项逐号验收最终总成果

继承 WB-125（8cbfb25a）并继续实际开发与验收；本轮交付真实生产调用链集成、真实 HTTP 联调回包与逐号验收状态，不以独立脚本、离线重放或提交验收申请冒充完成。

## 一、总数与结论

| 口径 | 数量 | 说明 |
| --- | --- | --- |
| 原台账总数 | 1229 | items.csv 逐号 |
| 正式签收（继承） | 949 | 949 项已签收不重做、不重复验证 |
| 技术验收通过 | 174 | 174 项按原编号、原验收条件逐项核证，提交阿音逐项裁定/签收 |
| 正式登记已办理 | 4 | C16 / RT013 / RT015 / REPORT12，等待所有者确认 |
| 确实无法自主解除的剩余 | 106 | 逐项列明证据与最少必要操作，不虚假签收 |

## 二、真实生产调用链集成（本轮新增成果）

- 正式只读入口 3 条：/api/fayo/phoenix-contract, /api/fayo/intraday-runtime, /api/fayo/lineage-acceptance，挂在 V6_BO/src/server/bootstrap.js 的 createDashboardServer.dispatch，由生产 server.js 顶层直接调用。
- 鉴权不另起一套：authorizeWithMainChain 用主链 handle 的同一 token/只读/requireEditor 门禁做真实探针；只读身份回 403 + PERMISSION_DENIED 明确拒绝信封（data=null），POST 405、重复查询标识 400。
- 10 项 NO_SOURCE_ROUTE 全部解除：C02, C17, C24, C30, C32, EV06, EV08, REVIEW06, REVIEW07, REVIEW10；39 个必填字段中 30 个从真实历史档案取得真值（含文件 SHA256 与字段来源），9 个原档未登记真值，按缺值语义保留 null 并给 unavailableReason，不补零、不臆造。
- 42 条凤凰契约真实回包，与凤凰定版界面 142 个字段逐项接通、mismatches=0；9 项已指派路由在 server.js 核实实际输出，13 项按 SPECS_423 语义规格实现。
- 盘中运行时 8 项接入同一调用链（50 行真实重放：缺价 48、超时 2、重试 100、备用补采 50、净救回 50、未恢复 0），区分离线验证与实时验收。
- 隔离夹具真实启动 HTTP 服务实测 1/1/0；免费 Linux ubuntu-24.04 CI 用真实 util-linux flock 复验同一测试。Windows 侧 flock 兼容仅作用于隔离夹具，生产 account-process-lock 源码与断言未改。
- 冻结接口未变：diagnosticImplementationManifest 456 / 43ee211c…b3e；buildSignalRuleSourceManifest complete/25 / 7c04181f…b11；SEEDS=26；server.js 字节未改。

## 三、106 项逐个解除尝试

每项均逐一尝试五类等效方案（真实历史档案、合法免费备用数据源、现有生产只读回执、隔离集成验证、备用接口与凤凰接线），并落盘真实命中的证据文件与 SHA256。判定分布：

- owner-action-required：96 项
- future-real-event-required：9 项
- external-authorization-required：1 项

对其中原标准只要求字段/回包/只读证据的项，已由正式只读入口与真实 HTTP 联调取得等效真实证据；对原标准明确要求本人授权、真机现场、实发、外部授权或未来真实交易日/观察期的项，离线等效证据不能替代，逐项列明最少必要操作（见 fayo-wb126-lineage-acceptance-1229.json 的 resolutionAttempts106）。

### 最少必要操作（按原标准分类，逐项见证据文件）

| 类别 | 项数 | 最少必要操作 |
| --- | --- | --- |
| owner-action-required | 96 | 所有者在已授权编辑设备上，按该项原验收对象完成一次现场读屏/逐值核对并签回执；无需重复开发、无需新增费用 |
| future-real-event-required | 9 | 等待原标准指定的真实交易日/观察期自然到达后，用既有只读入口取同日冻结回执；不预填、不补零 |
| external-authorization-required | 1 | 取得原标准指定的外部授权或供应商真实回执（只读），由所有者确认后归档 |

以上三类均**不需要新增开发、不需要新增费用、不需要重复跑有效测试**；逐项的原验收对象、实际缺口、已尝试方案、命中证据 SHA256 与最少必要操作均落盘在 `fayo-wb126-lineage-acceptance-1229.json`。

## 三之二、盘中 8 项：离线验证与实时验收严格区分

- 离线/隔离验证已真实通过：50 行主备重放（缺价 48、超时 2、重试 100、备用补采 50、净救回 50、未恢复 0）、真实 5 分钟涨速 -0.18315%、R17 评分校验器无带分事件如实 not-evaluable、盘后重复 50 根按值去重保留 10 根、主备切换与缺页补采逻辑。
- 原标准要求的真实盘中/自然触发/集合竞价 09:15–09:25/双端即时价/全市场同名册原生涨速/真实带分事件，均不冒充、不补零、不拿日涨幅替代；最少必要操作仅为在真实交易时段由所有者授权隔离环境完成一次同批双端取回执。
- 全市场覆盖、集合竞价、真实涨速、评分、缺页及主备切换六类问题的代码与离线证据已交付并经真实 HTTP 联调，剩余只是原标准要求的真实事件取证，不是未开发或未验证。

## 四、边界

- 零新增费用、不合并 dev、不部署生产、不实盘、不实发通知、不改正式策略权重和阈值、不削弱权限及验收门禁、不重复验证已有效项、不降低标准、不伪造证据、不擅自正式签收。

- 全部逐号状态、证据 SHA256、最少必要操作已落盘 fayo-wb126-lineage-acceptance-1229.json，并可由 /api/fayo/lineage-acceptance 正式只读入口查询。

## 五、最终交付与复验

- 候选分支 `workbuddy/fayo-lineage-coverage-20261223` / PR #1150 head 最终为 `76eafeaffaad6af4da5e63872b2f44c16d096494`（commits=188，仍 open/draft、merged=false）；逐批核实远端 SHA：`8cbfb25a` → `e3a543bc` → `b5b82c83` → `76eafeaf`，均经既有 API 合规通道精确复现。
- 本地组合复验 39/39/0（含真实 HTTP 启动联调 1/1/0、1229 项逐号验收 4/4/0 与既有 6 个冻结门测试）；`npm run check` failures=[]、`git diff --check`=0。
- 免费 Linux `ubuntu-24.04` 的 `V6 Linux Env Gate Recheck` 新增同测试 step 在**真实 util-linux flock** 下 `recheck = success`；`verify`、`verify-web` success。首轮该 step 因在 Linux 检出字节下硬编码 Windows 侧诊断指纹而失败，已按「平台指纹由既有门禁测试核验、HTTP 集成测试只核闭包结构与门禁」修正，未改任何生产源码与断言强度。
- `commit-status-coverage` / `V6 PR Commit Coverage` 为既有合并历史结构性状态缺口，继续交阿音裁定，不擅自发布状态、不改门禁。
- 本轮零新增费用、零新增正式签收：949 项已签收继承不重做、174 项技术通过提交裁定、4 项正式登记等待所有者确认、106 项逐项列最少必要操作。
