# Wave20-19 未推送本地文件与远端 head 差异核查（只读，未推送）

- 核查时间：2026-12-19 20:31–20:32（Asia/Shanghai）；本地扫描窗口 12:31:23–12:31:50 UTC。
- 本地源：`~/workspace/fayo-frontend-wiring-src`（**不是 git 仓库**，无 `.git`，`git status/diff` 不可用）。
- 远端：`solviq87-cpu/v6-stock-system` 分支 `feat/muse-frontend-wiring-20261218`（PR #1149）。
- 远端 head（扫描前、扫描后各查一次，未变）：`7e04716ae018c3b03ac7b0c3dbc318b5754dfcba`，与相邻同步记录 `~/workspace/fayo-frontend-wiring-src.muse-github-snapshot-sync.json` 末条（第 98 条）`commit_sha` 一致，即自上次快照推送后远端无新提交。
- 本路只读核查，**未推送、未改源码**；唯一写入即本文件（本文件本身也是新增未推送文件，不在下方 87 个名单内）。

## 结论（扫描瞬间快照，20 路并行写入中，数字会继续变）

| 分类 | 数量 | 判定 |
| --- | ---: | --- |
| 本地文件总数 | 726 | 扫描窗口内（12:30 时 720、12:32 时 727，各路仍在写） |
| 与远端 head 内容一致 | 591 | 本地 git blob SHA-1 == 远端 head blob SHA |
| 本地已改、远端未动（可推更新） | 48 | 见下；三方核对全部为 local-ahead，无分叉 |
| 远端不存在的新文件（可推新增） | 87 | 见下；全部无同步记录，属纯新增 |
| **未推送候选合计** | **135** | 48 更新 + 87 新增（另加本文件及扫描后各路新写入） |
| 扫描目录内远端有、本地无 | 136 | 本地是部分快照（nova 115 / validation 20 / test 1），**不是待删除项**；快照推送也不支持删除 |
| 同步记录有、本地已无 | 1 | `docs/validation/fayo-substantive-batch38-20261219.md`；快照推送无法删除远端副本，如需删除须另走流程 |

## 方法（可复跑，统一推送前必须重跑）

1. **定远端 head**：GitHub 连接器只读 `list_commits`（owner/repo/sha=分支名）取首条 SHA；与同步记录末条 `commit_sha` 对照。不一致说明有他人提交，须先做三方对账，不得直接覆盖。
2. **取远端 blob 清单**：对本地存在的每个目录（本次 6 个：`V6_BO/muse-takeover`、`V6_BO/public/nova`、`V6_BO/server`、`V6_BO/test`、`docs/validation`、`docs/validation/intraday-source-prep-20261219`）用只读 `get_file_contents`（`ref=head SHA`）取目录列表，每项含 `path` 与 blob `sha`。目录级一次调用覆盖整目录，避免逐文件调用触发限额。
3. **算本地 blob SHA**：对每个本地文件算 git blob 哈希 `sha1("blob <字节数>\0" + 内容)`，与远端同路径 blob SHA 直接比对——这与 git 本身判定内容是否一致的标准相同，不依赖修改时间。
4. **三分类**：相等=已同步；远端有但 SHA 不同=本地已改；远端无=新增。
5. **三方防分叉**：对“本地已改”文件，从同步记录取其最新同步条目的 `commit_sha` 作基线，再取基线处同目录 blob 清单比对：基线 blob == head blob ⇒ 远端自同步后未动、本地领先，可安全推；不同 ⇒ 远端也被改过，停推先对账。本次 48 个更新文件基线分布 `02bbfdc`×27 / `4870425`×18 / `b282794`×3，**48/48 均为远端未动、本地领先，无分叉**；87 个新增文件全部无同步记录且远端不存在，无覆盖风险。
6. **防扫描中途被写**：读文件前后各 stat 一次，size/mtime 变化标记 unstable 本次为 0；但各路并行写入使总数分钟级变化（720→726→727），统一推送前须先让各路停写（或以推送瞬间重跑结果为准），并在推送前一刻复查 head 未变。

## 为什么不能用修改时间/同步记录路径集代替

- 本次以同步记录 mtime（12:16:24 UTC）为界，mtime 更新的文件只有 83 个，远少于真实未推送 135 个——多路文件 mtime 早于同步记录但从未被推过（例如先写好、后攒批时漏选）。
- 同步记录路径并集（640 条）只能说明“曾经推过”，不能证明当前内容与远端一致；48 个更新文件全部在并集内。
- 故 mtime 与路径集仅可作粗筛，**blob SHA 比对 + 三方基线核对才是判定标准**。

## 统一推送时的注意事项（本路未执行）

- 推送清单 = 重跑第 1–5 步得到的“更新 + 新增”路径，写 NUL 分隔 manifest 到源目录外；排除 `*.muse-github-snapshot-sync.json` 及其 tmp（本次同步记录在源目录外，本就不在清单内）。
- 快照推送限制：≤2000 文件、≤16 MiB UTF-8、无删除/二进制/符号链接；135 个文件量级在限内，但推送前仍须校验 UTF-8 与总大小。
- 推送成功后按连接器规范把确认的 commit SHA 与确切路径追加进相邻同步记录；失败/不确定不推进记录，先对账再重试。
- 推送前硬门禁不变：本地全量测试与 CI 等价、fail/cancelled 不推；本核查不构成签收，签收数不变。

## 附录 A：本地已改、远端未动（48，扫描瞬间）

- `V6_BO/public/nova/muse-candidate.html`
- `V6_BO/public/nova/muse-card-evidence.mjs`
- `V6_BO/public/nova/muse-core-chain.mjs`
- `V6_BO/public/nova/muse-core-freshness.mjs`
- `V6_BO/public/nova/muse-daily-bars.mjs`
- `V6_BO/public/nova/muse-dispatch-truth.mjs`
- `V6_BO/public/nova/muse-fund-flow.mjs`
- `V6_BO/public/nova/muse-fundamentals.mjs`
- `V6_BO/public/nova/muse-index-quote.mjs`
- `V6_BO/public/nova/muse-integration-hub.mjs`
- `V6_BO/public/nova/muse-minute-fund-flow.mjs`
- `V6_BO/public/nova/muse-minute-series.mjs`
- `V6_BO/public/nova/muse-p1b-manifest.mjs`
- `V6_BO/public/nova/muse-p1b-recon-health-readback.mjs`
- `V6_BO/public/nova/muse-p2a-card-candidate.mjs`
- `V6_BO/public/nova/muse-p2a-complex52.mjs`
- `V6_BO/public/nova/muse-p2a-fdget158.mjs`
- `V6_BO/public/nova/muse-p2b-permission-guard.mjs`
- `V6_BO/public/nova/muse-p3a-write-closeout.mjs`
- `V6_BO/public/nova/muse-p3a77-write-loop.mjs`
- `V6_BO/public/nova/muse-p3bc-closeout.mjs`
- `V6_BO/public/nova/muse-p3bc-ev.mjs`
- `V6_BO/public/nova/muse-p3bc36-evidence.mjs`
- `V6_BO/public/nova/muse-paper-equity.mjs`
- `V6_BO/public/nova/muse-pipeline.mjs`
- `V6_BO/public/nova/muse-quote-backup.mjs`
- `V6_BO/public/nova/muse-review-prices.mjs`
- `V6_BO/public/nova/muse-sector-board.mjs`
- `V6_BO/public/nova/muse-source-eastmoney.mjs`
- `V6_BO/server/README.md`
- `V6_BO/server/muse-server-recon.mjs`
- `V6_BO/test/muse-batch70-permission.test.mjs`
- `V6_BO/test/muse-batch76-candidate-hub.test.mjs`
- `V6_BO/test/muse-candidate-entry-d2d6.test.mjs`
- `V6_BO/test/muse-candidate-gen-h345.test.mjs`
- `V6_BO/test/muse-integration-hub-p2b.test.mjs`
- `V6_BO/test/muse-p1a-integration.test.mjs`
- `V6_BO/test/muse-p1b-dispatch-wiring.test.mjs`
- `V6_BO/test/muse-p2a-complex52.test.mjs`
- `V6_BO/test/muse-p2a52-central-integration.test.mjs`
- `V6_BO/test/muse-p3a77-write-loop.test.mjs`
- `V6_BO/test/muse-p3bc-closeout.test.mjs`
- `V6_BO/test/muse-p3bc-dispatch-integration.test.mjs`
- `V6_BO/test/muse-p3bc-ev.test.mjs`
- `V6_BO/test/muse-p3bc-evidence-integration.test.mjs`
- `V6_BO/test/muse-p3bc-remaining36.test.mjs`
- `V6_BO/test/muse-p3bc36-evidence.test.mjs`
- `V6_BO/test/muse-source-eastmoney.test.mjs`

## 附录 B：远端不存在的新增文件（87，扫描瞬间，不含本文件）

- `V6_BO/public/nova/muse-backend-producers.mjs`
- `V6_BO/public/nova/muse-live-entry.mjs`
- `V6_BO/public/nova/muse-multitimeframe-kline.mjs`
- `V6_BO/public/nova/muse-p1a-internal-closure.mjs`
- `V6_BO/public/nova/muse-p1a-ledger7.mjs`
- `V6_BO/public/nova/muse-p1b-authority-route-contract.mjs`
- `V6_BO/public/nova/muse-p1b-backend10-isolation.mjs`
- `V6_BO/public/nova/muse-p1b-ledger-isolation.mjs`
- `V6_BO/public/nova/muse-p1b-research16-idem-readback.mjs`
- `V6_BO/public/nova/muse-p1b-research38a-pipeline.mjs`
- `V6_BO/public/nova/muse-p1b-research38b-radar.mjs`
- `V6_BO/public/nova/muse-p1b-threshold-contract.mjs`
- `V6_BO/public/nova/muse-p1b82-isolation.mjs`
- `V6_BO/public/nova/muse-p3a19-write-contract.mjs`
- `V6_BO/public/nova/muse-p3a50-task11-pool35.mjs`
- `V6_BO/public/nova/muse-p3a58-sensitive-isolated.mjs`
- `V6_BO/public/nova/muse-p3bc15-isolated.mjs`
- `V6_BO/public/nova/muse-p3bc21-authority.mjs`
- `V6_BO/public/nova/muse-source-core-bridge.mjs`
- `V6_BO/public/nova/muse-source-field-router.mjs`
- `V6_BO/public/nova/muse-source-openbox-efunds-focus-guard.mjs`
- `V6_BO/public/nova/muse-source-radar-zzshare.mjs`
- `V6_BO/public/nova/muse-source-wave10.mjs`
- `V6_BO/public/nova/muse-source-wave6.mjs`
- `V6_BO/public/nova/muse-source-wave7.mjs`
- `V6_BO/public/nova/muse-source-wave8.mjs`
- `V6_BO/public/nova/muse-source-wave9.mjs`
- `V6_BO/public/nova/muse-source-wudao-waizao-speed.mjs`
- `V6_BO/public/nova/muse-source-zhitu-biying-rank.mjs`
- `V6_BO/public/nova/muse-task12-p3a-p3bc-isolated.mjs`
- `V6_BO/server/muse-server-permission.mjs`
- `V6_BO/server/muse-server-preauth.mjs`
- `V6_BO/test/muse-backend-producers.test.mjs`
- `V6_BO/test/muse-batch86-offline-defects.test.mjs`
- `V6_BO/test/muse-candidate-overview-evidence.test.mjs`
- `V6_BO/test/muse-live-entry.test.mjs`
- `V6_BO/test/muse-multitimeframe-core.test.mjs`
- `V6_BO/test/muse-multitimeframe-kline.test.mjs`
- `V6_BO/test/muse-p1a-internal-closure.test.mjs`
- `V6_BO/test/muse-p1a-ledger7.test.mjs`
- `V6_BO/test/muse-p1b-authority-route-contract.test.mjs`
- `V6_BO/test/muse-p1b-backend10-isolation.test.mjs`
- `V6_BO/test/muse-p1b-ledger-isolation.test.mjs`
- `V6_BO/test/muse-p1b-manifest-wiring.test.mjs`
- `V6_BO/test/muse-p1b-research16-idem-readback.test.mjs`
- `V6_BO/test/muse-p1b-research38a-pipeline.test.mjs`
- `V6_BO/test/muse-p1b-research38b-radar.test.mjs`
- `V6_BO/test/muse-p1b-threshold-contract.test.mjs`
- `V6_BO/test/muse-p1b82-isolation.test.mjs`
- `V6_BO/test/muse-p2a-internal7-date-coverage.test.mjs`
- `V6_BO/test/muse-p2a45-date-coverage.test.mjs`
- `V6_BO/test/muse-p3a19-write-contract.test.mjs`
- `V6_BO/test/muse-p3a50-task11-pool35.test.mjs`
- `V6_BO/test/muse-p3a58-sensitive-isolated.test.mjs`
- `V6_BO/test/muse-p3bc15-isolated.test.mjs`
- `V6_BO/test/muse-p3bc21-authority.test.mjs`
- `V6_BO/test/muse-server-permission.test.mjs`
- `V6_BO/test/muse-server-preauth.test.mjs`
- `V6_BO/test/muse-source-core-bridge.test.mjs`
- `V6_BO/test/muse-source-field-router.test.mjs`
- `V6_BO/test/muse-source-openbox-efunds-focus-guard.test.mjs`
- `V6_BO/test/muse-source-radar-zzshare.test.mjs`
- `V6_BO/test/muse-source-wave10.test.mjs`
- `V6_BO/test/muse-source-wave6.test.mjs`
- `V6_BO/test/muse-source-wave8.test.mjs`
- `V6_BO/test/muse-source-wave9.test.mjs`
- `V6_BO/test/muse-source-wudao-waizao-speed.test.mjs`
- `V6_BO/test/muse-source-zhitu-biying-rank.test.mjs`
- `V6_BO/test/muse-task12-p3a-p3bc-isolated.test.mjs`
- `docs/validation/fayo-224-reclassify-20261219.md`
- `docs/validation/fayo-369-reclassify-20261219.md`
- `docs/validation/fayo-market-source-field-scenario-matrix-20261219.md`
- `docs/validation/fayo-market-source-wave10-20261219.md`
- `docs/validation/fayo-market-source-wave5-20261219.md`
- `docs/validation/fayo-market-source-wave6-20261219.md`
- `docs/validation/fayo-market-source-wave7-20261219.md`
- `docs/validation/fayo-market-source-wave8-20261219.md`
- `docs/validation/fayo-market-source-wave9-20261219.md`
- `docs/validation/fayo-multitimeframe-kline-20261219.md`
- `docs/validation/fayo-p1b-threshold-injection-20261219.md`
- `docs/validation/fayo-p2a-internal7-date-coverage-20261219.md`
- `docs/validation/fayo-task13-overview-evidence-20261219.md`
- `docs/validation/fayo-wave20-09-kline.md`
- `docs/validation/fayo-wave20-11-backend.md`
- `docs/validation/fayo-wave20-16-ledger.md`
- `docs/validation/p2b-preauth7-51-20261219.md`
- `docs/validation/p3bc21-authority-20261219.md`
