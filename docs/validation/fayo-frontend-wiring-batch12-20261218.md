# 前端接线第十二批（423条首轮：PR #1149 审查退回四项整改 + 模块04八条 + 模块05首批）

- 基线：主工程 4686ba0；我方分支 feat/muse-frontend-wiring-20261218、PR #1149 草稿，整改前 head f355c3e。不合并、不部署、不真实账户/通知。
- 文件边界：仅 muse-wiring-batch10/11/12.mjs、muse-wiring-module04.mjs、muse-wiring-preview.html、对应 muse-wiring-*.test.mjs 与本凭据。

## 审查退回四项整改
1. C06/C29/EV07/ACT13：新增 createPreviewSession 代次守卫；预览专用读数请求前清空旧股旧日旧身份内容，输入变化/退出(401) invalidate 并清屏，每次落屏核代次+代码+交易日+角色（角色经 /api/state 新鲜核对后绑定）；失败保留错误且不恢复旧结果。测试覆盖 A慢B快、切日、退出、角色变化、失败恢复新查询。
2. C10/UI07：paperView 两次查询核同账户、同日、状态、revision、fingerprint、checkedAt 与 cashEvidence 全字段及可用/冻结金额、持仓集合；任一冲突停对账（金额/持仓不合并），未知余额留空，缺失持仓显未知不显0，账本只读拒绝/网络错误原因保留。测试覆盖两次读间 revision 变化、fingerprint/同日冲突、未知余额、只读拒绝。
3. C29/EV03：普通收盘与深市换手分查，换手带 basis=szse-turnover（深市代码校验）；只按 result.evidence.capital 核证券/交易日/来源(szse)/scope/comparison/权限标志/sourceHash/成交股数/流通股数并 BigInt 复算与腾讯换手率核对，不从 evidence 根部猜股数；research_candidate 显「研究候选（非正式入池）」与 not_matched/证据不足/停用分开计数。
4. C12/FD006/C06/EV02：诊断仅 financial.error 可识别时部分失败分区逐项展开，ok=false 无分区错误整体异常；身份(401/403)/网络错误分类原样展示并清旧身份内容，不吞错；safeDisplay 杜绝 undefined/[object Object]/仅条数；十四条件与36规则逐项展示观察值/阈值/单位/时点/来源/原因/失效条件，缺失显 —。

## 模块04（8条）与模块05首批
- FN011/RT052 strategyStatsView、FN018/RT101 strategyDashboardView、C20 competitionView（同日同版本才合并、未校准分值不称胜率、样本量展示、无 strategyCounts 不猜）、C29/EV03 ruleEvidenceView（未运行/零命中/研究候选分列）、EV02 fourteenEvidenceView；预览页接入只读查询（view 角色可查，错误无副作用原样保留）。
- 模块05首批：EV07 会话守卫（上）、C06/EV02 十四条件逐项、FD024/FD025/FD027/FD028/FD030/FD032 klineFieldView（volume/amount/hasMore/nextEnd/learningEligible/amountMethod，估算标注、身份不一致不展示）并接入 K线区。

## 测试与消耗
- 专项：batch10/11/12 共 24 项；全 muse-wiring 66/66 通过；预览脚本语法检查通过。未跑全量（归主工程），无真机/真实接口实测，不签正式验收。
- API：gpt-5.6-sol 1 次 10,055 tokens（prompt 1,243 / completion 8,812，含 reasoning 3,423），产出 batch12+module04 初稿；Muse 审查修正三处字段错位（checks.observed→value、insufficient_data 状态名、amountMethod 取 dataQuality）后收录。无空返回。

## 阻断/待主工程
- 真实双角色逐值、真机、盘中自然数据、整卡集成与正式签收归主工程；strategy36 深市换手真实回包、paper 双查真实同版回包待联检核对。
- 诊断分区若不可访问的最小契约差异：前端已按 financial.error 部分失败契约处理；若 /api/diag 改为整包失败，需主工程保留分区错误字段或同步新契约。
