// 绯曜FAYO 前端接线第二批：40卡/105路由/268字段注册表（#168）
// 数据来源：docs/validation/fayo-muse-handoff-20261215/integration/cards.csv（40卡）
// 与 fields.csv（268字段，仅覆盖32条路径）；无字段契约的路由标 pending 待后台确认，不虚构。
// 查询层由 gpt-5.6-sol 产出、Muse 审查实测。主工程集成时 import { registry } 即可。
import { retiredOwnerRoute, retiredOwnerField } from './muse-wiring-permissions.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';
import { isSensitiveKey, maskSensitiveValue, redactText } from './muse-wiring-sensitive.mjs';
const DATA = {"cards": [{"id": "C01", "name": "刷新与时点状态胶囊", "priority": "P0", "routes": ["/api/state", "/api/diag"], "criteria": "交易日、行情时点、收件时间分列，切后台再返回不能刷新旧时点", "note": "按 marketClock.trading 与快照日控制轮询。行情年龄取有效 quoteAt，收到 HTTP 只更新 receivedAt。勿将刷新倒计时当报价年龄。"}, {"id": "C02", "name": "市场脉冲", "priority": "P0", "routes": ["/api/state", "/api/mobile-digest"], "criteria": "同一批次核对两端指数、涨跌家数、样本范围和更新时间，缺数保留未判定", "note": "用 dashboard.indices、dashboard.mood、snapshotDay。移除 live 的 MOCK.forms 和缺数转零，保留有据的 0。"}, {"id": "C03", "name": "机会池（七池）", "priority": "P0", "routes": ["/api/quant-picks", "/api/auction-resonance", "/api/intraday-strong", "/api/wash-trend", "/api/preseal", "/api/shortline", "/api/v6/matches"], "criteria": "七池分别核日期、状态、分母、分页与去重。锁页、未发布、快照和零命中可区分", "note": "分接口解析。短线取 candidates，六规则按 nextCursor 翻页，命中依据取 hit。locked、计算中、读失败或快照未就绪均不能显示扫描后零命中。"}, {"id": "C04", "name": "竞价复盘", "priority": "P0", "routes": ["/api/auction-log", "/api/auction-review", "/api/review-detail"], "criteria": "同代码与竞价日核对冻结信号、日线字段和下个交易日，缺档显示原因", "note": "用竞价历史及 code、date 查询 signal 和 outcome。次日选股复盘的日聚合不能代替竞价逐股证据。"}, {"id": "C05", "name": "全局搜索", "priority": "P0", "routes": ["/api/search"], "criteria": "保留六位代码前导零，快速连搜只显示最后一次的结果", "note": "q 经 URLSearchParams 构造。items 至多 15 条。仅用于检索，未知价和涨幅允许 null，不覆盖原选股证据。"}, {"id": "C06", "name": "个股详情", "priority": "P0", "routes": ["/api/analyze", "/api/kline", "/api/kline-marks", "/api/stock-news-risk"], "criteria": "日线与标注按所选日期对齐。无成交量或资金流保持未知，只读不展示私有成交", "note": "保留同股不同上下文，K线按 nextEnd 补页。price、pct 为 null 时禁调 toFixed。brief 与 wash 不得覆盖冻结理由。"}, {"id": "C07", "name": "自动推送偏好与实发", "priority": "P0", "routes": ["/api/config", "/api/holdings", "/api/fast-stock-moves/watch", "/api/investment-assistant"], "criteria": "按通道和规则展示实际范围，配置版本冲突须重读，未经确认不得外发", "note": "助理开关仅控制相应业务。采用编辑起点 revision、typed patch 及服务端回读，静音读 muted。取消前端互斥删除，禁把量比等条件存为普通关注。"}, {"id": "C08", "name": "持仓资产簿", "priority": "P0", "routes": ["/api/holdings", "/api/holdings/ops"], "criteria": "持仓申报与其他账户分开。资本、仓位与缺价状态一致，修改受权限与回读保护", "note": "申报估值可取 view=declared，读 items、summary 和 cfg。缺价、成本或未完成估值不算收益。持仓、风险、偏好可共用一次估值读取。"}, {"id": "C09", "name": "风控巡检", "priority": "P0", "routes": ["/api/holdings", "/api/risk-workbench", "/api/risk-workbench/alerts"], "criteria": "静音按 muted 布尔值回读，风险证据缺失时不报安全，巡检与通知分别核对", "note": "显示 summary.capital、positionPct 与 cfg.maxPosPct。GET 仅查状态，移除固定一项告警。主动巡检 POST action=check 可能实发，不能自动调用。"}, {"id": "C10", "name": "模拟盘", "priority": "P0", "routes": ["/api/paper", "/api/paper/ledger", "/api/paper/execution-score", "/api/paper/execution-report"], "criteria": "按独立模拟账户及原始交易日核委托、成交和拒绝。杜绝切换后显示上一账户结果", "note": "sim 当前返回 null。模拟账务需取 paper.pool、paper.pre，分别显示。申报持仓不能补模拟账本。导航不执行账户写操作。"}, {"id": "C11", "name": "推送记录与回执", "priority": "P0", "routes": ["/api/push-log", "/api/investment-assistant/history", "/api/test-push"], "criteria": "以 log 和单条真实回执为准。受理、拒绝、超时、未知与终端确认分列", "note": "取 log、deliveryStatus、deliveryLabel 和 receiverConfirmed。自检只在 ok 为 true 且 gatewayStatus 为 accepted 时可报网关受理。"}, {"id": "C12", "name": "检测中心", "priority": "P0", "routes": ["/api/diag"], "criteria": "采集退避、行情覆盖、归档状态及上次成功时点与原始应答一致", "note": "展开 backoff、dayGuard、financial、notificationArchive。新检查按键替换旧说明和状态。诊断 ok=false 保留错误体供展示。"}, {"id": "C13", "name": "身份与访问", "priority": "P0", "routes": ["/api/lock/status", "/api/lock/unlock", "/api/lock/trust"], "criteria": "退出或失效时立即清除受保护状态，旧请求返回不得恢复旧身份数据", "note": "身份以 role 为准，移除固定人名。edit 角色与受信设备不同。沿原入口登录和清理会话，退出后清空私有视图与在途请求。"}, {"id": "C14", "name": "口令安全（修改密码）", "priority": "P0", "routes": ["/api/lock/change", "/api/lock/forgot", "/api/lock/otp-delivery", "/api/lock/verify-code"], "criteria": "校验原操作步骤和权限，未完成验证前不得提示修改成功。使用隔离身份", "note": "已受信编辑设备核验当前编辑密码。用途 change-password，验证码只认对应 ticket 和 otpToken。编辑密码改变后处理旧票失效。"}, {"id": "C15", "name": "设备授权与管理", "priority": "P0", "routes": ["/api/lock/devices", "/api/lock/pending-list", "/api/lock/pending-approve", "/api/lock/revoke", "/api/auth/code"], "criteria": "授权、整理及撤销均需二次确认，核对目标唯一性、返回计数并回读", "note": "真实变更禁止显示模拟确认或模拟回执。撤销按 id，审批按 req。prune 不依赖某个设备 id。获取授权码前校验角色并确认。"}, {"id": "C16", "name": "找回手机", "priority": "P0", "routes": ["/api/lock/phone", "/api/lock/bind-phone", "/api/lock/forgot", "/api/lock/verify-code"], "criteria": "校验绑定状态与脱敏展示。隔离验证取消、过期和错码，禁止实发", "note": "绑定或改绑用 bind-phone 验证用途。只显示 masked，ownershipVerified=false。当前有适配函数，未见改绑表单调用。"}, {"id": "C17", "name": "板块主线与指数", "priority": "P1", "routes": ["/api/state", "/api/decision-sector-context", "/api/reference-indexes"], "criteria": "板块日期只传一次，与成分生效范围、个股、指数交易日匹配", "note": "保留原数据日、指数来源及行业统计范围。sectors[].mainInflow 未知保留空值。两融说明取 external.items.margin.note。"}, {"id": "C18", "name": "ETF 及大资金", "priority": "P1", "routes": ["/api/research/deep/capital-policy"], "criteria": "资金金额和比例带单位、来源、时钟，不能把估计值当作成交记录", "note": "编辑专用。读取 result，来源日期及缺口按原值展示，研究结论不发信号。已声明函数不代表卡片有调用。"}, {"id": "C19", "name": "政策事件与新闻公告", "priority": "P1", "routes": ["/api/research/news-evidence", "/api/stock-news-risk"], "criteria": "区分发布时间与可知时间，撤回、失效、缺源时不得生成确定判断", "note": "公告按 symbol、asOf、offset、limit 分页，保留 retrievalCoverage。区分证据不可用与未发现风险。"}, {"id": "C20", "name": "策略竞争", "priority": "P1", "routes": ["/api/strategy/dashboard", "/api/reference-strategy-stats", "/api/reference-strategy-research"], "criteria": "按策略版本和样本量展示竞争结果，未校准分值不称为胜率", "note": "仪表盘和归属统计走专用读口，四体系研究须显式提交。通用 evidence-workbench 无法替代策略结果。"}, {"id": "C21", "name": "AI 研究与因子", "priority": "P1", "routes": ["/api/research/agent-status", "/api/research/public-factors", "/api/research/learning-runtime"], "criteria": "当前模型、样本外验证、缺失因子与未启用功能分别列示", "note": "先读取能力与状态。公开因子计算是编辑 POST，不由浏览卡片触发。未配置模型时保留原状态。"}, {"id": "C22", "name": "历史回测", "priority": "P1", "routes": ["/api/backtest", "/api/backtest/result", "/api/research/paper-account"], "criteria": "核对任务身份和结果归属，查询取消不能显示已停止后台作业", "note": "启动为编辑 POST，结果读 pending、empty、error、recordedAt。未发现停止后台回测路由，取消客户端请求不能显示任务已停止。"}, {"id": "C23", "name": "复盘进化与学习", "priority": "P1", "routes": ["/api/decision-center/pick-review", "/api/learn-status", "/api/learnall-status", "/api/learn-fused"], "criteria": "按原交易日和 days 键核对五期限，未到期、无法估值与已观察零变化分列", "note": "只读学习用 GET，复盘按 rows[].windows[].days 取 changePct。复盘记账与处理到期证据分开。"}, {"id": "C24", "name": "研究档案", "priority": "P1", "routes": ["/api/research/workspace", "/api/research/shortline", "/api/research/evidence-workbench"], "criteria": "指定工作台 mode 后再读，标明原件、来源与不可用原因", "note": "阅读、比较、导出复用 workspace。写入按对应版本及请求编号，模板单独处理。区分正式、演示与自定义研究账本。"}, {"id": "C25", "name": "通知路由与通道", "priority": "P1", "routes": ["/api/settings/feishu", "/api/config", "/api/test-push"], "criteria": "仅核验本人私密通道和绑定状态。失败或超时不转发、不重复发送", "note": "专用通道接口执行身份核验和私密候选阶段确认。test-push 是真实私密发送。当前通道变更按钮仅说明流程。"}, {"id": "C26", "name": "数据采集与研究证据", "priority": "P1", "routes": ["/api/research/stock-observation-status", "/api/research/stock-observations", "/api/research/stock-memory", "/api/research/observe-stock", "/api/research/public-sectors", "/api/research/sector-capture-relations", "/api/research/eastmoney-breadth", "/api/research/decision-pipeline", "/api/research/import-workbook"], "criteria": "股票代码与 provider 同时提供。区分已有档案读取和主动采集、导入，核实影响", "note": "先查状态、档案与记忆。采集、研究执行和导入由用户显式触发。不要将阅读页面当作启动采集的信号。"}, {"id": "C27", "name": "权威账本", "priority": "P2", "routes": ["/api/research/order-account", "/api/paper/ledger"], "criteria": "以各自权威账本为准，模拟、申报和正式账户不可拼接或互写", "note": "研究账户读取用 action=read 或 audit。模拟账本可只读 GET。配置、结算与模拟指令必须独立确认。"}, {"id": "C28", "name": "风险证据导入", "priority": "P2", "routes": ["/api/research/order-account"], "criteria": "导入校验、拒绝和重复提交给出实际结果，未接入能力不生成成功提示", "note": "按 risk-evidence-status、preview-risk-evidence-import、import-risk-evidence-batch 区分。批次提交需匹配预检身份、证据列表和版本。"}, {"id": "C29", "name": "36 规则", "priority": "P2", "routes": ["/api/research/strategy36", "/api/research/strategy36/observe"], "criteria": "各规则观察记录与正式选股分列，未运行、无证据和零命中分列", "note": "GET 读 catalog，显式 POST 评估或观察。不修改正式策略、权重与阈值。"}, {"id": "C30", "name": "自适应与完整实验", "priority": "P2", "routes": ["/api/research/adaptive-latest", "/api/research/adaptive-market", "/api/research/complete-run"], "criteria": "验证任务、进度、失败和完成时点，关闭页面不等于终止后台任务", "note": "先读最新状态及 stale。实验是显式任务。未发现通用实验取消路由，超时后结果未知。"}, {"id": "C31", "name": "缓存磁盘实验", "priority": "P2", "routes": ["/api/research/cache-scan", "/api/research/cache-ledger", "/api/research/disk-save", "/api/research/disk-scan", "/api/research/disk-ledger", "/api/research/history-refresh"], "criteria": "区分扫描、缓存及持久化，写入须确认并回读，失败保留原状态", "note": "分离内存与磁盘，显式 codes、limit，显示 skipped 及 verifiedLive。不在导航时补采或写盘。"}, {"id": "C32", "name": "模型运行与容量检测", "priority": "P2", "routes": ["/api/research/learning-runtime", "/api/research/agent-status", "/api/research/capabilities"], "criteria": "资源不足时展示拒绝原因和上次成功，实验可用性与生产就绪分列", "note": "用专门的运行、进程、容量读口。POST 仅允许显式 probeModel=true。不能以 diag 代替。"}, {"id": "C33", "name": "系统就绪与版本", "priority": "P2", "routes": ["/api/system/readiness", "/api/lock/status"], "criteria": "页面版本、服务运行版本、部署提交独立显示。未知版本不能标为已更新", "note": "编辑读取 result。appVer 仅版本串，不能证明运行进程与源码一致。前端无权限时不可用。"}, {"id": "C34", "name": "受控源码", "priority": "P2", "routes": ["/api/source", "/api/source-all"], "criteria": "核对授权显示与受限状态，不抓取受控源码作为页面示例，不在附件保留内容", "note": "受控源码为高风险编辑功能。仅按白名单读取，不能把页面浏览当作保存或发布授权。"}, {"id": "C35", "name": "发布收件箱", "priority": "P2", "routes": ["/api/release/requests", "/api/release/command", "/api/release/update", "/api/release/publish"], "criteria": "本阶段只对照权限与流程，不入发布队列或触发命令。正式部署仅限 WorkBuddy", "note": "只读区只查请求与队列，写请求及发布独立授权。未接线不代表发布完成。"}, {"id": "C36", "name": "外观与本机偏好", "priority": "P2", "routes": [], "criteria": "只核本机偏好与不同屏幕适配，保留定版设计，不声称云端同步", "note": "仅本机外观，无后台请求。"}, {"id": "C37", "name": "决策中心与每日选股复盘", "priority": "P0", "routes": ["/api/decision-center", "/api/decision-center/pick-review", "/api/decision-center/account-summary"], "criteria": "按决策、批次和版本追踪入选、拒绝、待回验及实际到账结果，保留分母", "note": "决策看 cards、conclusions、qualityByCode 与证据，选股复盘单独编辑可见。按 freezeHash 关联，不用现价回填。"}, {"id": "C38", "name": "机会雷达与异动盯盘", "priority": "P0", "routes": ["/api/state", "/api/opportunity-radar", "/api/opportunity-radar/receiver", "/api/fast-stock-moves", "/api/fast-stock-moves/watch"], "criteria": "雷达接收与异动订阅区分。目标身份、启用状态和支持的触发条件必须可回读", "note": "读取 opportunityRadar.items、scanProgress 与接收设置，替换固定空数组。已读与关注有独立 revision，不能代替订阅、推送或回执。"}, {"id": "C39", "name": "投资助手", "priority": "P1", "routes": ["/api/investment-assistant", "/api/investment-assistant/history"], "criteria": "只读预览与配置保存分开。历史不可用或分页变化时不显示空历史与送达", "note": "读取 preferences、deliveryReadiness、runtime、historyCoverage。投递历史有范围限制，不将空表标为从未发送。"}, {"id": "C40", "name": "证据工作台与深度研究", "priority": "P1", "routes": ["/api/research/evidence-workbench", "/api/signals/evidence", "/api/close-review-evidence", "/api/research/automatic-evidence", "/api/research/deep"], "criteria": "提供代码、日期和实际模式，区分长任务超时和查无证据，确认回包归属后展示", "note": "按来源分开查证。query.mode 选择模板、反馈或模型状态，工作台不能代替历史信号和收盘原档。"}], "fields": [{"method": "GET", "path": "/api/diag", "field": "ok", "type": "boolean", "permission": "V"}, {"method": "GET", "path": "/api/diag", "field": "at", "type": "epoch ms", "permission": "V"}, {"method": "GET", "path": "/api/diag", "field": "ts", "type": "ISO 8601", "permission": "V"}, {"method": "GET", "path": "/api/diag", "field": "backoff", "type": "object | null", "permission": "V"}, {"method": "GET", "path": "/api/diag", "field": "dayGuard", "type": "object | null", "permission": "V"}, {"method": "GET", "path": "/api/diag", "field": "financial", "type": "object | null", "permission": "V"}, {"method": "GET", "path": "/api/diag", "field": "notificationArchive.receiverDeliveryCertified", "type": "false", "permission": "V"}, {"method": "POST", "path": "/api/test-push", "field": "ok", "type": "boolean", "permission": "E"}, {"method": "POST", "path": "/api/test-push", "field": "gatewayStatus", "type": "accepted | rejected | unknown", "permission": "E"}, {"method": "POST", "path": "/api/test-push", "field": "channel", "type": "string", "permission": "E"}, {"method": "POST", "path": "/api/test-push", "field": "mask", "type": "masked string", "permission": "E"}, {"method": "POST", "path": "/api/test-push", "field": "tip", "type": "string", "permission": "E"}, {"method": "GET", "path": "/api/push-log", "field": "log[]", "type": "delivery", "permission": "E"}, {"method": "GET", "path": "/api/push-log", "field": "count", "type": "integer", "permission": "E"}, {"method": "GET", "path": "/api/push-log", "field": "shown", "type": "integer", "permission": "E"}, {"method": "GET", "path": "/api/push-log", "field": "sentToday", "type": "integer", "permission": "E"}, {"method": "GET", "path": "/api/push-log", "field": "result", "type": "plan notice detail only", "permission": "E"}, {"method": "GET", "path": "/api/kline", "field": "code", "type": "symbol", "permission": "V"}, {"method": "GET", "path": "/api/kline", "field": "rows[].date", "type": "date string", "permission": "V"}, {"method": "GET", "path": "/api/kline", "field": "rows[].open", "type": "price", "permission": "V"}, {"method": "GET", "path": "/api/kline", "field": "rows[].close", "type": "price", "permission": "V"}, {"method": "GET", "path": "/api/kline", "field": "rows[].high", "type": "price", "permission": "V"}, {"method": "GET", "path": "/api/kline", "field": "rows[].low", "type": "price", "permission": "V"}, {"method": "GET", "path": "/api/kline", "field": "rows[].volume", "type": "number | null", "permission": "V"}, {"method": "GET", "path": "/api/kline", "field": "rows[].amount", "type": "number | null", "permission": "V"}, {"method": "GET", "path": "/api/kline", "field": "n", "type": "integer", "permission": "V"}, {"method": "GET", "path": "/api/kline", "field": "hasMore", "type": "boolean", "permission": "V"}, {"method": "GET", "path": "/api/kline", "field": "nextEnd", "type": "YYYYMMDD | null", "permission": "V"}, {"method": "GET", "path": "/api/kline", "field": "dataQuality.priceBasis", "type": "string", "permission": "V"}, {"method": "GET", "path": "/api/kline", "field": "dataQuality.learningEligible", "type": "boolean", "permission": "V"}, {"method": "GET", "path": "/api/kline", "field": "dataQuality.quoteAt", "type": "null", "permission": "V"}, {"method": "GET", "path": "/api/kline", "field": "dataQuality.amountMethod", "type": "reported | close-times-volume-estimate", "permission": "V"}, {"method": "GET", "path": "/api/search", "field": "items[]", "type": "symbol and name, price and pct may be missing", "permission": "V"}, {"method": "GET", "path": "/api/search", "field": "items[].code", "type": "symbol", "permission": "V"}, {"method": "GET", "path": "/api/search", "field": "items[].name", "type": "string", "permission": "V"}, {"method": "GET", "path": "/api/search", "field": "items[].price", "type": "price | null", "permission": "V"}, {"method": "GET", "path": "/api/search", "field": "items[].pct", "type": "percentage points | null", "permission": "V"}, {"method": "GET", "path": "/api/analyze", "field": "code", "type": "symbol", "permission": "M"}, {"method": "GET", "path": "/api/analyze", "field": "name", "type": "string", "permission": "M"}, {"method": "GET", "path": "/api/analyze", "field": "price", "type": "price | null", "permission": "M"}, {"method": "GET", "path": "/api/analyze", "field": "pct", "type": "percentage points | null", "permission": "M"}, {"method": "GET", "path": "/api/analyze", "field": "asOf", "type": "last bar date", "permission": "M"}, {"method": "GET", "path": "/api/analyze", "field": "ma.ma5", "type": "number | null", "permission": "M"}, {"method": "GET", "path": "/api/analyze", "field": "ma.ma10", "type": "number | null", "permission": "M"}, {"method": "GET", "path": "/api/analyze", "field": "ma.ma20", "type": "number | null", "permission": "M"}, {"method": "GET", "path": "/api/analyze", "field": "flowWhy", "type": "string | null", "permission": "M"}, {"method": "GET", "path": "/api/analyze", "field": "paperHidden", "type": "string", "permission": "M"}, {"method": "GET", "path": "/api/lock/status", "field": "role", "type": "edit | view | null", "permission": "A"}, {"method": "GET", "path": "/api/lock/status", "field": "hasPassword", "type": "boolean", "permission": "A"}, {"method": "GET", "path": "/api/lock/status", "field": "hasViewPassword", "type": "boolean", "permission": "A"}, {"method": "GET", "path": "/api/lock/status", "field": "hasBoundPhone", "type": "boolean", "permission": "A"}, {"method": "GET", "path": "/api/lock/status", "field": "boundPhone", "type": "masked string | null", "permission": "A"}, {"method": "GET", "path": "/api/lock/status", "field": "appVer", "type": "string", "permission": "A"}, {"method": "POST", "path": "/api/lock/change", "field": "ok", "type": "boolean", "permission": "T"}, {"method": "POST", "path": "/api/lock/change", "field": "role", "type": "edit | view", "permission": "T"}, {"method": "POST", "path": "/api/lock/change", "field": "unchanged", "type": "boolean", "permission": "T"}, {"method": "POST", "path": "/api/lock/change", "field": "token", "type": "private session string", "permission": "T"}, {"method": "POST", "path": "/api/lock/change", "field": "purpose", "type": "change-password", "permission": "T"}, {"method": "POST", "path": "/api/lock/pending-list", "field": "list[].req", "type": "request id", "permission": "E"}, {"method": "POST", "path": "/api/lock/pending-list", "field": "list[].name", "type": "string", "permission": "E"}, {"method": "POST", "path": "/api/lock/pending-list", "field": "list[].ts", "type": "epoch ms", "permission": "E"}, {"method": "POST", "path": "/api/lock/pending-list", "field": "stats.pending", "type": "integer", "permission": "E"}, {"method": "POST", "path": "/api/lock/pending-list", "field": "recent[]", "type": "prior decision", "permission": "E"}, {"method": "POST", "path": "/api/lock/pending-approve", "field": "state", "type": "allowed | denied", "permission": "E"}, {"method": "POST", "path": "/api/lock/pending-approve", "field": "name", "type": "string", "permission": "E"}, {"method": "POST", "path": "/api/lock/forgot", "field": "ticket", "type": "private string", "permission": "A"}, {"method": "POST", "path": "/api/lock/forgot", "field": "expiresIn", "type": "seconds", "permission": "A"}, {"method": "POST", "path": "/api/lock/forgot", "field": "resendAfter", "type": "seconds", "permission": "A"}, {"method": "POST", "path": "/api/lock/forgot", "field": "deliveryStatus", "type": "string", "permission": "A"}, {"method": "POST", "path": "/api/lock/forgot", "field": "deliveryChannel", "type": "private-feishu", "permission": "A"}, {"method": "POST", "path": "/api/lock/verify-code", "field": "otpToken", "type": "private string", "permission": "A"}, {"method": "POST", "path": "/api/lock/verify-code", "field": "resetToken", "type": "private string only for reset-password", "permission": "A"}, {"method": "POST", "path": "/api/lock/verify-code", "field": "expiresIn", "type": "seconds", "permission": "A"}, {"method": "POST", "path": "/api/lock/bind-phone", "field": "bound", "type": "boolean", "permission": "T"}, {"method": "POST", "path": "/api/lock/bind-phone", "field": "masked", "type": "masked string | null", "permission": "T"}, {"method": "POST", "path": "/api/lock/bind-phone", "field": "ownershipVerified", "type": "false", "permission": "T"}, {"method": "GET", "path": "/api/lock/phone", "field": "bound", "type": "boolean", "permission": "A"}, {"method": "GET", "path": "/api/lock/phone", "field": "masked", "type": "masked string | null", "permission": "A"}, {"method": "GET", "path": "/api/lock/phone", "field": "ownershipVerified", "type": "false", "permission": "A"}, {"method": "GET", "path": "/api/lock/devices", "field": "items[].id", "type": "opaque device id", "permission": "E"}, {"method": "GET", "path": "/api/lock/devices", "field": "items[].role", "type": "edit | view", "permission": "E"}, {"method": "GET", "path": "/api/lock/devices", "field": "items[].ts", "type": "epoch ms", "permission": "E"}, {"method": "GET", "path": "/api/lock/devices", "field": "items[].idleLeftHours", "type": "number | null", "permission": "E"}, {"method": "GET", "path": "/api/lock/devices", "field": "viewIdleHours", "type": "number", "permission": "E"}, {"method": "POST", "path": "/api/lock/devices", "field": "removed", "type": "integer", "permission": "E"}, {"method": "POST", "path": "/api/lock/revoke", "field": "revoked", "type": "integer, verify affected count and reread authorized devices", "permission": "E"}, {"method": "POST", "path": "/api/auth/code", "field": "code", "type": "private 6-digit string", "permission": "E"}, {"method": "POST", "path": "/api/auth/code", "field": "role", "type": "edit | view", "permission": "E"}, {"method": "POST", "path": "/api/auth/code", "field": "expMin", "type": "5 minutes", "permission": "E"}, {"method": "GET", "path": "/api/research/evidence-workbench", "field": "ok", "type": "boolean", "permission": "E"}, {"method": "GET", "path": "/api/research/evidence-workbench", "field": "result", "type": "mode-specific object", "permission": "E"}, {"method": "GET", "path": "/api/research/evidence-workbench", "field": "result.templates[]", "type": "template in templates mode", "permission": "E"}, {"method": "POST", "path": "/api/research/evidence-workbench", "field": "ok", "type": "boolean", "permission": "E"}, {"method": "POST", "path": "/api/research/evidence-workbench", "field": "result", "type": "mode-specific object", "permission": "E"}, {"method": "POST", "path": "/api/research/evidence-workbench", "field": "result.templates[]", "type": "template in templates mode", "permission": "E"}, {"method": "GET", "path": "/api/research/deep/capital-policy", "field": "result", "type": "object", "permission": "E"}, {"method": "GET", "path": "/api/research/deep/capital-policy", "field": "result.mode", "type": "string", "permission": "E"}, {"method": "GET", "path": "/api/research/deep/capital-policy", "field": "result.researchOnly", "type": "true", "permission": "E"}, {"method": "GET", "path": "/api/research/deep/capital-policy", "field": "result.canNotify", "type": "false", "permission": "E"}, {"method": "GET", "path": "/api/research/deep/capital-policy", "field": "result.canTrade", "type": "false", "permission": "E"}, {"method": "GET", "path": "/api/holdings", "field": "items[]", "type": "holding", "permission": "E"}, {"method": "GET", "path": "/api/holdings", "field": "valuationStatus", "type": "pending | incomplete, may be omitted", "permission": "E"}, {"method": "GET", "path": "/api/holdings", "field": "summary.capital", "type": "CNY", "permission": "E"}, {"method": "GET", "path": "/api/holdings", "field": "summary.positionPct", "type": "percentage points | null", "permission": "E"}, {"method": "GET", "path": "/api/holdings", "field": "summary.market", "type": "CNY | null", "permission": "E"}, {"method": "GET", "path": "/api/holdings", "field": "summary.profit", "type": "CNY | null", "permission": "E"}, {"method": "GET", "path": "/api/holdings", "field": "cfg.maxPosPct", "type": "percentage points", "permission": "E"}, {"method": "GET", "path": "/api/holdings", "field": "cfg.stopPct", "type": "percentage points", "permission": "E"}, {"method": "GET", "path": "/api/holdings", "field": "cfg.reducePct", "type": "percentage points", "permission": "E"}, {"method": "GET", "path": "/api/holdings", "field": "cfg.takePct", "type": "percentage points", "permission": "E"}, {"method": "GET", "path": "/api/holdings", "field": "brokerVerified", "type": "false", "permission": "E"}, {"method": "GET", "path": "/api/holdings", "field": "canTrade", "type": "false", "permission": "E"}, {"method": "POST", "path": "/api/holdings", "field": "muted", "type": "boolean for mute response", "permission": "E"}, {"method": "POST", "path": "/api/holdings", "field": "fired", "type": "integer for check response", "permission": "E"}, {"method": "POST", "path": "/api/holdings", "field": "time", "type": "string", "permission": "E"}, {"method": "GET", "path": "/api/shortline", "field": "candidates[]", "type": "candidate", "permission": "V"}, {"method": "GET", "path": "/api/shortline", "field": "generatedAt", "type": "epoch ms", "permission": "V"}, {"method": "GET", "path": "/api/shortline", "field": "timing", "type": "object", "permission": "V"}, {"method": "GET", "path": "/api/shortline", "field": "cycle", "type": "object", "permission": "V"}, {"method": "GET", "path": "/api/shortline", "field": "marketFrozen", "type": "boolean", "permission": "V"}, {"method": "GET", "path": "/api/shortline", "field": "freezeUnavailable", "type": "boolean", "permission": "V"}, {"method": "GET", "path": "/api/shortline", "field": "snapshotRetained", "type": "boolean", "permission": "V"}, {"method": "GET", "path": "/api/shortline", "field": "snapshotDay", "type": "YYYYMMDD | null", "permission": "V"}, {"method": "GET", "path": "/api/opportunity-radar/receiver", "field": "result.receiver.status", "type": "available | unavailable", "permission": "V"}, {"method": "GET", "path": "/api/opportunity-radar/receiver", "field": "result.receiver.revision", "type": "integer | null", "permission": "V"}, {"method": "GET", "path": "/api/opportunity-radar/receiver", "field": "result.receiver.focus", "type": "array<symbol> | null", "permission": "V"}, {"method": "GET", "path": "/api/opportunity-radar/receiver", "field": "result.receiver.preferences.minimumPriority", "type": "1 | 2 | 3", "permission": "V"}, {"method": "POST", "path": "/api/opportunity-radar/receiver", "field": "result.receiver.status", "type": "available | unavailable", "permission": "V"}, {"method": "POST", "path": "/api/opportunity-radar/receiver", "field": "result.receiver.revision", "type": "integer | null", "permission": "V"}, {"method": "POST", "path": "/api/opportunity-radar/receiver", "field": "result.receiver.focus", "type": "array<symbol> | null", "permission": "V"}, {"method": "POST", "path": "/api/opportunity-radar/receiver", "field": "result.receiver.preferences.minimumPriority", "type": "1 | 2 | 3", "permission": "V"}, {"method": "GET", "path": "/api/state", "field": "snapshotSchemaVersion", "type": "1", "permission": "M"}, {"method": "GET", "path": "/api/state", "field": "sessionRole", "type": "edit | view", "permission": "M"}, {"method": "GET", "path": "/api/state", "field": "marketClock.day", "type": "YYYY-MM-DD", "permission": "M"}, {"method": "GET", "path": "/api/state", "field": "marketClock.trading", "type": "boolean", "permission": "M"}, {"method": "GET", "path": "/api/state", "field": "snapshotDay", "type": "YYYYMMDD | empty | null", "permission": "M"}, {"method": "GET", "path": "/api/state", "field": "dashboard.observedAt", "type": "epoch ms | null", "permission": "M"}, {"method": "GET", "path": "/api/state", "field": "dashboard.indices[]", "type": "observation", "permission": "M"}, {"method": "GET", "path": "/api/state", "field": "dashboard.mood.upRatio", "type": "percentage points | null", "permission": "M"}, {"method": "GET", "path": "/api/state", "field": "dashboard.rows[]", "type": "candidate", "permission": "M"}, {"method": "GET", "path": "/api/state", "field": "opportunityRadar.items[]", "type": "signal", "permission": "M"}, {"method": "GET", "path": "/api/state", "field": "external.items.margin.note", "type": "string", "permission": "M"}, {"method": "GET", "path": "/api/state", "field": "external.items.margin.rzBalance", "type": "CNY | null", "permission": "M"}, {"method": "GET", "path": "/api/state", "field": "external.items.margin.rqBalance", "type": "CNY | null", "permission": "M"}, {"method": "GET", "path": "/api/state", "field": "external.items.margin.totalBalance", "type": "CNY | null", "permission": "M"}, {"method": "GET", "path": "/api/state", "field": "external.items.margin.date", "type": "string | null", "permission": "M"}, {"method": "GET", "path": "/api/state", "field": "external.items.margin.partial", "type": "boolean", "permission": "M"}, {"method": "GET", "path": "/api/state", "field": "external.items.margin.sourceQuoteAt", "type": "null", "permission": "M"}, {"method": "GET", "path": "/api/state", "field": "closeSession", "type": "object | null", "permission": "M"}, {"method": "GET", "path": "/api/state", "field": "closeSession.cards", "type": "object", "permission": "M"}, {"method": "GET", "path": "/api/state", "field": "configRevisionHint", "type": "integer | null", "permission": "M"}, {"method": "GET", "path": "/api/decision-center/pick-review", "field": "result.day", "type": "YYYY-MM-DD | null", "permission": "E"}, {"method": "GET", "path": "/api/decision-center/pick-review", "field": "result.status", "type": "string", "permission": "E"}, {"method": "GET", "path": "/api/decision-center/pick-review", "field": "result.asOf", "type": "epoch ms", "permission": "E"}, {"method": "GET", "path": "/api/decision-center/pick-review", "field": "result.rows[].code", "type": "symbol", "permission": "E"}, {"method": "GET", "path": "/api/decision-center/pick-review", "field": "result.rows[].freezeHash", "type": "digest", "permission": "E"}, {"method": "GET", "path": "/api/decision-center/pick-review", "field": "result.rows[].price", "type": "price | null", "permission": "E"}, {"method": "GET", "path": "/api/decision-center/pick-review", "field": "result.rows[].windows[]", "type": "window", "permission": "E"}, {"method": "GET", "path": "/api/fast-stock-moves/watch", "field": "items[].code", "type": "symbol", "permission": "E"}, {"method": "GET", "path": "/api/fast-stock-moves/watch", "field": "items[].name", "type": "string", "permission": "E"}, {"method": "GET", "path": "/api/fast-stock-moves/watch", "field": "items[].condition", "type": "price condition, may be omitted", "permission": "E"}, {"method": "GET", "path": "/api/fast-stock-moves/watch", "field": "limit", "type": "20", "permission": "E"}, {"method": "POST", "path": "/api/fast-stock-moves/watch", "field": "items[].code", "type": "symbol", "permission": "E"}, {"method": "POST", "path": "/api/fast-stock-moves/watch", "field": "items[].name", "type": "string", "permission": "E"}, {"method": "POST", "path": "/api/fast-stock-moves/watch", "field": "items[].condition", "type": "price condition, may be omitted", "permission": "E"}, {"method": "POST", "path": "/api/fast-stock-moves/watch", "field": "limit", "type": "20", "permission": "E"}, {"method": "GET", "path": "/api/v6/matches", "field": "snapshotId", "type": "opaque string", "permission": "V"}, {"method": "GET", "path": "/api/v6/matches", "field": "totalScanned", "type": "integer", "permission": "V"}, {"method": "GET", "path": "/api/v6/matches", "field": "totalStocks", "type": "integer", "permission": "V"}, {"method": "GET", "path": "/api/v6/matches", "field": "totalSignals", "type": "integer", "permission": "V"}, {"method": "GET", "path": "/api/v6/matches", "field": "hasMore", "type": "boolean", "permission": "V"}, {"method": "GET", "path": "/api/v6/matches", "field": "nextCursor", "type": "opaque string | null", "permission": "V"}, {"method": "GET", "path": "/api/v6/matches", "field": "items[]", "type": "candidate", "permission": "V"}, {"method": "GET", "path": "/api/v6/matches", "field": "items[].hit[].id", "type": "string", "permission": "V"}, {"method": "GET", "path": "/api/v6/matches", "field": "items[].hit[].text", "type": "string", "permission": "V"}, {"method": "GET", "path": "/api/v6/matches", "field": "completeForScope", "type": "true", "permission": "V"}, {"method": "GET", "path": "/api/v6/matches", "field": "liveCertified", "type": "false", "permission": "V"}, {"method": "GET", "path": "/api/quant-picks", "field": "items[]", "type": "candidate", "permission": "M"}, {"method": "GET", "path": "/api/quant-picks", "field": "count", "type": "integer", "permission": "M"}, {"method": "GET", "path": "/api/quant-picks", "field": "boardFallback", "type": "boolean", "permission": "M"}, {"method": "GET", "path": "/api/quant-picks", "field": "note", "type": "string", "permission": "M"}, {"method": "GET", "path": "/api/quant-picks", "field": "items[].currentCardObservation.quote", "type": "observation | null", "permission": "M"}, {"method": "GET", "path": "/api/quant-picks", "field": "marketFrozen", "type": "boolean", "permission": "M"}, {"method": "GET", "path": "/api/quant-picks", "field": "freezeUnavailable", "type": "boolean", "permission": "M"}, {"method": "GET", "path": "/api/quant-picks", "field": "snapshotRetained", "type": "boolean", "permission": "M"}, {"method": "GET", "path": "/api/quant-picks", "field": "snapshotDay", "type": "YYYYMMDD | null", "permission": "M"}, {"method": "POST", "path": "/api/quant-picks", "field": "items[]", "type": "candidate", "permission": "E"}, {"method": "POST", "path": "/api/quant-picks", "field": "count", "type": "integer", "permission": "E"}, {"method": "POST", "path": "/api/quant-picks", "field": "boardFallback", "type": "boolean", "permission": "E"}, {"method": "POST", "path": "/api/quant-picks", "field": "note", "type": "string", "permission": "E"}, {"method": "POST", "path": "/api/quant-picks", "field": "items[].currentCardObservation.quote", "type": "observation | null", "permission": "E"}, {"method": "POST", "path": "/api/quant-picks", "field": "marketFrozen", "type": "boolean", "permission": "E"}, {"method": "POST", "path": "/api/quant-picks", "field": "freezeUnavailable", "type": "boolean", "permission": "E"}, {"method": "POST", "path": "/api/quant-picks", "field": "snapshotRetained", "type": "boolean", "permission": "E"}, {"method": "POST", "path": "/api/quant-picks", "field": "snapshotDay", "type": "YYYYMMDD | null", "permission": "E"}, {"method": "GET", "path": "/api/auction-resonance", "field": "items[]", "type": "candidate", "permission": "M"}, {"method": "GET", "path": "/api/auction-resonance", "field": "count", "type": "integer", "permission": "M"}, {"method": "GET", "path": "/api/auction-resonance", "field": "boardFallback", "type": "boolean", "permission": "M"}, {"method": "GET", "path": "/api/auction-resonance", "field": "note", "type": "string", "permission": "M"}, {"method": "GET", "path": "/api/auction-resonance", "field": "items[].currentCardObservation.quote", "type": "observation | null", "permission": "M"}, {"method": "GET", "path": "/api/auction-resonance", "field": "marketFrozen", "type": "boolean", "permission": "M"}, {"method": "GET", "path": "/api/auction-resonance", "field": "freezeUnavailable", "type": "boolean", "permission": "M"}, {"method": "GET", "path": "/api/auction-resonance", "field": "snapshotRetained", "type": "boolean", "permission": "M"}, {"method": "GET", "path": "/api/auction-resonance", "field": "snapshotDay", "type": "YYYYMMDD | null", "permission": "M"}, {"method": "POST", "path": "/api/auction-resonance", "field": "items[]", "type": "candidate", "permission": "E"}, {"method": "POST", "path": "/api/auction-resonance", "field": "count", "type": "integer", "permission": "E"}, {"method": "POST", "path": "/api/auction-resonance", "field": "boardFallback", "type": "boolean", "permission": "E"}, {"method": "POST", "path": "/api/auction-resonance", "field": "note", "type": "string", "permission": "E"}, {"method": "POST", "path": "/api/auction-resonance", "field": "items[].currentCardObservation.quote", "type": "observation | null", "permission": "E"}, {"method": "POST", "path": "/api/auction-resonance", "field": "marketFrozen", "type": "boolean", "permission": "E"}, {"method": "POST", "path": "/api/auction-resonance", "field": "freezeUnavailable", "type": "boolean", "permission": "E"}, {"method": "POST", "path": "/api/auction-resonance", "field": "snapshotRetained", "type": "boolean", "permission": "E"}, {"method": "POST", "path": "/api/auction-resonance", "field": "snapshotDay", "type": "YYYYMMDD | null", "permission": "E"}, {"method": "GET", "path": "/api/preseal", "field": "day", "type": "YYYYMMDD", "permission": "E"}, {"method": "GET", "path": "/api/preseal", "field": "sealedN", "type": "integer | null", "permission": "E"}, {"method": "GET", "path": "/api/preseal", "field": "preN", "type": "integer | null", "permission": "E"}, {"method": "GET", "path": "/api/preseal", "field": "preRate", "type": "percentage points | null", "permission": "E"}, {"method": "GET", "path": "/api/preseal", "field": "items[].code", "type": "symbol", "permission": "E"}, {"method": "GET", "path": "/api/preseal", "field": "items[].via", "type": "string", "permission": "E"}, {"method": "GET", "path": "/api/preseal", "field": "items[].result", "type": "string", "permission": "E"}, {"method": "GET", "path": "/api/preseal", "field": "marketFrozen", "type": "boolean", "permission": "E"}, {"method": "GET", "path": "/api/preseal", "field": "freezeUnavailable", "type": "boolean", "permission": "E"}, {"method": "GET", "path": "/api/preseal", "field": "snapshotRetained", "type": "boolean", "permission": "E"}, {"method": "GET", "path": "/api/preseal", "field": "snapshotDay", "type": "YYYYMMDD | null", "permission": "E"}, {"method": "GET", "path": "/api/intraday-strong", "field": "items[]", "type": "candidate", "permission": "M"}, {"method": "GET", "path": "/api/intraday-strong", "field": "count", "type": "integer", "permission": "M"}, {"method": "GET", "path": "/api/intraday-strong", "field": "boardFallback", "type": "boolean", "permission": "M"}, {"method": "GET", "path": "/api/intraday-strong", "field": "note", "type": "string", "permission": "M"}, {"method": "GET", "path": "/api/intraday-strong", "field": "items[].currentCardObservation.quote", "type": "observation | null", "permission": "M"}, {"method": "GET", "path": "/api/intraday-strong", "field": "marketFrozen", "type": "boolean", "permission": "M"}, {"method": "GET", "path": "/api/intraday-strong", "field": "freezeUnavailable", "type": "boolean", "permission": "M"}, {"method": "GET", "path": "/api/intraday-strong", "field": "snapshotRetained", "type": "boolean", "permission": "M"}, {"method": "GET", "path": "/api/intraday-strong", "field": "snapshotDay", "type": "YYYYMMDD | null", "permission": "M"}, {"method": "POST", "path": "/api/intraday-strong", "field": "items[]", "type": "candidate", "permission": "E"}, {"method": "POST", "path": "/api/intraday-strong", "field": "count", "type": "integer", "permission": "E"}, {"method": "POST", "path": "/api/intraday-strong", "field": "boardFallback", "type": "boolean", "permission": "E"}, {"method": "POST", "path": "/api/intraday-strong", "field": "note", "type": "string", "permission": "E"}, {"method": "POST", "path": "/api/intraday-strong", "field": "items[].currentCardObservation.quote", "type": "observation | null", "permission": "E"}, {"method": "POST", "path": "/api/intraday-strong", "field": "marketFrozen", "type": "boolean", "permission": "E"}, {"method": "POST", "path": "/api/intraday-strong", "field": "freezeUnavailable", "type": "boolean", "permission": "E"}, {"method": "POST", "path": "/api/intraday-strong", "field": "snapshotRetained", "type": "boolean", "permission": "E"}, {"method": "POST", "path": "/api/intraday-strong", "field": "snapshotDay", "type": "YYYYMMDD | null", "permission": "E"}, {"method": "GET", "path": "/api/wash-trend", "field": "items[]", "type": "candidate", "permission": "E"}, {"method": "GET", "path": "/api/wash-trend", "field": "count", "type": "integer", "permission": "E"}, {"method": "GET", "path": "/api/wash-trend", "field": "boardFallback", "type": "boolean", "permission": "E"}, {"method": "GET", "path": "/api/wash-trend", "field": "note", "type": "string", "permission": "E"}, {"method": "GET", "path": "/api/wash-trend", "field": "marketFrozen", "type": "boolean", "permission": "E"}, {"method": "GET", "path": "/api/wash-trend", "field": "freezeUnavailable", "type": "boolean", "permission": "E"}, {"method": "GET", "path": "/api/wash-trend", "field": "snapshotRetained", "type": "boolean", "permission": "E"}, {"method": "GET", "path": "/api/wash-trend", "field": "snapshotDay", "type": "YYYYMMDD | null", "permission": "E"}, {"method": "POST", "path": "/api/wash-trend", "field": "items[]", "type": "candidate", "permission": "E"}, {"method": "POST", "path": "/api/wash-trend", "field": "count", "type": "integer", "permission": "E"}, {"method": "POST", "path": "/api/wash-trend", "field": "boardFallback", "type": "boolean", "permission": "E"}, {"method": "POST", "path": "/api/wash-trend", "field": "note", "type": "string", "permission": "E"}, {"method": "POST", "path": "/api/wash-trend", "field": "marketFrozen", "type": "boolean", "permission": "E"}, {"method": "POST", "path": "/api/wash-trend", "field": "freezeUnavailable", "type": "boolean", "permission": "E"}, {"method": "POST", "path": "/api/wash-trend", "field": "snapshotRetained", "type": "boolean", "permission": "E"}, {"method": "POST", "path": "/api/wash-trend", "field": "snapshotDay", "type": "YYYYMMDD | null", "permission": "E"}, {"method": "GET", "path": "/api/config", "field": "revision", "type": "non-negative integer", "permission": "E"}, {"method": "GET", "path": "/api/config", "field": "writable", "type": "boolean", "permission": "E"}, {"method": "GET", "path": "/api/config", "field": "investmentAssistant", "type": "preferences", "permission": "E"}, {"method": "GET", "path": "/api/config", "field": "cfgSet", "type": "server settings", "permission": "E"}, {"method": "GET", "path": "/api/config", "field": "cfgRange", "type": "server ranges", "permission": "E"}, {"method": "POST", "path": "/api/config", "field": "revision", "type": "non-negative integer", "permission": "E"}, {"method": "POST", "path": "/api/config", "field": "writable", "type": "boolean", "permission": "E"}, {"method": "POST", "path": "/api/config", "field": "investmentAssistant", "type": "preferences", "permission": "E"}, {"method": "POST", "path": "/api/config", "field": "cfgSet", "type": "server settings", "permission": "E"}, {"method": "POST", "path": "/api/config", "field": "cfgRange", "type": "server ranges", "permission": "E"}]};

export const CARD_REGISTRY = Object.freeze(DATA.cards);
export const FIELD_BINDINGS = Object.freeze(DATA.fields);

const clone = value => {
  if (Array.isArray(value)) return value.map(clone);
  if (value && typeof value === "object") {
    const result = {};
    for (const [key, item] of Object.entries(value)) result[key] = clone(item);
    return result;
  }
  return value;
};

const freeze = value => {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  for (const item of Object.values(value)) freeze(item);
  return Object.freeze(value);
};

const normalizeMethod = method => String(method || "*").trim().toUpperCase() || "*";

const normalizeRoute = route => {
  if (typeof route === "string") {
    const text = route.trim();
    const match = text.match(/^([A-Za-z]+)\s+(.+)$/);
    const method = match ? normalizeMethod(match[1]) : "*";
    const path = (match ? match[2] : text).trim();
    return freeze({ method, path, key: `${method} ${path}` });
  }
  const method = normalizeMethod(route?.method);
  const path = String(route?.path || "").trim();
  return freeze({ method, path, key: `${method} ${path}` });
};

const fieldRoute = field => {
  const method = normalizeMethod(field.method);
  const path = String(field.path || "").trim();
  return { method, path, key: `${method} ${path}` };
};

const matchesRoute = (route, method, path) =>
  route.path === path && (route.method === "*" || route.method === method);

const makeIndex = entries => {
  const index = Object.create(null);
  for (const [key, values] of entries) index[key] = freeze([...values]);
  return Object.freeze(index);
};

const payloadForRoute = (payloads, route) => {
  if (!payloads) return undefined;
  if (payloads instanceof Map) {
    return payloads.get(route.key) ??
      payloads.get(route.path) ??
      payloads.get(`${route.method}:${route.path}`);
  }
  return payloads[route.key] ??
    payloads[route.path] ??
    payloads[`${route.method}:${route.path}`] ??
    payloads[route.method]?.[route.path];
};

const readField = (payload, name) => {
  if (payload == null) return undefined;
  if (Object.prototype.hasOwnProperty.call(payload, name)) return payload[name];
  // 数组路径逐行绑定：rows[].date / items[].hit[].text / items[]
  // 保留 0 与 null；任一层缺失返回 undefined，空数组返回 []
  let values = [payload];
  for (const part of String(name).split(".")) {
    const isArr = part.endsWith("[]");
    const key = isArr ? part.slice(0, -2) : part;
    const next = [];
    for (const v of values) {
      if (v == null) return undefined;
      const child = key ? v[key] : v;
      if (child === undefined) return undefined;
      if (isArr) {
        if (!Array.isArray(child)) return undefined;
        next.push(...child);
      } else next.push(child);
    }
    values = next;
  }
  return String(name).includes("[]") ? values : values[0];
};

export function createRegistry(input = {}) {
  // batch79: null 入参抛错、重复 card/field id 双计 stats/search
  const { cards: rawCards = [], fields: rawFields = [] } =
    input && typeof input === 'object' ? input : {};
  const dedupeById = (list) => {
    const seen = new Set(); const out = [];
    for (const item of Array.isArray(list) ? list : []) {
      if (!item || typeof item !== 'object') continue;
      const id = item.id == null ? null : String(item.id);
      if (id != null) { if (seen.has(id)) continue; seen.add(id); }
      out.push(item);
    }
    return out;
  };
  const cards = dedupeById(rawCards);
  const fields = dedupeById(rawFields);
  const normalizedFields = freeze(fields.map(item => {
    const route = fieldRoute(item);
    return {
      ...clone(item),
      method: route.method,
      path: route.path
    };
  }));

  const normalizedCards = freeze(cards.map(item => {
    const seen = new Set();
    const routes = [];
    for (const input of item.routes || []) {
      const route = normalizeRoute(input);
      if (route.path && !seen.has(route.key)) {
        seen.add(route.key);
        routes.push(route);
      }
    }
    return freeze({ ...clone(item), routes: freeze(routes) });
  }));

  const cardsById = new Map(normalizedCards.map(card => [String(card.id), card]));
  const fieldsByPath = new Map();
  const fieldsByKey = new Map();
  const cardsByPath = new Map();
  const cardsByKey = new Map();

  for (const field of normalizedFields) {
    const key = `${field.method} ${field.path}`;
    if (!fieldsByKey.has(key)) fieldsByKey.set(key, []);
    if (!fieldsByPath.has(field.path)) fieldsByPath.set(field.path, []);
    fieldsByKey.get(key).push(field);
    fieldsByPath.get(field.path).push(field);
  }

  for (const card of normalizedCards) {
    for (const route of card.routes) {
      if (!cardsByKey.has(route.key)) cardsByKey.set(route.key, []);
      if (!cardsByPath.has(route.path)) cardsByPath.set(route.path, []);
      cardsByKey.get(route.key).push(card);
      cardsByPath.get(route.path).push(card);
    }
  }

  // 通配路由默认只绑 GET 字段：POST 字段不得串入只读视图模型
  const routeFields = (route, method = 'GET') => freeze(
    (fieldsByPath.get(route.path) || []).filter(field =>
      !retiredOwnerField(route.path, field.field) &&
      field.method === (route.method === '*' ? method : route.method)
    )
  );

  const routeIndex = makeIndex(cardsByKey);
  const fieldIndex = makeIndex(fieldsByKey);

  const bindingStatus = (input, method = 'GET') => {
    const card = typeof input === "object" && input
      ? cardsById.get(String(input.id)) || input
      : cardsById.get(String(input));

    if (!card || !card.routes?.length) return "local";
    const bound = card.routes.reduce(
      (count, route) => count + (routeFields(route, method).length > 0 ? 1 : 0),
      0
    );
    if (bound === 0) return "pending";
    if (bound === card.routes.length) return "confirmed";
    return "partial";
  };

  const fieldsForCard = (id, method = 'GET') => {
    const card = cardsById.get(String(id));
    if (!card) return freeze([]);

    const result = [];
    const seen = new Set();
    for (const route of card.routes) {
      for (const field of routeFields(route, method)) {
        const key = `${field.method} ${field.path} ${field.field}`;
        if (!seen.has(key)) {
          seen.add(key);
          result.push(field);
        }
      }
    }
    return freeze(result);
  };

  const cardsForRoute = path => {
    const query = normalizeRoute(path);
    const source = query.method === "*"
      ? cardsByPath.get(query.path) || []
      : normalizedCards.filter(card =>
          card.routes.some(route =>
            route.path === query.path &&
            (route.method === "*" || route.method === query.method)
          )
        );
    return freeze([...new Map(source.map(card => [String(card.id), card])).values()]);
  };

  const searchCards = (input = {}) => {
    // batch80: 传字符串关键词此前被忽略返回全部 40 卡,null 此前抛错
    const { keyword = "", priority, route, status } =
      typeof input === 'string' ? { keyword: input }
      : input && typeof input === 'object' ? input : {};
    const term = String(keyword).trim().toLowerCase();
    const priorities = Array.isArray(priority) ? priority : [priority];
    const statuses = Array.isArray(status) ? status : [status];
    const routeQuery = route == null || route === "" ? null : normalizeRoute(route);

    return freeze(normalizedCards.filter(card => {
      if (priority != null && !priorities.includes(card.priority)) return false;
      if (status != null && !statuses.includes(bindingStatus(card))) return false;
      if (routeQuery && !card.routes.some(item =>
        item.path === routeQuery.path &&
        (routeQuery.method === "*" ||
          item.method === "*" ||
          item.method === routeQuery.method)
      )) return false;
      if (!term) return true;

      const text = [
        card.id,
        card.name,
        card.note,
        card.priority,
        JSON.stringify(card.criteria ?? ""),
        ...card.routes.map(item => item.key)
      ].join(" ").toLowerCase();

      return text.includes(term);
    }));
  };

  const stats = () => {
    const result = {
      cards: normalizedCards.length,
      fields: normalizedFields.length,
      routes: cardsByKey.size,
      local: 0,
      confirmed: 0,
      partial: 0,
      pending: 0
    };
    for (const card of normalizedCards) result[bindingStatus(card)]++;
    return freeze(result);
  };

  const buildCardViewModel = (input, payloadByRoute = {}, formatField, opts = {}) => {
    const card = typeof input === "object" && input
      ? cardsById.get(String(input.id)) || input
      : cardsById.get(String(input));

    if (!card) return null;

    // The historical indexes retain all original IDs. Retired routes never
    // produce an interactive model, even with an old successful response.
    const routes = (card.routes || []).filter(route => !retiredOwnerRoute(route.path)).map(route => {
      const confirmedFields = routeFields(route, opts.method || 'GET');
      if (!confirmedFields.length) {
        return freeze({
          ...route,
          status: "pending",
          dataState: "missing",
          label: "待后台确认",
          fields: freeze([])
        });
      }

      const payload = payloadForRoute(payloadByRoute, route);
      const rejected = !!payloadRejection(payload);
      const isMissingVal=v=>v==null||(typeof v==='number'&&!Number.isFinite(v))||v===''||
        (Array.isArray(v)&&(!v.length||v.every(x=>x==null||(typeof x==='number'&&!Number.isFinite(x))||x==='')));
      const presentCount = payload == null ? 0 : confirmedFields.filter(f=>!isMissingVal(readField(payload,f.field))).length;
      const dataState = payload == null || presentCount===0 ? 'missing'
        : rejected ? 'error'
        : presentCount<confirmedFields.length ? 'partial' : 'ok';
      const viewFields = confirmedFields.map(field => {
        const rawValue = readField(payload, field.field);
        const missing = isMissingVal(rawValue);
        const tailKey = String(field.field).split('.').pop()?.replace(/\[\]$/, '');
        const sensitive = isSensitiveKey(tailKey) &&
          !(typeof rawValue === 'boolean' && /^(has|is)[A-Z_]/.test(String(tailKey)));
        const value = sensitive ? (missing ? null : maskSensitiveValue(rawValue)) : rawValue;
        const displayValue = missing
          ? "—"
          : sensitive
            ? maskSensitiveValue(rawValue)
            : typeof formatField === "function"
              ? formatField(value, field, route, card)
              : value;

        return freeze({
          ...field,
          value,
          displayValue: displayValue == null ? "—"
            : typeof displayValue === 'string' ? redactText(displayValue) : displayValue,
          missing
        });
      });

      return freeze({
        ...route,
        status: "confirmed",
        dataState,
        label: dataState === 'error' ? "已确认契约·回包异常"
          : dataState === 'missing' ? "已确认契约·无回包"
          : dataState === 'partial' ? "已确认契约·字段不完整" : "已确认",
        fields: freeze(viewFields)
      });
    });

    return freeze({
      ...clone(card),
      routes: freeze(routes),
      bindingStatus: bindingStatus(card)
    });
  };

  return freeze({
    cards: normalizedCards,
    fields: normalizedFields,
    routeIndex,
    fieldIndex,
    bindingStatus,
    searchCards,
    fieldsForCard,
    cardsForRoute,
    stats,
    buildCardViewModel
  });
}

export const registry = createRegistry({ cards: CARD_REGISTRY, fields: FIELD_BINDINGS });
