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

## 增量补跑的接线现状（不冒充已自动运行）

`executeDtlIncrementalRerun` 已接入原 `runDailyCycle`（apply + 显式
research-only admission 时真分发），本批新增计划/结果 journal 落痕、
消费者注册映射（`dtlRerunConsumerMap`）与重启幂等。但**当前没有任何
生产调用方**向 `runDailyCycle` 传入 `dtlRerun`（证据 `current/previous`、
原消费者注册表、`journalDir` 均需责任方 DAT/C/QS 提供原件与消费者）。
在责任方接线前，定时模板只驱动原 agent 周期与心跳探针；不得宣称
自动补跑已在生产运行。接线时调用方须传私有绝对路径 `journalDir`，
计划先落痕再分发、结果封存后同计划重跑为 `already-executed` 不再分发，
计划无结果（中途崩溃）为 `interrupted-plan-requires-audit` 失败关闭。

## 文件

- `fayo-dtl-research.service.example` / `fayo-dtl-research.timer.example`：
  systemd 工作日盘后单次运行（占位符须由部署方替换）。
- `fayo-dtl-heartbeat.service.example` / `fayo-dtl-heartbeat.timer.example`：
  systemd 只读心跳探针。
- `crontab.example`：等价 cron 写法（二选一，勿同时启用两套）。

## 部署前置（主 Codex 核对）

1. 私有配置 JSON 与全部研究目录在持久私有卷上，权限 0700/0600；
   配置路径不得落在 agent `outputDir` 内（原 CLI 拒绝重叠）。
2. 运行用户、Node 路径、工作目录按现场替换占位符；时区 `Asia/Shanghai`。
3. 先手动跑一次 `status`（应为 `unconfigured`/`needs-data` 等非阻断态）
   与一次不带 `--apply` 的 `once` 预览，再启用 timer。
4. 失败退出码须接入现场告警；`failed-stop-and-audit-before-retry`
   不得由调度器自动重试掩盖，须先审计私有 journal 再 `--ack-failure`。
5. 零新增费用、无外部 API 运行依赖；不改正式策略/权重/阈值/权限。
