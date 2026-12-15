# DTL 研究调度模板（未部署 / NOT DEPLOYED）

本目录只是入仓的调度**模板**，供主 Codex 在生产/私有主机上评估后部署。
本批没有安装、启用或运行任何 cron / systemd 单元；模板存在不等于已调度、
不等于心跳已验证、不等于任何 DTL 条件验收。部署、启用、回滚归主 Codex。

## 模板调用的既有入口（均为仓库现行入口，无新守护进程）

| 用途 | 入口 | 说明 |
|---|---|---|
| 每日研究周期 | `node V6_BO/scripts/factor-research-agent.js once <私有配置JSON绝对路径> --apply` | 原 research agent 单次运行；内部走原 `runDailyCycle`，研究专用、不可交易 |
| 心跳/状态探针 | `node V6_BO/scripts/factor-research-agent.js status <私有配置JSON绝对路径>` | 只读 `readAgentStatus`，零写入、拒绝 `--apply`；`blocked-invalid-agent-journal` / `failed-stop-and-audit-before-retry` 时退出码 2，其余 0 |
| npm 别名 | `npm run research:agent:status -- <私有配置JSON绝对路径>`（在 `V6_BO/` 下） | 同上 |

## 增量补跑的接线现状（入口已接线，模板仍未部署）

原定时入口 `factor-research-agent.js once <私有配置> --apply` 已真接线
增量补跑：私有配置可选 `dtlRerun` 段（`schemaVersion:1`、
`mode:"v6-dtl-rerun-schedule"`、`evidenceFile` 私有绝对路径、
`journalDir` 须在 agent `outputDir` 内、`admission` 须显式
`{authorized:true,researchOnly:true,canTrade:false}`；配置不能注入代码）。
每轮调度：读责任方证据原件
（`{schemaVersion:1,mode:"v6-dtl-rerun-evidence",evidence:{...}}`）→
readiness 评估 → 与封存 previous 状态比对计划 → 计划 journal 落痕 →
经原 `runDailyCycle`（研究周期就绪时）或执行器（needs-data 时）真分发
已注册原消费者 → 结果封存落痕 → 复验据原件未变 → 才推进封存状态
`dtl-rerun-state.json`。失败/缺消费者不推进状态，下一轮调度只重试
未完成 key（已完成 key 同计划绝不重分发，attempt 意图/结果逐轮落痕，
attempt 无结果失败关闭待审计）；证据缺失/损坏只阻断补跑并在 agent
事件与 `status` 心跳中以 `dtlRerunStatus`/`dtlActualDispatch` 真实呈现，
不阻断研究周期、不冒充已分发。预览（不带 `--apply`）只出计划零写入。

正式 readiness 入口（`server.js` `systemReadinessFor`）复用同一私有配置：
部署方把环境变量 `V6_DTL_RERUN_CONFIG_FILE` 指向上述私有 agent 配置 JSON
后，readiness 只读其 `dtlRerun` 段与证据原件并传 `dtlEvidence` 进
`buildSystemReadiness`——未配置/原件缺失为 waiting，配置/段/原件损坏为
invalid-receipt 失败关闭（不抛错、不写盘、状态经 `dtlEvidenceStatus`
白名单披露，不暴露私有路径）。未设置该环境变量时恒 waiting，不冒充已接证据。

消费者注册表 `DTL_RERUN_CONSUMERS`
（`V6_BO/src/core/dtl-rerun-schedule.js`）当前为空：DAT/C/QS 原消费者
须在代码中注册（consume/withdraw）后才会真分发；注册前
`actualDispatch:false` + `missing-consumer` 证据如实保留。模板本身仍
未部署：没有安装/启用任何 cron/systemd，部署启用回滚归主 Codex，
不得宣称自动补跑已在生产运行，也不用 GitHub Actions 跑私有配置。

## 文件

- `fayo-dtl-research.service.example` / `fayo-dtl-research.timer.example`：
  systemd 工作日盘后单次运行（占位符须由部署方替换）。
- `fayo-dtl-heartbeat.service.example` / `fayo-dtl-heartbeat.timer.example`：
  systemd 只读心跳探针。
- `crontab.example`：等价 cron 写法（二选一，勿同时启用两套）。
- 启用预检清单见下文同名小节（once 预览、journal、权限、回滚）；
  只读校验 `node scripts/dtl-timer-preflight.js`，不安装/启用任何单元。
  本目录文件清单由既有测试锁定，清单并入本 README、不新增文件。

## 部署前置（主 Codex 核对）

1. 私有配置 JSON 与全部研究目录在持久私有卷上，权限 0700/0600；
   配置路径不得落在 agent `outputDir` 内（原 CLI 拒绝重叠）。
2. 运行用户、Node 路径、工作目录按现场替换占位符；时区 `Asia/Shanghai`。
3. 先手动跑一次 `status`（应为 `unconfigured`/`needs-data` 等非阻断态）
   与一次不带 `--apply` 的 `once` 预览，再启用 timer。
4. 失败退出码须接入现场告警；`failed-stop-and-audit-before-retry`
   不得由调度器自动重试掩盖，须先审计私有 journal 再 `--ack-failure`。
5. 零新增费用、无外部 API 运行依赖；不改正式策略/权重/阈值/权限。

## 启用预检清单（未部署 / NOT DEPLOYED）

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

### 启用前逐项核对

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

### 启用后验证（主 Codex 执行，本批未做）

- [ ] `systemctl list-timers`（或 `crontab -l`）只出现选定的一套，
      下次触发时间与上表一致。
- [ ] 首次触发后查 journal/日志：research 单次运行退出码与
      `status` 心跳一致；无重复分发、无 attempt 无结果悬挂。
- [ ] 人为制造一次 heartbeat 失败（如临时指向坏配置的副本）确认
      告警真的到达，再恢复；不得用真实 journal 做破坏性试验。

### 回滚

1. 先停调度：disable/stop 两个 timer（或移除 crontab 两行），
   确认无在途 `once --apply` 进程后再动文件。
2. 保留私有配置与 journal 原样备审计，不删、不改写封存状态；
   `failed-stop-and-audit-before-retry` 未审计前不得 `--ack-failure`。
3. 移除已安装的 unit 文件并 `daemon-reload`（cron 则删行）；
   回到「模板未部署」状态后重跑只读预检确认。
4. 回滚不回退代码与证据：已封存的补跑状态/attempt 记录保留，
   重新启用时按原计划续跑未完成 key，不重分发已完成 key。
