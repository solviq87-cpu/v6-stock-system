# 36 规则研究口径清单（并行线 H，2026-12-19）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、
不签收。本清单只固化现有研究口径与待拍板问题，不新增、不改写
36 条规则本身，不编造规则名称（目录以接口 catalog 为准）。

## 数据来源与身份绑定

- 接口：`GET /api/research/strategy36`（候选页点击时新鲜取，
  编辑路由，查看角色不发请求）。
- 解析：`strategy36View`（muse-wiring-batch10.mjs）复算后进
  `muse-core-chain.mjs` rules36 段，证据 source 标
  `/api/research/strategy36`。
- 身份：请求代码与回包 code 不一致整组不用
  （`strategy36-unqueried-or-code-mismatch`）；expect.date 与
  tradeDate 不一致判 identity_mismatch；换股换日清空判定。
- 模拟/吊销/拒绝回包：simulated/error，清目录与判定，不判正常。

## 状态映射（研究口径，永不升级）

| 接口 status | 展示 | 核心链判定 |
|---|---|---|
| research_candidate | 研究候选（非正式入池） | unknown（value=null），全过也不判 hit |
| not_matched | 未命中 | 仅复算确有未过项时判 miss，其余 unknown |
| insufficient_data | 未判定（证据不足） | unknown |
| disabled | 已停用 | unknown，不计入命中分母声称 |
| matched | 命中（旧状态，非正式入池） | unknown，旧状态不作正式口径 |
| 其他/缺失 | 未判定 | unknown，view 降 partial |

铁律：研究候选不等于正式入池，不用于通知、自动入池或训练；
不转正式 hit、不升级裁决、不虚构策略权重。

## checks 复算规则

- 每条 evaluation 含 checks[]：field/op/threshold/unit/value/
  evidence/missing/reason/invalidation，另有 support/opposition。
- pass 由本地复算：value 与 threshold 均为有限数且 op 在
  `>= > <= < ==` 内才判 true/false，否则 null（不可判）。
- miss 三条件缺一不可：status=not_matched、全部 checks 可判
  （determinable）、passCount < checks.length；且该 id 在
  evaluations 中唯一（重复 id 不判 miss，batch31 已修）。
- miss 时 value=passCount、threshold=checks.length、op='=='；
  非 miss 一律 value=null。
- counts 分列 researchCandidate/notMatched/insufficient/
  disabled/total，不合并成命中率。

## 正式口径待主工程拍板（不参与无限循环）

1. 36 条规则正式命中定义：research_candidate 升级正式 hit 的
   条件、阈值与版本（catalogVersion）由谁定版。
2. matched 旧状态是否废弃、与 research_candidate 的迁移关系。
3. checks 字段契约：field 清单、op 全集、unit 与精度、
   value 数据时点（asOf）与 15 秒决策时效的关系。
4. insufficient_data 的补数责任与证据来源（哪些字段可由
   已接核心链 26 组输入补齐，哪些须服务端）。
5. disabled 规则的启停治理与分母口径（36 固定分母或启用数）。
6. 正式命中后是否入池/通知/训练，及与十四条件、六形态的
   组合裁决顺序。
7. 真实回包逐条验收样本：正式入口登录后取 36 条全量回包，
   逐 id 核对 catalog 与 evaluations 一致性。

## 验收证据要求

- 逐 id 覆盖 36 项，保留原始 status 便于追溯；状态变更记录
  责任人、时间、证据来源。
- 复算统一输入、周期、取值时点与版本；记录原结果与复算差异。
- 无法复算项注明缺失数据、依赖与补数责任人。
- 待拍板问题按「争议点—可选口径—影响—建议—决策人」登记，
  决策后同步更新本清单与代码口径。

## 分开统计

- 本线为口径清单文档，无代码变更，专项测试沿用 775/775
  （batch48 口径，未因本线变化）。
- 实际功能 partial；真实签收 453/1229，新增 0；干净轮次仍 0。
- API sol：骨架空返回 1,048 + 要点 412 = 1,460 tokens。
- 可复用：本清单供主工程定版正式口径时直接对照
  strategy36View / core-chain rules36 段。
