# 绯曜FAYO 独立前端接线 · 第九批剩余任务推进与四态核对（#168）
- 分支 feat/muse-frontend-wiring-20261218、草稿 PR #1149；不合并 dev、不切生产、不改后台核心/主工程活跃文件、预览禁写。不宣称单卡正式签收（主工程 18:41 签收 432/1229）。
- 集成检查：#1148 18:49 联检反馈（head 9c38d11）优先修 C03 与 C40，本批逐项整改（见下）。

## 本批完成
1. C03 22池按 18:40 契约重写 poolBoard：state 内池（ztPre/ztReviewPool/yierList/lianbanList/abMove/myrules/trendPool/trendScan/steadyUp/smallyang/pre/buzhang）同读一份 /api/state；盘后先 closeSession.cards[id]；涨停图谱取 ztReviewPool+ztReviewPoolMeta.tradeDate（48行样本可显，不再待确认0）；系统精选 dashboard.rows、重点跟踪 focused、形态前沿 ztPre、全部命中 matches。
2. freezeUnavailable/locked/缺档/未就绪 count=null 显「—」不计0；真实空池 count=0 单独标。编辑池（一进二/二进三/连板接力/洗盘/封板/短线）查看者显权限不足、不发请求。预览池按钮只读 state 后顺序读 matches，不并发主动查七池；量化/竞价/盘中/洗盘手动查档 archiveOnly=1（界面注明）。
3. C40 传码修复：搜索选股同时写 qcode 与个股 code 并切 C40；改搜索词即清 qcode 与旧上下文。
4. 只读白名单按交接接口速查扩至 68 条 GET（编辑角色路由 39 条查看者跳过不请求）；可实际查询卡 35/40（原23）。写/敏感（test-push/改密/源码/通道设置/发布）不入白名单。

## 四态核对（40卡）
|卡|名称|绑定|可查询|四态|路由|
|---|---|---|---|---|---|
|C01|刷新与时点状态胶囊|confirmed|是|已完成（待主工程联检）|/api/state /api/diag|
|C02|市场脉冲|partial|是|待验证（部分路由待后台）|/api/state /api/mobile-digest|
|C03|机会池（七池）|confirmed|是|已完成（待主工程联检）|/api/quant-picks /api/auction-resonance /api/intraday-strong /api/wash-trend /api/preseal /api/shortline /api/v6/matches|
|C04|竞价复盘|pending|是|待验证（部分路由待后台）|/api/auction-log /api/auction-review /api/review-detail|
|C05|全局搜索|confirmed|是|已完成（待主工程联检）|/api/search|
|C06|个股详情|partial|是|待验证（部分路由待后台）|/api/analyze /api/kline /api/kline-marks /api/stock-news-risk|
|C07|自动推送偏好与实发|partial|是|待验证（部分路由待后台）|/api/config /api/holdings /api/fast-stock-moves/watch /api/investment-assistant|
|C08|持仓资产簿|partial|是|待验证（部分路由待后台）|/api/holdings /api/holdings/ops|
|C09|风控巡检|partial|是|待验证（部分路由待后台）|/api/holdings /api/risk-workbench /api/risk-workbench/alerts|
|C10|模拟盘|pending|是|待验证（部分路由待后台）|/api/paper /api/paper/ledger /api/paper/execution-score /api/paper/execution-report|
|C11|推送记录与回执|partial|是|待验证（部分路由待后台）|/api/push-log /api/investment-assistant/history /api/test-push|
|C12|检测中心|confirmed|是|已完成（待主工程联检）|/api/diag|
|C13|身份与访问|partial|是|待验证（部分路由待后台）|/api/lock/status /api/lock/unlock /api/lock/trust|
|C14|口令安全（修改密码）|partial|否|待后台|/api/lock/change /api/lock/forgot /api/lock/otp-delivery /api/lock/verify-code|
|C15|设备授权与管理|confirmed|是|已完成（待主工程联检）|/api/lock/devices /api/lock/pending-list /api/lock/pending-approve /api/lock/revoke /api/auth/code|
|C16|找回手机|confirmed|是|已完成（待主工程联检）|/api/lock/phone /api/lock/bind-phone /api/lock/forgot /api/lock/verify-code|
|C17|板块主线与指数|partial|是|待验证（部分路由待后台）|/api/state /api/decision-sector-context /api/reference-indexes|
|C18|ETF 及大资金|confirmed|是|已完成（待主工程联检）|/api/research/deep/capital-policy|
|C19|政策事件与新闻公告|pending|是|待验证（部分路由待后台）|/api/research/news-evidence /api/stock-news-risk|
|C20|策略竞争|pending|是|待验证（部分路由待后台）|/api/strategy/dashboard /api/reference-strategy-stats /api/reference-strategy-research|
|C21|AI 研究与因子|pending|是|待验证（部分路由待后台）|/api/research/agent-status /api/research/public-factors /api/research/learning-runtime|
|C22|历史回测|pending|是|待验证（部分路由待后台）|/api/backtest /api/backtest/result /api/research/paper-account|
|C23|复盘进化与学习|partial|是|待验证（部分路由待后台）|/api/decision-center/pick-review /api/learn-status /api/learnall-status /api/learn-fused|
|C24|研究档案|partial|是|待验证（部分路由待后台）|/api/research/workspace /api/research/shortline /api/research/evidence-workbench|
|C25|通知路由与通道|partial|是|待验证（部分路由待后台）|/api/settings/feishu /api/config /api/test-push|
|C26|数据采集与研究证据|pending|是|待验证（部分路由待后台）|/api/research/stock-observation-status /api/research/stock-observations /api/research/stock-memory /api/research/observe-stock /api/research/public-sectors /api/research/sector-capture-relations /api/research/eastmoney-breadth /api/research/decision-pipeline /api/research/import-workbook|
|C27|权威账本|pending|是|待验证（部分路由待后台）|/api/research/order-account /api/paper/ledger|
|C28|风险证据导入|pending|否|待后台|/api/research/order-account|
|C29|36 规则|pending|是|待验证（部分路由待后台）|/api/research/strategy36 /api/research/strategy36/observe|
|C30|自适应与完整实验|pending|是|待验证（部分路由待后台）|/api/research/adaptive-latest /api/research/adaptive-market /api/research/complete-run|
|C31|缓存磁盘实验|pending|否|待后台|/api/research/cache-scan /api/research/cache-ledger /api/research/disk-save /api/research/disk-scan /api/research/disk-ledger /api/research/history-refresh|
|C32|模型运行与容量检测|pending|是|待验证（部分路由待后台）|/api/research/learning-runtime /api/research/agent-status /api/research/capabilities|
|C33|系统就绪与版本|partial|是|待验证（部分路由待后台）|/api/system/readiness /api/lock/status|
|C34|受控源码|pending|否|待后台|/api/source /api/source-all|
|C35|发布收件箱|pending|是|待验证（部分路由待后台）|/api/release/requests /api/release/command /api/release/update /api/release/publish|
|C36|外观与本机偏好|local|否|已完成（本地偏好）||
|C37|决策中心与每日选股复盘|partial|是|待验证（部分路由待后台）|/api/decision-center /api/decision-center/pick-review /api/decision-center/account-summary|
|C38|机会雷达与异动盯盘|partial|是|待验证（部分路由待后台）|/api/state /api/opportunity-radar /api/opportunity-radar/receiver /api/fast-stock-moves /api/fast-stock-moves/watch|
|C39|投资助手|pending|是|待验证（部分路由待后台）|/api/investment-assistant /api/investment-assistant/history|
|C40|证据工作台与深度研究|partial|是|待验证（部分路由待后台）|/api/research/evidence-workbench /api/signals/evidence /api/close-review-evidence /api/research/automatic-evidence /api/research/deep|

## 117功能/268字段/105路由口径
- 注册表统计：40卡/105路由/268字段；字段契约覆盖路由的字段在卡查询字段表逐项展示（缺失显—、真零保留），无字段契约路由不虚构字段。
- 105路由中只读白名单 68 条可前端调用（编辑路由按角色）；待后台/写/敏感 29 条统一清单见下。117功能逐项正式验收编号（FN/FD/RT）签收归主工程，本页按卡四态对应，不重复签收。

## 待后台统一清单（接口/卡片）
- /api/backtest（C22）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/lock/otp-delivery（C14）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/lock/trust（C13）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/lock/unlock（C13）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/reference-strategy-research（C20）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/release/command（C35）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/release/publish（C35）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/release/update（C35）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/research/adaptive-market（C30）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/research/cache-ledger（C31）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/research/cache-scan（C31）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/research/complete-run（C30）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/research/decision-pipeline（C26）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/research/disk-ledger（C31）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/research/disk-save（C31）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/research/disk-scan（C31）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/research/eastmoney-breadth（C26）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/research/history-refresh（C31）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/research/import-workbook（C26）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/research/observe-stock（C26）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/research/order-account（C27,C28）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/research/paper-account（C22）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/research/public-factors（C21）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/research/sector-capture-relations（C26）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/research/strategy36/observe（C29）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/risk-workbench/alerts（C09）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/settings/feishu（C25）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/source（C34）：写操作/敏感/字段契约待主工程确认，预览不自动调用。
- /api/source-all（C34）：写操作/敏感/字段契约待主工程确认，预览不自动调用。

## P1/P2 状态
- 六形态证据（matches 命中行）、十四条件（state.myrules 池行）、36规则（strategy36 目录只读已接 C29）、Radar（opportunity-radar+receiver）、复盘/板块/龙头联动、模拟盘/持仓/风险只读（编辑角色）、自动学习（learn-status/learnall/learn-fused 只读已接 C23）、个股联动、写卡二次确认与回读界面（开启归主工程）：前端绑定已齐，真实数据与双端点击待主工程联检（本地无浏览器，不重复搭环境）。
- 390横溢193px整改待主工程复测；三股连切防串由守卫+测试覆盖，真实点击待联检。

## 测试与消耗
- 专项测试见提交说明；未跑全量（归主工程）。
- API：gpt-5.6-sol 1次 1,445 tokens（推理耗尽正文为空，弃用；实现由 Muse 按契约审查落地）。未用 terra/luna。
