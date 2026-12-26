# 独立复核 · SYS49、SYS11、C03、EV05

本次只将 SYS49 提请原负责人按原回归及归因范围裁定。保留首败，不更改 #168，未触发 CI、通知、实盘或生产。下列每版独立。

## SYS49 历史超时

- Linux x64，Node 22.23.4，原 tests/helpers/v6-studio-fixture.js 和 financial-linkage-fixture.js，L17 实际服务端 /api/research/evolution。临时本地角色、合成测试财报、空目录和独立回环网络。仅暂停由本次 createFixture 建立且已核对临时工作目录的测试子进程。请求代码、5 秒上限及原测试不作修改。未访问任何真实账户。
- 对照脚本 live.cjs 通过 Node 的 diagnostics_channel 记录原请求复用标记和套接字实际期限。每个版本 4 次正常读均为 HTTP 200 且测试 ROE 为 12。受控暂停 4100 毫秒两轮，60504e82 与 9a430dd1 各两次在响应头阶段超时，零字节，触发时实际期限 4000 毫秒，前一响应 Keep-Alive 为 5 秒。4d7a387a 使用独立连接、实测期限 5000 毫秒，两次分别在 4683.72 和 4601.50 毫秒正确返回。另见前批 archive-regression 的四版套接字矩阵，5350 毫秒仍超时。已确定会造成 4 秒提前失败的机制。旧 full185、full304 未留存逐连接遥测，不能唯一证明当时为何承压到 4 秒。
- 复现命令见 live.sh。本线目录下 repo 是 Git 检出，ui/tmp 是私有临时目录，ql/runtime/node_modules/node-linux-x64/bin 内为上述 Node，out/conditions/timeout 放两个脚本，运行 `bash out/conditions/timeout/live.sh 9a430dd 4d7a387a 60504e8`。会在该隔离目录输出新的 handler 文件。请将本批原件和复跑目录分开放置。早期取证工具因环境没有 proc children 列表而在暂停前退出，改用自己的 ChildProcess 对象，不从系统匹配其他服务。
- rechecked-4d7a.json 列出 3 版的独立原用例、时间和 TAP 摘要。依前批同一原三文件命令，使用 FAYO_TEST_PWSH 指定已核签名的 PowerShell 7.6.11，依次 22、23、25 项，跳过均为零。旧 Linux 平台未提供 pwsh 时会条件跳过原包装器测试。Windows 步骤另列，未把 Linux 代为实体 Windows 或 iOS。
- [后端](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/51912129412/job/160500155039) 与 [浏览器](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/51912129320/job/160499612543) 的合并树 62afd95f 与 4d7a387a 相同，两个 L4 工件均非复用。后端构建、测试、HTTP 启动及隔离初始化步骤成功，未执行草稿和精确影响子集步骤。后端工件未逐用例列出，不能据此推算总数或所有用例无跳过。浏览器有 80 个执行日志及九视口。另有 WB129 独立 22 个 TAP、201 通过。Windows 的离线打包、PowerShell 5.1 检查和安装卸载三个作业成功。发布防护的真实探针跳过。保留 33e7d725 预缓存两项失败和旧 9f6f551d 首败。

## 调度、双端与未解项

comparison.json 直接核对 12dc1a96 与 4d7a387a 的原调度器。关闭两个浏览器，在周六真实时钟查询 /api/system/readiness 与 /api/state。旧服务 6 轮报漏登记。新服务 28 毫秒注册，15 时起三次十分钟回调各延迟 2、13、15 毫秒。采样结束后脚本要求 SIGTERM 退出。未认证行情、通知或复盘执行成功。

verified.json 和 switch.csv 使用 79330c887717589ad616d877f7855ad2f4033106 与 4d7a387a 原服务隔离对照，未装生产账户。复查 12/25 同一历史收盘档，唯一输入差异为同日 150 行历史快照是否同时存在。两宽、两角色、两组输入全看 22 池，两个收盘页均呈现 5cd12b9e985d0127e67a251c、5575/5584、已知命中 1。四票次按 600006、000028、600571、000028 切换。编辑端 16 次只读模拟账风险状态，查看端零次，未接券商。保持 4 只可评、2868 缺历史、完整性为否、不可交易不可通知，不能作 FD176 正例。此为异时读取的历史留档。原当天首次可知性未补造。真实报价原件未分发。C20 在同版两端仍出现 esc 未定义，作用于策略评价显示。开盘、真机及送达均未代验。
