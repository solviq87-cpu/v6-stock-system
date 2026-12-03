# AUD-ACCOUNT-P1-002：半分初始本金在交易后产生未记账差额

所属独立审计 P1，交叉引用 G08；父检查点 `b090a6155de5f00fdc16c817dbf5d04f20d96ebd`。本批同时补齐 P1-001/002 原审计消费者，不另计缺陷或第四阶段完成项。

## 原真实反例与合同

原 `POST /api/research/order-account` 的 initialize 接受 `100000.005`，账户现金、initialCash 和期初证据都保留该值，没有声明或记录舍入。实际买 100 股、10 元、费用 5 元后现金变为 `98995.01`；次日重启并按 10 元全部卖出、费用 5.50 元后现金为 `99989.51`，已实现收益为 `-10.50`。独立十进制核对 `99989.51 - 100000.005 - (-10.50) = 0.005`，没有舍入调整事件；原对账仍 consistent、允许新增敞口。新拒绝断言原代码确实失败 `expected false / actual true`，不是看到 round 就猜测错误。

## 实际修复

- 只对 initialize 新输入增加限额内、正数、安全整数分和原值往返核验；0.01、0.29、100000、1e12 保留原数，新半分/非法输入拒绝且不创建账户文件。不暗中舍入本金。
- 在原 `account-safety-state` 的只读结果增加 `openingAmountEvidence`，只检查已存 initialCash。明确半分或不安全分值为保护依据，原因 `OPENING_CASH_PRECISION_CONFLICT`。旧值、期初、原 hash 和文件字节保留；原 mutate 同一前置保护实际阻止后续写入。仅 EPSILON 级的旧算术表示残差为 `legacy-representation-unknown`，不猜作坏账。缺字段保留 unknown。
- 仍保留原 `internallyConsistent` 所明列的现金/订单/数量结构语义，整体保护应看 status/newExposureAllowed/具体金额证据。原合法旧记录读取不改变，原坏记录仍可诊断。
- 原 `paper-audit` 最终结论只针对金额证据明确 requiresProtection 加失败，不再凭结构 bool 给假成功。原 CLI 对两类保护账户退出 1，原本地只读 paper-service 的 `/api/paper/audit` 返回 503；相同原合法旧档返回 200。普通费用覆盖不足 `PENDING_BUY_BUDGET_UNKNOWN` 不被改称坏账，审计仍可报告结构通过，但 `canTrade:false` 不变。该 HTTP 是原本地只读纸面账户服务，并非新增主站接口或新后台。

## 接线、旧入口与验收边界

原真实消费者为主站编辑权限订单账户 HTTP、原 paper-account CLI、原 paper-audit CLI 和原本地只读审计 HTTP。真实未登录/只读设备负例及账本字节核对沿用原路径。旧半分夹具由未改的 b090 完整后台实际 initialize 得到，为合成数据，没有凭据。

本批只读核对了 `adoptLegacy` 与 `saveLegacy(action=reset/setInitial)`：主站只在权威文件不存在时迁入；已有 HTTP `/api/paper setInitial/setInitialKeep` 明确将金额 Math.round 至整元并返回实际 amt，不能与本次未记账半分混同。reset/迁入保留原归档和来源行为，未增字段输入限制；直接导入历史现金的完整来源/单位合同仍需单独评估。本批不擅自迁移、拒绝或改写这些入口。若原存本金已明确触发只读保护，也不会借普通 reset 改写错误历史。

Node 22.16 新实际消费者 15/15；Node 22.6 加原实验兼容旗，CPU 0,1，21 个受影响及相邻原文件 155/155，失败/取消/跳过/TODO 均为 0，包含原 CLI、只读 HTTP、固定变异与合法旧档对照；`npm run check` 通过。原半分拒绝 0/1、原审计假成功 0/2 的失败回执和修后原始日志随附。最终组合全量、真实浏览器/生产现场另由总管验收，不用这些数字替代整项完成。

本批不修旧金额差额、不替换本金、不新增账本或入出金，不把独立托管/真实券商及设备结果预填成功。旧保护只能在另行授权、有真实证据的修复流程核验后处理。回滚只回程序，不能回滚合法新增数据或把旧错误档案重写成合法；旧程序将失去保护，不是坏账修复办法。
