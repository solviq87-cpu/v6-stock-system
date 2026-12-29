# 九窗口与 40 卡

固定 b2704df11009c71d2f2a99e7f50339cf87352e5b。[手机操作](timings/journey-chromium-390.json)与[桌面操作](timings/journey-webkit-1280.json)均从正式入口的更多目录抵达 9 个窗口和 40 个卡片目标。窗口包括决策首页、机会与市场、个股研究、飞书推送、资产与风控、检测中心、账户安全、研究工作台、高级与危险区。每次先返回目录再进下一项。

耗时列按手机和桌面列出，单位毫秒，记录点击到目标可见。数据入口取自天枢声明表 2457–2496，完整请求路径见原始记录。写接口只作定位。入口可达仅证明可以导航。业务判断结合[补充读取](timings/readers.json)、[22 池与个股](pools/README.md)、[持仓与自选](accounts/README.md)、[复盘与私密通道](review/README.md)。没有盘中原始报价的卡片均未获得实盘认证。

| 卡片 | 抵达手机 / 桌面 | 实际可操作范围与数据 | 声明入口 |
|---|---|---|---|
| C01 刷新与时点状态胶囊 | 28 / 91 | 28 次冷开均能打开详情，指数时间和页面收件时间分列。断线读失败标旧 | /api/diag · /api/system/readiness · /api/state |
| C02 市场脉冲 | 40 / 165 | 可见 4 个受控指数。独立分布缺失时基础样本随 15 秒门槛消失。未获实际全市宽度、成交额或涨跌停 | /api/state · /api/mobile-digest · /api/strategy/dashboard |
| C03 机会池（22池） | 47 / 106 | 两端各 66 次选择均生效。另测 6 池有受控行，竞价未完成误报 0，见逐池表 | /api/quant-picks · /api/auction-resonance · /api/intraday-strong · /api/wash-trend · /api/preseal · /api/shortline · /api/v6/matches |
| C04 竞价复盘 | 25 / 106 | 重读为空且无来源时点。仍出现示例日期，已附差异 | /api/auction-log · /api/auction-review |
| C05 全局搜索 | 42 / 103 | 输入和选中 600000 至 600002 均成功，价格与受控数据相符 | /api/search |
| C06 个股详情 | 282 / 264 | 详情能返回。日周月有柱，量单位未知有提示，盘中分钟无柱，切股一度带前股时间 | /api/analyze · /api/kline · /api/kline-marks · /api/stock-news-risk |
| C07 自动推送偏好与实发 | 38 / 225 | 自选重读、门槛、截止时间正确。名称不通详情，未保存偏好 | /api/config investmentAssistant · /api/investment-assistant |
| C08 持仓资产簿 | 44 / 165 | 申报成本和股数可核，缺价估值保留未知。持仓表名称不通详情 | /api/holdings · /api/holdings/ops |
| C09 风控巡检 | 40 / 119 | 重读申报限额与输入一致，缺一笔价格时组合仓位未补零。未巡检或通知 | /api/holdings · /api/risk-workbench |
| C10 模拟盘 | 29 / 216 | 可达且展示追踪状态，未核实完整模拟账本，未做暂停或重置 | /api/paper · /api/paper/ledger · /api/paper/execution-score · /api/paper/execution-report |
| C11 推送记录与回执 | 47 / 68 | 私密状态可读，未发送记录不作成功，未重发 | /api/push-log · /api/investment-assistant/history |
| C12 检测中心 | 41 / 248 | 首读列出 12 项，诊断 503 余 5 项。慢诊断会挡首屏 | /api/diag · /api/system/readiness · /api/research/capabilities |
| C13 身份与访问 | 36 / 272 | 隔离角色可见。另测两端 HTTP 200 身份降级后清空私人内容 | /api/lock/status |
| C14 口令安全（修改密码） | 35 / 32 | 高敏入口可达，未改口令或请求验证码 | /api/lock/change · /api/lock/forgot · /api/lock/verify-code |
| C15 设备授权与管理 | 22 / 149 | 可见本次隔离设备数量，未撤销或清理 | /api/lock/devices · /api/lock/revoke |
| C16 找回手机 | 34 / 201 | 未绑定状态与夹具相符，未绑定或发码 | /api/lock/phone · /api/lock/bind-phone |
| C17 板块主线与指数 | 40 / 599 | 手动读提示缺同日板块快照，另有角色排序与换批问题 | /api/state · /api/reference-indexes · /api/decision-sector-context |
| C18 ETF 及大资金 | 31 / 497 | 自动读取显示仅研究，缺相邻月和五分钟记录，没有推断净申购 | /api/research/deep/capital-policy |
| C19 政策事件与新闻公告 | 54 / 199 | 证据展开，受控政策更正按可知时间变更命中股票。实际公告覆盖未知 | /api/research/news-evidence · /api/stock-news-risk |
| C20 策略竞争 | 30 / 271 | 能读原仪表盘与统计，缺经核实的策略归属与成熟表现 | /api/strategy/dashboard · /api/reference-strategy-research · /api/reference-strategy-stats |
| C21 AI 研究与因子 | 44 / 136 | 可读状态，缺可核因子及权重变化。未更新任何模型 | /api/research/public-factors · /api/research/agent-status · /api/research/learning-runtime |
| C22 历史回测 | 29 / 507 | 入口可达，未启动回测 | /api/backtest · /api/backtest/result · /api/research/paper-account |
| C23 复盘进化与学习 | 65 / 61 | 手动读取和历史日切换，有隔离冻结样本。一路 503 会清除独立学习资料 | /api/decision-center/pick-review · /api/learn-status · /api/learnall-status · /api/learn-fused |
| C24 研究档案 | 38 / 825 | 载入 600000 后提示暂无封存记录。无真实档案可核，未导出封存 | /api/research/workspace · /api/research/shortline · /api/research/evidence-workbench |
| C25 私密飞书状态 | 45 / 200 | 所有者约束可读，私密连接待验证，未改设置 | /api/settings/feishu · /api/config |
| C26 数据采集与研究证据 | 21 / 178 | 入口可达，未启动采集或补数 | /api/research/decision-pipeline · /api/research/eastmoney-breadth · /api/research/public-sectors · /api/research/stock-memory |
| C27 权威账本 | 46 / 148 | 账本高敏入口可达，未下单或改账 | /api/paper/ledger · /api/research/order-account · /api/holdings/ops |
| C28 风险证据导入 | 27 / 221 | 风险证据入口可达，未导入 | /api/research/order-account |
| C29 36 规则 | 19 / 295 | 规则入口可达，未执行观察或改规则 | /api/research/strategy36 · /api/research/strategy36/observe |
| C30 自适应与完整实验 | 41 / 177 | 实验入口可达，未启动任务 | /api/research/adaptive-latest · /api/research/adaptive-market · /api/research/complete-run |
| C31 缓存磁盘实验 | 35 / 365 | 缓存入口可达，未运行扫描或写磁盘 | /api/research/cache-ledger · /api/research/disk-ledger · /api/research/cache-scan · /api/research/disk-scan |
| C32 模型运行与容量检测 | 32 / 319 | 模型入口可达，未启动运行 | /api/research/capabilities · /api/research/agent-status · /api/research/learning-runtime |
| C33 系统就绪与版本 | 29 / 475 | 读取本机状态，显示服务与页面版本一致，部署提交未知 | /api/system/readiness · /api/lock/status |
| C34 受控源码 | 30 / 324 | 受控源码入口可达，未取源码或执行写操作 | /api/source · /api/source-all |
| C35 发布收件箱 | 37 / 322 | 发布入口可达，未提请求或发布 | /api/release/requests · /api/release/command · /api/release/publish · /api/release/update |
| C36 外观与本机偏好 | 142 / 66 | 验证两主题与导航，未写入正式偏好 | 不进后端 |
| C37 决策中心与每日选股复盘 | 73 / 461 | 复盘可重读，缺冻结时入选未知。次日计划摘要会接纳异股价格 | /api/decision-center · /api/decision-center/account-summary · /api/decision-center/pick-review |
| C38 机会雷达与异动盯盘 | 45 / 123 | 手动读提示缺雷达快照和行情。未取得真实异动，未改关注 | /api/opportunity-radar · /api/fast-stock-moves · /api/opportunity-radar/receiver |
| C39 投资助手 | 19 / 289 | 重读显示未启用、缺审核输入。无正式建议，未发送 | /api/investment-assistant · /api/investment-assistant/history |
| C40 证据工作台与深度研究 | 42 / 92 | 600000 当日部分未接通，缺封存研究及冻结信号，未启动研究 | /api/research/evidence-workbench · /api/research/deep · /api/research/automatic-evidence · /api/close-review-evidence · /api/signals/evidence |
