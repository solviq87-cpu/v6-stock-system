# batch52 十线集成复核与 CI Coverage 失败核查（2026-12-19）

## 集成状态
- PR #1149 head `5e4ed44`（96 提交，草稿未合并未部署），batch51 已集成
  patterns6/radar-offline/paper-equity/fourteen-recheck 四模块到核心链。
- 本地全量专项复跑 807/807（fail/cancelled 0）。

## Coverage 失败核查
- 失败检查：`commit-status-coverage`（V6 PR Commit Coverage，
  run 50458945212），9 秒失败；同 head 其余检查 verify/verify-web/
  per-commit-evidence/per-sha/release-gate/visual-geometry 均 success，
  其余 skipped，唯一 failure 即此项。
- 判定逻辑（V6_BO/scripts/verify-pr-commit-statuses.js）：逐 PR 提交
  核 `v6/per-commit-smoke` 最新状态为 success 且对应 per-sha job 成功，
  96 提交逐个查 statuses/jobs，REST 调用量大。
- 实际证据：该 run 页面返回 `API rate limit exceeded for installation`
  （2026-12-19 07:17:39 UTC）。十路并行短时多次推送+逐提交审计
  耗尽 installation API 配额，审计请求被限流而失败，非代码测试失败
  （per-commit-evidence 与 per-sha 均 success，本地 807/807）。
- 修复（不关闭检查、不降覆盖、不绕门禁）：限流窗口过后以本批
  凭据提交重新触发 pull_request 审计，逐提交状态不变、标准不变；
  后续并行推送须串行化/攒批，减少短时 API 消耗。API sol 红方意见
  同：限流时重跑或保持阻塞，不降低门禁（sol 消耗 835 tokens，
  含一次空返回 699）。

## 分开统计
- 专项 807/807；实际功能 partial；真实签收 453/1229 新增 0；
  1229 分布 full37/partial715/missing477 未变；干净轮次仍 0。
- 剩余缺陷：已知登记 12 项，重大新增 0；外部项（正式入口/真机/
  盘中/飞书/写闭环/6卡契约/RT095/453清单/D24/签收）不循环。
- 可复用：patterns6/radar-offline/paper-equity/fourteen-recheck 及
  此前各解析计算模块直接复用；core-chain/pipeline 集成段修改后复用。
