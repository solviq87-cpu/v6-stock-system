# 任务B：329 逐项语义 + 306/FD235 挂载深化 + 1229 全量口径（2026-12-18）

口径：不合并、不部署、不操作真实账户、不发真实通知、零新增费用。正式签收归主工程。
generic/missing 不计入完成；partial 不冒充 full；executed 只表示判定程序跑完，不等于正式验收。

## 红方反例（整改前）

- 329 编号只映射 43 类通用 handler。同载荷喂兄弟编号输出无区别：
  rolePermission 103 条中 53 条同载荷 executed；strategyHealth 40 条中 29 条；
  reconcileLedgers 35 条中 16 条；radarEvents 27 条中 25 条；judgeEvidence 14 条中 12 条；
  classifyState 10 条中 9 条。入参不校验该编号业务语义（无 action 标识的双账载荷可让
  holdings.add/update/remove 等多条同时 executed）——贴编号成立。
- 字段渲染无校验：FD235 count="abc"、FD239 marketFrozen="yes"、FD242 snapshotDay="20261340"
  均 present=true 原样展示；count=999 与 items 1 行不一致不标记。

## 蓝方整改

### 高风险模块逐条 handler（171 条）
文件 `V6_BO/public/nova/muse-wiring-semantics.mjs`，`dispatchBinding` 优先走逐条语义 handler：
- 模块01 行情 30 / 04 规则 15 / 07 模拟 49 / 11 稳定 77 = 171 条，每条独立闭包、独立规格，
  无 unclassified。构成：研究类 17（样本分母/分子/来源/首次可知≤决策/率复核/类别串项）、
  动作类 46（必须带本条 action 标识，串项拒绝；参数域逐动作校验；写动作只验计划=partial，
  回读一致才 executed）、路由权限类 32（按标题期望字母核 view/edit/unknown 矩阵）、
  显式计算/状态校验 45、敏感字段 5（只验格式不回显）、SYS 稳定证据类 26。
- 计算复核举例：MD04 耗时拆分与声称值复核、MD05 过期率分母、MD08 同上游隔离、
  MD13 全市场覆盖率、STR01 命中复算、STR03 最大回撤峰谷复核、SYS29 资金守恒。
- 新发现：RT102 `/api/system/readiness` 期望 E 但前端 view 可达（越权泄漏，handler 已判 rejected，
  权限白名单修复归主工程/权限真源维护者，本批不擅改白名单口径）；
  32 条 RT 中 22 条后端期望路由未入前端白名单（预览禁写，partial 标注）；
  46 条动作中仅 19 条路由在前端写白名单内，其余后端执行未验。

### 306/FD235 字段语义
文件 `V6_BO/public/nova/muse-wiring-field-semantics.mjs`，`fieldView`（batch13）已挂载：
- 235 条 FD 全部有来源（method+route→path）、业务含义、计算逻辑、类型（registry 268 契约
  235/235 命中）、单位、时效口径（决策级 15 秒/全市场 10 分钟/交易日/配置类不判秒级）。
- 渲染校验：类型/值域（计数非负整数、代码六位字符串、占比 0–100、恒定契约
  liveCertified=false/canTrade=false/snapshotSchemaVersion=1 等）、单位一致、时效
  （stale/future/旧快照日）、跨字段复核（count=items 行数、totalScanned≤totalStocks、
  preRate=sealedN/preN、totalBalance=rz+rq、positionPct=market/capital、hasMore/游标、
  pending=list 行数、冻结不称实时）。类型异常显 ⚠ 不展示原值；真零保留；缺失显 —。

### 1229 全量语义层级分布
`audit1229({fourStateItems, bindings329})`（423+329+D24+453=1229）：

| 台账 | full | partial | generic | missing | 合计 |
|---|---|---|---|---|---|
| 423（A/B） | 0 | 235（FD 字段语义） | 148（已完成视图层未逐项核） | 40（待后台12+待验证28，非FD） | 423 |
| 329（C） | 16 | 161 | 152 | 0 | 329 |
| D24 外部阻断 | 0 | 0 | 0 | 24 | 24 |
| 已签收 453 | 0 | 0 | 0 | 453（清单不在本仓，无法逐项核） | 453 |
| **1229** | **16** | **396** | **300** | **517** | **1229** |

- 真正解决（语义可判）：full+partial = 412/1229。其中本批新建：171 条逐条 handler
  （full 16 + partial 155）+ FD235 字段语义（partial）。
- 329 内：full 16（MD04/05/06/07/08/09/10/12/14/26、SYS01/02、STR01、STR03、SYS32/33），
  partial 161（高风险其余 155 + 非高风险独占 handler 6），generic 152（共享通用 handler）。

## 剩余重大缺陷（如实）

1. generic 300 条（329 中 152 + 423 中 148）仍是共享 handler/仅视图层，未逐项语义核，不得计入完成。
2. missing 517 条：453 已签收清单不在本仓无法核（需主工程 #168 台账逐条清单才能审计，
   本地标 missing 不冒充）；D24 外部阻断；423 中 40 条待后台/待验证（非 FD）。
3. partial 396 条的外部真伪未验：研究样本真实性、后端权限/写执行/回读、字段后端数值、
   飞书实发、真机、盘中自然触发均未验。
4. RT102 readiness 查看越权为真实权限不一致，待权限真源修复后复攻。
5. 动作类 46 条中 27 条路由未入前端白名单，写闭环（确认→执行→回读）未在真实后端走通。

## 测试

- 新增 `V6_BO/test/muse-semantics.test.mjs` 13 条：红方探针、171 独立 handler、串项拒绝、
  研究/行情/规则/模拟/稳定复核、FD235 元数据与渲染校验、时效与跨字段、1229 分布。
- 契约变更：FN022 旧载荷须带 `action:'holdings.add'`（无标识不分发），
  `muse-redteam-20261218.test.mjs` 已同步；C13 判定 executed 但 semanticLevel=partial。
- 全量 `node --test V6_BO/test/*.test.mjs`：234/234 通过（2026-12-18 本批时点）。
