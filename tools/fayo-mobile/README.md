# 绯曜 FAYO 移动开发工作台 v1.0

独立开发工具，手机 Safari 可访问 HTTPS 页面；不依赖电脑上的 Python/Git，也不依赖 GitHub Actions 生成候选。候选 PR 仍由原仓库正常 CI 验收。**这是待真实云端验收的试用版，不是生产服务。**

## 功能与边界

- 固定读取 `solviq87-cpu/v6-stock-system` 的 `dev`，获取实际 Git 树、文件 SHA、开放 PR 冲突路径。
- 每轮手动选择至多 3 个允许的现有 JS/CJS/MJS 文件和 3 个只读测试文件，支持 48000 UTF-8 字节以内的公开任务。单文件读取不超过 18000 字节；源码合计 32000 字节，测试合计 30000 字节。太大的任务应拆轮。
- 以整文件候选和原始 SHA 绑定替代易出错的文本替换锚点。最多两次模型调用：开发、独立角色审查；未发现改动则正常结束，不强制生成代码。独立角色审查不等于不同模型或真实测试通过。
- 明确确认后才创建唯一 `fayo-mobile/…` 候选分支和草稿 PR；发布前再次核对 dev 与开放 PR。无自动合并、自动部署、实盘交易或候选代码执行。未开 PR 的其他独立分支仍须人工协调。
- 预算预留与调用状态写入独立私有仓库，先持久化再发送模型请求，账本不可用则禁止调用。默认累计估算上限 3 美元，不是实际账单硬限额，也不是 OpenAI 赠送余额。实际消耗以 OpenAI 平台为准；没有自动充值或付费重试。
- 管理员登录、HTTPS 来源核对、Secure/HttpOnly/SameSite Cookie、登录节流；密钥仅服务端环境变量。模型输出按不可信输入处理，拒绝受保护路径、疑似凭据和新增高风险能力（启发式检测，不是完整安全证明）。
- 首版仅支持一次一轮，当前任务/候选差异在服务端内存中；服务休眠或重启可能丢失未发布候选，已经写入 Git 的预算和已提交分支保留。不支持跨重启恢复整份任务、自动连续多批或自动测试。建议每轮结束及时查看回执。

## Render 独立部署（不连接原生产服务）

1. 使用本目录源文件。若通过 GitHub，选择 `tools/fayo-mobile-developer-v1` 分支，不使用 `dev`。新建独立 Web Service，Python 运行时，Free 规格。若从包含原仓库的分支部署，设置 Root Directory 为 `tools/fayo-mobile`；若不能设置 Root Directory，则使用下面的路径命令。关闭自动部署；不要修改现有生产服务。Render 免费实例可能休眠、重启，且免费用量有上限；避免添加付费资源，实际费用由账户方案和用量决定。
2. Build Command：`python -m py_compile tools/fayo-mobile/mobile.py && cd tools/fayo-mobile && python -m unittest -q test_mobile`
3. Start Command：`python tools/fayo-mobile/mobile.py`。若已将 Root Directory 设置为 `tools/fayo-mobile`，对应命令改为 `python -m py_compile mobile.py && python -m unittest -q test_mobile` 与 `python mobile.py`。Health Check Path：`/health`。
4. 使用 Render 的 Environment 页面直接设置以下环境变量，不在聊天、公开源码、前端页面或日志中填写真实凭据：

| 环境变量 | 用途 |
|---|---|
| `FAYO_ADMIN_PASSWORD` | 至少20字符的独立强密码；未设置时锁定登录 |
| `OPENAI_API_KEY` | 赠送额度所属组织下新建的、受限项目 API Key |
| `GH_TOKEN` | 有明确期限的最小权限 GitHub fine-grained token，只授权目标源码库及独立私有预算库；Contents 读写、Pull requests 读写及必要 Metadata 读取。不要授权 Administration、Secrets 或 Workflows；优先使用现有安全授权机制。此 token 的仓库内容写入权限并非分支级限制 |
| `FAYO_STATE_REPO` | 独立私有预算仓库的完整名字，例如 `solviq87-cpu/fayo-mobile-ledger` |
| `FAYO_MODEL` | 默认 `gpt-6.2-sol`，以你实际已授权且可用的 API 模型为准；更改模型前核实计费 |
| `FAYO_BUDGET_MICRO_USD` | 默认 `3000000`，即 3 美元累计预留估算；不自动重置旧账本 |
| `FAYO_ORIGIN` | 可选，准确的 HTTPS 入口（无末尾路径）；Render 默认可用 `RENDER_EXTERNAL_URL` |

5. 必须由负责人在同一 GitHub 所有者下创建独立 **Private** 仓库，默认分支 `main`，不配置工作流、不共享给无关方。只在首次初始化时创建根目录 `ledger.json`：

```json
{"version":1,"calls":[]}
```

此文件仅用于保存预算预留和随机调用回执，不保存真实密钥、任务内容或候选源码。不得反复重建、清空、公开、回滚账本。历史记录缺失时禁止继续调用。使用新的 API 组织也应单独管理其账本。初次设置须检查 OpenAI 赠送额度适用范围、有效期和实际组织用量限制；本工具的估算不能防止组织其它应用或 API Key 消耗同一余额。

6. 部署成功后先打开 `/health`，再用 Safari 登录，读取预算，扫描仓库；先确认无费用预检通过。第一次真实开发仅选择一个小文件，检查 OpenAI 模型结果、实际账单记录、独立审查和草稿 PR。**不要在未经真实联网、浏览器、权限和安全验收之前将其用于重要生产业务。**
7. iPhone Safari 通过分享菜单“添加到主屏幕”，作为独立网页应用入口使用。

## 本地验证记录

- `python -m unittest -v test_mobile`：16 项离线回归通过，GitHub 与 OpenAI 均使用模拟响应。含真实本机 HTTP 登录、Cookie、跨来源拦截、静态页面接口及状态检查。
- `python -m py_compile mobile.py test_mobile.py`：通过；`node --check app.js`：通过。
- 浏览器点击验收尝试被本测试环境的本地地址访问策略拦截（ERR_BLOCKED_BY_ADMINISTRATOR），未通过浏览器实测。真实云端服务、实际 API 账户与真实 PR 发布尚未验证。
- 本次未调用实际模型 API，未部署生产，不申请额外付费服务。
