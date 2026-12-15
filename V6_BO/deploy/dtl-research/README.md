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
- `PREFLIGHT.md`：启用预检清单（once 预览、journal、权限、回滚）；
  只读校验 `node scripts/dtl-timer-preflight.js`，不安装/启用任何单元。

## 部署前置（主 Codex 核对）

1. 私有配置 JSON 与全部研究目录在持久私有卷上，权限 0700/0600；
   配置路径不得落在 agent `outputDir` 内（原 CLI 拒绝重叠）。
2. 运行用户、Node 路径、工作目录按现场替换占位符；时区 `Asia/Shanghai`。
3. 先手动跑一次 `status`（应为 `unconfigured`/`needs-data` 等非阻断态）
   与一次不带 `--apply` 的 `once` 预览，再启用 timer。
4. 失败退出码须接入现场告警；`failed-stop-and-audit-before-retry`
   不得由调度器自动重试掩盖，须先审计私有 journal 再 `--ack-failure`。
5. 零新增费用、无外部 API 运行依赖；不改正式策略/权重/阈值/权限。
