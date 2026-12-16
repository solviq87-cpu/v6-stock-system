# 天枢智策全页面真实数据接通专项（2026-12-16）

基线：`dev@d2b38313c67be7c2afbbcc1704858fc517bead37`；隔离分支 `fix/tianshu-live-data-20261216`。
范围：40 张卡 / 105 条路由（`docs/validation/fayo-muse-handoff-20261215/integration/cards.csv` 为分母）。
保持已确认界面设计；不改正式策略、权重、阈值与交易规则；不操作真实账户；零新增费用；
隔离测试不触发真实飞书发送；不直接修改生产。正式发布与现网逐卡验收由正式授权流程完成，
本文件不构成生产验收签发。

## 已修复的确定性映射错误

- 推送日志：后端 `log[]`（旧前端读 `logs/items/rows` 恒空）。
- 复盘：后端 `rows[].windows[]` 的 `days/changePct`（旧前端读 `t1/t3/...` 恒空）；
  未到期与缺价保留分母，不以成熟样本冒充全部。
- 风险：`summary.capital/positionPct` 与 `cfg.maxPosPct/stopPct/reducePct/takePct`；
  估值不完整时仓位显未知，不填 0；接 `/api/risk-workbench`，提醒静音走
  `POST /api/risk-workbench/alerts`（只静音通知，不改风险判断）。
- 模拟盘：接 `/api/paper`、ledger、execution-score、execution-report（旧前端硬编码 `sim:null`）。
- 短线池：后端 `candidates[]`；全部命中跟随 `nextCursor` 分页去重。
- 市场：六大策略/形态只来自真实策略接口，live 不再返回演示形态；
  雷达读 `opportunityRadar.items` 与快动信号；板块缺失值保留未知，不转 0；
  交易状态读 `marketClock.trading`。
- 个股：`ma/flowWhy/asOf` 映射，接 `/api/kline-marks` 与 `/api/stock-news-risk`；
  K 线保留原始成交量单位，标记按日期叠加。
- 检测中心：展开 diag 的 backoff/dayGuard/financial/notificationArchive 等分段，
  并接 readiness/capabilities/agent-status/learning-runtime，不再压成一条通用项。
- 研究/高级卡：逐卡「读取真实数据」懒加载（导航不触发写入）；
  写动作只在明确二次确认后调用原后端动作，危险区不盲目执行无参数动作。
- 飞书：接 `/api/settings/feishu`、investmentAssistant 偏好（带 expectedRevision）、
  助手历史；通道未配置不冒充已绑定，测试推送二次确认且受理≠送达。
- 持仓/模拟盘写闭环：新增/锁仓/清空、暂停/重置均走原后端动作并回读；
  静音沿 `{action:"mute",code,muted:boolean}` 合同。
- 竞价：行点击读 `/api/auction-review` + `/api/review-detail` 冻结信号与次日证据。
- 身份：OTP 投递状态接 `/api/lock/otp-delivery`；unlock/trust 回原登录入口完成，
  业务页不复制口令表单；设备清理动作可达。
- 正式模式演示残留：live 启动清除静态演示文案并以真实状态填充
  （身份、通道、手机、设备、ETF/政策、新闻、竞价、复盘 teaser、检测计数）；
  显式 mock 仍完整保留并明确标注演示。

## 状态口径

空、缺失、过期、锁定、只读、未运行、零命中与失败分别明示；
缺字段显「未知」，不造数、不填 0、不以演示填充。来源时点、接收时点与证据时点分开。

## 发布兼容性评估

本专项只改前端适配层与展示（`V6_BO/public/nova/tianshu.html`）、
SW 缓存哈希（脚本生成）与前端回归测试；不改认证、权限、签名、网关、Guardian、
备份、恢复、停写、重启或发布流程本身，不新增发布入口、不削弱任何门禁。
前端调用的写动作均为原后端既有动作与原权限/确认语义。
回退：回退本 PR 的前端与 SW 哈希即可，保留全部私有数据、配置与历史记录；
回退不触碰发布机制。隔离验证通过不构成生产授权。

## 验证记录

见同 PR 的 CI 与 Issue #168 回执。本地定向测试、受影响模块测试、
`npm run check`、SW 哈希校验与本地全量回归结果在集成时逐项记录；
任何 fail/cancelled 不推送。生产现网逐卡验收在正式发布后另行完成并回执。

### 后端形状复核修正（同日）

- 风险告警读 `alerts.groups[]`；复盘对照行（role 非 selected）不进分母；
  竞价 outcome 百分字段为小数比率，展示换算为百分比。
- 个股简报读 `brief.brief`，洗盘读 `wash.reasons[].text`；
  新闻风险按 `status/canRecommend` 明示，ok 不等于安全。
- 证据工作台带必需 `mode`；板块上下文带必需 `date`；雷达读 `view=market-frame`。
- 公共因子、缓存/磁盘台账、自适应市场、完整实验为显式 POST 计算，
  导航与卡片读取不自动触发；回测读取只读 result/account，
  不以 GET `/api/backtest` 触发计算。
- 订单账户走 POST `{accountId,action:read|risk-evidence-status}`。
- diag 子项不健康时 `ok:false` 仍展开各分段，不压成整卡失败；
  锁定/只读语义不变。
- 飞书通道读 `private/public.{configured,masked,status}`；
  短线池为 view 可读；竞价/盘中价格 0 按未知处理，不作真实报价。

### 本地验证（集成前）

- 定向：`tianshu-ui-integration` + `tianshu-session-http` 18/18 通过。
- 受影响：SW 缓存/升级、产品合同、发布溯源 31/31 通过。
- `npm run check` 通过；SW 哈希 `0d7e037e031f`（脚本生成并校验）。
- 本地全量回归在最终代码上执行，结果见 Issue #168 回执；任一 fail/cancelled 不推送。
- 浏览器桌面/手机验收以 CI 视觉几何与正式发布后现网逐卡验收为准，
  本地静态测试不冒充真机/现网验收。

### 全量回归与条件例外（2026-12-17 00:11 批准）

- 第一跑（并发 6、缺 CI 依赖）：16,491 项，16,417 通过 / 65 失败 / 4 取消 / 5 跳过。
- 补齐 CI 等价依赖（typescript、scikit-learn 1.8.0）并降并发 2 重跑：
  16,514 项，16,506 通过 / 3 失败 / 0 取消 / 5 跳过。
  3 例均为本机资源上限（DTL 子进程超时、150MiB 档案内存保护、临时盘 ENOSPC），
  与本专项改动无关；天枢定向 18/18 通过。
- 所有者批准条件例外：推送建 PR，CI 全部检查全绿才合并；
  任一红灯不合并、先修根因。本地结果不如实记为全绿。
