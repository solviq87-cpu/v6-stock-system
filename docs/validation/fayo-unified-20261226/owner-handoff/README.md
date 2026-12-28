# 绯曜单人所有者专线交接

截至 2026-12-26 13:06 UTC，#1151 和 integration/fayo-wb129-phoenix-20261226 均为 7e33433a2a288a2c5bd107c3ca3faeec61bcb06c，树 cc51a0f83549b687e87ee7912d0f6abe76a9f365。请从该提交独立检出，返回独立差异和回归。主工程继续推进 #1151，负责复核、整合、缓存和提交，不要求候选停在这个版本。专线不向现有分支写入。文件表中是基准提交的原始摘要，路径相对于仓库根。

## 修改范围

- 专线独占所有者身份、旧共享撤销、观看口令与邀请、设备会话、找回及本人绑定。主要文件为 V6_BO/src/server 下 access-settings、assistant-principal-identity、owner-recovery、private-otp、session-header-token、settings-paths、user-config-store，及 public/nova 下 access-receipts、device-timing、home-session、tianshu-session、client 和权限映射。
- 专线独占公共通道废弃、私密收件人核验、通道配置、私密回执和历史兼容。重点是 feishuq.js、src/server/feishu-*、private-probe-request、manual-note-request、pushlog-original-archive、src/core/feishu-receipt、notification-*、private-risk-feishu-delivery、public/nova/operations.js、push-log-readout.mjs。撤销公共通道后，旧配置、队列与旧会话不得触发回退外发。保留历史记录及拒绝原因。
- 账户归属、身份切换、数据隔离与写入权限归专线。account-readout、account-write 和持仓/模拟盘处理器仅修改这些段。资产计算、账本语义、模拟撮合、持仓风控和策略由主工程维护。单人所有者仍要区分未登录、已失效、设备待确认及本人授权。
- server.js 是共享文件，仅提交上下文差异。专线处理 roleOf、isEditorReq、requireEditor、/api/lock/*、配置中的通道与身份、私密校验和通道选择、/api/test-push、/api/settings/feishu、/api/feishu/probe、手动通知和 /api/push-log。基准锚点为 12519、12914、26252、26592、26624、26698、26854、26986、27029、27034、27556、28643、28732、29033、29240、32361 行。server.js 属原信号冻结文件，保留原指纹与断言，差异单列说明，禁止重写基线。
- public/nova/tianshu.html、app.js、ui.js、muse-live.js、旧页面和 public/assets/app.js 只交身份、登录、账户权限与通知区段差异。原生会话 2447、日志 7694、私密通道测试约 7805、editorMenu 8481。保留 7e33433a 的读取失败分类、量化分母、行情时钟、C19 历史缺证及筛选。主工程持有选股、行情、复盘、学习、图表和新闻等业务区段。public/sw.js 由主工程集成后统一重算。共享测试按范围新增，不覆盖他线，不重写 1229 项及 #168。
- 专线保留撤销前后的访问与历史数据迁移、原入口冷启动、无旧身份留存、双设备、无公共兜底和拒绝后不二次发送的隔离证据。无需真机重复证明纯工程不变量。主工程在实际接收补丁时按新基准三方核对，并按新旧会话分别复测。旧双身份结果留作历史对照。

## 单次飞书授权与遗留

只有当前主工程会话持有一次“绯曜系统测试”的本人私密通道测试授权，不转交。专线禁止实发、改生产配置、重绑或索取密钥。当前主工程尝试发送 0 次。隔离工作环境原通道诊断为 missing / not-verified，不能确认收件人。原自检固定标题为“推送通道自检”。飞书受理与实际收件分别记账。

基准已带 FN063、FD008–FD012 的私密自检日志重读与拒绝分类。附带的 rejection-projection-review-only.patch 是独立评审件，未写入产品。受控服务拒绝后立即退出，原档保留但重启后列表缺该条，等待写入则可见。专线合并同段时请保留该不变量。主工程另有行情相似度等冻结文件独立差异，互不覆盖。未部署、未合并、未代签。
