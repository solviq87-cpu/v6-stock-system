# 中央集成3：P2-A52 逐卡/候选 + quote 接共享（2026-12-19）

分支 feat/muse-frontend-wiring-20261218 / PR #1149，未推送未合并未部署不签收。
接线前：`muse-p2a52-card-candidate`、`muse-p2a-quote` 零页面/hub 引用；
FD 复杂52 在集成 hub 恒走 fdget158 形状判定（needs-backend），候选页
逐卡区看不到复杂字段落卡、三池 quote 一致性与候选证据汇总。

## 实际接线（共享 2 文件 + 新增测试 1 + 本文件）

- `V6_BO/public/nova/muse-integration-hub.mjs`：
  - `dispatchIntegrated` 复杂52 叠加：quote 3 条（FD182/FD200/FD229）
    经 `consumeP2AQuote` 深消费（route=`p2a-quote`，含落卡、可用报价
    代码、全域 verdict/gate、三池价差分歧）；其余复杂49 经
    `consumeP2A52Cards` 聚合行判定（route=`p2a52-card-candidate`，
    含落卡清单、证据键名，候选10字段另带候选全域 verdict/未判定清单）。
    非复杂字段仍 fdget158 原判定，不双轨判定同字段。
  - 入参约定：payload 为单路由回包，或以 `/api/` 为键的
    payloadByRoute 全量回包表（`opts.payloadByRoute` 优先）；
    单路由时其余池如实 missing，全域 verdict=undetermined，
    不因本字段 consumed 升级。ctx 经 opts 透传 now/tradeDay/roster。
  - 新增 `p2a52CardView(cardId, payloadByRoute, ctx)` 逐卡合并视图：
    本卡复杂字段落卡判定 + 本卡 quote 子集（状态/可用报价/最大 age/
    价差分歧）+ 候选证据全域汇总（scope=global 明确标注，不冒充
    本卡结论）；三路取严 invalid > undetermined > consumed-offline，
    无复杂字段卡如实 no-complex-fields，未知卡不拼凑全域结论。
    `formatP2a52CardView` 只输出编号/状态/计数，不回显载荷值。
  - `INTEGRATION_WIRED` 新增 p2aComplex52=52 / p2aCandidateFields=10 /
    p2aQuote=3；`P2A52_WIRING` 导出同口径，signoffDelta=0。
- `V6_BO/public/nova/muse-candidate.html`：
  - 逐卡校验区（btnCard）实际调用 `p2a52CardView(id, payload,
    {now, tradeDay})` 并把格式化结果拼入无证据分支与常规分支
    两处输出（payload 为按路由回包表，缺回包如实未判定）。
  - 423 校验区 hub 行对 p2a 路由追加 route + verdict/候选 verdict。
- 新增 `V6_BO/test/muse-p2a52-central-integration.test.mjs`（5 条）。

## 条数与剩余（分开统计）

- 实际接线：复杂52/52 进 hub 派发（quote3 深消费 + 其余49 聚合行），
  候选10字段带全域判定，40 卡逐卡视图全覆盖（含 19 张无复杂字段卡
  如实标注）。此前 0/52。
- 离线合成全路由回包口径不变：45 consumed / 1 ok-null /
  5 needs-backend / 1 missing，剩余 7 条（FD004/FD005/FD017/FD091/
  FD118/FD119/FD261）待后端样本，不因接线升级。
- consumed 仅离线子键消费，success/responseVerified 恒 false；
  真实回包逐卡、盘中 quote 新鲜度、正式入口集成、真机双端未验。
  正式签收 453/1229 新增 0，1229 分布不变。

## 验证

- 新增 5/5 + p2a52-card-candidate 3 + p2a-quote 4 + complex52 4 +
  p2a-card-candidate 6 = 22/22。
- 反例经 hub 复跑：单池 quote consumed 但全域 undetermined；
  三池价差 0.5 元 verdict=invalid 且 gate 不可用；空载荷 missing；
  拒绝包被判定真源拦；FD004 needs-backend 不冒充；空回包逐卡
  undetermined；未知卡 C99 不拼凑；40 卡展示文本不含脱敏电话值。
- 关联回归 10 文件 59/62：3 条失败属并行中央集成2/4 在途口径
  （p1a 剩余计数、p1a medium/complex 判定、p1b 剩余已接线后
  旧断言），与本线改动无关，待其线更新断言后复跑。
- hub 与候选页 module 脚本 `node --check` 通过。
- API sol 本线未调用（0 tokens），待统一代理攒批审查/推送（本线不推送）。
