# FAYO 独立数字孪生开发智能体

开发工具候选，采用官方 OpenAI Agents SDK 0.27.0 和 Responses API；不属于 FAYO 生产运行包。2026-12-12 用户确认赠送余额 $93、Playground 成功，并最终取消 $13 余量，要求使用赠送额度继续开发。此处累计预留上限为 $93，无自动升级高价模型、充值、服务采购或生产接线。

当前现场：已复用本轮 Cloud，安装独立 Python 环境并初始化仓库外私有状态。`enabled=false`，没有 API 密钥，本工具真实模型请求为 **0**。官方 OpenAI Developers 插件已找到并建议安装，尚未确认安装；没有声称应用其技能。平台项目创建、赠送额度到期日、自动充值关闭、没有额外按量付费的核验及本工具真实连通性仍未完成。用户 Playground 成功不替代上述核验。共享浏览器启动失败，因此没有冒用用户平台登录态。

## 接续范围

唯一任务账本仍为 [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168)。继承两级 AGENTS、DEPLOYMENT、HANDOFF 和原 [DTL RUNBOOK](../../V6_BO/docs/validation/digital-twin-20261211/RUNBOOK.md)、[80/452 投影](../../V6_BO/docs/validation/digital-twin-20261211/acceptance-80.json)，运行前绑定六份文件的 SHA256；不得复制新任务表或重算已有效的实验。配置时最新 dev 为 `f74fd567`，已正常包含 #1035；后续按实际最新 dev/活动 PR/唯一 owner 续接未结条件。

已有 `scripts/fayo-ai-v2` 和手动 Actions 开发器保持原样。复用其凭据检测与 JSON 值校验。新增本地 Agents SDK 入口是为了提供隔离开发工具和跨次累计额度账本；没有启动旧 1.0/2.0/3.0 工作流，也不把它们纳入本地额度硬上限。不要让其他客户端使用此专用项目密钥；其他来源消费、Playground 历史支出和供应商扣账延迟并不受此本地账本控制。

模型默认 `gpt-5.4-mini`，无高价自动回退。标准文字价格于 2026-12-12 从 [官方价格页](https://developers.openai.com/api/docs/pricing)核为输入 $0.75、输出 $4.50 / 百万 token；本工具按两倍价格、请求 UTF-8 字节上界加消息余量和完整输出预算**先记账后请求**，不使用缓存折扣、不退还预留。计入推理输出预算，固定 default 服务等级，不用搜索/文件/图像/音频等托管工具。预留消耗是保守上界，不代表实际账单金额，可能提前停止。

## 本轮已落地的权限边界

- 模型仅可读公开快照、写主 Codex 指定的精确 DTL 文件、运行固定 Node/Python 检查；每次最多八轮模型交互，模型内最多三次检查，最后再由监督进程固定检查一次。
- 检查使用实际 Bubblewrap Linux 命名空间，断网、只挂载公开源码和系统程序，不能访问主环境 HOME、API/GitHub 密钥或生产目录；有 CPU、时间、文件、进程和 Node 堆限制。隔离不可用即失败，没有普通 shell 兜底。
- API 密钥只在监督进程中使用，支持私有环境变量 `OPENAI_API_KEY`，或仓库外用户目录 `~/.local/state/fayo-twin/api-key`（0600）。不要设置正式仓库 Secrets/生产变量，不在聊天或命令参数中提交密钥。
- 私有状态目录 0700，策略/锁/累计预留账本 0600，原子持久化及进程锁；丢账、权限异常、超额、到期、未知账务均拒绝。HTTP 429（含 insufficient_quota）和其他错误闭锁；SDK 自动重试关闭。失败/超时预留不退还，不自动重置额度。
- 监督进程的 `submit` 独立创建开发分支及 **Draft PR**。模型无 GitHub 凭据或发布工具；没有合并/自动合并/生产发布入口。主 Codex 审核并保留唯一正式合并及发布权限，远端完整门禁仍须通过。

沙箱是权限与资源防护，不保证任意恶意代码永远无漏洞，也不是生产安全或真实业务验收。模型产物和固定测试仍需主 Codex 审阅。

## 主 Codex 的继续配置入口

使用本轮实际已安装的 `~/.local/share/fayo-twin-venv/bin/python` 调用 `worker.py`。可复建依赖为 `uv sync --frozen --project tools/fayo-twin-agent`，不会调用模型。`status`、`init`、`set-key`、`stop` 不调用 API；`smoke` 和 `run` 会在所有条件符合后消耗赠送额度。`submit RUN_ID` 只提交成功产物，不请求模型。

已初始化的私有 `policy.json` 包含开关、$93 累计上限、项目 ID、额度有效期、最新余额、核验时刻和到期时刻。由主 Codex在真实平台核验后填入：`gift_only_no_paid_fallback=true`、`auto_recharge_disabled=true`、`billing_evidence`（脱敏记录引用）、`billing_verified_at`、`verification_expires_at`（最多24小时）、`expires_at`、`pricing_verified_at`（最多7天）及专用 `project_id`。`account_remaining_gift_nusd` 为余额美元乘1e9；`reserved_at_verification_nusd` 必须记录核验当时本账本已预留值，不能清零历史或增加已授权上限。官方账户与消费控制未经证实时保持关闭。

**本地累计上限和 OpenAI 项目月预算均不是账户赠送余额的实时硬保证。** 账务状态未知时不启用；若账户仍可自动转按量扣费，就不符合本次授权，应先在平台解除付费回退。不要凭“已关闭自动充值”一个条件就认定不存在后付费。无法核实则保持阻断，不用余额查询的非公开接口或管理密钥兜底。

专用项目建议名 `FAYO-DTL-Development`，仅允许 Responses 所需权限与选定模型。项目和密钥还未创建/注入；不得把建议名写成已完成。密钥注入优先使用现有安全秘密管理；仅用户本地交互时才使用 `set-key` 的隐藏输入，不输出密钥、不覆盖现有密钥。首次 `smoke` 也经过同一累计预留守卫，成功才记录本工具连通性。

`task.json` 同样置于私有状态目录，由主 Codex核对最新总表/活动 PR 后生成；不是新台账。必须包含：

```json
{
  "claim_url": "https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-实际已有认领",
  "claim_sha256": "实际认领评论body的SHA256（运行前再次实读，变化即停）",
  "base_sha": "实际最新dev的40位SHA",
  "inherited_sha256": {"六份继承来源路径": "status输出的实际SHA256"},
  "condition_ids": ["实际原细分条件ID"],
  "objective": "同一责任线尚未完成、没有其他活动PR重复修改的具体目标",
  "write_paths": ["V6_BO/tests/dtl-明确授权的文件.test.js"],
  "tests": [["node", "--test", "V6_BO/tests/dtl-明确授权的文件.test.js"]]
}
```

初期写入仅开放原 DTL 隔离目录及 `dtl-` 专项测试精确路径；原验收来源不可写。跨线正式源码问题交 C/A/QS/D 原 owner，不为自动执行扩大范围。最终成功产物是仓库外 `run-*/delivery.json` 和 `change.patch`，附具体基础版本、原条件和固定实际检查。主 Codex可调 `submit` 使用既有 GitHub 身份提交独立草稿；没有凭据就停止，不索取 PAT 或拓权。创建 PR 后在本聊天附上 PR。

## 验证与回退

离线测试命令：

```sh
uv run --frozen --project tools/fayo-twin-agent python -m unittest discover -s tools/fayo-twin-agent -v
```

11项离线测试已通过，包含真实 Agents SDK → Mock Responses → 写代码 → 实际 Node 沙箱测试 → 生成补丁的完整本地闭环。测试的 API 返回来自 MockTransport，不能当作真实 API 连通或真实任务开发；另有并发最后一笔、丢账/到期/付费回退/错误闭锁/凭据隔离测试。首轮两失败和修后日志均保留于本轮 scratch，完整业务回归另记实际结果。新增只读 CI 不注入 API/GitHub 写入秘密，只跑离线测试。

回退：先 `worker.py stop` 闭锁调用，再反向撤销本工具/只读工作流/交接增量。保留私有账本及已消耗额度；不得删除后重新初始化以重新获得 $93。没有生产代码、策略、账户或历史数据迁移，不改变原发布门禁，也没有长期在线/会员结束后持续运行的承诺。
