# AGENTS.md — 量化看盘项目 AI 协作规则

<!-- FAYO-RELEASE-COMPAT -->
## FAYO 发布能力保护规范（永久生效）

1. GPT、MUSE、WorkBuddy 和所有后续开发、维护工具共同遵守。根目录 AGENTS.md、V6_BO/AGENTS.md、DEPLOYMENT.md 同步保存本规范，纳入现有 V6 CI。
2. 凡修改认证、权限、签名、网关、Guardian、备份、恢复、停写、重启或发布流程，必须评估发布兼容性。按实际影响判断，包括共享依赖、配置及脚本。
3. 改前确认已可用的发布入口、版本、身份与回退能力。改后在同一 PR 的 DEPLOYMENT.md 记录基线、影响、实际差量、验证证据与回退路径，逐项证明能力未退化。
4. 门禁增改必须实测合法成功和异常拒绝。禁止循环依赖、成功不可达、无理由永久阻塞。区分授权前能力、授权后独占、停写后备份及重启后实证，按阶段取得证据。
5. 仅保留原必要保护和真实故障要求的补充保护。不得擅自将可选检查作为发布前提，不得削弱身份、权限、验签、审计、数据保护与安全回滚。不得伪造任何通过状态。
6. 发布机制变更须在隔离环境验证连续版本更新、备份恢复、异常中断、回滚及数据连续性。回退前后核对程序身份、账户配置、历史和新增记录。隔离通过不构成生产授权。
7. 发布回归未通过不得合并。不得删除有效断言、伪造结果或跳过必要检查。修正实现后重跑受影响用例，保留失败依据。
8. 本次故障纳入永久回归，覆盖版本起点失配、写前恢复生产者缺失、停写未排空、错误复用备份、程序新旧清单混用及重启后误判。新增同类故障须增加回归用例。
9. 合法更换工具、AI 账号或执行者必须保持原部署能力。按原授权主体、签名和任务证据交接，不绑定聊天、个人账号或工具名，不复制凭据或扩大权限。
10. 后续执行者从仓库继承本规范及既有有效机制，沿用唯一任务记录和已有验证。不依赖历史聊天、不重复建设、零新增费用，保持原业务、安全和数据保护标准。

仓库根目录使用 Linux 和 Node 22 运行 `node --test --test-concurrency=1 scripts/ci/release-compatibility.test.cjs docs/operations/fayo-gateway-168-baseline-20261216/security-review.delta.test.cjs`。私有网关实接差量按原隔离工单补验。CI 结果、合并、生产安装与实际业务验收分别记录。
<!-- /FAYO-RELEASE-COMPAT -->

> **2026-12-12 强制架构约束**：OpenAI API仅作仓库外独立环境的临时开发工具。正式仓库/生产/数字孪生运行模块禁止API调用、SDK依赖、密钥、相关环境配置或运行依赖；额度耗尽、密钥失效、服务停止不得影响FAYO任何功能或产生额外费用。覆盖历史开发器例外，主Codex保留唯一正式合并发布权。见根目录EXTERNAL_DEVELOPMENT_BOUNDARY.md。

> **2026-12-11会员补正**：现网只确认WorkBuddy及专用网关，不假定另有Windows/WSL主机。按根AGENTS及唯一#168/7620239621分别验证会员、当前Cloud、实际生产主机停止的影响；历史本机包不是现场，不擅自迁移/增费/拓权。

> **A33 本地设计技能入口**：涉及当前 nova 界面、布局、双端交互或行情卡片时，先读取 [FAYO Design Skill](docs/skills/fayo-design/SKILL.md)。它复用本仓库原开发门禁及最新用户批准的视觉方案，不覆盖原权限和发布规则，不表示私有插件已连接。

> **部署交接必读**：接手后台、网页、飞书或发布配置前先读仓库根目录 [DEPLOYMENT.md](../DEPLOYMENT.md)。代码变更与部署清单更新放在同一个 PR。

> **2026-11-15 最新“整体换血”要求**：当前产品改为独立的「绯曜 FAYO」，正式入口统一使用 `public/nova/` 的全新原生前端。旧页面和旧 DOM 只作为恢复/历史回归源保存，禁止新界面加载旧 CSS、旧控制器或 iframe。旧命名、七项导航和 DOM 布局锁不再限制新产品；117项功能迁移、已有数据/账户/权限与休市原时点门禁仍需独立核验。

> **2026-11-15 最新用户要求覆盖此前视觉指令**：此前 UI 原图、深蓝配色和主页字节冻结均为历史约束；本轮重新设计现有全部功能卡片/股票池，采用原创粉色与紫色科技风。周末保留最近交易日（通常周五）有效行情和池数据，标注原始日期；不能用刷新时间把旧价当实时，也不能清空已有有效数据。保留原业务权限与交易门禁。


> **当前 UI 与免费本机部署授权（2026-11-15，覆盖下文历史双主页字节锁）**：用户明确要求全面重构正式电脑/手机页面，不能只改登录配色。允许修改 index.html/mobile.html，但须保留全部业务 DOM ID、事件、策略、账户、权限和数据质量门禁，并更新有证据的新基线与回归测试，不能删除锁定测试。后台使用现有 Windows+WSL 与私人 Tailscale Serve，不购买云服务器；家用机停机则后台不可用。WorkBuddy 静态唯一发布者保持原约束。验收见根目录 UI_REDESIGN_ACCEPTANCE.md、ZERO_COST_HOST_DEPLOYMENT.md 和 SAFE_AUTO_UPDATE_OPERATIONS.md；代码/隔离测试不代表用户本机已经上线。

> **云端多端及周末规则（用户2026-11-09确认）**：手机、电脑是同一云端读客户端；两端分别可手动/自动更新，另一端离线不影响；账户、观察池和历史不能只保存在某台手机/电脑。休市继续刷新新闻公告，盘面标注最近交易日并冻结，不触发模拟成交；禁止重复采集和未经授权的收费接口。云端飞书唯一主实例，周末新闻公告可以继续发送，休市旧报价不得触发选股交易提醒；敏感信息仅私密通道且不能因为超时自动改发公共群。操作与验收见 `docs/CLOUD_DUAL_DEVICE_WEEKEND_POLICY.md`。

> **交接绝对不要忘国内目标（2026-11-13 用户明确覆盖旧目标）**：`https://af3c7822e6aafc135.app.workbuddy.host`；官方文档 `/console`，发布 `POST /api/publish`，仅单文件静态 HTML。先读 `docs/CHINA_WORKBUDDY_WRITE_TARGET.md` 和 `docs/AUTO_UPDATE_WORKBUDDY_20261113.md`；已实际发布，但首次大页面出现 Unicode 损坏，严格内容校验拒绝确认，须按精确哈希与加密快照恢复。发布 JSON 使用 ASCII Unicode 转义，不能放宽哈希校验。每个请求保留私有 `sharecode` 查询参数，禁止硬编码/记录凭据、猜路径或回退历史主机。自动更新采用唯一 managed-task 发布者，既有 hosted 任务每小时检查，GitHub 每 15 分钟只读巡检；仓库外私有文件注入解决 Secret 配置依赖，CI/SHA/owner 门禁不可绕过，本次任务运行结果待实际回执。 角色切换按 `V6_BO/config/repository-auto-update-owner.json` 执行停旧 scheduler→等在途结束且 journal.transaction=null（旧 owner 先恢复）→owner 变更 SHA 通过 CI→启新；owner 不能撤销在途写入，跨环境 flock 不互斥。

> 本文件对 AI Agent（Claude Code / WorkBuddy / 任何 AI 编程助手）生效。
> 每次修改代码前必读。用户已确认（2026-10-28）。

> **两张主页强制保持完全不变（2026-11-09）**：`public/index.html`、`public/mobile.html` 不许因选股优化修改，且 `tests/picks-three-k.test.js` 对两份主页执行原字节 Git Blob 锁定。只改已存在的 `/picks.html` 选股内页：电脑左右栏、手机单列可滑动，命中条件在股票卡片上，点股票展示日K/月K/年K三按钮，无多余策略库堆砌。详见 `docs/HOMEPAGES_LOCKED_SINGLE_PICKS_20261109.md`。

> **最高优先级 UI 参考图（用户一再强调）**：手机 `7165.jpeg`、电脑 `E419BE1D-AB04-4D50-A482-8676AE7FB869(1).jpeg`。实际页面必须按图还原；手机可读性、桌面多栏比例、七项底栏、K线与解释都要实测。切勿把静态参考截图冒充线上实机验收，见 `docs/ORIGINAL_UI_REFERENCE_ACCEPTANCE_20261109.md`。不得为了视觉相似删除四套策略、云端刷新、模拟盘、风控、飞书与研究入口。

## 一、界面简洁铁律

**删掉多余的标语、说明文字和次要标签。**

- 界面上每一个元素都要回答"用户需要它吗？"
-  decorative 文字、重复提示、过期标签——直接删
- **自测方法**：如果把说明文字全删掉，界面就看不懂了 → 说明布局本身有问题 → **重新设计布局**，不是加更多文字去解释

## 二、改动质量铁律

**每次修改必须同时兼顾三个体验，缺一不可：**

| 体验 | 含义 | 检查点 |
|------|------|--------|
| **用户体验** | 最终用户在手机/电脑上看得到、点得到 | 功能正常、界面不混乱、提示清晰 |
| **开发体验** | 后来维护代码的人（人或AI）读得懂 | 注释说明"为什么"而非"是什么"、命名清晰、结构合理 |
| **AI Agent 体验** | AI 改代码时不会误伤、不会踩坑 | 版本号一致、测试可回归、配置不污染、模块边界清晰 |

**底线：不能破坏现有功能。**

- 改 A 功能前，确认 B/C/D 功能不依赖被改的代码
- 版本号四端同步 bump（server.js / index.html / mobile.html / sw.js）
- 改配置时注意区分"本地副本配置"和"线上配置"，不要把 pushRole=replica 之类的本地状态带到线上

---

*最后更新：2026-10-28*

> 20261106aw：完整监视历史离线归档恢复，操作见 integration/MONITOR_HISTORY_ARCHIVE_OPERATIONS.md；原as协议/四策略/双端布局保留。

> ax新增研究参数消费预期修订保护，未接后台/HTTP；见integration/REVISION_CONSUMPTION_OPERATIONS.md。

> ay新增双端同源只读风险卡/关联新闻展示与K线切股竞态修复；数据未认证保持观望，新增需求尚未全部完成。

> ba：三路授权网关并行采集核验，来源尚未接通认证；操作见integration/PARALLEL_MARKET_OPERATIONS_20261106ba.md。

> bb公开报价三路适配，新浪实测403，双源HTTP200不代表三家生产验收；见integration/PUBLIC_MARKET_OPERATIONS_20261106bb.md。

> bc可选SDK与公告研究采集，mootdx连接失败，efinance/巨潮单次实测成功；不作为实时或交易认证。

> bd登记14来源、增加Ashare/BaoStock适配与新采集器访问门禁，不代表全部已接通或全工程法律认证。

> be独立冻结信号远期价格观察CLI；非模拟盘净收益、不写账户。见integration/FORWARD_SIGNALS_OPERATIONS_20261106be.md。

> bf新增独立因子健康诊断CLI：冻结现有因子ID/版本/门槛，逐票输入质量与横截面均值漂移；不改权重、不认证收益衰减。见integration/FACTOR_HEALTH_OPERATIONS_20261106bf.md。

> bg按用户排除收费原生接口：新增腾讯/东财等一次性免费公开报价检查与双端带日期只读展示；非持续实时接通，不购买、不启用付费原生接口，旧生产许可门禁保留。见integration/FREE_QUOTE_PROBE_OPERATIONS_20261106bg.md。

> bh选择合并用户参考包的稀有类型样本剪枝修复；现有腾讯批量快照增原始时点元数据。收费接口不启用，盘中实时与全链消费时点门禁仍待，见integration/REFERENCE_MERGE_OPERATIONS_20261106bh.md。

> bi仅按用户六张照片逐行核对30条：7条本环境返回并接研究备用，凭据/客户端型待条件；新显式采集器、只读备用库和批量报价末级备用，禁止旧/未知时间补实时，禁止只读备份进lastPx。见integration/SIX_PHOTO_OPERATIONS_20261106bi.md。

> bl：模拟盘成交只认逐票原始报价时点15秒，持仓优先巡检；见integration/PAPER_ORIGINAL_QUOTE_OPERATIONS_20261106bl.md。

> bm：权威账本报价与风控marks保留逐票原时点15秒门禁；见integration/AUTHORITY_QUOTE_TIME_OPERATIONS_20261106bm.md。

> bn：共用仪表盘逐票快照原时点展示与风险覆盖统计，列表接收不替代报价时点；见integration/DISPLAY_QUOTE_TIME_OPERATIONS_20261106bn.md。

> bo：精选/趋势/连阳三类池保留同一价格行的来源和原始报价时点，不借其他快照补时间；见integration/POOL_QUOTE_OPERATIONS_20261107bo.md。

> bp：仓库根npm命令转发V6_BO，容器补Python/curl/flock基础依赖；见docs/GITHUB_UPDATE_20261107bp.md。
