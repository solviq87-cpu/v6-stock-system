# batch74 复盘逐样本溯源（2026-12-19）

控额度：本地实施 + API sol 单次小审查 229 tokens（仅摘要审查，未给源码，
其指出无法核验，如实记录），单次攒批推送草稿 PR #1149。未合并、未部署、不签收。

## 修复（编号/业务）
- 策略健康研究类（P1-B 39 条底座）：核心链 `deriveCoreInputs` 与 wire06
  此前只产裸 `reviewReturns` 数组，wire04 健康复算判
  `unknown-no-provenance` 恒空转。本批两生产者同步产 `reviewSamples`
  逐样本 {code, freezeHash, horizonDays, returnPct, signalDate, source}，
  同 code+freezeHash 同期限异值整键剔除，`reviewReturns` 由样本派生
  保证同源；wire06 填充时溯源与收益同批，不与既有收益拼凑。
- 原反例复跑：32 行含 1 冲突键 → 31 样本，健康判定不再
  unknown-no-provenance，acceptance 仍 not-formally-accepted。

## 分开统计
- 专项测试 1136/1136（1134+2，fail/cancelled 0）。
- 1229 分布 full37/partial715/missing477 不变；真实签收 453/1229 新增 0。
- API sol 229 tokens。

## 剩余
真实 pick-review 样本量/回包逐卡、hub 接正式入口、契约词表、RT095、
真机、盘中、飞书实发、写实调、全量回归与正式签收归主工程/外部。
