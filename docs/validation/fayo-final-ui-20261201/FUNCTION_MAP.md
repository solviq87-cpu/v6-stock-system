# 双端功能与接口索引

以下 117 行复用原迁移清单，按当前仓库核对消费者文件是否存在。桌面与手机共用一个路由、接口和角色合同。最后一列是原控件或渲染入口。静态索引不能证明每个写入动作、权限组合或生产数据源已现场验收。17 个顶层工作区分别在 1440px 与 390px 浏览器打开；47 项双端交互检查由当前 GitHub Actions 单独运行。

| 功能及原 ID | 后台接口 | 角色 | 电脑端 | 手机端 | 消费者 | 控件 |
|---|---|---|---|---|---|---|
| 共享市场状态 / state | GET /api/state | view | /#/pulse/overview | /m#/pulse/overview | [app.js](../../../V6_BO/public/nova/app.js) | refresh |
| 手机市场摘要 / digest | GET /api/mobile-digest | view | /#/pulse/overview | /m#/pulse/overview | [app.js](../../../V6_BO/public/nova/app.js) | renderPulse |
| 量化候选 / quant | GET /api/quant-picks | view | /#/opportunities/quant | /m#/opportunities/quant | [market.js](../../../V6_BO/public/nova/market.js) | 观察池 / 读取最新结果 |
| 竞价共振 / auction | GET /api/auction-resonance | view | /#/opportunities/auction | /m#/opportunities/auction | [market.js](../../../V6_BO/public/nova/market.js) | 观察池 / 读取最新结果 |
| 盘中强势 / intraday | GET /api/intraday-strong | view | /#/opportunities/intraday | /m#/opportunities/intraday | [market.js](../../../V6_BO/public/nova/market.js) | 观察池 / 读取最新结果 |
| 洗盘趋势 / wash | GET /api/wash-trend | edit | /#/opportunities/wash | /m#/opportunities/wash | [market.js](../../../V6_BO/public/nova/market.js) | 观察池 / 读取最新结果 |
| 封板前哨 / preseal | GET /api/preseal | edit | /#/opportunities/preseal | /m#/opportunities/preseal | [market.js](../../../V6_BO/public/nova/market.js) | 观察池 / 读取最新结果 |
| 短线速览 / shortline | GET /api/shortline | edit | /#/opportunities/shortline | /m#/opportunities/shortline | [market.js](../../../V6_BO/public/nova/market.js) | 观察池 / 读取最新结果 |
| 全部命中分页 / matches | GET /api/v6/matches | view | /#/opportunities/matches | /m#/opportunities/matches | [market.js](../../../V6_BO/public/nova/market.js) | 观察池 / 读取最新结果 |
| 指数雷达 / indices | GET /api/reference-indexes | view | /#/pulse/sectors | /m#/pulse/sectors | [market.js](../../../V6_BO/public/nova/market.js) | 读取指数证据 |
| 原策略比较统计 / strategyStats | GET /api/reference-strategy-stats | view | /#/lab/strategies | /m#/lab/strategies | [research-extensions.js](../../../V6_BO/public/nova/research-extensions.js) | 读取独立归属 |
| 搜索股票 / search | GET /api/search | view | /global command search | /mglobal command search | [app.js](../../../V6_BO/public/nova/app.js) | 搜索股票与功能 |
| 个股分析 / analyze | GET /api/analyze | view | /stock drawer / 诊断 | /mstock drawer / 诊断 | [market.js](../../../V6_BO/public/nova/market.js) | 读取分析 |
| 日/月/年历史K线及旧页 / kline | GET /api/kline | view | /stock drawer / 走势 | /mstock drawer / 走势 | [market.js](../../../V6_BO/public/nova/market.js) | 日 K / 月 K / 年 K / 加载更早的历史 |
| K线策略标记/指定日解释 / marks | GET /api/kline-marks | edit | /stock drawer / 当日标记 | /mstock drawer / 当日标记 | [market.js](../../../V6_BO/public/nova/market.js) | 读取原始标记 |
| 竞价复盘列表 / auctionLog | GET /api/auction-log | view | /#/pulse/auction-review | /m#/pulse/auction-review | [market.js](../../../V6_BO/public/nova/market.js) | 读取最近竞价流水 / 读取竞价复盘 |
| 竞价原分时与次日表现 / auctionReview | GET /api/auction-review | view | /#/pulse/auction-review | /m#/pulse/auction-review | [market.js](../../../V6_BO/public/nova/market.js) | 读取最近竞价流水 / 读取竞价复盘 |
| 策略仪表盘 / strategyDashboard | GET /api/strategy/dashboard | view | /#/lab/strategies | /m#/lab/strategies | [research-extensions.js](../../../V6_BO/public/nova/research-extensions.js) | 读取策略引擎 |
| 启动原历史回测 / backtestStart | POST /api/backtest | edit | /#/lab/backtest | /m#/lab/backtest | [research-extensions.js](../../../V6_BO/public/nova/research-extensions.js) | 启动历史评分检验 / 读取已保存结果 / 停止等待结果 |
| 读取回测结果 / backtestRead | GET /api/backtest/result | edit | /#/lab/backtest | /m#/lab/backtest | [research-extensions.js](../../../V6_BO/public/nova/research-extensions.js) | 启动历史评分检验 / 读取已保存结果 / 停止等待结果 |
| 读取持仓 / holdings.read | GET /api/holdings | edit | /#/assets/holdings | /m#/assets/holdings | [operations.js](../../../V6_BO/public/nova/operations.js) | 资产簿 |
| 新增持仓 / holdings.add | POST /api/holdings | edit | /#/assets/holdings | /m#/assets/holdings | [operations.js](../../../V6_BO/public/nova/operations.js) | 记录持仓 / 编辑 |
| 编辑持仓 / holdings.update | POST /api/holdings | edit | /#/assets/holdings | /m#/assets/holdings | [operations.js](../../../V6_BO/public/nova/operations.js) | 记录持仓 / 编辑 |
| 删除持仓 / holdings.remove | POST /api/holdings | edit | /#/assets/holdings | /m#/assets/holdings | [operations.js](../../../V6_BO/public/nova/operations.js) | 移除 / 移除所选 / 清空资产簿 / 暂停提醒 / 锁定仓位 |
| 批量删除持仓 / holdings.removeMany | POST /api/holdings | edit | /#/assets/holdings | /m#/assets/holdings | [operations.js](../../../V6_BO/public/nova/operations.js) | 移除 / 移除所选 / 清空资产簿 / 暂停提醒 / 锁定仓位 |
| 清空持仓 / holdings.clear | POST /api/holdings | edit | /#/assets/holdings | /m#/assets/holdings | [operations.js](../../../V6_BO/public/nova/operations.js) | 移除 / 移除所选 / 清空资产簿 / 暂停提醒 / 锁定仓位 |
| 持仓静默 / holdings.mute | POST /api/holdings | edit | /#/assets/holdings | /m#/assets/holdings | [operations.js](../../../V6_BO/public/nova/operations.js) | 移除 / 移除所选 / 清空资产簿 / 暂停提醒 / 锁定仓位 |
| 持仓锁定 / holdings.setlocked | POST /api/holdings | edit | /#/assets/holdings | /m#/assets/holdings | [operations.js](../../../V6_BO/public/nova/operations.js) | 移除 / 移除所选 / 清空资产簿 / 暂停提醒 / 锁定仓位 |
| 快捷锁仓 / holdings.lock | POST /api/holdings | edit | /#/assets/holdings | /m#/assets/holdings | [operations.js](../../../V6_BO/public/nova/operations.js) | 锁定一笔仓位 |
| 总资金 / holdings.capital | POST /api/holdings | edit | /#/assets/risk | /m#/assets/risk | [operations.js](../../../V6_BO/public/nova/operations.js) | 总资金 / 风险边界 / 立即巡检 |
| 风控参数 / holdings.cfg | POST /api/holdings | edit | /#/assets/risk | /m#/assets/risk | [operations.js](../../../V6_BO/public/nova/operations.js) | 总资金 / 风险边界 / 立即巡检 |
| 巡检并提醒 / holdings.check | POST /api/holdings | edit | /#/assets/risk | /m#/assets/risk | [operations.js](../../../V6_BO/public/nova/operations.js) | 总资金 / 风险边界 / 立即巡检 |
| 读取双模拟盘 / paper.read | GET /api/paper | edit | /#/assets/paper | /m#/assets/paper | [operations.js](../../../V6_BO/public/nova/operations.js) | 模拟跟踪 / 账户维护 |
| 暂停/继续 / paper.toggle | POST /api/paper | edit | /#/assets/paper | /m#/assets/paper | [operations.js](../../../V6_BO/public/nova/operations.js) | 模拟跟踪 / 账户维护 |
| 重置账户 / paper.reset | POST /api/paper | edit | /#/assets/paper | /m#/assets/paper | [operations.js](../../../V6_BO/public/nova/operations.js) | 模拟跟踪 / 账户维护 |
| 改本金并清空 / paper.setInitial | POST /api/paper | edit | /#/assets/paper | /m#/assets/paper | [operations.js](../../../V6_BO/public/nova/operations.js) | 模拟跟踪 / 账户维护 |
| 只改本金 / paper.setInitialKeep | POST /api/paper | edit | /#/assets/paper | /m#/assets/paper | [operations.js](../../../V6_BO/public/nova/operations.js) | 模拟跟踪 / 账户维护 |
| 修复持仓账实 / paper.repairPositions | POST /api/paper | edit | /#/assets/paper | /m#/assets/paper | [operations.js](../../../V6_BO/public/nova/operations.js) | 模拟跟踪 / 账户维护 |
| 归档虚假交易 / paper.archivePhantomTrades | POST /api/paper | edit | /#/assets/paper | /m#/assets/paper | [operations.js](../../../V6_BO/public/nova/operations.js) | 模拟跟踪 / 账户维护 |
| 读取权威账本 / authority.read | POST /api/research/order-account | edit | /#/assets/authority | /m#/assets/authority | [operations.js](../../../V6_BO/public/nova/operations.js) | 读取账户 / 读取拒单审计 / 风险配置 / 检查证据覆盖 |
| 审计账本 / authority.audit | POST /api/research/order-account | edit | /#/assets/authority | /m#/assets/authority | [operations.js](../../../V6_BO/public/nova/operations.js) | 读取账户 / 读取拒单审计 / 风险配置 / 检查证据覆盖 |
| 保存风控上限 / authority.configure | POST /api/research/order-account | edit | /#/assets/authority | /m#/assets/authority | [operations.js](../../../V6_BO/public/nova/operations.js) | 读取账户 / 读取拒单审计 / 风险配置 / 检查证据覆盖 |
| 导入权益结算 / authority.settle | POST /api/research/order-account | edit | /#/assets/authority | /m#/assets/authority | [operations.js](../../../V6_BO/public/nova/operations.js) | 权益结算凭据 |
| 预检风险证据 / authority.preview-risk-evidence-import | POST /api/research/order-account | edit | /#/assets/authority | /m#/assets/authority | [operations.js](../../../V6_BO/public/nova/operations.js) | 风险证据入库 |
| 提交已预检证据 / authority.import-risk-evidence-batch | POST /api/research/order-account | edit | /#/assets/authority | /m#/assets/authority | [operations.js](../../../V6_BO/public/nova/operations.js) | 风险证据入库 |
| 核对证据齐备 / authority.risk-evidence-status | POST /api/research/order-account | edit | /#/assets/authority | /m#/assets/authority | [operations.js](../../../V6_BO/public/nova/operations.js) | 读取账户 / 读取拒单审计 / 风险配置 / 检查证据覆盖 |
| 受信设备 / devices | GET /api/lock/devices | edit | /#/settings/devices | /m#/settings/devices | [operations.js](../../../V6_BO/public/nova/operations.js) | 设备 / 读取访问申请 |
| 在线设备 / online | GET /api/devices | edit | /#/settings/devices | /m#/settings/devices | [operations.js](../../../V6_BO/public/nova/operations.js) | 设备 / 读取访问申请 |
| 找回手机状态 / phone | GET /api/lock/phone | edit | /#/settings/security | /m#/settings/security | [operations.js](../../../V6_BO/public/nova/operations.js) | 找回手机 |
| 推送记录 / pushLog | GET /api/push-log | edit | /#/inbox/push | /m#/inbox/push | [operations.js](../../../V6_BO/public/nova/operations.js) | 投递追踪 |
| 读取源码 / source | GET /api/source | edit | /#/settings/source | /m#/settings/source | [operations.js](../../../V6_BO/public/nova/operations.js) | 受控源文件 / 下载源代码汇总 / 预览保存 |
| 完整源码 / sourceAll | GET /api/source-all | edit | /#/settings/source | /m#/settings/source | [operations.js](../../../V6_BO/public/nova/operations.js) | 受控源文件 / 下载源代码汇总 / 预览保存 |
| 发布请求 / releaseRequests | GET /api/release/requests | edit | /#/settings/release | /m#/settings/release | [operations.js](../../../V6_BO/public/nova/operations.js) | 发布收件箱 / 发布所选请求 / 更新所选处理阶段 |
| 清理旧设备 / devicePrune | POST /api/lock/devices | edit | /#/settings/devices | /m#/settings/devices | [operations.js](../../../V6_BO/public/nova/operations.js) | 设备 / 读取访问申请 |
| 读取待批准设备 / pendingList | POST /api/lock/pending-list | edit | /#/settings/devices | /m#/settings/devices | [operations.js](../../../V6_BO/public/nova/operations.js) | 设备 / 读取访问申请 |
| 批准/拒绝设备 / pendingApprove | POST /api/lock/pending-approve | edit | /#/settings/devices | /m#/settings/devices | [operations.js](../../../V6_BO/public/nova/operations.js) | 设备 / 读取访问申请 |
| 撤销设备 / revoke | POST /api/lock/revoke | edit | /#/settings/devices | /m#/settings/devices | [operations.js](../../../V6_BO/public/nova/operations.js) | 设备 / 读取访问申请 |
| 生成设备授权码 / authCode | POST /api/auth/code | edit | /#/settings/security | /m#/settings/security | [operations.js](../../../V6_BO/public/nova/operations.js) | 访问安全 / 生成一次性授权码 / 更换口令 / 绑定手机号 |
| 修改密码 / password | POST /api/lock/change | edit | /#/settings/security | /m#/settings/security | [operations.js](../../../V6_BO/public/nova/operations.js) | 访问安全 / 生成一次性授权码 / 更换口令 / 绑定手机号 |
| 设置观看密码 / viewPassword | POST /api/lock/change | edit | /#/settings/security | /m#/settings/security | [operations.js](../../../V6_BO/public/nova/operations.js) | 访问安全 / 生成一次性授权码 / 更换口令 / 绑定手机号 |
| 绑定找回手机 / bindPhone | POST /api/lock/bind-phone | edit | /#/settings/security | /m#/settings/security | [operations.js](../../../V6_BO/public/nova/operations.js) | 访问安全 / 生成一次性授权码 / 更换口令 / 绑定手机号 |
| 保存通道/策略配置 / config | POST /api/config | edit | /#/settings/preferences and #/settings/channels | /m#/settings/preferences and #/settings/channels | [operations.js](../../../V6_BO/public/nova/operations.js) | 自动化偏好 / 通知路由 |
| 测试推送 / testPush | POST /api/test-push | edit | /#/settings/channels | /m#/settings/channels | [operations.js](../../../V6_BO/public/nova/operations.js) | 发送通道自检 |
| 保存源码 / sourceSave | POST /api/source | edit | /#/settings/source | /m#/settings/source | [operations.js](../../../V6_BO/public/nova/operations.js) | 受控源文件 / 下载源代码汇总 / 预览保存 |
| 确认发布请求 / releasePublish | POST /api/release/publish | edit | /#/settings/release | /m#/settings/release | [operations.js](../../../V6_BO/public/nova/operations.js) | 发布收件箱 / 发布所选请求 / 更新所选处理阶段 |
| 复核发布请求 / releaseUpdate | POST /api/release/update | edit | /#/settings/release | /m#/settings/release | [operations.js](../../../V6_BO/public/nova/operations.js) | 发布收件箱 / 发布所选请求 / 更新所选处理阶段 |
| 身份状态 / authStatus | GET /api/lock/status | public | /authorization gate | /mauthorization gate | [app.js](../../../V6_BO/public/nova/app.js) | 访问口令 / 设备授权码 / 找回访问口令 |
| 密码登录 / unlock | POST /api/lock/unlock | public | /authorization gate | /mauthorization gate | [app.js](../../../V6_BO/public/nova/app.js) | 访问口令 / 设备授权码 / 找回访问口令 |
| 信任本设备 / trust | POST /api/lock/trust | public | /authorization gate | /mauthorization gate | [app.js](../../../V6_BO/public/nova/app.js) | 进入绯曜 |
| 首次配置 / setup | POST /api/lock/setup | public | /authorization gate | /mauthorization gate | [app.js](../../../V6_BO/public/nova/app.js) | 首次设置访问口令 |
| 授权码登录 / redeem | POST /api/auth/redeem | public | /authorization gate | /mauthorization gate | [app.js](../../../V6_BO/public/nova/app.js) | 访问口令 / 设备授权码 / 找回访问口令 |
| 等待批准 / pendingStatus | GET /api/lock/pending-status | public | /authorization gate | /mauthorization gate | [app.js](../../../V6_BO/public/nova/app.js) | 访问口令 / 设备授权码 / 找回访问口令 |
| 发送找回验证码 / forgot | POST /api/lock/forgot | public | /authorization gate | /mauthorization gate | [app.js](../../../V6_BO/public/nova/app.js) | 访问口令 / 设备授权码 / 找回访问口令 |
| 核对找回验证码 / verifyCode | POST /api/lock/verify-code | public | /authorization gate | /mauthorization gate | [app.js](../../../V6_BO/public/nova/app.js) | 访问口令 / 设备授权码 / 找回访问口令 |
| 重置密码 / resetPassword | POST /api/lock/reset-pwd | public | /authorization gate | /mauthorization gate | [app.js](../../../V6_BO/public/nova/app.js) | 访问口令 / 设备授权码 / 找回访问口令 |
| 研究档案分页/回放/导出 / workspaceRead | GET /api/research/workspace | edit | /#/lab/records | /m#/lab/records | [research-records.js](../../../V6_BO/public/nova/research-records.js) | 研究档案 / 读取 / 分页 / 导出 |
| 研究复核/偏好/模板/预测封存 / workspaceWrite | POST /api/research/workspace | edit | /#/lab/records | /m#/lab/records | [research-records.js](../../../V6_BO/public/nova/research-records.js) | 比较已存股票 / 研究偏好 / 筛选模板 / 预测输入与封存 |
| 采集同股历史 / capture | POST /api/research/observe-stock | edit | /#/lab/sources | /m#/lab/sources | [research.js](../../../V6_BO/public/nova/research.js) | 建立逐股证据包 |
| 读取同股历史 / captureRead | GET /api/research/stock-observations | edit | /#/lab/sources | /m#/lab/sources | [research.js](../../../V6_BO/public/nova/research.js) | 建立逐股证据包 |
| 采集队列状态 / captureStatus | GET /api/research/stock-observation-status | edit | /#/lab/sources | /m#/lab/sources | [research.js](../../../V6_BO/public/nova/research.js) | 建立逐股证据包 |
| 读取板块档案 / sectorSaved | GET /api/research/public-sectors | edit | /#/lab/sources | /m#/lab/sources | [research.js](../../../V6_BO/public/nova/research.js) | 行业与概念取证 |
| 采集板块 / sectorCapture | POST /api/research/public-sectors | edit | /#/lab/sources | /m#/lab/sources | [research.js](../../../V6_BO/public/nova/research.js) | 行业与概念取证 |
| 板块关联采集 / sectorRelations | POST /api/research/sector-capture-relations | edit | /#/lab/sources | /m#/lab/sources | [research-extensions.js](../../../V6_BO/public/nova/research-extensions.js) | 分析所选冻结板块 |
| 新闻证据 / newsEvidence | GET /api/research/news-evidence | edit | /#/lab/evidence | /m#/lab/evidence | [research.js](../../../V6_BO/public/nova/research.js) | 读取新闻与公告证据 |
| 个股研究记忆 / stockMemory | GET /api/research/stock-memory | edit | /#/lab/memory | /m#/lab/memory | [research.js](../../../V6_BO/public/nova/research.js) | 读取已归档记忆 / 读取公开上下文 |
| 读取公共上下文 / publicContext | POST /api/research/public-context | edit | /#/lab/memory | /m#/lab/memory | [research.js](../../../V6_BO/public/nova/research.js) | 读取已归档记忆 / 读取公开上下文 |
| 联动研究 / linkedIntelligence | POST /api/research/linked-intelligence | edit | /#/lab/memory | /m#/lab/memory | [research.js](../../../V6_BO/public/nova/research.js) | 分析联动证据 |
| 36规则目录 / strategy36Catalog | GET /api/research/strategy36 | edit | /#/lab/strategies | /m#/lab/strategies | [research.js](../../../V6_BO/public/nova/research.js) | 载入规则目录 / 采集并检验所选股票 |
| 36规则评估 / strategy36Evaluate | POST /api/research/strategy36 | edit | /#/lab/strategies | /m#/lab/strategies | [research.js](../../../V6_BO/public/nova/research.js) | 检验导入证据 |
| 36规则采集评估 / strategy36Observe | POST /api/research/strategy36/observe | edit | /#/lab/strategies | /m#/lab/strategies | [research.js](../../../V6_BO/public/nova/research.js) | 载入规则目录 / 采集并检验所选股票 |
| 风险研究中心 / riskCenter | GET /api/research/risk-center | edit | /#/lab/desk | /m#/lab/desk | [research-extensions.js](../../../V6_BO/public/nova/research-extensions.js) | 读取交叉风险证据 |
| 研究代理状态 / agentStatus | GET /api/research/agent-status | edit | /#/lab/strategies and #/lab/learning | /m#/lab/strategies and #/lab/learning | [research.js](../../../V6_BO/public/nova/research.js) | 读取代理状态 / 读取研究代理状态 |
| 因子计算 / publicFactors | POST /api/research/public-factors | edit | /#/lab/strategies | /m#/lab/strategies | [research.js](../../../V6_BO/public/nova/research.js) | 计算公开因子 |
| 最近自适应研究 / adaptiveLatest | GET /api/research/adaptive-latest | edit | /#/lab/strategies | /m#/lab/strategies | [research.js](../../../V6_BO/public/nova/research.js) | 读取最新归档 |
| 自适应研究 / adaptiveRun | POST /api/research/adaptive-market | edit | /#/lab/strategies | /m#/lab/strategies | [research.js](../../../V6_BO/public/nova/research.js) | 运行自适应研究 |
| 完整历史研究 / complete | POST /api/research/complete-run | edit | /#/lab/backtest | /m#/lab/backtest | [research.js](../../../V6_BO/public/nova/research.js) | 运行完整实验 |
| 历史研究账户 / historicalPaper | POST /api/research/paper-account | edit | /#/lab/backtest | /m#/lab/backtest | [research.js](../../../V6_BO/public/nova/research.js) | 研究模拟账本 |
| 学习状态 / learnRead | GET /api/learn-status | edit | /#/lab/learning | /m#/lab/learning | [research.js](../../../V6_BO/public/nova/research.js) | 读取学习进度 / 处理已到期证据 |
| 更新学习 / learnRun | POST /api/learn-status | edit | /#/lab/learning | /m#/lab/learning | [research.js](../../../V6_BO/public/nova/research.js) | 读取学习进度 / 处理已到期证据 |
| 研究运行条件 / runtimeRead | GET /api/research/learning-runtime | edit | /#/lab/learning | /m#/lab/learning | [research.js](../../../V6_BO/public/nova/research.js) | 检查当前运行条件 / 核对本地模型摘要 |
| 本地模型检查 / runtimeProbe | POST /api/research/learning-runtime | edit | /#/lab/learning | /m#/lab/learning | [research.js](../../../V6_BO/public/nova/research.js) | 检查当前运行条件 / 核对本地模型摘要 |
| 研究容量 / capabilities | GET /api/research/capabilities | edit | /#/lab/backtest | /m#/lab/backtest | [research.js](../../../V6_BO/public/nova/research.js) | 读取数据能力 |
| 导入历史扫描 / scan | POST /api/research/scan | edit | /#/lab/backtest | /m#/lab/backtest | [research.js](../../../V6_BO/public/nova/research.js) | 仅扫描形态与条件 / 仅重建研究账本 |
| 导入历史账本 / ledger | POST /api/research/ledger | edit | /#/lab/backtest | /m#/lab/backtest | [research.js](../../../V6_BO/public/nova/research.js) | 仅扫描形态与条件 / 仅重建研究账本 |
| 内存扫描 / cacheScan | POST /api/research/cache-scan | edit | /#/lab/backtest | /m#/lab/backtest | [research.js](../../../V6_BO/public/nova/research.js) | 内存形态扫描 / 内存账本实验 / 磁盘形态扫描 / 磁盘账本实验 |
| 内存回测 / cacheLedger | POST /api/research/cache-ledger | edit | /#/lab/backtest | /m#/lab/backtest | [research.js](../../../V6_BO/public/nova/research.js) | 内存形态扫描 / 内存账本实验 / 磁盘形态扫描 / 磁盘账本实验 |
| 保存K线缓存 / diskSave | POST /api/research/disk-save | edit | /#/lab/backtest | /m#/lab/backtest | [research.js](../../../V6_BO/public/nova/research.js) | 保存指定历史到磁盘 / 明确更新历史K线 |
| 磁盘扫描 / diskScan | POST /api/research/disk-scan | edit | /#/lab/backtest | /m#/lab/backtest | [research.js](../../../V6_BO/public/nova/research.js) | 内存形态扫描 / 内存账本实验 / 磁盘形态扫描 / 磁盘账本实验 |
| 磁盘回测 / diskLedger | POST /api/research/disk-ledger | edit | /#/lab/backtest | /m#/lab/backtest | [research.js](../../../V6_BO/public/nova/research.js) | 内存形态扫描 / 内存账本实验 / 磁盘形态扫描 / 磁盘账本实验 |
| 刷新历史 / historyRefresh | POST /api/research/history-refresh | edit | /#/lab/backtest | /m#/lab/backtest | [research.js](../../../V6_BO/public/nova/research.js) | 保存指定历史到磁盘 / 明确更新历史K线 |
| 导入市场环境 / observedRegime | POST /api/research/observed-regime | edit | /#/lab/desk | /m#/lab/desk | [research.js](../../../V6_BO/public/nova/research.js) | 验证市场观测 |
| 市场宽度 / breadth | POST /api/research/eastmoney-breadth | edit | /#/lab/desk | /m#/lab/desk | [research.js](../../../V6_BO/public/nova/research.js) | 读取市场宽度 / 只看公开市场交集 / 运行决策链 |
| 市场与候选交集 / liveMarket | POST /api/research/live-market | edit | /#/lab/desk | /m#/lab/desk | [research.js](../../../V6_BO/public/nova/research.js) | 读取市场宽度 / 只看公开市场交集 / 运行决策链 |
| 研究主链 / decisionPipeline | POST /api/research/decision-pipeline | edit | /#/lab/desk | /m#/lab/desk | [research.js](../../../V6_BO/public/nova/research.js) | 读取市场宽度 / 只看公开市场交集 / 运行决策链 |
| 四体系对照 / ruleComparison | POST /api/research/rule-comparison | edit | /#/lab/strategies | /m#/lab/strategies | [research.js](../../../V6_BO/public/nova/research.js) | 对照四套规则 |
| 原生四体系逐日研究 / nativeDaily | POST /api/reference-strategy-research | edit | /#/lab/backtest | /m#/lab/backtest | [research.js](../../../V6_BO/public/nova/research.js) | 原策略历史对照 |
| 表格导入 / workbook | POST /api/research/import-workbook | edit | /#/lab/sources | /m#/lab/sources | [workbook-view.js](../../../V6_BO/public/nova/workbook-view.js) | 股票清单入口 / 预览清单 |
