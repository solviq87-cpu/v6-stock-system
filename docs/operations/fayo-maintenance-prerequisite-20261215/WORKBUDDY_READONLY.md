# 继续原两阻塞维护的现场取证指令

由用户转交 WorkBuddy 原独立维护端执行。继承 blocked_preflight 及已授权三文件诊断方案。本步只补齐缺失的实际写者证据，不进入维护窗口，不新增生产入口。原三文件补丁仍须等真实停写、当次一致性备份、全根隔离恢复和安全回滚条件满足后执行。

## 立即执行一次只读采集

工具固定提交 bc1a8515f1996a9fcf6ae86672b302cf6d1bcccb。单文件 SHA256 为 1c748d1546ab1bd61ca2ed58c8c63b79ad7402c0cb9b261cf4f0d47acbabd586。Node22.13.1 下8项隔离测试通过，输出在同提交的 writer-inventory-node22.tap。

在原独立维护终端粘贴以下完整命令。下载或摘要核对失败即停止，不能从活动分支拿不同版本替换。若 GitHub 需认证，沿用现有合法仓库读取能力，不把凭据写入命令、日志或本文件。

```bash
set -eu
umask 077
fayo_ro_dir=$(mktemp -d /workspace/fayo-maintenance-ro.XXXXXX)
curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --connect-timeout 10 --max-time 60 \
  'https://raw.githubusercontent.com/solviq87-cpu/v6-stock-system/bc1a8515f1996a9fcf6ae86672b302cf6d1bcccb/docs/operations/fayo-maintenance-prerequisite-20261215/writer-inventory.cjs' \
  --output "$fayo_ro_dir/writer-inventory.cjs"
printf '%s  %s\n' '1c748d1546ab1bd61ca2ed58c8c63b79ad7402c0cb9b261cf4f0d47acbabd586' "$fayo_ro_dir/writer-inventory.cjs" | sha256sum --check --strict -
node --check "$fayo_ro_dir/writer-inventory.cjs"
node "$fayo_ro_dir/writer-inventory.cjs"
```

程序仅在生产根外建立临时下载目录及证据目录，不读业务正文、环境值或凭据，不控制服务。0700私有证据目录为 /workspace/fayo-maintenance-prerequisite-evidence，每次产生0600私有清单和脱敏清单。若该目录已存在但权限/类型不符，原样停止，不自行放宽权限或改路径。输出里的 redactedReceipt 指向可回传的清单，sha256 为该文件原始字节摘要，privateEvidenceSha256 绑定留在本机的私有清单。

## 本地核对并在同一回执补齐

1. 读取本机私有清单，逐个归类业务、Node worker/后代、Guardian、隧道、日志持有者、外部任务和平台 manager。回传 PID、PPID、启动 tick、角色、可写描述符数量、路径摘要及原管理入口名称。不要回传私有文件正文、原始命令参数、环境值或敏感路径。平台 manager 即使持有生产日志也不能停止。
2. 对照原启动、调度、supervisor 配置及正在执行的任务，核对扫描不可见的写者、进程命名空间、共享目录/外部写者，以及未来可能打开文件的定时任务。只核本次停写所需范围，不重做全仓审计。打开的 FD 不是完整写者证明，线程数不是排空证明。scanComplete=false 时附观察错误，不把它改成true。无需为追求清单好看反复重跑。
3. 只读核实每类实际写者是否已有正常拒绝新任务、排空在途任务、正常停止及独立恢复入口。记录入口的确切来源、所有者和可检查的完成条件。没有现成入口就填null，不尝试 TERM、SIGSTOP、SIGKILL、裸 kill 或重启。
4. 原独立 Guardian 的 start 在源码中存在，但脚本有全机同名进程清理。核对 guardianLiteralServerMatches 的所有匹配、实际业务 cwd/启动参数与 Guardian 启动合同是否完全相符，所有者是否仍为原平台。仅回传相符/不符和摘要，不实际调用 start/recover。不得通过 require guardian.js 探测，导入会启动监听和watchdog。
5. 原回执已确认独立 Node 可构造 createBackup、verifyAny、restoreAny，这部分直接继承。补充这个上下文在业务停止后仍成立的路径/依赖及原审计条件，不运行备份或恢复。不要导入业务 server.js，不把业务 MCP 当独立入口。

## 退出与后续

只回传脱敏 JSON 原始字节摘要、时间、上述五项实际核对结果及缺失入口，私有清单留在执行节点。status 使用 inspection_only 或 blocked_preflight，停止/备份/恢复/部署/诊断实做字段仍为null。

GPT依据该实际清单确定唯一受控流程。如果原有能力足够，复用原入口并逐步验证。如果必须改维护机制，GPT先提供最小差量、隔离测试和准确回滚条件，再取得新增生产变更授权。当前不得把“只读工具已通过测试”解释为可以停止服务。

随后才能按原获批 PLAN.md 顺序完成真实停写、当次一致性备份、verifyAny、restoreAny全根隔离恢复、三文件诊断及一轮真实采集。原方案固定链接为
https://github.com/solviq87-cpu/v6-stock-system/blob/e6c91cd5448e93371d142d86ba25229146d8bfa2/docs/operations/fayo-two-blockers-20261215/PLAN.md

禁止正式发布、切换UI入口或合并#1125，51条延期条件保持，不新增费用。两个业务阻塞未解除前不签后台首发完成、不交MUSE承担后台修复。
