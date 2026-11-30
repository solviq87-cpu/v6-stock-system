# 人工成交与实际持仓模块交接

日期：2026-11-30。开发基线：`3eb96d9`。本文件只记录人工成交账本、实际持仓投影及研究导入适配的开发和验证；服务器集成、推送、全量回归和部署由总管另行汇总。

## 复用的唯一事实来源

扩展现有 `V6_BO/src/core/manual-decision-loop.js` 和原 `research-workspace-store` 的 `manual-loop` 追加记录。没有建立第二本成交账本，也没有从推荐、推送或旧 HD 状态推导真实买入。原冻结、成交、作废、对账、复盘、重开、候选验证功能继续保留。

`V6_BO/src/core/confirmed-position-projection.js` 是纯投影：从原账本的有效用户确认成交重建实际持仓、批次、成本和持仓期。原私有目录权限、哈希链、落盘、`expectedRevision` 比较交换、进程间锁及写入授权检查继续生效。浏览器刷新与服务重启不依赖浏览器状态；真正线上持久盘恢复仍须在部署环境验收。

## 新增及扩展接口

所有账本写操作继续通过 `manual.execute(root, input, options)`，保留 `requestId`、`expectedRevision` 和服务端写入授权。服务器从自己的真实候选快照选择冻结计划；本模块的纯函数校验不替代服务器来源白名单。真实 HTTP 已验证：新 `/api/participation-lifecycle` 的 `freeze` / `revise` 仅接受候选引用，旧 `/api/research/manual-loop` 拒绝浏览器直接调用 `freeze-participation` / `revise-plan` 传入价位。

| 操作 | 输入和结果 |
| --- | --- |
| `freeze-participation` | 接收完整 `participationPlan` 和可选 `shares`。不提供数量即保存 `null`，不生成仓位。返回 `recordId` 为后续操作使用的人工计划记录 ID；业务 `participationPlan.planId` 保持独立。 |
| `revise-plan` | 接收人工记录 `planId`、新 `participationPlan`、`reason`；追加版本，不覆盖旧计划。禁止同版本改写、换股、提高参与上限/不追高线、放宽止损和持仓中无限延长期限。 |
| `fill` | 沿用 `reference`、`side`、`quantity`、`price`、`fee`、`executedAt`。跨计划同成交号同内容复用已有记录，不重复累计；不同内容拒绝。已作废号不能重新占用。 |
| `correct-fill` | 接收 `planId`、`fillId`、完整更正后 `fill`、`reason`；追加更正事实，保留原记录、成交 ID 和实际持仓 ID。修改后重新演算全部分配，越卖等不一致在写入前拒绝。 |
| `void-fill` | 继续原作废语义，保留历史。作废第一笔买入时，尚存批次沿用本期持仓 ID，避免重置保护边界。 |
| `corporate-action` | 接收 `adjustment`：`reference`、`positionId`、`effectiveAt`、`priceFactor`、`quantityFactor`、`cashAmount`、`basisFrom`、`basisTo`、`evidence`。明确记录价格/数量换算与用户实际确认现金；不猜测税费或零碎股结算。 |

冻结计划完整保存 `fayo-participation-plan/v1`。资料不足的观察计划可以保存缺项与 `null`，不补造有效期、信号、价位或风险边界。带 `termsHash` 的计划校验完整性。

## 实际持仓、成本与可卖数量

`view()` 返回 `positions` 和 `activePositions`。同一私有账本内，同一股票的多个策略归并为一个实际持仓期；全部清仓后重买生成新 `positionId` 和新期次。每笔成交保留其人工计划记录、业务计划 ID 和实际冻结版本，策略重复推荐不会产生重复成交。

剩余成本和部分已实现收益采用 FIFO，并分摊实际买入费用；金额以整数分保存。分批买入、减仓、清仓、重买及跨策略卖出均以同一事实源重演。`settlementFills` 将跨计划实际分配带回原对账流程，不复制实际成交。另一计划的卖出更正影响原复盘时，保留历史并将 `reconciliationCurrent` / `reviewCurrent` 标为过期；旧结论不能继续用于新的候选验证。

持仓主要字段包括 `quantity`、`costCents`、`costPrice`、`fees`、`realizedPnlCents`、`openedAt`、`closedAt`、`lots`、`planRefs`、`fillRefs`、`period`，以及 `userConfirmed:true`、`brokerVerified:false`、`canTrade:false`。`planRefs` 是带 `recordId`、`planId`、`planVersion` 的对象；不是只有代码的无版本关联。

可卖数量逐批次依据冻结证券分类和冻结交易日历计算。沪深 A 股使用已明确覆盖 SSE/SZSE 的日历估算 T+1；北交所日历无覆盖、未知品种、日历缺失或休市状态均返回未知及原因。日历仍为 `sourceAuthenticated:false`、`tradeEligible:false`，估算数量不构成执行许可。用户自报实际当日卖出仍保存为实际声明，并显式记录 T+1 偏差，不把已发生记录改写成合法成交。实时停牌、涨跌停、跳空及流动性限制由监测层补充。

## 与监测层的边界

提供本期首笔实际买价 `entryPrice`、本期实际买入成交最高价 `maxConfirmedPrice`、`lastFillAt` 和批次明细。这里没有买入前 K 线高点。行情形成的单调高点、止损事实、利润保护线和消息状态由既有后台监测层持久化。

公司行为输出 `priceAdjustmentRevision`、`currentPriceFactor`、`adjustments`，包含确认时间、生效时间及明确换算比例。拆股保持经济成本，并换算本期实际成交参考价格。无法精确表示为整数股的变换拒绝，等待用户提供真实结算事实。监测层对迟到换算或成交更正引发的基准不一致应降级并保留既有风险边界，不能自动放宽。

## 与策略研究的连接

继续使用 `V6_BO/src/research/shortline-manual-import.js`。新参与计划导入验证原冻结版本、完整性、实际成交绑定版本、原始信号时点和精确对账。未填写计划数量时，数量纪律记为资料不足；不编造上限。

只有单计划、单持仓期、无公司行为且实际交割逐字段匹配的闭合记录进入原单策略研究样本。跨计划 FIFO、多次重买及公司行为仍保留实际持仓与复盘事实，并明确标为复杂归因尚未认证，不重复计入某策略收益。真实成交更正会撤回旧研究样本，重新准确对账后再导入。输出保留 `performanceValidated:false`、`attributionCertified:false`，工程功能通过不代表策略盈利能力成立。

## 实际测试记录

2026-11-30 在 `V6_BO` 执行：

```sh
node --test tests/confirmed-participation-ledger.test.js tests/participation-manual-import.test.js tests/shortline-manual-import.test.js tests/manual-decision-loop.test.js tests/manual-decision-loop-http.test.js tests/fayo-r-manual-write-authority.test.js tests/evolution-workflow.test.js tests/evolution-statistics.test.js tests/fayo-evidence-continuation-backend.test.js
```

结果：**143 项通过，0 失败、0 跳过**。这是相关模块回归，**不是工程全量回归**。本组新增 19 项成交/持仓检查和 5 项导入检查；其余为原有相关测试。覆盖同股多策略、部分成交、整数金额、费用、逐批次 T+1、未知品种/日历、跨计划成交幂等、清仓重买、更正/作废、明确除权、复盘过期、真实双进程并发、重启重读、损坏拒绝、原 HTTP 私密权限与原研究链路。

另新增 `V6_BO/tests/participation-ledger-monitor.test.js`，将真实人工账本投影与监测层联合测试。第一轮复核 6 项中 4 项通过：精确浮盈与风险不改持仓、真实成交绑定旧版本恢复、及时换算只执行一次、迟到公司行为降级。2 项反例已交总管实际修复：冲突的证券代码别名被错误接纳；实际首买时点更正到已观测高点之后仍沿用旧高点为有效持仓依据。第二轮重测 **6/6 通过**。总管的修复对既有成交更正/撤销记录保存基准争议，持续降级而保留旧风险边界；新增正常成交不自动视为更正。

新增 `V6_BO/tests/participation-lifecycle-http.test.js` 后执行：

```sh
node --test tests/participation-lifecycle-http.test.js tests/participation-ledger-monitor.test.js
```

结果：**9 项通过，0 失败、0 跳过**（3 项真实 HTTP 集成检查 + 6 项账本/监测联合检查）。HTTP 使用原 `v6-studio-fixture` 的真实服务器隔离副本、原权限与外网阻断，不替换生产处理函数。检查包括：

- 仅编辑者读取、私密缓存标记、查询参数拒绝、跨站写入拒绝、字段白名单及体积上限；新入口按服务器已有候选冻结/修订，旧入口不能传入完整计划绕过来源校验。
- 冻结成功后实际监测将同一候选从等待回调降为观察，原请求重试仍返回同一保存记录；修订成功后推进时钟 2 秒，原请求重试仍返回同一版本，不因重算创建时间冲突或生成第三版。
- 参数保存、修改历史、比较交换、同请求重试与内容冲突；真实两次部分买入、实际费用、更正后精确成本及立即回读；保存参数不改写既有冻结计划。
- 持仓静音/锁仓即时回读；在同一个临时持久目录实际终止原 Node 服务并启动新 Node 进程，重新登录后完整恢复计划、真实持仓、成交更正、参数和偏好，旧请求仍幂等。
- 其他配置更新推进监测修订号后，只需 GET 最新 `monitor.revision` 即可直接保存持仓偏好，无需等待下一次监测。
- 用户撤回计划的比较交换、跨时间重试、同请求内容冲突、`signalUpdates` / 历史回读、撤回后失效状态及服务重启后恢复；撤回不生成成交。

另将原 `manual-decision-loop-http.test.js`、`fayo-r-manual-write-authority.test.js` 与以上两个新集成文件合跑，**29/29 通过**。随后补充候选状态变化/时间推进的两项重试场景及最新修订号保存场景，再次运行新 HTTP 文件，**3/3 通过**。上述结果是各条命令的实际执行范围，不把同一测试的重复运行累加成工程测试数量。

## 修改文件与未验证范围

本组代码文件：`V6_BO/src/core/manual-decision-loop.js`、`V6_BO/src/core/confirmed-position-projection.js`、`V6_BO/src/research/shortline-manual-import.js`。新测试：`confirmed-participation-ledger.test.js`、`participation-manual-import.test.js`、`participation-ledger-monitor.test.js`、`participation-lifecycle-http.test.js`。

未验证：券商真实性/成交来源认证、真机飞书送达、线上连续后台运行、线上部署节点持久盘重启、全证券规则覆盖及策略前向效果。隔离本地服务的实际进程重启恢复已经通过，不替代线上验证。没有增加券商下单能力，没有发出真实通知。本组未独立提交，分支、最终合并提交号与整体检查记录由总管交付。

## 旧 holdings.js 兼容修复

最终复核发现，旧资产簿仍把近十日高点当作用户持仓高点，并可能外发“回撤止盈”。本组修改 `V6_BO/holdings.js`：

- 近十根 K 线高点及回落幅度保留为 `历史高点回落观察`，明确可能发生在真实建仓之前。该观察为 `quiet:true`、`canNotify:false`、`blocksAdding:true`，保留阻止盲目加仓的风险证据，不触发本期利润保护。
- 原固定止损、减仓、止盈参数和编辑功能保留。固定止盈提示独立于历史回落观察，避免历史形态关闭用户已配置的阈值。所有旧资产簿估算标为 `recordKind:'legacy-declared-estimate'`、`userConfirmed:false`、`brokerVerified:false`；通知明确“申报估算（未经逐笔成交确认）”，没有声称实际获利、实际卖出或费用已核对。
- `compute()`、`verdict()`、汇总和持仓条目区分申报估算与确认成交。保留旧 `drawdown` / `hiRef` 显示兼容字段，同时提供 `drawdownBasis:'historical-last-10-bars'`、`historicalDrawdownPct`、`historicalHigh` 和 `holdingDrawdownPct:null`。
- 新依赖 `confirmedPositionContext()` 同步读取原成交持仓投影，约定返回 `{status:'available',positions:[{positionId,symbol,quantity,userConfirmed:true}]}`。同股存在实际有效持仓时，旧资产簿继续显示原风险事实，但标记由 `confirmed-participation-monitor` 负责外发，旧 `watch()` / `checkNow()` 不重复发送。发送前再次核对归属；真实持仓来源损坏或未知时暂停旧外发，不自行接管。未注入时保留旧模块兼容，服务器实际注入由总管完成。
- 静音、锁仓、原推送窗口、原去重、原持仓编辑与保存行为保留。

新增 `tests/legacy-holdings-participation.test.js`，并将 `tests/phase4-holdings-add-risk.test.js`、`_test_take.js`、`_test_fix0929.js` 中要求“买前历史高点自动回撤止盈”的旧断言更正为更严格的新语义，保留全部原检查数量。原 `_test_take.js` 改为临时资产簿，避免读取用户实际存储。

实际执行结果：

| 命令/范围 | 结果 |
| --- | --- |
| `node --check holdings.js` | 通过 |
| `node --test tests/legacy-holdings-participation.test.js tests/phase4-holdings-add-risk.test.js tests/holdings-save-durability.test.js tests/holdings-push-state-startup.test.js` | 22/22 通过 |
| `node _test_take.js` | 8/8 通过 |
| `node _test_holdings_push_privacy.js` | 62/62 通过 |
| `node _test_holdings_watch_gate.js` | 17/17 通过 |
| `node _test_fix0929.js` | 18/18 通过 |

第一轮运行 `_test_priv_channel.js`，结果为 **46 通过、4 失败**。失败均位于旧验证码处理函数的源码定位断言（私密直投、缺配置拒发、副本拦截、实际回执），持仓隐私部分通过。为了区分回归与原有失败，使用 `git show 3eb96d9:V6_BO/server.js` 的原始字节替换测试中的服务器源码读取，其余测试环境不变，再次得到相同的 **46 通过、同样 4 失败**。基线服务器 SHA-256 为 `5fbbcbd4bb52812e38fd7d50b260abd1963d220912ca86db8731936550f4a9d5`。

随后按总管授权维护这份旧测试，先核查当前真实调用链为 `pushVerifyCode → feishuSecurityQueue → createFeishuSecurityQueue/createQueue → feishuProbeSend`。旧断言寻找已被私密安全队列替代的 `feishuProbe(feishuSecId...)` 直投和同步 `return true` 文本，导致同一过时锚点连带四项失败。只修改 `V6_BO/_test_priv_channel.js`，未改验证码生产逻辑；保持 **50 项检查数量**，将原 OTP 检查组改成执行从当前服务器提取的三个真实入口及真实安全队列，只隔离最终运输和共享发送时隙。

修订后实际执行 `node _test_priv_channel.js`：**50 通过、0 失败**。等价并加强的断言验证：确实调用私密原运输入口；未配置和副本不入队；排队后角色、授权 epoch、持久配置修订、私密通道修订或挑战撤销均在真实运输前阻止；接受/拒绝/网络异常/矛盾回执分别返回网关受理、失败或未知；所有路径不公共兜底，不把网关受理当设备送达，日志不包含验证码。此结果只代表该门禁已修复并通过，工程全量检查仍以总管实际记录为准。

## 远端浏览器回执后的对账语义修复

候选 `1e44052` 的原生 CI 10,512/10,512 通过，但真实 Chromium 在原人工执行闭环脚本等待“不一致不能完成复盘”时失败。根因是 `reconciliationCurrent` 原来把“依据仍对应当前成交”与 `matched` 混为一谈，刚保存的不一致记录被错误解释成旧依据。

现在 current 只表示成交哈希仍相同；`reviewCurrent`、`reconciled` 状态和原复盘写入继续要求 matched 与 current 双条件。研究导入器原本就分别检查匹配结果和当前成交哈希，没有放宽。真实 HTTP 回读调用原 UI 渲染，验证 exact 原提示、没有复盘按钮、422 拒绝且日志无新事件；当前但不一致记录不能导入研究。

原浏览器三组视口还复用了同股同日买卖，后续买入会追溯插入已经清仓的旧期。仅把夹具调整成 2026-11-12/13、11-16/17、11-18/19 三个不重叠交易日对，保留所有原浏览器断言，不增加超时、不放松真实期次。真实 HTTP 验证三个独立 `positionId`，每期真实申报净额均为 8,900 分，不一致对账均不能复盘。

六组相关检查实际 73/73 通过；新增或加强的三个关键回归在旧代码失败、修后通过。这里的定向和轻量 DOM 证据不能替代新提交自己的 Chromium 回执；完整远端记录见本轮 `first-remote-ci` 及 PR #644。
