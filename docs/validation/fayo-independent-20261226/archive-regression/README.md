# 独立验收补件 · 归档容量与回归

固定 #1151 的 33e7d72530b4378c394f3c38b06d2f2da3dc55a8。Node 22.23.4，Linux x64，临时 HOME，禁外联，仅回环网卡。脚本从 V6_BO 工作目录加载原模块。独立审计分支的业务树只是当时的起点，须另取注明的候选 SHA。全部记录均为隔离工程结果，无业务树写入、真实发送、账户、策略变更或签收。原编号与范围不变。

## SYS16 / SYS23 / SYS24 / C11 / 长书 A6

复现使用 `archive.cjs` 和 `stores.cjs`。取证目录绝对路径记为 D，已在独立工作树的 V6_BO 中时可执行以下命令。需要用户命名空间和临时目录权限。

```sh
export AUDIT_SHA=$(git rev-parse HEAD)
export HOME=$(mktemp -d)
export TMPDIR="$HOME"
unshare -Urn bash -ec 'ip link set lo up; exec node "$1"' bash "$D/archive.cjs"
unshare -Urn bash -ec 'ip link set lo up; exec node "$1"' bash "$D/stores.cjs"
```

- `archive-33e7d725.json` 先在全新临时目录建标明合成的容量前缀，首件和原适配器真实落盘结构对照，再用原 scanRecords 完整读回核链。只调用原归档准入钩子，用程序内的返回值模拟受理，未加载发送器。4093 个原事件时排队、预留、回执可持久化，重开归档为 accepted 且没有设备确认。4094 个时排队和预留占满 4096，transportStarting() 仍为真，回执写入被拒，重开为 unknown，不能自动重试。4095 时已不能预留，4096 时新排队被拒。原分段后 4094 的失败照旧，旧件重放不增计。此处单位是事件，一件可含多条记录。
- 关联 V6_BO/server.js 的 preservePushLogOriginals、notificationArchiveAdmission 两个函数，src/server/feishu-archive-admission.js 的 beforeSend、attemptResult 以及 src/server/pushlog-original-archive.js 的 capture。建议在原锁内按预留动作确保后继回执可持久化，另测两个并发预留抢最后位置。保持拒绝发送、未知不重试、原件全链验证与上限。长期容量须有迁移锚点和读回，不能截档。已有 SYS14 的临时故障恢复提请只覆盖其原控制情景。
- `stores-33e7d725.json` 的观测量级为 1、32、128。临界区内另一个进程写研究记录被拒，锁释放后同请求只写一次。再写 40 条时持续并行读，研究历史 65 次成功、6 次 WORKSPACE_SNAPSHOT_CHANGED，成功读没有倒退。另三种存储各读 71 次。独立进程回读 170 条研究历史、128 个观察版本、3 次跟踪版本、两次不同成交和重放，摘要相同。故障副本截断旧件时拒绝，归还原字节后恢复。保留 P50 / P95 / P99 样本，未把小样本分位外推为服务指标。本项未证明生产时长或全部存储已通过。首次取证脚本误读 observationHash 所在层，直接比较 undefined 与序列化副本失败，现明确读 observations 尾件并验证摘要和投影。

## SYS49 / SYS32 / REPORT09

- `regression.json` 列出固定版本、SHA、测试 blob、实际用例、原 TAP 摘要。对旧提交 60504e82、9a430dd1，独立检出在禁外联环境以 `node --test --test-concurrency=3 --test-reporter=tap tests/fayo-l17-financial-linkage.test.js tests/evolution-workflow-diagnostic-version.test.js tests/fayo-upgrade-entry.test.js` 运行，分别 22/22、23/23。33e7d725 同组未提供 pwsh 时 24 过 1 跳，再按原 FAYO_TEST_PWSH 指定隔离解包的微软 PowerShell 7.6.11，启动包装器原文件 10/10（含路径带空格、拒绝不打开、清理）。微软官方 Debian 13 仓 Release.gpg 签名、包目录、包 SHA-256 逐级核对见 signed.txt。没有改 Windows 执行策略。Linux 上的原测试自己替代了 WSL 与浏览器，不能代表真机。
- `results.json` 每版 6 个 Linux 回环时延对照。运行时取 `git show "$sha":V6_BO/tests/helpers/v6-studio-fixture.js` 原字节存为 `$TMPDIR/$sha.cjs`，按 sources 中四个 sha 顺序作为参数执行 `node "$D/socket.cjs" "$old" "$older" "$fix" "$candidate"`。真实 request() 未改 5 秒限制。两旧版在同连接、Keep-Alive 5 秒、下一请求延迟 4450 毫秒时约 4000 毫秒就报 headers 超时。换新连接、保持时长 8 秒或延迟 3600 毫秒均成功。0ff8b5f4 和新候选在 4450 毫秒通过，5350 毫秒仍会失败。与 HANDOFF 旧 4007 毫秒现象一致。未恢复当年连接级原日志，不能唯一归因。
- [完整后端运行](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/51909066600/job/160490488333) 采用与 33e7d725 同树的合并预检 19ac641b。工件 17897966448 的 full.tap.failure.json 明列 17709、17710 两条失败，后续六个检查跳过。对照 bd15844e 和 33e7d725 分别运行 `node scripts/sw-cache-version.js --check`、`node --test tests/sw-cache-version.test.js`，从 5/5 到 3/5。唯一变化的预缓存页面是 public/nova/tianshu.html，缓存名仍为 178901476862，应算为 0380671a5e88。开发线修复后在 4d7a387a9fa76e75e3db928502c10f621be779c9 实测回归 5/5，当前预缓存摘要为 74ae28ee9854。新版仍需独立核其完整 CI。先前版本、专项、浏览器、启动和生产始终分列。
