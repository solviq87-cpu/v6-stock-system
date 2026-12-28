# batch54 GitHub API 限流工程优化清单（2026-12-19）

## 背景与边界
- 失败：`commit-status-coverage` run 50458945212，2026-12-19 07:17:39 UTC
  `API rate limit exceeded for installation`，一级限额（installation
  1,000 请求/小时/仓库）耗尽，非二级并发、非代码失败；重触发后 success。
- 本清单为研究方案，**不擅改共享 CI 工作流/审计脚本**，交主工程审核实施。
  不降低覆盖审计标准、不绕 CI 门禁：每个 PR 提交仍须有
  `v6/per-commit-smoke` success 且对应 per-sha job 成功，判定口径不变，
  只减少重复查询的请求数。

## 现状请求量估算
- 审计逐提交查 statuses + workflow run + jobs，96 提交一轮为数百次 REST。
- 十路并行各自推送/轮询 PR 与 CI，每推一次全量重审，叠加耗尽配额。

## 优化方案（交主工程）
1. 分页批量查询：PR 提交列表用分页接口一次取全（per_page=100），
   statuses 优先用 combined status / check-runs 批量端点按 ref 聚合，
   避免逐提交多端点串行；jobs 仅在 status 命中后按 run 聚合查询。
2. 缓存已验证提交：以 commit SHA 为键缓存审计结论（status context、
   state、per-sha job 结论、验证时间、审计脚本版本）。SHA 内容不可变，
   已 success 且脚本版本未变的历史提交不重复逐笔查询。
   风险（API sol 指出）：缓存可能掩盖状态后续变化——故缓存仅用于
   success 终态、绑定脚本版本与 context 集合，任一变化全量失效；
   合并前主工程可强制全量复审一次。
3. 增量检查：只审计上次已验证 head 之后的新增提交；force-push/
   rebase 导致历史改写时自动回退全量。增量与全量结论合并后判定，
   覆盖标准不变。
4. 限额记录：审计脚本 catch 中记录 err.status、
   x-ratelimit-remaining、x-ratelimit-reset、retry-after 与本次请求计数，
   写入失败原因与 job summary；事后可查状态码/剩余/重置。
5. 接近限额自动暂停远程：remaining 低于阈值（如 100）或收到 403/429
   限流时，审计以明确的 rate-limited 原因失败/等待重置后重跑，
   不降标准；本地开发与专项测试继续，不因限流停工。
6. 统一代理串行推送：十路并行开发不变，只由一个统一代理攒批串行
   推送并查询 CI 状态，各线不各自推送/轮询，避免重复 API 请求。

## 预期收益（估算，待主工程实测）
- 缓存+增量后，日常一轮审计请求从数百次降至新增提交量级（个位数到
  数十次）；攒批推送减少全量重审触发次数。判定标准与覆盖范围不变。

## 分开统计
- 本批纯方案文档，无代码变更；专项沿用 810/810（batch53）。
- 实际功能 partial；真实签收 453/1229 新增 0；干净轮次仍 0。
- API sol 消耗 864 tokens（657 空返回 + 207）。
- 外部单独：共享 CI 优化实施归主工程；正式入口/真机/盘中/飞书/
  写闭环/6卡契约/RT095/453清单/D24/全量回归与签收不循环。
