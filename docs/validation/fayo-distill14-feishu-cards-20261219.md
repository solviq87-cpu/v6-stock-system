# 14号下一波蒸馏：DSA 报告/飞书五类卡版式字段序实际接入（2026-12-19）

范围：#1149 本地源 `~/workspace/fayo-frontend-wiring-src`，待统一攒批
推送，未合并、未部署、未签收、零新增费用。**只构建卡片载荷，不发
真实通知**（恒 `delivery.state='not_sent'`，无回执不显已送达）。

## 蒸馏来源与许可证

- daily_stock_analysis（ZhuLinsen/daily_stock_analysis，**MIT**；受审
  SHA 见 `fayo-two-project-distill-compare-20261219.md` D1/D5）：只借
  决策仪表盘字段序（核心结论→评分/趋势→买卖点→风险→催化→检查
  清单）、飞书卡片渲染/超长截断/降级披露语义。独立实现，未复制
  代码、未下载运行外部代码；如将来复制须保留 MIT 声明。
- 五类卡字段结构/层级/措辞按绯曜冻结交接规范 §10.1、§C.2（策略/
  选股/市场风险/持仓风险/每日复盘），不采用 DSA 的 LLM 评分买卖点。

## 实际落地

- `V6_BO/public/nova/muse-distill14-feishu-cards.mjs`：
  `buildFeishuCard(input)` 输出飞书 interactive 卡 JSON + markdown
  兜底；字段序固定 `DASHBOARD_FIELD_ORDER`（结论→证据→趋势→关键
  价位→风险→催化→检查清单），缺段显「未判定」不跳过造假完整。
- 评分买卖换真实证据：证据完整度只由带 `source+asOf` 的真实证据
  条数复算；`score/rating/buyPoint/sellPoint/targetPrice/llm*/model*`
  任一出现整卡拒绝（禁模型编分）；关键价位无真实证据=未判定，
  永不生成买卖指令；持仓风险卡主按钮仅「查看持仓风险」。
- 无有效证据时结论降「未判定」不照抄调用方结论；未来时点证据不
  计入（防未来函数）；必填字段缺失逐项列名，合法零（resultCount/
  affectedCount=0）不算缺失；关键数字至多 4 项、缺数显未判定不填零。
- 安全：webhook/secret/token/password/apiKey 入参整卡拒绝且不回显；
  必涨/必买/稳赚等绝对词拒绝；拒绝信封经判定真源 `payloadRejection`
  整卡不构建；演示卡（isDemo）拒绝构建为可发送载荷；markdown
  4000 字截断。

## 验证

- 新增 `V6_BO/test/muse-distill14-feishu-cards.test.mjs` 3/3：五类
  齐备/字段序/不发送、模型编分与敏感字段拒绝不回显、无证据未判定/
  未来证据不计/必填缺失列名/合法零。
- 与 distill14 策略计算合跑 9/9；架构门禁
  `muse-architecture-convergence` 13/13（本模块已接判定真源）。

## 对应原编号（代表，逐号中央绑定）

R21（飞书智能联动）、REPORT04（指标与证据核对）、EV07（证据）、
FLOW07/FLOW08（风险→通知→持续跟踪）、C25（推送）、SYS14/SYS23。

## 如实口径与未验

- 326 转完整 0，还剩 326 项，签收 453/1229 新增 0，不虚报。
- 未验：hub/正式入口中央注册（防并行冲突，待 19/20 号集成）、
  真实证据回包注入逐卡对账、飞书真实通道发送与回执（待本人配置，
  本模块不冒充已实发）、真机渲染。
