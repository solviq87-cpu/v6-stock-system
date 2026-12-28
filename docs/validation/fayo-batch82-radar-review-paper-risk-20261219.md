# batch82 雷达/复盘/模拟盘/风控接近完成项（2026-12-19）

分类核对（最新代码）：模块06 雷达48 + 模块09 复盘45
（muse-wiring-batch14）、模块07 持仓/模拟/风控20
（muse-wiring-batch15，C08/C10/FD101-115/FN021/FN091/RT100）、
模拟盘双账 paperView（muse-wiring-batch10）。
远端 #1149 head 696f284（batch80），本地 batch81 未推；
本批只改上述独占冷文件 + 新测试 + 本文件，未碰热共享文件
（boards/shell/cards/registry/batch16/sensitive 等），
待统一代理串行攒批推送。未合并、未部署、不签收、零新增费用。
控额度：本地实施，API gpt-5.6-sol 单次小审查 820 tokens
（空返回照计，未重试）。

## 修复（编号/业务，原反例复跑）
- 雷达 C38/FD124-131：坏代码（ABC/数字型）、模拟行、pct=999
  此前 ready 透传，现过滤计 rejected；generatedAt 未来/垃圾
  此前 ready，现整组 error；批次全 stale/future 此前 ready，
  现 partial（行保留不冒充 live）；receiver revision=-1/1.5、
  minimumPriority=-99/999 此前 ready 显数，现 partial 显 —；
  capital 模拟 mode 此前 canTrade=true，现否（模拟/演示）；
  radar/review/learning/holdings 传 null 此前抛错，现 error。
- 复盘 REVIEW/FD152-158：day=2099/2026-02-30 此前（无期望日时）
  ready，现 error 清空；坏代码/负价行此前 ready，现过滤；
  窗口 change=99999/'abc'/-150 此前计 observed，现 unvaluable；
  asOf 未来此前 ready，现 error；learning 模拟来源 success
  此前 true，现 false。正常样本/真零不误杀。
- 持仓风控 C08/FD101-115：qty=-100 此前 ready 显 -100，现过滤
  error；positionPct=999、cfg maxPosPct=999/stopPct=-8 此前
  原样显数，现显 — 并记 invalid（与核心链 cfg 0-100 口径一致）。
- FN091 风险研究中心：此前仅语义表、无视图函数（p1a 登记缺口），
  新增 riskCenterView（batch15 独占文件）：未来日、负/小数
  evidenceCount、无证据报 low 此前语义层 partial 放行，
  现视图层 error 且 riskLevel 恒 unknown；unknown+0 证据
  如实 ready，acceptance 仍 not-formally-accepted。
- 模拟盘 C10：双账两边一致此前仍可洗白——未来 day、负现金/
  负净值/负市值/负初始、坏持仓代码、完全重复持仓行、重复
  成交 id、checkedAt=1、totalPct=99999 均 ready，现 conflict
  停对账；成交仅一边有此前无登记，现 partial 缺 trades；
  ready 此前 initial 恒 null，现回填对账值。

## 分开统计
- 新增专项 4 组全过；关联套件（batch82+batch10/14/15+
  core-chain+five-level）95/95，fail/cancelled 0。
- 1229 分布 full37/partial715/missing477 不变；真实签收
  453/1229 新增 0；干净轮次仍 0。API sol 820 tokens。

## 剩余编号/缺陷（不冒充）
- 雷达研究类 16.a/16.b/20.a/21.a/21.b/22.b/23.a/25.a 样本来源
  自报自证、R01/R03/R10/R13/R16/R19/R21/R23/EV15 语义自证层、
  RT041/RT042 后端证据、真实盘中/飞书未验。
- 复盘 REVIEW01-13 真实样本量/回包逐卡、策略健康39 中研究类
  21 条逐样本复算、动作类真实 POST 未验。
- 模拟盘 C10 order 逐笔委托/成交/拒绝、execution-score/report
  未取数、双账真实回包未验；FD113-115 pending-backend。
- 风控 FN091 riskCenterView 未接预览/候选页正式入口（共享热
  文件归统一集成）、/api/research/risk-center 真实回包形态
  待主工程确认；RT100 路由权限真实回包未验。
- 正式入口集成、契约词表、RT095、真机、全量回归与正式
  签收归主工程/外部。
