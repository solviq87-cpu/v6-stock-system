# 12号 复盘学习（2026-12-19）

成果在 #1149 本地源，待中央统一攒批推送，未合并、未部署、不签收。

## 实际缺陷（原反例复现）

逐样本溯源 `reviewSamples/reviewReturnsMeta` 此前在业务链中途丢失：
四域补丁不保留、candidate/live 不传、runCoreChain 不接收、
pipeline 只用裸 `reviewReturns` 算 `strategyHealth`。
构造 30 条裸收益 + 与之矛盾的样本，pipeline 仍判 `health=healthy`，
与 wire04「裸收益不得提升为健康结论」口径冲突。

## 修复（复用既有判定，不新增独立模块）

- `muse-pipeline.mjs`：复盘健康改经既有 `adaptCoreChainHealth`
  逐样本溯源复算；裸收益/样本不一致时描述统计保留、health 恒
  `unknown` 并登记 `review-health-provenance:<status>`，证据详情
  带 `healthEvidence`，acceptance 恒 not-formally-accepted。
- `muse-radar-review-paper-risk-core.mjs`：补丁保留
  reviewSamples/reviewReturnsMeta，隔离时同步清空；样本须与本次
  pick-review 回包逐条对应（代码/冻结哈希/期限/收益/信号日/来源），
  异源整组隔离并登记 `review-samples-provenance-mismatch`。
- `muse-core-chain.mjs` + candidate/live：samples/meta 贯通传参。

## 验证

- 新增专项 `muse-326-module12-review-learning.test.mjs` 4/4：
  裸收益不 healthy、样本不一致不 healthy、溯源齐备才 healthy、
  四域保留且异源隔离。
- 关联：新专项+四域+batch74+wire04+pipeline 35/35；
  core-chain+batch82 68/68，fail/cancelled/skipped 0。

## 如实口径

转完整 0，326 还剩 326，签收 453/1229 新增 0。
剩余阻断：真实 pick-review 登录回包逐卡、首次提示凭据与长期样本、
真机/盘中/飞书未验；同日横截面样本的健康口径待主工程裁决。
