# DTL timer 启用预检清单（未部署 / NOT DEPLOYED）

本清单供主 Codex 在生产/私有主机启用前逐项核对。本批只交付清单与只读
校验脚本，**没有安装、启用或运行任何 cron / systemd 单元**；部署、启用、
回滚归主 Codex。模板存在、预检通过都不等于已调度、不等于心跳已验证、
不等于任何 DTL 条件验收。

只读校验（不写盘、不读私有配置内容、不执行 agent）：

```bash
cd V6_BO
node scripts/dtl-timer-preflight.js
node scripts/dtl-timer-preflight.js --config <私有配置JSON绝对路径> --journal-dir <agent输出/journal目录>
```

退出码 0 = 模板结构完好（占位符警告为模板预期）；2 = 结构或所给路径
权限不合格。脚本只 stat 所给路径，不回显私有路径。

## 启用前逐项核对

- [ ] 二选一：cron 与 systemd 只启用一套，同一任务绝不双跑。
- [ ] 全部 `<PLACEHOLDER>` 已按现场替换：运行用户、Node 路径、仓库根、
      私有配置绝对路径、日志目录；无残留占位符再安装。
- [ ] 私有配置 JSON 在持久私有卷上，权限 0600；研究/journal 目录 0700；
      配置路径不在 agent `outputDir` 内（原 CLI 拒绝重叠）。
- [ ] 时区 `Asia/Shanghai`：systemd 服务 `Environment=TZ=Asia/Shanghai`
      且主机时区或 `OnCalendar` 时区语义已确认；cron 模板 `TZ=` 行保留。
- [ ] 手动预览先行（启用前各跑一次，留输出备查）：
      `node V6_BO/scripts/factor-research-agent.js status <私有配置>`
      应为 `unconfigured`/`needs-data` 等非阻断态；
      `node V6_BO/scripts/factor-research-agent.js once <私有配置>`
      **不带 `--apply`** 只出计划、零写入，读完计划再谈启用。
- [ ] 失败告警已接现场通道：heartbeat `status` 退出码 2
      （`blocked-invalid-agent-journal` /
      `failed-stop-and-audit-before-retry`）必须告警；
      research service 无 `Restart=`，失败停机状态不得被调度器自动
      重试掩盖，须先审计私有 journal 再 `--ack-failure`。
- [ ] timer 语义确认：research `Mon..Fri 20:51` + `Persistent=true`
      （错过补跑一次）；heartbeat 每小时 `:17` + `Persistent=false`
      （错过不补）。与现场交易日历/维护窗口无冲突。
- [ ] 零新增费用、无外部 API 运行依赖；不改正式策略/权重/阈值/权限；
      私有配置与 journal 不入 Git、不进公开日志。

## 启用后验证（主 Codex 执行，本批未做）

- [ ] `systemctl list-timers`（或 `crontab -l`）只出现选定的一套，
      下次触发时间与上表一致。
- [ ] 首次触发后查 journal/日志：research 单次运行退出码与
      `status` 心跳一致；无重复分发、无 attempt 无结果悬挂。
- [ ] 人为制造一次 heartbeat 失败（如临时指向坏配置的副本）确认
      告警真的到达，再恢复；不得用真实 journal 做破坏性试验。

## 回滚

1. 先停调度：disable/stop 两个 timer（或移除 crontab 两行），
   确认无在途 `once --apply` 进程后再动文件。
2. 保留私有配置与 journal 原样备审计，不删、不改写封存状态；
   `failed-stop-and-audit-before-retry` 未审计前不得 `--ack-failure`。
3. 移除已安装的 unit 文件并 `daemon-reload`（cron 则删行）；
   回到「模板未部署」状态后重跑只读预检确认。
4. 回滚不回退代码与证据：已封存的补跑状态/attempt 记录保留，
   重新启用时按原计划续跑未完成 key，不重分发已完成 key。
