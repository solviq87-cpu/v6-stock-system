# 10号闭环 40卡组装裁决 + marketFrozen 误杀修复（2026-12-19）

本地源 `~/workspace/fayo-frontend-wiring-src`，只 #1149，
未推送、未合并、未部署、不签收，零新增费用。
绑定 C01–C40 编号不换任务；登录真实回包列外部，不伪造。

## 本批闭环动作

1. **判定真源修复** `muse-wiring-state.mjs`：契约业务标志
   窄豁免 `marketfrozen`（C03 七池契约字段，行情冻结/非交易
   时段快照≠账户锁定）。`marketFrozen:true`（含归一变体、
   嵌套包装、`status:'market-frozen'`、行级）不再整包误判
   `locked`；`locked/accountFrozen/frozen/status:'frozen'`
   真锁定不变，同包另有真拒绝仍拒绝。先例同
   `valuationStatus` 窄豁免口径。
2. **C03 供数恢复** `muse-real-cards-d.mjs`：
   wash-trend/shortline 恢复 `marketFrozen:true`（12-18 收盘
   冻结快照如实），计入 adapter 元数据单列。离线实核两实例
   均计 valued（`/api/wash-trend marketFrozen`、
   `/api/shortline marketFrozen`）。
3. **逐卡组装裁决** `adjudicateCardAssembly(cards)`：
   真正完整须全指标有值且 `responseVerified`；adapter 全
   有值只算离线组装完成；有值未满列缺失/未判定为最后一步；
   零有值有契约=外部登录真值；无契约=待补契约。
   `runBatchD` 已带 `adjudication` 输出。

## 40卡裁决（D批实测基数 + 本批 +2 实例）

指标实例：有值 108→**110** / 缺失 181→**179** / 未判定 8
（297 实例）；C03 有值 19→**21/65**、缺失 44→42。
真达 8 卡不变，全指标仍仅 C05。

| 类别 | 卡数 | 卡 | 差最后一步 / 外部 |
|---|---|---|---|
| 真正完整 | **0** | — | 真实后端回包逐卡 0/40 |
| 离线组装完成 | 1 | C05 全局搜索 5/5 | 登录 `/api/search` 真实回包核验 |
| 组装中 | 7 | C01 14/27、C02 14/20、C03 21/65、C06 22/25、C07 3/21、C17 14/20、C38 17/28 | 见下 |
| 外部登录真值 | 14 | C08/C09/C11/C12/C13/C15/C16/C18/C23/C24/C25/C33/C37/C40 | 持仓/风控/推送/身份/设备/配置/研究/决策/证据后端回包，公开源无 |
| 待补契约 | 18 | C04/C10/C14/C19/C20/C21/C22/C26/C27/C28/C29/C30/C31/C32/C34/C35/C36/C39 | 主工程补字段契约后才能逐指标判定 |

组装中最后一步：
- C06（最近）：`paperHidden` 后端配置 + amount/quoteAt
  未判定，差 3 项。
- C01/C02/C17/C38：state 其余字段（snapshotSchemaVersion/
  sessionRole/closeSession/configRevisionHint）+ diag 后端
  快照/诊断真值；margin 深市同日出数后升双市（仍缺北交所）。
- C03：quant/auction/intraday 三池成员资格、preseal 11、
  timing/cycle 形状、hit id/text 策略命中真源；
  marketFrozen 其余 3 路由（quant/auction/intraday 样本池
  未喂、preseal 未供）随池真源一并解锁。
- C07：配置/持仓/助理通道后端真值 18 项。

## 外部清单（不阻塞其余组装）

- 登录真实后端回包逐卡（40卡共同最后一步，解除条件：
  正式入口登录会话取回包逐卡复跑）。
- 18 卡字段契约（主工程补）。
- 深交所两融同日出数（时间外部）。

## 口径

- **真正完整 0 卡，326 转完整 0、还剩 326 项**，正式签收
  453/1229 新增 0。本批消除共同阻断（marketFrozen 整包
  误杀）并恢复 2 实例供数，不冒充任务转完整。
- 验证：`muse-real-cards-d` 5/5（含真锁定反例、裁决分类），
  关联 hub-shape 合跑 18/18，closure-batch15 +
  batch71-envelope + architecture 23/23。未跑全量
  （并行线同目录改动中，中央攒批）。
- 未验：真实后端回包、正式入口登录、真机、盘中、飞书实发。
