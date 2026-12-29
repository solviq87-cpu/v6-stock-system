## 2026-12-29 · #1151 后续候选 · #168 盘中验证

以 `554b66550` 为起点，沿 `integration/fayo-1151-intraday-20261229` 接续。[当日核验和复核入口](docs/validation/fayo-1151-evidence/market/intraday-1229/README.md)区分交易所原件、自然时钟、受控行情和安装副本。未改 #1151 原分支、dev、main 或已签收范围。原 35 项停止及 39 项暂缓或自然积累均不重开。沿用原开盘日期、防重和授权约束。本轮恢复时开盘窗口已过，不能回填开盘实收。

- **MD02、MD13、MD23、MD36**。当日沪深北 22 份名册原件逐份核对，5,584 只证券身份相符。由原接收时点决定可见范围，不能替代行情。合规即时源仍缺许可或可用回包。重点股回调和全市场回调分别显示，拒绝将回调计划、估算、旧价与空白当成实收。总市值 50 至 300 亿元只作偏好，流通口径及原风险条件独立。
- **C03、POOL01、POOL10、ACT15、EV05**。选股证据与逐股价格分开。主状态缺失时只接受当前有效所有者的摘要。缺报价、明确撤回、原期限缩短、跨时段及权限失效均检查退回状态。手工及自动模拟成交复用逐层量价校验，不改旧账本。
- **发布兼容性**。保留原 Windows 主机安装器、本人配对、私有 HTTPS、Guardian、备份、只读副本和回滚路径。只改已授权页面读取及数据判断，未改网关、发布流程、部署授权或生产凭据。原 37 项兼容性核验通过，原断言与新版严格指纹分别核对。新后台完成两次隔离恢复、拒绝覆盖、失效身份拒绝及零实发核查。隔离回滚只切换程序到已核版本并保留本人目录、历史及新增账本，随后核验源版本、原设备授权与最新记录。本轮未执行生产回滚或部署。

实际交付以打包提交、工作流、独立复算的 SHA256 和同一安装副本回执为准。外部实盘、本人 Windows 可见首启、真实手机远程和本人身份另需现场证据。禁止从旧版本的全量通过记录推算新版本结果。


## 2026-12-28 · #1151 原号交接

### #168 · Windows 安装候选

[同版回归修复及复跑命令](docs/validation/fayo-1151-evidence/ci/dual-version/validation-718081480.json)保留 f38878312 的原生安装、卸载及浏览器通过记录，同时保留后台 20,015/20,018 的三项失败。718081480 按来源隔离无时钟旧模拟记录，历史残缺仅核对当时可用的筛选样本，不生成账本收益。排名页测试共用上海时钟并增加次日零时拒绝用例。固定五模型依赖后扩验 73/73，含原 44 项、这三项和安装恢复的联验 561/561，有重叠不累加。最终安装包和全量结果按最新提交重新核对。

[本次打包输入和本地复核](docs/validation/fayo-1151-evidence/ci/dual-version/validation-00c33472d.json)保留 caed97e70 的原生安装编译失败。开始菜单目录现在由安装器静态识别，动态文件名与冲突检测共用，保留运行目录隔离、原用户权限和卸载路径保护。同步 f59c2de2 的十个前端文件后，另删除后台副本中同一未引用定义，20 个共享模型投影逐字一致。固定输入 488 项通过。原生安装、首启探测、卸载和后台全量结果必须按实际包的完整提交号查看 #1151 工作流。回退只换程序，保留本人目录与账本。

接续范围以 #168 北京时间 22:05 裁定及后续本人指令为准。保留原号和历史数据。前置采集参数、授权、防重和版本限制不变。暂停期间未安排自动采集。未签收项不抵扣，不将隔离验证推作真实盘中、本人设备或正式投放结果。

### #168 · 日线凭据、复盘和同条件比较

[原件、失败与复验](docs/validation/fayo-1151-evidence/ci/dual-version/validation-8685097ee.json)记录 a628854fb 后台 19,963/19,969。8685097ee 将后台嵌套凭据验证与浏览器共用量价代码分开，异常日线不进账本。保留迟到窗口诊断及原模型写入前两项检查。原失败相关扩验 65/65，单项组合 115/115。两次 326/327 分别发现旧复盘文件与工作台直接入口的版本绑定问题，补上原字节回放并前移到共同入口后 327/327。未改旧原件。

51.a–c 按同日、同股、同费用条件复算，54 个登记项中历史批次 11 个可对照，另一次 24 股验证中仅 3 个。未形成全篮子共同比较日，保留未知和不可比项。SYS42 同股多策略与撤权页面已复核，原发布矛盾另修。日线 390 宽页面首次 2.5 秒超时，原脚本单跑 12 个视图通过，保留首轮失败。旧包 07045a397 在 195 分钟隔离测试中有 8/144 次突发读取返回 503。后续版本需按同标准重验。

### #168 · 采集与核心回归

[同源分版复验](docs/validation/fayo-1151-evidence/ci/dual-version/validation-23efd0128.json)保留 aceb776df 的 7 个后台失败。补全隔离脚本所需上下文和私有目录复制后，两种权限设置各通过 92/92，仍拒绝过宽权限。23efd0128 对应冻结组通过 327/327。def91171c 目标组 323/323、历史组 1018/1018，隔离浏览器复核日池、跨日命中、撤权及归因。各组不累加。补充旧用例 15 项、研究比较协议原件校验、同版 Windows 和完整远端结果仍待核。开盘采集沿用指定日期与原门禁，未实发。

### #168 · 开盘前候选复验

[分版本原号核验摘要](docs/validation/fayo-1151-evidence/ci/dual-version/validation-5318ecdac.json)保留 5a2b9085f 的两个远端失败及 6f2c8d56f 的两处入口断言失败。已修正离线样式登记、浅色文字对比度并恢复原规则入口位置。5318ecdac 代码对应 edfae579e 冻结回归 327/327，业务复查 213/213，隔离浏览器 6 种宽度共 9 场景完成。原适配器最后一次读取后的时限检查仍有 5 处误放，旧生产记录重读、补充旧用例及远端整版复验继续在原编号处理。保持静默，禁止据此启用实发。

### #1151 · 12 月 29 日开盘准备与跨日原档

沿用 #168 的 MD14、MD15、FD182、FD191、FD200、FD209、FD229、R17。已核对并接入 [b4de0533 原交接](docs/validation/fayo-data-source-and-handoff-20261228.txt)、[原补丁](docs/validation/fayo-handoff-20261228.patch)和[原摘要](docs/validation/fayo-handoff-20261228.patch.sha256)。四个采集及测试文件的基线与 74d0eb913 逐字节一致，原部署说明只增一行。后续修正将上海时钟、名册预检余量和采集参数绑定至同一目标日。原始交易所名册仍按实际接收日核对。开盘字段须匹配当次原始回包、证券、市场、源端时间、接收时间及量价。

[盘前核对](docs/validation/fayo-1151-evidence/market/calendar/20261229-preflight.json)保留沪深两份公告的网址、接收时刻和摘要。365 天逐日相符，12 月 29 日为计划开市日。实际开市仍须核查临时公告和现场时钟。上海时间 08:40 首查、09:02 复核，沿用同一私有目录、原锁、版本、失败重试和防重规则。实采入口为 `python3 -IB V6_BO/scripts/capture-opening-1228.py "$PRIVATE_WORK" --live --day 2026-12-29`，其中 `PRIVATE_WORK` 为仓库外本人独占的绝对路径。执行前先查已有任务、目标日、干净候选 SHA 和免费来源权限。缺许可时仅允许既有合法名册预检，保留拒绝记录，不得另开临时行情源补数。去掉 `--live` 仍可能触发预检请求。

本次目录中腾讯、东方财富和新浪均待授权，BaoStock 仅限已有许可的私有研究。AllTick 免费档最多 5 只待验证，仅可作为局部补充。EasyTick 未取得可用回包。TickDB、DataBull、Futu、MiniQMT 等缺真实回包或合规零费用方案。未注册、付费或启用新源，未证明 22 只重点股或全市场时效。上海时间 09:14 截止盘前预检，09:15 至 09:25 仅保留竞价参考，09:25 至 09:30 核对开盘字段，09:30 至 09:45 沿用原连续盘核验。不能将归档重放当作当天实收。

[上一版远端主回归](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/52303485162)在 `74d0eb913` 通过 19813 项，无跳过。其余四个工作流也通过，[安装验收边界](docs/validation/fayo-1151-evidence/desktop/windows-74d0eb913.json)单列静默安装与可见首启。新一轮[19 个路径的核对记录](docs/validation/fayo-1151-evidence/ci/dual-version/review-31d5adaf8.json)和[复核结果](docs/validation/fayo-1151-evidence/ci/dual-version/validation-31d5adaf8.json)包含 #168 的短线、封板、异动、候选回执、跨日原档、学习原始输入和离线恢复。原 21 个旧联调失败在 74d0eb913 也可逐项复现，保留反例继续裁定。只核对已封存的来源，未认证全市场、实发、现场设备或生产运行。本轮记录不变更签收数，不合并、不部署。

### #1151 · 2026-12-28 · 跨版本复盘、盘中证据与模拟入账

[上轮后台](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/52298403581)在 `21a09a420` 通过 19756/19763 项。[浏览器](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/52298403364)的空档样本缺少原回包字段。改用原读取器后，360 和 1440 宽均通过。原静态私密门禁、执行前报价核验和缺失证据拒绝保持有效。

[同版核验与复跑命令](docs/validation/fayo-1151-evidence/ci/dual-version/validation-bf4e25982.json)记录 311/311 项，含最初 44 项及上轮失败 7 项。四处 DTL 变更逐级绑定历史文件、原审计及现行摘要。两版复盘对同 135 笔模拟买入的五档计数保持一致。候选和成交取更早的时限，原账可读。原生实验保留独立命中，未获正式入选资格。

仅交换 29、200、500 亿总市值，模型与回测对照保留三股及 260 条训练行。独立价值因子沿用原横截面。#168 仍为 1033/1229，余 196 项。真实设备、自然行情、授权和到期观察继续按原号记录。只在候选分支核验，未合并或部署。

### #1151 · 2026-12-28 · 行情时点、模拟盘与离线首启

[上轮后台](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/52292364733)在 `a69f946c5` 通过 19697/19699 项，另有五个浏览器脚本超时。原 44 项未复发。候选 `6aba48389` 已修正同刻原生涨速、离线首启缺少的模块、回放记录身份与原书签读取，并对学习、收盘、预选、六条件和模拟成交复核最早到期及撤回。原浏览器断言保留。

[同版检查与复跑入口](docs/validation/fayo-1151-evidence/ci/dual-version/validation-6aba48389.json)包含 304 项原回归与专项、5 个浏览器脚本、9 组隔离反例及正对照，均已通过。原始证券风险字段投影的补充反例另行跟踪。原 FROZEN 历史版本未改。[11 条变更](docs/validation/fayo-1151-evidence/ci/dual-version/review-6aba48389.json)逐项复核后固定新版清单。双设备加密恢复均核对归档末端并拒绝覆盖。

#168 整改推进至 1033/1229，余 196 项。登记的 REPORT01、REPORT04、REPORT11 限原验收范围。真实行情、实际私密送达、本人设备及自然前向期仍按原条件核验。未改部署、账号与权限。回退时先停止写入并另存私有数据，再用已核验的兼容宿主切回，保留原记录和备份。

### #1151 · 2026-12-28 · 原回归与恢复

[远端原结果](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/52286622539) 在 `80cf99bae` 通过 19643/19652，零跳过。原 44 项均未再失败。新增九处失败涉及模拟账户磁盘诊断、离线变异基线、跨年研究时钟及通知归档读取。逐一核查[三处候选摘要变化](docs/validation/fayo-1151-evidence/ci/dual-version/review-cf36dde22.json)后冻结，历史 456 文件和信号源断言保留。原 33 文件和独立版本检查 269/269。信号源及服务端摘要未变。

`c5ff20920` 仅将研究周期内部时钟用于独立回放，正常状态仍拒绝未来检查。模拟账的写失败与恢复不明分开，重开后同笔不重入。归档保留原索引、分段及容量限制，同锁核验后只允许原预留结果优先写回。争用失败由 24/32 降至 0/32，48 组对照通过。扩展 71 文件 704/704，零跳过，覆盖上述九项。[受测版本、原题名与复跑清单](docs/validation/fayo-1151-evidence/ci/dual-version/validation-c5ff20920.json)不累计重叠测试。长稳重复本地拒绝、供应原始财报可知时间及下一轮远端全量仍待核验。

保留原安装入口、鉴权、私有配置、恢复、停写和回滚流程。新旧程序共用原有文件格式。回退时先停写并保留账户、设置、通知原档及独立备份，沿用原版本核验恢复入口，按当前账户修订和审计链复核，恢复结果不明时不得重复提交。未合并、未部署、未发送通知、未修改正式权重，未以回放抵扣实际观察。

### #1151 · 2026-12-28 · 总市值与 C 线接续

在 `88851b2f` 上逐份校验、试应用和反向还原 [C 线 12 份补丁](https://github.com/solviq87-cpu/v6-stock-system/blob/89a0599174bc075fac0abb747192845d141dce11/docs/validation/fayo-c/delivery/patches.sha256)，`a067bf95` 只接入 14 个运行文件。冷却观察、留出消耗、试验归档、影子候选、成本复算与时间边界沿用原入口。隔离对照为 [627/634 与 704/711](docs/validation/fayo-1151-evidence/ci/6b2adaff/c-line-comparison.json)，新增 77 项通过，原 7 项失败仍在，另有回环 HTTP 6/6。未更改正式权重或晋级策略。

`6b2adaff` 保留原流通市值门槛和绝对风险控制。沪深主板总市值 50–300 亿元仅作偏好，废止按总市值划主池和备选的旧约束。WorkBuddy 原先因市值排名漏掉 3 个合格样本中的 1 个，现四种策略在 29、200、500 亿元互换、超大市值及排名不足时均保持入选、评分和排序。选股有效期、焦点和新闻池测试 20+52+66 通过。测试样本仅用于验证规则。

`6b2adaff` 的 Node 22.23.4 空目录加密恢复已用临时身份和仅回环网络验证。[两台模拟所有者设备](docs/validation/fayo-1151-evidence/ci/6b2adaff/devices.json)只恢复本人角色，退役凭据读取三项私有数据均拒绝。[未送达日志](docs/validation/fayo-1151-evidence/ci/6b2adaff/notifications.json)重复导入新增 0，390 与 1440 两个视口均匹配。没有实发、本人真机或生产变更。旧恢复脚本由服务端禁止访问（404），保留其原字节。回退时按后进先出反向撤销候选变动，不回写运行数据。

FN096、STR06/08 的[原实验双端复跑](docs/validation/fayo-1151-evidence/fields/complete_risk.py)从 17 处差异降至 0。候选 `4ead38dc` 核对模拟账、独立策略与成本窗口的风险、费率和容量。删掉原政策返回 400，按原政策可追加。专项 289/291，剩下两项仍要求旧 456 文件。MD14/15 备用补页核对同批请求、实收、时效及发布，来源独立性和自然缺页另验。

`04228787` 保留了[旧模拟账户反例](docs/validation/fayo-1151-evidence/fields/complete_legacy.py)的原账。4 份历史冲突读写返回 409，第 5 份正常续写，备份一致。恢复和账户相关测试 58/58。[双端分批限价与重启复读](docs/validation/fayo-1151-evidence/fields/ab_accounts.py)只验证隔离模拟。保留明细于本地。C23 原 109 日变化及 MD10 锁定恢复可用[脚本](docs/validation/fayo-1151-evidence/direct/c09508e9/verify.py)复算。MD02 排除冲突成交量造成的虚假涨跌，未增加行情调用。

FN011、C20 在上海日期切换后拒绝复用前一天归因，保留冲突原文，未登记为有效观察。日历、冻结、复盘及接口回归 112/112。新闻池 390 和 1440 两端均验证了总市值 29、200、500、2500 亿对照，独立指数权重、利空剔除、撤回和过期仍生效。

UI03 [原反例](docs/validation/fayo-1151-evidence/fields/evidence/layout-switch-c09508e9.json)在 `30d27699` 的[双端回放](docs/validation/fayo-1151-evidence/fields/evidence/layout-switch-30d27699.json)中消除，17 个状态均未溢出，手机布局 10 次均可见六个导航。MD13/23 在同笔原始报价上分别核对成交量、金额与换手率，冲突标识随翻页保留。真实盘中覆盖仍待核。

SYS43、REPORT11 的 `fe5316b2` 在桌面复制前交叉核对源码版本、后台文件清单与各项摘要，首启和再次打开时核对运行实例、首页与登录页。既有服务可按原管理器停止，原账户保留。离线 Windows 相关 Node 测试 126/126。本人 Windows 可见首启和手机私网尚未验收，不自动更新、授权或联网。回退时恢复同版控制器和程序，保留原 WSL 私有目录及备份。

已修复升级入口的 Ubuntu 选择、私有 Node 下 npm 调用和首页误判。新版本校验首页及登录页的原始字节。同花顺的收盘日 K 备用入口独立核对 history 授权，快照和竞价仍只供观察。见[私有配置与恢复](docs/validation/hithink-candidate-1228.md)及[按号实测](docs/validation/fayo-1151-evidence/index.json)。本批未开启采集或更新本人主机。

桌面副本退出后若私密验证不可用，只在本机回环登录页展开原一次性恢复入口。新闻末端写失败时可从同机投影补写，导入不替换本机待补信息。整库及两个本机记录都丢失时须用独立备份。工程和主机打包过滤凭据、持仓及新闻恢复文件。见[原编号回归和故障对照](docs/validation/fayo-1151-evidence/index.json)。

收盘复核已区分名册、报价和已完成的扫描。全市场原十分钟条件单独核对，重点股刷新按十秒上限，需实时确认的重点股及信号才核逐股十五秒源龄。新闻本机末端记录在 durable/news-journal-tip.json，随原始追加日志、news.json 和私有备份成套保留，不用新空档替代旧档。见[复核证据及双损边界](docs/validation/fayo-1151-evidence/index.json)。

暂停本地行情展示后仍核验本人会话。账户及计划风险提醒沿用原私密通道，处理期间变更身份、绑定或撤权将阻止旧事件投递。板块异动在使用冷却和学习记录前核对当时已知的名册及名称。见[原编号证据](docs/validation/fayo-1151-evidence/index.json)。

板块只复用同轮已核的公开策略观察，余股按需补缺，拒绝旧批次迟到信号。系统精选的原记录与重点观察、基础报价分栏显示，原始入选价缺失保留未知。见[调度和双端复核](docs/validation/fayo-1151-evidence/index.json)。

发布外壳变更后使用现有 sw-cache-version 生成器同步缓存名。SYS04 在原选股、精选、竞价与盘中强势筛选保留当批可知的已核名册 ST 或退市风险，不覆盖原行情。见[更新及身份核验](docs/validation/fayo-1151-evidence/index.json)。

持仓与原消息判断按首次可知时间读取当前版本。撤回、补充和档案异常会更新相关持仓提示，保留独立价格风险，不会重取或延长报价。交付前再核对原理由。隔离升级回退及消息证据见[索引](docs/validation/fayo-1151-evidence/index.json)。

MD30 的盘中竞价共振初筛随原回执返回有效期限。单池及汇总分别撤下到期来源，其他有效池不受影响。未修改竞价原档、采集数量和实时确认。见[分层时钟回执](docs/validation/fayo-1151-evidence/index.json)。

SYS22 在原 2b9e069e 主机包复现首次开户落盘后被中止，临时硬链接阻止下次升级冷备。d7116c1b 仅在持有原锁时提前清理本次新建的暂存名，正式锁和账户权限不变。原备份仍拒绝多链接。存量遇到同类拒绝，先停止更新并离线保全原卷，不能按文件名、链接数或 inode 自动删文件。仅有独立创建记录才能由本人核对。参见 [中断与原备份检查](docs/validation/fayo-1151-evidence/host-resilience/evidence/summary.jsonl) 和 [离线复原](docs/validation/fayo-1151-evidence/host-resilience/offline/receipt/summary.json)。可按原升级器退回已核验的前一版本，保留原卷和锁，先核实可登录且已撤销设备仍被拒绝。新建账户不得用空卷回退。

C03 重点股可在指数缺失时独立显示，其报价与选股依据、10 分钟基础价分别保留。到期价标为历史，撤回后不退回旧价。认证读取不触发报价采集。参见[分层实测](docs/validation/fayo-1151-evidence/focus-trace/views.json)，双宽度时钟试验不计为现场行情。

C05 在无行情时可以从经核验的当日交易所名册查找证券，价格和涨跌维持未知。未增加外部取数、写入或登录权限。[原接口前后对照](docs/validation/fayo-1151-evidence/search/after1400/routes.json) 可与同目录上层的 before1400 复核。

重点回执到达后，持仓不再沿用上一轮估值；遇撤回或争议先显示待核对，恢复后看新报价。基础扫描仍为 10 分钟，重点实收按 10 秒上限，15 秒仅限实时确认。[逐号索引](docs/validation/fayo-1151-evidence/index.json) 含 C08、C09 与 CI 端口冲突修复。未改变固定安装端口、账户验证或生产状态。

模拟盘自动成交改用原报价及按分取整的涨跌停价，撤回或矛盾回包不得回退旧价。期限异常的历史委托保留回读与撤单，已成交记录不重写。见 [C10、SYS29 复测](docs/validation/fayo-1151-evidence/paper/main-combined.tap.gz)，仅用于隔离账户。

模拟盘修复 c79d26c5 在写入前拒绝停牌、撤回及矛盾的报价和股数，不修改历史账本。见 [逐号索引 C10](docs/validation/fayo-1151-evidence/index.json)。[三所名册](docs/validation/fayo-1151-evidence/market/reader1329.json) 13:29 核齐 5584 只，不代表已取到全量行情。线上未切换。

复盘恢复时，撤回、不完整或身份不符的指数不再给出相对收益，保留个股变化和原始历史。见 [REVIEW09 读端对照](docs/validation/fayo-1151-evidence/benchmark/consumer-controls.json)，修复 bae248e6 未部署。

在 262e694c 基线上核得干净候选缺少本地 TypeScript，更新预检会中断。新版外层 safe-updater.js 在独立候选目录按锁文件安装校验依赖，不执行安装脚本。切换前重读原安装身份、健康与运行状态，依赖失败或版本改变时保留当前服务。只更新应用目录不会替换旧外层控制程序。需要撤回时停用检查器，按原审批流程恢复上一版完整控制程序及匹配的程序包，保留账户与数据。未切换用户机器。

首启用安装包内原脚本核验。助手详情改为按需读取，私密飞书仍需主实例，副本无行情时不判零命中。同花顺只作非实时观察，主源基础报价在 10 分钟内仍有效时不因超过即时源龄重复补查。历史日线按截止日展示，复盘期限、基准及截止时点冲突已隔离。见 [首启与撤销回执](docs/validation/fayo-1151-evidence/desktop/auth6/owner.json)，属隔离服务双浏览器，未替代 Windows 与手机实机。

用 [逐号证据索引](docs/validation/fayo-1151-evidence/index.json) 查看验证对象、原条件、回执和缺口。[#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168) 是唯一正式台账。全市场 10 分钟采集及扫描与重点股 10 秒间隔独立核验。15 秒源龄仅核原即时用途。没有变更供应商授权、正式策略或生产环境。

## 2026-12-28 · #1151 同花顺候选观察及 Windows 凭据隔离

继承 77a4b966 和 78ccef34。仅在原行情调度、原 ths 请求治理与仅所有者可读的 GET /api/system/readiness 下接入候选。未开启采集，未修改策略、行情正式准入或生产配置。对照说明见 [授权与回退](docs/validation/hithink-candidate-1228.md)。发布前须在同一候选核实完整 CI、授权和设备。没有实时报价证明时不得把诊断结果当入选依据。

## 2026-12-28 · 盘中只读核验与缺数提示（隔离待集成）
基线 77a4b9669b818938aa6a99498c95d13647137a58。北交所名册范围校验失败时保留原有拒收，日志仅增加固定错误名。量化未收到任何行且未完成评估时，展示接收与评估数量，保留未知命中、原鉴权及策略条件。同步原缓存生成器输出。未接触生产、无通知。
离线复核运行 python3 -m unittest discover -s V6_BO/tests -p test_capture_opening_1228.py。在 V6_BO 运行 node --test tests/quant-scan-coverage-http.test.js tests/quant-picks-eod-freeze.test.js tests/sw-cache-version.test.js。隔离工作台仅启用回环，核对新建所有者原始量化 GET/POST 在无行情时 count=null、zeroHitsVerified=false，1440 与 390 宽度均显示未收到行情。没有实时报价、真机或生产数据库验收结论。该变更不修改数据文件或权限。回退时只在干净的隔离副本逆向应用本次差异并核对基线树，保留原业务记录和全部私有凭据。

## 2026-12-28 · 8f12e034 后续修复

沿用原认证卷、备份与发布流程。收盘缓存使用 settings-paths 的通用写入器，认证仍经 openAccessStore 锁和两次校验。候选以原 sw-cache-version 生成器核对离线外壳，不能缓存私有响应。竞价及名册不再因连续盘缺少 Playwright 而提前退出，仍逐源核许可。连续盘必须在采集环境另行证实浏览器依赖及启动成功。

核验命令为在仓库根目录执行 node scripts/ci/release-compatibility.cjs，并在 V6_BO 下执行 node --test tests/close-cache-recovery.test.js tests/decision-sector-context.test.mjs tests/sw-cache-version.test.js tests/access-settings-authority.test.js tests/owner-recovery.test.js。回退时先停写并按下节完整备份核对，可隔离恢复至 8f12e034 及对应外壳，保留新撤销记录、资金流水和原档。禁止以恢复旧认证或清空数据代替回滚。

## 2026-12-28 · #1151 合入 #1152 后的隔离验证与回退

本次候选沿用 b661848bd 以前的版本、本人权限、备份、升级和恢复入口。按 093d20505 的十个提交顺序继承，未合入 dev/main，未改在用实例、通知、权重、原断言或历史摘要。新改动覆盖认证写入、模拟盘累计成交、竞价原档校验、学习复算和 C38 定位。没有新增第三方运行依赖。

- 续接 9267d425b 的修复沿用原依赖。直接启动服务也须具备 flock，首个写者在同卷临时标记上取得排他锁后独占链接正式标记。锁工具缺失时先修复环境再重试。旧认证标记缺少对应配置须从受控备份核对，严禁删除标记重新注册。
- 旧模拟账本续成交依据原笔委托数量复核。如缺原事务或原单数量冲突则拒绝追加，保留原件供对账。重放已经入账的相同事件不重复扣款。竞价拒收有矛盾的源端、接收和可知时点，缺证不得用外层抓取时间补足。
- 在隔离副本中用 Node 22 运行 `cd V6_BO && node --test tests/access-settings-authority.test.js tests/owner-recovery.test.js tests/paper-publication-integrity.test.js tests/capture-opening-1228.test.js`。核对拒绝旧授权、缺锁无标记、历史部分成交续写和竞价时间倒置。另核当前完整 CI、WB129、桌面可见首启及盘中原件。
- 开盘采集器 `V6_BO/scripts/capture-opening-1228.py` 保留 `2026-12-28` 默认目标，可用 `--day YYYY-MM-DD` 明确指定档案日。日期格式有效不代表该日是交易日；任何 `--live` 运行前先核对交易所正式日历及 `V6_BO/config/data-source-catalog.json` 中的免费来源授权。实采只能是当前上海日期且限既有早盘时段；即使不带 `--live`，脚本也可能执行有界名册/报价预检网络请求，不可当作纯离线 dry-run。目标日期测试不构成下一交易日实盘采集证据。
- 本人登录、设备及找回共用持久化写入器。Linux/WSL 仍需可用的 util-linux flock、受保护私有卷和同卷硬链接。保存前及替换前比对原卷、原 guard 与已加载的本人记录，拒绝用旧授权覆盖后续撤销。收到冲突先停旧写者，核对现存记录，以当前有效身份重新加载，禁止清锁、重建账户或恢复旧访客。
- 停机并确认无并行写者后，原样备份应用目录、配置、认证及配套 .guard、凭据、账户与订单、事件和恢复日志，保留权限、原始校验清单及两个版本的安装工件。验证副本可在隔离目录恢复，再进行升级。核清异常 .lock、临时文件和未完成事务。账户累计成交必须与原单、持仓批次、冻结资金及事件号一致，旧账不补造缺失数量。
- 失败先走原升级事务回退。人工恢复仅在隔离副本核对 b661848bd 的工件及匹配备份，停止新写者并保留升级后的全部记录。不得覆盖新增交易或撤销记录。若有差量，先逐笔对账、保护最新授权，不能安全复用时维持停写。验证本人登录、旧设备拒绝、恢复凭据防重放、资产和历史连续性后才可继续。代码回退不会自动使旧版符合发布要求。

隔离阶段在 Node 22.23.4 复现过同一订单二次扣款、找回覆盖后续撤销及竞价错股。模拟盘关联 441 项、竞价关联 177 项通过，两个集合分别计数。本人恢复写入的最后差量须以同一提交复核。原双恢复仅证明 093d20505，不能替代新回执。远端 CI、真机可见首启和真实行情仍分别验收。无生产授权。

## 2026-12-27 · #1151 独立整改分支

基线 b661848bd，代码 976f8dca1。未部署，线上状态未另核。沿用 WorkBuddy 既有发布、身份、备份、恢复、签名及回退流程。本批涉及 HTTP 异常日志、模拟盘存储和查询、公告、资金与限频、展示快照、日期校验、战法共用与研究版风险投影及 CI。313800da 隔离专项 558/558，976f8dca1 发布兼容性 37/37、战法 168/168、多窗口 24/24。冻结差异、研究接口及学习历史超时仍阻止发布。离线订单切换或回退前停旧写者，核验同卷硬链接和已有 util-linux flock，原 .lock 及异常暂存须保留核实。先校验备份、账户、意图和事件，再逆序撤销补丁，重启重读后核对账务。详见[完整差量与恢复边界](docs/validation/fayo-1151-debt.md)。

## 2026-12-27 · #1151 恢复入口与私有设置隔离

仅修复运行入口直接读取设置卷选择的隔离问题，共用原设置路径模块，不改线上配置、私有记录或升级事务。5903ba08 仍为上一轮受测候选，已验证的离线基线为 2a58254d。最终结论以新 SHA 对应的远端工件和验收证据为准。原版首次设置、独立恢复、备份和停机回退要求继续有效。未部署。

## 2026-12-27 · #1151 仅候选分支，回退基线 2a58254d

本轮没有发布或变更在线实例。受影响入口为桌面启动/停止、原更新与恢复流程、凤凰首页和量化页、卡片读数、因子诊断、开盘取证。保持 WSL 账户和本机直连边界。桌面正常模式独立开户后，操作系统本人可在对应 Ubuntu 的 ~/.tian-shu-local/app 目录交互运行 node scripts/issue-owner-recovery.js reset-password，再在原登录的应急恢复页使用一次。密钥仅终端显示，绝不写入交接、日志或截图。普通副本、代理请求及跨源请求继续拒绝。重启保留原设备，主动退出清掉本机凭证后仍需私密授权或独立恢复密钥。不得把手机授权或投递视为已验证。

无网络隔离测试已覆盖原登录表单和重启，升级健康回执及回退清理相关 57/57。a56c5141 对应的两条独立加密备份恢复在空目录验证，恢复设备 2、通知记录 2，外发 0。原 S3-K3 验收条件不变。标准包不内置行情或私有记录，未接合法源时不得把空白解释为零命中。带个人复盘原件的包只作本人授权范围内的历史核对。

试装前在停机时完整复制原私有目录、清单与匹配安装工件并验证可还原。服务恢复失败须保留事务、备份及恢复锁，核实登记进程已停止。在隔离目录用匹配的旧工件及其私有目录还原，核对账号、设备、账本、持仓、流水、版本及健康回执，先对账再决定是否切换。禁止覆盖新增数据。桌面安装及卸载 CI 不能代替原生 Windows 可见首启、系统重启与卸载重装验收。

## 2026-12-27 · #1151 复盘、模拟盘到期与学习证据

前一候选 c07bd64c 在隔离 Linux 临时 HOME、原主机程序与 Chromium 390/1440 上完成首设、原入口读数、撤回和重启。该版 Windows CI 已通过静默安装与卸载，浏览器与后台整组未通过。后续修复补齐隔离诊断目录的公开摘要配置、C02 页面时钟、预缓存、独审原始差异和过期委托的投影。原权重及阈值不变，整分恰好等于原边界时避免浮点误差。不以离线故障注入或负控替代现场验收，不登记正式签收。未发布到生产环境。

仅在隔离目录试用。官方目录中三路公开报价待授权，开盘脚本要求逐源获准，连续盘服务依赖全部三路。独立复盘材料使用 V6_BO/scripts/attach-close-review.py 本机绑定，公开安装包不含归档，未核验的归档不能进入计算。备份须在停止本机服务后完整保留 ~/.tian-shu-local、Windows 当前安装目录和原版本校验清单，保护初始化凭据与访问文件。升级应使用已有受保护更新器。遇错由原事务回退至先前可执行文件，核查本机健康、版本和账户摘要，如有新增记录须先对账，禁止覆盖账本。Windows 交互首启与行情实测、历史冻结差异、后续 CI 按各自证据单列。

## 2026-12-27 · #1151 单机历史复盘入口与恢复保护

本轮仅更新候选。新账户在休市且无实时快照时，首页按已认证回执单独显示原收盘复盘和历史覆盖缺口。只有匹配已核对的交易所名册、收盘原件及各自日线摘要的本机私有材料可供读取。价格图不使用估算成交额。全量实时行情、交易和推送保持原有权限边界。公开打包不含用户数据，私有材料由 scripts/attach-close-review.py 在包外校验后附加。撤回材料或失去所有者权限时使在途读取失效。已执行 Chromium 双宽度本机首设与原入口读取、Linux 主机测试及升级故障回退，未确认 Windows 真机桌面流程、行情授权或生产可用。恢复时停止候选，保留私有目录与升级前备份，使用原更新器恢复上版并核对账户摘要。不要直接覆盖账户或将复盘数据导入实时库。冻结门禁及正式台账保持原样。

## 2026-12-27 · #1151 首次登录机会池

52695f5e 的隔离安装包通过双页字节核对，首次设密后原页面错误显示“该池需要编辑权限”。原因是首屏机会池在绑定身份读取函数前已发起。现在复用同次 /api/state 已认证所有者回包，行情缺失时也保留身份时钟。桌面和移动原入口回归确认首次读取 /api/quant-picks。未更改鉴权、报价时钟或交易规则。单独回退此提交会恢复上述提示。Node 22.23.4 [冻结差量](docs/validation/fayo-1227-integration/frozen-delta.json) 仍不符合原门禁，未改写原 456/25 清单和断言。禁止合并、投产及以本包替换已有账户。
## 2026-12-27 · #1151 双入口首启校验

在 7d028fe2 原包实跑，根路径 200 对应凤凰 tianshu.html（ab51e6d8），fayo-root 仅在登录页（7410af70），旧向导会阻止打开。现在分别验证凤凰首页和原登录页标识、HTTP 原字节 SHA256 与安装版本，不跟随重定向。版本不同时保留旧安装并停止，不能用新包覆盖账户。回退本批会恢复该误判。7d028fe2 的网页 CI 旧访客测试得到 0/53，现保留访客拒绝并验证所有者离线 53 项，不更改发布门禁。实际可见的 Windows 同意、拒绝和重装仍需现场。

## 2026-12-27 · #1151 首启和单一所有者集成候选

14f8c342 为主工程回退点，三方祖先 7e33433a，所有者分支 9cb0ba47。17 个共同修改文件保留双方增量。两份记录保留历史，凤凰扫描行沿用主线键名和异步语义，仅保留本人操作。诊断页按原路由反查撤销项的卡号，未恢复共享权限。原 [独审证据](docs/validation/fayo-recheck-1227/README.md)、[开盘预检](docs/validation/fayo-1228-opening/README.md)、[74 个原号](docs/validation/fayo-1227-integration/review.csv) 和 [89 份差异](docs/validation/fayo-1227-integration/patches.csv) 分列。差异的 Git 正逆向检查只表明上下文匹配程度，不代表业务验收。原 #168 未签收新项。

首启 check 仅在不存在安装根和更新恢复目录时以 0 返回 not-initialized，向导保持显式同意，原账户与异常状态不得初始化。附录二原件及补丁哈希已核，整合后 Linux CLI 11 例通过。隔离 Chromium 复现并修复原诊断页无法加载，验证本人建号、设备授权与撤销、恢复重放拒绝。未实发、未上线，未证明 Windows 可见安装和生产网关可用。既有备份、停写、签名、Guardian、更新和恢复入口沿用，生产兼容和原冻结断言仍须门禁验证。

仅在独立目录试验。退出请使用同包 Stop 并确认 Status 为 stopped。保留安装目录、更新日志、账本和备份，禁止删除后重建。代码回退使用 14f8c342 的独立检出复核，涉及历史访客权限不得直接恢复联网服务。已有账户只经原授权、停写、备份核验和安全回滚流程，核对版本、设备授权、账本与新增记录后再开放。未授权执行现场回滚。

## 2026-12-27 · #1151 · 复盘窗口归属与前向学习原始输入

[原始反例、接线与复跑](docs/validation/fayo-unified-20261226/proof/recheck-897c/README.md)。本次保留原账和冻结范围，无部署或生产变更。回退本提交恢复 897c0177 的行为，示例中的缺口也会恢复。

## 2026-12-27 · #1151 · C18 观察时点与成交口径

[旧接口及统一分派](docs/validation/fayo-unified-20261226/proof/recheck-5404/README.md)。未改持仓、飞书、策略权重或生产配置。仅回退本提交可恢复到 54040488，旧时钟和成交标记问题也将恢复。

## 2026-12-27 · #1151 · 成本压力和权益核对

[原账本复算](docs/validation/fayo-unified-20261226/proof/recheck-aa52/README.md)。缺估值时回撤未知，已实现盈亏只扣平仓费用。回退到 aa526144 会重新出现两种误报。未执行发布、迁移、实发或权重变更。

## 2026-12-27 · #1151 · 分母、风险和并列复核

[原始复现与接线](docs/validation/fayo-unified-20261226/proof/recheck-5bc8/README.md)。按提交可回退到 5bc89ed6，连同服务缓存版本一并恢复。回退将使部分真实名册的覆盖审计再次被拒。仅调整 C09 业务回调，权限与通知继续交专线。未部署、未外发、未变更正式规则。

## 2026-12-27 · PR #1151 · 固定期摘要、研究与新闻回包

[业务变更及复核](docs/validation/fayo-unified-20261226/proof/recheck-1973/README.md)。既有摘要首选 fixedHorizon，未知时不使用原对账值。原候选 19739e0a 可在隔离副本按提交整体回退，注意旧摘要与训练样本混入问题将复现。未改数据格式、生产配置、所有者权限或通知。无部署与新增签收。

## 2026-12-27 · PR #1151 · 独审反例复验

[业务差异、复现和剩余边界](docs/validation/fayo-unified-20261226/proof/recheck-6493/README.md)。主工程仅更新候选。新前向计数副本缺失时标未核实。历史复算请读 fixedHorizon。回退至 649386b7 时同步恢复前端缓存版本和原学习回执，保留采样原档及副本。权限、账户、飞书改造由专线单独交付。本次未部署、未外发、未改权重或签收。

## 2026-12-27 · PR #1151 · 雷达详情与工程包

[同股合并与回拨反例](docs/validation/fayo-unified-20261226/proof/risk-radar/README.md)。候选 522f98ce 的合成页面记录与账本重名，已修正记录名称。打包保护、身份控制与发布入口未改。无迁移、未部署。按上一可构建版本 3e29ad44 回退两次增量及缓存。

## 2026-12-27 · PR #1151 · 持仓与雷达时点

[原入口、反例与复现](docs/validation/fayo-unified-20261226/proof/risk-radar/README.md)。未部署，无迁移。回退本增量至 3e29ad44，静态缓存版本一并还原，运行账本保留。所有者及通知专线仍独立。
## 2026-12-26 · #1151 单一所有者与私密飞书候选

本专项由主工程复核及集成。候选分支 `candidate/owner-private-1151`，主工程交接及程序回退对照为 `7e33433a2a288a2c5bd107c3ca3faeec61bcb06c`。交接表的 48 个原文件均已核对 Git 对象和 SHA256。线上版本、生产设置、凭据及实际收件状态未操作、未核实。没有合并或部署授权。

- 正式入口沿用 V6_BO 和原发布网关。签名、备份、停写、程序身份核验及重启后验证仍按原流程分阶段执行。维护凭据仅限原登记用途，不能作为日常登录、跨设备签码或读取私人回执的凭证。新部署先用独立初始化凭证登记所有者，本机同样校验。已登记账户保留原身份和设备授权，独立恢复沿用原受控流程。
- 只允许已核验本人绑定的 `feishuSecWebhook`。通道地址及配套签名材料由同一安全部署环境提供，旧私有卷需通过原有保护检查。本人标识、机器人、修订或绑定不符时停止外发。旧公共配置、查看口令和审批不再授权任何操作。不要向客户端、版本库或交接材料写入地址与签名材料。不得用回退程序恢复旧授权或重放消息。
- Linux 隔离环境已验证真实 HTTP 登录、双设备、撤销断流、恢复、修改确认、维护分权和私密拒绝回执重启回读。原设置回退演练覆盖旧配置读取、候选保存、旧程序再读和继续写入、未知字段留存、空卷拒绝。私密传输仅用隔离桩，未联网发送。保留原 #168 分母和冻结断言，清单变化交主工程核对。发布兼容性、整套回归及差异逐项见随附验证清单。
- 主工程集成时保留新工作区的行情、策略和扫描变动，单独复核 `public/sw.js` 手写隔离段，在 V6_BO 统一执行 `node scripts/sw-cache-version.js --write` 和 `node scripts/sw-cache-version.js --check`。如需撤回，在授权且隔离的环境逆序撤销本专项并核对程序身份，只回退程序，不回写历史原件、消息回执、账户或审计文件。重新启用任何旧版本前应隔离旧共享入口和非私密出口。真实网关、部署卷与实收验证仍由原工程按原授权办理，唯一一次飞书试发留给 WorkBuddy。

## 2026-12-26 · PR #1151 · 增量日线与恢复

[TXT 交接](docs/validation/fayo-1151-handoff.txt)及[本轮回读](docs/validation/fayo-1151-progress.md#batch350)。仅候选，无迁移或生产变更。可单独检出 82203c67 对照，不覆盖持久化目录。

## 2026-12-26 · PR #1151 · 报价与收盘联动

79330c88 为本批回退对照，保留独立快照与私有权限。仅隔离验证，禁止直接合并或部署。见[实际读数、复核范围与缺口](docs/validation/fayo-1151-progress.md#batch345)。

## 2026-12-26 · PR #1151 · 收盘恢复与逐笔核对

基线 4d7a387a 已验证远端 L4，后续提交独立核验。仅隔离候选，回退对照可另检出 4d7a387a，保留私有数据。见[双角色、行业与回读明细](docs/validation/fayo-1151-progress.md#batch335)。

## 2026-12-26 · PR #1151 · SYS01、SYS02、UI12、C01、C12、C28

仅隔离候选，基线 33e7d725。首个全市场回调仍按原时钟运行。查看身份不再请求七个专用读数。旧版缓存指纹失败已用原生成器重建，放行须看新提交的完整回执。隔离回退可检出 33e7d725 对照，不能将其视为发布版本。见[联调记录](docs/validation/fayo-1151-progress.md#batch332)。

## 2026-12-26 · PR #1151 · C29、C38、SYS39、S3-K2、S6-K3、R23

候选基线 bd15844e。仅隔离环境，未发布，未修改线上配置、策略、签收或账户。编辑身份可在有原始档案的工程目录通过 `/api/fayo/taskbook-verification?checkpoint=S6-K3` 读实质核验。精简宿主没有工程档案时只在该组归档入口明确拒绝，其他业务不依赖此档案。运行检查与回退见[本轮记录](docs/validation/fayo-1151-progress.md#batch324)。

## 2026-12-25 · WB-121 真实历史样本外回测、5 项失败统一核对与最终统一交接

- 指令来源：用户《请主代理直接继承 G1～G3 已完成的全部成果，不要重复开发……完成真实历史样本外回测，核实筑底识别、次日低开风险、误报漏报率及交易成本，不以单元测试代替实际效果验证》；直接继承 WB-119 已闭合的 LAUNCH-G1/G2、GAP-G1～G3、BT-G1/G2、DISPLAY-G3，零重复开发、零新增回测引擎、不调参、不改正式权重/阈值、不扩范围、不放宽验收标准。
- 提交与远端核实：`14adcc3508b2d8841d2f9e3176e5f7bd90661b08`（WB-121 真实历史样本外回测与实际效果验证）已推送候选分支 `workbuddy/fayo-lineage-coverage-20261223`；GitHub API 核实 PR #1150 head=`14adcc35…`、state=open、draft=true、merged=false、commits=170；本交接提交及最终 SHA 以推送后再次核实为准，见最终统一交接报告。
- 关联测试 5 项失败统一核对：冻结常量组合 196/193/3 + 相邻组合 161/159/2 共 5 项，逐项定位为 3 项既有合并基线漂移自指门（钉不可变 SHA `be9953c8` / `cd775109` / `63fc9678` 与 #1149 侧独立修改 operations.js / research.js / tianshu.html）与 2 项既有 Windows 环境门（symlink EPERM、隔离 learning HTTP 服务未启动）；`batchIntroduced=0`、`existing=5`。本批未改任何源码或测试断言，不放宽门禁、不改写原负责人基线、不虚假签收；Linux CI 复验确认环境差异，失败不计通过。证据 `docs/validation/fayo-wb121-real-history-holdout-20261225.json`。
- 真实历史样本外回测（不以单元测试代替实际效果验证）：合法免费公开源、零新增费用、不落生产行情数据；新浪不复权 400 根真实日线 × 6 标的（600519/601318/600036/000001/000858/601899），腾讯 qfq 仅价格口径交叉核对、不混入未复权成交/限价判定；共同交易日 400（2025-05-09～2026-12-25），`splitDay=280`，样本内 280 / 样本外 120 个交易日（2026-07-03～2026-12-25）；720 名义单元、714 个有次日证据的可评价单元，末日 6 单元保留未知、不补零；严格门拒绝 mock/simulated/fixture/synthetic/dummy/stub/test-sample 来源标识。可复现输入 `docs/validation/fayo-wb121-holdout-real-input-20261225.json`（SHA `4f5a0f451290b17e6e3e178fd0ac956c851864d53765414dd4e47b656b4b9535`）。
- 真实执行：复用既有 `evaluateEarlyOpportunity`（60 根真实未复权收盘 bar 滚动）、`evaluateOvernightGapRisk` / `riskOverridesOpportunity` / `gateOpportunity`、`validateLaunchGapHoldout`、`costStress`、`barsToIndicators`；CLI `node V6_BO/tools/research-runner.js launch-gap-holdout docs/validation/fayo-wb121-holdout-real-input-20261225.json` 真实执行 status=0，CLI 与进程内报告 `datasetFingerprint=56cf14956d4666f79cd231040c43f2ed66f62d59ac88673ac460e302d69e78f5` 一致，六类指标均 `descriptive-only`。
- 实际效果（描述性观测，不构成收益承诺、校准概率、因果或独立样本认证）：筑底识别信号命中 129，其中 `early_ma_convergence`=16、`early_macd_near_zero`=16（G1/G2 如实统计、无补零）；次日低开风险 level low=704 / elevated=10 / high=0 / unknown=0，类别 overnight-gap-down=461 / none=253，低开 >3% 10 次、>5% 0 次、veto 0，平均缺口 -0.1997%；混淆矩阵 TP=17/FP=14/FN=351/TN=332（denom=714），误报率 0.0405、漏报率 0.9538（沿用"同股命中/未命中日期与次日收盘方向"既有口径，非全市场漏选率）；突破失败 8/714（0.0112）；最大不利波动 -7.1509%；往返成本口径 2×8+2×10+5=41 bps，四场景成本压力零成交（`selectCandidates=null`、`returnPct=0`），仅登记成本敏感性与口径、不宣称收益或可成交认证；次日 9:25 竞价证据与前日预测分离，前日缺证据返回 insufficient-data/unknown、不默认低风险。
- 证据链保护测试：`V6_BO/tests/real-history-holdout-effect.test.mjs`（4/4/0）仅保护输入/证据/CLI/5 项分类逐链一致，明确"实际效果验证来自真实 CLI 执行，不以单元测试代替"。一次必要统一复验：关联 8 文件组合 49/49/0、`npm run check` failures=[]、`git diff --check 4baad166 HEAD`=0、工作区提交后干净；本批仅新增 3 文件（1 测试 + 2 证据），未改任何正式源码。
- CI 结论（head_sha=`14adcc35…`）：6 次运行中 5 项 success（`V6 CI`、`V6 UI Browser Geometry`、`V6 Release Gate Quiescence Guard` PR/push 两次、`V6 Per-Commit Smoke`）；`V6 PR Commit Coverage` 于 `Check exact PR head against each real per-SHA test result` 步骤 failure，经查该 workflow 连续 8 批（7aea0622、9d2e293b、99e976b5、cb64f4ca、9a35bc41、80ad698b、b014c939、14adcc35）均 failure，属既有合并历史结构性缺 `v6/per-commit-smoke` 状态，交阿音统一裁定，不擅自发布状态、不改门禁、不伪造结论。
- 接口冻结核实：`diagnosticImplementationManifest` 456 文件 / `43ee211c0078445f61ce7a6849290f3276ae49b39a284fcf462ad11116799b3e`；`buildSignalRuleSourceManifest` complete/25 / `7c04181ffa1e9f539927b25d936cd6165ef5eb8e1b2f075e1ede7dd6e1769b11`；SEEDS=26、policyFiles=16、research-workspace files=24、signal-rule-manifest FILES=25 未变；本批新增文件均不在冻结闭包内，指纹与 WB-119/WB-120 一致。
- 凤凰（MUSE）交接：本索引与 HANDOFF / DEPLOYMENT / handoff-latest 四处交接已同步 WB-121 真实回测结论、SHA、CI 与指纹；凤凰九项评分正式化、**原卡片逐卡接线**与**真机双端验收**仍属 MUSE 侧，验证有效后再提交晋级申请；零新增接口、零重复开发。证据目录 `docs/validation/`（本批 2 份 WB-121 证据 + 1 个证据链保护测试）。
- 剩余集中登记（交阿音统一裁定，单项不停止任务）：3 项自指基线漂移门与 2 项 Windows 环境门、C03/C37 正式签收、`V6 PR Commit Coverage` 结构性缺状态、47 项候选技术签收结论、C65 原数据/观察期、8 项盘中只读验证延期、42 项外部条件阻断、BSE 2027 原站休市证据、凤凰九项评分与真机双端验收。
- 边界：零新增费用、不合并 dev、不部署、不实发通知、不实盘交易、不擅自签收、不改正式策略权重/阈值、不新增任务或重复卡片、不覆盖历史证据、不重做 949 项已签收、不放宽验收标准。

## 2026-12-25 · WB120 后最终收口裁决、最终整合与凤凰（MUSE）交接

- 裁决来源：用户 16:04《【FAYO｜WB120后最终收口裁决】》，阿音已核对最新远端提交 `99e976b5`，由其承担技术裁决与验收；直接执行、不再反复请示，单项阻塞不停止整个任务，全部可自主完成事项收口后一次性交付。
- 批前不可变 SHA：`99e976b57337212eb444d5a27ec73365771e7a84`（用户裁决时核实的远端提交）；本批提交序列 `cb64f4ca`（裁决 #3/#1）→ `9a35bc41`（裁决 #2/#5）→ `80ad698b`（裁决 #4）→ 本交接提交；最终远端 SHA 以推送后 GitHub API 核实为准，见最终报告。候选分支 `workbuddy/fayo-lineage-coverage-20261223` 仍独立，PR #1150 仍 open/draft、未合并 dev、未部署、未上线。
- 台账不变：1229 项唯一台账与六类 949/62/121/47/8/42 分母不变；949 已签收不重做、禁止重复计数；C/QS/DAT 维持原正式口径；影子回滚仅影子、正式权重不动；凤凰九项评分维持候选研究；定时发布/publisher 暂不解禁。62/121 内部闭合判定 A46/B39/C65/D33=183 分布不变。
- 裁决 #1：47 项候选按各自原验收条件复核，不叠加其他任务验收条件；REPORT03/REPORT12/REPORT13/UI12 复用 `fayo-1149-development.json` 对应 *Proof 索引共 17 份既有证据文件，禁止重复开发；47/47 证据齐备，全部提交阿音技术签收（不擅自签收）。证据 `fayo-wb120-final-candidate-recheck-20261225.json`。
- 裁决 #2：C03 40/33/7、C37 86/62/24 与原基线一致；Linux 主 CI 草稿预检通过，`V6 CI` verify/verify-web success，`V6 UI Browser Geometry`、`V6 Release Gate Quiescence Guard`、`V6 Per-Commit Smoke`（per-sha 收据与 per-commit-evidence）success；Windows 0700/0600、flock、symlink/EPERM 归为环境差异，失败不计通过、不提前认定 C03/C37 完成。第一亲链 11 提交真实逐提交冒烟 421/6/0（6 项为已登记的自指基线漂移门），不伪造状态、不降低门禁、不重复跑无关测试。证据 `fayo-wb120-regression-acceptance-20261225.json`、`wb120-per-commit-smoke-20261225.json`。
- 裁决 #3：上交所 `c_20261223_10841920.shtml` 与深交所 `stcn id=10140063` 公告原文哈希留证；按原格式补齐 2027 研究日历，七个休市区间、五个周末休市声明、复市日与沪深公告逐项一致；跨年切换 2026-12-31 → 2027-01-01..03（休市）→ 2027-01-04（首个交易日）无缺口无重叠；来源发表日期 2026-12-23 不倒填；冻结接口（BUNDLED_CALENDAR 仍指 2026 文件）与 456/25 指纹不变。证据 `fayo-wb120-calendar-2027-closure-20261225.json`、`V6_BO/tests/research-calendar-2027-crossyear.test.js`（5/5/0）。
- 裁决 #4：日历/数据条件阻塞解除后，A46 直接继承、B39 并入候选复核补证、C65 逐项补证登记（剩余仅原日序列/同日冻结原档/观察期）、D33 按实际条件登记；8 项盘中验证本轮延期、42 项外部阻断保留且不再反复排查，不影响其他任务推进。证据 `fayo-wb120-remaining-1229-closure-20261225.json`。
- 裁决 #5：筑底启动与隔夜低开风险沿原任务验收三契约——前一日缺真实风险证据不得默认低风险（最小加严：`gap===null && category===null` 返回 insufficient-data/unknown，保留时钟、既有 G4 断言不变）；次日 9:25 竞价证据与前日预测分离（三段状态机、previous 仅作阶段/时钟门、post-open 独立类别）；未验证策略不得改变正式准入（researchOnly/canTrade/canNotify/certifiedLive/weightsChanged 与 server.js 三处 veto、四处 nextDayLimitProb 形态不变）。组合 40/40/0。证据 `fayo-wb120-launch-gap-acceptance-20261225.json`、`V6_BO/tests/overnight-gap-final-acceptance.test.js`。
- 接口冻结核实：`diagnosticImplementationManifest` 456 文件 / `43ee211c0078445f61ce7a6849290f3276ae49b39a284fcf462ad11116799b3e`；`buildSignalRuleSourceManifest` complete/25 / `7c04181ffa1e9f539927b25d936cd6165ef5eb8e1b2f075e1ede7dd6e1769b11`；本批新增/修改文件均不在冻结闭包内，指纹与 WB-119 一致。SEEDS=26、policyFiles=16、research-workspace files=24、signal-rule-manifest FILES=25 未变。
- 一次必要统一复验：`npm run check` failures=[]；`git diff --check 4baad166 HEAD` 0；`changedDocs` 草稿预检复现 OK；关键组合（日历 5/5/0、裁决 #5 40/40/0、draft 49/49/0、Windows 五组合 56/49/7 环境门）条件跳过 0；工作区干净。
- 凤凰（MUSE）交接：本索引与 HANDOFF / DEPLOYMENT / handoff-latest 四处交接已同步并核实最终 SHA、CI 结论与指纹；九项评分正式化、**原卡片逐卡接线**与**真机双端验收**由 MUSE 侧接手，验证有效后再提交晋级申请；零新增接口、零重复开发。证据目录 `docs/validation/`（本批 9 份 WB-120 证据 + 日历配置与两个测试文件）。
- 剩余集中登记（交阿音统一裁定，单项不停止任务）：`V6 PR Commit Coverage` 合并历史结构性缺 `v6/per-commit-smoke` 状态（不擅自发布状态、不改门禁）；C03/C37 正式签收与 3 项自指基线门、2 项 Windows 环境门；47 项候选技术签收结论；C65 原数据/观察期；8 项盘中延期、42 项外部条件；BSE 2027 原站休市证据未取得；凤凰九项评分与真机双端验收属 MUSE 侧。
- 边界：零新增费用、不合并 dev、不部署、不实发通知、不实盘交易、不擅自签收、不改正式策略权重/阈值、不新增任务或重复卡片、不覆盖历史证据、不重做 949 项已签收。

## 2026-12-25 · WB-120 统一裁决落地、现有 CI 根因修复与凤凰交接核实

- 裁决来源：用户 15:08《【FAYO统一裁决】》，由阿音代表用户承担技术裁决与验收，替代 15:06 的逐项裁决回复；不再逐项提出选择题，在已有授权内持续推进，单项阻塞不停止整个任务，全部可自主完成事项闭合后统一交付。
- 批前不可变 SHA（经核实、按裁决第 5 条钉住）：`7aea0622695fde34504dca477453191195d0e26c`；候选分支 `workbuddy/fayo-lineage-coverage-20261223` 仍独立，未合并 dev、未部署、未上线。
- 台账：1229 项唯一台账与六类 949/62/121/47/8/42 分母不变；949 已签收不重做；C/QS/DAT 维持原正式口径；影子回滚仅影子、正式权重不动；凤凰九项评分维持候选研究（验证有效后再提交晋级申请）；定时发布/publisher 暂不解禁。
- 本批完成：47 项候选逐项按原标准复核补证（43 项证据齐备可提交阿音裁定、4 项需补证）；42 项外部阻断逐项登记真实阻断与解除条件（不擅自采购或解除权限限制）；8 项真实交易时段只读验证安排（2026-12-25 15:08 已收盘，待下一真实交易时段，不实盘交易、不实发通知、不伪造结果）；C26/C39 共 65 项逐项核实点名证据并登记真实剩余动作；现有 CI 失败根因定位与最小修复。
- CI 根因与修复：`V6 CI` run `51743382623` 的 `Draft batch preflight without repeating complete acceptance` 因 `scripts/ci/runner.cjs` → `changedDocs(p)` 末尾 `git diff --check 4baad166 HEAD` 失败：两个文件以 CRLF 提交进 blob，共 384 行被判 trailing whitespace。仅将 `V6_BO/docs/validation/workbuddy-complete-workbench-run-evidence80p-20261224.json` 与 `V6_BO/tests/governance-factor-attempt-coverage-readout.test.mjs` 行尾 CRLF→LF，内容逐字等价（JSON 解析、`node --check` 通过），不降低任何断言、不掩盖真实变化。`V6 PR Commit Coverage` run `51743382684` 因 PR #1150 commits=162 中 #1149 侧并入提交缺 `v6/per-commit-smoke` 状态而失败，属合并历史结构性状态缺口，不擅自发布状态、不改门禁，交阿音裁定。
- 指纹核实：`diagnosticImplementationManifest` 456 文件 / `43ee211c0078445f61ce7a6849290f3276ae49b39a284fcf462ad11116799b3e`；`buildSignalRuleSourceManifest` complete/25 / `7c04181ffa1e9f539927b25d936cd6165ef5eb8e1b2f075e1ede7dd6e1769b11`；修复文件不在闭包内，指纹与 WB-119 一致。
- 一次必要复验：`npm run check` failures=[]；修复后 `git diff --check 4baad166` 通过；draft 四组合 49/49/0；Windows 五组合 56/49/7（7 项均为 `ci-smart-runtime.test.js` 的 symlink/EPERM 环境门，须 Linux 真实复验后再分类，失败不得直接计为通过）；条件跳过 0。C03/C37 通过 Linux 及原验收门禁后交阿音统一裁定，不提前认定完成。
- 数据条件（裁决第 3 条）：腾讯/新浪合法免费历史行情源只读探测可达（18/30 根真实日线，未落生产数据），东财源不稳定已如实登记；跨年官方日历已取得国务院办公厅 2027 年节假日安排权威原文（国办发明电〔2026〕10号，2026-11-05）；【WB120后最终收口裁决 #3】已取得上证函〔2026〕4229号与深证会〔2026〕492号休市公告原文，按原系统格式补齐 `V6_BO/config/research-calendar-2027.json`（365 日显式 sessions / 243 交易日）并验证跨年切换 5/5，2026 内置日历与冻结接口不变、BSE 原站证据未取得、FLAGS 不认证交易资格；详见 `docs/validation/fayo-wb120-calendar-2027-closure-20261225.json` 与 `fayo-unified-ruling-free-data-20261225.json`。使用现有免费 GitHub Linux CI 与合规推送通道（代理 http://127.0.0.1:51220），不新增费用、服务器或付费服务。
- 本批证据：`docs/validation/fayo-unified-ruling-20261225.json`、`fayo-unified-ruling-candidate-recheck-20261225.json`、`fayo-unified-ruling-external-blockers-20261225.json`、`fayo-unified-ruling-intraday-20261225.json`、`fayo-unified-ruling-c39-c26-20261225.json`、`fayo-unified-ruling-ci-rootcause-20261225.json`、`fayo-unified-ruling-free-data-20261225.json`。
- 凤凰实际接收结果：本索引与 HANDOFF / DEPLOYMENT / handoff-latest 四处交接已更新并核实最终 SHA、CI 结论与指纹；凤凰（MUSE）侧九项评分正式化、真实卡片逐卡接线与真机双端验收仍属 MUSE 侧事项。
- 边界：零新增费用、不合并 dev、不部署、不实发通知、不实盘交易、不擅自签收、不改正式策略权重/阈值、不新增任务或重复卡片、不覆盖历史证据。

## 2026-12-25 · WB-119 核心业务收口与完整回归（不扩范围、不碰生产）

证据 `docs/validation/workbuddy-wb119-core-closure-20261225.json`（UNIFIED-19）。WB-118 三个本地提交已用替代网络通道补齐推送并核实远端 `7e47716a`。本批只闭合三份只读侦察确认的真实缺口：筑底启动两观察信号（均线收敛、MACD 近零轴）、独立次日低开风险评价与三段状态机/三类波动/单位归一化、三处消费链独立 veto 门、`launch-gap-holdout` 样本外编排与六类专有指标、机会池隔夜风险只读投影；其余（趋势池/平台突破/真假突破反例门/总市值口径/回测与学习治理/证据链接与逐提交冒烟）全部继承未重做。最终指纹：闭包 456 `43ee211c…`、signal complete/25 `7c04181f…`，四名单 26/16/24/25 冻结，历史证据保留原值。修复 1 个真实根因（veto 门 `typeof` 守卫，HEAD 对照证实 5 项回归转绿）。回归：新测试 33/33/0、相邻 161/159/2、冻结组合 196/193/3、C37 86/62/24、C03 40/33/7、`npm run check` failures=[]、`git diff --check`=0、语法全通过、条件跳过 0。裁决 5=B 保持：未加 schedule、未解禁 publisher=retired、未部署、未新增计划任务或消息渠道；未改正式策略权重与阈值、未擅自签收、1229 项五类不变、零新增费用。剩余 3 项自指漂移门需原负责人按不可变 SHA 重钉，完整 Linux 回归需 Linux CI 复核 Windows 环境门；真实卡片逐卡接线与真机双端验收属凤凰（MUSE）平台侧。

## 2026-12-25 · WB-118 无损整合与完整回归（不扩范围、不碰生产）

证据 `docs/validation/workbuddy-wb118-unified-integration-20261225.json`。PR #1149 最新候选 `4baad166` 经替代网络通道拉取后以 `git merge --no-ff` 无损并入 #1150 WB117 `29f1d797`，合并提交 `a77917d4`，merge-base `c8250563`，零冲突；#1149 侧 91 提交/200 文件（127 新增证据、73 修改）全部继承，两侧成果均为 HEAD 祖先。整合后闭包 456 文件新指纹 `cacae71194c7c187c4a5a37ef7a15ff9166d00f54673e31afcc3369e5c52a0f1`、signal complete/25 新指纹 `422197402571641699f1e322e02679ad721cd078e3dd8ed5186ddfc18562d320`，四名单 26/16/24/25 冻结；一次同步 22 个测试闭包常量与 1 处 signal 常量，历史证据 JSON 不覆盖、未放宽任何门。CI 根因修复把 5 处 `git show HEAD` 自指门钉到批前不可变 SHA，3 项转绿、3 项因 #1149 独立前端修改登记不放宽。完整回归：常量组合 196/193/3、C37 86/62/24、C03 40/33/7、`npm run check` failures=[]、`git diff --check`=0、语法全通过，条件跳过 0。台账六类 949/62/121/47/8/42 核实相符；183 个 62/121 编号逐项闭合判定；38 处失效证据链接修至 1256/1256 可达；168 提交逐提交冒烟 33 个真实执行。裁决 5=B 保持：未加 schedule、未解禁 publisher=retired、未部署、未新增计划任务或消息渠道。C03/C37 未签收、1229 项五类不变；未合并、未部署、未实发、未交易、未新增费用。



证据 `docs/validation/workbuddy-total-market-cap-wiring-20261225.json`。按用户单独裁决 A（不为保指纹放弃正确口径）完成 `tshare` 真实总市值完整接线：合法来源为同一东财四池响应，`totalCap`/`totalCapCny` 与 `floatCap`/`floatCapCny` 严格分离；`em.js:985`、`public-market-context.js:60` 两条映射 → `server.js:13786` items 逐字段挑选 → `relay-close-review.js:116` 严格门 / `shortline-v6-data.js:417` closeDetails → `public/nova/close-review.js` 的 `totalCapFacts` 纯门与逐股只读明细。严格门仅当同源观测为有限正数才回显，16 类缺失/非法/零/负负例不补零、不拿流通市值代入；既有 8 项明细、dl/dt/dd 结构、渲染顺序与固定口径标注逐字保留。本人筛选总市值口径仍为沪深主板 50 至 150 亿元，不与流通市值混用，正式规则/阈值/schema/权重/验收状态、`myrules.js`、`analysis.js`、`a-share-price-limit.js`、`signal-rule-manifest.js` 字节未改。接线后最终指纹 `7d5186f02d1479e8ab7841cf1f217c8c2d6332a30e8d4dda82da4fd26ca4afc9`（456 文件名单不变，闭包内 `public-market-context.js`、`shortline-v6-data.js` 两文件内容变化）；`buildSignalRuleSourceManifest` complete/25 / `35480dd4832de4f58d8b679a1157647d019f06208dfd6a0de81d28cd112248ec`（server.js 内容变化），四名单 26/16/24/25 冻结。一次同步 21 个测试常量与 7 处真实测试合同断言，历史证据 JSON 保留原值不覆盖、未放宽任何门。复验：新测试 5/5/0、相邻 65/65/0、常量组合 196/191/5（5 项均为既往自指漂移门，所比对文件 HEAD 与工作树逐字一致）、C37 86/62/24、C03 40/33/7、`npm run check` failures=[]、`git diff --check`=0、语法全通过。5=B 保持：未加 schedule、未解禁 publisher=retired、未部署、未新增计划任务或消息渠道。C03/C37 未签收、1229 项五类不变；未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-25 · WB-116 用户授权裁决批（A/A/A/A/B/A/A）

按用户裁决继承与收口，不扩范围、不碰生产：同花顺 `37c0300e` 逐字继承（merge --no-ff，5 文件无冲突面，opt-in `HITHINK_FINANCE_ENABLED=1` + API_KEY 才启用，零新增费用、未访问外部源），三源真正热备链实证见 `docs/validation/workbuddy-hithink-hotstandby-20261225.json`；影子回滚执行器、策略分类草案、观察池私有卷持久化、总市值口径核查与 CI 失败根因定位同上批 HANDOFF 条目。新增模块均在 456 文件闭包与四份名单之外；唯一闭包内容变化来自 37c0300e 的 `market-request-governor.js`（`459d3f3a…`→`8493f69c…`），指纹 `8ed5dc7b…`→`dc04a878…`，需单独裁决（含 20 个测试硬编码常量与 tshare 真实总市值接线）。5=B：未加 schedule、未解禁 publisher=retired、未部署、未新增计划任务或消息渠道。C03/C37 未签收、1229 项五类不变；未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-25 · WB-112 C1/C2/C3 三项真实业务增量与阶段性统一复验

父提交 `cd775109`。证据见 [C1 研究页 80 台账差集只读回执](V6_BO/docs/validation/workbuddy-research-ledger-diff-readout-20261225.json)、[C2 智能中心衰减原因逐项明细](V6_BO/docs/validation/workbuddy-intelligence-decay-reasons-20261225.json)、[C3 深研运行验收逐项只读明细](V6_BO/docs/validation/workbuddy-deep-research-acceptance-readout-20261225.json) 与 [统一复验 UNIFIED-16](docs/validation/workbuddy-staged-uniform-recheck-20261225-15.json)。批前 `git ls-remote` 与本地同为 `cd7751090e8a3344eba55b50e156fba23448cd6e`、无未推送提交、台账五类（949/43/123/64/8/42，合计 1229）不变；在途 WB-112 三代理成果文件所有权互不重叠，全部保留。

真实增量与必要取舍：三项均闭合 recon-wb112 登记的只读投影缺口，把已有能力接进原三条真实用户路径——`finalEvaluation80.ledgerDiffReadout` 接进 `public/nova/research.js`（+119/-0，15/10 键严格门、不符整段未知不补零）、`governance.decay.reasons[]` 五类逐项严格门明细接进 `public/nova/intelligence-view.mjs`（+78/-2，沿用 `verifiedDecay:false` 与固定「衰减未验证」标注）、运行验收 `distinctions` 六项与 `missingCostEvidence` 四类逐项只读明细接进 `public/nova/deep-research.js`（+114/-0，10 类可核原因严格门原样列示 `monetaryCostEvidence:'unknown'`/`totalCpuTimeCertified:false`）。无独立函数/测试/文档式完成声明，未新增端点/请求/定时器/控件/写入、未新增第二套引擎或重复建卡。C2 原单句 `reasons.map(r=>r.meaning).join('；')` 与 C3 既有六段渲染顺序逐字未动，属有意保留的后续候选；C3 同步 `tests/runtime-acceptance-view.test.mjs` 一处导入与一处精确断言，属真实测试合同变更而非环境门。三个落点均 OUT 闭包、非四份名单，实测闭包 456 文件、fingerprint `8ed5dc7bd7c793171d32289dec05b37299995da2e168d3bbb088a91c0a57aba4`、SEEDS=26、policyFiles=16、research-workspace 24、signal FILES=25、buildSignalRuleSourceManifest 25 文件/complete 与 `367a8d1b…` 均不变，旧诊断不需重跑。

主代理统一复验：4 测试文件组合 38/38/0；统一红态（HEAD 覆盖 3 生产文件）21/2/19 → 绝对路径恢复后绿态 38/38/0，恢复后 `git diff --stat` 与批前逐字一致；三项相邻组合独立复跑 68/68/0、79/79/0、51/51/0，C3 B 53/46/7 失败编号 `[22,23,41,42,43,44,50]` 改前/改后一致；C37 86/62/24、C03 40/33/7 编号 `[13,14,16,22,27,29,38]` 与 UNIFIED-13/14/15 基线一致；`npm run check` failures=[]、`git diff --check`=0、7 个代码文件语法检查全通过。既有 Windows 0700/0600、symlink、util-linux flock 缺失、目录 fsync、私有配置与锁、隔离 HTTP 夹具超时与间歇性网络集中登记保留，条件跳过 0、不计通过。

下一批备料与保留阻塞：recon-wb112 候选 C4（`public/nova/risk-workbench-view.mjs` 账户错误/检查/时点/通知来源零字面消费者）与 C5（`public/nova/tianshu.html` 第三链 `requirementMapping`/`localWorkflowReceipts`/`gaps` 等零字面消费者，且涉及 WB-106 自指基线门）为本批未派发、依赖已满足的备料；总市值 `tshare` 独立字段接线须先裁决 IN 闭包指纹与 signal FILES(25) 名单代价；一进二晋级率独立分子分母、凤凰 6.1 长文源、6.6 概念成员源按原条件保留；九项评分如需研究须走既有候选因子预注册与样本外/交易成本/可成交性门禁并保留 INFERRED 标注，禁止缺失补零与固定 3% 亏损承诺。既有须先裁决项（`core-C3`/`core-C4`/`core-C5`、80.e 上游口径差异、三项名单/指纹代价候选、`recon-wb107` 候选 E）按原条件保留。完整原 Linux 门禁、真实双角色、真机、盘中 8 项与 42 项外部阻断按总任务书留待适用阶段集中复核。C03/C37 未签收、1229 项五类不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。





## 2026-12-25 · 整合阶段第一批：统一复验、自指基线门修复与凤凰交接索引

按用户「停止重复思考、不再派发代理、只做一次必要统一复验/项目检查/指纹校验」执行。唯一根因修复为测试自指基线钉到不可变批前 SHA，未放宽任何断言。CI 根因经交叉核查无可自主修复项（cron/publisher 解禁与 Linux actionlint 属部署与人工批准）；架构残留仅注释措辞与需裁决的 holding-watch 行为，不动已闭合文件。交付 UNIFIED-17 与剩余任务/完成证据清单，环境门与真实阻塞集中登记，不擅自签收、不合并、不部署、零新增费用。

## 2026-12-25 · WB-115 九项核心能力集中收口

按用户「核心业务集中收口」要求，先做三份只读审计证明 9 项绝大多数能力已由原链闭合，再只闭合 4 处经实证的真实业务缺口：日期名册/全市场覆盖审计 CLI 执行入口、v2 滚动回测 CLI 执行入口、涨跌停整数分严格门消费侧复用、跨日观察池回执语义一致性。全部沿用原引擎与既有严格门，零新增引擎/端点/请求/定时器/第二套回执，不动 456 闭包、四名单与正式签收。必要取舍：D 用同一生产链二次运行回传已提交 journal 回执（禁 CLI 事后改报告字段），HTTP 侧真实持久化需私有 watch 文件路径，属外部配置/人工批准，本批不扩范围。保留阻塞：同花顺提交 37c0300e 为继承裁决；CI 定时触发/publisher 解禁、影子回滚与候选因子晋级、策略分母裁定、过拟合证据、供应商授权与真实交易时段；Windows 0700/0600、python3、flock 环境门。诊断实现指纹与四名单冻结不变。

## 2026-12-25 · WB-114 交易成本压力回测完整业务闭环

按用户新重心停止无限拆分只读展示与零碎接线，选一个已部分实现的核心业务能力闭合整条链：原研究工作台主入口 opt-in → 已有成本压力引擎 → 可追溯回执与描述性风控判定 → 原用户页既有渲染消费 → 既有精确断言同步。纯追加、零新增请求/定时器/控件/端点/第二套引擎；引擎原有严格门不重复实现、不放宽；失败诚实 unavailable，不补零、不写完成率或验收分母。必要取舍：三处 cleanup 精确断言按真实测试合同最小同步；红绿备份曾与并行代理撞名，已按独占名隔离并复验逐字一致，污染期结果作废不写入证据。保留阻塞：descriptive-research-ui.test.js:189/:196 已登记既有唯一失败（HEAD 覆盖实测同源）；Windows 0700/flock/symlink/网络 schannel 等环境门。诊断实现指纹与四名单冻结不变。

## 2026-12-25 · WB-113 C4/C5 风险工作台运行时只读明细与第三链需求映射只读文本

两项均为 OUT 闭包前端真实用户页纯追加只读投影，零新增接口/请求/定时器/控件/第二套引擎/卡片，不补零、不产出晋级或交易结论。必要取舍：C5 需同步 WB-106 自指基线精确断言，主代理按真实测试合同做归一化基线根因修复，提交前后基线一致已实证；既有 Windows 环境门与自指基线陈旧失败按环境阻塞集中登记，条件跳过 0、不计通过。诊断实现指纹与四名单冻结不变。下一批备料继续沿零字面消费者链侦察，保留阻塞不变。

## 2026-12-25 · WB-111 凤凰技术交接对照与封单占流通市值消费链补齐

父提交 `eff6a3dc`。证据见 [凤凰交接对照与十项字段逐项映射](V6_BO/docs/validation/workbuddy-phoenix-handoff-field-mapping-20261224.json)。批前正常快进推送 `e5089e7f..eff6a3dc` 成功、`git ls-remote` 与本地同为 `eff6a3dc315ed5819004ae40bb76d261c88de0a6`、工作树干净、无未推送提交、台账五类（949/43/123/64/8/42，合计 1229）不变。下载并读取《A股复盘工作台-技术交接-完整版-20261224.txt》（765 行 / 42332 字节）后，按用户要求先核查四个指定文件及其真实业务消费者、确认已有接口不重复开发，再逐项映射十项字段并补齐一处真实消费链缺口。

已有接口与底座：东财四池（`public-market-context.js:9` ZT/ZB、`shortline-market-backfill.js:164-168` DT/YZT，`em.js:952` 主池）、同花顺 `limit_up_pool`（`thsUrl`/`fetchZTPoolThs`/`auction-display.js:54`）、新浪 `hq.sinajs.cn`（`public-market.js:25/:125`，带 Referer 与 GB18030 解码）全部已存在并被真实业务消费；qdate 交易日校验、tc>0 但 pool 空防护、`market-request-governor` 频率/冷却与 `research-curl-bytes` 传输沿用原调度与治理，不新增第二套引擎、不新增请求或卡片。十项字段中封单金额、首末封时间、开板次数、详细原因、板块成员、连板晋级、评分归因均已有既有真实消费链；板型由 `analysis.js isOneLineBoard` + `nd.oneLine` + 模拟盘拦截的可成交性证据覆盖；未验证的概念成员源与详细原因长文接口按凤凰 6.1/6.6 的口径以标签+行业归组、来源留痕与交易日/来源双重门覆盖，不编造长文或成分。

必要取舍：唯一缺失字段为总市值（东财四池 `tshare`），合法来源已定位为同一响应，但 `public-market-context.js` 在 456 文件闭包内、`server.js` 在 signal FILES(25) 名单内，改动有指纹/名单代价，按既有裁决规则保留阻塞、不拿流通市值冒充；用户「本人筛选总市值口径仍为沪深主板 50 至 150 亿元，不得与流通市值混用」在新增标注中明示，并如实登记 `myrules.js:288 capLo:50/capHi:100`（流通市值亿）与 `analysis.js:625`（流通市值作 ≥50 亿保守代理）的既有口径差异，本批不擅自修改正式规则或阈值。九项评分 INFERRED 档位、verdict、`planLossPct=3` 与失效位涨停价*0.97 只作为候选策略研究登记，须经多交易日样本外回测、交易成本及实际可成交性验证后才考虑正式使用；本批不接进正式准入、风险门、通知或交易链，禁止缺失补零和固定 3% 亏损承诺。

真实增量：`public/nova/close-review.js` +18/-1，新增 `sealFloatCapRatioPct(row)` 严格门与 `sealFloatCapFacts(row)` 纯投影，把 `cloudReport` 已产出的 `floatCap`/`sealAmount` 接进既有「涨停原因」逐股只读明细，追加「流通市值」「封单 / 流通市值」两项与固定口径标注。严格门仅当两项同源观测有限、流通市值>0、比值 0~100% 才计算，否则 '—' 由既有 filter 剔除；既有 8 项、dl/dt/dd 结构、渲染顺序与文案逐字保留。落点 OUT 闭包、非四份名单，零指纹/名单变化；实测闭包 456 文件、fingerprint `8ed5dc7bd7c793171d32289dec05b37299995da2e168d3bbb088a91c0a57aba4`、闭包内 public 文件 0、SEEDS=26、buildSignalRuleSourceManifest 25 文件/complete，旧诊断不需重跑。

主代理统一复验：新测试 6 项绿 6/6/0（两种 cwd 一致）、红态 HEAD 覆盖 6/1/5 → 恢复 6/6/0；真实链凤凰样本 `fund=214427983` 经 `cloudReport` 得 4.29% 与 50.00 亿，16 类负例不补零，源码门/口径门/闭包名单冻结门全过。4 个既有相邻文件组合改前/改后同为 36/25/11、失败编号 `[10,17,18,19,20,21,22,23,24,29,35]` 逐条一致，加新测试 42/31/11 无新增失败；C37 86/62/24、C03 40/33/7 与基线一致；`npm run check` failures=[]、`git diff --check`=0、两文件语法检查全通过。既有 Windows 0700/0600、symlink、flock、目录 fsync、私有配置与锁、隔离 HTTP 夹具超时与间歇性网络集中登记保留，条件跳过 0、不计通过。

下一批备料与保留阻塞：总市值 `tshare` 独立字段接线须先裁决 IN 闭包指纹与 signal FILES(25) 名单代价；一进二晋级率（昨首板→今二板）独立分子分母展示、凤凰 6.1 长文源、6.6 概念成员源按原条件保留；九项评分如需研究须走既有候选因子预注册与样本外/交易成本/可成交性门禁并保留 INFERRED 标注。既有仍需先裁决项（`core-C3` classifyFrozenReview、`core-C4` identityReconciliation、`core-C5` reviewEvidenceTransition、80.e 上游口径差异、三项名单/指纹代价候选、`recon-wb107` 候选 E）按原条件保留。完整原 Linux 门禁、真实双角色、真机、盘中 8 项与 42 项外部阻断按总任务书留待适用阶段集中复核。C03/C37 未签收、1229 项五类不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-25 · WB-107～110 四项真实业务增量（研究/终端/就绪/完整四条链只读明细接线）

父提交 `e5089e7f`。四批证据依次为 [107](V6_BO/docs/validation/workbuddy-evidence-workbench-task-schema-receipt-20261224.json)、[108](V6_BO/docs/validation/workbuddy-terminal-workbench-timing-breakdown-20261224.json)、[109](V6_BO/docs/validation/workbuddy-readiness-dtl-receipt-rows-20261224.json)、[110](V6_BO/docs/validation/workbuddy-complete-workbench-run-evidence80p-20261224.json)，统一复验见 [UNIFIED-15](docs/validation/workbuddy-staged-uniform-recheck-20261224-14.json)。本批批前 `git ls-remote` 遇 `schannel: server closed abruptly (missing close_notify)`，按用户规则不反复重试失败通道，改用已连接 GitHub 只读 API `list_commits` 独立核实远端分支 HEAD 与本地同为 `e5089e7f9d1fc88e519f0eaaca2908702aaedea2`、前 4 条提交 SHA/message 逐条一致；工作树干净、无未推送提交、台账五类不变。按 `recon-wb107` 只读侦察的候选 A/B/C/D 并行开发：WB-107 I03 `taskSchemaReceipt` 严格门前端投影接进 `public/nova/evidence-workbench.mjs`；WB-108 `timingBreakdown.hooks[]` / `diagnosticIssues.groups[]` 逐项明细接进 `public/nova/terminal-workbench.js`；WB-109 `dtlDataReceiptReadiness.rows[]` 逐行段接进 `public/nova/operations.js`；WB-110 `finalEvaluation80.runEvidence80p` 只读接线接进 `public/assets/complete-workbench.js`。四项均为既有能力接进原真实用户路径，无独立函数/测试/文档式完成声明，未新增接口/请求/定时器/阈值/状态枚举/控件/写入/第二套引擎，未改正式权重、风险门、试验预算、预注册、历史冻结档或正式签收状态。候选 E（`strategy-registry-coverage.js` 为 IN 闭包，改动会变 implementationFingerprint）与 B/C/D 的须先裁决变体按原条件保留，本批不派发。

必要取舍：四项均以严格合同门 + fail-closed 未知块为边界，门不符不补零、不伪造已核验/已裁定/已送达。WB-107 硬约束「仅在 `Object.hasOwn(result,'taskSchemaReceipt')` 时条件 push 第 4 块」与 WB-95 既有 `receipt()` 夹具仅 3 键冲突，按真实测试合同处理：最小 6 行夹具/断言同步让夹具复刻 WB-94/WB-104 同一次回复必带两字段，不删断言、不放宽门，`baseline.length===2`、`slice(0,2)`、`walk` 与纯函数断言全部保留。WB-108 严格门逐项复刻 `projectTimingBreakdown` / `projectRuntimeIssues` 口径，三态非 observed 不补造 hooks 行，stamp 去重键与两既有 Gate 未改。WB-109 自建 17 键 / 逐行 14 键严格门，合法才 `slice(0,128)` 七列展示，不符整段待核验、空 rows 只读提示；同步既有测试时仅把 WB-99 七列/三行门 scoped 到原 gaps 表并补定值断言，`HEAD_BASELINE`/`HEAD_REQUESTS`/deepEqual 语义完全保留。WB-110 固定标注「可追溯投影不等于独立验收通过；来源真实性、真实执行及独立效果仍须原验收证据」静态保留，既有 display 测试 fixture 不含 `finalEvaluation80`，新 renderer 收到 undefined 即 return，0 行同步。

诊断实现指纹：四项均无 implementationFingerprint 变化、无 policyFiles 预注册算法源码指纹失效。实测闭包 456 文件、fingerprint `8ed5dc7bd7c793171d32289dec05b37299995da2e168d3bbb088a91c0a57aba4`、闭包内 public 文件 0，四份名单（policyFiles 16、SEEDS 26、research-workspace.js:15 files 24、signal-rule-manifest.js:5 FILES 25）均不含本批落点；`buildSignalRuleSourceManifest` 25 文件 / complete / `367a8d1b…` 未变；`server.js` 与任何 IN 闭包文件字节未改，四个新测试内含「诊断实现指纹 456 文件与四份名单冻结」断言且全绿，旧诊断不需重跑。UNIFIED-09 登记的 WB-87 指纹变化保持原状、未绕过。

主代理统一复验：4 个新增测试组合 32/32/0、0 skipped；各代理红→绿 0/9→9/9、1/6→6/6、2/9→9/9、1/8→8/8；主代理另以 HEAD 覆盖 4 个生产文件做统一红态 32/4/28（28 项失败）→ 恢复绿态 32/32/0，恢复后 `git diff --stat` 与批前逐字一致。相邻组合主代理独立复跑：WB-107 定向 5 文件 26/26/0（`.baseline-wb105` 基线同 26/26/0）、宽组合 38/29/9 失败编号 [1,8,9,10,11,13,15,16,18] 为既有 0700 门且与基线逐条一致、withNewTest 35/35/0；WB-108 九文件 97/95/2[66,71]，HEAD 覆盖对照同为 [66,71]、独立基线 87/87/0、既有两测试 12/12 全绿；WB-109 七文件改前/改后同为 51/46/5[27,37,41,43,48]、加新测试 60/55/5 仅 +9 位移、`.baseline-wb105` 六文件基线 41/38/3 前三项 [27,37,41] 逐条一致；WB-110 八文件 50/50/0（改前 42/42/0）、额外 6 harness 28/27/1 唯一失败编号 4 与基线一致。C37 86/62/24、C03 40/33/7 与 HEAD 独立基线失败编号逐条一致；`npm run check` failures=[]、`git diff --check`=0、10 个代码文件语法检查全通过，6 个已跟踪文件共 386 insertions/13 deletions。既有 Windows 0700/0600、symlink、util-linux flock、目录 fsync、私有配置与锁、隔离 HTTP/私有夹具超时、studio fixture 与间歇性网络集中登记保留，条件跳过不计通过。

如实登记非阻断事项：`[66,71]` 为 `tests/tianshu-readiness-trace-text.test.mjs` 既有自指基线门（HEAD 的 tianshu.html 已含 WB-106 `traceSuffix`）；`[27,37,41,43,48]` 为既有 HEAD 漂移门与 WB-106 登记失败；`[4]` 为 `complete-workbench-descriptive-research-ui.test.js:189` 要求工作树相对 `git show HEAD` 的 historicalSelection 有新增文本；均与本批无关、不擅自修改、未跳过、不计通过。主代理统一红态 trap 因 `cd` 后相对路径失效导致一次备份恢复失败，立即用绝对路径恢复并复跑绿态后继续，未污染在途成果，属复核过程事件非业务缺陷。

下一批备料与保留阻塞：最新 Phoenix《A股复盘工作台-技术交接-完整版-20261224.txt》对照任务已到达，按用户「保留其他代理有效改动、不重复开发、每批真实验证后正常上传」规则，本批正常提交推送后转入交接文件只读核查、四个市场文件与真实业务消费者核查、字段映射与消费链补齐；九项评分只作候选策略研究，多交易日样本外回测/交易成本/可成交性验证前不正式使用，禁止缺失补零与固定 3% 亏损承诺，本人筛选总市值口径仍为沪深主板 50 至 150 亿元且不得与流通市值混用。仍须先裁决名单/指纹代价者：`core-C3` classifyFrozenReview（daily-pick-review.js IN 闭包、implementationFingerprint 必变）、`core-C4` identityReconciliation（server.js 在 signal FILES(25) 名单首位）、`core-C5` reviewEvidenceTransition（需追加只读截点参数）；80.e 上游口径差异与既有三项名单/指纹代价候选（public-stock-history.js 外层 receipt、research-explanation-contract 接 validateResearchOutput、quoteSsot 第五健康族）及 `recon-wb107` 候选 E 仍按原条件保留。未跑完整 Linux 回归/真实双角色/真机/发布兼容；盘中 8 项与 42 项外部阻断按原条件处理。C03/C37 未签收，1229 项五类不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-105～106 两项真实业务增量（台账差集回执与第三链只读文本）

父提交 `5adcd247`。两批证据依次为 [105](V6_BO/docs/validation/workbuddy-final-evaluation-ledger-diff-20261224.json)、[106](V6_BO/docs/validation/workbuddy-tianshu-readiness-trace-text-20261224.json)，统一复验见 [UNIFIED-14](docs/validation/workbuddy-staged-uniform-recheck-20261224-13.json)。本批批前 `git ls-remote` 与本地同为 `5adcd2478188bec47b881990f4af2a9d54878d28`、工作树干净、无未推送提交、台账五类不变；按 UNIFIED-13 已登记的下批首项备料 `core-C2` 与 `UI-C5` 只读文本版直接开发，未重新侦察：WB-105 把 80 台账差集回执接进原 `runCompleteWorkbench` 的 `finalEvaluation80`；WB-106 把 `timingBreakdown`/`diagnosticIssues` 状态接进第三条前端链 `tianshu.html` 的 `readinessText`。两项均为既有能力接进原真实用户路径，无独立函数/测试/文档式完成声明，未新增接口/请求/定时器/阈值/状态枚举/第二套引擎，未改正式权重、风险门、试验预算、预注册、历史冻结档或正式签收状态。

必要取舍：两项均以严格合同门 + fail-closed 未知块为边界，门不符不补零、不伪造已核验/已裁定/已送达。WB-105 复用既有 `readLedgerProjection()` 默认目录只读投影（约 1.5MB 仓库内既有真实原档，实测 11/12/14ms、无超时），不新增端点/请求/定时器/payload 入参/写入；13 键顶层 allowlist 逐项校 canonicalValidator 固定串、三计数、两 id 数组去重、issues 码形、consistent===clean 且空输入绝不算一致、sourceFiles 恰为两文件名，合法才投影 15 键只读回执，不符整块 unknown + 可核原因，不自动修改 accepted。原档实测 452 条件 / 51 未验收 / 51 剩余行 / consistent=true / 两差集与 issues 皆空，未用合成数据冒充公开行情或台账结论。WB-106 既有返回串前缀逐字不变，只在 `projection.status==='observed'` 且 trace 合规时追加两状态只读文本，null 一律「待核验」、invalid-evidence 写「证据非法」，不写 active/dropped/evicted、不补零、不写认证/送达/健康/成功结论。

诊断实现指纹：两项均无 implementationFingerprint 变化、无 policyFiles 预注册算法源码指纹失效。实测闭包 456 文件、fingerprint `8ed5dc7bd7c793171d32289dec05b37299995da2e168d3bbb088a91c0a57aba4`、闭包内 public 文件 0，四份名单（policyFiles 16、SEEDS 26、research-workspace.js:15 files 24、signal-rule-manifest.js:5 FILES 25）均不含本批落点；`buildSignalRuleSourceManifest` 25 文件 / complete / `367a8d1b…` 未变；`acceptance-ledger-validator.js`、两份原档、src/server、server.js、scripts 与任何 IN 闭包文件字节未改，`assertDiagnosticImplementationFingerprint` 通过、旧诊断不需重跑。UNIFIED-09 登记的 WB-87 指纹变化保持原状、未绕过。

主代理统一复验：2 个新增测试组合 16/16/0、0 skipped；各代理红→绿 1/6→6/6、3/10→10/10，恢复 cmp 逐字一致；主代理另以 HEAD 覆盖 3 个已跟踪文件做统一红态 16/4/12 → 恢复绿态 16/16/0。相邻组合：WB-105 7 文件 47/45/2、6 文件既有子集 41/39/2 与 `.baseline-wb100` 同为 ID [39,40]（'研究目录须为0700'），既有四键断言组合 16/16/0；WB-106 改前/改后 42/41/1[42]、加新测试 52/51/1[42]，主代理 5 文件组合与 `.baseline-wb105` 同为 42/41/1、唯一失败 #42 一致。C37 86/62/24、C03 40/33/7 与 HEAD 独立基线失败编号逐条一致；`npm run check` failures=[]、`git diff --check`=0、3 个 JS/MJS 文件语法检查全通过、tianshu.html 两个内联 <script> 块（修复版与 HEAD 版）各经 node --check 通过，3 个已跟踪文件共 52 insertions/2 deletions（含 `final-evaluation-80de-projections.test.js` EXISTING_KEYS 13→14 精确键断言同步，属真实测试合同变更非环境门）。既有 Windows 0700/0600、symlink、util-linux flock、目录 fsync、私有配置与锁、隔离 HTTP/私有夹具超时、studio fixture 与间歇性网络集中登记保留，条件跳过不计通过。

如实登记两项非阻断事项：唯一相邻失败 #42 为 `tests/readiness-worker-admission-frontend-readout.test.mjs:346`『两处生产改动剥离后与 HEAD 逐字一致』的既有 HEAD 漂移门（该测试剥离 WB-101 块后与 git show HEAD 比对，当前 HEAD 已含该块），红态与 HEAD 独立基线同样失败，与本批无关、不擅自修改；WB-106 额外定向补跑 `tests/tianshu-ui-integration.test.js` + `tests/tianshu-session-http.test.js` 被宿主 'Hook operation cancelled' 取消，属非必需组合、未计通过、未掩盖。

下一批备料与保留阻塞：`recon-wb107` 只读侦察在途（明确排除本批两落点、已改的 `readiness-diagnostics.mjs` 及全部须先裁决项），结果不计入本批验收。仍须先裁决名单/指纹代价者：`core-C3` classifyFrozenReview（daily-pick-review.js IN 闭包、implementationFingerprint 必变）、`core-C4` identityReconciliation（server.js 在 signal FILES(25) 名单首位）、`core-C5` reviewEvidenceTransition（需追加只读截点参数、依赖部分满足）。80.e 上游口径差异与既有三项名单/指纹代价候选（public-stock-history.js 外层 receipt、research-explanation-contract 接 validateResearchOutput、quoteSsot 第五健康族）仍按原条件保留。未跑完整 Linux 回归/真实双角色/真机/发布兼容；盘中 8 项与 42 项外部阻断按原条件处理。C03/C37 未签收，1229 项五类不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-100～104 五项真实业务增量（前端零消费者清零、门控回执与 I03 任务模式）

父提交 `e143864`。五批证据依次为 [100](V6_BO/docs/validation/workbuddy-terminal-workbench-market-publication-20261224.json)、[101](V6_BO/docs/validation/workbuddy-readiness-worker-admission-frontend-20261224.json)、[102](V6_BO/docs/validation/workbuddy-research-strategy-registry-readout-20261224.json)、[103](V6_BO/docs/validation/workbuddy-intelligence-model-history-candidates-20261224.json)、[104](V6_BO/docs/validation/workbuddy-research-interaction-task-schema-20261224.json)，统一复验见 [UNIFIED-13](docs/validation/workbuddy-staged-uniform-recheck-20261224-12.json)。本批批前 `git ls-remote` 与本地同为 `e143864e1b19cff2b990bf7f82cb4373258b2804`、工作树干净、无未推送提交、台账五类不变；UNIFIED-12 登记的备料清零后重新派两路只读侦察（recon-wb100-ui 前端链 5 候选、recon-wb100-core 后端/core 链 5 候选，后者编号统一前缀 core-C* 消歧，两路落点无重叠），筛 5 项依赖已满足、文件所有权两两不相交、零指纹代价者并行开发：WB-100 `runtimeTrace.marketPublicationTiming` 接进原终端工作台；WB-101 worker-budget extra 八项门控回执接进系统就绪前端投影与面板；WB-102 strategies 五键纯投影接进原研究页；WB-103 `modelHistory.candidates` 逐候选明细接进智能中心 L2；WB-104 I03 `createResearchTaskSchema` 只读回执接进原研究交互 HTTP 回执链。全部为既有能力接进原真实用户路径或原 HTTP/workbench 回执链，无独立函数/测试/文档式完成声明，未新增接口/请求/定时器/阈值/状态枚举/第二套引擎，未改正式权重、风险门、试验预算、预注册、历史冻结档或正式签收状态。

必要取舍：五项均以严格合同门 + fail-closed 未知块为边界，门不符不补零、不伪造已核验/已裁定/已送达。WB-100 严格口径下 clockBasis 仅 observed、不可用时四计数与两百分位全 null，故后端「原始回执合法但零配对样本」投影（status=not-observed 且带 clockBasis 与计数）前端 fail-closed 显示「未知 · 可核原因」，已在单项证据 gate.strictnessNote 登记；stamp 用 `JSON.stringify([...schedule])+JSON.stringify(publication)` 保留 WB-97 字面子串，只读段用 h5 避免改变既有 h4 顺序断言。WB-101 投影挂 `resources.workerAdmission` 而非新增顶层键，保持既有 `Object.keys(...).length===15` 三处断言与 HEAD 冻结基线逐字不变；面板段落落在 WB-99 允许的可变区间末尾。WB-102 待 C/QS 裁定明写、不列收益排名；:989/:990 既有调用与渲染顺序逐字不动。WB-103 因 WB-98 既有测试逐字断言 block 内 table 数==1 且 L2 全部 details 标题序列，采用 detail + h('dl') 的 dt/dd 结构并复用已过滤标题，不新增 table 标签或 details 标题，是唯一与硬约束兼容的纯新增落点；纯门模块 model-history-readout.mjs 未改。WB-104 硬编码声明式配置不从请求体读取，I03 validate 结果绝不用作正式准入或拒绝依据，正式门八行逐字断言通过，「通过校验仅代表结构合法；研究结论仍须证据绑定（I01）与逐字段认证（I02）」原串语义保留；新增第二个只读字段后同步 `tests/research-interaction-reverse-evidence-wiring.test.js` 三处精确键断言，rest 严格 deepEqual 与 detail/before 断言全部保留，属真实测试合同变更而非放宽门禁。

诊断实现指纹：五项均无 implementationFingerprint 变化、无 policyFiles 预注册算法源码指纹失效。实测闭包 456 文件、fingerprint `8ed5dc7bd7c793171d32289dec05b37299995da2e168d3bbb088a91c0a57aba4`、闭包内 public 文件 0，四份名单（policyFiles 16、SEEDS 26、research-workspace.js:15 files 24、signal-rule-manifest.js:5 FILES 25）均不含本批落点；`buildSignalRuleSourceManifest` 25 文件 / complete / `367a8d1b…` 未变；runtime-trace.js、strategy-registry-coverage.js、fayo-research-governance.js、worker-admission-budget.js、research-task-contract.js 等 IN 闭包/生产者文件与 server.js 字节未改，`assertDiagnosticImplementationFingerprint` 通过、旧诊断不需重跑。UNIFIED-09 登记的 WB-87 指纹变化保持原状、未绕过。

主代理统一复验：5 个新增测试组合 36/36/0、0 skipped；各代理红→绿 0/5→5/5、4/10→10/10、1/5→5/5、2/7→7/7、1/9→9/9，恢复 cmp 逐字一致；主代理另以 HEAD 覆盖 6 个生产文件做统一红态 36/8/28 → 恢复绿态 36/36/0。相邻组合：WB-100 8 文件 87/87/0 与基线一致（加新测试 92/92/0）、WB-101 7 文件 44/35/9 失败名称逐条一致、WB-102 8 文件 50/47/3 编号 #4/#48/#49 一致、WB-103 8 文件 79/74/5 与独立基线 72/67/5 编号 6/7/9/12/13 一致、WB-104 7 文件 29/20/9 与 `.baseline-wb100` 编号逐条一致（最终 5 文件定向 26/26/0）。C37 86/62/24、C03 40/33/7 与 HEAD 独立基线失败编号逐条一致；`npm run check` failures=[]、`git diff --check`=0、12 个代码文件语法检查全通过，7 个已跟踪文件共 393 insertions/9 deletions。既有 Windows 0700/0600、symlink、util-linux flock、目录 fsync、私有配置与锁、隔离 HTTP/私有夹具超时、studio fixture 与间歇性网络集中登记保留，条件跳过不计通过。

下一批备料与保留阻塞：下批首项 `core-C2` 80 台账差集回执（`remainingLedgerDiff`/`readLedgerProjection` 接进 `src/core/complete-workbench.js:291-294`，OUT 闭包零指纹；pure 版不新增读取，目录版会新增两个私有台账文件读取须先裁决；需同步 `tests/final-evaluation-80de-projections.test.js` 的 EXISTING_KEYS/ALL_KEYS 与 Object.keys 精确断言、`tests/dtl-final-evaluation-consumer.test.js:9-17`）；`UI-C5`（timingBreakdown/diagnosticIssues 明细在 tianshu.html 第三条前端链缺失）只做只读文本依赖已满足，做 groups/rows 明细须与 WB-101 同文件串行。须先裁决名单/指纹代价者：`core-C3` classifyFrozenReview（daily-pick-review.js IN 闭包、implementationFingerprint 必变、旧诊断 fail-closed 需重跑）、`core-C4` identityReconciliation（server.js 在 signal FILES(25) 名单首位）、`core-C5` reviewEvidenceTransition（需追加只读截点参数、依赖部分满足）。80.e 上游口径差异与既有三项名单/指纹代价候选（public-stock-history.js 外层 receipt、research-explanation-contract 接 validateResearchOutput、quoteSsot 第五健康族）仍按原条件保留。未跑完整 Linux 回归/真实双角色/真机/发布兼容；盘中 8 项与 42 项外部阻断按原条件处理。C03/C37 未签收，1229 项五类不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-97～99 三项真实业务增量（调度回执、治理历史与注册缺口逐项）

父提交 `df63e2e`。三批证据依次为 [97](docs/validation/workbuddy-terminal-workbench-schedule-trace-20261224.json)、[98](docs/validation/workbuddy-intelligence-view-model-history-20261224.json)、[99](docs/validation/workbuddy-readiness-dtl-registry-gaps-20261224.json)，统一复验见 [UNIFIED-12](docs/validation/workbuddy-staged-uniform-recheck-20261224-11.json)。本批批前远端与本地同为 `df63e2e`（上一批网络恢复后已核对 git ls-remote / fetch tracking / GitHub API）、无未推送提交、台账五类不变；按 UNIFIED-11 已登记的 recon-wb97 前 3 候选直接开发：WB-97 把 `scheduleTrace` 顶层纯投影接进原终端工作台，WB-98 把 `governance.modelHistory` 接进智能中心 L2 治理面板，WB-99 把 `dtlRerunConsumerRegistry.gaps` 逐项接进系统就绪后端投影、前端投影与原面板并同步既有精确键断言。三项均为既有能力接进原真实用户路径，无独立函数/测试/文档式完成声明，未新增接口/请求/定时器/阈值/状态枚举/第二套引擎，未改正式权重、风险门、试验预算、预注册、历史冻结档或正式签收状态。

必要取舍：三项均以严格合同门 + fail-closed 未知块为边界，门不符不补零、不伪造已核验/已裁定/已送达。WB-97 逐项复刻 projectScheduledTrace 的 9 顶层/15 任务键白名单与 11 种调度状态、过期语义与 stale 形状，固定标注不等于业务成功或生产健康认证、外部监督未认证、不构成交易或通知依据，并把 schedule 纳入 stamp 去重键保证新回执变化能刷新。WB-98 保留 WB-79/WB-82 条件渲染语义，approved 逐项校 64hex 指纹与 approvedAt≤now 且≤governance.asOf，candidates 仅展示条数（逐候选明细需另立合同），不写权重认证或晋级结论。WB-99 七键 allowlist 逐项校 key/conditionIds/owner/kind/missingActions（仅 consume/withdraw、长度 1 或 2）/gap 固定串/resolution 固定串与算术，任一不符整个 registry 保持 null；空 gaps 不补造行，registry=null 逐项「待核验」。真实注册表当前 17/17 全注册、gaps=[]，线上暂时走「空缺口」只读提示，逐行表由合规 gaps 到达时生效。

诊断实现指纹：三项均无 implementationFingerprint 变化、无 policyFiles 预注册算法源码指纹失效。实测闭包 456 文件、fingerprint `8ed5dc7bd7c793171d32289dec05b37299995da2e168d3bbb088a91c0a57aba4`、闭包内 public 文件 0，四份名单（policyFiles 16、SEEDS 26、research-workspace.js:15 files 24、signal-rule-manifest.js:5 FILES 25）均不含本批落点；runtime-trace.js、dtl-rerun-schedule.js、fayo-research-governance.js 等 IN 闭包文件与 server.js 字节未改，`assertDiagnosticImplementationFingerprint` 通过、旧诊断不需重跑。UNIFIED-09 登记的 WB-87 指纹变化保持原状、未绕过。

主代理统一复验：3 个新增测试组合 21/21/0、0 skipped；各项红→绿 7/7→0/7→7/7、7/7→0/7→7/7、27/26/1→27/16/11→27/26/1，恢复后 cmp 逐字一致；WB-97 三文件组合 43/43/0，WB-98 组合 19/19/0，WB-99 四文件组合唯一失败 #27 为 `system-readiness-dtl-rerun-registry.test.js:108` 的 HEAD 既有基线断言 bug（WB-91 阶段已登记同一条，红态 HEAD 生产文件状态同样失败），如实登记、不擅自修改、条件跳过不计通过。C37 86/62/24、C03 40/33/7 与 HEAD 独立基线失败编号逐条一致；`npm run check` failures=[]、`git diff --check`=0、11 个代码文件语法检查全通过，7 个已跟踪文件共 195 insertions/14 deletions。既有 Windows 0700/0600、symlink、util-linux flock、目录 fsync、私有配置与锁、隔离 HTTP/私有夹具超时、studio fixture 与间歇性网络集中登记保留，条件跳过不计通过。

本批新登记的小缺口与保留阻塞：`marketPublicationTiming` 仍 public 0 消费；`readiness-diagnostics.mjs` 未纳入 scheduleTrace；`modelHistory.candidates` 逐候选明细需另立合同；WB-97 时效基准用 result.asOf，客户端时钟偏差需外部监督确认。80.e 上游口径差异、C4（public-stock-history.js 外层 receipt，IN 闭包字节变更）、C3（research-explanation-contract 接 validateResearchOutput 会令闭包 456→457）、第五健康族（落点 server.js 在 signal FILES(25) 名单内）仍按原条件保留，须先裁决名单/指纹代价。未跑完整 Linux 回归/真实双角色/真机/发布兼容；盘中 8 项与 42 项外部阻断按原条件处理。C03/C37 未签收，1229 项五类不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-95～96 两项真实业务增量（上下游缺口闭合）

父提交 `f2b5fda`。两批证据依次为 [95](docs/validation/workbuddy-evidence-workbench-reverse-evidence-20261224.json)、[96](docs/validation/workbuddy-environment-strategy-registry-readout-20261224.json)，统一复验见 [UNIFIED-11](docs/validation/workbuddy-staged-uniform-recheck-20261224-10.json)。本批先核对远端/台账/本地未推送成果：`9ac1290..f2b5fda` 共 11 条未推送提交与 136K 保底 bundle 完整，HTTPS 通道仍为已登记网络阻塞；再按 UNIFIED-10 已登记的 2 项真实上下游缺口直接开发：WB-95 把 `reverseEvidenceContract` 只读 verdict 接进原证据工作台 `researchLayerDetails`；WB-96 把 `environmentStrategyMatrix80d` / `allStrategyEvaluation80e` 两字段接进原研究页 `renderReport`。两项均为既有能力接进原真实用户路径，无独立函数/测试/文档式完成声明，未新增接口/请求/定时器/阈值/状态枚举/第二套引擎，未改正式权重、风险门、试验预算、预注册、历史冻结档或正式签收状态。

必要取舍：两项均以严格合同门 + fail-closed 未知块为边界，门不符不补零、不伪造已核验/已裁定/已送达；WB-95 只在字段存在时条件 push 以兼容旧回执/旧客户端，consistent 不写成无风险或已认证高置信，I05 固定标注为离线合同、不认证置信度、不做风险准入或交易放行；WB-96 两字段各自独立 fail-closed，unknown/formed:false 不列 matrix/rows，descriptive-only 才展示逐格/逐叶明细，completeness 明确写待归属方裁定、不产出排名/晋级/交易/通知结论。WB-95 核实前端 get() 仅做 noWrite 检查、字段可达，无需改后端；WB-96 测试用 import.meta.url 解析根，无 cwd 依赖。

诊断实现指纹：两项均无 implementationFingerprint 变化、无 policyFiles 预注册算法源码指纹失效。实测闭包 456 文件、fingerprint `8ed5dc7bd7c793171d32289dec05b37299995da2e168d3bbb088a91c0a57aba4`、闭包内 public 文件 0，四份名单（policyFiles 16、SEEDS 26、research-workspace.js:15 files 24、signal-rule-manifest.js:5 FILES 25）均不含本批生产文件，`assertDiagnosticImplementationFingerprint` 通过、旧诊断不需重跑。UNIFIED-09 登记的 WB-87 指纹变化保持原状、未绕过。

主代理统一复验：2 个新增测试组合 13/13/0、0 skipped；各项红→绿为 6 项 6/6→0/6→6/6、7 项 7/7→0/7→7/7，恢复后 cmp 逐字一致；WB-95 的 4 个既有相关测试 38/38，WB-96 的 4 文件组合 27/27、13 文件组合 111/109/2（2 个既有 fayo-product-contract.test.js 基线失败，HEAD 上同样 0/2）；C37 86/62/24、C03 40/33/7 与 HEAD 独立基线失败编号逐条一致；`npm run check` failures=[]、`git diff --check`=0、4 个代码文件 node --check 全通过，2 个生产文件共 286 insertions/0 deletions。既有 Windows 0700/0600、symlink、util-linux flock、目录 fsync、私有配置与锁、隔离 HTTP/私有夹具超时、studio fixture 与间歇性网络 502/schannel 集中登记保留，条件跳过不计通过。

沿完整业务链核实并保留一处真实上游口径差异（非本批可修范围）：`src/core/final-evaluation-evidence.js:226-235` 的 leafEvaluations.status 为 `evaluated-on-supplied-history`|`unknown-insufficient-input` 且不含 evidenceHash/scope/samples，而 `src/core/strategy-registry-coverage.js:500 projectAllStrategyEvaluation` 只在 status==='evaluated' 且 evidenceHash 64hex、scope 非空时标 evaluated-descriptive，故真实 runCompleteWorkbench 链中 allStrategyEvaluation80e 恒 unknown（0 evaluated/43 pending-owner-ruling/11 unknown）。简单映射状态名会伪造评价凭据并产生 invalidEvaluations；修复需改 IN 闭包文件（implementationFingerprint 变化、旧诊断按 WB-87 先例 fail-closed 需重跑）或由归属方裁定 80.e 凭据来源。按「宁可诚实拒判、不填假数」与不越权原则保留阻塞，WB-93/WB-96 的 unknown fail-closed 展示即正确行为。

未跑完整 Linux 回归/真实双角色/真机/发布兼容；盘中 8 项与 42 项外部阻断按原条件处理。C03/C37 未签收，1229 项五类不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-89～94 六项真实业务增量（前端零消费者接线、双套口径闭环与合同适配）

父提交 `5939f03`。六批证据依次为 [89](docs/validation/workbuddy-eight-core-opportunity-workbench-readout-20261224.json)、[90](docs/validation/workbuddy-environment-matrix-research-readout-20261224.json)、[91](docs/validation/workbuddy-readiness-dtl-frontend-readout-20261224.json)、[92](docs/validation/workbuddy-risk-workbench-dedup-audit-frontend-20261224.json)、[93](docs/validation/workbuddy-final-evaluation-80de-projections-20261224.json)、[94](docs/validation/workbuddy-research-interaction-reverse-evidence-20261224.json)，统一复验见 [UNIFIED-10](docs/validation/workbuddy-staged-uniform-recheck-20261224-09.json)。本批先核对远端/台账/本地未推送成果（四个提交 `e1bcfd3`/`125ed46`/`351baae`/`5939f03` 与已验证 bundle），两路只读侦察识别 8 候选后筛 6 项依赖满足、文件所有权互不重叠者并行开发：WB-89 八大核心机会回执接进完整工作台渲染列表；WB-90 80.d 环境矩阵/研究路径/proofLimit 接进原研究页；WB-91 dtl 三项接进系统就绪前端投影与面板；WB-92 去重审计接进风险工作台「提醒与查看闭环」；WB-93 复用两个零消费者投影闭环 80.d/80.e 双套口径；WB-94 把 I05 四方向反证适配层接进研究 HTTP 回执。全部为既有能力接进原真实用户路径或原 workbench/HTTP 回执链，无独立函数/测试/文档式完成声明，未新增接口/请求/定时器/阈值/状态枚举/第二套引擎，未改正式权重、风险门、试验预算、预注册、历史冻结档或正式签收状态。

必要取舍：六项均以严格合同门 + fail-closed 未知块为边界，门不符不补零、不伪造已核验/已裁定/已送达/已去重；pending-owner-ruling 明确写「待归属方裁定，未裁定」，rankingAllowed 恒 false，未认证置信度、不产出排名/晋级/交易或通知结论。WB-93 的 IN 闭包文件 strategy-registry-coverage.js 字节未改、不新增可达依赖边；WB-94 的 confidence='high' 仅为 I05 所审等级而非置信度认证。WB-89 保留 research.html 默认载荷的 opt-in 语义与 WB-83 既有清理列表 deepEqual 边界。

诊断实现指纹：六项均无 implementationFingerprint 变化、无 policyFiles 预注册算法源码指纹失效。主代理与实现代理多次实测闭包 456 文件、fingerprint `8ed5dc7bd7c793171d32289dec05b37299995da2e168d3bbb088a91c0a57aba4`、闭包内 public 文件 0、currentResearchCodeFingerprint `9a6f65df…73c` 不变，四份名单（policyFiles 16、SEEDS 26、research-workspace.js:15 files 24、signal-rule-manifest.js:5 FILES 25）均不含本批生产文件，`assertDiagnosticImplementationFingerprint` 通过、旧诊断不需重跑。UNIFIED-09 登记的 WB-87 指纹变化保持原状、未绕过。另有两项侦察候选代价明确而暂不排批：I01 输出合同适配会令闭包 456→457 并改指纹、第五健康族唯一落点 server.js 在 signal FILES(25) 名单内会变更规则指纹，须先裁决。

主代理统一复验：6 个新增测试组合首轮 40/39/1，唯一失败为 WB-93 测试 root=process.cwd() 的 cwd 依赖（ENOENT lstat analysis.js），改为显式 V6_BO 根路径后仓库根与 V6_BO 目录单文件均 7/7、组合 40/40/0；该缺陷按真实测试缺陷修复，未作为条件跳过或环境门放行。各项红→绿分别为 6 项 1/5→6/0、7 项 0/7→7/0、7 项 0/7→7/0、7 项 0/7→7/0、7 项 1/6→7/0、6 项 0/6→6/0，恢复后均 cmp 逐字一致；C37 86/62/24、C03 40/33/7 与 HEAD 独立基线失败编号逐条一致；`npm run check` failures=[]、`git diff --check`=0、13 个代码文件 node --check 全通过，7 个生产文件共 633 insertions/3 deletions。既有 Windows 0700/0600、symlink、util-linux flock、目录 fsync、私有配置与锁、隔离 HTTP/私有夹具超时与间歇性网络 502/schannel 集中登记保留，条件跳过不计通过。

本批新登记两处真实上下游缺口留待下一批：`public/nova/evidence-workbench.mjs:262` 尚未展示 `reverseEvidenceContract.verdict`；WB-93 的 `environmentStrategyMatrix80d` / `allStrategyEvaluation80e` 两字段尚无逐字段前端展示，均未虚报已闭环。未跑完整 Linux 回归/真实双角色/真机/发布兼容；盘中 8 项与 42 项外部阻断按原条件处理。C03/C37 未签收，1229 项五类不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-86～88 三项真实业务增量（最终评价、调度预检与风险工作台回执）

父提交 `9ac1290`。三批证据依次为 [86](docs/validation/workbuddy-data-factor-increment-research-readout-20261224.json)、[87](docs/validation/workbuddy-daily-pick-horizon-precheck-wiring-20261224.json)、[88](docs/validation/workbuddy-risk-workbench-dedup-audit-20261224.json)。本批按用户要求先 `git fetch`/`git ls-remote` 核远端与本地 HEAD、复核总任务书与正式台账五类、盘点本地未推送成果（工作树干净）；再按 UNIFIED-08 已登记的 3 项备料直接开发：WB-86 把 `dataFactorIncrement80j` / `incrementalStudy` / `runEvidence80p` 最终评价只读回执接进原研究页 renderReport；WB-87 把 `pickReviewHorizonPrecheck` 到期 horizon 预检接进 15s 真实调度链（worker 复用同一次日历/名册/时点，runtime 精确 allowlist + fail-closed 并进 status()）；WB-88 把 `notification-dedup-audit` 预留去重只读审计接进风险工作台 report.runtime。未新增接口/请求/定时器/阈值/状态枚举/第二套引擎，未改正式权重、风险门、试验预算、预注册、历史冻结档或正式签收状态。

必要取舍：WB-86 的 unknown 保留 reason/missingKinds 不补零，descriptive-only 才列配对指标，16 类伪造整段未知，`factor-shadow-evolution.js`（policyFiles(16)+闭包内）字节未变。WB-87 精确 allowlist 排除外部定时器声明与 executed/traded 状态，不符保持 null、try/catch fail-closed，既有 sweep/冻结/复盘判定逐字不动。WB-88 复用同一次 alertView 与 now、无第二读取，cooldownCoverage 保持 unknown，无预留时 verdict 全 unknown 不补零。

诊断实现指纹变化（本批唯一例外，如实登记）：WB-87 落点 `src/server/research-workspace-job.js` 在 455 文件诊断闭包内，:212 新增 `require('../core/pick-review-precheck')` 使 `src/core/pick-review-precheck.js` 进入闭包，闭包 455→456、implementationFingerprint `5256ca6ab92f78c6660e3b0ffdef1db001913f73f94cde208ea0dc146c040356` → `8ed5dc7bd7c793171d32289dec05b37299995da2e168d3bbb088a91c0a57aba4`。实测 `assertDiagnosticImplementationFingerprint(旧值)` 抛 DIAGNOSTIC_IMPLEMENTATION_UNAVAILABLE：旧诊断复用按 intelligence-evolution.js:352 既有 fail-closed 需重跑。这与 factor-candidate-prereg.js 的 policyFiles 预注册算法源码指纹失效不同；未改 policyFiles 名单、intelligence-evolution.js 或任何 SEEDS 去『修复』指纹，也未跑诊断复用来绕过。WB-86/88 生产文件均 OUT 闭包，互换 HEAD/修复版两次指纹相同。

主代理统一复验：3 个新增测试 18/18、0 skipped；统一红态覆盖 4 个已跟踪生产文件得 1/18（17 fail），恢复后 cmp 逐字验证并复跑 18/18/0；十二文件相邻大组合与 HEAD `9ac1290` 独立基线工作树同为 93/50/43（失败编号 11-26、32、34、59、72-93 共 43 项逐条一致）；C37 86/62/24、C03 40/33/7 失败编号逐条一致；`npm run check` failures=[]、`git diff --check=0`。既有 Windows 0700/0600、symlink、util-linux flock（22 项）、目录 fsync、私有配置与锁、隔离 HTTP/私有夹具超时与间歇性网络 502 集中登记保留，条件跳过不计通过。

未跑完整 Linux 回归/真实双角色/真机/发布兼容；盘中 8 项与 42 项外部阻断按原条件处理。C03/C37 未签收，五类数量不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-81～85 五项真实业务增量（缺陷闭环、零消费者接线与就绪链）

父提交 `28df3d3`。五批证据依次为 [81](docs/validation/workbuddy-etf-monthly-partial-archive-fix-20261224.json)、[82](docs/validation/workbuddy-attempt-coverage-l2-readout-20261224.json)、[83](docs/validation/workbuddy-pattern-environment-workbench-readout-20261224.json)、[84](docs/validation/workbuddy-dtl-rerun-readiness-registry-20261224.json)、[85](docs/validation/workbuddy-notification-identity-review-wiring-20261224.json)。本批先按用户要求核远端/本地 HEAD 同为 `28df3d3`、台账五类不变、无未推送提交；上一批备料清零后派两路只读侦察（前端只读消费者缺口 / 后端链接线缺口），筛出 5 项依赖已满足且文件所有权互不重叠者直接开发：WB-81 修 `etf-monthly-facts.mjs:4` 的 archiveStatus 白名单过严真实缺陷（合法 partial 档案仍带已核验相邻月行却被整块丢弃）；WB-82 把 `factorAttemptCoverageReadout` 接进智能中心 L2；WB-83 把 `patternEnvironmentQuality` 接进完整工作台；WB-84 把 `dtlRerunRegistryReport` 注册完整度接进正式系统就绪面；WB-85 把 `reconcileNotificationIdentities` 身份级只读对账接进推送复盘日报唯一写者。未新增接口/请求/阈值/状态枚举/第二套引擎，未改正式权重、风险门、试验预算、预注册、历史冻结档或正式签收状态。

必要取舍：WB-81 只给 available/partial 放行且沿用逐行校验与 flags 门，不给四个非就绪枚举放行、不把 partial 表述为完全通过核验。WB-82 沿用 WB-79 条件渲染保护旧夹具整树文本合同，可选指纹不臆造。WB-83 三处新增剥离后全文与 HEAD 逐字一致，invalid 与字段篡改一律整段未知而非补零。WB-84 懒 require 防循环 + 严格白名单与一致性算术 fail-closed null，闭包内 `dtl-rerun-schedule.js` 字节未变、未改名单内 server.js。WB-85 未读源不传、干净夹具 matched 恒 0 不伪造，写前合同门不符写 null，fsync/原子写与既有 samples/summary 合同未动。

主代理统一复验：5 个新增测试 28/28、0 skipped；统一红态覆盖 5 个已跟踪生产文件得 8/28（20 fail），恢复后 cmp 逐字验证并复跑 28/28/0；十九文件相邻大组合与 HEAD `28df3d3` 独立基线工作树同为 155/134/21（失败编号 8,12,14,15,16,17,18,19,20,21,22,25,26,35,74,75,76,124,128,135,155 逐条一致）；C37 86/62/24、C03 40/33/7 失败编号逐条一致；`npm run check` failures=[]、436 前端模块通过、`git diff --check=0`。实测 implementationFingerprint 两树同为 `5256ca6a…`、闭包 455 文件不变，四份名单均不含本批生产文件，闭包内被调用的三个文件字节未改，旧诊断复用不受影响、无需重跑。既有 Windows 0700/0600、symlink、flock、fsync EPERM、目录 fsync、私有配置与锁、隔离 HTTP/私有夹具超时与间歇性网络 502 集中登记保留，条件跳过不计通过。

未跑完整 Linux 回归/真实双角色/真机/发布兼容；盘中 8 项与 42 项外部阻断按原条件处理。C03/C37 未签收，五类数量不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-78～80 三项真实业务增量（真实缺陷闭环与只读展示）

父提交 `566500c`。三批证据依次为 [78](docs/validation/workbuddy-live-market-flat-reply-judgment-20261224.json)、[79](docs/validation/workbuddy-industry-horizon-frontend-readout-20261224.json)、[80](docs/validation/workbuddy-deep-risk-lifecycle-readout-20261224.json)。本批按用户要求先 `git fetch`/`git ls-remote` 核对远端与本地 HEAD、复核总任务书与正式台账五类、盘点本地未推送成果并保留三个并行代理互不重叠的 9 个有效改动；再自动识别上一批登记的下一批备料（依赖已满足）直接开发。WB-78 沿完整业务链追踪并闭合一个真实前端缺陷：/api/research/live-market 扁平回执被 `research-workbench.js:247` 的 `data.analysis||data.result||{}` 丢弃，导致原研究页四卡/候选交集/风险证据全显「不可用」；grep 全仓确认唯一前端消费者，故修复落在该点即闭合，不改服务端正式回执合同，同时把既有 `projectMarketJudgment` 同源纯投影经只读桥接进原页面。WB-79 把 `governance.industryHorizonReadout` 接进智能中心 L2；WB-80 把深研 lifecycle 六态与四级 condition 接进 `renderDeepRiskObservations`。未新增接口/请求/阈值/状态枚举/第二套引擎，未改正式权重、风险门、试验预算、预注册、历史冻结档或正式签收状态。

必要取舍：WB-78 保留 analysis/result 两种既有形态优先，只在 ok===true 且两者缺失时兜底扁平顶层，避免误把失败回执当研究结论；桥缺失时可选链守卫使原流程逐字不变。WB-79 生产者合法回执不自带 readout.schemaVersion，按「缺省或 ===1」校验以免真实夹具一律未知；字段完全不存在时不渲染新块以保护 WB-72 整树文本合同，字段存在但不符合同仍一律整块未知。WB-80 以六态全 null 为合法强约束，六态未确认不等于未发生或已发生。

主代理统一复验：3 个新增测试 16/16、0 skipped；统一红态覆盖 4 个已跟踪生产文件得 3/16，恢复后 16/16/0 且 cmp 逐字验证；十五文件相邻组合与 HEAD `566500c` 独立基线工作树同为 136/124/12（失败编号 25,26,44,45,46,48,51,55,56,57,58,64 逐条一致）；C37 86/62/24、C03 40/33/7 失败编号逐条一致；`npm run check` failures=[]、435 前端模块通过、`git diff --check=0`。实测 implementationFingerprint 两树同为 `5256ca6a…`、闭包 455 文件不变，四份名单均不含本批生产文件，旧诊断复用不受影响、无需重跑。既有 Windows 0700/0600、symlink、flock、目录 fsync、隔离 HTTP/私有夹具超时与间歇性网络 502 集中登记保留，条件跳过不计通过。

未跑完整 Linux 回归/真实双角色/真机/发布兼容；盘中 8 项与 42 项外部阻断按原条件处理。C03/C37 未签收，五类数量不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-74～77 四项真实业务增量（治理回执与只读展示）

父提交 `44658d5`。四批证据依次为 [74](docs/validation/workbuddy-risk-center-governance-readout-20261224.json)、[75](docs/validation/workbuddy-research-records-cost-stress-readout-20261224.json)、[76](docs/validation/workbuddy-complete-workbench-descriptive-research-20261224.json)、[77](docs/validation/workbuddy-attempt-coverage-governance-readout-20261224.json)。全部为「既有能力/回执接进原真实用户路径或原治理链」：风险中心修复过严状态门并接回策略衰减治理线索与深研渐进风险观察；研究档案页接回成本压力敏感性/同口径配对比较/检测信号摄入；完整工作台 stockDetail 接回三类描述性研究；factors.attemptCoverage 接进治理报告只读回执。未新增接口/请求/阈值/状态枚举/第二套引擎，未改正式权重、风险门、试验预算、预注册、历史冻结档或正式签收状态。

必要取舍：WB-74 放宽的是前端过严状态门（三态均属后端合法状态），其余 shape 断言逐字保留，且新段自身为更严格 fail-closed；源码 REASONS 实为 5 个白名单码而非侦察文案所称 6 个，按源码逐字落实。WB-77 两个生产文件在 455 文件诊断闭包内，implementationFingerprint `541fb4a8…`→`5256ca6a…`，旧诊断复用按既有 fail-closed 需重跑（与 policyFiles 预注册失效不同），未改 intelligence-evolution.js 或任何 SEEDS。

主代理统一复验：4 个新增测试 25/25、0 skipped；十五文件相邻组合与 HEAD `44658d5` 独立基线工作树同为 147/143/4（失败编号 131,142,143,144 逐条一致）；C37 86/62/24、C03 40/33/7 失败编号逐条一致；`npm run check` failures=[]、433 前端模块通过、`git diff --check=0`。既有 Windows 0700/0600、symlink、flock、目录 fsync、隔离 HTTP/私有夹具超时与间歇性网络 502 集中登记保留，条件跳过不计通过。

未跑完整 Linux 回归/真实双角色/真机/发布兼容；盘中 8 项与 42 项外部阻断按原条件处理。C03/C37 未签收，五类数量不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-70～73 四项真实业务增量（研究能力接线与只读展示）

父提交 `fcd69aa`。四批证据依次为 [70](docs/validation/workbuddy-evolution-group-shrinkage-readout-20261224.json)、[71](docs/validation/workbuddy-multi-window-workbench-consumer-20261224.json)、[72](docs/validation/workbuddy-governance-drift-readout-20261224.json)、[73](docs/validation/workbuddy-strategy-dashboard-rules-readout-20261224.json)。全部为「已实现能力接进既有真实用户路径 / 原研究入口」：E03 分组层级收缩与 E07 样本权重三口径接进 /api/research/evolution 与原演化页；离线多窗口样本外评估接进 /api/research/complete-run 与原交互工作台；配对漂移诊断接进智能中心 L2；逐策略判据接进天枢策略引擎分解页。未新增接口/请求/阈值/状态枚举/第二套引擎，未改正式权重、风险门、试验预算、预注册、历史冻结档或正式签收状态。

必要配套：TASKS 由 9 项变 11 项后，同步 `tests/stage4-validation-wiring-http.test.js` 与 `scripts/fayo-evolution-browser-check.js` 两处 9→11 项同序读回断言，消除本批引入的 Linux CI/浏览器回读回归；其余断言逐字不变。`research-stage4-validation-review.js` 在 455 文件诊断闭包内，`implementationFingerprint` 变化使旧诊断复用按既有 fail-closed 失效需重跑（与 policyFiles 预注册失效不同），未改 intelligence-evolution.js 或任何 SEEDS 文件。`strategy-report.js#buildStrategyReport`、30.c/30.h 注册表扩展、板块成员接线等既有排除项保持原状。

主代理统一复验：6 个新增测试文件 49/49、0 skipped；十文件相邻组合与 HEAD `fcd69aa` 独立基线工作树同为 106/106/0；C37 86/62/24、C03 40/33/7 失败编号逐条一致；`npm run check` failures=[]、433 前端模块通过、`git diff --check=0`。既有 Windows 0700/0600、symlink、flock、目录 fsync、隔离 HTTP/私有夹具超时（stage4-validation-wiring-http.test.js 在 createFixture 即 fatal-runtime 退出）、浏览器回读需 Playwright/真机与间歇性网络 502 集中登记保留，条件跳过不计通过。

未跑完整 Linux 回归/真实双角色/真机/发布兼容；盘中 8 项与 42 项外部阻断按原条件处理。C03/C37 未签收，五类数量不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-66～69 四项真实业务增量（只读投影与治理回执）

父提交 `07134e7`。四批证据依次为 [66](docs/validation/workbuddy-portfolio-defense-readout-20261224.json)、[67](docs/validation/workbuddy-archive-shrinkage-consumer-20261224.json)、[68](docs/validation/workbuddy-market-judgment-readout-20261224.json)、[69](docs/validation/workbuddy-governance-horizon-readout-20261224.json)。全部为把既有后端能力接进原真实用户路径的只读增量：风险中心页新增五类组合攻防明细、深研档案证据新增 G06 收缩协方差描述性对照、原研究页新增同源采样现象与日广度积累投影、研究治理报告新增行业多期限 IC 冻结诊断回执。未新增接口/请求/阈值/状态枚举/第二套引擎，未改正式权重、风险门、试验预算、预注册、历史冻结档或正式签收状态；30.c/30.h 候选因子注册表扩展因会造成已签收状态倒退、需重写评估内核而明确不做；板块成员接线缺合法归档成员原件，按原条件保留阻塞。

主代理统一复验：5 个新增测试文件组合 24/24、0 skipped；七文件相邻组合 HEAD 与修复版同为 64/63/1（唯一失败为 ENV-WIN-FLOCK）；C37 86/62/24 与 C03 40/33/7 失败编号与 HEAD 基线逐条一致；`npm run check` failures=[]、433 前端模块通过、`git diff --check=0`。既有 Windows 0700/0600、symlink、flock、目录 fsync、隔离 HTTP 夹具超时与间歇性网络 502 集中登记保留，条件跳过不计通过。

未跑完整 Linux 回归/真实双角色/真机/发布兼容；盘中 8 项与 42 项外部阻断按原条件处理。C03/C37 未签收，五类数量不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · 阶段性统一复验（WB-56～65 后，只读）

[本批证据](docs/validation/workbuddy-staged-uniform-recheck-20261224-02.json)。`c44355f` 定向复跑：10 个新增/改动测试文件 97/97、0 skipped；C37 86/62/24（较基线多 WB-64 的 1 条反例，24 个环境门编号一致）；C03 40/33/7 失败编号逐条一致；项目检查 failures=[]、git diff --check 通过。既有 Windows 0700/0600、flock、隔离 HTTP 夹具超时与间歇性网络 502 集中登记保留，条件跳过不计通过，无新增业务失败。

未跑完整 Linux 回归/真实双角色/真机/发布兼容；盘中 8 项与 42 项外部阻断按原条件处理。C03/C37 未签收，五类数量不变；未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-20261224-64 开盘撮合回执复用既有不利来源门

父提交 `68165a3`。[本批证据](docs/validation/workbuddy-expectation-gap-adverse-gate-20261224.json)。`expectation-gap-replay.js:49` 09:30 分支追加 `!marketEvidenceAdverse(r)`，原三个标记条件逐字保留、开盘档案读取与 :61 收盘历史分支不动；未新增枚举/阈值/第二套判定引擎。真实消费者为 /api/research/workspace 复盘投影链。红绿 43/18/25 → 43/19/24，24 个既有环境门编号逐条一致；相邻四文件组合 85/45/40（基线 84/44/40）失败编号按文件归属一致；项目检查 failures=[]、git diff --check 与 node --check 通过。未跑完整 Linux 回归/真实双角色/真机；C03/C37 未签收，五类数量不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-20261224-65 交互账户会话复用历史不利证据门

父提交 `3e4d629`。[本批证据](docs/validation/workbuddy-paper-session-adverse-gate-20261224.json)。`paper-session.js#buildSession` 在 normalize 之后复用 `assertAdmissibleHistoricalEvidence`，使 /api/research/paper-account append、scripts/paper-session.js、paper-monitor.js、complete-workbench.js 四条会话链一致 fail-closed；未改 server.js 与读取/恢复链。红绿 3/6 → 6/6；五文件必复验 43/32/11 与 HEAD 基线及 11 项 flock 环境门编号逐条一致，六文件组合 49/35/14 → 49/38/11。项目检查 failures=[]、git diff --check 与 node --check 通过。未跑完整 Linux 回归/真实双角色/真机；C03/C37 未签收，五类数量不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-20261224-61 决策中心与冻结链共用扫描回执证据门

父提交 `17da0f6`。[本批证据](docs/validation/workbuddy-decision-center-scan-receipt-gate-20261224.json)。`decision-center.js` 与 `daily-pick-review.js` 复用同一 `scanReceiptEvidenceGate`（marketEvidenceAdverse / validateScanEvidence / ok-error-pending / stocksVersion 绑定），撤回、失败、畸形或异日漏斗回执不再产出「本次有效筛选零入选」或冻结链的空批次结论；不新增状态枚举/阈值/第二套引擎，不改前端与历史冻结档。无 require 循环，board 仅在版本已声明时附带同源 stocksVersion。

红绿 0/5 → 5/5；既有四套 102/77/25 与 HEAD 基线及 25 个 Windows 0700 门失败编号逐条一致，加新测试 107/82/25 无新增失败；项目检查 failures=[]、git diff --check 与 node --check 通过。未跑完整 Linux 回归/真实双角色/真机；C03/C37 未签收，五类数量不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-20261224-63 收盘快照行不利声明门

父提交 `cd2fb65`。[本批证据](docs/validation/workbuddy-closing-snapshot-adverse-gate-20261224.json)。`src/server/closing-snapshot-reference.js` 行级判定复用 `marketEvidenceAdverse`，保留原时钟/身份/冲突判定，不扩到文件级或 chooseDuplicate；真实消费者 em.js 的 `_snapRefMap` → `_refVolumeInKlineUnit` 当日 K 线重建。红绿 5/7 → 7/7；相邻组合 A 8 文件 102/102（HEAD 共享 95/95）、组合 B 74/68/6 与 HEAD 失败编号逐条一致。项目检查及 433 个前端模块通过、git diff --check 与 node --check 通过。未跑完整 Linux 回归/真实双角色/真机；C03/C37 未签收，五类数量不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-20261224-62 机会雷达合法空结果不利证据门

父提交 `4ffae9c`。[本批证据](docs/validation/workbuddy-opportunity-radar-adverse-scan-gate-20261224.json)。`src/server/opportunity-radar.js` 的 view() 空池门禁复用 `marketEvidenceAdverse` 并补 ok/error/pending 与 checkedAt 当日性，向既有 statusEvidenceMissing 追加原因；不新增状态枚举、不改 server.js 路由或 observe 透传。红绿 1/23 → 23/23；相邻 5 文件 51/38/13，13 个既有 Windows 环境门失败编号与 HEAD 基线一致，条件跳过 0。项目检查 failures=[]、node --check 通过。未跑完整 Linux 回归/真实双角色/真机；C03/C37 未签收，五类数量不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-20261224-60 雷达事实分支不利来源门

父提交 `69faaf1`。[本批证据](docs/validation/workbuddy-radar-fact-adverse-gate-20261224.json)。`intelligence-visuals.js` fact 条件追加 `!marketEvidenceAdverse(fact)`；不动 `<=day` 跨日合同、attributedTimes 与 sourceTimes 回退，实测真实 fundamental/liquidity/risk 财报历史回执两种参数口径 adverse 均 false，decision-evidence.test.js #9 真实九维链通过。红绿 13/14 → 14/14；决策中心 7 文件组合 HEAD 90/73/17 → 92/75/17，17 个既有环境门失败编号逐条一致。项目检查 failures=[]、git diff --check 与 node --check 通过。未跑完整 Linux 回归/真实双角色/真机；C03/C37 未签收，五类数量不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-20261224-59 回测与归因复用历史不利证据门

父提交 `022d26c`。[本批证据](docs/validation/workbuddy-historical-adverse-evidence-gate-20261224.json)。`runValidatedBacktest` 与 `attributeIndependentStrategies` 入口复用 `assertAdmissibleHistoricalEvidence`，被质量审计列为 ADVERSE_MARKET_EVIDENCE 的 history 不再出完整回测/归因/闭合/投影报告；干净正例不误杀。红绿 2/8 → 8/8；相邻 6 文件 55/42/13，5 个既有文件与 HEAD 基线同为 47/34/13 且 13 个 Windows 环境门编号一致。项目检查 failures=[]、git diff --check 与 node --check 通过。取舍：historical:true 口径更严，单独覆盖、不改质量审计口径；server.js:30097 直调 validateDataset 登记待评估。未跑完整 Linux 回归/真实双角色/真机；C03/C37 未签收，五类数量不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-20261224-58 iFinD 报价链接入既有退避门回执

父提交 `b275451`。[本批证据](docs/validation/workbuddy-ifind-quote-circuit-wiring-20261224.json)。`ifind-stock-quote.js` 的 governor.run 任务接 fetchStart/fetchStatus，使 ths 族 5xx/无状态传输失败计入既有 `market-request-governor` 退避门；真实消费者 /api/quote-cross-check 与 scripts/multi-source-quote.js。未改 governor、阈值、schema、cooldown、free-budget reserve 或历史冻结档；429/403 仍只走 cooldown，ths 族隔离不变。

主代理式红绿 2/9 → 9/9；5 文件相邻组合 63/63（HEAD 基线 56/63，失败编号即新增用例）；项目检查及 433 个前端模块通过、git diff --check 与 node --check 通过。离线注入、假时钟、stateFile:null，无真实网络/私有状态；条件跳过不计通过。超时后忽略 signal 的挂起传输仍不进门（既有设计），已登记未放宽。未跑完整 Linux 回归/真实双角色/真机。C03/C37 未签收，五类数量不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · 阶段性统一复验（WB-51～57 后，只读）

[本批证据](docs/validation/workbuddy-staged-uniform-recheck-20261224.json)。`b252e43` 定向复跑：C37 85/61/24 与 `e4e3d1f` 基线一致；C03 40/33/7 且失败编号逐条一致；12 文件相邻组合 90/90、0 skipped；项目检查 failures=[]、git diff --check 与 node --check 通过。既有 Windows 0700/0600、flock、目录 fsync、隔离 HTTP 夹具超时与网络 502/schannel 集中登记保留，条件跳过不计通过，无新增业务失败。

远端仍 `362f6da`（GitHub 只读 API 核实），`wb-unpushed-wb56-57-20261224.bundle` 已在浅基线独立副本验证可完整恢复至 `b252e43`（仓库本身为 shallow，故用 uploadpack.allowReachableSHA1InWant 的 --depth=1 基线副本）。未跑完整 Linux 回归/真实双角色/真机/发布兼容，未合并、未部署、未实发、未交易、未新增费用；C03/C37 未签收，五类数量不变。

## 2026-12-24 · WB-20261224-57 影子运行健康门消费无效运行回执

父提交 `362f6da`。[本批证据](docs/validation/workbuddy-shadow-runtime-receipt-health-gate-20261224.json)。`factor-shadow-runtime-health.js` 复用已计算的 `runtimeProjection`，把 `invalid-runtime-receipt` 与 `manifest-unmatched-or-unknown` 纳入 issues 并把整体状态失败关闭为既有 `watch-not-confirmed`；`scripts/factor-shadow-worker.js#runHealth` 的健康结论不再把伪造心跳报为近期有效心跳。未新增状态枚举、未改 `runtimeAttempt`/`runtimeProjection`、`readWatchHeartbeat`、私有心跳 integrity、预注册或预算；readOnly/verifiedLive/canTrade/canTrain 保持原值。

主代理红绿对照本批 3 个新增反例修前全失败，修后本批相关 16/16；12 文件相邻组合 90/90、0 skipped，项目检查及 433 个前端模块通过。未跑完整 Linux 回归、真实双角色、真机与发布兼容，仍留待适用阶段。C03/C37 未签收，五类数量不变；正常提交与推送，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-20261224-56 公共历史日K第4链退避门回执接线

父提交 `362f6da`。[本批证据](docs/validation/workbuddy-public-history-fourth-circuit-20261224.json)。`public-stock-history.js` 的 curl 物理链与 :230 注入适配器分别按既有 receipt 合同上报 start/endWire/response 与 fetchStart/fetchStatus，使 5xx/传输超时进入 `market-request-governor` 退避门；真实消费者为 /api/shortline、研究历史补读、观察研究与历史回执重放。未改 governor、阈值、schema、cooldown 或历史冻结档，无双重预约。

主代理红绿对照修前 0/9 → 修后 9/9；12 文件相邻组合 90/90、0 skipped，项目检查 failures=[]、node --check 五文件通过。离线注入夹具不依赖网络或真实 curl 成功；条件跳过不计通过。未跑完整 Linux 回归/真实双角色/真机。C03/C37 未签收，五类数量不变；正常提交与推送，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-20261224-55 三条真实消费链的退避门回执接线

父提交 `34e83fa`。[本批证据](docs/validation/workbuddy-transport-circuit-wiring-20261224.json)。同根因闭合：`eastmoney-market-snapshot.js`、`market-failover.js` + `market-data-center.js`、`research-curl-bytes.js` 的 governor.run 任务分别接 fetchStart/fetchStatus 与 curl 的 start/response/endWire，使 5xx/传输超时计入既有 `market-request-governor` 退避门；真实消费者为 /api/breadth、/api/research/live-market、scripts/market-failover-sync.js status.json 与公共历史日K研究请求。仅当存在 outerReceipt 且非 MARKET_RESTRICTED 时上抛 wire 异常，避免外层预约把吞掉的失败当成成功；WB-50-B 直连路径不变。

主代理红绿对照 5/17 → 17/17；三链 + 必复验 26/26，market-data-center-circuit-wiring 3/3、phase4-market-failover-recovery 6/6 不回归；实现代理相邻组合 18/17/1、24/22/2、33/32/1→76/75/1、74/67/7 与 HEAD 基线失败编号逐条一致，全为既有环境门，条件跳过不计通过。项目检查及 433 个前端模块通过、node --check 七文件通过。相邻项 `public-stock-history.js:230` 注入适配器路径仍忽略 receipt，登记待下一批评估。

未改正式阈值、schema、权重、预算或历史冻结档；未跑完整 Linux 回归、真实双角色、真机与发布兼容，仍留待适用阶段。C03/C37 未签收，五类数量不变；正常提交与推送，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-20261224-54 RT052/FN011 参考策略统计发布回执门

父提交 `865459c`。[本批证据](docs/validation/workbuddy-reference-stats-publication-gate-20261224.json)。`src/ui/reference-strategy-stats.js#completeScan` 复用既有 `validateScanEvidence`/`marketEvidenceAdverse`/`aShareCalendarDate` 与当日性、receivedAt/finishedAt 时钟对，拒绝旧档、未来时点、伪造/撤回/冲突标记与缺 scanEvidence 回执；真实消费者为 `/api/reference-strategy-stats` → research-extensions.js 的归属批次展示。未改 server.js 或候选发布导出路线。

主代理红绿对照 8/9 → 9/9；三处玩具时钟夹具补齐真实同日时钟与合法闭合漏斗证据，新增 10 个 patch 反例；七文件相邻组合 72 项 69 通过 3 失败，HEAD 基线同组合 68/4，失败编号逐条一致（既有 Windows 0700/0600 私有目录门及其派生断言失败），无新增失败、条件跳过不计通过。未改正式阈值、schema、权重、预算或历史冻结档；未跑完整 Linux 回归、真实双角色、真机与发布兼容，仍留待适用阶段。C03/C37 未签收，五类数量不变；正常提交与推送，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-20261224-53 雷达归因时点的跨日来源门

父提交 `679d1bd`。[本批证据](docs/validation/workbuddy-radar-crossday-clock-20261224.json)。`intelligence-visuals.js:70` 的 attributedTimes 由 `chinaDay(e.sourceAt)<=day` 收紧为 `===day`，与同函数 dated 合同一致，阻断更早交易日来源进入九维雷达；未做 source 身份绑定、未改其它展示逻辑或 schemaVersion。真实消费者为 `/api/decision-center/visuals` → `intelligence-view.mjs` 雷达。

主代理红绿对照 9/12 → 12/12；五文件组合 76/76（基线 73/73 + 新增 3）；`decision-evidence.test.js` 第 #9 真实九维消费者通过，HEAD 基线失败编号同为 #7 #8 的既有 Windows 0700/0600 门，无新增失败、条件跳过不计通过。未改正式阈值、schema、权重、预算或历史冻结档；未跑完整 Linux 回归、真实双角色、真机与发布兼容，仍留待适用阶段。C03/C37 未签收，五类数量不变；正常提交与推送，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-20261224-52 地基一真实缺项接入同批计账证书

父提交 `fb0ee46`。[本批证据](docs/validation/workbuddy-market-missing-field-gate-20261224.json)。`normalized-quote-view.js#batchConsistency` 新增 `MISSING_FIELD` 批次冲突与 `missingFieldCount`，`market-governance-projection.js` 把该计数接入 `complete` 证书并透出 `missingFieldReasons`，闭合「缺 volume/turnover/speed 仍显示本批计账一致」的缺口；真实消费者为 `market-batch-evidence.js` commit → server state/diag → `muse-live.js` 展示与诊断。声明式 absence 态全 null 保持既有设计，不放宽既有断言。

主代理红绿对照 68/69 → 69/69；投影+视图 23/23、批次证据 46/46、相邻四文件 96/96，HTTP 夹具 `complete=true` 不受影响，项目检查及 433 个前端模块通过。未改 formal 阈值、schema、权重、预算或历史冻结档；未跑完整 Linux 回归、真实双角色、真机与发布兼容，仍留待适用阶段。C03/C37 未签收，五类数量不变；正常提交与推送，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-20261224-51 残差IC独立门禁接线与雷达归因时点合同

父提交 `faee0c5`。[本批证据](docs/validation/workbuddy-factor-purification-visuals-20261224.json)。`factor-shadow-candidate-proposer.js` 新增残差IC／反事实独立门禁，把原生 `factorMarginalContribution` 记分卡的 `blocksPromotion`／有害调整／不可比证据接入既有 `proposeFromSealedResearch`，真实消费者为 `scripts/factor-shadow-worker.js#registerCandidateLocked` 与 `src/core/local-model-learning-proposer.js#proposeLocalModel`；`intelligence-visuals.js` 让 `fact.sourceTimes` 与 council 证据共用同一 attributed-clock 合同，阻断未来／空／无时点伪造来源进入原 `/api/decision-center/visuals` 九维雷达。

修前 0/4、8/9，修后 4/4、9/9（主代理以 HEAD 原版生产文件覆盖独立做红→绿对照）。模块融合五文件 73/73；净化相邻十文件 130/116/14 对基线 114/100/14，14 个失败编号一致；prereg/预算 115/72/43、提议者消费者 114/102/12 与修前基线一致；主代理 15 文件组合 203/189/14 对基线 199/184/15，14 个失败编号一致，失败全为既有 Windows 0700/0600、symlink、flock、fsync 环境门。按 `factor-candidate-prereg.js` 原 policyFiles 规则，算法源码指纹由 `fd4df16c…` 变为 `9a6f65df…`，旧指纹历史预注册按既有 fail-closed 失效、须重新事前预注册；未改 prereg 文件。

未改正式权重、风险门、6次/90日预算、预注册规则、schema 或历史冻结档；未跑完整 Linux 回归、真实双角色、真机与发布兼容，仍留待适用阶段。C03/C37 未签收，五类数量不变；正常提交与推送，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-20261224-50 风控证据门、传输退避接线与版本回显清洗

父提交 `e4e3d1f`。[本批证据](docs/validation/workbuddy-risk-circuit-version-20261224.json)，另附 [C37 阶段性统一复验](docs/validation/workbuddy-c37-unified-recheck-20261224.json)。`risk-filter.js` 拒绝把未知/伪造成交额与风险分补成中性 0（真实消费者 `scripts/strategy-smoke.js`）；`market-data-center.js` 把物理 fetch 派发与 HTTP 状态上报既有 `market-request-governor` receipt，503/超时进入原退避门；`decision-center.js` 仅对合法 64hex 回显 `ruleFingerprint`，与身份层及 `daily-pick-review` 冻结链一致。

修前 1/3、0/3、3/4，修后 3/3、3/3、4/4；合并定向 46/46、风控相邻 43/43、行情中心六文件 87 项组合与 HEAD 基线同为 49 通过/38 失败且失败编号一致、`npm run smoke:strategy` 通过、项目检查及 433 个前端模块通过。C37 阶段性统一复验 61/85，24 项失败全为既有 0700/flock 前置门，未计通过；完整 Linux 回归、真实双角色、真机与发布兼容仍留待适用阶段。C03/C37 未签收，五类数量不变；正常提交与推送，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-20261224-49 攻防回放准入与决策身份版本证据

父提交 `635bd66`。[本批证据](docs/validation/workbuddy-strategy-admission-identity-20261224.json)。两处均为既有真实链路的门禁/身份闭合：`strategy-evidence-replay.js` 在白名单重建前对原始信号调用既有 `marketEvidenceAdverse`，`independent-strategy-attribution.js` 同样接入以覆盖 offline closure 入口，伪造来源信号不再能变成 `strategy-paper-intent-plan` 的纸面委托；`decision-identity.js` 仅对完整小写 sha256 的 `ruleFingerprint` 纳入 canonical，`decision-center.js` 两处调用传入已加载的评估器源码指纹，旧档无指纹时 decisionId 逐位不变。

修前回放 14/16、身份 0/4；修后 16/16、4/4，相邻五文件 40/40、`fayo-decision-model` 31/32（唯一 0700 门）、C37 7/7、生产者 24/24、合并定向 51/51、项目检查及 433 个前端模块通过。未改阈值、白名单、正式权重、试验预算或历史冻结档；未跑完整 Linux 回归、真实双角色或真机。C03/C37 未签收，五类数量不变；正常提交与推送，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WB-20261224-48 C03 七池回执闭合、行情主备与内部学习真实接线

父提交 `0a42016f5de3cb53eff15cab1f5b17759b398856`。[本批证据](docs/validation/workbuddy-c03-pool-receipt-closure-20261224.json)。三处均为既有真实消费者的接线闭合，不新增引擎、依赖、阈值或验收分母：C03 回执测试回补 `market.js` 的 `shortlineScope` 真实 VM 依赖，使 11 份 2026-12-21 原始响应的缺项断言实际执行；`market-failover.js` 在原 `sync()` 中拒绝比已持久化投影更旧的主备值，消费者为 `scripts/market-failover-sync.js`；冻结输入质量诊断经 `scripts/factor-health.js → factor-health-diagnostic.json → scripts/factor-shadow-worker.js health → assessShadowRuntimeHealth` 形成只读链路，缺档保持原回执、伪造诊断失败关闭。

修前 C03 定向 32/40、行情反例 5/6、健康反例 1/4；修后 33/40、6/6、16/16。C37 统一复验 62/63（唯一 0700 门）、接口交接 8/8、三模块组合 24/24、项目检查及 433 个前端模块通过；六文件关联组合 37/46 的 9 个失败编号与 HEAD 基线一致。剩余 7 项 C03 失败为 0600 mode 门与 ENV-WIN-FLOCK 两类既有宿主边界，已集中登记，不放宽权限、不删除反例。未跑完整 Linux 回归、真实双角色或真机。C03/C37 未签收，五类数量不变；正常推送，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · C37 WB-20261224-47 人工未执行同源回执闭合

父提交 `d1dd36a49a6c850cd0f3961d72e714e6884dfad4`。[本批证据](docs/validation/workbuddy-c37-manual-nonexecution-identity-20261224.json)修复汇总只凭裸 `not-executed` 状态便关闭人工分母的缺口。现从原复盘案例索引抽取并复用 `originalManualNonexecutionVerified`，两个真实消费者共同核对决策／证券／冻结身份、有效时点、只读投影、原basis／reason及双视图零成交；旧档缺投影或证据遭篡改保持执行未知，不回填历史、不另造账本。

目标反例修前6/7，修后7/7，实际走通原 `executionEvidence → buildReviewCaseIndex / frozenPickStrategyEvaluation` 纯内存链；原投影与执行一致性10/10、L32可执行分组1/1通过。原人工私有案例文件集成0/1，仍在既有0700门前置停止，未执行后续业务断言。项目检查及433个前端模块通过，未跑完整回归、Linux、真实双角色或真机。

人工未执行不是成交、收益或券商到账；无券商原始回执时仍 `brokerArrived=null`。C37仍 `state=2、signed=false`，1229项五类不变；未合并、未部署、未实发、未交易、未新增费用。回退本批提交恢复WB-46汇总口径及原案例索引内联校验，后续依赖先逆序回退。用户已授权本批完成后正常push候选分支，不包括force、合并或部署。

## 2026-12-24 · C37 WB-20261224-46 人工对账同源身份与算术闭合

父提交 `01872665038af0bb33b3c3fd23325caba6d51b4e`。[本批证据](docs/validation/workbuddy-c37-manual-settlement-identity-20261224.json)修复汇总只凭 `settledReturn` 状态和三个哈希便计为人工已对账的缺口。现复用原 `observationExecution.manualSettlement` 投影，交叉绑定入选 `decisionId`／代码、计划、对账、成交身份、只读权限、兼容视图及净收益算术；缺投影、错身份或篡改均转为执行未知，不改生产schema或另造账本。

目标反例修前5/6，修后6/6，并实际走通原 `projectObservationExecution → frozenPickStrategyEvaluation` 纯内存链；原投影3/3、执行证据一致性7/7、L32可执行分组1/1通过。原人工私有账本文件集成0/7，七项均在既有0700门前置停止，未执行后续业务断言。项目检查及433个前端模块通过，未跑完整回归、Linux、真实双角色或真机。

无券商原始回执时仍 `brokerArrived=null`；人工或模拟结算不冒充实际到账。C37仍 `state=2、signed=false`，1229项五类不变；未合并、未部署、未实发、未交易、未新增费用。回退本批提交恢复WB-45汇总口径，后续依赖先逆序回退。

## 2026-12-24 · C37 WB-20261224-45 同源总账、版本回执与到账分类展示

父提交 `b0ccd8dfaa495ef8bfe8d62a63ae81978ef692b0`。[本批证据](docs/validation/workbuddy-c37-review-readout-execution-20261224.json)把WB-44完整决策总账接入原复盘页：按最后冻结哈希展示入选、拒绝、决策时待评估和全部逐股条目，明确与入选后到期回验分母分离；后续冻结版本选择器现展示该版本自己的T+1/3/5/10/20已保存回执，缺失、冲突、重复窗口或收益篡改不借用首次版本。

策略评估分别保留人工对账、人工未执行、人工执行未知和模拟账本结算；模拟口径可与人工口径重叠，不相加。无原始券商回执时 `brokerArrived=null`，页面显示未知而非0，人工或模拟净收益均不冒充券商实际到账。五组纯函数反例修前按阶段0/3、3/4、4/5，最终5/5；L32完整文件仍1/11、10项0700阻断，可执行纯函数相邻1/1。项目检查及433个前端模块通过，未跑完整回归、真实双角色或真机。

本批纳入此前未提交的GitHub CONNECT 502网络补记，但不重复重试或force。C37仍 `state=2、signed=false`，1229项五类不变；未合并、未部署、未实发、未交易、未新增费用。回退本批提交恢复WB-44展示与汇总行为，后续依赖先逆序回退。

## 2026-12-24 · C37 WB-20261224-44 完整决策总账与稳定身份

父提交 `29befab32f3673abb045db97b4bc2dbad4725ef5`。[本批证据](docs/validation/workbuddy-c37-decision-ledger-20261224.json)新增逐股 `decisionEntries`、共享 canonical `decisionIdentity` 和失败关闭的 `decisionLedger`：全量已审候选不再受5条展示留样限制；quote-gate、评分／证据及计划不完整保持pending且不编ID，明确拒绝及天气上限具有同源稳定ID。冻结键纳入新证据，入选卡／留样与总账交叉核验；历史缺字段保持missing，不回填历史哈希。

修前31项26通过、5失败（4个新反例及既有0700）；修后32项31通过，5个C37合同全通过，唯一失败仍是 `研究目录须为0700`，冻结文件业务断言未执行。排除／调用相邻24项8通过、16项0700阻断；后台／研究计划41项36通过、5项宿主私有档案失败，均未写成整组绿色。`npm run check` 与433个前端模块检查通过，未跑完整套件或Linux。C37仍 `state=2、signed=false`，1229项五类不变；未合并、未部署、未实发、未交易、未新增费用。回退本批提交恢复父提交行为，后续依赖先逆序回退。

## 2026-12-24 · C37 WB-20261224-43 实际到账分母与环境边界

父提交 `cc34d84a925c2a8a9ec456a1de76513b10f1ef26`。[到账口径证据](docs/validation/workbuddy-c37-arrival-selected-bound-20261224.json)仅修改C37隔离生产者：`arrived` 必须是不超过 `selected` 的非负整数，不再拿拒绝和待回验扩大到账上界；正式extractor逻辑不变，只补双端反例。修前新反例0/1，修后生产者定向1/1、extractor相邻2/2，两个完整受影响测试文件分别19/19、5/5，目标语法检查通过。隔离属性 `isolated=true、countsAsReal=false` 不变，不代表真实券商到账或C37签收。

[环境与外部真值集中登记](docs/validation/workbuddy-environment-external-boundaries-20261224.json)同步纳入本批，记录系统锁、私有权限、符号链接、发布兼容宿主、网络及真实资料边界；不降0700/0600、不模拟锁、不跳过断言，完整回归留待适用阶段。C03四份定向文件实测32/40、8失败，失败含VM闭包和持久化/fixture边界，未纳入绿色或重写七池。另对WB-42可执行相邻合同独立复验28/28，两项0700阻断集成仍未计通过。未改认证、权限、发布入口、账户、真实通知或交易；未推送、未合并、未部署、未签收、未新增费用。

## 2026-12-24 · C37 WB-20261224-42 后续冻结版本独立到期结果

仅在独立候选工作树变更，父提交 `2d67736b9781e85008aac971fdd3e88a72bd3065`。[验证证据](docs/validation/workbuddy-c37-frozen-revision-outcomes-20261224.json)记录同一单行outcome计算现覆盖全部 `(freezeHash,code,role)`，原 `rows`、counts、pairedDay和scanStage仍只承担首次行主展示；保存的既有facts四元组扩展为全修订，长窗诊断消费全修订而首次行T+1统计不变。`frozenRevision` 只从精确且唯一的三重身份fact附windows，缺失、畸形、重复或冲突分别以 `outcomeStatus=missing/unknown/conflict` 失败关闭，不借用首次版本结果。

修前及修后新增集成各2项均0通过：两项都在首次 `freezeBoard` 被既有 `研究目录须为0700` 门前置阻断，尚未执行facts/windows业务断言；未修Windows、未mock安全门、未跳过断言。可执行的D07/B21、horizons、长窗相邻项、A36和review-case合计28/28通过，另一直接全修订长窗纯函数探针1/1通过；`npm --prefix V6_BO run check`、433个前端模块、三份目标JS语法及diff检查通过。局部结果不等于新增集成或完整套件通过，未重跑完整 `npm test`，不改写WB-18汇总，不宣称Linux或发布兼容通过。

本批不改认证、权限、部署入口、磁盘facts schema或历史冻结哈希。C37仍 `state=2、signed=false`，原1229项及五类数量不变；未推送、未合并、未部署、未实发、未交易、未新增费用。回退本批提交恢复父提交行为，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-41 策略包读取拦截Windows路径回补

仅在独立候选工作树变更，父提交 `e1408add9dd46ab8f8922d144cb54326d38c02fc`（WB-40，仅本地）。[验证证据](docs/validation/workbuddy-p0-strategy-pack-read-interceptor-20261224.json)记录 `strategy-run` 修前2项0通过：legacy与research-v2都在首次扫描后得到 `reads=0`，预期1，后续版本绑定、排名、回测及脱敏断言尚未执行。真实读取探针取得生产默认路径 `V6_BO\strategies\a-share-strategy-pack.json`，其 `endsWith('/a-share-strategy-pack.json')` 为false；原测试只识别正斜杠，因而把读取直接委托原文件，合成pack与计数器未生效。

现只在测试mock匹配前把反斜杠归一为 `/`，其他文件仍委托原 `readFileSync`。生产 `strategy-run.js`、两个strategy-service及策略JSON均不变；没有改AsyncLocalStorage、逐次扫描快照、配置哈希、阈值、权限或任何原断言，也未新增跳过。

修后目标2/2，策略元数据与扫描生命周期相邻合同18/18，`npm run check`、433个前端模块、语法及diff检查通过。每次扫描一次读取、跨扫描变化、私有字段不导出、篡改拒绝、排名共享配置、13个回测时点和空候选不重复读取均实际通过。未重跑完整 `npm test`，不改写WB-18汇总，不宣称Linux实机或发布兼容通过。未推送、未合并、未部署、未签收、未实发、未交易、未新增费用，原1229项及五类数量不变。回退本批提交恢复WB-40测试宿主，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-40 行情代理传输VM真实闭包回补

仅在独立候选工作树变更，父提交 `9752a5483a69fd86e1278a05ca7716a1dcec1244`（WB-39，仅本地）。[验证证据](docs/validation/workbuddy-p0-market-proxy-vm-closure-20261224.json)记录 `market-proxy-transport` 在当前HEAD修前8项0通过、8失败，均在业务合同完成前报 `wireBudget is not defined`。生产 `em.js` 真实定义 `wireBudget`，并同时具有传输所需的 `wireMarks`、`wireSequence`、`startWire` 和 `markWire`；原测试VM只抽取 `usesMarketProxy`、`nodeGetBytes`、`curlGet`，遗漏这些词法闭包，不是生产接口缺失。

现只修改该测试宿主：从真实 `em.js` 截取 `wireMarks` 至 `focusAdmission` 前的原始状态与helper块，再用既有函数抽取器补入真实 `wireBudget`，最后加载原三个入口。生产 `em.js` Blob保持 `89253a422c89794202b07e6c0ac59fe7feffdaf7`，未以恒等budget、空provenance helper或新增生产全局替代真实实现；八项测试、全部业务断言、供应商限制、预算、权限和schema均未改，未新增跳过。

修后目标8/8，行情预算与资金恢复相邻合同77/77，`npm run check`、433个前端模块、语法及diff检查通过。真实本地回环物理传输仍8/10，剩余两个governor私有状态持久化用例与WB-18完整TAP相同，未计入上述绿色，也未放宽0700/0600门。未重跑完整 `npm test`，不改写WB-18汇总，不宣称外部供应商、Linux实机或发布兼容通过。未推送、未合并、未部署、未签收、未实发、未交易、未新增费用，原1229项及五类数量不变。回退本批提交恢复WB-39测试宿主，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-39 助手配额持久化Windows同步与延迟提交

仅在独立候选工作树变更，父提交 `b6b31711f195107e83579315c7cfd396a64aec11`（WB-38，仅本地）。[验证证据](docs/validation/workbuddy-p0-assistant-quota-durability-20261224.json)记录 `assistant-message-quota-persistence` 修前42项17通过、25失败。一次性诊断副本透出被 `catch { return false; }` 隐藏的首因：Windows对 `r` 只读文件句柄执行 `fsync` 返回 `EPERM`，使初始保存及后续配额/归档写入失败关闭；`release is not a function` 是gate拒绝后的派生现象，不是生产释放接口缺失。系统探针证明同一文件改用 `r+` 后同步成功，目录 `fsync` 则仍返回 `EPERM`。

现只修改 `server.js`：Windows以可写句柄执行强制文件同步，非Windows保持只读句柄；父目录仍实际打开、尝试同步并在finally关闭，只兼容win32的 `EACCES/EPERM/EINVAL/EISDIR`，`EIO` 等其他错误继续失败关闭。仅同步候选达到40/42后，剩余两项被分离为 `loadPushGov()` 后的eager空归档提交：它提前制造持久化回执，并在非法body/OTP追加前创建文件。现保留加载和内存采集起点，移除该次eager保存；首个有效业务转换仍走原唯一写入器、CAS、原子替换、文件同步、目录尝试和读回。测试Blob不变，未改schema、权限、锁或任何断言，不宣称Windows目录项耐久同步已实现。

修后目标42/42，助手预留与归档查询相邻合同22/22，`npm run check`、433个前端模块及语法/diff检查通过；五类写入/同步/读回故障、跨日、重启、释放、隐私和防重复发送反例均实际通过。另一 `assistant-delivery-history` 文件仍5/25，首因尚未穿透；通知预留与推送准入组合仍14/16，均不计入上述绿色。未重跑完整 `npm test`，不改写WB-18汇总，不宣称Linux实机或发布兼容通过。未推送、未合并、未部署、未签收、未实发、未交易、未新增费用，原1229项及五类数量不变。回退本批提交恢复WB-38对应生产行为，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-38 资金批量回退VM扫描闭包回补

仅在独立候选工作树变更，父提交 `adc94cf8232a26fb7739796c956e44a471d3c455`（WB-37，仅本地）。[验证证据](docs/validation/workbuddy-p0-fund-batch-vm-scan-guard-20261224.json)记录 `fund-batch-capture` 修前8项6通过、2失败。目标用例从 `server.js` 抽取候选池资金回退片段，却漏注入 `rebuildPool` 的词法闭包 `scanIsCurrent`，在首个有效期检查即抛ReferenceError；生产函数及三次检查均真实存在。

现只在该VM上下文加入 `scanIsCurrent:()=>true`，表达本用例所需的“扫描仍有效”前提，不替代生产权限或存储授权。`server.js` Blob不变，成功与失败供应商、只请求/归档缺失的600000、不纳入已有600001、消费者精确范围、调用次数及私有错误脱敏断言全部保留。

修后定向1/1、完整文件7/8，资金覆盖与候选证据相邻合同15/15，`npm run check`、433个前端模块及语法/diff检查通过。剩余真实adapter项经同输入直接归档探针穿透为 `研究目录须为0700`，当前Windows临时目录实测0666；`fund-batch-archive` 六项也全部保留为0700/0600及其后续未达边界，未计通过。未重跑完整 `npm test`，不改写WB-18汇总，不宣称Linux实机或发布兼容通过。未推送、未合并、未部署、未签收、未实发、未交易、未新增费用，原1229项及五类数量不变。回退本批提交恢复WB-37测试宿主，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-37 六图批量行情VM真实依赖回补

仅在独立候选工作树变更，父提交 `4413abfc3d2a0d18d3e7edd26d866abca992f039`（WB-36，仅本地）。[验证证据](docs/validation/workbuddy-p0-six-photo-vm-require-20261224.json)记录定向用例修前0/1：`em.js` 的 `fetchBatchSnapshot` 已从 `quote-observation-view` 解构真实 `nonMarketQuote`，但测试VM的 `require` 忽略模块ID，对所有依赖都只返回 `photoQuoteFallback`，使该函数实际为 `undefined`；后续真值保护也不会再换成真实require。这不是生产函数缺失或回退规则缺陷。

现只以 `em.js` 为锚点创建 `localRequire`，严格拦截 `./src/core/six-photo-backups` 并保留合成只读行及调用计数，其余模块全部恢复真实解析。`em.js`、报价观察视图和六图核心Blob均不变，两个原始源失败、空返回、成功原源及备份只读标志的原断言全部保留；未删除用例、放宽期望或新增跳过。

修后定向1/1，完整六图29项26通过、3失败：原27项由23/4变为24/3，WB-36新增两项仍2/2。相邻来源合同32/32、真实报价观察视图15/15，`npm run check`、433个前端模块及语法/diff检查通过。剩余三项均为既有原生符号链接创建权限边界：JS `EPERM`、两个Python `WinError 1314`，其后续链接拒绝断言仍未执行，未计通过。未重跑完整 `npm test`，不改写WB-18汇总，不宣称Linux实机或发布兼容通过。未推送、未合并、未部署、未签收、未实发、未交易、未新增费用，原1229项及五类数量不变。回退本批提交恢复WB-36测试宿主，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-36 六图发布与激活目录同步Windows兼容

仅在独立候选工作树变更，父提交 `363e6a57f3dffa34be1ef2b4fccaa1d687f4bbba`（WB-35，仅本地）。[验证证据](docs/validation/workbuddy-p0-six-photo-directory-sync-20261224.json)记录 `six-photo-backups` 修前27项23通过、4失败：其中 `publish` 和 `activate` 分别在 `os.link`、`os.replace` 后因Windows目录 `os.open errno=13` 失败；另两项分别是既有JS符号链接 `EPERM` 和独立 `nonMarketQuote` 夹具缺口。

现只为这两个入口加入受限 `sync_directory`：正常目录open/fsync/close不变，仅兼容 `win32` 的 `EACCES/EPERM/EINVAL/EISDIR`，目录描述符强制关闭，Windows `EIO` 和非Windows错误继续抛出。`safe_path`、普通文件fsync、不可覆盖硬链接、原子替换和临时清理均未改，不宣称Windows目录项耐久同步已实现。

修后新增目录故障矩阵和真实非链接发布/激活两项回归均通过，相邻六图、读取与目录合同32/32，`npm run check`、433个前端模块及语法/diff检查通过。完整文件合计29项25通过、4失败：原27项仍为23通过、4失败，两个Python用例已越过原目录首因，但随后在 `link.symlink_to` 得到 `WinError 1314`，符号链接拒绝断言尚未执行；另两项独立失败也未改。新增两项不与原项混作全绿或净减少四项。未重跑完整 `npm test`，不改写WB-18汇总，不宣称Linux实机或发布兼容通过。未推送、未合并、未部署、未签收、未实发、未交易、未新增费用，原1229项及五类数量不变。回退本批提交恢复WB-35两个入口及原27项测试，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-35 Python研究证据目录同步Windows兼容

仅在独立候选工作树变更，父提交 `32acc711fceecfc89c001927f2e0d35822bf78b9`（WB-34，仅本地）。[验证证据](docs/validation/workbuddy-p0-python-directory-sync-20261224.json)记录 `optional-research-sources` 修前12项11通过、1失败：普通可写文件的flush/fsync及 `os.link` 不可覆盖发布均可成功，随后Python在Windows以 `os.open(parent,O_RDONLY)` 打开目录时得到 `PermissionError errno=13`，导致原发布用例失败。

现新增受限 `sync_directory`：正常路径仍打开、fsync并关闭目录；只在 `win32` 的 `EACCES/EPERM/EINVAL/EISDIR` 四类目录打开或目录fsync错误下返回不可用，已打开描述符始终在finally关闭，Windows `EIO` 和非Windows错误全部原样抛出。普通文件fsync、不可覆盖硬链接、FileExistsError、原字节保护及临时文件清理顺序不变；没有宣称Windows目录项耐久同步已实现。

修后完整可选研究来源13/13，新增两平台×两阶段×五类错误的20组故障矩阵及正常关闭路径；真实发布仍验证二次写入拒绝、原字节不变且无临时文件残留。相邻读取与来源合同43/43、目录及注册合同11/11，`npm run check`、433个前端模块、Python/JS语法和diff检查通过。数据源就绪审计仍23/24，唯一失败仍为原生符号链接 `EPERM`，未计通过。未重跑完整 `npm test`，不改写WB-18汇总，不宣称Linux实机或发布兼容通过。未推送、未合并、未部署、未签收、未实发、未交易、未新增费用，原1229项及五类数量不变。回退本批提交恢复WB-34发布器及原12项测试，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-34 离线依赖包夹具Windows字节固定

仅在独立候选工作树变更，父提交 `bedd33a398493115b36fab7bc2f0cae33711c059`（WB-33，仅本地）。[验证证据](docs/validation/workbuddy-p0-offline-kit-fixture-bytes-20261224.json)记录原始Node入口修前0/1，内部Python八项为1 failure＋3 errors，首先拒绝 `git-source-contract-mismatch: V6_BO/package.json`。最小临时仓库探针证明Windows文本写入产生 `CRLF`，而临时Git仓库继承 `core.autocrlf=true` 后提交为 `LF`；验证器按设计逐字节比较Git提交、工具包合同和工作树，因此属于测试宿主夹具漂移，不是生产安全门失效。

现只把合法夹具及反例恢复值统一为 `SOURCE_CONTRACT = b"fixture source contract\n"` 并以 `write_bytes` 写入；生产 `verify-offline-dependencies.py` Blob前后均为 `260bcf5781e402262623dc71484b7360e70cc387`，Git/工作树字节比较、外部manifest pin和 `symlink-in-kit` 拒绝均未改。没有删除断言、放宽期望、条件跳过或用目录junction代替文件符号链接。

修后七个非符号链接用例7/7，覆盖合法包只读、篡改与截断、外部pin、Git/工作树双绑定、危险路径、平台边界及重复条目。原始Node包装入口仍0/1，内部八项为7项OK、1项ERROR：当前Windows宿主创建文件符号链接时得到 `WinError 1314`，故后续 `symlink-in-kit` 断言尚未执行，未计通过。`npm run check`、433个前端模块、Python语法和diff检查通过；未重跑完整 `npm test`，不改写WB-18汇总，不宣称完整离线包、Linux或发布兼容通过。未推送、未合并、未部署、未签收、未实发、未交易、未新增费用，原1229项及五类数量不变。回退本批提交恢复WB-33测试夹具，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-33 命令选股显式冲突归集修复

仅在独立候选工作树变更，父提交 `319c804352d0c0b1da9122fa8a5275da046b0a06`（WB-32，仅本地）。[验证证据](docs/validation/workbuddy-p0-selection-conflict-admission-20261224.json)记录命令选股修前30项28通过、2失败：基础行的交易日、报价时点和来源均合法，同代码同时点异价本可返回 `evidence-conflict`，但显式 `sourceConflict` 与 `evidenceStatus=conflict` 会先被共享 `eligiblePick` 过滤，使冲突归集不可达并误报 `data-missing`。

现只在只读命令选股归集中集中识别五种显式冲突标记；普通记录仍走原资格路径，只有显式冲突记录才在副本上中性化这五个标记后重新执行完整资格检查，原记录不改写。撤回、其他冲突门、身份错配、伪造数据、未来报价、停牌及风险阻断均不能借冲突标记恢复资格，并新增九组负面反例及 `null/undefined` 兼容断言；共享浏览器/后端规则Blob不变。因该模块属于PRECACHE，既有生成器仅把缓存名从 `aaae21b1fac5` 续签为 `a518df19f847`，APP_VER和125项清单未改。

修后完整命令选股31/31，共享规则与浏览器平价10/10，离线安装1/1、缓存合同5/5，`npm run check`、433个前端模块及语法/diff检查通过。三个直接消费者53项为50通过、3失败，另一含重叠范围组合16项为14通过、2失败；剩余均为既有研究目录 `0700` 前置边界，重叠项不相加、未计通过。未重跑完整 `npm test` 或完整产品合同，不改写WB-18汇总，不宣称真实浏览器离线、Linux或发布兼容通过。未推送、未合并、未部署、未签收、未实发、未交易、未新增费用，原1229项及五类数量不变。回退本批提交恢复WB-32归集、测试和旧缓存名，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-32 旧审计与现行调度/目录同步合同对齐

仅在独立候选工作树变更，父提交 `508c0c02a0530392ee38f49c756330ff3e7821f6`（WB-31，仅本地）。[验证证据](docs/validation/workbuddy-p0-legacy-audit-contract-20261224.json)记录旧审计仍寻找三参数 `tracedInterval` 和提交路径直接 `io.fsyncSync(dirFd)`，而生产已分别使用可注入 `schedule` 与 `syncDirectory(io, dirFd)`；修前13项10通过、3失败，属于审计锚点漂移，不能写成生产调度或原子写缺陷已由本批修复。

现只修改 `_test_logic_audit.js` 与其变异测试：定时器反例保留注入调度器、只移除观察包装器；持久化审计同时要求提交路径调用 `syncDirectory`、辅助函数内部保留真实文件描述符 `fsync`、仅兼容Windows三类目录错误且其他错误继续抛出，并维持打开、写入、文件同步、临时读回、重命名、目录同步和最终读回的顺序。新增辅助函数内部 `fsync` 绕过反例；`server.js` 与 `settings-paths.js` Blob均不变，未删除或放宽原断言。

修后独立13/13、原审计CLI 104通过/0失败；六个直接及相邻文件合计57项为56通过、0失败、0取消、1个Linux `/dev/full` 条件跳过，`settings-paths-windows` 的目录EIO回滚反例通过。两文件语法、`npm run check`、433个前端模块及diff检查通过。未重跑完整 `npm test`，不改写WB-18汇总，不宣称完整调度/持久化、Linux或发布兼容已通过。未推送、未合并、未部署、未签收、未实发、未交易、未新增费用，原1229项及五类数量不变。回退本批提交恢复WB-31审计与测试，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-31 离线eager依赖图补齐

仅在独立候选工作树变更，父提交 `5db83802b3b343a955c7c95d8a1bbfed7c2bd632`（WB-30，仅本地）。[验证证据](docs/validation/workbuddy-p0-offline-eager-graph-20261224.json)记录 `app.js` 真实静态相对import闭包共有92个模块，原PRECACHE虽含116个公开条目，仍缺 `pool-receipt`、`market-batch-timing`、`exchange-turnover`、`reference-index-read`、`fourteen-receipt`、三个muse-wiring模块及 `takeover-04` 共九项；离线安装单项修前0/1，首先在 `pool-receipt.mjs` 失败关闭。

现只把九个磁盘真实存在的公共模块补入PRECACHE，条目增至125，运行时模块、APP_VER和测试断言均未改；按既有生成器将CACHE_NAME续签为 `aaae21b1fac5`，独立 `--check` 通过且不写文件。完整依赖图复验 `missing=[]`，离线单项修后1/1，缓存与版本平价联合8/8，`npm run check`、433个前端模块语法和diff检查通过。

完整产品合同修后为1/2：离线项通过，另一项仍在业务请求前因studio fixture `fatal-runtime` 退出，修前已存在且未计入本批通过。未执行Chromium九视口、真机或真实浏览器离线安装，未重跑完整 `npm test`，不改写WB-18汇总，不构成Linux或发布兼容通过。未推送、未合并、未部署、未签收、未实发、未交易、未新增费用，原1229项及五类数量不变。回退本批提交恢复116项清单与旧哈希，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-30 Service Worker内容哈希续签

仅在独立候选工作树变更，父提交 `2f471335ebca0a196e79811e0dce322316b6e6ba`（WB-29，仅本地）。[验证证据](docs/validation/workbuddy-p0-sw-cache-hash-20261224.json)记录 `public/sw.js` 仍嵌入 `47e36c6d505c`，当前APP_VER、worker逻辑、预缓存清单及全部资产按既有算法应为 `220d2191c27b`，修前5项3通过，源检查和CLI --check均失败。

现按源码指定运行既有 `sw-cache-version.js --write`，仅将CACHE_NAME后缀续签为 `220d2191c27b`，APP_VER、预缓存清单、资产和生成器Blob均不变。缓存与版本平价联合修后8/8、0取消、0跳过，独立 `--check` 确认当前且不写文件；`npm run check`、433个前端模块语法和diff检查通过。

未执行Chromium九视口、真机或离线安装验证，未重跑完整 `npm test`，不改写WB-18汇总，不构成Linux或发布兼容通过。未推送、未合并、未部署、未签收、未实发、未交易、未新增费用，原1229项及五类数量不变。回退本批提交仅恢复旧哈希，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-29 策略规则加载竞态Windows路径回补

仅在独立候选工作树变更，父提交 `ddb184e1f5e7e9ae9c145730857a5cb1e7780204`（WB-28，仅本地）。[验证证据](docs/validation/workbuddy-p0-policy-loader-windows-path-20261224.json)记录真实加载器本应在两次指纹之间文件变化时返回 `RULE_VERSION_CHANGED_RESTART_REQUIRED`，测试却报 `RULE_MODULE_MISSING`，修前13项12通过。

对照探针证明VM夹具的 `existsSync` 和 `localRequire` 都只认斜杠：原写法误选五文件目录源并读5次，只修文件选择仍在模块注入处失败并读2次，两处均兼容路径分隔符后才按合同读取两个旧规则文件各两次并得到重启型版本变更。现仅修改测试宿主四处路径匹配，生产加载器Blob不变，原错误分类和断言未放宽。

修后13/13、0取消、0跳过，`npm run check`、433个前端模块语法和diff检查通过。未重跑完整 `npm test`，不改写WB-18汇总，未实发通知或执行真实手机/网关验收，不宣称Linux或发布兼容。未推送、未合并、未部署、未签收、未交易、未新增费用，原1229项及五类数量不变。回退本批提交恢复WB-28测试，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-28 历史会话镜像与总注册表回补

仅在独立候选工作树变更，父提交 `2d55141a0cbffe43807498383d27311969e57164`（WB-27，仅本地）。[验证证据](docs/validation/workbuddy-p0-historical-session-mirror-20261224.json)记录浏览器 `historical-session` 缺少后端交易所边界别名、参考价、整数分/冲突和 `limitKnownAt` 开盘可知门；WB-25新增四组依赖镜像也未纳入总注册表。修前两文件28项25通过，三项失败分别覆盖历史会话漂移、完整同名扫描和phase4精确镜像。

现浏览器与后端 `historical-session` Blob均为 `bbeafc6c…`，包括opposite-side别名归一；总注册表补入 `model-evidence-clock`、`research-context-evidence`、`observed-market-timing`、`a-share-calendar`，后端及四组实现未改。新增真实浏览器模块有效边界、缺时点、冲突、非整数分和收盘时钟反例。修后33/33、0取消、0跳过，`npm run check`、433个前端模块语法和diff检查通过。

未执行Chromium九视口或真机，未重跑完整 `npm test`，不改写WB-18汇总，不构成Linux或发布兼容通过。未改后端策略、认证、权限、锁、行情供应商、交易或schema；未推送、未合并、未部署、未签收、未实发、未新增费用，原1229项及五类数量不变。回退本批提交恢复WB-27镜像与测试，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-27 日历标签显式成熟时钟回补

仅在独立候选工作树变更，父提交 `defc241d6302407ca33da64b2470636f84275ffa`（WB-26，仅本地）。[验证证据](docs/validation/workbuddy-p0-calendar-explicit-clock-20261224.json)记录日历重载用例给 `usableBars` 传入2027-01-05的 `now`，却在 `validNext` 漏传并落回真实2026-12-24，目标2027-01-04尚未成熟；探针分别得到默认 `pending/false` 与显式 `matured/true`，联合修前35项34通过。

现只在有效标签和无效日历两处调用补齐同一显式时钟，并新增目标日15:09:59仍拒绝的反例，生产日历及标签规则Blob不变、未改系统时间。联合修后35/35、0取消、0跳过，`npm run check`、433个前端模块语法和diff检查通过。未重跑完整 `npm test`，不改写WB-18汇总，不宣称Linux或发布兼容。未推送、未合并、未部署、未签收、未实发、未交易、未新增费用，原1229项及五类数量不变。回退本批提交恢复WB-26测试，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-26 旧版控制器双版本精确迁移

仅在独立候选工作树变更，父提交 `12c1100a8c8ef9b5c3f5262b117dea6e27f39159`（WB-25，仅本地）。[验证证据](docs/validation/workbuddy-p0-legacy-controller-migration-20261224.json)记录当前 `public/assets/app.js` 已是SHA256 `d2929d30…` 的集合竞价分母与披露修正版，迁移器却仍只接受修正前 `f7a0d9ce…` 或旧受保护输出 `4fd5d0ad…`，真实锁会话测试在服务当前页面时抛 `Unknown legacy controller`，联合修前9项仅8通过。

字节探针证明修正版迁移输出不能等同旧输出：保留批准修正后的SHA256为 `2a08917a…`，只反向移除两处批准修正才逐字节等于旧 `4fd5d0ad…`。现两个精确输入分别绑定两个受保护输出，旧版迁移和双输出幂等均保留，两版各追加换行仍被拒绝；页面与 `legacy-source-editor.js` Blob不变，未扩大为任意哈希白名单。联合修后9/9、0取消、0跳过，`npm run check`、433个前端模块语法及diff检查通过。

多源故障切换另行穿透到真实 `研究目录须为0700`：Windows即使请求或chmod 0700仍报告0666，未删除权限门、未把该项计为修复或通过，也未取得Linux结果。本批未重跑完整 `npm test`，不改写WB-18汇总，不执行九视口或真机。未推送、未合并、未部署、未签收、未实发、未交易、未新增费用，原1229项及五类数量不变。回退本批提交恢复WB-25迁移器与测试，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-25 浏览器行情质量镜像与证据时钟平价

仅在独立候选工作树变更，父提交 `6232ea8aecaafab0f235c2ee4db64e98b38a5ed0`（WB-24，仅本地）。[验证证据](docs/validation/workbuddy-p0-browser-feed-mirror-20261224.json)记录V6_WEB旧 `feed-quality` 缺少后端已有 `visiblePrefixResearchEligible`，6项平价测试仅4通过；差异还包括精确股数/手数、`barEvidenceAsOf` 和重复身份资格撤销。现逐字节镜像该文件及最小纯函数闭包 `model-evidence-clock`、`research-context-evidence`、`observed-market-timing`、`a-share-calendar`，后端五份源文件Blob均不变。

原源相等断言扩展覆盖五组镜像，新增浏览器真实模块的迟到最后一根/新鲜feed可见前缀正例及feed不新鲜撤销反例，没有修改expected或忽略字段。浏览器与后端日期回归联合12/12通过、0取消、0跳过，六个JS文件语法和diff检查通过。未执行Chromium九视口或真机，未重跑完整 `npm test`，不改写WB-18汇总，不构成Linux或发布兼容通过。未改后端策略、认证、权限、锁、行情供应商、交易或schema；未推送、未合并、未部署、未签收、未实发、未新增费用，原1229项及五类数量不变。回退本批提交恢复WB-24对应镜像与测试，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-24 Windows npm与融合清单可移植基线

仅在独立候选工作树变更，父提交 `39e92c83dcdbdce94cfe81bba9b846f0e5c3374f`（WB-23，仅本地）。[验证证据](docs/validation/workbuddy-p0-windows-npm-artifact-path-20261224.json)记录三个测试直接 `spawn/exec npm` 在Windows得到ENOENT，简单改 `npm.cmd` 又为EINVAL。本批新增无shell辅助函数，优先使用 `npm_execpath`，否则在Windows以当前Node执行随附 `npm-cli.js`；数据源双入口、根check和融合永久消费者均保留真实npm调用及原业务断言。

解除启动故障后继续分离首因：根 `check` 实际39.338秒成功，原30秒上限改为仍有界120秒；融合验证器把Windows实际文件路径转为反斜杠，与POSIX清单误判集合不一致，现仅以 `relative.as_posix()` 统一路径。清单自绑定随后按设计拒绝 `verify.py` 旧哈希，只续签该行的真实4758字节和SHA256，基线、其他附件及完整集合/防篡改门不变。

三文件修前24/28，最终27/28、0取消、0跳过；三个npm入口、根check、融合清单和逃逸/篡改反例均通过。唯一失败仍为 `fs.symlinkSync` 的Windows EPERM，未删除、跳过或放宽，需适用环境验证。未重跑完整 `npm test`，不改写WB-18汇总，不构成Linux或发布兼容通过。未改生产服务器、认证、权限、锁、行情、策略、交易或schema；未推送、未合并、未部署、未签收、未实发、未新增费用，原1229项及五类数量不变。回退本批提交恢复WB-23对应文件，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-23 台账验证器Python UTF-8宿主契约

仅在独立候选工作树变更，父提交 `0f4d2f5af9fd621603751058ebb8ec51d112887f`（WB-22，仅本地）。[验证证据](docs/validation/workbuddy-p0-ledger-python-utf8-20261224.json)记录Windows中文locale下Python 3.13的stdin/stdout/stderr均为GBK，而测试按UTF-8写入补丁并解码输出，导致canonical中文目录键损坏及变异工作表 `KeyError`。只读ZIP/XML探针确认工作簿sheet名和60/78项目录真实存在；本批仅在解释器发现、内存变异、验证器调用和Git版本绑定四处测试调用加入显式 `-X utf8`，继续保留 `-I` 隔离，不改生产验证器、工作簿或任何安全断言。

定向修前12项仅2通过、10失败，修后12/12通过、0取消、0跳过，覆盖结构计数、全部变异反例、外部数据/宏/XML实体拒绝、版本绑定、严格模式和无Git边界。测试Blob由 `1f24eae1ebe9e58c89782ad9f0ea30e964b79468` 变为 `f401315e9fbab59fbf7273196007efb66e5b6ea1`；验证器与工作簿Blob分别保持 `84e32ac6300ec6b0a05057dac3390cc0e3663837`、`7da3911afa8eea0ff4ce32744c9532e97eda6761`。未重跑完整 `npm test`，不改写WB-18完整失败汇总，不构成Linux或发布兼容通过；未把228项/50模块工作簿混作1229项总台账。未推送、未合并、未部署、未签收、未实发、未交易、未新增费用，949/43/123/64/8/42及1229分母不变。回退本批提交恢复WB-22测试宿主，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-22 宏观模块68缺档空值保护

仅在独立候选工作树变更，父提交 `122427bb1224814359b745483f83e961b55e22d2`（WB-21，仅本地）。[验证证据](docs/validation/workbuddy-p0-macro-missing-module-20261224.json)记录 `renderDeepResearch` 已允许 `report?.research?.modules?.[68]` 不存在，却在接线处直接读取 `data.macroStudy`，缺档可在既有未知展示前抛TypeError。本批只改为 `data?.macroStudy`，正常模块数据、宏观时序政策、历史证据、页面布局和样式均不变，没有放宽既有源接线断言。

定向修前12项11通过、1失败，修后12/12；宏观时序、关系、原生UX和运行验收五文件联合58/58，均0失败、0取消、0跳过。`npm run check` 通过，仍验证433个前端模块且配置 `failures=[]`。未执行九视口浏览器或真机，未重跑完整 `npm test`，不改写WB-18完整失败汇总，也不构成Linux或发布兼容通过。未改认证、权限、锁、行情、策略、发布入口或schema；未推送、未合并、未部署、未签收、未实发、未交易、未新增费用，原台账不变。回退本批提交恢复WB-21模块68接线，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-21 TAP保留证据主机路径回补

仅在独立候选工作树变更，父提交 `11d021c4758495cd58cb0e217a68b8530d2550b7`（WB-20，仅本地）。[验证证据](docs/validation/workbuddy-p0-tap-host-path-20261224.json)记录失败证据保留测试把MSYS回报的 `/tmp/...` 直接交给Windows Node，后者误读为当前盘符下的 `C:\tmp\...`，在诊断断言前以ENOENT失败。本批只在win32测试宿主用现有 `cygpath -w` 转换回执路径并断言转换及TAP读取成功；非Windows保持原路径，生产运行器和TAP校验器Blob不变。

定向修前15项14通过、1失败，修后15/15通过、0取消、0跳过。首次超时、非零runner、writer=0、失败位置、重试成功及首次TAP SHA不被重试覆盖等原断言全部实际执行，未删除断言或改变超时与测试选择。未重跑完整 `npm test`，不改写WB-18完整失败汇总，也不构成Linux或发布兼容通过。未改生产、认证、权限、锁、行情、策略、发布入口或schema；未推送、未合并、未部署、未签收、未实发、未交易、未新增费用，原台账不变。回退本批提交恢复WB-20测试路径读取方式，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-20 共享调度测试夹具签名回补

仅在独立候选工作树变更，父提交 `f348cc7bc8a2ce24fd80956735afc3672009079e`（WB-19，仅本地）。[验证证据](docs/validation/workbuddy-p0-traced-scheduler-fixture-20261224.json)记录共享helper仍只识别旧 `tracedInterval(name,fn,ms)`，而生产已改为可注入 `schedule=setInterval` 的四参数声明，三个真实消费者修前合计30项仅10通过、19失败、1条件跳过。本批只让测试抽取器接受旧三参数配 `setInterval`、当前四参数配注入 `schedule` 两种完整精确声明，原trace注册和业务断言均保留；生产 `server.js` Git Blob前后均为 `54fc6f2252e8cd02c29e36c611ce3de81e76963a`。

修后三个真实消费者29通过、0失败、0取消、1个Linux `/dev/full` 条件跳过；相邻调度活跃度13/13通过。第一版精确正则的右括号转义错误已保留在机器证据中，修正后重新执行语法和全部定向验证。未在本批后重跑完整 `npm test`，不以局部结果改写WB-18完整失败汇总，也不构成Linux或发布兼容通过。未改生产调度、通知、权限、锁、行情、策略、发布入口或schema；未推送、未合并、未部署、未签收、未实发、未交易、未新增费用，原台账不变。回退本批提交恢复WB-19共享测试helper，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-19 状态卡抽取夹具依赖回补

仅在独立候选工作树变更，父提交 `256edddaf60150753d8d4f7167ccd624c5428efd`（WB-18，仅本地）。[验证证据](docs/validation/workbuddy-p0-state-card-fixture-20261224.json)记录 `1149-state-card-lines` 只截取生产 `stateObservationLines`，遗漏其既有 `TianShuAPI.closeReceipt` 依赖，修前两项均在业务断言前抛ReferenceError。本批只修测试抽取器，显式注入无收盘档案边界，并新增依赖实际调用及不伪造收盘字段的反例；生产页面字节和全部原断言不变。

定向3/3、原登记及状态卡五文件56/56通过。六个页面直接消费者44项为30通过、13失败、1跳过，保留studio启动、离线依赖和Windows符号链接既有边界；局部绿色不是完整Windows/Linux或发布兼容通过。未改业务生产代码、认证、权限、锁、策略、发布入口或schema；未推送、未合并、未部署、未实发、未交易、未新增费用，原台账不变。回退本批提交恢复WB-18夹具，后续依赖先逆序回退。

## 2026-12-24 · #1150 WB-18 完整回归 Windows 参数边界

仅在独立候选工作树变更，父提交 `227fb28c72fc5bca05cabc023afaa31af94ea360`（WB-17，仅本地）。[验证证据](docs/validation/workbuddy-p0-full-regression-glob-20261224.json)记录原完整回归把1,829个目标文件展开为74,997字符，Windows在测试前以 `Argument list too long` 退出126。现TAP及其他reporter路径都把 `tests/*.test.js`、`tests/*.test.mjs` 作为字面glob交给Node 22.6+，不再由shell展开；编译器预检、Python桥、并发、单文件超时、日志写入和完整性检查保持原样。

新增参数边界回归修前0/1、修后连同临时完整套件2/2，JS与MJS成功标记均实际回读。`npm run check` 通过；完整Windows Node 22.23.4原生回归真实执行27分钟，唯一结束计划及顶层结果17,782，Node汇总14,069通过、3,653失败、31取消、41跳过。完整性校验以失败摘要拒绝通过，原始TAP哈希和本地保留路径见证据；该结果不是Linux、发布兼容或生产验收。显式失败分类保留 `0700/0600`、`flock`、符号链接、`process.getuid` 等边界，1,272个其他失败尚不得统一归为环境问题。

未改业务生产代码、认证、权限、锁、行情、策略、发布入口或磁盘schema；未合并、未部署、未实发、未交易、未新增费用，原1229项和签收不变。WB-18及其父链尚未推送、没有本批远端checks；回退本批提交恢复WB-17运行器，后续依赖须先逆序回退。继续第①阶段无外部依赖缺口。

## 2026-12-24 · #1150 WB-17 持久研究缓存目录同步与同字节恢复

仅在独立候选工作树变更，父提交 `0d5ffede5163d41b74d2fc5c5837f77f4a310326`（WB-16，本批开始时仅本地）。[验证证据](docs/validation/workbuddy-p0-persistent-cache-durability-20261224.json)记录 `persistent-research-cache` 首次 `link` 后仍直接对目录 `fsync`，同字节重放及前次目录故障后的恢复又以只读文件句柄同步，Windows均在缓存已发布后返回 `CACHE_PUBLICATION_UNCONFIRMED`。目录步骤现复用 `settings-paths.js syncDirectory`；文件错误不能走该目录兼容边界。

同字节确认在非Windows继续使用只读句柄；Windows仅以 `O_RDWR|O_NOFOLLOW|O_NONBLOCK` 打开已核验的同一inode完成强制 `fsync`，不写字节、不替换、不重命名。新增故障注入证明：文件和目录各同步一次，零写入、零重新发布，重放前后字节及inode不变；文件 `EPERM` 恰好注入一次并只公开 `CACHE_PUBLICATION_UNCONFIRMED`，没有为测试暴露内部标记。

主脚本18项断言通过；工作器11项8通过、3项既有 `flock` 前置阻断，`cache66` 11项9通过、2项同样阻断；账本回执4/4、重复读取单跑1/1。WB-10至WB-16十四文件加无锁账本消费者联合151/151，0失败、0取消、0跳过。其他直接消费者仍有Windows符号链接、`flock`、锁持窗取消及完整HTTP末尾重放未通过，均单列且未计入绿色分母；上述联合不是完整Windows/Linux全量。

缓存schema、哈希、origin白名单、输入边界、首次文件写入和同步、发布协议、授权复核、原档/较新回执保护及内容替换所需系统锁均不变。未改行情、策略、认证、账户权限、发布或交易；未合并、未部署、未实发、未新增费用，原1229项及签收不变，第①阶段尚未全部完成。WB-16/WB-17准确SHA仍待推送后检查及Linux Node 22完整适用回归。

## 2026-12-24 · #1150 WB-16 统一研究运行包与持续研究持久化

仅在 `workbuddy/fayo-lineage-coverage-20261223` 独立候选分支变更，父提交 `1990a9e2d89bd7b3b4d12d68e815a28dd36b3014`。[验证证据](docs/validation/workbuddy-p0-integrated-run-durability-20261224.json)记录 `integrated-run-bundle` 在写入五个归档文件后，以只读句柄执行文件 `fsync` 导致 Windows 25 项前置失败；现改为在同一独占可写 `wx`/0600 句柄上写入并强制同步，文件 `EPERM` 和其他错误仍失败关闭。仅最终目录重命名后的根目录同步复用 `settings-paths.js syncDirectory`。

真实消费者 `continuous-research-ops` 随后暴露 `operations-status.json` 的目录同步仍为直接 `fsync`；本批只将该目录步骤接入同一边界，状态文件写入、文件同步、输入身份、程序指纹、重放、旧档案复用及篡改拒绝不变。修前运行包三文件54项27通过、27失败；生产修复后51通过、3项符号链接平台失败。最终运行包57/57、持续研究13/13、WB-10至本批十四文件147/147，均0失败、0跳过。

Windows目录路径反例以真实junction继续执行；文件符号链接不可用的子断言明确留给适用环境，没有用目录反例冒充链接覆盖。源码变化反例已移除 `/proc` 依赖并实际验证重启门。WB-15远端准确SHA为11成功、11条件跳过、0失败，仍不冒充完整Linux验收。未改schema、行情、策略、认证、账户权限、发布或交易；未合并、未部署、未实发、未新增费用，原1229项及签收不变，第①阶段尚未全部完成。

## 2026-12-24 · #1150 WB-15 第①阶段历史回补预算目录同步

仅在 `workbuddy/fayo-lineage-coverage-20261223` 独立候选分支变更，父提交 `5cdca48ad22afd9ae95df9ccb2e13ca3342edd14`。[验证证据](docs/validation/workbuddy-p0-history-budget-sync-20261224.json)记录 `history-backfill-budget` 在真实历史回补预算保存后仍直接对目录 `fsync`，导致 Windows 上预算初始化、轮换、退避和真实 `klineBackfill` 预留失败。本批复用同一 `settings-paths.js syncDirectory`，文件同步、固定路径、每日/单批上限、任务身份、失败关闭、磁盘 schema 和“先持久化、后供应商调用”不变。

修前16项2通过、14失败；生产修复后14通过、2失败，剩余两项均为 Windows 无文件符号链接权限。最终定向16/16、WB-10/WB-14及本批八文件74/74、WB-13二十文件173/173，均0失败、0跳过。支持符号链接的环境保留原安全断言；Windows 未覆盖的链接子断言不计通过，第二项另以真实临时路径目录冲突验证持久化失败仍先于供应商调用。相邻两个归档套件51项中50项均被既有研究目录 `0700` 拦截，未计业务通过；收盘卡片一次性探针还确认目录同步后仍有 `0600` 回读门，相关探索补丁未保留。

未改认证、账户权限、发布入口、行情供应商、预算阈值、策略、通知或交易。`complete-development` 已重分类为 `0700` 首因，studio fatal 首因为系统 `flock` 缺失，均留第③阶段，不删除安全门。WB-14远端11项成功、11项条件跳过只属于 draft preflight 等实际范围，不冒充 Linux Node 22 完整验收；本批准确 SHA 仍须适用完整回归和发布兼容核验。未合并、未部署、未实发、未交易、未新增费用，原1229项及正式签收不变；第①阶段尚未全部完成。

## 2026-12-24 · #1150 WB-14 第①阶段观察日志目录同步回补

仅在 `workbuddy/fayo-lineage-coverage-20261223` 独立候选分支变更，父提交 `619810e6eccad5f617ffb848a11776b0a4fb045b`。[验证证据](docs/validation/workbuddy-p0-watch-journal-sync-20261224.json)对应最新八阶段顺序的①基线与P0修复：WB-10只修了云快照和板块归档，`research-watch-journal` 仍直接对父目录 `fsync`，导致真实 `eight-point-closure → commitWatchJournal` 在Windows失败。本批复用同一 `settings-paths.js syncDirectory`，文件同步、锁、摘要CAS、其他I/O故障和磁盘schema不变。

修前同组14项9通过、5失败，均为目录 `fsync EPERM`；修后14/14、WB-10自包含44/44、既有二十文件联合173/173，均0失败、0跳过。Windows无文件符号链接权限的对应子断言保留给适用环境，目录junction拒绝已实际执行；POSIX 0600模式位不冒充Windows ACL验证。未改认证、账户权限、发布入口、策略、通知或交易，准确SHA仍须Linux Node 22完整适用回归和发布兼容核验。未合并、未部署、未实发、未交易、未新增费用，原1229项及正式签收不变；第①阶段尚未全部完成。

## 2026-12-24 · #1150 WB-13 公开因子真实消费者与执行隔离

仅在 `workbuddy/fayo-lineage-coverage-20261223` 独立候选分支变更，父提交 `4e4fd0df33142cdb2be4a1ef2376f1e3e70a4939`。[验证证据](docs/validation/workbuddy-public-factor-consumer-20261224.json)记录既有 `featureObservation` 的 CORD20、VSUMD20、WVMA20 和 Amihud 四因子进入 `historicalExplanations → complete-workbench`。只读独立 `stock.factorHistory` 和共享 `decisionAt` 下已知的显式研究日历；原 `stock.bars` 继续承担未复权评分与执行价，调整后因子价格不得进入执行账本。

最终公开因子定向44/44、20文件联合173/173、研究回复权限46/46，均0失败、0跳过。新增 `factorHistory` 合法改变 paper/策略回放的数据集身份和派生信号ID；测试先复用原回放审计逐条验证哈希及引用，再归一化身份并深比较完整执行对象，没有删除产品指纹或忽略订单、成交、现金、持仓、权益和指标。扩展31项组合实测26通过、5失败，分别为既有studio启动、3项模型训练依赖和Windows `flock` 环境；另项模型文件6项中3通过、3项同样因训练依赖失败，均未计通过。

只读独立终审复跑上述定向及联合回归，结论为无P0/P1阻断，可形成隔离候选；同时保留非阻断P2：当前workbench夹具有91个signals、0个orders，非空订单/成交路径尚未演练，须在第④阶段以非零成交隔离对照补验，不能宣称该路径已经覆盖。

本批不改安装、认证、磁盘schema、发布入口、账户权限、正式策略阈值或权重；不证明IC/IR、样本外、成本、容量或因子有效性。未合并、未部署、未实发、未交易、未新增费用，正式签收及Issue #168不变。新准确SHA仍须Linux Node 22适用CI与发布兼容核验；回退本批提交恢复WB-12行为，后续依赖须先逆序回退。

## 2026-12-24 · #1150 WB-12 序列描述证据与统一历史决策时钟

仅在 `workbuddy/fayo-lineage-coverage-20261223` 独立候选分支变更，父提交 `5d455b12a5fded94dae365363662fe4468056bce`。[验证证据](docs/validation/workbuddy-close-sequence-consumer-20261224.json)记录既有 `closeSequenceResearch` 以白名单描述字段进入 `historicalExplanations → complete-workbench`，后验 `responseReplay` 继续隔离。旧调用仍固定末柱当日15:00；显式 `history.decisionAt` 只允许同日15:00至23:59:59.999（北京时间）且不得位于未来，扫描、评分、RPS、OHLC和序列共用该时点。

最终定向37/37、WB-11原19文件联合153/153，均0失败、0跳过。独立终审对旧版做内存逐字段对照，未发现P0/P1阻断；后补上游诊断reason及15:09:59.999、23:59:59.999、未来+1ms边界后已重跑上述回归。Windows既有studio启动、时间夹具和目录同步限制仍未闭合，不能宣称全量或Linux通过。

本批不改安装、认证、磁盘schema、发布入口、账户权限、正式策略阈值或权重；不证明IC/IR、样本外、成本、容量或因子有效性。未合并、未部署、未实发、未交易、未新增费用，正式签收及Issue #168不变。新准确SHA仍须Linux Node 22适用CI与发布兼容核验；回退本批提交恢复WB-11行为，后续依赖须先逆序回退。

## 2026-12-24 · #1150 WB-11 策略证据真实消费者与历史可见性门

仅在 `workbuddy/fayo-lineage-coverage-20261223` 独立候选分支变更，父提交 `302ad9adc72baf33ac39e5350f1c3b496947a037`。[验证证据](docs/validation/workbuddy-strategy-evidence-visibility-20261224.json)记录 early、板块、RPS 和 OHLC 波动复用现有公式进入 `historicalExplanations → complete-workbench` 的附加证据链；early/sector 不再改变原观察资格与排序，声明K线的截止可见性在原评分前失败关闭，RPS统一修订、报价和最终性时钟并逐柱拒绝混合复权及公司行为。

19个策略、行情身份和真实消费者测试文件实测150/150，0跳过；独立终审重跑未来修订999、迟到quoteAt、final:false、stale feed及扩展绕过探针均通过，不再阻断候选提交。更大116项Windows组合在最终时钟修复前为111通过、5失败，失败保留为时间夹具、目录fsync、studio启动及0700权限边界，不能宣称全量或Linux回归通过。

本批不改安装、认证、磁盘schema、发布入口、账户权限、正式策略阈值或权重；只形成候选研究证据，不证明因子有效性或可交易性。未合并、未部署、未实发、未交易、未新增费用，正式签收及Issue #168不变。新准确SHA仍须Linux Node 22适用CI与发布兼容核验；回退本批提交恢复WB-10行为，后续依赖须先逆序回退。

## 2026-12-24 · #1150 WB-10 Windows目录同步与云快照恢复

仅在 `workbuddy/fayo-lineage-coverage-20261223` 独立候选分支变更，父提交 `14b5f1b6b060f1f8445f94c3382cc4ea62c5b1ac`。[验证证据](docs/validation/workbuddy-windows-directory-sync-20261224.json)记录云快照和板块不可变归档统一复用 `settings-paths.js` 的目录同步边界；只处理 Windows 不支持的目录 `fsync` 错误，文件同步、替换读回、其他 I/O 故障、回滚及恢复不确定门不变。

云快照发布 15/15、恢复不确定门 5/5、Windows 同步边界 1/1、板块归档 7/7，均 0 跳过。WB-09 已加入的 `product-market-scope.test.js` replay 板块映射断言补跑 16/16。以上均为隔离合成夹具，不是自然盘中、生产或交易验收。

本地 `release-compatibility.cjs` 已执行，但隔离 R2 发布测试在 Windows 因 `process.getuid is not a function` 失败，不能计为发布兼容通过；新准确 SHA 的 Linux Node 22 门禁仍待核。磁盘 schema、认证、权限、发布入口、账户和正式签收不变。未合并、未部署、未实发、未交易、未新增费用。回退本批提交恢复 WB-09 行为，保留私有档案。

## 2026-12-23 · #1150 WB-09 名册绑定市场广度

仅在 `workbuddy/fayo-lineage-coverage-20261223` 独立候选分支变更，父提交 `7938369a8350cbbe02cf025defdb0e6243f77f8c`。[验证证据](docs/validation/workbuddy-roster-bound-breadth-20261223.json)记录市场温度与广度必须绑定同日已回放交易所名册、同批发布版本、整体及逐板块覆盖；缺独立市值分母时不输出拉权重结论。合法完整同批样本保留原正常业务路径，但不形成交易所认证、生产准入或交易授权。

实际复验为市场质量及外围证据 24/24、原消费者合同 144/144、资金流及冷市场 5/5、真实隔离 HTTP 5/5，均 0 跳过。HTTP 行情和名册仍为明确合成夹具；真实交易所档案 replay 后板块映射断言已加入原测试，但本地安全命令限制下未执行，须由新准确 SHA 的适用 Linux CI 复核。云市场联合回归仍有 13/16 失败，已定位 Windows 目录 `fsync` 边界，留 WB-10 独立修复，不能将本批视为全量回归通过。

安装、认证、存储 schema、发布入口和账户权限不变。未合并、未部署、未发送通知、未交易、未新增费用，正式签收及 Issue #168 不变。回退本批提交即可恢复 WB-08 行为，保留原有原始档案和私有数据；若有后续依赖须先回退依赖提交。

## 2026-12-21 · #1149 隔离候选本地模拟日报

基线 acff9a62。仅当 V6_ISOLATED_BOOT_SMOKE 和 V6_LOCAL_PAPER_REPORT_ONCE 同为 1 时，启动恢复后调用一次原 executionReportRuntime().tick()。默认关闭。保留原主实例权限、交易日历、持久退避与证据目录。只写模拟日报与任务记录，不发单、不改账户、不启用行情采集或通知。生产调度、发布、签名、鉴权、停写和回滚入口保持原样。任务异常仅记录日志，读取端保留缺档状态。隔离原档与双账核验见 [C10/C27](docs/validation/fayo-1149-paper-pass.json)。关闭开关并重启隔离实例即可恢复默认启动行为，代码回退用反向提交，保留原档。

## 2026-12-21 · #1149 浏览器回执与只读盘后诊断

以 3207ab48 为本轮基线。879c8697 将浏览器接受授权、改密和撤权的原生成功回执限定为自有布尔值。36fb97c7 增加只读缺日线诊断。原路由、服务端身份与票据、备份格式、Windows 启动入口和部署权限不变。两笔提交均通过 14 项适用 CI，跳过 11 项。在 36fb97c7 隔离实例重跑 verify_access49.py 普通及 --isolation 场景，授权、拒绝与撤权结果分别同 access-workflow 和 device-isolation 回执逐字节一致。未部署，未改线上账户。按逆序 revert 36fb97c7、879c8697 可恢复，若有后续依赖先回退依赖提交。

## 2026-12-21 · #1149 换手率倍数统一

[STR01 原始条件核对](docs/validation/fayo-1149-turnover234.json)。实时扫描与收盘复盘复用原 quantHistoryConditions。条件 3、4 缺前五日任一有效换手率时不缩短分母。保留当日真实零换手和独立条件，未改阈值。12 月 18 日 5571 份完整同花顺日线前后结果相同。12 月 21 日 239 份腾讯日线缺证，条件 3、4 全部未判定。未改安装、认证、发布链或数据格式，未部署。回退使用独立工作区 54c6269dd4babbcebc2b1c8f22a1dda0e9f2264a，保留原始数据。

## 2026-12-21 · #1149 公司行为与复盘交接

[原始日线核验](docs/validation/fayo-1149-actions233.json)。C37、STR07 和 Radar 共用窗口，区分已声明发生公司行为、缺少声明和已声明无事件。已发生的窗口不再触发重复补价，缺证与受影响窗口不计算表现和止盈止损。真实 26 股 3120 根日线没有公司行为声明，已发生分支只有定向测试。未改安装、认证、权限或部署入口。未部署。回退至独立目录 336aa4938a7d249540eca63da682c16c0fcf6f9e，并保留配套原始档案。

## 2026-12-21 · #1149 独立发布同源原价

[C37、STR07 三路策略原价回读](docs/validation/fayo-1149-close232.json)。239 份日线隔离执行，趋势 30、连续收涨 2、涨停前 20，共 47 只证券。首次冻结保留独立原价及同源前复权核对，未改策略阈值、历史档案或正式决策。安装、认证、发布入口不变。未部署。回退至独立目录 189c41039f546936013df7f8e714598ff488b28b，保留数据副本。

## 2026-12-21 · #1149 独立发布复盘窗口

[C37、STR07 真实归档双宽度验证](docs/validation/fayo-1149-windows231.json)。235 份发布记录中趋势扫描 275 行，去重后 221 个版本。1105 个窗口中原发布缺证 221，待收盘 442，日历未核实 442，已回验 0。未替代正式决策分母。变更限于回读投影、原页面及缓存版本，安装、认证和发布入口不变。未部署。回退至独立目录 29ab7b1479608bfca24b7797abd97d3042f5a4ff，保留原档。

## 2026-12-21 · #1149 收盘归档续采与同批核对

[收盘与页面实证](docs/validation/fayo-1149-close230.json)。MD02、MD18、STR01 复用上批独立运行包 2f13199a05611161da944d010d752a42f1f7700b。市场总览到六条件命中页同批，239 只评估，238 只有评分，97 只命中。尚缺 2792 只符合评估范围的历史。原采集已自行暂停，旧日志无法区分连续缺失与访问限制，不盲目重试。未修改运行服务、安装、认证或发布入口，未部署。回退使用上述独立包并保留原档。

## 2026-12-21 · #1149 共享研究刷新与日线归档

[原始回执摘要](docs/validation/fayo-1149-refresh229.json)。同股同批共享公告刷新，公共上下文并发只封存一次。归档前核对原始收盘时点，提前回包不改时间戳。未部署，回退到独立目录 de5a2b7ee8cd30ea10f21de8ad735abfb4a7cade，保留现有归档和运行进程。

## 2026-12-21 · #1149 个股量价与当前公告目录

[双端真实页面及目录证据](docs/validation/fayo-1149-joint228.json)。C06、C19、C40 共享版本。公告核对不改信号，隔离实例默认禁用目录联网。未合并、未部署。上批回退点 e4ff853a6dd535fd8135c23193d97039d7f2833b。仅在独立工作区回读，保留现有采集。

## 2026-12-21 · #1149 个股研究长期规范与实证

先读 [交接和两份强制规范](docs/validation/fayo-1149-handoff-latest.md)。新增同口径位置计算、自动研究解释及公告取证队列。目录不等于公告正文，尚待联合页面实证。未部署，回滚基线 7cfd6a141734a1212d57bcd70ebde0ea5139451d，保留历史及原始台账。

## 2026-12-21 · #1149 板块原批恢复

仅在十四条件研究中使用同日、同源、同批、足额并逐股核验的原板块映射。未更改实时板块状态、交易门槛或签收。原 31 只腾讯日线逐文件复核一致，24 只满足第 5 条板块数量门槛，7 只仍未判。独立目录回滚 a3fe50813dec14cbba4adcc18cd20f789ce0c1ad 及配套数据，旧版不展示归档板块时点。

## 2026-12-21 · #1149 十四条件输入与并发

手动和定时扫描共用在途执行。失败不报旧结果为新一批，按原证券记录缺输入原因。离线回放四次重叠 POST 共用一次原扫描，双端各核对 434 项判据。未改变阈值、签收或账户，兼容检查 37 项通过。独立目录回滚 6e6c5b9895cecafd86480293177992b90f38cd26 并保留配套数据，旧版不展示逐股输入缺口。

## 2026-12-21 · #1149 十四条件未判定证据

修复长批次零通过无法替换旧命中、后到的旧命中覆盖新批次，以及连续零通过重启读回旧时点。原卡和原池区分排除、缺输入和未判定。保留旧 30 条和新 120 条窗口，不改变阈值。无签收、部署或执行授权变动，独立目录回滚 3fc0f5539101fe1acb978a626dfc9007cbdfcde4 及原配套数据。旧版不能完整识别新长窗口。

## 2026-12-21 · #1149 FN081、C26

读取已存板块移除三条错误 GET，沿用原入口显式运行任务。区分目录观测和成员批次，收盘摘录按版本另读，未向供应商再次请求。回放双宽确认 67 只收盘归属，完整目录和关联仍待核。无存储迁移、正式签收或部署，独立目录回退 f27f94e9e16f7d0cc02a31357d7d0cd0e21043db 并保留数据。

## 2026-12-21 · #1149 ACT03 双端刷新

冻结首页与移动入口共用刷新状态。手动一次保留暂停，不自动恢复轮询，行情通过校验后才更新共享个股。12 月 18 日收盘原档在临时实例双宽页面验证，非自然盘中或真机。无数据迁移，无真实发送，签收不动。独立目录回退 7340216b27ca7ff1d95e403985668a43c56a3372 并保留配套数据。

## 2026-12-21 · #1149 FN005、POOL04、C23、REVIEW09

盘中动量区分名册缺报、条件排除及未判定，按原版本和有效期共享基础扫描。复盘按 days 匹配期限，中央决策缺口附原冻结原因。空名单新键版本 3 兼容旧记录，无改写。历史回放不计实盘，正式签收未动。定向放行兼容 37 项通过，独立目录回退 8716b7536a68f4cbf0d53737fd8027368c617505 时保留配套数据副本，旧版无法识别新去重语义。

## 2026-12-21 · #1149 C16、FN061 找回标识

修复冻结首页和移动入口加载验证码组件时的相对路径，默认待核对，只读隐藏，编辑核对脱敏格式。双宽临时实例禁外连，错码、取消、客户端过期及成功换绑后重载均已核对。原始台账候选增加两项，正式签收未改。无真实发送、凭据变更或部署。独立目录可回退 cfcf78524302503df05ad4521a85d749f6d97d73，保留数据副本。

## 2026-12-21 · #1149 RT091 恢复核价

恢复时间仅取通过原估值门禁的报价，排队复核拒绝时间倒退。临时双账与历史档案实测 5582 条过期，未判定恢复。风控定向 42 项、发布兼容 37 项通过。原数据保留，独立目录可回退 d3cf1ce6c371fe4d8816560ef0d397db8a6548af，无存储迁移或发送权限变化。

## 2026-12-21 · #1149 RT075、C32 研究预检

当日已冻结后，重复预检仅依据观察链核对跨日数据来源。缺资料保留待补状态，来源冲突阻断，页面区分未核实与零天。定向 15 项、发布兼容 37 项通过。无模型调用、交易、真实推送或存储迁移。独立目录可回退到 5ee251210de1919468bad355b54d4cd675f6ae49，保留原始数据副本。

## 2026-12-21 · #1149 RT024 学习标签时点

学习进度、样本质量与融合分档按目标交易日 15:10 及实际接收时点核对，竞价隔日补验只读原日线。新回执增加接收时间，旧记录不补造，未迁移存储。原始 125 条记录中没有符合次日目标的成熟融合样本。发布兼容 37 项通过。独立目录可回退 9d930bde，保留数据副本，未调整发布、凭据或交易权限。

## 2026-12-21 · #1149 C07、C25 首开权限与偏好保存

正式桌面和移动页面按身份加载。只读首开不请求编辑专用数据，公共诊断保留。偏好使用表单原版本，冲突后只读回，不重发。未确认回执不判定受理或投递。仅改前端及缓存版本，不变更后台、密钥、发布流程或账户格式。独立目录可回退 f9504193。未向外发送。

## 2026-12-21 · #1149 RT052 十四条件独立归属

策略统计和股票池共用原始批次校验，独立展示十四条件逐股原判。编辑及查看端各核对 16 只、224 条判据，不计入精选池。保留未通过状态。回退至 b557b930，未改发布入口、持久化或交易权限。发布兼容 37 项通过。

## 2026-12-21 · #1149 C26 研究档案

C26 卡片及诊断共用逐根核对，拒绝错源、错版与未知视图，空档明确返回所查证券和来源。腾讯原始回放、双身份和异常对照见 fayo-1149-archive214.json。待集成 102、开发 126，完成 929，盘中 8，外部 64。无存储迁移、发布入口或凭据变更，发布兼容 37 项通过。回退可在独立目录取 870aaf1d，保留既有数据与运行实例。

## 2026-12-21 · #1149 整合后 C22 午休回测

回测沿用收盘运行时的同一日历，在午休读取冻结名单与已完成历史日线。当前任务和已保存结果分列，停止等待保留后台编号，拒绝冲突编号。双角色历史回放见 fayo-1149-recess213.json。5563 只入样、216957 个样本，未认证历史成分股。开发 127、待集成 101，完成 929，盘中 8，外部 64，正式 453 不变。实体设备待验。独立回退 ea60b35c，无持久化迁移。

## 2026-12-21 · 统一候选 6ceda93d

[接续入口](docs/validation/fayo-1149-handoff-latest.md)记录双父、版本与回退点。[解包验证](docs/validation/fayo-1149-package211.json)核对 2379 个运行文件、26 个控制文件及 R10 双身份读回。原两份历史说明的数组示例改为行内代码，避免被识别为本地链接。仅文档与证据，回退本提交不改运行及台账。

## 2026-12-21 · #1148 开发成果统一至 #1149

唯一候选为 #1149。整合父提交 ef7083c8 与 561e4121，原远端 8613eb83、561e4121 均可回读。32 处冲突按模块处理，恢复遗漏的个股授权、无日线及分页参数验证。整合回归 561、发布兼容性 37 通过。保留原三表与正式 453，候选 476，待集成 100，盘中 8，开发 128，外部 64。见[逐文件清单](docs/validation/fayo-1149-integration211.json)和[接续说明](docs/validation/fayo-1149-handoff-latest.md)。独立 worktree 可回退至第一父提交。未向 dev、主分支或 #1148 写入，无生产变更。

## 2026-12-21 · #1149 R10 雷达私密条件隔离

自选价格条件优先于冲突的公开标识，发现、实时投递、查档、复盘和策略引用统一隔离。原始腾讯同批报价在隔离账户按昨收设置自选，双端实际核对同股公开及私密来源、仅私密证券和四个私密标识。见 fayo-1149-privacy210.json。候选新增一项至 476，正式 453 不变。未计自然盘中，未实发。回退本提交恢复旧投影，无数据迁移。

## 2026-12-21 · #1149 接续运行包 5091de79

[交接入口](docs/validation/fayo-1149-handoff-latest.md)已指向含重复主源保护的代码与包。解包 2377 个运行文件和 26 个控制文件逐项核对。双端版本、档案和日期回包见 fayo-1149-package208.json。上包 82eba211 可独立回退。未迁移数据，未变更签收。

## 2026-12-21 · #1149 主源重复与同刻冲突

MD07、MD12 的主源重复计数保留，逐条核实原始时点及稀疏字段，冲突不得进入发布评估。见 fayo-1149-duplicate208.json 和接续文档。回退本提交恢复 82eba211 消费逻辑，无数据迁移。原号及正式签收不变。

## 2026-12-21 · #1149 跨账号接续

[接续总指令及 1229 个原号](docs/validation/fayo-1149-handoff-latest.md)关联代码 82eba211 和运行回执 fayo-1149-package206.json。原包独立解压核对 2376 个运行文件、26 个控制文件及双端查档。五类数量不变，午间未取得盘中八项回执。仅文档和去敏证据，回退本次提交不影响运行与采集。

## 2026-12-21 · #1149 MD07、MD12 行情批次证据

主源未预计算也保留时序约束。入队复制字段凭据，同刻补量比及五分钟涨幅必须绑定原价。5582 条原档批次中另作改价和重复两项隔离对照，均排除。8 股 14 组自然重复收包见 fayo-1149-batch206.json，前证据见 duplicates160、index-order。未计自然切源验收，口径仍为 928、101、8、128、64。回退本提交恢复上版批次判定，无迁移。

## 2026-12-21 · #1149 R06 与 R09 雷达查档和版本隔离

纳入共享规则分类源码指纹，公开记录同时显示留档与运行版本。旧版和版本不明的记录不得在当前版本下继续确认。按证券校验原档时间、日期和版本后恢复。修改查询日期使在途查询失效，返回页只恢复已显示日期。两身份原页展开 24 至 34 只，逐股核对 936 条原记录的最新版本，实测 21 日、18 日无记录、19 日拒绝及迟到回包隔离。见 fayo-1149-scope205.json。已签 453 和候选 475 合计 928，待集成 101，开发 128，盘中 8，外部 64。回退本提交恢复原查档与版本识别，无历史资料迁移。

## 2026-12-21 · #1149 R16 核验脚本

补齐逐股核验脚本收集原档所需的路径导入。回退仅影响实证导出，产品代码与计数不变。

## 2026-12-21 · #1149 R16 同类规则去重

原生信号、五条公开规则和复盘共用策略类别。9 只证券 17 条双标签记录中，原生涨停和涨停及连板观察同版同源同价同一时点。按原留档时点在两端打开 601595、605289，保留两个规则编号，明确同属一类。缺跨类增益实证，R16 仍待集成。无评分、排序和交易权限变更。详见 fayo-1149-family203.json。回退本提交恢复旧分类展示，不改原档。

## 2026-12-21 · #1149 Radar 实时运行日志与动态进度

复用原公开事件流，名册批次入队和中止时更新页面。更新提示失败不会终止扫描。原盘中批次及 13 只信号档案在双端隔离回放，原页保持打开，看到排队、处理和清空。5582 只入口实算，129 只至少核对一条公开规则，未计自然盘中八项、实盘信号或设备送达。见 fayo-1149-queue194.json 和 fayo-1149-radar202.json。R14、R15 候选完成，已签 453 与候选 473 合计 926，待集成 103，开发 128，盘中 8，外部 64。回退本提交恢复旧刷新行为，不改变存储。

## 2026-12-21 · #1149 竞价后的同股同日历史观察

16.a、16.b 复盘复用已发布行情与原竞价档案，撮合前指示价另核腾讯 09:25 逐笔成交及开盘字段，合并可知时间取最晚回执。独立启动双端核对三份原快照，09:30 可比 24 只，09:40 和 11:20 各 42 只。见 fayo-1149-followup201.json。原始序列稀疏，保留有效窗口和失败判定缺口。17.a 分钟研究量能中位数仅取此前正成交量，后续成交量不能改变先前放量时点。未调整策略阈值。回退本提交恢复原投影和页面，不写入历史资料。

## 2026-12-21 · #1149 盘中动量缺项和初筛时效

FN005、POOL04 和 MD30 共用原批次最早报价截止时点。按首次排除原因统计 4259 只，逐股展示 164 只未判的来源和缺项。原 10:50:18 批次的初筛有效期至 10:59:06。历史回放在隔离环境核对编辑读取、重算及只读端过期撤下，详见 fayo-1149-momentum200.json。缺原生涨速仍待集成，未计自然盘中命中。回退本提交恢复原动量展示，不涉及存储迁移。

## 2026-12-21 · #1149 FN017 与 REVIEW08 原始竞价分时

复盘详情从原留档读取分时，分列撮合前后、接收和观察时点、入选依据与风险。异常分钟序列拒绘，缺口不连线。两端实读 43 条中的全部 10 只带分时记录，核对 106 个分钟点，另核 002660 缺档。详见 fayo-1149-auction199.json。次日尚未成熟，两项保留待集成。回退本提交恢复原展示，原档不变。

## 2026-12-21 · #1149 EV02 与 POOL08 原判据回读

十四条件原页面分列命中、未命中、未判和第 11 项排除，后续保存明细上限与原 120 只扫描上限一致。午间原档 57 只实评，保留 30 只明细，两端逐条核对 420 条判据。另 27 只未留存，不倒填。异动轨迹从目录和汇总进入，11 条历史记录保留撤销提示，不计当前信号。前一交易日日线仅供新鲜端点核对，同批回放另补 573 只基准，不改原扫描数字。详见 fayo-1149-pool198.json。已签及候选 924，待集成 103，开发 130，盘中 8，外部 64。回退本提交恢复旧展示与读取，不变更原始快照。

## 2026-12-21 · #1149 MD29 量化排名与自然到期

盘中报价和接收时点在排名前校验。量化、竞价、动量和洗盘基础缓存按连续竞价段截断。使用腾讯两批原时点行情在临时实例核对，旧批 5582 条过期，数量未知。11:20:36 批次评估 3026 只，命中 362 只，最早报价 11:18:42。两角色自然到期后转历史，聚合保留来源筛选并移出到期结果。详见 fayo-1149-rank197.json。范围未齐不报完整，MD30 即时核价另核。已签及候选 922，待集成 105，开发 130，盘中 8，外部 64。回退本提交恢复前版门禁和前端，无存储迁移。

## 2026-12-21 · #1149 R11 原雷达后台集成

已读操作按信号和版本核对写入回执、接口回读与界面刷新。临时实例恢复 245 条公开记录，查看端与编辑端分别操作 002724、002491，重载和文件核对通过，旧版重提均拒绝。见 fayo-1149-receiver196.json。原档未改，私密信号证据仍待核。已签及候选 921，待集成 106，开发 130，盘中 8，外部 64。回退本提交恢复此前界面，不改接收档案。

## 2026-12-21 · #1149 EV01、R13 同批六形态与量化分列

腾讯 11:10:16 原批次临时实例重读。5582 只中 5439 只未过雷达入口，143 只通过。仅主文件不存在时按证券读取 V6_CLOSE_HISTORY_DIR 中符合量化校验的上个交易日前复权日线，日线覆盖由 77 只增至 143 只。短窗独列。双端另核量化 366 只、367 条命中，条件 5 未判。见 fayo-1149-patterns195.json，不认证即时信号。候选及已签 920，待集成 107，开发 130，盘中 8，外部 64。回退本提交恢复此前读取和展示，原数据不变。

## 2026-12-21 · #1149 R03、R04、R12 雷达公开扫描

基础筛选与即时准入分别对账。使用腾讯 11:00:18 原盘中批次、同日名册与 13 只公开原档，在临时实例将未改时点的输入交给原队列。5582 只进入筛选，129 只至少核查一条公开规则，32 只匹配，5453 只均未检查。发布时满足即时行情门槛 2900 只，复核时已过期，不得用于即时确认。双端与运行日志见 fayo-1149-queue194.json。历史批次复核不认证全部策略或实盘。已签及候选 918，待集成 109，开发 130，盘中 8，外部 64。回退本提交恢复原统计与缓存版本，不动数据。

## 2026-12-21 · #1149 盘中动量范围与排除凭据

10:50:18 腾讯行情与同日名册 5582 只，规则范围外 196，板块范围外 963，4259 只已能据原条件排除。164 只缺原生涨速，未判定。编辑双宽主动重算及查看读取均保留未知命中数。见 fayo-1149-momentum193.json。仅确认 FD233、236、237、239 至 242。字段 270/297，接口 64/68，已签及候选 915，待集成 112，开发 130，盘中 8，外部 64。回退本提交恢复旧统计与缓存版本，不改评分规则或原档。

## 2026-12-21 · #1149 FD141 四卡雷达记录

独立校验雷达回包后仅提取原档观察，不让单条风险否决使整批状态失效。设置页定向核对 C01、C02、C17、C38 共 13 只证券的首次发现、记录、修订与状态，七种异常对照不计符合。见 fayo-1149-radar192.json。字段 269/297，接口 64/68，已签及候选 908，待集成 113，开发 136，盘中 8，外部 64。回退本提交恢复诊断与缓存版本，不改原档。

## 2026-12-21 · #1149 R05、R08 雷达原始凭据

修正恢复后按处理时刻判断报价过期、同规则更新后漏显报价和版本切换继承旧条件的问题。两身份在两个真实截面核对 167 条及 245 条公开原档，分别恢复 11、13 只。688023、688489 各两条规则仅一组报价。未发送通知。见 fayo-1149-radar191.json。仅有一个实际版本，跨版本隔离对照不计 R09 完成。已签及候选 907，待集成 113，开发 137，盘中 8，外部 64。回退本提交恢复原读写与缓存版本，不改原档。

## 2026-12-21 · #1149 POOL19 涨停图谱

目录与聚合双入口在编辑桌面及查看手机核对东财 36 条，退市整理排除 0。共用十四条件原始凭据校验，保留收盘时点限制。原始接收 09:55:54，落盘 10:30:35，展示首封与待复核风险，不能推断当前仍封板。见 fayo-1149-limits190.json。已签及候选 905，待集成 115，开发 137，盘中 8，外部 64。回退本提交同步恢复页面、状态回包与缓存版本，不改原档。

## 2026-12-21 · #1149 FN008 短线速览

修正跨厂商、跨交易日和缺数误判。收盘档校验摘要与同花顺当日分页证据共用原有解析器，缓存只共享公共数据，每次重核候选批次和权限。10:28:48 原始当日池 53 只，上期 50 只，连续 8 只，反馈率 16.00%。编辑双宽核对，查看端拒绝。上证日线窗口与同批候选不足，未确认择时、FD116、POOL22，见 fayo-1149-short189.json。已签及候选 904，待集成 116，开发 137，盘中 8，外部 64。回退本提交恢复旧接口和页面，原档不变。

## 2026-12-21 · #1149 POOL03、POOL11、POOL21

两身份经目录和聚合入口实测。10:10:16 同批量化 5582 行，排除 2567，未判定 4，评估 3011，九页 429 只及 430 条依据一致。三只除息股新前复权原档经昨收核对，按新报价前取得时间使用。申万宏源昨收不符，另三只无成交且日线未到上个交易日。明确标出未收盘日线。竞价 4605 只中 16 只候选、727 只缺输入，标出未参与评分的板块和资金项。封板前哨核对原批分母 36、提前发现 6、可见记录 21 和查看端拒绝。见 fayo-1149-matches187.json 和 fayo-1149-paths188.json。候选及已签 903，待集成 117，开发 137，盘中 8，外部 64。回退此提交恢复旧展示与筛选，不改原档或签收。

## 2026-12-21 · #1149 POOL02 量化历史有效期

解包复现时发现相同输入跨日线缓存到期点会连带失去全部历史。现在内存和磁盘统一以取得时刻计算 20 分钟，整批有效期取行情和有效当日线的最早期限。过期当日线剔除后仅复用原始前一交易日已结算、身份、昨收、单位和复权一致的历史。10:00:58 同批数据重验剔除 134 根，3007 只进入评估，403 只已知命中，3 只缺档、4 只未通过校验。见 fayo-1149-quant186.json。仅研究，未更改签收或候选数量。回退此提交可恢复上一版整档排除逻辑。

## 2026-12-21 · #1149 量化重算与洗盘读写 FD187–190、192–195、250、253–258

10:00:58 原始 5582 行行情及现有收盘档，隔离双宽页面验证，见 fayo-1149-quant184.json、fayo-1149-wash185.json。同批读取合并，未覆盖损坏的主缓存。量化按策略排除 2568，只能部分判定的研究样本 2877（补读 2739），无日线 3、校验排除 134，已知命中 373。上个交易日历史不能提供今日换手倍数，未证实全条件覆盖。洗盘去重后 128 只缺板块证据，命中数未知，只确认日期、状态及说明。无即时确认或推送。已签及候选 900，待集成 120，开发 137，盘中 8，外部 64。回退本提交恢复旧扫描、读取与展示，未迁移数据。请保留原行情和收盘档。

## 2026-12-21 · #1149 FN004、FD196、197、204 至 208、210 至 213

竞价强势池于 09:28:54 观察，异步计算至 09:30:47，原保存时间 09:30:48。分离观察与发布时钟，旧档恢复须逐只核实同日原始开盘字段、金额、身份和时间，保留旧标签。使用原快照在自然交易时段启动隔离实例，编辑双宽重算和查看端读取同一行情版本，扫描 4605 只，逐条核对 16 只。仅研究观察，FD209 即时报价为空，未计入八项盘中验证。详见 fayo-1149-pool183.json。已签及候选共 885，待集成 121，开发 151，盘中 8，外部 64。回退本提交恢复旧时间处理，原档未改。

## 2026-12-21 · #1149 封板前哨 FN007、FD214 至 220、FD224

同日恢复候选原档，东财池 09:30:25 收到 11 只，按原生竞价留档时间与最早封板时间核对，提前发现 5 只，占 45.5%。列表含 8 只，不用于重算分母。修正两处前端复核公式倒置和固定时间，恢复态明确标记待复核。双宽编辑页从冻结机会池及原路由逐值核验，只读接口拒绝。证据 fayo-1149-preseal182.json 与 review181 的原档摘要一致。未替代实时核价、次日表现、全池资金风险或签收。候选和已签共 873，待集成 123，开发 161，盘中 8，外部 64。回退本提交恢复旧投影和校验，磁盘格式未改。

## 2026-12-21 · #1149 RT004、FN016 竞价流水与逐股回查

从候选进程两份一致的原生留档取出 25 条同日记录，隔离副本双角色从竞价引力进入复盘，核对每条记录并点击逐股回查。匿名、重复参数、错方法、单份及两份损坏、恢复后原值及无写回通过。后台按原始报价、接收、观察、写入和来源区分 7 条撮合前指示与 18 条开盘观察。两个页面只将开盘观察纳入对应分母，次日未生成。见 fayo-1149-review181.json。FN017 和 C04 继续等待完整证据。候选 864，待集成 125，开发 168，盘中 8，外部 64。回退本提交恢复原投影，原档和签收未改。

## 2026-12-21 · #1149 FN004、POOL03 竞价原始时点

候选进程按 5582 只挂牌清单归档 16 条指示报价，截止时最终成交证据 0 条。独立限量读取中，603668 指示价 5.50 元与另一只 HTTP 503 同屏可见。另两只均失败，双端在 09:25 切换到等待撮合。真实腾讯首批 50 只中，37 只因超过即时 15 秒被原开盘字段过滤。改用同日开盘窗口校验，另一批 60 只原价量通过，其中 44 只仍禁止即时使用。两批证券不同，不作涨幅或命中率对比。回放及撤销证据不得进入推荐，保留原档不重写。参见 fayo-1149-indicative179.json 和 fayo-1149-opening180.json。回退本提交还原原行情筛选及页面，未计 8 项盘中验证。

## 2026-12-21 · #1149 SYS30 收盘列表持续观测

两个独立历史实例分别完成 120 和 140 次双角色交替读取，每次核对两页共 100 行。第二次持续 4170.66 秒，页面 P95 为 1676 毫秒。两次下一轮均超时，分别与短会话到期及开市撤下历史列表重合。fayo-1149-soak162.json 保留逐次采样与原执行脚本摘要。复测脚本现按服务器下一次开市时间提前结束。未验证满两小时及停止后的释放，保留待集成。回退仅影响核验材料。

## 2026-12-21 · #1149 交易时段切换

SYS38、MD30，基线 164a7400。09:15 自然切换两套本地隔离实例对照，旧版编辑端在 965 ms 时仍见旧列表。新版本按后台下发的下一开市时间撤销收盘展示，编辑端 985 ms、查看端 4892 ms 核对均已撤下，旧游标拒绝。交易段、日期、服务启动代次或批次变化清理前端读取，拒绝迟到分页。见 fayo-1149-boundary178.json。8 个定向用例通过，未使用盘中行情或计入盘中八项。回退本提交恢复原页面和缓存版本，后端不变。

## 2026-12-21 · #1149 原指数路径接入复盘

22.b，基线 ad6c569f。原收盘扫描读取同一份腾讯上证档案，交易日历逐日核对，保持原快照标识。复用原反弹研究投影，首个收益以前一交易日收盘为基准。双端复盘页独立核对 120 个交易日、119 段变动和原成交量中位数比。成交量没有代替成交额，未取得分类原阈值、同口径成交额序列前不判定反转，不变更策略与签收。见 fayo-1149-path177.json。回退本提交恢复原展示与缓存版本。

## 2026-12-21 · #1149 行情请求中断恢复

MD10、SYS10、C12，基线 1c8d9188。原东方财富空锁在内核排他写租约确认无人打开、身份与冷却状态复核后，保留原件并重新计时，取回 18 日两融。旧锁不会自动清除。新增 Linux 进程标记仅在同次启动、同 PID 命名空间、进程已退出且独占锁与文件身份均确认时重新计时，保留更长的等待和原 403/429 冷却。其他平台或证据不足保持关闭。诊断页分列锁等待超时和重新计时。66 项限频与恢复用例及新增未来时间保护、前端投影通过，临时子进程中断后 1554 ms 才读本地历史样本，页面回读恢复 1 次。见 fayo-1149-start176.json。原许可额度和盘中验证未签。回退时先等采集空闲，原程序可读原时间戳，标记异常继续拒绝，不清除共享目录。未修改发布控制器。

## 2026-12-21 · #1149 两融同日补录

FD142–148，基线 78cc93ec。原日频配对日期滞后时可用原 scripts/prepare-margin-day.js 私有目录 YYYY-MM-DD --complete-pair 补同日独立档，拒绝错日、损坏旧档及重复写入。12 月 18 日上交所和东财转报深市各自分项复算，双角色真实页面合计 22186.61 亿元，不含北交所，原 17 日披露保持不变。见 fayo-1149-margin175.json。无精确源时钟，FD148 仍待核。回退本提交仅恢复读取旧档，保留补录原件。不改发布程序、签收与交易权限。

## 2026-12-21 · #1149 候选包自动业务回归

SYS33 计入候选，SYS32 仅留本次范围实证。原候选 153f4190 → 5f33ae69，控制文件 26 项同树，2342 个程序文件与提交逐一一致。scripts/verify_bundle164.py 在解包程序内自动检查实际双角色页面、私密偏好、四池重算拒绝、跨批及跨范围拒绝，并与 a26cdc29 同日档案逐组比较行情、覆盖、命中、评分和个股回证。错误类型、错分、缺指标及游标拒绝状态变化均阻止通过。见 fayo-1149-bundle174.json。未改变正式更新门禁或安装入口，不代替全套回归、Windows 安装或自然盘中验收。回退本提交仅恢复核验脚本与候选状态，程序回退记录见包说明。

## 2026-12-21 · #1149 研究历史双摘要复核

SYS16 基线 e36c0669。每条原记录只规范化一次，继续独立校验输入摘要和事件摘要，原文件格式、权限、时点及全链检查保持。scripts/profile-workspace173.js 用 12 月 18 日 257 条原档副本，固定截止 1797812200000，交替取样、每版预热一次留七次。历史读取中位 312.05 → 306.77 ms，复盘 468.45 → 411.79 ms，原回包摘要一致。定向 69 项及双宽度原页面复核通过，183 份发布回执，未生成中央冻结。见 fayo-1149-workspace173.json。其余存储与长期混合负载仍待核，不外推总体性能。回退本提交无需迁移。

## 2026-12-21 · #1149 雷达收盘回读隔离

R06、R10，基线 ae51249c。首页前收盘改用单独只读雷达，沿用原档案，盘中进入当日视图即释放旧读者。回读不再影响当日确认、队列和写入失败状态。研究偏好回包前复查会话。fayo-1149-radar172.json 记录双角色 390/1440 浏览器回读，12 月 18 日收盘页无当前队列与监控，另查 20 日受控延迟档案，编辑可见 3 条、查看 2 条，均无即时价或提醒。三个定向用例通过。未替代盘中原信号，保留待集成。回退本提交恢复原读路径。

## 2026-12-21 · #1149 四池重算权限

C03 及 RT003、RT019、RT049、RT105 相关重算路径，基线 153f4190。量化、竞价、盘中强势和洗盘重算在发布及普通、压缩回包之前复核原编辑凭据与实例授权代际。量化激活时撤权未留下内存或落盘命中，新授权可重试。四池控制用例、读隔离及批次证据定向共 119 项通过（修正两个测试后仅重跑失败项）。未计为自然盘中入池，未改签收或调度。回退本提交恢复原路由和测试。

## 2026-12-21 · #1149 逐源质量对照

OUT02 基线 1d36cec7。导出原 126 路的证据范围、覆盖、限制和处置条件，和现有来源审计、登记表、原台账逐项对齐。14 路有历史样本、6 路原请求失败或无返回、5 路只有部分或关联原件、1 路仅文档、100 路无匹配回执。重点批次两个宽度只算一次。新浪名册与腾讯报价分开，未认定双源核价。仅计清单交付，REPORT02 的授权与独立多源实测另核。未新增请求、授权、适配器或交易能力。回退本提交恢复原导出，运行系统不变。

## 2026-12-21 · #1149 雷达提醒

R05、R06、R08 基线 cb53ce87。提醒沿用 C38 归档校验、时点和接收权限。页面及提醒统一按上海日期和原报价 15 秒判定，条件进入同时核对事件和报价时点，风险撤回单独核对撤回时点。拒绝旧批次回写。7 项本地验证包括原服务日志的受控触发及撤回。双宽实页读到 12 月 18 日快照、12 月 20 日延迟行情受控档案，未触发提示。原数据来自腾讯，条件与冲突为测试注入，没有真实通知或实时确认。见 fayo-1149-radar169.json。回退本提交即可恢复原前端，无私有数据或更新机制变动。

## 2026-12-21 · #1149 观察档案及采集队列

SYS10、SYS22 基线 0847024a。观察记录、队列意图、采集回执统一核对暂存与发布原件，重试同步目录，采集回执落盘前重查授权。采集工作台无需输入证券即可核对队列。88 项定向测试通过。scripts/verify_queue168.py 使用腾讯 600519 的 120 根历史原档，临时队列分别在观察、回执链接后退出进程。重启保留一版观察、一条回执，最后一次恢复没有再执行采集。只读拒绝，390 和 1440 页面均核对完成 1。受控回放不证明自然触发、物理断电或全部队列恢复。见 fayo-1149-queue168.json。未改发布、权限配置及存储格式。回退本提交保留原档及队列。

## 2026-12-21 · #1149 历史扫描与回测任务隔离

基线 501b5957。SYS12、FN103–106、FN108–109 共用原磁盘研究工作线程预算、提交许可与回包复核。未变更策略、权益账本、启动或更新。scripts/verify-input167.js 读取 100 只腾讯历史共 10000 根，耗时 460 ms，10 ms 主线程计时器最大间隔 24 ms。八次并发被限流，只封存一份，撤权时未写。该测量不代表盘中扫描延迟。

桌面与窄屏历史实验核对 600519、600000 未复权导入，缺逐日交易状态拒绝回测。原 600519 前复权缓存已超时未写，改用仍在时限内的 000859 和 001258 核对内存与磁盘同源扫描，拒绝复权成交。修正旧测试将非法自定义目录当成合法读取的问题，分别验证拒绝和正常回读。详见 fayo-1149-worker167.json。回退本提交恢复原调度，保留已封存数据。

## 2026-12-21 · #1149 复盘读取

SYS16 基线 03f74756。复盘工作进程按单次只读请求共享已校验观察历史与当天回验凭据。失败在本次保持未知，下次重新校验。无跨请求缓存，写入、权限、启动与更新逻辑不变。取 12 月 18 日前 257 份归档的私有副本，scripts/profile-review166.js 固定截止 1797812200000，前后各五次，完整回包摘要一致，中位 835.57 → 627.64 ms。双宽页面核对 183 次发布，仍无中央冻结名单，未补造。78 项相关测试通过。仅覆盖该读取路径，混合负载与长期归档另核。回退本提交恢复旧读法，无数据迁移。

## 2026-12-21 · #1149 可运行候选交付

OUT01 使用 a26cdc29ca07ecbddc7c0deb7a93bbf9120868a7 构建，SHA256 为 1acca27902ad8a71c3ae52692343dd28020be9330e7c39ef65136b024779cb94。2337 个文件核对后在 Linux Node 24 隔离解包运行，编辑端及窄屏只读端完成历史行情、扫描、个股证据和独立评分。12 月 18 日快照 db6e259d19bdcd0e42287638 命中 214，与另含板块回执的 215 条快照分开。运行步骤、摘要和回退见 docs/validation/fayo-1149-bundle164.json。未做 Windows 实机安装、签发或生产部署。

OUT04 导出原号对应的依赖和复验窗口。证据提交时间仅供追溯。导出和台账变更可回退至 a26cdc29，不触碰业务数据及签收记录。

## 2026-12-21 北京时间 · #1149 候选包构建

OUT01 基线 66fe3e2e7912641b400e4a7ad6bd7960da95f42f。原构建在筛选前把测试和证据打入中间归档，超过 128 MiB。改为按现有运行目录和控制器范围取 Git 原件，保留全树路径核查、单文件、总量与压缩前上限。27 项构建测试通过。与原仓 13873c389f90d13e7ab67083d0ef541dcb32ab2f 核对，26 个启动及更新控制文件的目录树均为 9b18ba29b4f1455cb2f75ddb977e099abc2cdaa8。未改变更新、身份、签名、停写、备份及恢复流程。未签发、未部署。构建逻辑回滚到基线，运行回退须保留当前业务记录，使用已验证的原程序包。基线大树仍受旧构建容量限制。

## 2026-12-21 北京时间 · #1149 读取权限时点

基线 9778050a6e9027fc0cfc8741ee88cad9f06d1e62。RT024、RT052 等共用读取门禁在序列化及压缩后复核原身份。隔离服务分别撤销两个接口的短会话，明文与压缩均返回 401 且未泄露报告，重新登录同一授权设备可读。策略统计异常改为 HTTP 500，避免页面误判成功。未改变设备签发、角色、发布凭据、更新控制器、签名或存储格式。仅权限边界补证，未将缺少融合样本及独立策略归属计通过。回滚可恢复基线代码。

## 2026-12-21 北京时间 · #1149 写入与回验恢复

SYS22 接线。通用落盘复用私有快照写入、文件和目录同步、读回与失败回滚。学习回验暂存结果，合并等待期间新增的样本，拒绝已移除的原件，确认保存后才触发调节。002077 历史样本隔离实测，写入报错后原进程重试、暂存与文件同步后中断重启均补齐两条，替换与目录同步后中断重启均无需补写。页面重试无重复，无成熟实盘样本或通知。保留物理断电待核，需可安全切断电源的隔离存储试验环境，不在共享主机执行。

回滚至 0ec1186bbca93518b01fffbdedb461fce951cc94，无存储迁移。

## 2026-12-21 北京时间 · #1149 同时点行情冲突

MD12 接线。成交、估值和重点股缓存按原时点保留昨收与股数比较依据，禁止用稀疏副本覆盖冲突。日线首屏返回冲突原件，个股面板撤回冲突报价与分时点。两次腾讯历史回包核对 3 只证券，拒绝延迟报价进入模拟估值。600519 增一手为受控故障，双角色核对两份原量再切 000001。未观察到自然盘中供应商纠错，保留待核。旧月年线分页用例缺少现行连续性凭据，补用服务端同版摘要，未关闭版本门禁。

回滚至 6f6081119fbe0393e38117eb7e6b5bed0d92ba50，无存储迁移。

## 2026-12-21 北京时间 · #1149 模拟盘资金守恒

SYS29 候选核验。模拟委托、预检、成交、权益结算及摘要共用整数分校验，工作台按同版回执显示含费冻结与剩余现金。腾讯 000001 历史日线驱动隔离模拟，成交时间、可交易条件及参与率为模拟设定。部分成交后撤单解冻 1183 元，跨日卖出后持仓 100 股，现金 98803.41 元，扣冻结后 97628.41 元。拒绝越限、超量、当日卖出、资金不足与访客读取。旧账不足整分不出具精确余额证明。无券商接入或正式签收。

回滚至 ec8c7fb9d7bca84ffa297b53bfa18c34bb7bb729，无存储迁移。

## 2026-12-21 北京时间 · #1149 诊断页指标反查

MD27 候选核验。诊断页接入原字段语义和依赖检查，按编号、接口、指标或卡片查口径、依赖、受影响卡片并定向读取。268 个原字段映射 23 卡、32 接口，七池 100 项。GET 297 处、POST 118 处，写入契约不发请求。原台账逐条校验映射。600519 五日均线 1500.972 与原价序列一致，切股清空，手机宽度实读 FD132 的四张卡。收盘趋势子项被拒绝时保留排除原因，不再中断其他字段。反查不代替字段实值验收。

回滚至 42036efb32a2817b726cefba7ebb7000027376e5，无存储变更。

## 2026-12-21 北京时间 · #1149 首轮失败证据

SYS49 在原全量回归入口保留失败 TAP 及同目录 full.tap.failure.json，记录进程和写入退出码、测试位置、超时类型、并发、运行环境及原件摘要。默认 TAP 模式失败时仅保留在本机临时目录，按终端路径取证，系统清理临时目录前需妥善保存。隔离超时后重试成功未覆盖首轮失败。没有重跑全套，历史超时根因及最终同版回归仍待核验。

仅验证工具变更。产品代码同 a07e03eed81e6f7559b3e53206e06f8fdff5c14c，可按此版本回滚。

## 2026-12-21 北京时间 · #1149 雷达接收与市场宽度

R10 接收设置和压缩回执绑定会话。编辑与只读分别回读关注数量 1 和 0，歧义写入拒绝，旧版本返回 409。仍待真实私密信号。FN112 保留东方财富取数失败状态，仅非交易状态且批次与时钟匹配时独立显示收盘证据。12 月 18 日名册 5582，有量 5577，上涨 1631、平盘 221、下跌 3725。未取得东方财富正常快照，未当作实时数据或计入完成。

回滚至 bafdb7e835464c8a5ad07a323491868b85117eeb。接收档案格式不变。

## 2026-12-21 北京时间 · #1149 学习容量与策略隔离

历史补录只占剩余容量，新增正式观察优先回收历史名额。只有新增成熟记录才允许触发原自适应阈值计算。沿用影子研究边界证据，补测 SYS39、RT024。真实模型 837 条记录，副本完成 2 条历史回验并补录 62 条，模型原件、阈值、路径权重与融合报告保持一致。匿名和只读无数据，非法参数及方法拒绝。融合样本仍为空，保留原回包未通过状态。仍待真实影子更新与成熟实盘信号验证。

回滚至 2b64328d20a222da5c6a7c589976eeb6a628e406，保留学习档案与模型原件。

## 2026-12-21 北京时间 · #1149 学习样本恢复与统计

STR07 补充 #139 发布去重及 #154 历史分组证据。恢复时同日同股同类记录整组留档，冲突组作废。历史补录复用正式次日校验，学习进度页显示样本缺口和按日聚类区间。原档案 10 条归并为 5 条，副本补录 470 条。独立复算覆盖 186 股、58 日，367 次达标、108 次未达标，桌面及重启后手机回读一致。样本仅描述历史事件，未计交易成本，不能证明可成交收益或独立策略效果。FN099、RT024 仍缺真实成熟信号及融合配对，未转完成。

回滚至 d2d91e2a4896c72462fff73a4e83e383def1ad23。升级前保留 stats.json 原件，恢复旧版时同时恢复对应快照，勿覆盖后续新增观察。

## 2026-12-21 北京时间 · #1149 板块选择与权限

RT081 仅按原路由权限和异常边界候选核验。保留既有收盘读取实证。匿名、只读均锁定，编辑断线后重试完成一次目录观察，双宽重读同一归档。旧目录按钮的空对象只采目录，板块成员与冻结分析都须明确选择，不再沿用此前名单或扩大到全部。提交前复核主实例、连接和编辑权限。无配置不提供导出。回退点 cdbeac802b12538f8f98bf4f710f27b52accd828，无数据迁移。

行业和概念目录仍为 HTTP 503，未获得完整目录。FN081、FN082 待同源目录恢复后核对类别、成员和历史边界。FN083、RT082 仍需 V6_RESEARCH_SECTOR_CAPTURE_DIR 下的同刻冻结成员及行情原件。scripts/verify_sector153.py 使用 FAYO_SECTOR_ARCHIVE 留存或复用本次目录观察，不重复发起采集。未将空档当作零重叠或有效相关。

## 2026-12-21 北京时间 · #1149 历史刷新与内存扫描

RT073 候选核验，FN110 补充证据。编辑刷新命中行情磁盘原件时在原始时钟下核验，再载入内存。已撤销、断线、切为副本、并发换档时拒绝发布，页面分列新取、复用和失败。两宽度断线重试后各载入 150 根腾讯前复权日线，另联网取得 600000 共 120 根，三次内存扫描原始时点相同。未认定独立未复权源冲突核验完成。FAYO_REFRESH_ARCHIVE 需提供有效期内 600519、000001 原件，scripts/verify_refresh152.py 在隔离实例运行，过期请保留原时间。回退点 3d1213b519bf26c8f0f7f502dff20a59bf6bbfad，无持久化结构变动。

## 2026-12-21 北京时间 · #1149 除息日价格基准

MD19 候选核验。原个股日线抽屉展示结算后同源前收核对。异动、连板、十四条件及个股价位共用半分边界，保持原阈值。12 月 18 日腾讯 600519 的 XD 样本，未复权原档前收 1512 元，前复权日线前收及原报价前收均为 1486.40 元，收盘 1516.44 元，涨幅 2.02%。历史双端核对不推定企业分红金额，不进入即时策略或训练。使用 FAYO_DATA_ROOT 与 scripts/verify_basis150.py 复核。回退点 5d65ccde6796553e2528666b848906188343f1c4，服务端与页面缓存版本一起回退，无数据迁移。

## 2026-12-21 北京时间 · #1149 同刻冲突与精选池冷恢复

MD12、MD26、MD18 局部整改。卡片、雷达、扫描比对东财补充字段时校验两份回执和可见时点，保留零值冲突。精选池按证券、复权、时间及撤回状态统一核验日线，排名与自学加权复用同一份历史。缺少证券或采集时点的旧档保留原件，不能用于排名。

FAYO_DATA_ROOT 指向历史目录，在 V6_BO 运行 node scripts/verify-pool149.js。12 月 18 日名册 5582，腾讯历史报价 5577，同花顺日线对应 5577，两日换手 5576，920097 只有一根日线。仅验证历史换手阶段，未覆盖缺报五只、全量连续性、自然盘中及完整策略。未增加签收或候选完成。回退点 720b5bd34c99b016c998d1af555bc9d04fa59651，无数据迁移。

## 2026-12-21 北京时间 · #1149 命中快照持久化

SYS42、SYS22 局部整改。六条件命中库复用原子写入及有界读回，16 MiB 上限，二版校验摘要，恢复一版时明确旧档无摘要。内存可读与保存成功分列。冷启校验失败时保留原件，需在隔离目录核对备份并经授权恢复后再重启。受控故障覆盖改写、过期写者、旧临时文件及恢复。未取得跨日全策略真实原件，未计完成。回退点 dacc30c6f5b8493104fc997b704004d174f953ad。旧版仅读一版，回退保留二版原件并配套恢复升级前副本，禁止直接改版本号。

## 2026-12-21 北京时间 · #1149 研究阶段权限边界

SYS39、SYS40 整改。每日任务在压缩各阶段回执前复用代理权限校验，拒绝自动晋级、生产权重变更、交易及通知声明。核验两个工作区、两种宽度、编辑和查看身份。腾讯 002077 与 600519 各 120 根日线均晚于当日才取得，原代理保持待数据，未训练、无通知。损坏记录拒读，恢复后原指纹一致。阶段越权为受控异常验证，尚无真实成熟影子晋级审计，不转完成。旧事件字节未变。回退点 3f63444459f299ef6a5571e5bf17d09baa184395。

## 2026-12-21 北京时间 · #1149 多源核价页面时效

MD08、MD29 整改子项。个股和研究入口共享原始报价到期处理，公开来源与补充研究独立失效，输入变化清除旧结果并拒绝切回同股时迟到的旧响应。正式接口盘前返回 session-closed。浏览器受控时钟和回包实测到期及切股，不重发请求，不计自然盘中核价。统计不变。回退点 db8ff6381699e6a55fc5ca8abc0cfeea841cdade。

## 2026-12-21 北京时间 · #1149 旧版恢复档与运行代码

SYS49 上一批两项恢复档字节冲突已处理，原签收基线及各项断言保持。旧档仅用于恢复，禁止绕过原 Node 服务直接静态托管 public 目录。桌面控制器由服务端保留 c876d2a2 的认证头、切换身份清除及响应隔离，原路径带版本或不带版本均逐字节一致。临时目录损坏时返回 503，修复后恢复读取。旧手机版两个入口保留 904022c8 的响应，当前产品入口不变。实证见 docs/validation/fayo-1149-legacy-runtime.json。未完成 SYS49 全回归，统计不变。回退点 6a657a029a4266b15f76bcb1bd9dd1c37a17180b，需同步回退控制器文件与服务代码。

## 2026-12-21 北京时间 · #1149 日线分页与恢复文件

MD19、ACT05 部分实证见 docs/validation/fayo-1149-chart-continuity.json。两身份读取腾讯 600519 前复权原档 240+10 根，截止日期之前的全部历史参与校验，前收与上页末根一致。编辑页注入错误版本后拒绝拼接，按原请求重读成功。未核完全部除权事件。

SYS49 首轮 picks-three-k 拒绝 mobile.html 4577b1e0。恢复文件已回到原批准 5d994ac9，原洗盘发布读取保留在 src/server/legacy-mobile-wash.js，两个 legacy 地址 HTTP 实测与 904022c8 逐字节一致，/m 和 /mobile.html 仍是正式入口。另测 research-cache-version-parity 发现旧 assets/app.js 与恢复基线冲突，c876d2a2 已将查询串中的令牌改为认证头并增加会话隔离。保留安全实现和原断言，尚未通过。未更改签收与统计。回退点 a075cd919dfd5ef6302b3775c3807973a914cda8。

## 2026-12-21 北京时间 · #1149 三卡脱敏字段

FD052、FD078 候选完成。C33 运行状态复用 C13、C16 的只读预览，换绑回读同时核对两个 GET。以临时本地标识核对未绑定，390 与 1440 浏览器从卡片进入，编辑只见脱敏值，只读无私密入口且直达不读取号码。未核验号码归属、真实送达或实体手机。253/297，接口 63/68。候选 853，待集成 132，开发 172，盘中 8，外部 64，正式签收不变。回退点 ffe1b30ccb39dda54d7b0830b5f9e2d351819739。

## 2026-12-21 北京时间 · #1149 同源请求跨进程限频

MD10 部分实证见 docs/validation/fayo-1149-shared-starts.json。两个独立进程经腾讯原入口读取沪深指数，起点相隔 1014ms，均为历史报价。两融同轮并发共享结果及错误，八路回读保留沪市单所披露，不补深市和源时钟。各源许可额度与自然恢复仍待核，未增加完成数。回退点 49eb1678cd1c3d3230853a04f4e5d711526c0903。

同一主机进程须共用原有私有行情状态目录。各供应商族仅存一次最近派发时刻，独立于 cooldown.json。进程中断若留下 cooldown.json.<族>.start.lock，排队会超时，禁止抢锁。经授权维护时先确认所有共享进程已停止并保留现场，核实原冷却及供应商限制已解除、最短间隔已过，再隔离遗留锁并重启。不得删除冷却记录或切换目录绕行。不同主机独立目录不共享此预算。

## 2026-12-21 北京时间 · #1149 找回与换绑凭证

FN073–075、FD066、FD071、FD072 候选完成。共用核验组件检查用途、票据、重置凭证一致性及剩余时效。临时实例禁外连，原前后端经本地收件箱完成双宽找回、错误码拒绝、单次重置及登录，换绑、脱敏回读、拒绝重复提交与浏览器时钟过期。未保存凭证。C16 和 FN061 仍缺真实设备与原身份现场证据，未验证真实送达。候选 851，待集成 132，开发 174，盘中 8，外部 64。回退点 d427097c19601db54152cee3dc8f5c45dfcc0b4c。

## 2026-12-21 北京时间 · #1149 设备授权回执

FD087 候选完成。临时实例在 1440 和 390 浏览器核对签发值和界面值，独立会话兑换并读取只读身份。角色变更撤除原确认及旧显示，隐藏或离页后迟到回执不再显示，浏览器时钟推进验证五分钟清除。隐藏不会撤销服务端签发。无真实账户，未保存授权码。候选 845，待集成 135，开发 177，盘中 8，外部 64。回退点 83f139f82657fbc481b3868c1c26410275945dbe。

## 2026-12-21 北京时间 · #1149 选股复盘按原始输入去重

C37、STR07 整改。形态池重算的时间戳不再独立产生相同发布，保留原始输入、接收时间、模型、版本和原登记。按来源、日期和证券索引历史版本。读取候选本机 12 月 18 日前 257 份档案，183 次独立发布中趋势策略 74 次共 222 行，51 行重复，171 个不同信号版本，当前 3 个。双宽实测对照首次五期限任务及归档摘要。缺决策中心冻结名单，独立发布不补中央字段，未计完成。无需迁移，回退点 84469bbf0c4cf5ea2a15c872f6ba7a42d41bf28f。

## 2026-12-21 北京时间 · #1149 首次读取与事件流同步

FN106、FN109 的首屏竞争已复现并修复。首个事件流同步与首屏合用一次完整权威读取，离线立即读取，连接慢时最多等待 250 毫秒。迟到连接、后续断连及撤权事件继续完整重读。双宽同输入重测四次操作，状态取消从一次降至零，输入、拒绝原因、旧结果清除均不变。未增加完成项。回退点 9bc9fc560c4d1ecc09b95c466949ce5d8c025dbd。

## 2026-12-21 北京时间 · #1149 缓存账本统一逐日校验

FN106、FN109 同用严格历史输入校验。磁盘保留原字段和状态，账本不复用图表投影。腾讯 002045 与 600519 前复权历史可扫描，两种缓存均拒绝作为成交价。双宽实测拒绝后清空旧结果。1440 视口一次磁盘扫描被状态变更取消，等待在途作业结束再查成功。受控未复权样本两路回测一致，尚缺真实逐日证券状态与同期可知时间，不计完成。回退点 ce4ce57c7cb521ac015ed28e63fa3ec91105cc19。

## 2026-12-21 北京时间 · #1149 因子工作台与研究运行条件

C21 两个入口统一至策略与因子工作台。显式计算后只读预检，断线清除模型状态，保留独立因子回执。390 和 1440 浏览器对照同花顺原始两股批次，八项缺失逐项核对。复权成交量依据、对应模型样本外报告及真机验收未补齐，保留待集成。回退点 05908560d72e6a540a60ebc5bec7765c47c933f5。

## 2026-12-21 北京时间 · #1149 重点报价跨来源隔离

MD07、MD12 整改子项。重点行情的争议时点在冷缓存、较旧缓存和同刻异源情况下均保留，直至更新报价到达。晚到证据可撤回相同时点，过期或未来时钟不能新建阻断。仅做受控端点和主备批次验证，未改盘中状态或正式签收。回退点 c9973efce9d99b410ed5c675dcef6d27a96fdf98。

## 2026-12-21 北京时间 · #1149 历史库重启与留档修复

SYS17 候选完成。复用形态池实测库与同花顺历史重新启动，5566 只新增零条，382604 条样本、文件摘要与前 20 顺序不变。竞价主档改按实际窗口内容修复，补缺失镜像，跨 1500 条同日窗口连续重启不再轮换。容量边界为受控验证，无真实竞价信号或外部发布验收。候选 844，待集成 136，开发 177，盘中 8，外部 64。无需迁移，回退点 bf086ff85a3f133acdb3470c9713dfa4b60d8036。

## 2026-12-21 北京时间 · #1149 研究档案原版回读

SYS07 候选完成。只读接口按原记录写入时间与观察摘要定位旧版，仍校验后续版本链。研究档案页逐根核对腾讯 600519 未复权日线，扩为 250 根后仍还原 120 根，补录历史保留实际首次可知时间。只验证历史研究，未作盘中证明。候选 843，待集成 137，开发 177，盘中 8，外部 64。无需迁移，回退点 d8f19a27aac604c119e65e7d4ecc2b575af0b833。

## 2026-12-21 北京时间 · #1149 研究档案写入与封存

FN077 候选完成。工作线程按同一授权规则识别排队写入和提交，保留单个等待写位。页面主动操作取消尚未触发的筛选刷新，防止吞掉成功回执。临时研究档案复核 600519 腾讯未复权 120 根，导出固定输入，按已有 20 日对数漂移基线实际计算后导入，封存 1 日与 5 日报告，重复提交返回原编号。两个期限均未到期，无实际结果，不作为收益或策略正确性证明。候选 842，待集成 138，开发 177，盘中 8，外部 64。回退点 90a8416c012e43cf85dc3dd4a7d995727c7a4668。

## 2026-12-21 北京时间 · #1149 C26 同股采集与原档回读

FN078 候选完成。冻结页复用现有数据采集工作台，编辑身份确认腾讯 600519 一次，120 根未复权日线已封存，12 月 18 日末收 1516.44，逐根回读与采集回包一致。取消未提交，切换来源清除旧结果，只读身份未取得控件。此处仅采集日线，未请求其他上下文，非实时核价。C26 整卡仍待核对其他操作。候选 841，待集成 138，开发 178，盘中 8，外部 64。代码回退点 e521db3da9b996b897e892d00f8e6c2698e0124e，原档保留。

## 2026-12-21 北京时间 · #1149 历史审计绑定与模板回读

SYS35 候选完成。原校验在 check_acceptance_80.py 第 261 行失败。四份后续变更文件按 0fa43daceee45040cefb0544a737ce0c5d0099b0 的精确字节衔接原审计，先验候选和审计摘要，再核对压缩件和解压摘要，继续执行原历史链。断网完整核验 80 项、452 条、1386 条资产路径。未修改原签收记录，也不追认后续源码。模板工作线程回读后再验权限，双宽重放旧保存保留 v1 回执，当前 v3 删除不变。候选 840，待集成 138，开发 179，盘中 8，外部 64。代码回退点 7eb4f2020178de47f74671893835650a979fb5b2，回退将重现原绑定失败。

## 2026-12-21 北京时间 · #1149 冻结 C03 的收盘证据

量化发现、全部命中和十四条件复用 Nova 的同批次分页校验，迟到请求在写共享报价前退出。12 月 18 日历史批次，双身份从第 51 行 300759 进入日线后返回仍保留 100 行。错批次拒绝后原游标重试成功，切池隔离迟到回包。编辑身份核对 510 只候选共 7140 项，984 命中、2124 未命中、4032 缺证。001201 同批日线返回保留 50 行，只读身份未读到私有数据。UI11、ACT05 尚缺真机实证，EV02 仍缺原始策略板块、竞价等输入。回退点 78bc04f6e0f4f0be3cacf560c5f94d6ef8c3ce99。

## 2026-12-21 北京时间 · #1149 股票池空回执

EV08 统一量化发现、全部命中和冻结页面的范围核对。全板扫描在去重排序后核对名册、六条件输入、阶段分母及完整命中数。新批次明确零命中才能替换先前有记录的同日快照，板块回退不继承结论。12 月 18 日历史数据双身份冻结页面 21 次实点及 Nova 15 次实点均为未判定。零命中与重启仅有受控验证，尚缺真实零命中及明确未运行回执，未转完成。代码回退点 2b5314b64905fb3683752e3872145597b4a8d6e7。

## 2026-12-21 北京时间 · #1149 收盘行业与个股联动

C17 原卡按 12 月 18 日证据核对五个行业、封板 50 只、炸板 17 只和腾讯四指数。点击 300078 复用同批次个股、标记和同花顺前复权日线，100 根中展示最近 60 根，末收 2.74。拒绝错批次，不写回实时证券。行业范围只含摘录，同日板块主力净额缺失，MD25 保留。原策略回放入口共用既有请求路径，不自动执行。候选完成 839，待集成 139，开发 179，盘中 8，外部 64。代码回退点 214c8e60dcba89f5a2095c713a4eeabdb5b1ba4e，保留原始快照。

## 2026-12-21 北京时间 · #1149 双模拟盘按原交易日核对

C10 冻结卡片按账户显示跟踪状态与双账核对，选盘进入既有版本确认流程。原交易日委托、成交及拒单分列，核对账户、版本与指纹。临时 B 盘受控拒绝 1 条，A 盘 0 条，均无成交。FN038、FN039 维护计入权益结算、按实际条数移出相同流水。非空受控异常在两种宽度各重启两次核对，待取得真实异常历史副本，未计完成。候选完成 838，待集成 140，开发 179，盘中 8，外部 64。代码回退点 79a2df4f897e120090cae5ef35fad9fd6e02fc9a，保留权威账本、归档及审计段。

## 2026-12-21 北京时间 · #1149 历史研究账户

RT079、FN097 在临时离线账户完成双宽浏览器追加与回读。腾讯未复权日线 002077、600519 各从 119 根增至 120 根，重复提交仍为版本 2。缺主文件但有备份返回 409，损坏时禁止覆盖。89 个窗口均无当时可扫描数据，策略未判定，零成交，未验证实体手机或盘中执行。候选完成 837，待集成 139，开发 181，盘中 8，外部 64。代码回退点 bdbec971373da7c2a047c467560ec67681a6b322，保留原账本与备份。

## 2026-12-21 北京时间 · #1149 模拟双账和权益结算

C27、C28、FN043 接入原菜单及模拟账户工作台。修复分红已记账但旧投影对账漏计，结算与成交分列。临时模拟账户受控 10 元分红回读被改时拒报成功，重复提交仅一笔，现金、收益和数量差异为零。Muse 入口追溯同一请求指纹。另一模拟账户导入 50 条东财历史行业分类，重复禁用。未连接券商，未认证外部权益文件。候选 835，待集成 139，开发 183，盘中 8，外部 64。代码回退点 1ac2414fa1691bfd928f4e0d0fe2adf8c1297fa3，不回滚或重置账本。

## 2026-12-21 北京时间 · #1149 指数发布顺序

指数沿用重点报价时点判断。双身份回放两份腾讯回执，迟到与部分数据不覆盖完整收盘记录，重复不刷新原始收件时间，同刻冲突隔离至更新时点。五组对照输入单列，未认定全市场主备切换或自然盘中纠错。MD07、MD12 补证，候选 832 不变。回退点 84213e52c4d93137891fc7d7013418540108db1f。

## 2026-12-21 北京时间 · #1149 行情源恢复

MD09 检测中心显示熔断、拦截、恢复及最早试读时间。两组独立临时进程均受控触发 3 次 503、拦截 8 次。第一组回环核对试读，第二组等足 30 秒后通过原接口单次取回腾讯四指数。均为 12 月 18 日已过期行情，不可交易或通知。另一源受控 429 只发一次，遵守 90 秒等待，MD10 仅登记部分证据，未据此认定供应商额度。候选 832，待集成 141，开发 184，盘中 8，外部 64。回退点 f380c5effd95c2c8971c7a767b5e302938e41a04。

## 2026-12-21 北京时间 · #1149 行情与收件时点

C01 分开显示交易日、指数、收盘宽度及页面收件时点。双端受控隐藏超过轮询周期，恢复读取一次，仅更新收件时点。缺失指数时点仍未核实，限已对齐的休市复盘，未作盘中或真机结论。候选 831，待集成 142，开发 184，盘中 8，外部 64。回退点 7cba42576e1bf594126e374bb65fe98a4009e402。

## 2026-12-21 北京时间 · #1149 研究容量与运行条件

C32 共用原学习页预检解释，隔离环境双端实测未配置与暂停准入。显示后台拒绝原因、进程内上次成功为空及研究容量，推理与生产均未验证。候选 830，待集成 143，开发 184，盘中 8，外部 64。回退点 8fac6673b4b2eac41c994fb5814ab69f7338dc55。

## 2026-12-21 北京时间 · #1149 后台研究任务

C30 与实验页共享状态及取消逻辑。手机自适应和桌面完整回放都从原工作台导入历史证据，关闭发起页后从原菜单确认同一任务完成，另核对空输入失败。临时工作线程延迟启动用于观察运行状态，耗时不作性能证据。候选 829，待集成 144，开发 184，盘中 8，外部 64。回退点 803051deae97204054e0e43f2c47375253637ae6。

## 2026-12-21 北京时间 · #1149 缓存写入确认

C31 从双端原菜单打开。临时研究目录实测取消、缺失跳过、腾讯前复权两份写入及扫描回读。后台发布后核对最终文件，回执不确定时暂停并保留现场。未改生产数据或正式签收。候选 828，待集成 145，开发 184，盘中 8，外部 64。代码回退点 dfc744afc59960a1f6fd40465843fe2a31c5b1b9。

## 2026-12-21 北京时间 · #1149 策略归属与版本核对

C20 不再对逐日研究接口发出 GET，研究仍需明确启动。收盘排名拒绝跨版本拼页。无生产变更或迁移。回退至 8ddc11933f621a2a1727e36a8e65edaa382a074b，服务端及静态缓存同步恢复。

## 2026-12-21 北京时间 · #1149 市场脉冲与 36 规则

仅个人候选。沿用已有财报与收盘原档，无付费请求或数据迁移。回退至 8b0646dc75a0830abc0e77a70f63bf65bb20dc77，同步回退规则投影与静态缓存。

## 2026-12-21 北京时间 · #1149 检测中心批量刷新

检测中心仅投影现有收盘批次汇总及来源状态，不触发市场采集或通知。回退至 6266e0de64023c0014949cfb1d9a528e5ef1c37d，同步回退静态缓存，无持久化迁移。

## 2026-12-21 北京时间 · #1149 雷达接收与自选条件

个人候选自选监控接口拒绝观看时返回 HTTP 403 及原 locked 和 readOnly 字段，禁止缓存。无需迁移。回退至 902f800731affe9432680d6e78d39f22d3337380，服务与静态缓存一并回滚。

## 2026-12-21 北京时间 · #1149 每日复盘与题材证据

个人候选环境沿用原行情及短线原档。缺标签或来源冲突时停止题材比较，情绪及择时可独立显示。未部署生产，无数据迁移。回退至 9c13836304fce26102f0c8d2ed4057f9d1b5f198 并同步恢复静态缓存版本。

## 2026-12-21 北京时间 · #1149 同口径晋级及跌停

12 月 17 日按日直查返回错日，拒用。采用 18 日东财昨日涨停表现池 48 条及同日跌停池 12 条，逐股与腾讯收盘对齐。晋级 8/40、2/6、0/1、0/1，详见 docs/validation/fayo-1149-closing-continuation.json。跌停逐股原因缺失，REVIEW04 未转完成。复用原短线回补，复盘页只读，原件保存在 data/close-review-reports 的日期.down.json 与日期.yesterday.json，副本不写。候选已保存两份原件。旧版本不消费补充档案。回滚基线 d9b4ca7cecd33c664ec82b240cdd7a1e328e58a5。

## 2026-12-21 北京时间 · #1149 复盘中心原池

桌面与移动复盘中心接通原涨停、炸板与梯队入口，复用 Muse 池契约。东财 50 只封板与 17 只炸板逐股对齐腾讯收盘价。同花顺原因单列，未与 57 只合并池混算。REVIEW05 当日 40/8/2，上一日同口径档案不足，暂不签跨日晋级。详见 docs/validation/fayo-1149-pool-review.json。无迁移，回滚基线 bc00a2bab55108976bf0d423de20edf611fa2be3。

## 2026-12-21 北京时间 · #1149 跨标签页身份与本机偏好

C13、C36 两页使用同一本机存储，发请求和重连流之前核对当前身份，另一页换号时先清旧工作区再核对授权。编辑报告延后至观看身份时未显示。亮暗偏好跨标签页读取，独立浏览器配置不继承。见 docs/validation/fayo-1149-browser-session.json。未验证真实手机绑定，FD052 保留缺口。无迁移，回滚基线 a29567d22212db53153040728ac7d8d175cd0c73。

## 2026-12-21 北京时间 · #1149 研究档案和证据工作台

C24、C40 共享封存记录与日期窗口核对。深度报告在更新缓存前执行原覆盖契约，切换主题不恢复失败前的旧结果。两种宽度对齐同一 600519 事件指纹。579 份新闻版本、378 条事件关联，六模块结果均未知，时间与缺口见 docs/validation/fayo-1149-archive-identity.json。未认证全文、预测效果或真机。无迁移，回滚基线 27bddc9df13b5cf3d1dfbd087404e84d8731f78e。

## 2026-12-21 北京时间 · #1149 联动研究归档

FN087 复用历史证据及原版本链。指定交易日时先核对全组可知日线截止，再允许归档。两种宽度在临时账户复用版本 1，见 docs/validation/fayo-1149-linked-study.json。超时提示使用注入故障验证，部分归档须逐股核对。未补造历史可知时点、资金或板块数据。回滚基线 d3626655fac2380c9d1b04ce67e4fed638b86c77，无存储迁移。

## 2026-12-21 北京时间 · #1149 申报持仓与巡检

C08、C09 临时申报簿双端操作。页面按所读版本提交，后台在变更及异步锁仓取价后校验。静音切换、巡检与账户读回见 docs/validation/fayo-1149-declaration-version.json。缺价保留未知，未触发通知或更改两模拟账户。旧客户端无版本请求仍按原契约处理，不宣称跨进程强一致。回滚基线 5d93f36fd24cbe4d7aac8b6989ed1bc87ff604ca。

## 2026-12-21 北京时间 · #1149 重点行情与模拟盘统一取价

MD07、MD12、MD21 整改子项。重点刷新、风控和模拟成交按源时点取价，同刻冲突隔离至更新的有效报价。新报价缺字段不得退回较旧成交价，接收时钟无效的记录不能替换合法报价。模拟成交量保留原报单位，按股报价不再放大百倍。

12 月 18 日 5577 只按代码核对，616 只科创板收盘量逐股一致。4961 只按手报价中 1453 只与同花顺股数一致，3508 只差 1 至 50 股，保留各自原值。详见 docs/validation/fayo-1149-volume-units.json。无逐笔或盘中认证，不增候选完成数。

代码回滚基线 669eae7b0e373a8ba233d5ba6f4f2be1549001ec。原成交凭证 v1 仍可读且未重写。带明确单位的新凭证为 v2，回滚时须保留兼容读取器，禁止让仅支持 v1 的旧程序写入含 v2 的账本。

## 2026-12-21 北京时间 · #1149 访问设置与版本核对

C14、C33、C34 采用隔离身份检查编辑和观看权限。后台统一提供允许编辑的文件名，页面不再重复维护清单。核对 20 项编辑范围和观看限制，未调用受控文件读取。两种口令输入不一致均无提交，结合既有实际改密回执。页面和服务标签 20261217ao 一致，安装提交未知，未标成已更新。证据见 docs/validation/fayo-1149-settings-visibility.json。回滚基线 4dea16e106e2266409e8f71788307a2501b2577d。

## 2026-12-21 北京时间 · #1149 收件箱保护

C35、RT053 至 RT056 仅核原定义的权限、流程与异常边界。收件箱同步、回读及提交前共用状态检查。异常快照保留原档，无法核对的队列不作空队列处理。隔离原页面核对双端空箱、损坏与恢复，未创建发布指令或触发真实通知。正式部署仅限 WorkBuddy，本次未实发。浏览器断网后恢复，空读与无效提交重试均保留原状态，见 docs/validation/fayo-1149-release-inbox.json 及 fayo-1149-release-reconnect.json。回滚基线 a1916bbe46819bb53810acc6b2d2be18c7bb4dfc，无数据库变更。

## 2026-12-21 北京时间 · #1149 搜索及个股标注

C05、C06 双身份在原顶栏与个股抽屉核对。002467 回包晚到没有覆盖 000887。12 月 17 日与 18 日的标注沿用同批次，观看回包无模拟成交。历史资金流缺失明确显示，FD031 保留契约空值。证据见 docs/validation/fayo-1149-stock-marks.json。回滚基线 dbf91782f8729a2f6c55aa895ae8e2387776b020，无数据库变更。

## 2026-12-21 北京时间 · #1149 趋势轨道与小阳线

POOL12、POOL16 在原页面完成历史核验。d16ddebc0da9cd5a4400d9cf 同批预筛 510 只，趋势入选 63 只展示 50 只，小阳线入选 19 只展示 15 只。收盘研究和实时榜共用原策略与排序。量价代理不能替代主力资金，未认证盘中。详见 docs/validation/fayo-1149-trend-boards.json。

蓄势与补涨读取跨批或缺少唯一报价时保护上轮结果，仍待核对真实板块成分。正式签收未改。回滚基线为 90c4043f14bca8f3aa12967a36b775fa6cbb1221，无数据库迁移。

## 2026-12-21 北京时间 · #1149 三张接力榜与跨日保护

POOL05、POOL06、POOL07 候选完成。收盘批次 d16ddebc0da9cd5a4400d9cf 中，50 只封板逐股复算，17 只开板另列。首板、二板、三板研究入榜依次为 5、3、1 只。最高 3 板，三进四仅观察。历史复算调用原策略，不引入之后的学习修正或当前行情，不写观察队列。交易日缺失不能盖当天日期或替换原榜。观看身份只能核对原池。未认证盘中、收益或通知。

见 docs/validation/fayo-1149-relay-ranking.json 和 relay-receipts。scripts/verify_relay100.py 使用原收盘历史、日线目录与 V6_REVIEW_POOL_FILE。000573 日线另需同批私有新浪第 29 页回执，按原核验规则核对 79906823 股及价格、金额，保留 12.6323% 的实际取得时刻，支持腾讯 12.63%，评分仍取东财原池换手。回执不入库，缺失时该股未判定。回滚基线 b28feb61a7d4d486d6811e20221af4c561525275。

## 2026-12-21 北京时间 · #1149 形态前沿与稳态上行

POOL13、POOL15 候选完成。复用原形态库及 12 月 18 日历史批次，手动与定时学习共用一次写入，逐证券复用 KDJ 前缀。382604 个样本与优化前扣除写入时间后的模型一致。学习和形态扫描期间 57 次本地状态查询最慢 81 毫秒。两个榜单各读 5577 只，形态前沿 5244 只进入排序、322 只排除、11 只未判定，稳态上行依次为 17、5553、7。两身份两入口验证前 20 和前 12。见 docs/validation/fayo-1149-shape-pools.json，沿用上一节历史目录及学习库环境变量运行 scripts/verify_shapes99.py，以新证据路径为参数。仅历史盘后链路，未覆盖原库，未认证自然盘中或收益。回滚基线 054866b5053cd1e200220152d801d9db9c677480。

## 2026-12-21 北京时间 · #1149 原趋势扫描及行情批次一致性

POOL14 候选完成。三类扫描发布前检查行情批次，名称、市值和上市日期共用同一索引。12 月 18 日日线扫描 5577 只，1763 只进入排序、3807 只正常排除、7 只日线不足。两种身份从目录与聚合入口核对前 30 只。见 docs/validation/fayo-1149-trend-scan.json。用 FAYO_DATA_ROOT 指向历史目录，scripts/train_trend98.py 的输出路径作为 FAYO_TREND_MODEL，再用 scripts/verify_trend98.py 写入新证据路径。历史副本使用 12 月 17 日及此前标签，共 519753 个样本，采用当期证券范围与前复权历史，只验证链路，不作收益或样本外结论。未覆盖在线学习库，未认证盘中。回滚基线 ce71543d496952fa1ce2c4a46eaa96ab828100af。

## 2026-12-21 北京时间 · #1149 六条件扫描及风险依据

POOL02 与 EV14 候选完成。量化发现与命中页 215 只的规则和次序与原核验一致，独立评分池 510 只，其中同批重叠 61 只依据相同。保留原批次、阈值及评分，补齐判定依据、分数调整、缺证影响及复验入口。错配的证券或状态在前端拒绝，双身份重试恢复。见 docs/validation/fayo-1149-scan-reasons.json、close-omissions、match-pages。历史回看不认证自然盘中，POOL11 全策略和 POOL14 原趋势扫描仍待核实。回滚基线 dded9cdf7d5f4af8f15041735f9726ec89ea8a65。

## 2026-12-21 北京时间 · #1149 十四条件原始比较依据

POOL09 候选完成。候选池透传原判定分支，沿用现有比较核对和失效依据。目录与全部候选两路径，编辑与观看两身份，收盘批次 d16ddebc0da9cd5a4400d9cf。510 只共 7140 项，命中 984、未命中 2124、缺证 4032。002931 换手复核的新浪回执晚于报价和日线，统一以最后必需凭证为准。EV02 仍待补齐，5、6、7、8、12、14 条该批均缺证，东方财富行业标签不代替当日策略板块映射。无真实四连板出局样本。见 docs/validation/fayo-1149-pool-comparisons.json 和 paired-fourteen。回滚基线 b399e48056bccce4f5f49d7d500369229700de64，正式签收未改。

## 2026-12-21 北京时间 · #1149 诊断日志留存与恢复

SYS15 候选完成。主服务控制台与前端错误沿用统一脱敏。运行状态页展示本进程写入和故障计数，不暴露堆栈原文。新诊断段沿用两份各 1 MiB 容量，按首条记录 15 天轮转、30 天到期，启动、写入和原十分钟清扫时检查。旧格式仅按原容量轮换。独立主机日志的保留仍由宿主控制。隔离页验证本地请求失败、目录不可写和恢复，受控时钟验证到期，未审计生产历史。见 docs/validation/fayo-1149-diagnostic-journal.json。回滚基线 e433326f394716c4abc58fe7ef9d40c2d54bd43c，正式签收未改。

## 2026-12-21 北京时间 · #1149 精选池交易时段隔离

SYS02 候选完成。启动、定时和手动共用重建入口。绑定入队时段和行情日期，异步 K 线、批量资金及发布前复核。连续竞价以外的定时筛选也核对原始报价时间、来源及基础时效。休市手动刷新沿用 marketFrozen，收盘扫描日期退出后旧对象不可复活。真实历史 5577 条跨日准入为零，隔离页面读回同批 688049，受控时钟不计自然盘中实测。见 docs/validation/fayo-1149-candidate-window.json 及其 previous。原签收不变。回滚基线 a9f975152cb0ac127ebae5b26fc4c5257eaa2f7e，无存储迁移。

## 2026-12-21 北京时间 · #1149 收盘扫描和复核任务

SYS09 候选完成，SYS02 补充证据。收盘扫描和逐页复核纳入现有后台工作槽，保留风控专用槽。行情排队取消不占用后续请求名额。真实历史名册 5582 只，32 次刷新只启动一次。32 个同页读者取消 16 个，其余完成，全部取消不发布。隔离进程压缩首次截止时间后自动恢复，额外 100 次刷新未增加重试。正式页面与独立计算均命中 215 只，缺少板块输入的对照仅 214 只，差异为 600868。耗时 7951 毫秒为单次历史复算，未验证长期稳定性或盘中性能。脚本 verify_worker_page93.py、verify_close_workers93.cjs、verify_timeout93.cjs 依次使用本机原始档案、服务端板块摘录和首次超时控制。证据见 docs/validation/fayo-1149-close-workers.json。正式签收不变，回退 96b3fe9b。

## 2026-12-21 北京时间 · #1149 市场到个股图表

UI05 候选完成。市场概览经同批扫描、命中池进入个股再返回。390 宽只读 688049、1440 宽编辑 002017 的报价记录与原池一致，分别按同花顺原档核对 60 根日线开高低收，日周月年画布实绘 60、14、4、1 根。仅同一身份、市场版本、证券及历史批次切换周期复用原始回包。受控替换另一证券的报价凭据后拒绘，重读恢复，换股清空。本项为浏览器历史接线，不外推盘中、七档指标或物理设备。证据见 docs/validation/fayo-1149-stock-navigation.json，复验脚本 verify_stock92.py、verify_stock_conflict92.py。正式签收 453 不变，回退 a70539ea。

## 2026-12-21 北京时间 · #1149 策略归属与历史复核

C20、FN011、EV02。候选发布时绑定证券和来源标注，同数量换股、换标或冲突会暂停归属计数。编辑端策略页单列本次服务期间的十四条件历史复核，按扫描批次和封板版本隔离。重复首页仍为 25 只，余页倒序读取后共 510 只，符合 1 只，未判定 509 只。点击 002163 回读同批个股判据。只读身份无历史复核详情，四套策略的原始归属统计未变，缺少原始标注仍待核对。重启后需从原档重新复核，未回填选股或学习。证据见 docs/validation/fayo-1149-attribution-readback.json。正式签收不变，回退 1ff26919。

## 2026-12-21 北京时间 · #1149 板块目录读取和采集

FN081、FN082 共用最近一次目录观察的失败记录，与历史选中板块分列。行业和概念来源实际均返回 HTTP 503，未重复采集。用该档案在 1440 和 390 宽度读取原页面，两类错误与时间均可回读，没有写请求。目录未齐，待同源恢复后在研究来源页获取完整目录并核对选择及成员。证据见 docs/validation/fayo-1149-directory-failure.json。未改正式签收。回退 effc29e1，存储格式不变。

## 2026-12-21 北京时间 · #1149 股票池空结果

EV08 的详情、汇总及 Muse 读数共用空池判断。缺少归档、漏判、翻页未完、范围回退或冲突均不得推断零命中。编辑和只读在 8 个池共核对 15 个页面场景，原始回执均属未判定。明确未运行与有效零命中仅核验了契约分支，仍需自然回执。详见 docs/validation/fayo-1149-empty-pools.json。正式签收不变，回退 12e0dc0f。

## 2026-12-21 北京时间 · #1149 归档策略与交易日缺口

C29、EV03 仅补充证据。收盘策略读取同批扫描的换手复核凭据，仅供扫描的取值不参与策略。历史个股页实测 21 只，每只 36 条，研究候选 23 次、未命中 208 次、未判定 525 次。未复权档案来自腾讯 20 只和新浪 1 只。002870 在 9 月缺少 10 个交易日，排除此前 57 根，仅使用缺口后 63 根。保留真实接收时间，不能据此回填盘中信号或学习。详见 docs/validation/fayo-1149-rules-turnover.json 与 V6_BO/scripts/verify_rules88.py。原始响应与观察档案保存在私有数据目录，正式签收未动。回退 5956ff0f，存储格式不变。

## 2026-12-21 北京时间 · #1149 十四条件与封板回执

POOL09、EV02 补证。12 月 18 日同批 510 只候选原页 21 页复算，复用已留存的东方财富封板和开板成对档案，逐股与腾讯核价。24 只封板证据对齐，第 9 条 1 命中、23 未命中，第 11 条 24 只未超限。其余 486 只不依据缺席推定连板数。002163 六项满足，另两项未满足，六项未判，达到原门槛。候选页与个股 C06 核对一致。整体 1 只历史符合、509 只未判定。首次复算 510 未判定证据保留。补充证据按实际接收时点计入，翻页核对独立版本，不参与实时信号、通知或训练。缺少原盘中条件、完整板块与席位，整项仍待集成。回退 e4685670，原档格式不变。

## 2026-12-21 北京时间 · #1149 收盘名册排除原因与获知时点

EV14、POOL14 补入首屏扫描回执和六条件页同批核验。12 月 18 日名册 5582 只，有量样本 5577 只，其中 2606 只按原策略排除、301661 只有 9 根日线，2970 只实际评估。其余 5 只均有零量报价，未推断停牌或未命中。原档重算排除原因，独立接收时点比有量样本晚 24.797 秒，未写回选股、评分和复盘快照。实测快照标识与计数不变，390 查看和 1440 编辑原页可核对。其余池及实时证据仍待验证。回退至 6b52f928，无存储迁移。

## 2026-12-21 北京时间 · #1149 收盘分页及旧请求隔离

UI11、ACT05 保留待集成。归档的六条件、量化发现和独立综合评分共用分页，按日期、快照和首次获知时间隔离，切换后取消旧请求，错误页保留原游标。实时命中跨快照只重读一次首页。两种身份在 1440 和 390 浏览器实操 12 月 18 日真实收盘批次，第二页篡改快照的负面对照未覆盖首 50 条，同游标重试读至 100 条。第三页迟到未覆盖量化发现或旧面板。沿用原跳转返回证据，真机及自然盘中未验。仅静态文件回退至 590ed1c1。

## 2026-12-21 北京时间 · #1149 原编号双向核对

OUT03 转候选完成。782 已验证、182 待集成、193 待开发、8 待盘中、64 外部。453 正式签收集合不变。原 452 加 908 条当日输入，扣 34 条原条件复用、97 条当日重复，仍为 1229。131 条引用展开 211 条关系，指向 167 个编号，不另计项。首次全表回读在本次转入之前，328 个未签候选均有证据入口。为 89 项沿用首轮实测的原编号补回证据文件引用，不改变判定。

在 V6_BO 运行 python scripts/track-1149.py 校验工作树，提交后用 python scripts/export-1149.py 输出目录 从同一 HEAD 导出。证据包保留原表、映射、接口、卡片、阻断及候选状态。只回退工具和候选台账时使用 1acd1af7，不触碰签收或运行数据。

## 2026-12-21 北京时间 · #1149 雷达冲突隔离

R05、R10 继续待集成。重复行情不进入当前价缓存，按冲突批次最新时点阻止旧报价恢复确认。公共入口排除私密信号，观看身份不返回合并队列。C38 原归档和接收摘要区分同价策略受阻和整次请求失败。三条腾讯过期行情原时点回放，临时档案使用受控条件和一个重复输入，原页编辑看到 3 条、观看看到 2 条，当前有效价均为空。无真实触发或通知，仍需自然信号验证。服务端与静态资源共同回退至 20684914，不更改持久化格式。

## 2026-12-21 北京时间 · #1149 风险文件与双账回读核对

C28 风险导入沿用原账户，按入库字段核对写入及回读。12 月 18 日 50 只证券行业摘录在临时模拟账户导入并核对覆盖，摘录时间按本地生成记录。分别在浏览器拦截写入回执和账户回读删去一只证券，原页均未报成功，重预检无重复写入。更换文件后迟到结果未覆盖错误，观看身份未发私有查询。浏览器宽度 390 和 1440 无法替代原要求的真机验证，C28 仍待集成，五类数字与正式签收不变。回退页面到 d1e9613d，无数据迁移。

## 2026-12-21 北京时间 · #1149 模拟盘拒单分页

UI07 转候选完成。781 已验证、183 待集成、193 待开发、8 待盘中、64 外部，签收 453 不变。分段审计从同一次完整校验返回链尾，原账务页双向核对页长、总量、首尾衔接及拒绝原因。新增记录或断链须从首页重读。观看身份读取权威账务明确返回 403。临时模拟盘 102 条拒单，无成交、无通知，双账快照未变。C27、C28 整卡仍待集成。服务端与页面共同回退到 95cfdf30，无存储格式变更。

## 2026-12-21 北京时间 · #1149 雷达跨日归档与接收版本

UI09 转候选完成。780 已验证、183 待集成、194 待开发、8 待盘中、64 外部，正式签收 453 保持不变。雷达归档与卡片共用接收范围检查，按原生产格式核对行情帧和逐项版本，接收设置仍按整数版本读写。断线保留草稿，跨日迟到不回填，不清除新范围输入。补齐首次离线导航依赖。回退静态资源至 11b387fe，无服务端或数据库迁移。

verify_receiver80.py 在 1440 编辑与 390 查看两角色检查 12 月 18 日未观察归档、重读断线、浏览器端损坏回包、真实 409 拒绝、跨日迟到与配置恢复。verify_current80.py 先识别当前页行情组合版本误判，再实测保存、重读与切换日期。临时账户仅调整优先级并还原，通道保持关闭。未证明非空实盘雷达或送达。

## 2026-12-21 北京时间 · #1149 研究收据与计算取消

UI08 转候选完成。779 已验证，184 待集成，194 待开发，8 待盘中，64 外部，正式签收 453 未改。研究摘要与详情共用一次原发布核验，按原文及回执完整内容区分，失败保留此前证据和警示。任务取消等待原编号退出回读，拒绝其他任务或不合理时间。仅页面、核验和台账变更，配套静态资源回退至 09721fa9。

verify_publications79.py 在 390、1440 宽度核对 16 份 QS/DTL 发布、16 个复核摘要及 480 个封存字段，首次可知前一毫秒 0 份、到点 2 份。verify_cancel79.py 使用临时服务和腾讯原档，在计算前暂停实际工作线程，分别于窄屏、桌面原页取消自适应与完整实验。原请求终止、同号退出、重复取消拒绝、刷新回读通过。封存字段独立于 297 项，未验证收益及整卡。

## 2026-12-21 北京时间 · #1149 主备调序同批校验

MD06 部分接线。重点行情原调序保留三批规则。公开证券集合相同才在同次采集中生成共享标记，排除同毫秒、同数量但不同请求的误配。标记只留内存，侧重调序证据，诊断只读来源、选择时间、完成时间、样本是否一致和原因。回退至 aa38a1a0，无需迁移。正式签收及五类统计不变。

verify_route78.py 临时服务在主源离线对照下回放 12 月 18 日腾讯三股原档。390、1440 宽度均核对先东财再腾讯、未满三批及同公开样本，过期数据未产生可用报价。历史验证没有覆盖盘中真实切换。定向用例另核同毫秒拒配、真实调用顺序与私有证券隔离。

## 2026-12-21 北京时间 · #1149 检测中心重点股质量与核价统计

MD05、C12 接线。保留 778 已验证、185 待集成、194 待开发、8 待盘中、64 外部，正式签收 453 不变。Muse 与检测中心共用来源回执，核价另按本进程留存的每股一次原判定计数，仅返回汇总。接口不发起新查询，不改变主备顺序、权限或交易判定。回退至 3a35c9aa，静态资源和服务端配套回退，无数据库迁移。

verify_focus77.py 临时服务调用一次原重点行情入口，东财 3 股不可用，腾讯补读 3 股到达时已过期，整批失败。390、1440 宽度均核对主源占比未知、备用过期 100%。verify_comparison77.py 空服务首次打开发现无批次时请求数缺省误报分母异常，修正后两源都显示未知。无可比较核价，冲突率未知。非空冲突分类只经定向用例验证，不计自然盘中验收。

## 2026-12-21 北京时间 · #1149 持仓巡检原回执跨卡接线

FD114、FD115 转候选完成。778 已验证，185 待集成，194 待开发，8 待盘中，64 外部。正式签收 453 不变。仅本次编辑会话在 C09、C08、C07 共用最近一次手工巡检的服务端时间及整数触发数。切页不再发起巡检，不写本地存储。缺值清除旧回执。回退至 c29aac9a，后台和数据库不变。

verify_check76.py 在未配置私密通道的临时空申报服务，390、1440 宽度各确认一次原巡检。逐卡核对服务端时间及 0 项。浏览器分别截断 fired、time 验证拒绝，两次负控均未提交至服务。无真实通知，未证明非零触发、送达或整卡完成。两项属于写入字段，独立的 297 项读取合同未加分。

## 2026-12-21 北京时间 · #1149 六条件扫描范围与命中列表分开核验

SYS42、POOL11、FD176 部分接线。量化扫描对已评估证券记录七类额外输入缺口，未命中股也纳入核验。保持原阈值。机会池和旧版两页共用分页回执检查。旧档缺少分母或输入时保留已知命中，不认证范围完整。保留 776 已验证、187 待集成、194 待开发、8 待盘中、64 外部及原正式签收。回退至 cbc02147，恢复配套静态资源与后台，无需迁移数据库。

verify_scope75.py 以 12 月 18 日收盘档核对正式机会池前 50 只。在临时服务按旧格式回读，编辑命中页与查看核验页均显示 215 只、227 条及分母缺口。收盘报告文件摘要与先前分页批次不同，本次逐股代码及条件序列摘要与此前两角色一致。仅证实历史回读兼容性，未认证实时、跨日全策略或全部输入。

## 2026-12-21 北京时间 · #1149 行情采集计时与四指数冲突隔离

MD04、MD31 转候选完成。776 已验证，187 待集成，194 待开发，8 待盘中，64 外部，正式签收不变。保留原传输任务耗时，单列提交等待、传输回调及最近最多 60 秒物理发起次数。限定当前进程 Node HTTPS 与 curl，未采齐不估算。正式检测中心 settings/diagnostics 读取 /api/diag，MD03 长窗、C12 盘中原批次仍待核。四指数原始展开与历史收盘共用身份校验，重复冲突、坏记录与交易所错配按代码隔离，历史收盘仍要求完整。无数据迁移，回退本次提交至 40f032c7。

verify_transport74.py 读取腾讯四指数，双宽度核对同一 curl 样本的 2、1536、1537 毫秒。verify_index74.py 查看及编辑各实读一批 12 月 18 日历史报价，页面保留原时点与过期提示。负向用例只在浏览器本地改回包，两种错误各保留其余 3 个指数。以上未证明长期速度或盘中可用性。

## 2026-12-20 北京时间 · #1149 首页等待上限与并发归档

SYS36 转候选完成，774 已验证、189 待集成、194 待开发、8 待盘中、64 外部，正式签收不变。首页账户与进化摘要等待上限 4 秒，到期放弃无其他订阅的排队读取，已运行任务及写入不取消。档案暂不可用时显示原因并可重读，其他账本保留。账户首屏迟到不再关闭已打开的撤单确认，切换账户和重新加载仍清除确认。校验副本补齐 package-lock.json，保留诊断指纹强校验。回退本次提交至 831ac4d4，无数据迁移。

verify_archive73.py 并发核实腾讯 600519、002077 各 120 根未复权日线，列表遇忙三次后同查询、同截止时点重读，两股从档案页选中。verify_home73.py 使用临时空账户与受控工作线程延迟，双宽度 4113 至 4201 毫秒返回，释放后从原服务读回空持仓与研究优先顺序。fayo-decision-browser-check.js 原固定样本三卡 1366 宽 3217 毫秒、390 宽 3000 毫秒，模拟条件单撤销、账本未改变。该预算测试不计入盘中信号或长期稳定性。

## 2026-12-20 北京时间 · #1149 研究阶段权限与晚到证据

SYS39、SYS40 仍待集成。研究代理拒绝阶段与总回执声明越权、未知影子结果，以及重算摘要后仍有冲突的档案。仅通过当日行情校验才提示补选股证据。未修改预登记算法和指纹策略。异常记录需核查原始档案，禁止改写补签。回退本次提交至 b2e6aa8b，无存储迁移。

verify_agent59.py 使用腾讯 002077、600519 各 120 根未复权日线，12 月 18 日收盘后跨日采集。策略与学习页核对桌面和移动双角色、断线及坏档恢复。无当天冻结、影子训练、推送或交易。尚缺真实预登记后成熟样本的正向链路。

## 2026-12-20 北京时间 · #1149 命中分页与信号核对

SYS42 保留待集成。单池、候选汇总和字段核验共用六条件分页检查，核对游标、批次、页位置、证券去重和信号数。收盘页额外核对逐条件累计与扫描分母。拒绝有歧义的查询，命中记录缺条件、条件重复或越界时保留上一批。旧档存在无依据命中时拒读，等待合规扫描重建。不迁移账户，回退本次提交至 97361fa0。

verify_matches71.py 使用临时服务与 12 月 18 日腾讯收盘数据，名册 5582、观察 5577、排除 2606、日线异常 1、评估 2970、预筛评分 510。双身份五页核对 215 只 227 条，条件分别为 5、155、11、7、4、45 条。编辑断线重读，两端各拒绝 10 种错误范围。此批带收盘行业档案，和未装载行业档案的内核基准分列。未覆盖跨日全策略库及自然盘中。

## 2026-12-20 北京时间 · #1149 复盘来源与主报告独立更新

REVIEW02、05、06 继续待集成。补采时仅复用缺失通道原有字段，另一来源不能确认保留价和板位。复盘原因绑定对应接收及事件时间，重复或跨日档案不回填。来源池变更无需等主报告刷新。

verify_review70.py 与 verify_review_refresh70.py 读取同份 12 月 18 日供应商档案。临时原服务冷启动后，桌面编辑及触摸视口观看逐页核对 57 条原因、板位与 1488 个有向关联，另验来源出现和撤下。尚无多日真机验收，不能证明全市场覆盖。新增来源字段为可选值，旧档缺项保持未知。回退本次提交至 747c152f，不替换业务档案。

## 2026-12-20 北京时间 · #1149 三条研究入口

RT051、RT058、RT064 在临时原服务完成匿名、观看与编辑身份、错误方法、无效输入、断线重试、原页面结果导出及换档清除。编辑结果提交前复核权限，观看拒绝为 403，其余旧接口沿用原协议。独立导入不受无关档案刷新干扰，自动输入沿用原失效规则。大数组每次显示 100 条，展开后读取详情，导出保留整份结果。

scripts/verify_research69.py 读取原 observations 路径。腾讯 002077、600519 不复权历史各 120 日，同一输入的对照与回放指纹一致。四套策略各 240 个证券日均缺决策时点证据。自适应研究独立使用 600519。无账户变动或研究通知。候选增加 3 项至 773，正式签收 453 不动。无迁移，回退本次提交至 7cdd57be。

## 2026-12-20 北京时间 · #1149 公开异动提名复核

MD29、MD30 保留待集成。承接 #1148 确认方案，在现有请求治理器记录实际传输起点和进程内序号，复核只认本次调用之后发起的获选回包。早发的共享请求仍供观察，不能推进策略和资金窗口。原时效、交易段、同源时点和速度条件不放宽。盯盘 5 秒详情按轮展示准入、待核和撤回。无新增请求、依赖、持久化字段或外发。

受控验证同毫秒合并、备用通道、缺凭据、普通提名及速度探测。verify_focus68.py 以 12 月 18 日腾讯历史档验证 5577 条跨日输入全部被拒，另验浏览器组件。自然交易时段尚待实测。回退本次提交即可恢复至 0c09b914，无迁移。

## 2026-12-20 北京时间 · #1149 策略版本、日线并发与批量计算

基线 92fd18ae。SYS05 复用真实腾讯两股原档，桌面和模拟触控两次提交。历史实验和研究档案核对五套基础策略与 14 条规则，重启并替换临时配置后导出仍为原批参数。历史缺参数时不补当前值。两次身份设置钩子单列，隔离环境无外发，研究操作无推送调用。新增字段可选，无迁移，保留原档回退本次提交即可。

已核 #1148 的 561e4121，原目录 docs/validation/fayo-168-20261217/reuse-20261219 共 50 个文件，14 份 CSV 按原值重建工作簿。原 MACD 36.693→17.608 毫秒，函数与本分支相同。原 409 项是主工程历史定向结果。未引入 Tivelo。原分支 4c608605 的指标、相对强度、学习和部分卖出优化按模块接入，保留 pandas BSD-3-Clause 和 d3-array ISC 许可。12 月 18 日同批 5538 份同花顺前复权历史逐项等价，指标中位 2551.54→1260.66 毫秒。单次收盘扫描 13.296 秒，非盘中验证。详见 docs/validation/fayo-1149-{reuse,kernels,parameters}.json。

SYS08/09 和 FN110 在现有请求合并与供应商限频之间增加日线并发上限 6、等待 128、超时 180 秒，报价不排此队。原离线故障直投 87/128、健康 117/128。tests/quote-batch67.test.js 同口径受控直投两者均 128/128，故障用 129 次请求，首末启动相隔 127 秒。未将受控结果计作自然盘成功。仍缺成熟学习样本及真实模拟盘成交验收。

## 2026-12-20 北京时间 · #1149 收盘形态和历史账本

基线 826b3cdd。FN103/104 在历史实验页分别读取 600519、600000 腾讯原档并重新导入。各 120 根未复权日线，17 个形态判据，两只均未通过策略。历史逐日状态和当时可知的连续观察不足，未计入完成。见 docs/validation/fayo-1149-history-observation.json。正式页面要求严格账本，旧上传兼容路径单列 strictLedgerEvidence=false。FN105/106 内存读取保留原始接收时间，拒绝使用复权成交价或用最新状态补齐过去。未验证真实内存账本成功。无数据迁移，回退时同步还原服务、适配器、页面和缓存版本。

## 2026-12-20 北京时间 · #1149 短线收盘复核

基线 03fe674a。七池汇总及短线详情按收盘批次读取编辑可见的历史证据，断线清空。12 月 17/18 日同花顺池 47/50 只，交集 10 只，原规则对应修复期。腾讯上证收盘 3619.74，MA20 为 3610.03。FD117、118、119、123 按收盘复算核对，生成时间为复算时间。未恢复盘中精选及预选，禁止用于交易或推送。见 docs/validation/fayo-1149-shortline-close.json。无迁移，回退时同步还原服务端、页面与服务工作线程版本，保留原档。

## 2026-12-20 北京时间 · #1149 研究档案、观察回读与日历边界

基线 d59d9112。腾讯在线取新返回非 200，停止重试。临时工作进程仅重放原响应及原接收时点，600519 与 600000 各 120 根未复权日线逐根对照。RT077 完成权限、异常、丢包回读与换股隔离。FN078 仍缺在线成功。FN094 使用原监视器处理 600519 一份档案，四指数缺失且成熟样本为零，未入选。已在私有候选配置 V6_ADAPTIVE_RUNS_DIR 和 V6_ADAPTIVE_PROVIDERS=tencent 供只读回看，未启动调度。当前板块目录仍缺，67 只收盘摘录单列。SYS01 用受控时钟回放 11 个日历边界，缺覆盖的 5 条历史信号均保留。见 docs/validation/fayo-1149-{capture-archive,adaptive-report,sector-reading,calendar-boundaries}.json。

兼容 37 项通过，候选完成 765，正式签收不变。未部署。回退时同步恢复页面与服务端，保留观察档案与报告，日历覆盖不全时勿对旧版执行历史判废。

## 2026-12-20 北京时间 · #1149 原生历史评分接入收盘扫描

基线 89948def。FN019 从正式回测页提交，桌面停止等待，390 像素触摸模拟接续同一编号，观看端拒写并回读，独立进程恢复。原算法首轮超过 90 秒，重用同一证券窗口重叠部分的逐日分布后，36 股 1404 个样本与基线结果完整相等。校正逐条核验脚本把子级评分依据重复计入的错误。最终 46.3 秒完成，回读 30 条明细和评分依据。12 月 18 日名册 5582，行情 5577，可核实实报日线 5538，足 45 根入样 5530，共 215670 个样本。未验证逐日历史名册、交易收益或真机。见 docs/validation/fayo-1149-score-run.json。候选完成 762，正式签收未变，兼容 37 项通过。

仅私有候选。配置收盘日线和宽度目录时，休市回测逐股核对收盘批次，不混用普通缓存。缺批次或发布前发生变化时拒绝提交新结果。原收据仍可读。回退到基线需同步恢复 analysis.js、服务端、收据校验与页面，保留原档，旧版无收盘覆盖展示。未部署生产。

## 2026-12-20 北京时间 · #1149 历史学习恢复、研究读取与模拟账本隔离

基线 1af5cf56。空目录恢复五份加密原档，002077 十条历史涨停记录按五个独立交易日重算评分，与腾讯、同花顺日线核对。学习页实盘成熟为零。五十份日线新增四十五条后重试无新增，写入失败允许重试。容量读取区分空档和读取故障。真实历史双表导入丢包清空选择，触摸模拟未替代真机。模拟账本维护禁止副本转发，主实例操作丢包后须重新核实，尚缺异常流水。详见 docs/validation/fayo-1149-{history-restore,research-capacity,workbook-import,paper-replica}.json。候选完成 761，正式签收不变。兼容检查 37 项通过。

仅私有候选，无生产变更。无新存储格式。回退至基线需同步服务端及页面，保留现有历史与模拟账本，回退后暂停旧版副本维护和重复补样。

## 2026-12-20 北京时间 · #1149 配置与授权定时备份及空目录恢复

基线 d48bb59a。临时实例使用原配置、设备授权与通知记录格式，定时进程三轮加密校验，保留两份。最新包恢复至空目录，四文件相同。新进程内编辑、只读设备身份有效，原编辑短会话失效，重新登录成功。临时设备申请与批准经过两次未配置通道的本地通知处理，无实际外发，恢复过程未触发推送。32 行未外发记录共 1897 次均保留，SYS21 仍缺真实投递幂等键。见 docs/validation/fayo-1149-restored-devices.json。候选完成 758，正式签收未变。兼容检查 37 项通过，未上线。

选用此服务时，单独为本地备份进程提供 V6_BACKUP_PASSWORD，至少 16 字符。运行目录须已包含 access.json、config.json、pushgov.json 和 pushlog.json。在 V6_BO 下使用 npm run backup:schedule -- 运行目录 独立私有备份目录 间隔秒数 保留份数。间隔为 1 至 86400 秒，保留 2 至 30 份，备份目录权限 0700。为每个来源使用独立目录。每轮完成后计时，源文件总量上限 47 MiB。只轮换本进程格式且来源匹配、校验通过的档案。失败时保留证据，核对错误及空间后再处理。只覆盖上述四文件，账户审计链和行情历史另走原工具。跨文件读取检查文件身份，完整一致性仍需停写窗口。未在私有候选或生产启用计划。回退时停止对应定时进程，恢复原版程序，保留密钥、归档与授权。

## 2026-12-20 北京时间 · #1149 手工申报持仓三页接线

基线 ff7aa12f。FD101 只核对原手工申报集合。临时编辑账户从空簿开始，按 12 月 18 日腾讯未复权收盘价 1516.44 元手工申报 600519 共 100 股，设置锁定及静音。桌面与触屏分别复核自动化偏好、资产簿和风控页面。无有效报价时，三卡保留申报，市值、仓位比例和盈亏均保持空值。未接入券商、没有真实成交或通知。只读和匿名访问均未返回持仓。证据见 docs/validation/fayo-1149-declared-scope.json。

候选完成 756，累计 63/68 接口和 246/297 字段。正式签收数未改，未上线。回退时恢复基线程序和静态缓存，保留原申报数据、账户与授权。

## 2026-12-20 北京时间 · #1149 个股风控、通知流水与研究回读

基线 bc49f01d。个股风险单列同股记录和账户总数，旧股延迟回包不能覆盖新选择。600418 四条快讯逐一比对档案，均直接关联并暂停推荐，未与上周收盘价拼接。临时副本载入 32 行原流水，含 1897 次记录。双宽按分组核对启动后的 36 行共 1901 次，外发为零。C11 已核对 log[]，缺原触发凭据的 result 保留缺口。修复重复压实时最后记录时间可能倒退的问题。

研究代理无当日输入、短线批注丢回包及因子证据不足均已在双宽页面核验。两股共八格因子缺拆股调量与调整版本，仍待补。已更正 RT024 与 FN099 的学习缓存证据引用。详见 docs/validation/fayo-1149-{stockrisk,log,short,factors,agent}-scope.json。候选完成 755，接口累计 63/68、字段 243/297，正式签收不变。兼容检查 37 项通过，未上线。回退时使用同一基线的程序和静态缓存，保留历史流水、研究档案、授权与账本。

## 2026-12-20 北京时间 · #1149 首页空状态、断线回读和历史库

基线 c876d2a2。首页在断线恢复后确认空持仓、空双账流水和空通知。风控静音和学习处理丢回包后只读核对，未自动重发。盘后原档 50 只封板、17 只炸板，两端恢复后均为 74.6%。临时历史库保存 002045、600519 的腾讯前复权日线并按原摘要和接收时间回读。历史数据接收时间不证明每个交易日首次可知，学习历史回放未增加真实成熟样本。

证据见 docs/validation/fayo-1149-risk-preferences.json 及 fayo-1149-{brief,close,learn,cache}-recovery.json。候选完成 749，正式签收不变。发布兼容 37 项通过，未上线。回退可恢复基线程序及对应静态缓存，保留授权、原账本、历史库和研究档案。

## 2026-12-20 北京时间 · #1149 七池汇总、研究查询及权限

基线 904022c8。两端从同一收盘批次各翻 5 页，量化发现和全部命中各 215 只，按证券合并后 215 只。断页后保留已读名单，未发布池不能推断零命中。雷达原页面保留未知进度，另用 5577 条过期原行情在隔离进程验证拒绝与日志。临时评分回执的 78 个样本来自两股实际日线，停止等待、错股拒绝与重新读取均已验证，未启动全市场回测。

受控源码页面仅在临时实例验证，测试只改变主题映射的空白字符，核对备份、并发冲突、双宽下载及断线恢复。未保留源码正文。证据见 docs/validation/fayo-1149-{boundaries,recovery,aggregate,radar,backtest}-access.json。候选完成 744 项。真实时段、真机及历史首次可知时间独立保留。发布兼容 37 项通过，未上线。回退可恢复上述基线程序和静态缓存，保留业务数据、原档及授权。

## 2026-12-20 北京时间 · #1149 股票池读取与重算、同股证据及导入

基线 72b7c5c6。洗盘 GET 仅查发布或保留档案，旧版 force 查询也不会触发扫描。量化、竞价、盘中动量和洗盘的重算由编辑身份在交易时段单独点击。休市没有归档时，接口和页面保留未知数量。实测切板、刷新与拒绝后重试未启动洗盘扫描或推送。盘中重算回包仍待自然时段验证。

002432 同一历史收盘批次贯穿市场、六条件和候选评分。三股切换的旧包逆序返回后保持 600877。C26 编辑入口直达原工作表预览，切换工作表拒绝旧回执。双宽浏览器复核不代替实体手机。详见 docs/validation/fayo-1149-{pool-actions,flow-receipts,switch-receipts,workbook-receipts}.json。候选完成 733，签收数不变。发布兼容检查 37 项通过，未上线。回退可恢复上述基线程序与对应静态缓存，保留数据和授权文件，旧版洗盘 GET 会恢复按需计算。

## 2026-12-20 北京时间 · #1149 同出口设备隔离

基线 12dc62bc。只读申请按设备区分，同一出口不会互相取消。等待队列限制为每出口 16 条、合计 256 条，满额拒绝新增并保留已有申请，拒绝后的网络限流继续生效。临时账户三浏览器上下文独立审批与撤销回执见 docs/validation/fayo-1149-device-isolation.json。未接入真实通知，部署和存储路径不变。回退可恢复上述基线程序并保留设备数据，旧版同出口新申请会覆盖在先申请。

## 2026-12-20 北京时间 · #1149 收盘候选、板位及日线

基线 3a6d635e。编辑身份在十四条件页按独立评分顺序核对 12 月 18 日的 510 只候选。三只换手分歧沿用同批新浪凭证，腾讯和同花顺原值分别保留。510 只均缺第 11 条排除证据，结论待判定。接力页及研究页读取同批 50 只封板和 17 只开板记录，不代替盘中信号或完整行业成员。双身份核对三股日线的前收、日变动与原报单位。候选完成 725 项，原签收未变。

原始回执见 docs/validation/fayo-1149-{fourteen,relay,sectors,price}-receipts.json。发布兼容检查 37 项通过。部署目标与数据目录不变，未上线。回退时恢复上述基线程序与静态缓存，保留历史档案及业务数据。

## 2026-12-20 北京时间 · #1149 设置首读和研究模板

基线 257a615d。两端设置首读等待设备事件连接登记，有时限且支持中断。找回标识未绑定、未提供安装清单的部署提交未知，均如实显示。发布收件箱 GET 区分缺档、损坏与确认空列表，限制重复参数，保留只读本地记录。同步为空时不回退到旧名单。未提交发布、未发真实通知，发布目标、权限与运行数据目录不变。

C24 原研究模板在 600519 上保存版本 1、调整阈值为 75、恢复首版至版本 3。C40 复用原共享条件模板，同一请求删除重放保持版本 3，旧版删除被拒绝。临时实例双宽验证见 docs/validation/fayo-1149-{settings-readback,template-roundtrip}.json。发布兼容检查 37 项通过。回退可恢复上述基线程序和静态缓存，保留原业务数据。

原 1229 项候选验证 723（含原签收 453）、待集成 216、待开发 218、待盘中 8、外阻 64。累计接口读取 63/68、字段严格符合 242/297。未确认真实收件端、真机或正式部署。本次不替代最终业务回归及签收。

## 2026-12-20 北京时间 · #1149 批次内回看、离线恢复和只读证据

基线 8b8df301。原发布目标、权限和存储目录不变。688192 双身份在第 3 页打开，按条件 2 过滤后已读 150 只中显示 90 只。前进、浏览器返回和页内返回均恢复同一收盘批次和展开状态。两端逐点核对同花顺日线 100 根、东方财富五分钟线 48 根，分别用手和股。临时断网下状态、持仓和身份读取均为 503 且未缓存，刷新回到身份入口，联网后重新鉴权。原型和公开预览内页相同，接受范围只限参照文件。

竞价复盘只读双档及本次日线收据，000001 有公开开盘价但缺原竞价信号。学习从可信磁盘回验两条真实回测的临时副本，不计实盘融合。风控档案回读 255 个完整权益样本和 194 条仍未知的新闻，17 项风险证据未核实。未更改风险放行条件，未连接券商、发通知或部署。

原始 1229 项中候选验证 719（含原签收 453）、待集成 220、待开发 218、待盘中 8、外阻 64。累计接口 63/68、字段 242/297，未更新首次启动单轮基线。证据索引在 docs/validation/fayo-1149-development.json。回滚程序和静态资源可恢复至上述基线，保留现有业务档案和账户数据。

## 2026-12-20 北京时间 · #1149 原页面与历史证据集成

基线 63f96cea。候选版保留原发布目标、数据目录及角色限制。40 张卡片可进入原工作区，双宽核对 5 个目标页。真实收盘 5577 只，按原规则实际评估 2970 只、命中 215 只。两个原池核对 688049 同一报价。22 个入口不代表全部名单有效。研究工作台回读两股各 120 根日线，模拟盘仅使用临时实例。仅在原日线回执匹配时展示标记。十四条件缺证时保留价格与均线并标明原因。周末快讯四次命中暂停推荐，不作交易日信号或独立认证。

原 1229 项候选验证 711（含签收 453）、待集成 223、待开发 223、待盘中 8、外阻 64。累计读取 63/68，严格字段 242/297，最近首次启动单轮仍为 56/68、213/297。真机、实时冻结和通知送达未证明。见 docs/validation/fayo-1149-development.json 和 fayo-1149-external-conditions.json。chart-workspaces 中保留首次失败，修复后以 stock-focus 的同股重读为准。兼容检查 37 项通过。回退可恢复基线程序与对应静态缓存，保留现有业务数据。未合并或部署。

## 2026-12-20 北京时间 · #1149 原工作台身份、研究与风控接线

基线 f0c20550。沿用 #1148 已选差量和原角色控制。候选分支不改变发布目标、发布命令、持久化目录和部署身份。登录、改密、信任、撤销及退出按回执更新会话。主研究档案和系统就绪保留原接口，原编辑角色可按 view=coverage 读取覆盖情况。重复参数、错误方法及未授权访问均拒绝。原报告未核实 16 个组件，六项深度研究均无观察，不构成生产就绪或策略可用证明。

临时账户在 1440 和 390 浏览器宽度核验两角色改密、撤销、首次设置及授权码登录。风控单列腾讯历史报价 3 条和原始时间，实时证据仍缺 16 项。两宽巡检取消未发请求，确认后触发 0 项，未验证通知送达。学习工作台区分实验、推理和生产就绪，按交易日和证据时点筛选可回验原信号，未取得四策略独立归属、跨日学习样本或私有模型推理证明。

证据在 docs/validation/fayo-1149-{access-workflow,risk-workflow,learn-workflow,report-coverage}.json。原始 1229 项已验 699（原签收 453）、待集成 228、待盘中 8、待开发 230、外阻 64。累计读取 62/68，严格符合 242/297。新验 8 项 POST 字段单独按原编号核对。未重跑全系统首次启动，前次基线仍为 56/68 和 213/297。发布兼容检查 37 项通过。

如需回退，统一恢复 f0c20550 的前后端与 SW 缓存版本。保留已生效的设备撤权、账户、行情和档案，禁止复制临时凭证或覆盖正式数据。未合并或部署生产。

## 2026-12-20 北京时间 · #1149 研究供数、风控账本与原页面联调

基线 0ff8b5f4。沿用 #1148 已选差量。复用原始接收时点的一小时财报页缓存，自动研究按同日同股同批未复权价格核对财报、现金流与基准。002077、688049 各 120 根日线，36 规则分别仍有 22 条输入不足。当前可知时点不能当作历史首次可知时间。未替换主力资金口径。

原回测页显示样本内外、四策略交集及逐日名册缺口，240 个证券日无可比配对。雷达在 1440 编辑端和 390 查看端读取 12 月 18 日 5577 只行情，历史空档不借用当前进度。助手按版本分页，核对授权撤销、冲突及损坏历史。模拟账户在临时实例完成原账本读取、零行审计、配置、风险预检、导入和回读。50 条收盘行业摘录为本地衍生证据，未接券商，未证明真实结算、推送送达或现场信号。

依据 docs/validation/fayo-1149-{supply,authority,assistant-boundary,radar-native,strategy-scope}.json 及原 HTTP 专项验证更新候选账本。scripts/track-1149.py 按原执行模块列出剩余编号。原 1229 项依次为已验 675（含原签收 453）、待集成 234、待盘中 8、待开发 248、外阻 64。累计路径读取 60/68，字段严格符合 242/297。前次正常首次启动基线仍为 56/68、213/297，未重跑全套。仅候选分支，未合并或生产部署。

回退时同步恢复 0ff8b5f4 的服务端、前端及 SW 版本。保留现有账户、原始行情、研究档案和证据文件，禁止以临时验证账本覆盖。

## 2026-12-20 北京时间 · #1149 集成 #1148 业务差量和空账户初始化

基线 e2921e4f。#1148 固定于 561e4121，未合并分支。141 路径逐项处置见 docs/validation/fayo-1149-1148-comparison.json。61 项沿用所选模块差量，9 项适配双方实现，2 项已有等价实现或用例，67 份历史材料保留原引用，2 份交接按当前实现更新。不替换原始 1229 项台账。

行情与研究保留 #1149 的历史日线、批次查询、已验证股本与持仓证据。另行标注交易所快照换手，不借用日线或即时信号。复用 #1148 的分时、报价身份校验、新闻时钟、MACD、监控容量与回测回执。收盘日线使用 prefer=reported 与 day，其他日月年线使用 end。原个股抽屉当日标记与历史批次对齐，异日不带该批次。

编辑权限沿用现有设备与角色，压缩和异步回包重验会话，拒绝混用身份、重复查询及过期模拟账户版本。模拟执行无冻结计划只读原日报，不生成分数。研究档案无记录返回明确空状态，归档损坏或原始回执不匹配仍拒绝。申报簿区分空仓、等待估值、缺价和已估值，缺价不合计盈亏。保留旧备份格式，增加只读完整性验证，拒绝不规范编码。不变更生产身份、密钥、网关和发布步骤。

集中验证覆盖引入模块、拒绝路径、归档及编辑设备撤销、正常启动 1440 与 390 两种浏览器宽度、录入与刷新回读。修复日线查询参数和休市日期冲突后复测受影响路径。发布兼容性检查 37 项通过。原始回执见 fayo-1149-integrated.json、fayo-1149-workspace.json。临时空编辑账号 40 卡读取 56/68、实值 213/297，跨场景累计 59/68、242/297。首次未通过包含财报源限流、无当日竞价档案、无异动快照及模型未配置。量价研究候选不作生产命中。五类依次 663、238、8、256、64，正式签收仍 453。未执行全量回归或真机盘中验收。

回退须同步还原 e2921e4f 的服务端、前端、缓存版本和备份脚本，保留账户、原研究档案、回测凭据及历史备份。回退前如使用新增只读备份验证入口，回退后需保留对应版本工具。无数据库迁移，未部署生产。

## 2026-12-20 北京时间 · #1149 正常启动及收盘个股联动

基线 0df558b2。正常启动时复核板块和市场宽度版本，源变动后重试。收盘查询仅补入同批且历史校验通过的证券，实时优先，沿用原权限与接口。K 线、分析、策略校验同一报价凭证，切页关闭旧抽屉。两融缺报时仅展示有明确日期的沪深配对值。回退需同步还原前后端与 public/sw.js，无数据库迁移，未部署。

临时编辑账号正常初始化，桌面命中池和移动评分池分别核对 688049、002077，自选回读及异动页联动、临时持仓刷新通过。12 月 18 日观测 5577，只读日线可查 5538，预筛评分 510，命中 215。两个样本各有 21 条规则输入不足。12 月 17 日两融配对不作 18 日数据。盘中八项待验。

docs/validation/fayo-1149-candidate-cards.json 记录空白账号首次打开 40 卡，接口 49/68，字段 202/297。缺口包括档案请求 422、个人记录缺失、实时条件和上游回包。跨场景累计 57/68、239/297，禁止代替首次结果。原 1229 项依次为开发验证 661（正式签收仍 453）、待集成 239、待盘中 8、待开发 257、外阻 64。本批 FLOW04、FLOW05、FN021 证据见 fayo-1149-integrated.json。定向测试 40 项通过，发布兼容检查通过。

#1148 固定在 561e4121，已复用 K 线跨页均线计算。fayo-1149-1148-comparison.json 按共同祖先记录文件差异，仍需核对双方分歧，未合并，不能据此认定功能完全等价。

## 2026-12-20 北京时间 · #1149 C03、C20 收盘分页

基线 c567eeb2。量化发现、全部命中、策略仪表盘沿用原 GET 及只读权限，收盘区只在同日批次出现，切换批次移除旧结果，同批刷新保留翻页与展开位置。实时筛选、正式决策和计分规则不变。静态缓存版本已同步，回退请连同 public/sw.js 一并回退，无迁移，未部署。

V6_BO/scripts/check-close-workbench.py --paging 在只读 375 触控和编辑 1440 鼠标两个浏览器视口实测三个原入口。12 月 18 日两池各 215 只顺序一致，510 只预筛评分独立排序，断线重试均回到第 51 只，无重复。证据见 docs/validation/fayo-1149-paging.json。跨批次游标拒绝通过。FN003、009、018 仅更新原入口业务开发进度，未认证全市场及实盘。接口 57/68，字段 239/297。原 1229 项开发验证 658（含正式 453）、待集成 242、待盘中 8、仍需开发 257、外部阻断 64。

## 2026-12-20 北京时间 · #1149 C31 历史研究缓存

基线 7c7ebd48。编辑身份的内存和磁盘五个 POST 共用禁缓存和错误方法拒绝，历史库在原入口核对指定范围、显示日线证据、筛选过程及逐股存档摘要。既有磁盘格式、交易权限与主策略不变。前后端配套回退本批提交，无数据迁移，未部署。

V6_BO/scripts/check-close-workbench.py --cache-chain 从原 #/lab/backtest 页面读取腾讯 000586、002045 前复权各 120 根日线，验证只读、匿名、无效代码、方法、断线恢复、落盘摘要、日期序列及内存和磁盘两套结果。93 期研究账本无平仓，胜率为空。回源时间无法证明逐日首次可知时间，FN105 至 FN109 保留缺口。见 docs/validation/fayo-1149-cache-chain.json。缓存、权限、HTTP 专项与发布兼容 37 项通过。RT061、062、068、069、070 转入开发验证，不增加 GET 计数。接口 57/68，字段 239/297。原 1229 项中开发验证 655（含正式 453）、待集成 245、待盘中 8、仍需开发 257、外部阻断 64。

## 2026-12-20 北京时间 · #1149 四卡历史指数与雷达

基线 8925dd21。沿用 /api/reference-indexes 的原双角色 GET 和腾讯回执，不新增外联、持久化或交易权限。有本地收盘扫描时，进程只给同日 reviewDashboard 追加完整四指数历史行，保留过期标记和接收时点。冷启动须先读取指数，未齐时不补值。原行情、策略及实时校验保持独立。回退本批提交并重启可清除内存记录，无迁移。本次未部署。

V6_BO/scripts/check-close-workbench.py --indices 实测 12 月 18 日同一批次 C01、C02、C17、C38，编辑和只读在指数雷达核对原值、失败清空与重试。证据见 docs/validation/fayo-1149-indices.json。指数专项 11 项和兼容性 37 项通过。FD138、FN010 转开发验证，接口 57/68，字段 239/297。原 1229 项中开发验证 650（含正式 453）、待集成 250、待盘中 8、仍需开发 257、外部阻断 64。

## 2026-12-20 北京时间 · #1149 C24 原始研究档案与导出

基线 cee6f4b3。沿用编辑身份、授权复核及私有工作区。GET /api/research/workspace 增加 view=archive 和 symbol 的单股回执，取自原工作区同一封存版本，拒绝空档、身份、日线和时点不符。C24 显示来源、原始摘要、价格、版本与未获准入或缺少归因状态。完整工作区与下载仍用原入口，分页和选版保持读取时点，导出前核对版本、权限和分页。无迁移，回退服务与页面时保留原工作区，签名、停写、备份和恢复流程不变。

V6_BO/scripts/check-close-workbench.py --archive 用 600519 和 002077 腾讯未复权各 120 根日线，核对匿名及只读拒绝、编辑写入、幂等、两页读回、未来版本拒绝、原页面导出及文件内容。工作区 HTTP 重启与零外发、档案拒绝专项、兼容性 37 项通过。见 docs/validation/fayo-1149-workspace.json。FN076、RT089 转开发验证，C24 整卡未签。原 1229 项中开发验证 648（原签收 453），待集成 251，待交易时段 8，仍需开发 258，外部阻断 64。读取 57/68，余 11，实值 235/297，余 62。未合并、部署或新增费用。

## 2026-12-20 北京时间 · #1149 只读权限、C38 接收设置与盘中准备

基线 6e52db35。23 条原只读接口共用 GET 方法、禁止缓存和身份参数去重校验，非法方法返回 405，重复查询标识返回 400。三角色隔离实测并核对异常后重读。RT057 未配置、RT047 无冻结、RT101/104 原实时输入不足时只核对降级和收盘证据，未计入实时业务。C38 两角色 390/1440 原页面保存与独立读回，拒绝无内容写入、重复日期、过期版本、越界和匿名。仅写临时实例，未发送提醒。权限与存储结构不变，沿用原签名、备份停写和恢复流程。服务和页面连同缓存版本一起回退，保留原接收偏好。未合并、部署或增加费用。

V6_BO/scripts/check-close-workbench.py 的 --read-roles、--receiver 对应 docs/validation/fayo-1149-{read-roles,receiver}.json。接收专项 8 项、兼容性 37 项通过。新增开发验证 28（原待集成 27），合计 646（原签收 453 不变）。待集成 252，待交易时段 8，仍需开发 259，外部阻断 64。读取 56/68 余 12，实值字段 235/297 余 62。

V6_BO 下 python scripts/verify-1149-intraday.py 新输出路径 默认只预演，已核空白实例启动、登录、状态、诊断与快速锁仓入口，未计实测。--live 仅连续竞价启用本地独立实例，默认采样 1350 秒。脚本不导入账户或冻结行情，各批按名册、发布版本与原始时点留证。FN029 仅对临时申报簿操作。输出需逐项复核，不能用有样本替代达标。12 月 21 日上午已安排一次实测。

## 2026-12-20 北京时间 · #1149 配置保存与跨页面读回

基线 a2a348db。仅更新核验脚本、脱敏回执和开发状态。V6_BO/scripts/check-close-workbench.py --preferences 在临时实例从自动化偏好、邮件路由和助理订阅页面各保存一次，配置版本依次 1、2、3。原页面重载，五个 POST 回包字段与 GET 对账。匿名、只读、越界与过期版本均未改写。使用不可投递的临时邮箱配置，未发送消息，不计通道送达。无服务代码、权限、签名或存储格式变更，回退本批脚本和台账即可。未合并、部署或新增费用。

FN062、RT009、FD264 至 FD268 共七项转入开发验证。原 1229 项中开发验证 618（正式签收 453 不变），待集成 279，待交易时段 8，仍需开发 260，外部阻断 64。读取 56/68，剩 12，严格字段 235/297，剩 62。POST 核验未重复计入读取。见 docs/validation/fayo-1149-preferences.json。

## 2026-12-20 北京时间 · #1149 C15 设备计时与清理

基线 f8f6a37b。授权列表新增 idleAsOf，剩余与临期统计使用同一服务端时点。仅只读授权按连续小时复算。无只读设备或原始计时缺失时保持缺失，编辑设备不产生假期限。仍需编辑权限，不改变原清理动作、存储格式或登录流程。前后端同步回退，保留访问档案，沿用原签名、备份、停写和恢复流程。

临时实例运行 V6_BO/scripts/check-close-workbench.py --devices，两个浏览器上下文分别注册，实际显示 24 小时。匿名、只读和无效动作拒绝。两次原页面清理各返回 0，回读保留两台活跃设备。过期、重复及落盘失败回滚另用受控单元用例核验。未触碰用户授权设备。兼容性 37 项通过。见 docs/validation/fayo-1149-devices.json 及开发台账。读取 56/68，余 12。实值字段 235/297，余 62。原编号 1229 中开发验证 611（含原签收 453），待集成 279，待交易时段 8，仍需开发 267，外部阻断 64。未合并、部署或新增费用。

## 2026-12-20 北京时间 · #1149 收盘证据、评分与战法采集

基线 2c55768c。原始 1229 项、正式签收 453 项不变。原有 147 项候选保留，FN090、RT088 增加页面与权限实证。开发验证 602，待集成 280，待交易时段 8，仍需开发 275，外部阻断 64。68 条读取已通过 55，剩 13。297 个字段严格符合 230，剩 67。POST 验证单列。核对入口为 V6_BO/scripts/track-1149.py 和 docs/validation/fayo-1149-{close-context,observe,development}.json。

12 月 18 日名册 5582，观察 5577，策略范围排除 2606，2970 可评，215 命中，预筛 510 全有独立分数。新浪同日收盘后快照按原名册、量价额及流通市值核对 21 处换手分歧，保留原值与依据。301661 两源仅 9 日，未补齐 21 日，不认定全市场完整。东方财富日资金请求 HTTP 503，未用新浪不同口径抵补。688049、002077 接入腾讯上证指数和东方财富三季报、现金流量表，各判定 15 条，缺 21。另一次实验台采集早于现金流接入，100 个判据独立核对 44 可判、56 缺失或超时。未作盘中认证。

沿用原登录、编辑权限与私有目录。已有收盘目录可用 node scripts/prepare-scan-history.js --index 目录 日期，--context 目录 日期 代码 financial 后按需采集 cash 或 flow。--turnover 名册目录 日期 收盘目录 代码列表 仅针对争议。目录权限 0700，原回执 0600，未入库。旧档无新证据保持未知，无数据库迁移。回退须同时回退服务与页面，保留私有档案，沿用原停写、备份、恢复与签名流程。兼容性专项 37 项通过。未合并、部署或增加费用。

## 2026-12-20 北京时间 · #1149 手工申报、变更流水与恢复

基线 4c1eb2f8。C08、C09 继续走原编辑授权与申报接口。持仓与流水按原格式私有写入，拒绝损坏流水、无效股数和无法备份的删除，流水写入失败尝试回滚。快照采用毫秒和随机后缀避免覆盖，兼容旧名，页面按原字段显示时间、动作、股票、数量与快照摘要。无数据库迁移。沿用原签名、停写、备份和恢复流程，回退时一起回退页面和服务，保留 holdings.json、.holdings_ops.json 与 .holdings_bak。两文件先后写入，异常断电时需核对两者。未合并、部署或新增费用。

临时实例用 12 月 18 日三股报价验证 390 宽申报编辑、静音、锁定、取消、批删和恢复，1440 宽资金、阈值及清空保留设置，匿名与只读拒绝，损坏及修复后的回读。未修改用户账户。V6_BO/scripts/check-close-workbench.py 的 --book、--book-risk 对应 docs/validation/fayo-1149-book*.json。持仓持久化与开关专项 10 项通过。FN029 已有持仓锁定通过，新增锁仓待交易时间。临时股数不作真实持仓证据。

接口 55/68 余 13，卡片实值 230/297 余 67。原任务 1229 互斥分布为已验证 600（含原签 453）、待集成 280、待交易时段 8、仍需开发 277、外部阻断 64。正式签收不变。

## 2026-12-20 北京时间 · #1149 采集与复访队列

基线 580bf7b1。FN080、RT085 绑定实验室数据来源页和原 GET 的 view=workload。保留原详情，计数限定本实例，运行中或档案损坏拒绝出具空闲快照。原触发来源未认证。使用临时副本验证真实复访待办 4、到期 0，采集队列空，监控未启动。核对匿名、只读、POST 拒绝，损坏副本返回 503，恢复后重读且原记录字节一致。执行 V6_BO/scripts/check-close-workbench.py --workload，回执 docs/validation/fayo-1149-workload.json。服务端兼容测试 37 项通过。

接口 55/68 余 13，卡片实值 230/297 余 67。原 1229 项中已验证 588（含原签 453）、待集成 281、待交易时段 7、仍需开发 289、外部 64。原访问控制、签名、停写、备份、恢复和回退流程不变，页面与服务一起回退至基线，无数据迁移。未合并、部署或新增费用。

## 2026-12-20 北京时间 · #1149 收盘扫描、评分与个股复核

基线 180cc016。沿用原授权、签名、停写、备份和恢复步骤。只在临时实例验证，不合并、不部署、不新增费用。无数据库迁移。服务端和页面一起回退到基线，私有观察链及采集文件保留，旧版不读取新增的新浪收盘证据。未带批次的原调用兼容，带批次时拒绝错配。历史结果禁止交易、推送或充当实时验证。

12 月 18 日名册 5582，观察 5577，前日换手可比 5576。政策过滤 2606，异常 22，参与扫描 2949，命中 214，独立评分 507。完整性未通过。C03、C20 分页至 C06 的两只样本各核 120 根未复权日线、14 项和 36 条规则，分别仍有 25 条输入不足。C15 临时角色验证不替代真实设备身份。原始响应仅存私有目录。核验入口为 V6_BO/scripts/check-close-workbench.py 的 --links、--financial、--access-ui、--business 及 scripts/track-1149.py（在 V6_BO 下执行）。回执见 docs/validation/fayo-1149-{links,financial,access,business,development}.json。

原 1229 项互斥分布为开发验证 586（含原签 453）、待集成 282、待交易时段 7、需开发 290、外部 64。接口通过 54/68，剩 14。卡片实值 230/297，剩 67，含 FD031 契约限定的空值。未改变正式签收数。

## 2026-12-20 北京时间 · #1149 历史扫描回执与角色验证

基线 02f6c150。保留原入口、角色和生产配置，未合并、部署或新增费用。沿用签名、停写、备份、恢复和回退流程，回退本批代码无需改档案。两端同步回退，缺少 kind 的旧扫描回包不计新版分页证据。

V6_BO/scripts/check-close-workbench.py --pools 在一次性实例核对编辑配置、只读申请和授权、拒绝与重复处理、私密字段隔离及两种宽度的扫描分页。按原编号回写 docs/validation/fayo-1149-development.json 和 fayo-1149-market-close.json。接口 54/68、字段 228/297。开发验证 574（含原签 453）、待集成 286、待盘中 7、需开发 298、外部 64。只读设备验证使用临时账户，不作为真实绑定身份。收盘复算已核 2944 股，27 股冲突，214 股命中，504 股独立评分，换手排名采集尚在进行，完整性仍为 false。

## 2026-12-20 北京时间 · #1149 收盘日线、自选与原编号进度

基线 99a2703f。同分支增量，未合并、发布、付费或更改生产授权。沿用原签名、鉴权、停写、备份、恢复和回退流程。回退本批代码即可，沿用原自选和模板格式，保留私有日线及历史快照。

日线按同日、同代码与归档摘要复核，原 GET 增加可选 prefer=reported 和 day。只读历史不作当日依据。自选名称可取核验后的收盘候选，价格条件复用原四字段语义。V6_BO/scripts/check-close-workbench.py 的 --delta 和 --business 分别核验回包及临时编辑实例写读，不触碰正式账户。兼容回归 37/37。

在 V6_BO 运行 python scripts/track-1149.py 核对 docs/validation/fayo-1149-development.json，按原编号关联 read-delta 和 business 两份增量凭证。54/68 回包、218/297 字段符合。1229 项逐号互斥，开发验证 562（含原签 453），待集成 287、待交易时段 7、需开发 309、外部阻断 64。候选进度不修改 #168，已签项发现问题仍在 checks 中保留。

## 2026-12-20 北京时间 · #1149 收盘扫描、评分与跨源核验

基线 19dd56aa。沿用原分支、发布入口、鉴权、签名、停写、备份、恢复及回退机制。未改生产配置。原始收盘档案独立于实时策略状态。候选分取自 scoreStock，六条件命中分与其分开，未提供的主力净占比不补分。仅在休市日且两个日历口径一致时允许原执行日报调度器于 15 时 15 分前复查已收盘日期，保留原账本只读、主实例、中心开关和持久限频门禁。

在 V6_BO 下使用原 V6_LOCAL_BREADTH_DIR 的日期档案。运行 `node scripts/prepare-scan-history.js <行情目录> <交易日> <私有日线目录> ths all` 可续取原始日线。V6_CLOSE_HISTORY_DIR 指向当日私有目录，多目录按平台路径分隔符分开，先命中的档案冲突时不静默换源。收盘后台按名册和原日线运行，接口按 scope=close 及 day 显式读取，批次变化后旧游标失效。原盘中路由与冻结包单独保留。用 `node scripts/prepare-margin-day.js <行情目录> <交易日> --pair` 归档同日跨所披露。已核对 12 月 17 日沪深合计 22,255.03 亿元，深市为东财转报。12 月 18 日沪市单列，缺深市同日数据。V6_BACKGROUND_EVIDENCE_DIR 指向原深交所 ETF 月报档案，本批使用 2025 年 3、4 月原表，未推断净申赎。

验证使用 scripts/check-close-workbench.py，V6_REVIEW_POOL_FILE 可指定原收盘复盘 GET 的完整本地回执。仅临时核验服务使用该变量。原两池 50 只封板及 17 只炸板与独立收盘行情逐股核对。测试设备带隔离标记，不能作为真实设备证据。发布兼容检查 37/37 通过。回退时移除本批可选历史配置并逆向应用本批差量，保留行情、账本、日报及研究归档。未合并、未上线。

## 2026-12-20 北京时间 · #1149 量化扫描和独立查询 · 基线 3f6c4db5

本次不改变发布、授权签发和部署配置。决策复盘可选 view=central，个股日线可选 view=bars。沿用编辑授权和原读取路径。V6_LOCAL_BREADTH_DIR 可放入由 V6_BO/scripts/prepare-margin-day.js 生成的 margin-YYYY-MM-DD.json，命令参数为已有私有目录和日期。仅当休市且原数据无两融时读入，不替代正式行情。

V6_MARKET_SCORES_FILE 可选指向非公开目录内权限为 0600 的本地 JSON，最多 8192 字节。只在盘中读取。外层包含 ok=true、canTrade=false、canNotify=false、scoreDate、独立来源 scoreSource、当批 snapshotVersion 与 scores。scores 包含和 stocksAt 相同的 asOf、真实 receivedAt，以及 0 至 100 的 indexTrendScore、marketVolumeScore、sentimentScore、volatilityScore、riskScore。广度由同批有资格的报价计算。若设置文件后输入缺失、身份不匹配或过期，综合评分停用。未设置时沿用原服务字段。未在生产配置任何变量。

回退时逆向应用本批差量，保留原始收盘数据、账户、冻结和行情档案。基线分支及原发布入口不变。

## 2026-12-20 北京时间 · #168 / #1149 工作台、交易日及账务复核

基线 4eb5e41b，分支 feat/muse-frontend-wiring-20261218。继续原 #168 台账，复验记录见 [逐卡证据](docs/validation/fayo-1149-browser-review.md) 与 [十四条件和 36 策略](docs/validation/fayo-1149-close-comparisons.md)。未合并、未安装生产、未发消息、未产生实盘指令。原 307 项待核、453/1229 正式签收不因本次回归自动调整。

原发布目标、前后端版本、签名、部署主体、网关、备份和服务重启机制保持原设置。无生产连接、上线或版本读回。原服务增加按当前请求核实的 authenticated 标志与私有缓存限制，不改变登录签发。两个对账读取入口要求原生编辑令牌。新主实例在首次启动时保存助手历史覆盖起点，副本及已有异常记录保持拒绝。读操作不补写丢失历史。模拟盘按同一账户版本和现金凭据回读，暂停跟踪仍可核账。

工作台继续使用 /nova/index.html，原服务可打开 /nova/muse-live.html。单文件构建不跳转到不存在的相邻页面。正式服务可选读取私有收盘归档，本轮仅在本地核验进程配置。环境变量 V6_REVIEW_QUOTES_FILE 指向权限 0600 的 quotes.json，V6_LOCAL_BREADTH_DIR 指向按交易日存档的广度目录。默认不启用，撤去两项配置即可停用。个股只接受前一交易日的延迟记录，交易时段拒绝，不替换实时记录，不进入自动执行或消息推送。启动参数、验证范围与未取得项见上方复验记录。未改基础权限与发布规则，不扩大主机权限。已复测鉴权拒绝、编辑成功、账本重启、回滚和发布兼容性。回退时在该分支逆向应用本次变更并重跑发布兼容性检查；保留服务器数据、历史覆盖点与账本，禁止删除原始记录或用测试目录覆盖现场。

2026-12-19 北京时间 · #168 · FD134 和逐路证据校验

接 bdd59ad 后保留 087b54d 的 batch94 全部变化。本次仅候选读取模块和离线测试，按原角色和路由隔离显式模拟与拒绝标志。修正 marketClock.day 假回包被计有值和归档来源与回包矛盾的风险。未改变发布、正式入口、登录、写请求、生产数据或 UI 设计。回退本次 3 个 mjs 模块和配套测试即可，保留前一批及并行开发。兼容性 37/37，7 个文件 48 项通过，真实历史 B 的 review 对象与首批一致。未新增正式签收。

2026-12-18 北京时间 · #168 盘后 · 搜索读项与分工

从 2de8601 继续。原 #1147 仅前进一笔到 24472e6，66 笔逐 SHA 校验通过。#1148 采用同一分页规则，保留逐提交、完整性、权限及发布检查。只取消同一 PR 被新版本取代的常规验证，不取消主线、手动、独立重跑或逐 SHA 核验。草稿仅预检，待合并及发布仍走原门禁。83c5a4c 的 17060 项仅为历史基线。

C05 搜索及 C06 原报价分列来源与接收时点，C06/C38 复用角色隔离的重点批原字段，不保存实时附加字段，不把本地涨幅当成原生事件。主线和次日计划不再给未核时点资金计分。六位振幅修正，日线保留原报及相邻定稿复算。没有变更交易策略阈值、用户账户、生产入口或部署流程。关联模块、发布兼容和工作流语法核验通过。原台账 search-20261218.json 记录实际双身份、双宽实操。仅签 FN012、FD033–037。实际手机、自然盘中、真实异动及可授权资金来源仍待验。

回退时仅停止新版隔离实例，保留其日志和证据，另目录恢复 2de8601 运行文件，原数据保持隔离。未变更持久化协议和正式入口。无生产部署或真实外发。

2026-12-19 北京时间 · #168 · #1149 独立候选回包和卡片证据

从 20e76e24 续接 C03、FD173、FD024、FD025、FD138。记录见 [隔离验证和回退](docs/validation/fayo-168-20261217/card-evidence-20261219.md)。候选脚本绑定已取日线与证券、核对六条件分页和指数时钟、完善词典与隔离计时器。静态门禁两项仍失败，阻塞合并。保留原发布能力，不切生产，无实发或新增签收。逆向撤销本候选提交即可回到 20e76e24，保留所有外部及业务数据。

2026-12-18 北京时间 · #168 MD02/21/23、C02、C06 · 深交所流通股本与交易所成员核对

基线 807b111，沿用 exchange-roster.py 已有联网收集和离线原件核验。新增可选 A 股流通股本列，跟随原 SZSE 工作簿、元数据日期、请求和成员摘要校验，旧 --verify-day 仍只输出成员摘要。仅同日有效成员使用精确整股。原名册结构、公告、时效、策略、权限、风控以及运行入口不变。无新增接口、采集、依赖或磁盘存储。缺列、公式、异常格式、不安全整数或股本倒挂不用于复算。只留在原验证缓存内，未验证的简化名册无此权限。

本日 09:00:30 深交所工作簿配对 15:14:56 腾讯收盘快照。三所原 22 份档案重验成员 5582，收盘报价逐码相符，未漏、未多、未重复。沪主板 1700、深主板 1493、创业板 1412、科创板 617、北交所 360。ST 110、*ST 85、当日上市 1 为交叉分类。比前份新增 1、移出 0，不能由此推断全部历史退市。五条零量与同日停牌公告五码集合相同，零量本身不证明停牌。

深市同日 2905 只，按腾讯成交股数除深交所 A 股流通股本乘 100%，整数运算半入至百分数两位。2594 与原报相符、310 不同、1 零量不可比。按股本与按市值折算均相符 2532，仅股本相符 62，仅市值折算相符 295，均不同 15。000586 仅股本相符，600000 不在深市范围。股本来自开盘前工作簿，成交量仍来自腾讯，供应商分母口径和日内变化未证实。两种比较并列，不替换原值、不混充独立行情，不回填策略或训练。

17:30–17:31 以真实原档在隔离读屏访问 C02 汇总，C06 选日、凭证及跨市场隔离，再展开 C38。只读与编辑各用 390 触控仿真和 1440 桌面。未写账户、未通知、未取新行情。8 个文件 161 项专项回归通过。此前 83c5a4c 原整库并发 3 在 17:32:42 完整退出，17060 通过、0 失败、0 跳过、0 取消，含 172bb49 两个原时限超时项。此结果只对应 83c5a4c。本批如须回退以独立干净检出 807b111 恢复原页面和名册解析，原档格式不变，无需迁移、覆盖或重采。

2026-12-18 北京时间 · #168 C06 / MD22 / MD23 · 浏览器独立核对

基线 83c5a4c。检查发现受损响应可能把区间外金额连同区间内标签送到浏览器。现由页面按已选日线的最低、最高价转分并乘已核股数，另与日线已有实报额及换手比较。发现矛盾仅将对应字段置为待核，保留另一字段证据。未改接口、服务端、入口、发布或交易判断。合成矛盾用例改前失败，改后原页面测试文件 49 项通过。17:20 隔离只读与编辑两种身份、390 触控与 1440 桌面分别使用 12/18 两只真实收盘样本重新核对，换手一项仍有差异。非真机或盘中验收。回退可在独立干净目录检出 83c5a4c，不改运行数据、现场授权或外发状态。

2026-12-18 北京时间 · #168 / #1148 · C06 选日收盘凭证与 C38 读屏核查

沿用 172bb49 的现有整市发布、恢复校验、K 线接口与 Muse 隔离模块。新增只读 closeMeasures。原腾讯日线前复权，原报价不复权，仅在同股同日、前收与开高低收、股手转换后数量全部相符，且原交易日收盘后与 15:10 日线门槛均满足时并列展示。字段保留独立校验结果。估算日线金额不回填，不改变任何行情时钟、策略、学习输入、账户、权限或通知。名册更换或日线缺原回执后不借新批次解释旧日期。

15:14:56 已有收盘快照哈希相符，5,582 个唯一代码均带原时点，按 4,965 条手、617 条股分别核算。成交额在价量区间 5,567，待核 10，零成交 5。换手按成交股数 × 收盘价 ÷ 同日流通市值 × 100% 两位核对，5,423 一致，154 不同，5 不比较。流通市值均为百万元整数倍，假设存在四舍五入可解释差异，不采作一致或独立名册证据。原生涨速、主力净额、净占比三字段本地快照仍各无有效值。

12/18 17:12–17:13 本地隔离，禁止外发，复制既有市场缓存并于退出清理。Node 22 四个模块测试文件 105 项通过。Chromium 390 触控与 1440 桌面，隔离只读和编辑两种身份，按证券搜索 000586、600000 并选 12/18，核日线接收、报价标识及快照版本，用整数分独立复算区间及换手，前者换手差异待核，后者两位一致。两笔成交额落入区间，仅同源检查。切换 12/17 无串值。C38 展开明确原始盘口及板块异动缺回执。没有调用账户或通知接口，手机为浏览器仿真。仅验此范围，不代表真实设备、全量业务、交易时段或生产已验。

未改部署脚本、正式入口或原只读预览。隔离回退时停止受测隔离进程，用独立干净检出 172bb49 回退本次选日显示，数据格式不变，不覆盖数据目录、不回放任务或外发。后续门禁按对应提交单列。

2026-12-18 北京时间 · #168 / #1148 · 重点观察、Radar 与资金依据

从 283589d 续改，原 1890e20 运行包和隔离入口保持不动。监控使用原 220 个位置。无原生涨速的单票提名仍限 90 秒。原批次的有效样本在有空位、同一名册同一交易时段且连续收到更晚原时点时，可跟到第 300 秒。迟到、断档、同刻冲突及发布替换均不得恢复策略资格。60 秒与 300 秒精确涨幅仅观察，不等同 f22、f11 或原始异动。出队与新加入自选不能让冲突原时点复活。

控制组在第 95 秒丢失观察，在同名册发布替换后仍会将旧提名升级。修复后原 tick 在第 300 秒读到同源端点，不进入即时判断或持仓价格。Radar 及监测初筛只采用可回查原始报价和补充回执的 f22。竞价、热点埋伏、补涨、冲板及起涨哨兵复核独立资金时点与口径。保留原加速豁免，不把无法证实的资金写入文案。对板块条件及哨兵排队放行再次检查。旧的合成正控改为显式提供来源、未复权标记和所需时钟，原断言保留。合成回归不计入行情验收。

63 个文件联合验证 812 项通过，后续补充同名册发布替换与冲突回流复核。正式全量及远端 CI 结果按对应提交另记。免费样本没有可证明来源时间的主力资金净额和占比，盘口及板块原始事件未接通。缺时点时不判普通资金门槛命中。没有重发或触碰账户。回退仅限隔离开发工作树，可在原 283589d 新建独立检出对照，不回写运行数据或重发队列。未改变生产入口、权限、阈值或部署配置。

2026-12-18 北京时间 · #168 / #1148 · 隔离历史样本实查及启动回归

1890e20 在 16:23:17 至 16:23:19 由隔离操作员触发研究请求，共 1806 毫秒。AShareAPI 双证券 000586、600000 各三日，C06 在 390 触控模拟及 1440 桌面分别查阅 12 月 16–18 日并切回 15 日。六条日线原来均缺换手率。现有五条候选单方实报、一条与东财两位一致。成交量单位六条与文档不符。000586 在 17 日的原实报成交额标待核对。汇集上游的独立性未证，不计正式来源或实时补齐。程序、用户入口及运行包以 1890e20 为准，1721 文件与对应 Git 一致。退出后不自动重取。

4543186 全量回归 17027 通过、1 失败、1 跳过。启动超时后立即假定子进程已监听的测试在独立延迟环境重现失败。只修复 tests/windows-local-host.test.js 的测试时序，保留启动期限 250 毫秒和原有断言，先确认同 PID 已监听，再核故障仍在、首次恢复读数及 PID 记录未换。延迟验证修复前失败，修复后通过。没有更换启动器、超时值、认证、生产参数或程序逻辑。原门禁不变。回退测试文件可还原 1890e20，已交付程序和数据无需变更。新全量结果按实际运行单独登记，未变更生产，未签收现场项目。

2026-12-18 北京时间 · #168 / #1148 · MD01、02、18、21、22、23、26、33 及 C06

从 4543186 续改。按 AShareAPI 免费匿名历史接口和自有研究条款验证。单证券 quote 收到 30 日但无证券身份，弃用。12 月 18 日 16:18:06 的双证券 kline 近三日共六行，逐行有交易所和代码，前复权开高低收 24 个数值与本地已绑定腾讯记录一致。六条成交量与腾讯手数相符，和文档标股相冲突。000586 在 12 月 17 日的换手率与东财归档在两位小数一致，成交额数值不同，不能替代或平均。聚合上游不认作独立校验。无原生涨速、资金、事件或原始时分秒。覆盖期只有上述两个沪深样本，未证北交所、长期供应及分发权。

隔离研究进程显式调用 em.stageDailyReview，按现有治理器最多取一组两个公开样本，未启用启动、定时或页面拉取。不读取账户、自选、候选或设备标识。退出进程即丢弃。匿名限制保守按每分钟最多两次且不提额。公开用途说明见 https://ashareapi.com/terms/ 和 https://ashareapi.com/docs/endpoints/kline/ 。沿用 /api/kline-marks，C06 仅按原日原证券显示复核结果。成交量不替换，金额冲突保留原实报并提示，候选换手率只供历史核对。不授权正式行情、排名、训练、交易、推送或写库。

工程验证涉及原时点、单位、身份、冲突、页面日期绑定和限频拒绝。4543186 的运行包已独立核对，空目录恢复四份隔离市场文件并重启回读成功。原版 7094617 在前述 6 处之外另有启动探测失败，单独复验通过。各批独立核验，不把前版结果计到本批。未更改认证、签名、部署流程、入口、生产权限、策略或风控。回退时停止隔离实例，回到 4543186 的程序和页面，不加载历史样本。保留原数据及权限，文件哈希与服务身份按原流程复查。现场门禁保留。

2026-12-18 北京时间 · #168 / #1148 · MD12、18、22、23、26、29、33 及 C01–C40

从 7094617 续改。移除重建候选池时用扫描当日流通股数覆盖整段历史换手率的写入。C06 沿用 /api/kline-marks，只展示可绑定同证券、同交易日、相同收盘值的原涨停批次补充。成交额为东财归档实报，未独立复核。换手率用原日成交股数、原日收盘及流通市值复核。不改变日线、回测、策略、训练或推送。动量页仅有原占比时不得反推金额，已核实的占比与补充批次冲突须隔离，真实零值也参与核对。原价格、资金时钟分开，维持基础 10 分钟、重点 5–10 秒、即时 15 秒。

7094617 远端检查 12 通过、10 跳过。隔离只读双宽均逐张打开 40 卡，24 卡按只读权限受限。原全量回归中未引入真实依赖的候选池测试环境与缺源时点的动量样本暴露 6 处失败，保留断言，按实际服务依赖与供应商时间补齐后跑关联测试。新增只报零占比与非零补充冲突的回归，修复前误入选，修复后已拒绝。隔离编辑身份在 390 触控模拟与 1440 桌面核对 000586 的 97 根日线、4 条均线、14 条条件及 12 月 17 日补充字段，切至 16 日无跨日残留。另核 24 个受限入口。无实机、实发或新增盘中验收。原始资金时点和原生涨速尚缺。

未改发布入口、认证、调度、持久化格式或风控阈值。此批可按原流程恢复 7094617 同版程序及页面，保留原权限、数据、证据和通知流水，核对哈希及服务身份。恢复前需确认所选旧版本符合原发布要求，禁止把历史推算用于验收。未合并、未部署生产。

2026-12-18 北京时间 · #168 / #1148 · MD05、11、12、16、26、29 与 C03、C06、C12

从 82f118f 续改。大单扫描沿用候选池同股同刻资金核验，补采回执继续留作诊断。原始金额与占比没有独立资金时点时不参与订单规模筛选。主动买卖估算和量价筛选单列。动量不再于盘后直接采信未核资金或无依据涨速。45 秒缓存和排队发送各核原时钟。重点股收件历史与当前连续竞价时段分列，被隔离的持仓冲突按代码去重。C03 复用 /api/state 与 C06 展开依据，C12 复用 /api/diag。原策略、阈值、费用和生产入口不变。

隔离工程测试已核对 10 分钟基础边界、15 秒原时点、5–10 秒收件与源时间推进、异步过期和未发送预留释放。未取得新的盘中原生涨速、主力净额及占比。未覆盖实机或发送。先前 82f118f 双宽隔离流程与归档证据保留。新版本仅更新隔离程序，验收须分开记录。回退时一并恢复上一版本程序和页面，保留原数据、权限、通知去重与调度文件，核对文件哈希及服务身份。正式发布仍由所有者决定。

2026-12-18 北京时间 · #168 / #1148 · 精选池资金排名与趋势证据

续用 5079173 的行情核对逻辑。冲突剔除后从原名册重排资金前 200，保留换手和涨跌幅独立路径。递补股票缺历史仍记未评分，未另请求市场。小阳线扫描同步使用基础资金判定。趋势展开与个股详情核同一证据，按单量估算与同花顺外内盘估算独立展示，不互填金额。复用原数据源核查表，含原 126 项，无新权限。没有调整策略参数、风控或正式入口。

5079173 隔离解包 1721 项文件一致，受限 PATH 缺 flock 时拒绝启动，恢复系统文件锁依赖后重启。只读 390 和 1440 宽度各 13 次操作，12/17 涨停归档 48 条，000586 截至 12/18 的日线 97 根，月 6 根，年 1 根。四条均线复算一致。十四条件 6 项可判定、8 项缺依据。内存腾讯可选字段未从历史复活。无当日趋势实样，未签该分支现场展示。隔离回退恢复此前完整程序和静态目录，保留数据与去重凭据，复查锁、哈希和身份。生产仍需原门禁及用户操作。

2026-12-18 北京时间 · #168 / #1148 · MD11、12、16、18、26、29 · 精选与趋势资金核对

基线 8280656，隔离预览和原有发布能力不变。14:54 的 88dea94 盘中样本仅核对基础报价。15:14:57 的 8280656 盘后同包观测，腾讯量比候选 5582 个数值含 6 个零，只有 4 只具备相邻五个交易日及可比单位，独立复算至两位小数一致。批次 b402cfe32083a731ebf61d32fd7b1b39f4284f57b020f9c3d83212b4b95bd937。不能代替原生价格涨速、盘中资金流或接口授权。

查到 push2 补充的未计时资金可能覆盖独立时点的原值，净占比缺失也会在条件记录中变成零。现按名册、原始钟、资金分类、单位、分档和同刻冲突核对。全 A 基础分析保留 10 分钟，动量即时加分、风险和通知仍限原 15 秒。自选与重点股仍按 5–10 秒另验。大单流入仍用原 8% 及价格区间，未合格资金不入排名、评分或趋势，独立量价路径保留。Muse 隔离页分列资金源时点、接收与核对。使用现有脚本修复离线缓存哈希。未改变登录、签名、备份、正式入口、权限或通知。原测试过时、缓存不符与两项超时保留失败记录，对应用例复核通过。未签盘中新版资金与涨速。

回退仅停隔离实例，整体恢复此前核准代码目录及配套静态文件，保留数据、原始时间及去重记录，复核版本、只读权限及快照。生产发布仍须原四项外部实证及用户操作，不以仓库检查代签。

2026-12-18 北京时间 · #168 / #1148 · 分层验收与资金专项

基线 c30da98，dev e59f7a0，原 #1147 13873c3。按用户本次明确授权更新 MD13/16/30，原编号、分母、签收状态不变。全市场每 10 分钟一轮，名册内独立核返回、同轮接收、源时点不超过 10 分钟、同日同段、字段及冲突。单轮耗时和相邻发布间隔另计。重点股 5–10 秒核实际接收和源时点推进。实时信号、通知和风控仍要求逐笔 15 秒，新鲜基础价不直接取得放行权限。旧 15 秒全市场数据仅供历史时差诊断。

原混用处包括全市主源补读、五字段筛选、全市场六形态分批评估、研究排名、动量、卡片和缓存。保留实时异动、原权限和风控，各环节复查原时间。C02/12 发布与读取单独给分母和年龄，脚本仅验证代码。旧 7409dde 隔离端与新判断联合读盘，14:33:24 至 14:43:54 八次原始发布，腾讯每次返回 5582，基础有效依次 5582、5582、5292、5419、5582、5582、5582、5582，未重复请求。两轮 290、163 条的来源声明未通过复核，未证实原因，不追认。名册摘要 e95039dd235398a3cf25a3560478f24a40c3ec8cea30027161ec9e919e6e54ff。旧进程间隔约90秒，不能证明新配置验收，盘中重点股持续达标未知。

原 source-review.csv 更新专项依据。腾讯 ff_sz000858 一次公开读取未匹配预期封装，未接入。通达信官方函数表 https://help.tdx.com.cn/gspt/docs/markdown/redword/functionlist.html 与同花顺 https://data.10jqka.com.cn/funds/ggzjl/ 分别 200、403。通达信公式不等同免授权服务。东财 f22、f10、f11 同股同价同原时点补证可用于基础初筛，保留记录编号且不续时，资金时间不得借用。没有新增合法实测主力资金、原生涨速或异常事件。零新增费用。

c30da98 原全量 16974 通过，2 失败，1 PowerShell 环境跳过。失败为旧测试期待无来源时间的主动盘口价及未确认主力零值。改为分列被拒、原始零和有独立资金时点的合格零，保留原价格止损和通知拒绝对照。定向复核 227 项通过，额外 10 分钟临界及同刻补证组通过，组间不相加。工程验证不能代替自然盘中、真机或发布审批。隔离回退只切回上一核准代码及静态文件的完整目录，保留原数据和权限，核对客户端、服务端与日志版本。未触及正式入口、私有网关、生产部署或真实发送。

2026-12-18 北京时间 · #168 / #1148 · 持仓资金隔离、风险复核与日线交易日

基线 3eea256，dev e59f7a0、#1147 13873c3 原样保留，续办 MD12/18/26/29 和 C03/06/08/09/11。未调整策略及风控阈值、用户权限、发布门禁、正式入口或数据源授权。未发消息。

3eea256 空目录核验 runtime SHA-256 d17f3892104e7e849ef85ccd0dbfacd6097354ec9e5fdc922b25341ff645a639。隔离禁出站，12/17 真实档案，四只股票、只读与编辑隔离身份、390 触控模拟与 1440 鼠标各实操，日线、均线、报价编号一致。000586 同日独立核对 1/2/3/4/9/10/11/13，跨日仅 3/4/9/10/11/13。16 次查看不代表真机或全量签收。3eea256 全量 16963 通过，1 失败，1 PowerShell 环境跳过。失败在收盘复算用例使用连续日历日，现采用 60 个交易日，周末及指定休市日均拒收，日线筛选和复算使用现有交易日函数。

同花顺主动买卖估算与供应商按单量划分的主力净额分列，保留分钟精度，拒绝时间倒退、同刻冲突和买卖量矛盾。持仓复用已收回执，估算不替代股价或主力净额。未复权同笔昨收方可算当日估算盈亏。全市场回落路径保留资金撤回、冲突和来源限制。自动和手动提醒发送前逐项校验有效期，孤立过期项撤销去重，仍成立的独立原条件保留原理由。测试接收器复现四项失效连带抑制，修复后 12 文件定向回归 162/162。真机、实际资金原始时点与回执、生产恢复均无新增签收。

隔离回退须停本次隔离进程，整体切回上个已核准独立目录及配套静态文件，保留对应数据和去重日志，核对前后端版本与账户、历史和通知记录。3eea256 只作代码差异基线，严禁作为生产放行依据。不得向生产复制临时身份或测试数据。

2026-12-18 北京时间 · #168 / #1148 · 重点区间冲突、成交额复核与日线恢复

原分支基线 e2b87da，dev e59f7a0，#1147 保留 13873c3。原编号 MD11/12/14/16/18/26/29/36、C03/06/12/38、FD043–047、RT001/022、EV02。保持原分母与签收状态。仅隔离预览，未更换正式入口、策略阈值、账户、发布控制或发送链路。

e2b87da 的 runtime 包 SHA-256 d27bdc7791529cd20b3284cff523db6a1f859c4381b5c0b12e3ef27d75a2de85。空目录核包后本地禁用出站和后台任务，使用原只读接口和已存真实档案。14:02、14:03 分别操作 390 触控模拟和 1440 鼠标，原涨停池 48 条，000586 前复权 120+1 日、月、年、全屏、日期切换、翻页、返回。首屏日线序列 SHA-256 6ec271df0dbf39b03a24821533e2f450927c2a6d7f48e8f117d57adb8b24ef15。12/17 同日及次日跨日的十四项分别有 8 和 6 项能核，独立 Python 按档案复算第 3、4、9、10、11、13 项及同日第 1、2 项一致。其余项不推断，未确认正式入池。该包全量首轮 16942 通过、9 失败、1 项 PowerShell 环境跳过，禁止作为已签收版本。财务工作进程 4 秒内无响应，原超时原用例单跑 3/3。其余失败涉及抽取缺失的雷达或证券身份函数、旧字段串和资金正例无原始时点。本批补测试上下文，加入资金缺时点拒绝对照，保留原断言。合成三至五板控制只用于工程门禁。

原重点批丢弃孤立迟到包前，在同来源同证据时点核对历史持有端点。纠错只撤证，不沿用旧价，不因同秒异源报价放行。11:30:00.000 末端只允许当秒内完成的区间观察，界面始终标历史。副本拒绝回拉后同票冷却 15 秒，成功后仍为 120 秒。已撤回档案不挡有效档，非交易日日线不得取得整段学习资格。C06 增加 MA 计算时间、口径和只读成交权限回执。

盘中继续只读取原隔离 7409dde 已发布的同日名册快照。在有量样本中发现报送金额按股数折算后落在高低价区间外，无法仅凭已标准化的金额认定单位错误。C12 与 C06 共用原报价的未复权高低价、整股数和报送人民币金额，按分核对。待核金额保留原值，扣出本项合格数，不参与详情成交额倍数。不用收盘价估算补齐，不判定价格冲突。需原始精度和独立同口径证据确认。

本批功能回退限隔离目录恢复前一完整版本及配套静态资源。先停隔离实例，保留当前数据与日志，核对原只读档案、入口及版本。e2b87da 仅作差异定位基线，其回归失败记录不撤销。正式签名、恢复演练、实机与盘中真实接线仍须独立签收。

原 90 秒隔离进程五次同名册输出。每轮东财未取到，腾讯 5582，原速、精确 60/300 秒、主力原时点均未取得。以下依次为发布 15 秒内、到达过期、等待过期、读取 15 秒内和原快照 SHA-256。此处不签收新版调度或重点监控。

- 14:07:53.716，4066、482、1034、3310，e9ef613983f19176391bce30ad0781ea2f8dd87c0b12f3de1ab0273b5cca0094。
- 14:09:24.000，3977、517、1088、3202，bf850e2aae4b6885a5d10c300c8be65320e524f2881f8692ea7d6387fe0c5ae1。
- 14:10:54.224，3543、538、1501、2167，d83b7044e435685cc81d84e0d3c06e5b6c079e556728b0b5ec0eb1a78308f28d。
- 14:12:22.906，4602、396、584、3739，d39bbd3b38d2ee1feb948aacfcc17ca5c60b9bb9858ffcc5ee8a8a13a5fd9742。
- 14:13:52.513，4407、560、615、4370，81b8d28497a212e6e7d8af16c570153b75c32572c578a98ce587abe75508209c。

2026-12-18 北京时间 · #168 / #1148 · 重点报价同刻补齐与跨日个股证据

基线 e6dbefa，dev e59f7a0。#1147 保留 13873c3，未合并。原范围按 MD02/11/12/14/18/19/26/33/36、C03/06/38、EV02、RT001/022、FD019–023/026–029 核对，未另增条件。

同股同刻只对 f22、f10、f11 缺值复用已有原始证据。撤销、口径不同、值不同或身份不合仍隔离。原生涨速、原生五分钟、精确 60 秒和 300 秒端点观察分列。后两项只复用本次连续监控内存，不发请求，不写档，不推进原 5–60 秒低点策略窗口。东财批量及分页请求 f13，显式错市场拒收，深北共享 0，缺 f13 的旧记录未获身份认证。腾讯成交额及市值先换十进制量纲再转数值，保留真实分差。没有新增供应商、付费授权、监控频率或实发许可。盘中重点实收及增量覆盖未验。

副本先查原日线缓存，回拉绑定原代码、前复权口径、时点、定稿、原始证据和磁盘原子写入。历史翻页优先读原档。13:54 和 13:57 隔离运行原只读服务代码，禁用外部采集与任务，分别在 390 触控模拟和 1440 鼠标操作 C03→上日涨停池 48 行→000586→K 线全屏→切换 12/16→月、年、日→更早、更新→返回。原腾讯前复权档 121 根截至 12/17，两页 120+1 根逐笔比对开高低收，月 7 根、年 1 根，首屏行摘要 6ec271df0dbf39b03a24821533e2f450927c2a6d7f48e8f117d57adb8b24ef15。末周期完整性依原字段，根数不证明覆盖整年。此前翻页回源失败后用旧档，修后命中保留档。此前仅报跨日不符，改后对齐同一证券与 12/17 收盘日线、原涨停池，展示十四条输入，6 项有独立证据，8 项未判定。当天报价和市值不用于上日复算，不生成整体结论。样本不能代表全市场、实时入池、真机或生产签收。

受影响测试包括 batch-quote-publication、em-request-budget、fast-stock-moves、muse-brief-scope、phase4-live-fourteen-evidence、kline-session-recovery 和 kline-history-pagination。兼容项按原脚本复核。未改正式入口、权限、账户、策略阈值、15 秒门槛、签名或正式发布流程。未发布也未发真实通知。工程包只含版本跟踪内容。回退应经原停写、备份、签名及回读流程，选择上一已验证整套同版安装，切勿以源包覆盖运行数据。仅撤本批用反向提交恢复 e6dbefa 源树，保持 #1147 历史。

2026-12-18 北京时间 · #168 / #1148 · 逐源核验与字段互补

基线 0d12202，dev e59f7a0，#1147 13873c3 不动。沿用 docs/validation/fayo-168-20261217/source-review.csv，原 126 个 ID 各一行。96 条仅候选、25 条具名适配器已走查、3 条人工导入、2 条授权网关。26 条关联回执或其他资料，其中 nbs、sse-disclosure、szse-disclosure 为同上游其他端点，tushare 为条款。118 条按目录归入 73 组，8 条上游未明。登记、开发入口、历史返回均不授予生产使用权。保留原 401/452、6/777 正式验收，合计剩余 822。以下证据均不扩大签收。

MD02。12/18 09:00:17–09:01:34 三所 22 份归档，逐一核对正文哈希。独立解包按市场和代码比对，沪主 1700、科创 617、深主 1493、创业板 1412、北交所 360，挂牌 5582，核名册差集和重复、无效均 0。剔除 1 条科创存托凭证。ST 110 与 *ST 85 为子集，深北按简称，沪市另对官方状态。昨 5581，新增北交所 1。沪市正文无独立查询日，依据归档日。东财披露区间 5 条，但无法证明全市场停牌、退市数。名册 SHA-256 e95039dd235398a3cf25a3560478f24a40c3ec8cea30027161ec9e919e6e54ff，独立成员摘要 bf9598cfdb91655a97cd78c1e04fb86eae6119cc37737f125e54af7f185cd388。真实归档强制按原 Python --verify-day 复核，最多缓存 16 个验证成功的摘要，来源正文仍核哈希。既有简档标未确认。

MD03/05/15/16/20。隔离 7409dde 原 90 秒进程，同名册分段 10 轮。东财均无返回，腾讯每轮返回 5582，关联名册外与重复均 0，十轮原生涨速、主力净额及净占比、精确 60 秒配对均 0。13:28:59 进程内 curl 传输完成东财 0/111、腾讯 1110/1110，非十轮逐请求分母。旧进程东财打开 109 次，拒发 0，恢复 0，未见 403/429，不能认定封禁。每行依次为批次发布时刻、读取时窗内数，末四轮另按原始时点核发布时的到手过期 / 等待过期 / 窗内数。SHA-256 是原批次标识。

- 13:13:49.094，读取 13:13:50.351 窗内 4040，未另核发布，46f6f8c980ab91e80579a2e86e4d98dc6df1586c942cc330036b1d2d775f77bb。
- 13:15:19.880，读取 13:15:20.975 窗内 4734，未另核发布，59c318ae75debb1b7c8cfe5a49c57107e4e5099c41330f6b97f2397f8369850d。
- 13:16:48.464，读取 13:16:49.563 窗内 4553，未另核发布，a8f846a4156dd0d666295cb1a0aa782b5cf0f00b6968c4d21c6638f74b2d6bfe。
- 13:18:18.777，读取 13:18:19.959 窗内 5010，未另核发布，987449945b2fc08c1153cf3da3124b0e22da8b47f9b9034c12ff7b0a2a4fd489。
- 13:19:48.637，读取 13:19:49.811 窗内 4435，未另核发布，2e91799f2997f76d20028cc2c490301a2495105e9637e198c1130b95021cd456。
- 13:21:21.123，读取 13:21:22.199 窗内 3258，未另核发布，42749e47e55d96c2e296bfc23b515a1e3613b7ebc473f78b275f5f4dec882c79。
- 13:25:48.996，读取 13:25:50.305 窗内 4191，262 / 451 / 4869，d15473d1396818a1148d6affe76a88ca6b0b13c8b4c55032c86e2d580e6ef2af。
- 13:27:18.729，读取 13:27:19.989 窗内 4706，345 / 375 / 4862，209c7e6598b62c242aece5fe3cee5585b9a389ae911b67e3f7e15b4e815a65e9。
- 13:28:51.678，读取 13:28:53.018 窗内 3757，322 / 1448 / 3812，0da0ed30ccc9817ab9379d54befdc2ebca2fe7ffafb17487a898c17b9d6bcca9。
- 13:30:18.588，读取 13:30:19.800 窗内 5034，215 / 321 / 5046，af5dcca817ee6af0fad5528db6e389ff9d278cf015e8b5dc6a9a157301b44980。

MD11/12/24/26/29。按同一原始报价复用股手单位、前收与量价核对，末四轮各有涨跌额 5582、振幅 5577，独立分单位复算差异 0，五只高低价为零不代填。涨跌额原有算法直接复用，新增振幅和展示。原生 f22、量比 f10、五分钟 f11 只按同股同日同秒同价、单位和双记录编号补全，东财四档订单字段沿用原资金适配器。补齐后重评，冲突隔离，原值零不覆盖。可核资金原时点缺失时不放行资金信号。同花顺 realhead 仅复用同股有效内存观察，主动净买估算不进入主力字段与原概率模型。iFinD 权限旧链接 404，FAQ 不能证明本项目套餐权限。AKShare 同花顺对照 https://github.com/akfamily/akshare/blob/2864afc111ae6ffdbfd64673f4ba649af5a96926/akshare/stock/flow/stock_fund_flow.py 。东财字段参照 AKShare stock_hist_em.py 46b622e，未引入新依赖或爬取权限。

MD06/34–36。重点监控沿用原预算，同一时段连续有效回执并有同股时点推进才短时调序。使用当日已核名册，四输入只供空余观察，候选上限并非已入队。精确 60 秒区间变化不替原生涨速、五分钟、日涨跌或原始异动。真实重点批 0，原生逐笔与板块异动未取得，未升为快线。新版完整十分钟采集与初筛、5–10 秒实收、异动领先、独立校验价、资金补回与选股闭环均待验，15 秒实时门禁保留。

C01/02/03/06/11/12/38。13:28 及 13:36 Chromium 390 触控模拟和 1440 桌面鼠标，第二轮原始快照 936df53d85bab352b2f799a7b19ee91960836588f03aaba4b01b6a733d70241b。仅浏览器本地使用工作区 JS 和原名册及字段计算投影。保留旧进程真实 GET 时钟与原价，不发写请求。每端展开 22 项与 11 批，返回搜索上日涨停池 48 条。未调用个股回源，不签 K 线或手机真机。C11 正式别名天枢的截断、筛选和计数缺口保留在原编号。未覆盖正式入口。

工程核对。首次测试发现旧抽取脚本漏载共用函数和外链脚本，已核实并在原测试修复。受影响模块批次 534 通过，增量 162 通过，组间有重叠不累加。Node 22 发布兼容回归 37/37。严格发布预检退出 2，代码项通过，EXT-MARKET、EXT-PYTHON、EXT-DEVICE、EXT-RECOVERY 待证。未运行本提交的候选全量打包，不引用旧版全量为当前验收。仅更新原隔离接线和行情业务模块，不更改账号、凭据、签名、网关、Guardian、发布指令、持久化格式和回滚入口。无生产操作、真实通知、真实账户或新付费。回退由原发布流程选择 0d12202，保留历史、名册及账户，按原停写、备份与回读门禁执行。仅涉及本批时可在交付分支反向提交，不改 #1147 历史。

2026-12-18 北京时间 · #168 / #1148 · 分层采集与原始时点门禁

依据用户 2026-12-18《行情采集架构调整及执行指令｜P0》第四条，替换验收范围，不增编号。MD13/15 每十分钟全市场一轮，验同日名册覆盖、字段完整及扫描完成。MD36 重点股验 5–10 秒定向批量实收、同股同源推进及延迟。MD16 全市场发布时 15 秒覆盖继续统计作诊断，不再阻断核心交付。实时判断、即时信号、风险、通知各自仍须用原报价时点复核 15 秒及原权限，其他标准不变。

受测范围。开发基线 7423897，沿用 #1148。基础调度按整十分钟对齐，复用本轮成功的完整快照身份，不延长源价寿命。按同一连续交易时段、交易所名册哈希及版本记录耗时、相邻发布间隔和缺码。C01/C12/C38 区分计划与实绩。C12 分列同日基础报价、五字段齐备、涨速缺失及批内初筛情况。资料缺失、真实零、未检查和未命中保持独立。

MD09/10。旧进程普通熔断暂停 30 秒短于原 90 秒轮次。13:03:23 进程内东财传输拒绝 94、打开 92、拒发 0、恢复 0，未见 403/429，不能反推供应商拒绝原因。原治理器普通传输失败 3 次后 30、30、60、120、240、480、900 秒，封顶跨过 10 分钟。只准下次正常请求单次试读，供应商的强制冷却优先。跨进程普通熔断和自然恢复未验。

MD13/15/16。原隔离 7409dde，旧 90 秒生产者。12/18 同一名册 SHA-256 e95039dd235398a3cf25a3560478f24a40c3ec8cea30027161ec9e919e6e54ff。按证券去重、独立验算原始发布时点。各轮东财 0/5582、腾讯 5582/5582，缺码、重复、名册外、已知冲突、未归因均 0，均无双源配对校价。下列按发布时点单列到达过期 / 等待后过期 / 腾讯在 15 秒内的基本可用数及快照摘要，不跨轮相加。

- 13:00:05.945 至 13:00:20.669，16 / 1195 / 4371，bdafd171b1d4c4bffcfd8fe33f4bf7d3429354c48980358bb62cd4962adb6aa7。
- 13:01:35.965 至 13:01:49.604，293 / 758 / 4531，17ac8bceb3c6d1c12b1996ba78102787dffd82ccf84b228df2195b2b0936b4a7。
- 13:03:06.000 至 13:03:19.158，233 / 304 / 5045，2a1f68b4a397dc17867507ea1ea6fda6d5bb1231f97b1605c74163659731f408。

原版三轮批内已评估均 0，不能当作全市场已扫描或零命中。13:00 双宽度 Chromium 390 触摸模拟及 1440 鼠标，只替换浏览器本地联调脚本，读取同一原始回执，C01 至 C12 核 11 批，返回并从搜索打开 C03，展示 12/17 归档 48 条。首批等候发布 13027 毫秒，尾批 281 毫秒。原版没有新批次判定状态，历史未读取的原因不追认。非真机、未覆盖原入口。

MD26。盘中另用原机会评估器只读实算，按自然时钟，先后均核准原报价，没有写入池、交易、外发或补请求。13:03 所读 5012 只无涨速，原版 170 只把涨速条件当未命中。修复后 13:07:50 新回执 fda19618b2f81d1624e220730905ed4bb8ac1c68a2bec90deeb35b8499b69907，3845 只缺速，相关筛查全部未判，124 只进入其他分支、21 只涨停观察。未取得合格历史，不能算原生事件或完整策略命中。两次为不同样本，不能用差值证明收益或提速。

MD34/35 未获盘口和板块逐事件、日期及使用额度证明。原 AKShare 字段核查保留。MD36 重点计划 5 秒，接入同日公共命中和活动观察，个人申报持仓仅使用余位并复用私有报价，排除私有代码对公共信号和监控分母的影响。总容量 220 不增，压力场景轮转不保证间隔。保留 30 秒风险巡检。C09/SYS23 发送前再次确认同一原始报价、持仓世代和归属，过时回滚去重，缺证不按条件解除，关窗不消耗提醒。不对真实账户和网关操作。

MD14/18 研究刷新对已覆盖 120 个已收盘交易日的合格缓存不回源，东财/腾讯同源前复权缓存尾缺 1–5 日先以缺口加 5 日重叠核对。缺证或修订不拼接，限流和超时不再追整窗。供应商无完整复权因子版本时，重叠核对不证明更早记录均未修订。其他 K 线入口另核。

本批 Node 22 关联回归 g368 413 通过，短窗拒绝补测 g369 10 通过，组间不相加。发布兼容 compat370 37 通过。严格预检 codeChecksPassed=true、releaseReady=false，EXT-MARKET、EXT-PYTHON、EXT-DEVICE、EXT-RECOVERY 待补。此前全量回归仅归属 d9d9504，16874 项中 16873 通过、0 失败、1 Windows 跳过。原分母 1229、正式 407 不变。未切正式入口、未合并或部署。回退在独立交付分支撤销本批，核对 7423897 的树及原门禁，不用代码目录覆盖任何已有运行数据。旧版不能用来证明新调度。

2026-12-18 北京时间 · #168 / #1148 · 重点股请求与诊断依据

d9d9504 后续批。MD04/10/13/26/36、C12、SYS15，原分母和状态不变。首轮实际 429 与暂停拒发分别统计，首次已失败、后续同源重试或补读被拒时不丢原失败。腾讯受限仍禁止当轮补采。旧回执缺未派发及撤下字段不再显示零，部分回执不显示比例。重点股 5 秒时效未签收。

C12 逐批时差实测 noon350。只在两种视宽的隔离浏览器使用本批脚本，后台沿用 7409dde 午间原始回执，逐项核对 11 批。腾讯 10 批的计算排队为 0–1 毫秒，首尾接收至发布分别为 9476、179 毫秒。批内处理完成至发布为 158–9449 毫秒。午间无策略首读时点，保留缺项。无提前发布或盘中达标结论。

SYS15。通用请求警告收敛为来源、数量和故障类别，去掉监控清单、原价和上游错误原文。共享 /api/diag 中日线检查仅投影六项计数与最近处理时点，内部原始核对明细和原功能不变。隔离副本禁外联，仅本地读页面。guard354 在 390 触控模拟和 1440 鼠标分别实点诊断，将六个可见计数逐项与实际返回核对。真实无时点显示未记录。未清理既有日志，其他模块留存周期及 iOS 另核。

Node 22 改前 red348/349/351/353，受影响测试组 g351 289/289、g354 276/276，有交集不累加。完整回归仅归属所测提交，不能为后续代码代签。未动正式入口、身份、网关、交易、通知、数据文件或部署。需要回退时在交付分支单独撤销本批并复核 d9d9504 文件树，不覆盖运行目录或原始记录。

2026-12-18 北京时间 · #168 / #1148 · 午间时段与主源拒发

7409dde 后续批，沿用 MD03/04/09/10/13/15/16/34–36、C01/03/06/12、SYS49。原 #1147 和 dev 不变。不增加验收数量。

结果　隔离进程只读，12:11:46 复算当天沪深北名册，11:30:47.885 开始、11:31:00.302 发布，整轮在午间。东财首批失败，缺 5582，腾讯 10 批匹配 5582。接收即过期 4559，等待过期 483，540 仅通过 15 秒时差与基础字段（9.674%）。过期未归因、未知、基础字段缺失、重复、名册外、最终缺码、已知冲突均 0。两源无可比价格，独立补回未知，读取时窗内 0，未判定 5582。严格排除本轮盘中签收。名册 e95039dd235398a3cf25a3560478f24a40c3ec8cea30027161ec9e919e6e54ff，回执 6650d601b2b8a1fb284af8fbf87ce9abe74bc548d11a85d75f3a2cd068201111。仅记录汇总，原始行情不入库。

缺陷与整改　12:16:59 进程中东财 91 次传输失败、打开 89 次、拦截 0、恢复 0，无 403/429 记录，旧版无原错误状态，不能断定网络根因。腾讯 910 次传输完成不代表全数可用。固定 30 秒不足以隔离低频失败，新版按供应商延长连续复探间隔到最多五分钟，成功复位，保留原限频及冷却。首批被熔断、排队或冷却拒发均不产生主源比较。保留同一日、同一名册上一连续竞价回执的单份内存汇总，和本批分开。连续竞价还需校验源时间、接收和披露时点，不恢复任何实时权限。

证据　receipt336、diag343 为原进程汇总。noon334 实点 7409dde，noon345 仅在浏览器换工作区静态脚本与同一原接口对照。390 触控模拟和 1440 鼠标均展开 C01、C12 的 11 批，旧回执时段未核且形态未判定。C03 显示 12/17 原池 48 行，detail341 在禁外联隔离副本实点 C03 到 C06、历史日、月线 7、日线 120、14 条条件（6 未判定）和返回。未验 iOS 或盘中闭环。red343、344、346 改前失败，Node 22 tests/ 下 governor、em、batch、muse 及关联 g347 246/246。SYS49 旧版 9a430dd 整套 full316 16858 通过，1 项在已发请求后等 HTTP 首部超时，1 项 Windows 跳过。单跑 isolated329 及关联 g342 均正常，保留原门禁。

剩余　没有可核的 09:40 原生盘口及板块事件授权与原始时点，未插队，无重点价领先或 5 秒结论。连续竞价另核。隔离预览仍为 7409dde。不更改发布机制、正式入口、身份、实盘、通知、生产或数据文件。必要时在独立分支回退本批并核对 7409dde 文件树，严禁在原运行目录覆盖数据。

2026-12-18 北京时间 · #168 / #1148 · MD13、MD04、C01、C12、C36、FD003、OUT05

9a430dd 之后。正式签收仅增加 OUT05。原始进度附件 FAYO-cards-9a430dd（HTML 与四页 PDF）逐卡实开和筛选，独立核对 40 卡名、268 个唯一字段及 415 项卡号关联。92 个多卡字段不重复统计。签收对象为逐卡可读交付物，不含业务卡或最终交付。其摘要在原 items.csv OUT05。保留原 401/452，新增 6/777 正式、59 开发待验、696 处理中、16 外部。合计 407/1229，余 822。开发待验中 50 项有页面结果，9 项不计接线分母。原 509 中另有 8 个局部结果、1 个入口已签。整卡 0/40。

MD13 直接逐股观察不再等同一小组的慢盘文件，保留每组 12 的上限、整市场顺序和 15 秒再核。先退出会等待同组已开文件关闭，不提前读下一组。同代码下一笔缺日线曾继承上一组的依据，按本条输入绑定，组末释放。保留重复代码及过期不发布。local319log 用 12/17 九份原档交错三轮，2 份在内存，另 7 份逐轮打开并关闭。首组中位 16.671→4.905 毫秒，整组 16.671→12.994 毫秒，身份及日线门禁仍为 4 符合、5 受限。仅限这次本地读取。MD04 原网络耗时与计算排队分列，C12 显示原时点及首条有日线判定比末组返回提前或晚到的时间。未测全市同窗、5 秒重点股或盘中异动领先性。

C01 曾在窄屏藏起身份和采集时点，原文本检查不能证明可见。仅在 Muse 联调路径恢复该类动态时点，直达 C12。d326log 下的 390 触控模拟、1440 鼠标及临时只读与编辑身份实点 C01→C12→返回，四次 GET /api/diag 原 at 毫秒独立换算均等于生成 UTC 原文。页面拒绝时点不一致。四种组合均核 C01、C02、C17、C38 的 6 个快照字段实际可见。financial=null 仅证明缺档显示，receiverDeliveryCertified=false 仅证明未认证。C36 另有 theme318log 两角色双宽主题切换、重载、恢复和返回。C36 及 FD003 转开发待验，未签真机。

局部红测 red319、red321、red323、red325 和模块回归 g325 80/80，隔离浏览器 acc324log 与发布兼容 compat326 37/37。9a430dd 清洁全回归单独登记，不外推本次改动。实际服务端、移动真机、真实盘中、原生三轮及授权恢复条件按原门禁另验。未合入 dev，未部署生产，未发消息或操作真实账户。隔离回退以 9a430dd 成套还原服务端和前端，保留原数据及证据，不降级任何门禁。

2026-12-18 北京时间 · #168 / #1148 · MD08 / MD26 / MD28 / C03 / C06 / C37 / UI11 / ACT07 / SYS49

e7aa9c4 之后，签收 MD28 限定的涨停补源、开板零次、板块及封单判据。收盘东财 lbc 是连续板数，zttj.days 是统计区间。旧收盘复算把天数和板数不等误当冲突，原板凭据 43/48。更正后按同一原档 48/48，其中 5 只恢复。缺原始板位不能以天数补值，开板真实零与未知分列。390 触控模拟和 1440 鼠标经 C03 进入 002045，见 12/17 消费电子、2 连板、8 天、开板 0 次、封单 176236318 元，未复核日线身份，不能据此推断十四条命中。

12/17 东财 17:39:14 原池 48 条与腾讯 17:36:07 批次逐只同价。收盘价格条件另有 300472、002514 两只，仅列差异。保留 5581 原分母、5576 可比及 5575 有上市时长资格。按来源回执而非合并池总数字段核对日期、完整性和冲突。登记同源或上游未核实的记录不作异源印证。不同上游不等于独立供数认证。修正日报、接力和次日计划将未知板位写为首板、遗漏 8 板以上及缺失封单置零的问题。未改策略阈值或触发发送。

原生返回首次离开预览。修复后双宽度后退、前进、页内返回和 5 只行业筛选还原，历史条目仅含页面标记和位置。跨身份、跨日及刷新作废旧上下文。UI11 仍缺归档分页、乱序与真机实证。见 red310、red311、red312、red314、ui311log、ui313log、ind311log、proof315log、guoguang313、comp313、readout313。新增 777 项为签收 5、开发待验 57、处理中 699、等待外部 16。原已签 401 未动。共 406/1229，余 823。509 个接线对象有 59 个结果链，含 9 个局部结果。整卡、iOS、自然盘中、真实通知仍未签。

60504e8 清洁全回归 16847 通过、3 失败、1 个 Windows 平台跳过。L17 和 K 线见前一批。另有找回身份测试旧正例缺 ownershipVerified，按原接口补 false 并新增缺失和非布尔拒绝。g311、g312、g314、g315、L17308 均通过，存在覆盖重叠。Linux Node 22 发布兼容 37 项通过。SYS49 待本提交整套独立复验。发布版本 20261217ao、权限、网关、备份、正式入口与 15 秒门槛保留。未发布、未合并。回退整体使用 e7aa9c4 服务、脚本与配套页面，保留账户、私有配置和历史凭据，核验入口与原始快照。回退后须防止统计窗口误判及浏览器返回丢失筛选。

2026-12-18 北京时间 · #168 / #1148 · C03 / C06 / POOL09 / STR01 / SYS49

以 60504e8 为基线。单源合并后总数为空，原收盘证据读取误弃子来源回执。改用唯一且同日、同批、原池齐全的东财回执。C03 选通信设备后到 C06 展开，显示同标签 5 只及来源全池 48 只、代码、名称和 12/17 17:39:14 接收时间。系统题材仍须实际同日映射和原事实。归档行业不能替代策略第 5 条。000586 收盘复算 3 命中、5 未中与独立计算一致，其余 6 条未判定。未推断盘中信号、原扫描命中或覆盖。390 触控模拟、1440 鼠标核同批筛选、个股、切日与周期。见 ui306log、independent306.log、readout306、g306、g309。

原版全量回归 full304 出现 L17 工作线程在 4007 毫秒内无响应头、K 线分页测试截断处理器。保留超时和完整性校验。按字节摘要限量复用导入名称，每轮合并同路径查找并复查，未复用文件或解析结果。ab308log 同一 326 文件闭包交错各 3 轮，两次校验的耗时中位 1678 → 952 毫秒。每轮 652 次开读、摘要与依赖完全一致。g308、L17308 原接口定向复验通过，不能据此排除整套并发下再超时。K 线测试改为精确截取单个路由并核对游标传递与页面回包，g309 通过。未变更原行情时效、权限、判据或策略参数。SYS49 仍待同版清洁全量及平台专项。新增 777 仍为 4 正式、57 开发待验、700 处理中、16 外部。

发布兼容沿用正式版 20261217ao 及独立预览和恢复入口。Node 22 发布兼容隔离回归 37 项通过，见 compat309。未切生产。回退整体恢复 60504e8 的服务端、源码和页面，保留账户、档案、私有配置及原始流水。诊断源码指纹变更后重算，不混用前后诊断记录。复核原版本、身份隔离与历史只读，回退时注意单源合并回执缺失和原处理耗时风险。

2026-12-18 北京时间 · #168 / #1148 · MD21 / MD22 / MD33 / C06 / C16 / FN061 / UI14 / FD024、025、027、028、032、074–076、132–137、162

本批以 09027a2 为差量起点。仅签 MD22 实报与估算隔离、UI14 兼容与路径保留。新增 777 条为签收 4、开发待验 57、处理中 700、外部 16。原签 401 保留，合计 405/1229。原接线 509 条中 49 个开发待验有结果链，另有独立入口 1 项及局部结果 8 项。没有据此签收整卡。

原量价投影修复二次换算丢股、币种口径与量额相互矛盾、量未知而金额零误作实报。估算按同根收盘和精确股数复核，缺量、估算、冲突、异常均不能冒充实报。日线简析复核来源及时间，失败清除旧读数，重试保留分页边界。12/17 四股 484 根原档独立重算，390 触控模拟和 1440 鼠标核同笔编号。000586 腾讯未复权实报 93390000 元，日线估算 93389314 元。实报日线有证券标识的原包仍缺。五份无身份档案继续只读。旧价未转实时。9 宽度复核报价栏、图表和全屏。首轮长金额溢出，改分组换行后各宽度 11 格通过。首次复核误数 12 格已根据原指标逐项核为 11 格，未删减指标。

C01、C02、C17、C38 共享服务端日历日、交易时段状态、快照日与采集时点，缺值不借浏览器时钟。C07、C38 共用编辑专属原名单，空列表与失败分列。C16 只读零私密读取，编辑仅通过同页链接去原安全工作区。隔离账户确认后 POST 和 GET 回读一致、严格脱敏、ownershipVerified 必须为 false。挑战分支在原处理器的内存信箱中测取消、错码、过期、单次消费。未接真实账号或外发，不证明真机或送达。

发布兼容核对。正常入口和版本 20261217ao、网关、签名、策略风控、15 秒门槛、升级、备份和回退路径不变。旧恢复控制器 20261115dc 曾对照正式版本强制刷新，注销同源 Service Worker，导致桌面切回 Muse 后离线重开失败。状态响应新增公开 recoveryAppVer，保留 appVer 与身份权限，恢复路径只比较恢复版本且不再注销正式工作线程。原 /、/m、/index.html、/mobile.html 仍到天枢，/legacy/index.html、/legacy/m 仍可达，/nova/muse-live.html 独立。恢复页版本未改，手机归档 blob ad705c8b→5d994ac9，恢复脚本 SHA-256 69b8d049→f7a0d9ce。保留前值与精确校验并复核 DOM、事件和权限。entry298/299 失败后 entry300 双宽度验证切换、离线无 API 缓存、重连、未授权跳转及零写入。隔离票据证据与真机、生产分开。

证据见原 items.csv 对应行及交付附件。g300 97、g301 195、g303 114 与 g303ux 10 各组通过，组间重叠不加总。故障证据 red295、entry298、entry299、amount301 以及纠正检测范围的 close299、geo302 保留。未做同版全量回归或合并生产。回退时整体使用 09027a2 的服务端、脚本和页面，保持档案、账户、私有配置及历史证据，复核入口、鉴权及恢复页版本。回退会恢复旧版入口间的强刷问题，避免混用前后版本。

2026-12-18 北京时间 · #168 / #1148 · SYS03 / MD18 / C06 / FD030 / POOL02 / POOL08 / SYS49 / MD32 / UI01

以 4fcb932 为对照。原 756 处理中拆为 33 项有实际结果转开发待验、7 项局部结果、71 项待新版接线、26 项不计接线、8 项缺呈现证据、598 项部分实现、1 项回归待闭合、4 项转外部和 8 项受限仍待写入。未能确认须从零重做的整项，不能据此推算剩余代码量。原九件冻结交付逐文件核对 fd1d898 及父 ac64a5d，MD32 继承 dbe7fc4 上交所公告 10802507、全年对照和四股日线核查。仅签交付物和三处休市修正。原 401 不变，累计 403/1229，新增 2/777。原编号清单与动作见同目录 items、counts、scope。

复现旧日线无证券标识仍能取得学习资格与个股价位，量化和异动扫描也仅靠缓存键接收无标识历史。在原日线模块统一核验来源包 code 或 symbol 及逐行声明，保留无标识旧档只读查阅，禁作本次个股计算、扫描样本和学习资格。价格时钟、策略阈值和通知权限未改。12/17 同批九股原九份均标可学，现 000586、600000、600519、000001 四份身份相符。002045、600376、600877、601777、600276 缺标识，不能从文件名补。隔离 Chromium 390 触控、1440 鼠标实点 C03、C37、C06，000586 十四条件结果一致。002045 日月年均提示待核，九宽 320–1920 全屏与返回核对，未代替真机。量化与异动双路径反例原漏两份，修复后同批仅有标识的样本可判，两份缺口保留，相关 HTTP 与权限组 55 项通过。非盘中验收。

09503e5 全量首次 16797 过、7 失败、1 跳过。隔离目录未装锁定 TypeScript，恢复 5.9.3 后仅补跑两个文件 31 项通过，不改写首轮。增加运行前依赖检查，13 项通过。原并发超时与精确候选完整回归待核收。回退本批至 4fcb932，服务端和页面同时回退，保留原始档案及签收历史。未合并、部署生产、外发或接入交易。

2026-12-18 北京时间 · #168 / #1148 · MD03 / MD05 / MD07 / MD10 / MD12 / MD13 / MD14 / MD15 / MD16 / MD26 / C12

修复主源后页限频导致已接收记录和同秒冲突丢失。全市场备用被限频时仍核验已完成独立分块，保留受限回执，按原始报价在最终发布时重核 15 秒，未明示的通知许可不补授权。主源缺涨幅而备用同刻可独立补足时，核对原可比字段并单独重算，禁止拼包。涨速或主力净额、占比的零值与异值在同源同刻重复包间留存两份，资金时点独立保留。

重点股同轮受限不再追加请求。已撤下、不可用、未派发与真正缺行分开，跨源争议列为冲突子集。全部不可核时不展示零率。保留主备实际抽样差异，不直接据此改优先级。隔离 C12 诊断在 390 触控模拟和 1440 均实点，盘前无重点股批次，覆盖率未知。13 份关联工程测试 267 项通过。batch-quote-publication、em-request-budget、market-batch-evidence、muse-focus-receipt 覆盖分块受限、边界及冲突，未替代盘中验收。MD15 和 MD16 仍待自然交易时段。回退开发批次至 09503e5，既有个人预览独立保留该版本，不改生产。

2026-12-18 北京时间 · #168 / #1148 · POOL09 / C03 / C06 / POOL03 / POOL04 / C37

复用原十四条件、获利盘、日线质量及涨停池审计逻辑。三个日线适配器保留经响应核对的证券代码，旧无标识缓存不补写。扫描取当次日线回执，隔离跨收盘和定稿时点批次；完成送评后符合体系为零可以撤下旧命中，未判定与输入不足仍单列。原批次与收盘复算分开，后者不写选股、交易、通知或训练。入池评分、阈值、日期和原因来源缺证据则留空或提示待核。

隔离 Chromium 1440 与 390 触控模拟。C03 → 12月17日涨停档案 48 只 → 000586 → 展开十四条件、回看12月16日、切月线和日线。收盘 11.26 元，原价记录 898038da0ef90f7a22ee4279c94b78c6a768f40ced1195b4d4a83794b347a9e7，东财档案二板、开板 0 次。八项可判的复算结果与独立 Python 核算相符，命中 2、10、11，未命中 1、3、4、9、13，缺席位、竞价和板块依据的六项待核。C37 → 002045 封单 176236318 元，同日涨停原因未核实，旧日线缺标识阻止复算。九股样本中四份可复算，五份缺标识；不能外推盘中覆盖。原十四条件和趋势池无可核实扫描回执，不报零。未签收盘中、双身份、iOS 真机和正式发布。

回归覆盖 phase4-live-fourteen-evidence、phase4-native-fourteen-integrity、muse-brief-scope、fayo-simple-picks、fayo-market-evidence、sw-cache-version，另有行情适配器与盘面快照组。回退将本批页面、缓存版本、服务端及源适配器一起还原到 8c217b1，保留原数据。未修改正式入口、交易、信号规则或时效阈值。

2026-12-18 北京时间 · #168 / #1148 · C38 / MD26 / MD36

异动面板原来在股票按钮获得焦点时停止刷新，且只看服务端检查时间。现在按展示行最早源时间及批次检查时间重核 15 秒，本地到期转历史观察，不附加行情请求。保留同一条线索的焦点，线索或分组撤回则回卡片标题。没有可比样本不再显示零达标。

fayo-browser-check 新增 checkFocusedMoveRetraction，已在隔离 Chromium 单独执行该场景，390 触控模拟与 1440 均通过超时、撤回、未知、已核零及分组消失后焦点恢复。属浏览器工程验证，非自然盘中签收。回退需同步恢复本次页面及缓存版本，保留原时效检查。未替换正式入口。

2026-12-18 北京时间 · #168 / #1148 · MD12 / MD36 / C38

主备冲突被行情层拦下后，历史涨速端点失去纠错依据。重点监控现于同码择新和时效过滤前提取同源时点争议，成功和失败路径均将本轮代码、来源、源时点在内存中交给两个原观察器。仅撤回对应端点，不清除另一来源的新窗口。等待过期不算更正。C38 监控核对区单列撤回数，未附原始名单。15 秒、5 秒及原涨速规则不变。

batch-quote-publication、fast-stock-moves 等六套 117 项通过；加异源切换、腾讯分块等待及缓存检查后末批四套 69 项通过，重叠不累计。隔离 C38 两宽度只读展开无可比时点，撤回数边界仅离线组件验证。待自然盘中对照实际事件和真机。未切换正式入口。回退需一同撤销采集、观察器、服务端与页面缓存并复测跨源撤回。

2026-12-18 北京时间 · #168 / #1148 · MD07 / MD12

重点监控在同轮东财冲突后可收下同刻或更早的腾讯行。现按证券记住争议源时间，仅严格更新的有效备用报价能解除该时点阻断。普通查询保留 D06 同刻独立证据，冲突行与子证据均禁止交易、通知、训练。研究回退不接管争议代码，复盘排除冲突并保留真实零。补查同刻换手、股本市值、涨速和资金字段。原 15 秒门槛不变，未改变全市场定时策略。

工程故障注入见 batch-quote-publication 与 pool-linkage-review。六套 110 项通过，补子证据和研究回退后四套相关测试 95 项通过，分母不累加。仍需盘中原始事件、主备时点对照与真实监控间隔验证。未部署。回退时在隔离分支一起撤销本批 em 与复盘改动并复核 D06、D07 及冲突隔离，旧版不得用作已修复版本。

2026-12-18 北京时间 · #168 / #1148 · POOL02 / SYS02

量化发现的测试在评分中切换行情版本，旧扫描仍写入四条平滑历史。现在复用 commitScanScores，仅同日名册可核的盘中定时批次在全量排名投影后、替换快照前提交评分。普通读取和归档预热不写评分，撤回保留上一批游标及文件。响应截断保持在完整发布之后。沿用原六条件和 15 秒门槛。

quant-scan-coverage-http 与 v6-matches-snapshot 37 项通过。调整响应截断顺序后复测相关 HTTP 3 项及 v6-studio-new-ui 7 项通过。隔离浏览器两种宽度经 C03 打开量化来源，缺档显示未知。盘中正例、真机、持久化故障恢复仍待验。回退需一起撤销 server 与快照模块本批变更并复核旧游标和归档。未切正式入口。

2026-12-18 北京时间 · #168 / #1148 · POOL03 / POOL04 / SYS02

竞价引力补读 K 线时行情换批，旧扫描虽撤回仍写两笔平滑分。现与动量共用 commitScanScores，提交前核对行情、竞价、板块、涨停池、角色分组、归属日、15 秒时效及评分历史。竞价仅有合格报价和开盘证据的内部扫描可写评分，缺证可观察。忙时缓存同样检查来源、期限与请求条数。无阈值、入口或授权更改。

auction-resonance-read-isolation 新增异步撤换、缓存、跨日及无权写入检查。模块 87 项通过，补涨停角色依赖后受影响三套 59 项通过，范围重叠不累计。隔离浏览器 390 触控模拟与 1440 鼠标经 C03 展开两池来源，缺档时显示未知。尚需自然盘中正例、真机及跨设备同一快照核验。未上线。回退仅在隔离交付分支撤销本批并复测两池，不替换运行数据。

2026-12-18 北京时间 · #168 / #1148 · POOL04 / MD02 / MD13 / MD29

盘中动量复用 exchange-roster.reconcile 和 quantUniverse，在原候选筛选前排除同日有效名册外的证券，并分别统计名册外代码数与原始行数。名册变更、报价过期均中止后续补读。回执区分缺报价、无效报价、指标缺失和有效输入。无本池回执显示未知，不作为零命中。原 15 秒及评分参数不变。原先查询或作废扫描也会推进共享平滑历史，现只让名册可核且未被其他更新替代的定时批次提交。普通读取不再写入。

backend-pool-source-evidence.test.js 新增名册、重复行、过期、空集和实际平滑历史检查，连同 intraday-strong-funds-integrity、auction-resonance-read-isolation 和 quant-scan-coverage-http 共 73 项通过。隔离 390 触控和 1440 鼠标实际打开 C03 → 盘中动量 → 查看来源，当前缺盘中回执，分母和报价数均未知。12/17 存档 1797500167857 与同日名册 b55e3bad44647751e6c26ca21a6c6626d645de07e739b426b3adebfc0d517576 对应 5581 只，无缺报或名册外代码，到达与发布时 5581 条均超过 15 秒。只验证盘后隔离，未验收自然盘中。开发分支未部署，原预览 9093294 不变，无数据迁移。

2026-12-18 北京时间 · #168 / #1148 · REVIEW03 / REVIEW06 / REVIEW07 / C37

本批合并复盘来源完整性与组内首封时序。旧前端要求来源总数等于列表长度，双源合并合同却固定 totalCount=null。现按原 mergeLimitReviewPools 输出核对分源总数、交集、代码与日期，识别旧单源保留档案，混入推导、留存的多源记录不排名。复用 market-evidence.js 的 firstSealTime，拒绝非交易时段与迟于接收的首封时刻参与角色先后判断。未更改 groupRoles 规则、正式入口或策略。服务工作线程只更新自动缓存摘要。

模块检查见 tests/muse-brief-scope.test.js 和 tests/fayo-market-evidence.test.js。双源交集使用真实合并函数的受控输入验证，尚非当天双源验收。独立只读运行 390 触控和 1440 鼠标分别打开 C37、回封、题材分组和待判列表，按代码逐项比对 12/17 东财保留档案共 48 条，文本一致。23 只开板后回封，17 只有组内角色依据（龙头 3、首板先锋 6、跟风 8，兼任不重复计），31 只待判。打开 002045 核到消费电子 4 只组、2 板、09:30:24 和中军依据。缺未回封分母、真机及自然盘中证据。不签收、不发布，9093294 预览不变。

2026-12-18 北京时间 · #168 / #1148 · POOL02 / POOL04 / C03 / C12 证据边界复核

在 f8b4f5c 基础上，热门需同日涨停归组或有效资金前 25，非热门需可核对的非前 25 名次与完整同日涨停集合。未知不代填普通，旧榜缺证不显示强度。用真实 mergeLimitReviewPools 返回替换测试手填元数据，复现 totalCount 为 null 时普通组不可达，已按 rowCount、uniqueCount、两来源和代码集合修正。仍缺真实盘口与可用资金原始时标，不能认定盘中排名通过。C12 明示并发池计数不含预探和串行补漏。受影响后端脚本最终 26 项通过，显示逻辑 14 个边界案例通过。只更新开发分支，未改运行包和生产入口。隔离预览留在 9093294。

2026-12-18 北京时间 · #168 / #1148 · POOL02、POOL04 / C03 · 开发分支，预览仍固定 9093294

量化和盘中动量板块排序均在生成 avgPct 前读取它，产生 NaN，且把未知分组和缺涨幅纳入。原 server.js 两处分组归入 rankedPoolSectors，仍按原只数、平均涨幅、热度公式取前四，缺证组暂不参与，原个股列表和策略评分不变。Muse 的来源与范围展开区核对评分，缺档和跨范围不排榜。原实现故障复现为未知组和 NaN。backend-pool-source-evidence、quant-scan-coverage-http、market-response-snapshot、auction-resonance-read-isolation 模块回归 77 项通过。独立实例 390 触控、1440 鼠标打开两池回执，真实档案缺失均标暂不排名。正向分组仅工程验证，仍待同批真实入池证据。不切正式入口，隔离回退可用 9093294，数据目录不变。

9093294 的 12/17 九股四种均线与 TA-Lib 0.8.4 独立复核，两个屏宽各 36 值一致。环境重启中断早期三轮全量回归，研究服务接口一次响应头超时，原定时限单项复验通过，未签收。后续按模块集中验证，正式候选再执行全量回归、双端、发布门禁和打包恢复。严格预检仍缺行情授权、原生三轮 Python、真机生产 HTTPS 和恢复凭证。

2026-12-18 北京时间 · [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7801310973) · #1148 · MD09 / MD10 / MD13 / MD17 / MD18 / C12

在 V6_BO/em.js 原 pool 移植 [async v3.2.6 eachOfLimit](https://github.com/caolan/async/blob/85fb18f3d319d14d893ec24648929ff0eb908768/lib/internal/eachOfLimit.js) 的 running、done、replenish 控制流。上游文件 SHA256 2ec61531b784f46d5d2090ae49daa5874a58ce3a280e7f2f974cbd35097ccf70。原 MIT 声明随源码和运行包保留。Promise 适配增加限制后等待在途收尾，沿用原供应商治理，不新增依赖、数据渠道、重试层或额度。fetchAllStocksEM 逐次核页数和剩余预算，fetchKlineBulk 同轮去重。/api/diag 经 backoffStats 到 public/nova/muse-live.js 的 C12 展示轮次、收尾、拒绝分项与重复量。无数据库变更，隔离撤回本批可用 5075e69 整包，保留数据。

V6_BO/tests/em-request-budget.test.js 的 paged / history restriction 与 bulk day history 三例在 5075e69 失败。并发 2 时限制注入后历史补采由启动 4 项降至 2 项，两路均不再提前释放。连同 candidate-scan-flight、market-consumer-contract、history-backfill-budget、market-request-governor、batch-quote-publication、fayo-b34-physical-transport 共 184 项通过。九股存档分别输入两遍，读取由 18 次变 9 次，961 根结果 SHA256 同为 1a8ae14139e735c7c4bcf608e7ec73a3b4653e5752e02e657ca6c213e1d745d4。390 触控及 1440 鼠标两身份逐源核 C12 与诊断一致。存档重复输入和限制注入不代表盘中提速或覆盖率。

MD34 / MD35 核对 AKShare 1.17.90 与 1.20.81 的 stock_pankou_em.py。stock_changes_em 单类型第一页仅时分秒，stock_board_change_em 返回板块聚合。代码许可未提供行情授权，不调用未获准接口，不作为今天的原始事件。

2026-12-18 北京时间 · [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7801310973) · #1148 · C06 / RT001 / RT022 / RT023

基线 c192c1c。个股分析超时曾导致原入池证据和日线一起消失。隔离 Muse 页现在保留独立日线与原记录，明确分析缺失，拒绝跨股、越权回退。重试仅复用同股同日同源同接收时点的前复权日线。三条接口拒绝歧义证券代码，日线及标注拒绝重复时间参数。无数据迁移，未变更正式入口、策略、权限或定时任务。需要撤回本批时在隔离环境换回已校验的 c192c1c 整包，保留数据目录，不改写分支历史。

Node 22 下 V6_BO 内 node --test tests/*kline*test.* tests/muse-brief-scope.test.js 101/101。只读与独立编辑各拒绝 13 组异常输入，20261216 与 2026-12-16 同股 000586 收盘 10.24，模拟盘可见标志分别为否和是。两种身份分别在 Chromium 390 触控和 1440 鼠标从涨停列表进入，注入 403 及错股均未请求日线，注入 504 仍能选历史日线，恢复真实分析后日线共请求一次并返回 48 行。故障注入和历史数据仅证明恢复与隔离，不代替盘中、真实账号、iOS 或全量发布验收。

2026-12-17 [#168 后台续接](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7795747010) · 原 09.r、31.a、41.c · FAYO-RELEASE-COMPAT

#1145 延伸复查。接回前序日线后原第 06、07 池同时返回 002045。追查发现 50 只封板股的板块均未知，原聚合把未知分组成最强主线，且缺开板记录也计硬板奖励。现保留 50 条封板事实，排除未知主线、拒绝旧未知聚合，只有真实零次开板才按原规则加入硬板分。同批复测两个池均不再给出这条错误依据，不能据此确认市场零命中。server.js 与 analysis.js 的复盘原因、池内证据和通知文案保留缺失，内部概率模型及有效输入的加分常量未变。58 项来源、信号与概率专项和 53 项原脚本通过。未外发通知，未部署。

#1145 第 05、06、07、19 池联查。原后台用 12 月 17 日 5,581 只收盘快照按原规则补出 50 只封板股。在只给当日已核对日线的隔离样本中，原代码把缺日线的 49 只也写成首板。现由 server.js 与 src/core/limit-up-supplement.js 区分已封板与可证板位，优先读同股已定稿前序日线，核对交易日连续性、前收口径、完整历史和中断日。沿用原连板公式，缺失时不参与首板或接力门槛，不删封板事实。回放只给当日样本时 1 只首板、49 只缺档。接回已有前序档案后 19 只首板、4 只二板、三板与四板各 1 只、25 只待核实。原脚本两条静态检查仍要求直接读取 S.stocks，更新为验证现有带日期和时效的严格路径。原三个脚本 36 项与来源专项 19 项通过。无页面或生产变更。

#1145 收盘复核。补采中发现 300075 同花顺末日已为 12 月 17 日，收盘 8.40 元、9,228,758 股，腾讯收盘后原始行情为 8.35 元、192,988 手。缺少当日磁盘快照时，单凭日期和接收时点无法识别残留的盘中行。异动本地读与主动重试均使用同股同日收盘报价反查，沿用 #1144 dailyBar 的股手换算。前收口径冲突、收盘价冲突、在后取得的累计量明显不足分别登记，允许一致的磁盘记录或合规回源解除缺口。隔离抽测 2,993 只，发现 79 只价格冲突、2 只累计量不足，163 只完成，2,584 只末日错位、165 只未定稿。此处为补采中间截面。专项 22 项通过。未以报价重建日线，未改变策略、权限、生产或界面。

#1145 选中 600098 再读，复现 C24 研究档案三路只读互斥导致 503，以及 C26 板块、状态、观察档案并读报忙。V6_BO/src/server/research-workspace-job.js 仅允许 view、shortline、evidence-workbench 三个不同读操作共用原串行执行器。stock-observation-job.js 对 status、read-public-sectors、read 各限一个并串行执行，等待期间不占工位。原并发预算、独立采集、自动任务、写权限及返回前权限检查继续生效。双端重读不再报忙，仍缺封存研究、个股记忆和观察档案。原工作台与采集接口不开放无参数 GET。另用原免费日线通道补核 64 只，61 只更新到当日，收盘独立样本可判数从 2 升至 60，缺口继续保留。未写生产数据。

#1145 补充。以 78b86cd 同一盘中回放重现第 08 池断点，异动接口返回 2 股，state 缺结果，手机速览计为 0。现由 server.js 对同版本、同日、时效内的异动缓存做只读投影。过期观察保留来源与时点，退出当前计数。编辑与观看两种身份的 state 及 mobile-digest 均复核为同一 2 股，22 池各有 3 个池返回记录。原定时器、归档、通知及页面不变。专项 16 项通过。

基线为 dev 89e8ed0（#1144）。[Muse 行情接口交接](docs/FAYO_MARKET_CONTRACT_1144.md)列出六接口、单位、时效、冻结证据与待设计交接的前端问题。本次只改 V6_BO/em.js、server.js、src/strategy/opportunity-observations.js 和 src/core 下的 market-batch-evidence.js、abnormal-move-evidence.js，附专项回归。复用原行情调度、限频、缓存、快照提交、六形态评估与三日异动门槛。原量价及技术位算法、UI、入口、权限和发布链不变。

收盘后实源 5,581 个代码分 10 批取齐，含东财首批失败回落共 18.703 秒，汇总时 3,965 个原始时点超过 15 秒。仍缺交易时段新采集验证。旧 2,998 候选留档中 2,750 份到前一日、3 份更早、203 份超时、42 份有效。另一次盘中原时点隔离回放 5,581 个代码，六形态正常排除 4,789，依据不足 10，完整判定 303，未判 479，117 股有命中。异动新样本 3,006 候选分批判定 2,911，15 股达到原观察标准。汇总时接口可判 431，按各自原始时点解释，不能并计或当作即时全覆盖。22 池双身份逐项读取，量化发现及全部命中首 50 条七字段相同。40 卡双宽度隔离读取均有 7 卡部分未接通。继承 49/80、401/452，G01–G22 不新增签收。

首轮工作树回归暴露快照调用提前解析异动依赖和研究驱动校验拒绝未提交字节。前者已延迟到实际评估，后者保留源码身份校验，按提交树重跑。核对最终提交完整回归、CI 和发布兼容凭据见同一台账。分批回执不发通知、不发交易指令，原异动通知仍由后台时钟及原门禁决定。

WorkBuddy 的版本、身份、能力、状态、行情和飞书回执读取均止于 workbuddy.host 的 MCP server/discover 响应无效，未取得网关版本、生产身份、备份或回滚现场证据。恢复顺序为在原管理端对照服务运行状态、绑定与发布路由，核查同一时间的发现请求日志、响应状态、类型、协议结构及重定向，再只读核对能力、版本、身份和业务。不能从本次错误断定业务进程停机或需要升级。没有变更网关、认证、签名、停写、备份、恢复、Guardian、发布脚本或依赖。未部署。后续发布仍须独立授权，按原身份和清单核验、停写排空、备份恢复及回退门禁执行。代码回退可整体还原本批至 89e8ed0 对应逻辑，保留后续无关提交。生产回退只用现场核实的原上一版与匹配备份，保留运行目录及新增业务记录。

2026-12-17 [#168 后台续接](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7795747010) · 09.r、31.a、41.c · FAYO-RELEASE-COMPAT

PR #1144 首次完整回归发现 P02 洗盘观察生产者的 7 项隔离失败。现将资金流并发合并限制在个股详情入口，原后台提醒继续独立调用原函数。原生产者及同股测量联合补测 25 项通过，未实际发送通知。同根的资金流消费用例一并回测通过。补充修复东财空白量额、同花顺空白额与换手、腾讯科创板和同花顺日线零股保留，策略仍使用原整手值。量化缓存、板块分组、收盘快照及全命中按读取时点撤销过期实时量比，原始观察值独立保留。相关 384 项通过。同花顺 688981 的 12 月 16 日原值 37,037,915 股，换算实测 370,379.15 手。腾讯同次日线 501，未签双源一致。d825605 原 CI 16,550 项通过，原浏览器门禁另发现无带时点行情时 /api/analyze 的分析价被清空。恢复有日期和接收证据的有效日线分析价，附 priceAsOf、priceSource、dailyFinality 和 historical-bars 模式，currentQuote、原始报价时点与实时量比仍为空，不新增执行或推送许可。后台联合专项 40 项通过。原浏览器断言与页面均未改动。需核验更新后 PR 头的完整回归。

基线为 dev #1143 b1a3bfa。0e08eaa 修复批量报价超时后的通知许可、异动扫描缺口分项及补采轮转，雷达按原门禁复用被逐出的日线。9673329 接入原 state、analyze、kline、kline-marks、quant-picks、v6/matches。沿用原交易日历、computeLevels 确认规则及三源日线，未改选股条件、权重或交易权限。按所有者最后指令暂停页面工作，未改 public、设计或正式入口。旧 regStock、首屏、月年线展示、十字线及双端消费仍需在界面交接后核验。

原始成交量保留声明单位，volumeShares 与均量按股，amountYuan 仅认实报人民币。volumeStats.observedRatio 对应原报价时点，liveVolumeRatio 受时效门禁约束。午休排除，前五个完整交易日缺量、错日、停牌或无有效分母不出实时量比。六条件原换手倍数另存 turnoverRatio，历史未注明新字段的六条件档案不追认为实时量比。交易计划 stop、t1、t2 独立保留。技术位返回已确认的高低点、平台、区间、均线、距离和状态。历史截点无法证明时不生成技术位。个股历史与资金流请求复用在途结果，等待超预算时保留真实日期和缺失原因。

实源隔离核对（不是生产验收）覆盖 2026-12-17 沪深主板、创业板、科创板、北交所 8 股。7 股当前测量同值，920599 报价从 14.17 秒到 15.37 秒越过 15 秒门槛，原时点比值均为 0.637609，实时值失效。3 股进入量化样本并与全命中一致。原 51 股补取到 51 份日线，首次 49 份同日，688981、920599 截至前日。名册复核 5581 只，异动符合范围 2993 只。首次只载入 51 份日线，判定 49 只，未通过全市场覆盖或零命中验收。旧 44 份属于上轮隔离载入缺口。Linux Node 22.24.0 专项 201 文件 2183 项通过，后续 87 项通过，重合不累加。npm run check 通过，原预检 codeChecksPassed 为真，productionReady 为假。完整 CI 按 PR 头核对。

实际程序差量为 V6_BO/{server,em,analysis}.js 与 src/core/{stock-measurements,dashboard-view,market-response-snapshot,quote-observation-view,v6-matches-snapshot}.js。无依赖、生产配置、凭据、写权限、备份、恢复、网关或发布流程变动。WorkBuddy 的只读运行身份、版本、能力、生产状态、行情诊断和飞书回执均在 MCP discover 阶段失败，当前版本及可回退身份未核。本批只允许合并 dev，不部署、不停写、不重启、不发真实通知。后续正式授权后仍须核实运行身份、程序清单、完整备份和原独占门禁。异常按原机制仅回退程序到已核验备份版本，保留账户、推送账本及市场档案，复验身份和业务。80 项、452 条及 G01–G22 沿用 #168，不新增计数。

2026-12-17 [#168 原任务续接](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7787043903) · 09.r、41.c、31.a、30.g · FAYO-RELEASE-COMPAT

基于 #1142 的 9e48063，仅修改后台和回归。原六条件量化扫描曾把当前 0% 读为日线 4%，三股都缺日线时仍报告扫描三股。现保留零与缺失，隔离错日、冲突、重复及异常日线，同源两日换手排名和主线日期核验。原交易所名册可用时按批次核对，缺名册则挂牌分母未知。扫描、全部命中分页和重启档案保留同一覆盖计数。普通读取不改评分历史、不持久化扫描，复用现有定时器及收盘预热。未改权重、阈值、正式入口、视觉、账户、飞书、交易、发布机制及权限。原六大策略与本扫描的六条件分开验收。

增量程序为 V6_BO/server.js 和 V6_BO/src/core/{candidate-scan-coverage,market-response-snapshot,v6-matches-snapshot}.js。兼容原未带 scanCoverage 的只读档案，不能据此追认历史完整覆盖。Linux Node 22.24.0，47 个测试文件共 555/555，发布兼容 37/37，npm run check 通过，预检 codeChecksPassed=true、productionReady=false。覆盖市场来源、量化、名册、无浏览器定时捕获、重启分页、通知调度、信号及复盘的隔离回归。实际扫描仍受同日行情和日线可用性约束，未声称全市场零命中、送达或生产验收。原 80 项、452 条及治理不新增计数。

本批继续核对 09.r。腾讯 2026-12-16 的 688981 报价时间为北京时间 16:14:55，成交额 4,478,150,000 元，原始量 37,037,915。旧批量口径按手、诊断乘百，反推均价 1.21 元，已超出 119.11 至 122.58 元的当日范围。沿用原日线 688/689 股单位后为 120.91 元。沪深京六只样本反推均价均在各自日内范围，选股、看板、推送候选与全部命中投影一致。仅为公开历史快照，独立来源、全市场覆盖和生产送达仍未确认。

增量还包括 V6_BO/em.js 与 V6_BO/src/core/{dashboard-view,public-market,quote-observation-view,recommendation-evidence-review}.js。保留原数值、原单位和金额方法，单位明确时提供股数。扫描档案中同源同股同时点同口径的股数或实报金额冲突会留痕，不把估算额作实报，不回填历史。扩大后的 67 个文件共 791/791，含上述 47 个文件，不重复计数。回退时一并恢复上述程序，保留原档案。

同批复现内存逐出及冷启动漏扫。原来仅看 S.klines，零热缓存时后台跳过。现每组至多 12 只异步读取既有 .kline_cache 缺项，不联网、不回填热缓存，核对原接收时点、同股、日期、日线、价格口径、成交量和文件一致性。盘中当日日线沿用 20 分钟限制，禁止以文件时间代替原接收时间。两日换手前 100 在有效历史汇总后统一排名，行情中途换批则不发布。新增 diskHistory、historyStorage 和 historyReceivedAt，拒绝将部分覆盖视为全市场。前述用例包含在最终 76 个文件 855/855 中，发布兼容 37/37，工程检查通过，预检仍不具备生产实证。

隔离压测 5,500 个代码各 95 行、无浏览器和外部连接，冷读全批约 2.6 秒，同批复用约 26 毫秒，热缓存无增加。仅为本机合成负载。发布后仍需核对交易所名册、实际覆盖、缓存时效、盘中换批与响应时间，回退沿用同批程序和档案保护。#1142 已合并至 dev 的 4857ce5，#1143 仅后台、测试和原交接文件。

同批 31.a、30.g 追查原六形态。雷达原先把前复权日线与不复权现价的比较限制也用在了纯历史形态上。V6_BO/src/strategy/opportunity-observations.js 现在只在原三源日线合同、同股同口径、有效原时点和已结算窗口成立时，独立运行原形态算法。V6_BO/src/core/radar-pattern-execution.js 按原回执附带前复权窗口统计。混合口径、撤回、错股、未来数据不放行，原五分支实时比较与通知门禁保留。原 14 条与形态阈值、版本均未改。回退时同时恢复这两个文件。

云端公开历史抽样，腾讯 6 股前复权日线取得 4 股，688981 和 920001 通过原三源链补得同花顺各 95 根，末日 2026-12-16 及收盘价相符。另取 002670、300476 做原计算器与雷达历史输入比对，原先 12 项均因口径未检查，修后 3 次形态命中、9 次已查未命中，逐项与原算法一致。八只旧报价全部无实时资格。另 47 个文件 527/527，含形态、雷达、十四条与机会观察。合计 123 个不同文件 1,382 项通过，兼容 37/37，工程检查通过。仅证明样本和隔离工程结果，不结案生产覆盖、胜率、通知或历史全覆盖。

同批 09.r、41.c 继续处理原 08 异动轨迹。隔离服务按原 setAllStocks 发布沪深京 120 只公开历史样本和 8 份日线，2026-12-16 原时点保留，120 只成交额除股数均在当日高低范围，120 只均无实时交易与推送资格。本次深交所名册环节返回 503，样本来源为原有历史观察名单分层抽样与指定股票，不能外推挂牌分母。

V6_BO/server.js 异动接口普通 GET 只查有效日线，不逐票联网补数或写入热缓存。定时任务与主动 POST 先遍历本地，补采仅用于缺口。按同批行情、日线版本复用完整前 100 条，再按请求裁剪。缓存和超时均区分实际判定、缺少同日有效日线及未处理。编辑角色首次读取从 20,924 毫秒降到 8 毫秒，同批后续 1 毫秒。51 只候选中判定 7 只，另 44 只缺有效日线，不签零命中。手机及电脑尺寸的 40 卡逐卡状态一致，均有 7 张部分未接通，未选股票时 C28 不发起风险查询。22 池未获可签收的当日扫描档案。扩大后的 135 个文件合计 1,467/1,467，工程检查与 37 项发布兼容通过，productionReady=false。仅限受测环境，沿用上述回退，不外推生产耗时或业务完成率。

按最新分工冻结新增 UI 与入口切换，等 Muse 正式交接后再统一联调、发布。核对生产身份、合并 SHA 与累积差量，沿用原独占、停写、完整备份、重启核验和受控程序回滚。检查盘中同批股票、分母、板块日、信号去重、无页面运行及次日复盘回读，异常时保留新增档案和业务数据。当前未发布。

2026-12-17 天枢智策 P0 第二批 · [#168 原任务](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7786908098) · #1142 · FAYO-RELEASE-COMPAT

由 FAYO 续接 dev 50d6059 上的 c15e403。复现手机已选 600001、C28 却查 600000 且证据未齐显示 ready。C24/C26/C28/C40 绑定当前个股，换股或交易日变化丢弃已失效的回执。C28 仅显式读取原模拟账户风险状态，核查股票、交易日、检查项及缺项。C22 沿用原研究账户选择，C17/C38 增加手动读取，C40 同日读取已留存的收盘档案。保持策略、正式交易、实发、权限、存储格式和发布机制不变。

版本 20261217ao，修订 tianshu-20261217-research2。程序差量为 V6_BO/public/nova/{tianshu,index}.html、public/sw.js、server.js 版本常量。浏览器回归已挂接原 CI。Linux Node 22.24.0 定向 96/96、发布兼容 37/37、npm run check、缓存校验、Chromium 360/1440 通过。隔离原 HTTP 服务验证证据不足与模拟账本版本未变，另注入错股、错日、晚响应、空档案、子请求失败进行反证。预检 codeChecksPassed=true，productionReady=false。网关只读身份和状态请求在 MCP 服务发现时失败。未核实生产运行版本，未部署，未作线上验收。

发布前核对最终合并 SHA、现场版本和差量，沿用原独占、停写、备份校验与恢复保护。发布后在真实登录双端选两只股票切换，核查上述七卡的查询、交易日、证据、空值与历史回执，确认自动刷新不提交、无真实推送。异常时走原程序回滚，核对程序身份及账本、配置、历史和新增数据连续性，不用旧数据目录覆盖现场。

2026-12-17 天枢智策 P0 第一批 · [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168) · FAYO-RELEASE-COMPAT

基线 dev d6b9211a（#1140，台账记载已发布）。天枢正式入口 20261217an，前端修订 tianshu-20261217-snapshot1。修复有效 quoteAt 触发 timeText 跨作用域异常，统一刷新、快照与沪深成交口径。复用原市场分布、系统精选、二进三、重点跟踪、复盘投影和后台补采定时器。移除页面驱动的重复补采和首屏设备审批列表请求。交易判定、策略、权重、账户、飞书发送、旧版保留页、授权签名、网关和 Guardian 不变。

Linux Node 22.24.0 定向 85/85，发布兼容 37/37，npm run check 通过。V6_BO 下用原 Playwright 环境运行 node scripts/tianshu-live-browser-check.cjs，360 与 1440 视口通过含时点、宽度、零值、刷新失败恢复及无写入断言。独立以 em.fetchIdxRt 的四行腾讯历史观测进入隔离 server.js，再经 /api/state 和 Chromium 两端核得 12 月 16 日沪深合计 1401739667434 元。此数排除北交所。22 池隔离空档无完整扫描回执，不计生产零命中。完整 CI 以本 PR 检查为准。v6-release-preflight 代码检查通过，生产证据不完整。生产网关发现请求失败，未部署或实发。

按合并 SHA 对比实际运行清单，程序差量涉及 V6_BO/server.js、src/core/{dashboard-view,market-breadth}.js、public/nova/{index,tianshu}.html、public/sw.js。沿用原发布主体、完整备份、独占停写、程序校验及受控复起。核对五入口与真实登录双端的原始字段、交易日、盘面宽度和个股证据，分别核对收盘与盘中，禁止以静态文件匹配签收。异常按本次写前备份保新回退，核验账户、历史及增量记录。80 项、452 条、G01–G22 继承原账。

2026-12-16　FAYO-RELEASE-COMPAT · [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168)　[WorkBuddy 隔离补丁与接收步骤](docs/operations/fayo-release-gates-20261216/README.md)。基线为 PR #1136 的 dev 合并提交 b3fe95a4。补齐此前仅保存在本地的隔离测试差量，纠正旧进程退出遮住新写者的判断，保留原故障与四项隔离结果。原网关五操作、候选摘要、验签、业务包 0fa43dac 及回退路径不变。临时副本正反向均已逐字节核对。新增两项差量测试通过，完整 CI 以当前提交日志为准。仅在临时副本撤回隔离补丁。未授权、未安装、未停写，现网能力仍须原主体实证。51 条延期保持暂停。

2026-12-16　FAYO-RELEASE-COMPAT ｜ [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168) 发布兼容性评估

以 dev 的 5a8a0613（#1135）为基线。原认证入口、签名白名单、完整备份与恢复、连续两次业务更新有效。旧接口缺少逐写者排空回执，回退到旧字节后仍需核验真实进程。仅调整[同一工单的两文件候选](docs/operations/fayo-release-gates-20261216/README.md)及回归。增加在途写入落盘确认、原任务备份续接和旧进程读回。原主体若缺少受支持的排空接口，拒绝进入停写。原签名通道隔离安装与成对回退已通过，[42 项隔离集成](docs/operations/fayo-release-gates-20261216/maintenance.tap)通过。按原工单用专属备份成对撤回，保留新增数据。[首轮 CI](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/49780634876/job/153363403449) 34/35，原回执路径依赖固定工作目录。临时副本按原清单校验后只映射回执目录，保留真实 mktemp 和全部断言，本地 35/35。远端以最终提交为准。

业务仍固定 `0fa43daceee45040cefb0544a737ce0c5d0099b0` 的 1708 份程序。无业务、MUSE、策略、Guardian 或生产改动。未授权安装本次候选，未实发。51 条延期继续暂停。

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

仓库根目录使用 Linux 和 Node 22 运行 `node scripts/ci/release-compatibility.cjs`。私有网关实接差量按原隔离工单补验。CI 结果、合并、生产安装与实际业务验收分别记录。
<!-- /FAYO-RELEASE-COMPAT -->

2026-12-16 天枢智策发布机制修复接续（#168）　仅更新[原维护工单与网关差量](docs/operations/fayo-release-gates-20261216/README.md)。业务发布仍固定 0fa43daceee45040cefb0544a737ce0c5d0099b0。原 R2 管理窗口和业务排空分阶段，修复写前恢复、真实停写核对及重启后验收。Node 22 隔离差量 19/19 通过，含同一网关连续两次业务更新，原签名引擎成对安装回退隔离通过。需原主体确认恢复材料保留期及实际维护能力，未取得本次网关生产授权，未安装、停写、切入口或实发。51 条延期保持暂停。

2026-12-16 最终入口子检查接续：3f主CI16511/16511及后续门禁全过；浏览器77套中9个旧native子检查入口遗漏已仅修地址/回执，9套隔离补跑有效通过，原失败保留。12文件及原资源受限双worker配置独审通过，MUSE运行文件不再改；最终准确头CI待实核，无生产动作、51延期保持。

2026-12-16 历史证据续接：原签认smoke helper恢复e31原文，现行完整天枢启动门禁移至full-server-release-smoke.js，CI两步骤仅换路径；current导航摘要及上层指纹严格接续，原审计/条件/计数不变。canonical保存证据及现行隔离断网启动均通过、独审通过；最终准确头CI待实核，无生产操作。

2026-12-16 入口启动门禁续修：16正式入口完整天枢HTML校验、显式原认证壳全部断言及原5路由/权限保持；原隔离正常启动与禁止出站全流程通过。运行程序未因测试接线再改，准确最终头CI另核；不部署、不重启。

2026-12-16 首发准备更新：用户确认WorkBuddy原通道正常部署，沿原成功流程；网关1.6.8升级、R2核包及协作维护候选退出默认首发前置，不新增运维程序。继承dev e31ce299/已合MUSE与#1133及16506/16506和原浏览器证据。本候选仅使16个正式别名指向天枢、无参数默认真实API，原登录壳保留；版本识别和SW别名随正式入口核验，37/37定向通过。MUSE CSS及body非脚本标记保持字节一致，未生产发布/重启。原归档及九字段按实际核心行情/选股/推送/复盘影响验收，不预豁免；BACKUP_SOURCE_CHANGED仍须由原流程当次一致性备份与恢复门禁判断。完整WorkBuddy单工单指令见docs/operations/FAYO_FIRST_RELEASE_WORKBUDDY.md。51条延期暂停，零新增费用；无新增生产部署授权。

2026-12-16 最终首发接续（覆盖此前代码交付阶段顺序）：MUSE #1125已合并dev fc32f5073b45baedd54660b9e57691c263e1fafa；继承原CI与#168/7759269088、API268/40卡及51条延期原件。当前差量修复TianShu原会话、只读/未知写回执及真实角色，定向33/33隔离验证；生产三待办与合法停写激活缺口仍外部阻塞，详docs/validation/fayo-final-launch-20261216/README.md。独审通过；首轮主CI16505/16506，原VM测试缺真实依赖已补、87/87定向通过，最终准确head门禁及WorkBuddy本包preflight实际回执待，releaseReady=false。最终统一生产方案/授权须必要门禁齐后提出；本轮无生产签名、安装、停写、重启、实发或入口切换，零新增费用；不以旧有限授权代正式发布。

2026-12-16 用户最新开发交付指令（覆盖下方历史生产前置顺序）：立即交接MUSE接续#1125做40卡真实接口代码集成、原UI缺陷修复与双端工程验收。当前不生产部署/网关安装/停写/重启/现场签名，不申请生产授权，不让WorkBuddy重复核查。网关1.6.8兼容维护、归档内存压力/9字段、BACKUP_SOURCE_CHANGED统一保留为最终发布前待解决，GPT责任不转移；51条延期原句不变。当前交付入口 docs/validation/fayo-muse-handoff-20261215/MUSE_TAKEOVER.md 与 CURRENT_DELIVERY.md，历史审计/源码/测试/原件全继承，不重复开发或验收。#1125定版设计不改，当前不合UI、不切入口、不正式发布，零新增费用。

2026-12-16 PR #1131 R2独审续修（未生产执行）：撤回R1生产候选，保留原13项有效证据不重测；R2定向补齐签名中断、原子锁、具名暂存、恢复副本实读及严格验收，新增26项隔离证据。唯一生产payload仍为self-upgrade.js显式补1.6.8、9字节，原版本/权限/白名单/业务配置不变。固定包/独审/门禁与WorkBuddy先行准备指令见 docs/operations/fayo-gateway-168-baseline-20261216。现场原主体签名挑战、可信链锚、证据持久保留及独立恢复条件需真实回执；未齐不得提最终生产授权申请。原两阻塞未代签，51条延期、#1125冻结、不切UI、不正式发布和零新增费用保持。


2026-12-15 归档失败诊断补齐。现有内存门槛和序列化/校验原格式均保持。内存不足错误仅携带校验后的 bytes、stage（read/write）、availableBytes、heapBytes、systemRequiredBytes、heapRequiredBytes，经工作线程回执进入 marketRecovery.lastArchiveMemoryPressure，非该错误、成功及换日均清空。所需量按原公式重新计算，不采信外部阈值，不输出文件路径或原始异常文本。30/30 定向检查通过，包含原150MiB门槛回归、逐字节包合同、历史保留、错误清除及授权。该补丁提供定位能力，未声称现场故障解除。

2026-12-15 合并候选收口。两处后台修复与原交付资料归档组合核验，归档入口 docs/validation/fayo-muse-handoff-20261215/INDEX.md。268 字段、40 卡、接口、误报、字体失败和原 Excel/ZIP/Word 均在仓库。SCOPE_CLARIFICATION.md 已按原要求排除通用强停、全通道开关及额外订阅触发器等非首发任务。原源码与归档分支提交均保留，未重复全仓审计。首发现场行情、归档内存和一致性恢复缺口未签。

2026-12-15 首发增量修复。持仓 HTTP 的 mute、setlocked、add、lock、update 现只接受原合同的布尔字段，拒绝错键、隐式转换及冲突值，拒绝前不保存、不记操作流水、不同步。修复与人工账本投影主实例提交许可成组验。最新备份尝试在 inventory 阶段返回 BACKUP_SOURCE_CHANGED，未产生可签新备份。旧备份隔离读取 4170 数据文件、8 读取器、7 域通过，其余缺证保留。Node22.13.1 原83MB合成归档路径通过，只证版本和字节规模；现场内存失败尚未解除。首发不得签交。

2026-12-15 首发后台修复。人工账本定时投影原先只在派发前检查主实例，工作线程没有收到 authorize 与逐次提交许可。现将 shortline-manual-ledger 纳入写队列及受控写操作，调度器传 researchPrimary，syncManualLedger 在原生写入前沿用 authorizedCheckpoint。新增三条真实 worker/调度反例修前均失败，修后与原账本、模拟结算、撤权和幂等共 46/46 通过。原件不改，临时文件撤销后删除，授权重试可用。准确头 CI 和合并待，未部署，未变更 #1125。现场内存压力仍未解除，首发未通过。

2026-12-15 两阶段发布。#1126 首轮主门禁有五项失败，旧剩余清单未同步和漏选代码历史绑定缺失。本次保留原审核与历史源码，固定原件、压缩包、当前文件和唯一原始审核摘要，同步剩余原句和整项。首发后台先完成实际业务、安全恢复和接口核验，才交接 MUSE #1125 做 40 卡双端集成及联合验收，UI 合并后仅由 WorkBuddy 发布。二期保留独立研究原编号。未部署。

2026-12-15 集中接续。继承 #1124 的 25e7d057，独立差量不涉及 UI 或部署。接管时 dev 00f9 为 48/80、398/452。#1124 仅增加 30.e。其后本组 26.a、30.a 及整项 26 为有限历史研究候选，合计候选 49/80、401/452，余 31 整项、51 条件（29+22）。原 42.b 五日比较未证优势，不登记。见 V6_BO/docs/validation/digital-twin-20261211 下 original-26a-30a-20261215 及 original-42b-20261215。原全量证据校验 1386 路径，未重复已验市场计算。正式结果须逐头全门禁、正常合并与同树核对。

归档写前复核主实例、代际与收盘日，撤权后不替换私档，授权重试可用。漏网学习核同日收盘母池和哨兵事件，空池或写失败不锁当日。/api/preseal 错日池计数未知，封板前发现分子仅同池且有先行证据。隔离撤权及恢复 33 项通过，跨日、失败重试、周末与收盘冻结 HTTP 定向通过。新增发现列表仅描述保留的竞价和哨兵，不代策略全量拒绝样本。未启用新定时器、修改策略、发信或接触真实账户。当前生产 20261205aa 归档内存压力及适用恢复域尚未解除。保持 WB-TKO-08 停写、九文件、适用域、专属完整备份与保新增无损回滚要求。回退仅撤程序变更，保留原始观察、归档和去重历史。#1125 保留，未合 UI、未切入口、未部署。

2026-12-15 14:01 UTC 更新，优先于下文旧说明。开发期间 #1127 已由其他流程合并到 dev a7f1a530bd9df5f5d66b95ae3a923cb4c841f8f0。本次完全继承新 dev 的 public 和原校验，旧控制器锁定 69b8d0490c5220652ecdca2f2a81205809b8bfb42f87db438faf2711f023f7a9，原 3 项版本和恢复字节校验全部通过。#1124 不再包含任何 UI 文件差量。保留服务端两融来源、缺项和历史说明。准确新头须完整门禁，未发布、未切换入口。#1125 仍保留，首发后台通过后统一交接 MUSE，双端联合验收通过合并 UI 后才由 WorkBuddy 部署。

本轮接续 #1124（基线 00f9dbf6，优先于下文旧候选）。按本轮冻结要求，Nova、SW 与 dev 相同，旧恢复控制器仅恢复原 f4efdbb54 字节锁。/api/state 的 external.items.margin.note 从同一公开快照生成，金额原字段仍以元计，历史、部分和合计分开。隔离 D4 13/13，含原 Nova 通用渲染与真实 HTTP 投影，SW e911f3e78a5d。246fa51c 的 Nova 专属展示保留在原提交，不计入此版。原 30.e 仍须本次准确头全门禁合并才登记。#1068 已由 #1108 覆盖关闭。#1125 独立保留，未切换、未部署、未实发。现场 20261205aa 归档内存压力、恢复认证未齐，禁止以此签发生产。回退使用原合并前程序树，保留全部新增数据并独立核对九文件和适用域。

> 已正常继承最新dev00f9dbf6（#1123，验收+0），保留原D1/D2/D4已审修复，不重放旧源或重复preflight。合并解冲后源码树与8c0完全一致，准确新head仅当前回执身份续接；本阶段不发布，等原80/452及MUSE完成后统一最终收官。

> #1124最终必要门禁修复与30.e候选（未部署）：legacy恢复控制器精确原f4efdbb54字节/主页不动；新公共两融允许列随同一次原closing快照封存，旧快照不补金额，全局账户隐私过滤不变。原external_data/server/现有nova market section与SW内容哈希bd24e7fa6dcc必须成组核对，保持原分所/日期/时钟/真零/未知/previousSummary，内部别名不出API。候选48/399，正式48/398直到新准确head全部原门禁/正常合并。无部署/重启/timer/扫描/实发/账户动作，不干扰#1125；最终总审计与发布待原任务/MUSE完成后统一。

> 原 30.e 登记仅追加有限相对成交量研究候选和公开证据，未部署。正式 dev5527 为 48/80、398/452。候选为 48/80、399/452，余 32 整项、53 条件，整项 30 和 54 未签。详原验收目录 original-30e-volume-20261215/REGISTRATION.md。回退登记需同步恢复验收投影、MUSE 与两批当前分组，保留原证据和全部业务档案。
> 本次登记切点 c1605e48 本地 16472 通过、2 失败、5 跳过，远端尚在运行。board 夹具修复 960ee9c6 已提交但未接入本树，legacy 锁修复由策略线在独立树处理。准确集成 head 的原完整门禁及正常合并待完成。未部署、重启、启用 timer、生产扫描、实发、交易或操作账户，无新增费用及运行依赖。

> 原80/452两批必要依赖新组合（未部署）：正式dev5527/#1122继承#1120，为48/80、398/452；本维护验收+0。#1124旧63完整失败保留，新准确head门禁待。部署/回退必须成组核实原17消费者及实际源码闭包、公开研究任务配置、研究路径、通知读侧、em/竞价/日K/缓存/score资格、external_data与原legacy呈现，以及nova app/client/sw公共资产内容哈希e911f3e78a5d。D4 legacy呈现不冒正式nova已消费；通知对账不发消息。
> 单卷12000/单文件100MiB/总512MiB与隐私拒绝保留，完整工程包最多两卷同一准确Git树，旧schema1兼容；不是生产备份或适用18域认证。排除额外preflight/主备翻转/无调用审计及简单提限，原源提交与失败保留，详原验收目录original-rerun-gap-continuation-20261215/integration。
> 未部署、重启、启用timer、生产扫描、实发或操作账户。保护全部journal/通知/冷却/配额/历史与新增事实；原WB-TKO-08九文件/适用18域/权威停写/保新无损恢复及BACKUP_SOURCE_CHANGED失败保持。零新增费用/正式运行API依赖。

> 原80/452两批续接当前源码组（未部署）：正式dev3618/#1120为48/80、398/452，18/18及主16422/16422零跳过、完整browser/覆盖/逐提交成功。下一维护组17个固定consumer及实际原archive/原冻结/原期限绑定、现有研究路径范围接线需完整源成组核验发布；所有新增src/core模块（含容量原薄适配/形态回放）按实际源码manifest核全依赖，不从验证docs导入运行，不只拷三文件。
> 原学习/journal/通知/冷却/配额/账户及全部新增合法事实保留，回退仅对应源码依赖闭包。17工程键不等十五产物实际运行，假设计划回放不认证成交。仍无本轮部署/重启/timer启用/生产扫描/实发/账户操作；原WB-TKO-08准确身份/严格九文件/适用18域/权威停写/保新无损恢复不降低，BACKUP_SOURCE_CHANGED失败与原batch3未恢复保留。零新增费用/正式运行API依赖。

> 原80/452下一组合候选（未部署）：正式dev7089为48/80、392/452；本组六条有限候选48/80、398/452须准确head全门禁及正常合并后登记。学习producer日期/批次、同目的成熟及损坏目标隔离、缓存单位/复权资格和两补跑消费者成组核验；不改模型、训练、校准、阈值或发送。源码/测试/SW缓存哈希同批回退，不触碰学习原档、通知、journal及全部新增合法事实。
> 沿WB-TKO-08准确源码、严格九文件、适用18域、权威停写及保新无损恢复；旧BACKUP_SOURCE_CHANGED失败仍保留。未生产扫描、部署、重启、启用timer、实发或账户操作。13个未注册补跑key在独立树继续，不能称80.p完成；原batch3字节未恢复。零新增费用与运行API依赖。详HANDOFF当前唯一检查点和原编号followup回执。

> 下一组尚未部署：原学习登记源日期和同目的标签成熟统计守卫，及指数/广度与恢复两个真实补跑消费者需与原调用方成组发布/回退。默认日研究不暴露私有原件；4/17代码注册、13未注册单列，仅1次隔离实际指数回调，无生产补跑。精确source-history桥保已合原21audit及旧源码字节，源码变更不改历史结论。仍沿WB-TKO-08完整身份/九文件/适用18域/停写与保新恢复，保护学习/通知/journal新事实，不作真实发送或账户动作。当前正式合并aff5与源检查点见HANDOFF及#168/7730433972。

> 本轮原80/452集中候选已续接dev 9df37edf的第40批A–E既有成果；五组原81条件逐句核对，新增21条有限研究/核查候选及整10/19/47/50，另继承整36候选，候选48/80、392/452、余32整项/60条件分别统计。原文、371已验对象、旧失败及54边界保留；原件时钟/范围/负结果/未知均不升级。准确最终head完整CI、浏览器、提交覆盖、逐提交smoke及正常合并以#168最新回执为准；合并前正式43/80、371/452为历史基线，不借旧f690的16359成功覆盖其browser失败或新候选。原batch3字节仍未恢复，新树重建/可移植保存不冒恢复。未部署、启用timer、实发飞书或账户操作，发布仍须原WB-TKO-08九文件/18域/保新恢复。详V6_BO/docs/validation/digital-twin-20261211/original-scope-acceptance-20261215/README.md。

> 原36当前剩余投影一致性补修：MUSE当前清单同步整项列表/数量，81原条件和历史快照不改；原完整CI失败保留，新准确提交门禁另核。无部署/运行配置/真实账户或通知动作。

> 原36整项继承登记候选只组合已执行的原支持A股隔离/纸面模型证据，不改业务/策略/权重/费用/滑点阈值，不部署/实发/操作账户。候选44/80与371/452（新增整36、0原条件），正式仍43/371至准确候选全部门禁及正常合并；旧39批历史不改，54不动。参见原whole36-existing-proof-20261215回执。

> 独立复核0f的三项阻断已修（SSOT复权口径、无效ISO日期、极端元rows实际五字段支持）。仅原80/452依赖，模块与原调用方成组发布；旧0f主回归16329/16329成功不代新头完整门禁，新独立差量复核待。未部署/启用timer/实发/账户操作。

> 原67/68依赖复核补修：旧锁恢复audit追加使用O_NONBLOCK，防异常FIFO阻塞原守卫；普通文件持久化与隔离历史保留。未生产部署，最终新head完整门禁另核。

> 本次第40批A/B/E集中接入#1117（C/D已合dev继承），发布/回退须包含新增模块、原调用方及实际资产哈希，不能部分复制。旧源码签认字节与两audit保全；最终准确head门禁待，仍未部署/启用timer。方向核对及原编号见docs/validation/fayo-original-rerun-consumers-20261215/SCOPE_ALIGNMENT.md。

> 2026-12-15 集成续接：集中#1117接入dev f6767a03（第40批PR-C/D），两个原件补跑消费者与schedule需成组发布；感知/落账均核底层字节，变更不推进状态。准确新head门禁待，未部署/启用timer/实发/账户操作。只读preflight虽九文件通过，但18域认证false；新备份尝试BACKUP_SOURCE_CHANGED失败，旧备份保留，不能代发布恢复证明。正式43/80、371/452未增。

> 2026-12-15 原DTL补跑登记后续（未部署）：资金/极端市场2个消费者实读字节绑定的私有原件，缺输入或不符时failed不推进状态；其余15个key仍未注册。新增dtl-original-market-consumers与dtl-rerun-schedule调用方成组，依赖同批原私有收盘读取；配置不注入代码。原timer未启用，正式验收无增量。见[本批](docs/validation/fayo-original-rerun-consumers-20261215/README.md)。

> 2026-12-15 原15条件研究消费续接（未部署）：原复盘接冻结评分/重复推荐，原日研究可选私有市场原件，极端/状态/恢复保未知与单位范围，80.j实读及80.p原件身份绑定。研究模块、workbench/CLI调用方及current绑定须成组发布/回退，保留全部原始journal与新增事实。准确head完整门禁待；不增正式验收，43/80、371/452保持。见[本批行为与真实原件边界](docs/validation/fayo-research-consumers-resume-20261215/README.md)。

> 2026-12-15 #1112（未部署）：组合22.b/30.c/30.h有限证据边界，代码及研究消费者须按同一准确head成组发布与回退，保留旧档案。当前仅候选、正式验收43/80和371/452不变；原batch3未恢复，第40批未签，完整远端门禁与独审另核。

> 2026-12-15 原30.c/30.h可移植候选（未部署/未最终门禁）：资金恢复拒绝乱序/非法日历及冲突、无效或未来原件，未知证据不再进入研究候选；保持原QS阈值和研究边界。check、27/27关联与原台账校验通过，不代全量。仅新隔离树/补丁，不应用原缺失工作树。发布/回退须成组，保护全部原件和journal。见[修复与恢复检查](docs/validation/fayo-capital-evidence-portable-20261215/README.md)。

> 2026-12-15 原22.b证据边界修复（未部署）：研究分类拒绝未来交易日期及早于资料日期的首知；无效或重复原件不再剔除后签分类。原调用方与研究模块成组发布/回退，保留全部原件、journal和新增事实；不改正式策略或权限。专项51/51与check通过，完整准确head门禁及独审仍须另核。正式43/80、371/452不变。见[证据与恢复缺口](docs/validation/fayo-rebound-evidence-20261215/README.md)。

> 2026-12-15 DTL 第 39 批，未部署。[#1107 已合入](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7712054171) dev d3f7b66d5513980349d8d29aabe08997ca6ae7f4，受测同树 747a6ce0fec741a19c96443af6cac434cd0f8083。此批沿 BO 原研究工作区、nova 研究进化视图与 sw、工作台和策略回放 CLI、原 B02 证券历史规则调用方、Web 源码镜像及分析包成组核验。Web 两次构建一致，analysis.bundle.js SHA-256 为 7f129ef68e5499a9586d589fd01afd92a48514a396f7f3d6ad32dbed55dc3242。阶段关联 1,324/1,324，独审 362/362，Chromium 18/18，Web 43/43，原价限独立比对 5,040 次一致。完整远端门禁、合并与正式计数查 #168，详见[逐条件与先前失败](V6_BO/docs/validation/digital-twin-20261211/capability-acceptance-numbered-batch39-20261215/README.md)。
>
> 本批未改部署入口、正式推送、交易、生产权重或权限。回退时沿原入口成组恢复本批前已核准应用及配套静态资源，保留新增事实、journal、冷却、配额、账户与通知原件。03:15 北京时间只读网关进程 20261205aa，入口 SHA-256 为 77a483eb401f82fc811df5efd7528c2c7830452f7921f9331c25a400f70d348b。单入口一致，整程序载入身份未证。九文件及依赖只读预检未停写，待 OPS 与主 Codex 沿 WB-TKO-08 核准目标源码、适用 18 域、外卷、通知原件、权威停写与保新恢复。未发布、未重启、未实发。

> 2026-12-15 北京时间，#1107 续接 #1104 已合 dev 3b5d1afe。DTL 43/80、369/452，未签 37 整项、83 条。候选继续沿原 server、core、私有 journal、研究 worker 一组发布与保新回退。旧通知回执和占位不清空，风险缺档后旧原件不重发，模块被拒回退，雷达按原有界完整档恢复。复盘跨档核对冲突，缺日历仅凭可复验原窗保留，生产者新结果按日历哈希共用 sessionWindows，旧档无完整窗口不推断长窗。研究读锁、登记权限、输入预算和历史截点回查。历史 92a6a68d、7edf8996 两次 verify 的 evidence 均通过，实际 409 与并发失败保留；恢复 290/295/300 秒原预算。阶段专项 324/324，后续新增边界单测和完整门禁按 #168 准确头回执。只读预检限九文件与依赖，未认证 18 域；未部署、未重启、未实发、未动账户。以下旧时间点保留。

> 2026-12-14 DTL 恢复集成（未部署）：#1104 实际包含数据、质量、运维、选股、通知及 nova 状态卡补丁，基线 dev5721255d / head2c28ad49；接续修复显式未命中旧确认残留、封存摘要历史时点过滤及补跑超时重复分发。相关91/91、49/49及check通过，准确组合完整CI/浏览器待；正式43/368与候选43/369分列，14.a只按原proofLimit登记。沿原发布入口及唯一主体，成组发布/回退相关源码/组件，不删任何私有journal、原件、冷却/配额或用户数据；超时未知副作用保审计阻断。未部署/重启/启用定时器/实发/交易，零费用/API零运行依赖。详[本批记录](V6_BO/docs/validation/digital-twin-20261211/resume-integrity-20261214/README.md)。下方暂停/旧计数均保留其历史截点。

> 2026-12-14 DTL切片C2（未部署）：正式readiness入口`systemReadinessFor`经环境变量`V6_DTL_RERUN_CONFIG_FILE`指向同一私有factor-research-agent配置、复用#1093`dtlRerun`段与证据原件信封传`dtlEvidence`进`buildSystemReadiness`（未配置/原件缺失=waiting、配置/段/原件损坏=invalid-receipt失败关闭、不抛错不写盘，状态`dtlEvidenceStatus`白名单披露）；检测投影#1079进`workspaceView.detectionSignalIntake`实际消费（生产者为原`readPickReviewResearch`对照案例/假设草案/跨日诊断，asOf有界、只读、pending QS/C裁定、不登记不晋级，阈值未声明保持unknown拒绝），导出同步携带。验收不变43/80、357/452；零费用、API零运行依赖、不改正式策略/权重/阈值/权限；部署与生产归主Codex，模板仍未部署。

> 2026-12-14 DTL补跑调度真接线（模板未部署）：原定时入口`factor-research-agent once --apply`经私有配置可选`dtlRerun`段接计划→journal落痕→分发→封存结果→复验据→推进状态闭环（`V6_BO/src/core/dtl-rerun-schedule.js`）；失败/缺消费者不推进状态、下一轮只重试未完成key、已完成key同计划不重分发、attempt落痕与中断失败关闭；证据缺失只阻断补跑并在事件/status心跳真呈现`dtlRerunStatus`/`dtlActualDispatch`。消费者注册表`DTL_RERUN_CONSUMERS`当前为空，待DAT/C/QS原消费者代码注册后才真分发，注册前不冒充已运行；调度模板仍未部署、部署归主Codex、不用GitHub Actions跑私有配置。验收不变43/80、357/452；零费用、API零运行依赖、不改正式策略/权重/阈值/权限/生产。

> 2026-12-14 DTL切片D（未部署）：factor status只读CLI心跳入口（`factor-research-agent.js status <私有配置>`，零写入、拒绝--apply、阻断/失败退出码2，npm `research:agent:status`）；调度模板入仓`V6_BO/deploy/dtl-research/`（systemd service/timer+cron示例，明确未部署、部署归主Codex，不冒充已运行）；`executeDtlIncrementalRerun`新增计划/结果journal落痕、消费者注册映射`dtlRerunConsumerMap`、成功/失败证据封存与重启幂等（已封存不重分发、中途崩溃失败关闭）。当前无生产调用方传`dtlRerun`证据/消费者，自动补跑未宣称生产运行，待DAT/C/QS接线。验收不变43/80、357/452；零费用、API零运行依赖、不改正式策略/权限/生产。

> 2026-12-13 最新用户指令：本线程仅安全收口#1066并交Muse，完成后停止新增研发，不操作生产。正式基线42/349、候选42/356；最终准确合并与完整CI以#168实际回执为准。见[Muse完整交接](V6_BO/docs/validation/digital-twin-20261211/MUSE_HANDOFF_20261213.md)，原80/452、全部失败与余96原条件保持。此前“继续/暂停/未运行准备”等段为历史截点，不代现行授权或已完成实验状态。

> DTL第33批仅文档/验收有限继承与原14未运行工具准备：正式#1065/c487 42/349、登记基线a72候选351；新5条10.b/18.b/23.b/44.b/c候选42/356、余96，原14.a/b不签、Node/API/统计/独验/测试0。原452/351对象/全部旧audit/失败与C/D/QS/A边界不动，目录200/资产1157；没有生产部署、正式策略/权重/权限/账户/通知变化，旧12/12停止仅历史、原80持续执行。投影/提交及准确新源受限唯一组/最终组合门禁由root统一接续，不借a72旧绿灯。见[batch33](V6_BO/docs/validation/digital-twin-20261211/capability-acceptance-numbered-batch33-20261213/README.md)，零费用/API零运行依赖。

> DTL原80/452第32批：正式#1065/c487为42/349，准确674f全25门禁/主15819/15819/browser及正常双parent/tree已核；本批80.f报告/80.h风险与案例库有限方法候选42/351，不签28.a优势、整80或生产认证。原349对象/452/失败不动，research36静态合同2文件运行0/31.b未验；catalog194/资产union1131同步，源码/策略/权限/账户/实发/生产部署均未改。两私有保存包只继承size/SHA/证明范围，不复制私有引用、整日志/源码包或冒跨机恢复；本批仅必要projection-only，root后续一次准确组合门禁/正常合并。见[capability-acceptance-numbered-batch32-20261213](V6_BO/docs/validation/digital-twin-20261211/capability-acceptance-numbered-batch32-20261213/README.md)及[保存范围](V6_BO/docs/validation/digital-twin-20261211/capability-acceptance-numbered-batch32-20261213/private-preservation-summary.json)，零费用/API零运行依赖。

> 2026-12-13 DTL最后静态artifact资产：原生390/1440双宽13.0723秒exit0，精确12ID/360字段、148源pins/5文件及原断言保持；artifact2935247B/SHA508272…e3b9。首CI及本地依赖前启动失败保，原锁缓存0安装/下载。只补安全回执和原staticcheck源码，catalog189/full-union1118双索引同步；audit31历史188/1116及全部条件不改，候选42/349/余103、正式41/343不变。局部QA不代同1065最终准确HEAD完整门禁/正常合并或生产；一次projection-only、无新业务/测试，继续原80/452，零费用/API零运行依赖。

> 2026-12-13 DTL第31批：原48.b有限实质替换差异1条→候选42/349、余103；正式仍41/343，#1065准确6622主15819通过、首轮browser因artifact固定7/实际9失败保留；root将本批正常merge入同1065后统一准确全门禁/合并，不先合42/348。全组原/修正独验exit1、600050一处未诊断atom差异和全部失败保留，三股完整原值copy-only，不支持优化或正式采用。原consumer12/360旧9字面保持，本地4/4、UX10/10、四视图43.2415秒exit0/10片已看不代最终新HEAD门禁。31两hook覆盖丢失与PIT缺数分列未签；catalog188/full-union1116双索引同步、原348对象/452/旧audit不改。本登记仅一次projection-only，持续原80/452，无生产/正式策略权限改变、零费用/API零运行依赖。详NUMBERED_ACCEPTANCE_20261212.md。

> 2026-12-13 DTL本批actual资产对齐：正式41/343、分支42/348不新增验收，原452/accepted对象/旧audit及全部失败保留。dated准确bbac12/12仅pure一致性/full拒入，合格backtest正向0/制度pending；四股六风险Node4/4而独验178差异仍exit1，7点诊断只复现；只两股各3000状态/90组matched出版。原成果consumer9/270只是脚本断言、旧7字面不变；本地合同4/4、UX10/10及四视图39.266秒exit0/截图已看，原raw缺项/首失败保留。catalog185/full-union1085双索引同步，本次仅projection-only；准确最终HEAD全门禁/正常合并另核。阶段收口后继续原80/452，无生产/正式策略权限变动，API零运行依赖、零新增费用。见NUMBERED_ACCEPTANCE_20261212.md。

> DTL原43有限方法：准确d3f54e92新3控制实际全过（5unknown/loss0保），旧L33关系分别继承，经独审第29/30候选42/348，正式dev仍a5f3的41/343；新准确全门禁/正常合并另核。四股六风险首次扩样准备已双审，不重算原标签；按日规则薄入口12控最终准备。零费用/API零运行依赖，无core/正式策略/权限/生产改动，持续原80/452，见NUMBERED_ACCEPTANCE及#168/7665546846。

> 2026-12-13 DTL连续执行：dev#1064/a5f3准确全门禁及实际父树已核，正式41/343；第29批32.i/43.d仅继承已有有限证据候选41/345，新准确组合门禁/正常合并另核。原人工背景保存、四股六风险首次扩样、隔离按日规则预检准备中，未运行不预签；不改core/正式策略/权限/生产，零费用/API零运行依赖。接续原NUMBERED_ACCEPTANCE与#168/7665546846。

> DTL价值收口：#1061准确09fe19检查+smoke/主15819/browser成功，正常合3665同树ae40，正式41/341。原111保留，新的人工26不启动、1052隔离延期保源；f55两个专属空轮询已原SIGTERM退出码0且原74记录保留，未操作生产。交C/完成全系统体检与闭环修复线程融合、UI卡片与独立上线验收；生产安全原门禁不豁免。完整VALUE_CLOSEOUT_20261212.md；零费用/OpenAI API零依赖、无正式策略/权重/权限变更。

> DTL：#1060准确70479全31检查+smoke/主15819/browser成功，正常合aa2c，同树8539；正式40/340。后续第27原64结案候选41/341与原40隔离同tick opt-in接线已准备，真实正向缺数/40a不签。新组合完整门禁另核，f55不升级，无生产/正式策略权限/账户/实发变更，零费用/API零依赖。

> DTL接续41/341候选（新整64）；dev#1059正式40/336，#1060 40/340主15819已过/browser自然继续。原40隔离thin consumer/同monitor显式opt-in工程完成并独审，真实正向缺数/40a不签，f55不启用。准确新组合原门禁另核，零费用/API零依赖，无生产/正式策略权限/账户/实发变更。

> DTL：#1059准确7517全32检查+smoke/主15819/browser成功，正常合9445，同树f228；正式40/336，后续26批候选40/340准确新门禁另核。47原市场/板块export已有，entity消费缺口交C/QS，原失败与partial保留。无生产/正式策略权限改动，零费用/API零依赖。

> DTL：dev#1058/9d05正式39/330；#1059准确7517受检40/336主15819已过、browser在途。后续26批4条到候选40/340，原47 HTTP四显示机制已实际核、两旧失败保留，真实市场/生产均不冒签。40a标签组未跑，原feature补跑工程盘点中；零费用/API零依赖，无正式core/策略/权限/UI/生产改动。

> DTL #1058准确8268全部38检查+smoke/主15819/browser成功，正常合9d05f3fb，正式39/330。后续原24六条各自有实证→候选40/336，唯一组partial/exit1/额外hold控制失败保持，新准确门禁另核；无生产、策略权限/UI源码变动，零费用/API零依赖。

> DTL后续21–24批12条件已核候选39/330，新增05/06/07/29/72整项；dev正式仍#1057/2248的34/318。实际官方档案8方向/6切片独验0差异，47两展示失败保留未签。准确新头门禁及正常合并另核，无生产部署/策略权限修改，零费用/API零依赖。

> DTL #1057准确2c全部24检查+smoke、主15819/15819及browser成功，正常合2248243b，正式34/318。后续原05/06结案接续36/321，准确新组合门禁另核。原47展示启动失败保留未签；既有合法官方档案新研究静审中。无生产部署/正式策略权限改动，零新增费用/API零运行依赖。

> DTL #1056准确b2全部20检查/主15819与browser成功，已正常合d0004307，正式24/280。后续15–20批38条件/10整项至34/318，同一准确新组合门禁另核。39a唯一人工内存反事实已实跑独审，35d原规模风格研究直接继承，不改正式core/策略/权限或C接口；未生产。

> DTL原第15–18批共36独立条件继承原证据，后续32/80、316/452已独审登记。dev正式仍20/267；#1056准确b2主15819/15819通过、浏览器另核，后续316准确新门禁/合并另核。原39a隔离反事实工具准备中，未启动业务/未改正式接口；当前f55不升级。

> DTL #1056原528b主15819项中15818通过/1交接检查点超4000字符失败，原日志完整保留；本次仅将4413字符原正文移历史，当前入口376字符，原5控制通过、阈值/测试/业务未改。新准确头完整门禁另核，未合并或生产。见V6_BO/docs/validation/digital-twin-20261211/handoff-checkpoint-20261212/receipt.json。

> 2026-12-12 DTL原编号继续：dev已合1055正式20/267，#1056准确528b冻结受检24/280；后续15/16批仅继承原e10实际证据，新签25条至30/80、305/452，新增34/37/38/57/60/68。各原条件自行闭合，原452字句及audit parent链不改；39a/47h等未满足独立挂，不用warning冒退出决策或空循环冒未知样本。未重复实验/市场/原旧测试，准确后续完整门禁及合并另核。原C/QS/D沿NUMBERED_ACCEPTANCE_20261212.md复用中文与原消费者；零新增费用/外部AI API零运行依赖，无正式策略/权限/生产改动。

> 2026-12-12 DTL原80/452验收优先接续：#1055准确80621b1c全部27检查、per-commit smoke、主15807/15807及完整browser成功，正常merge3cd4230c、树81093eea一致；dev正式20/80、267/452。后续13条至24/80、280/452正在逐批登记，新增03/65/66/74，准确组合门禁与合并另核。实际虚拟时钟连原startMarket/阶段timer，最小falsey故障修复保红→绿；一组人工quote/原回放/原判断知识负载完成、无真实收益；前端隔离及版本退化原有效证据直接继承。不改正式策略/权限/生产，API零运行依赖、零新增费用。原全部失败/452原文保留；36.h交C/A、09.a用途许可待DAT/C，其余数据/周期各自挂起。接续V6_BO/docs/validation/digital-twin-20261211/NUMBERED_ACCEPTANCE_20261212.md。

> 2026-12-12 DTL：#1054准确ddee24检查/主15807及browser全成功，正常mergeb8ca4d4e、同树f404aab8；正式17项241条件。后续第11/12批26条至20项267条件，新增56/61/70，必要新头门禁另核。1次隔离五故障组、旧正触发/原量观察及候选说明；无正式源码/策略/权限/生产改动。原36h规则归属交C/A、09a来源用途待DAT/C，不泛挂其他条件。入口V6_BO/docs/validation/digital-twin-20261211/NUMBERED_ACCEPTANCE_20261212.md。

> 2026-12-12 DTL原80/452：#1053准确18ab全部25检查、主15807/15807及完整browser通过，正常merge9e25c463、树586cb699一致，正式14项175条件。后续独立验收批次5–10共66条至17项241条件；不改运行/策略/权限/正式UI，无生产部署，准确新头另走必要门禁。续接V6_BO/docs/validation/digital-twin-20261211/NUMBERED_ACCEPTANCE_20261212.md。

> 2026-12-12 继承最新dev342e3fac/#1050/21e20862。管理员已删除旧OpenAI Secret并页面回读，原403仅保历史，不再阻塞；本次仅交接与边界说明文档变化。原82项、check及原生浏览器结果有效继承，最终准确头门禁另核，未生产。

> 2026-12-12 收口组合am，继承devc79a5a67、预测73d58ca7与布局2883a4f0。82项、check、零API审计及真实冻结预测UI通过；原布局组合浏览器在途，完整门禁按最终准确头。已停止扩查，成熟合并后交主Codex统一发布，未生产。

> 2026-12-12 ACC-FINAL-04 / 原17/18、QS44研究工作台，20261212am，基于fa623f15。真实HTTP/worker复现保存、恢复在途新草稿被覆盖及旧GET倒降版本。现只确认提交快照，后改布局/未添加分组模板/焦点保留；旧恢复不盖新回执，版本单调，后续再存用已确认版本。滚动另标提交快照与本机位置，CAS/历史查询/原档案不变。原演进浏览器整组及9宽度双主题先过；末次恢复/焦点/撤权卸载增补390/1440双主题、71项/check/context通过。准确组合全门禁另核，未生产或改后端协议，可撤本提交。

> 2026-12-12 原F49.2/QS44预测评测，承7b8e。原显式失效、首标签/历史前缀、旧档案及原reason保护保留；补原CNY与同provider来源准入，父/bar/quality的USD和异源8类16控制先失败，末次原71/71、check/context通过，继承原139。字段可缺，正常币源及原指纹深比不变。仅本缺陷收口，无新算法/外联/生产；最终组合另核，可撤本提交。

> 2026-12-12 原F49.2/QS44预测评测，基于fa623f15。8类父/子quality及完成/时点声明在原store→freeze→workspace均真红，另2历史反例保留；现复用原门禁拒绝失效输入/标签，保持原指纹、reason、首标签及历史前缀，正常未认证观察照旧。相关139/139、check/context通过，无外联/生产/新算法；可撤本提交，最终组合另核。

> 2026-12-12 最终候选正常继承DTL #1049/f2a54a8d和API边界#1050/687e6aaa，未代改两线源码或复跑市场实验。独立静态复核无阻断，新组合零API审计/check通过；DTL原消融失败与自然pending、C历史Secret403未核清分别保留。全部原提交/门禁及失败留存，准确组合CI另核，未生产。

> 2026-12-12 强制外部API隔离：正式系统及数字孪生运行模块不依赖OpenAI API。原4 API开发工作流已禁用；#1047未合并已关闭且删分支。本候选只撤仓库内旧开发器与豁免、加强防重新接入门禁，业务源码与生产无变。说明见EXTERNAL_DEVELOPMENT_BOUNDARY.md；外部工具/依赖/私有账本不进发布包，回退不得恢复违约入口。

> 2026-12-12 原研究工作台组合，继承#1048/3def、a04b093a多期限、2bf1e948撤回结论、79a8e98b串股及dev83a75c22，版本al。新75/75、check/context，原discipline整组含三个实际原生helper通过；SW保新只读资产，门禁按最终准确头，未生产。

> 2026-12-12 ACC-FINAL-04 / 原17/18、QS44短线研究工作台，20261212al，基于3def7564。原真实shortlineJob到原host复现慢同步后正文、回执和联动串股；现按提交标的接纳回执，本页接受目标与输入草稿分开，中文标未同步，联动及后续自动读保持同股。仅失效选择不再409重试，当前目标原2次重试和其他保存兼容。旧原生反例失败，新1440/390含真实CAS、撤权/卸载/编辑保护、32项/check及原discipline整组通过。未改全局选股、API、策略、生产或历史；准确组合门禁另核，可撤本提交。

> 2026-12-12 ACC-FINAL-04 / QS44日常结论，基于3def7564。原撤回观察曾被显示同期方向，store→workspaceView两反例先失败；现复用原失效声明核验父/可选quality，失效保未知与原来源，不回旧正常值，行业方向同步受限。原有效方向、独立筛选及历史前缀保留，相关55/55、check与context:resume通过。未改协议/策略/原档案，未部署；可撤本提交，准确组合门禁另核。

> 2026-12-12 原F49.2/QS44多期限消费者接线，基于#1048/3def7564，20261212ak。原model-forward-evaluation→workspaceView.horizonContexts现入实际前向评测，逐封存预测/期限分开，待到期/缺价/重复/核验未知在折叠摘要可见，保原hash/历史截点；显示最多六位价格小数，不改模型数值或方向。原store→freeze→workspace→UI同例旧缺面板、新1440/390及9宽度双主题、键盘无写入通过，57项/check及原discipline整组通过，独立只读复核已修折叠缺项。无模型请求/新采集/通知/交易/生产；最终组合门禁另核。

> 2026-12-12 #1048准确组合继承dev f74fd567、DAT #1046/b9dc320f及本线E05/抽屉原提交，版本20261212aj。48项交集、check和原pending原生浏览器整组通过，未重采原件/重算DTL。#1045旧失败头仅随已修复祖先进入，最终完整CI/逐提交/覆盖/浏览器仍待准确头，不借旧绿灯；未部署。

> 2026-12-12 ACC-FINAL-04 / 原17.04–06、18.02，20261212aj，基于d399af09。个股抽屉缺原取得时点不再借页面时钟称最近收盘，保留原日线和值并标未知/异常；qfq/hfq和旧forward/backward正确标复权口径，显示原取得时点。有据收盘、盘中原参考与切股/关闭序号继续。原klineObservation输出到实际Drawer的旧断言失败，新1440/390及原pending核验五场景、相关36项和证据16项/check通过；未改API/策略/生产/实发或原档案。准确组合门禁另核，可撤本提交。

> 2026-12-12 ACC-FINAL-04 / QS44原Stage4 E05消费者，基于d399af09。原冻结候选交互工具返回unknown仍被标比较完成，原pipeline反例先失败；现仅原工具ok可计完成，未知保留原result/reason、冻结指纹与来源，不生成增量分值。正常已评估且训练未入选照旧。29/29、check通过，未改原算法/协议/正式权重/通知/交易，无市场实验重跑；E06仍缺匹配原事件概率，不编造接线。

> 2026-12-12 DAT-01/02 #168/7648705824，继承已合 #1043/#1044 dev5d183adc。官方原件含 SSE2373名称、BSE359、SZ2906及退市213（A190/B23），2026研究日历242日、4份席位40行。原消费者实跑及30项通过，继承DTL#1035/f74fd后37项组合及check通过。见原数据目录 real-intake-20261212/README.md；C/DTL/QS接入，未部署，422未证实恢复。撤本程序保全全部原件。

> 2026-12-12 #1045原stage2门禁49≠50已复现。撤回日期现保无OHLC缺口及原声明，独立有效来源优先；均线/因果历史与相对收益在缺口重启，admitted/real仅有效行、gapRows另列。原stage2断言未改；原350/350及末次37/37（重叠）、check通过，无生产或实验重跑。

> 2026-12-12 原CORE-DATA-01/422资金回执消费者，20261212ai，基于#1045原组合与c0fd068f授权写入。pool/bigmoney原调用成功和失败均显式取非枚举coverage；仅本地存原规范行/回执与原适用代码和消费者。已有worker及原提交前授权复核，8份各2MiB有界待存、64条内存状态，忙时短重试不增加行情请求。queued不冒archived；原件沿原2000条/128MiB限额保存，超限/权限变化如实，停机前未确认的待存不签已留存。默认私有data/fund-batch-archive，可用V6_FUND_BATCH_ARCHIVE_DIR指向原受控分区；无历史名册N=null、资金原时点缺失T=0不变。相关111项、原适配器到真实worker成功零值/失败回执和前版链接、9屏宽深浅三状态键盘核验通过。未生产/实发/交易，不认证原资金恢复。

> 2026-12-12 ACC-FINAL-04 / CORE-DATA-01资金原件消费者，基于6e9e55da。原fund-batch-archive增加可选beforeCommit，沿data-archive-append传原store锁内及发布前复核，CLI兼容/限额保留。原worker新增受权写动作和摘要白名单，撤权/换代403、版本竞争409、坏回执/私档固定422，不回显原件或路径。原两负控先失败，最终67/67、check通过。未部署/采价/实发/交易，组合门禁另核。

> 2026-12-12 ACC-FINAL-04 原范围组合，继承dev5d183adc和DTL原#1035/1bb692f3（其三原完整门禁成功，不改原实验）。本线d7173c40 K线完成消费者、2f287e0f撤回资料隔离、1cbb42f9原生导入竞态已正常合并；版本20261212ah。各原红/绿证据保留，针对98/192/21项不累加。组合check、26项交集及原discipline浏览器含新增导入回归通过。只按最终准确组合原全门禁合入，未部署、实发或交易；生产和完整市场条件仍单列。已合旧检查点原文保留同文件历史区。

> 2026-12-12 ACC-FINAL-04 / 原17.05、18.02、QS44研究交互，20261212ah，基于5d183adc。原生研究档案导入文件会解锁在途后台操作并作废原回执，旧同一原生浏览器反例失败false≠true；现文件解析独立序号，保留后台忙状态和回执，清除/读档/卸载取消晚到解析，写入口拒绝重复点击；已完成导入在同输入偏好回执读回后保留。实际合成W档案/偏好写者到Chromium1440/390及原discipline1366/390通过；未触生产、实发、策略或用户历史。准确组合门禁另核，可撤本提交。

> 2026-12-12 ACC-FINAL-04 / QS44原研究进化消费者，基于5d183adc。修复evidenceBars与随访/持仓路径接纳撤回资料，复用原declaredObservationProblem；可知撤回先按身份隔离，父级空价撤回按来源/证券/原交易日保留阻断，前截点不倒改，教学分区保留。原3组反例先3失败，最终192/192、check及context:resume通过；另源正常资料保留。无采价、实验重跑、晋级、通知、交易或生产操作，按原组合门禁合入。

> 2026-12-12 ACC-FINAL-04 / DAT-FRESH-15-01 原消费者。基于dev5d183adc，klineBackfill缓存核对和写回前复用原dailyKlineResearchEvidenceValid，盘中末行、未来/冲突取得时点及显式未完成不再因文件mtime新而进入学习。失败沿原持久预算重试，保留旧文件与全部来源。两反例旧失败，修后相关98/98、check通过，无新增源/预算/定时器/生产。完整缺日/PIT及市场效果仍待原数据，不虚签恢复。

> 2026-12-12 ACC-FINAL-04 / 原11.01–08 #168/7644084564，基于dev640dce0e。收盘长消息原先会静默舍弃昨日成绩；现超限保留原题头和成绩单，行情摘要明确转面板，逐股完整行按18500序列化字节预算截取并给出省略数。短消息原文不变。原反例先红，修后56/56及check通过，无额外消息/发送/网关/策略/持久化改动，未部署或实发。准确组合CI另核；可反向撤本提交。

> 2026-12-12 #1041 原组合修复，沿本 PR 20261212ag 未部署。#1039 浏览器 48934112849 在复盘原始读数直属层级失败，继承的 4972783d 隔离重现 0≠1，现保留同级段落和图表，不改原门禁。原 fayo-review-linkage-browser.cjs 1440/390 全链、逐日图和区间键盘及9宽度两主题、52/52通过。仅按含此修复的最终组合头合入，前置旧头保留失败记录。

> 2026-12-12 DAT-01/02、DAT-FRESH-15-01 #168/7647891834，640dce0e 上隔离复现 klineBackfill 漏内部缺日与早盘末行。只读 audit-kline-cache.js 复用日历与历史名册。95 项、check 通过，见原数据目录 CACHE_COVERAGE.md。C 负责正式接入，未部署或改版本，回退仅撤程序保留历史。

> 2026-12-12 ACC-FINAL-04 / #168 原06.06、09.03–06，20261212ag，继承 #1040/0215aba3，未部署。编辑端机会雷达用原信号和流水列同股已匹配、缺项、按信号去重的同范围飞书受理、触发至登记耗时及原固定拦截原因。原引用自相矛盾不认领，未知时点不借同股时间。691/691、check、原隔离 HTTP 日志和真实 Chromium 1440/390 编辑及只读通过。只读展示，未改网关、写入、重试、策略或执行，不把网关受理当作用户收到。可单独撤本提交，待真实接收材料。

> 2026-12-12 ACC-FINAL-04 / #168 原10.06、10.07、11.03/04及QS44，20261212af，承接 #1039/4d8fd377 和已合入的 #1033/2a63f7a0，未部署。选股复盘按原完整同源日线展示入选后首个交易日至各期限的最高最低、相对原价的最大有利/不利变动、首次触线，缺失/冲突/公司行为未核不推算，保留原历史回执。收盘成绩单用原本地指数，原时点和目标日均匹配才给百分点差。相关167/167、check、隔离worker到Chromium 9宽度双主题与键盘通过。未签真实行情、个人持仓、入选当日盘中、板块相对、自动实发或完整10.06，不涉及生产或交易。按原组合门禁合入，可单独反向撤本提交且不改私有档案。

> 2026-12-12 ACC-FINAL-04 / #168 原候选资金与逐日复盘组合 #1039，沿用 20261212ae，未部署。#1038 首轮 CI 的原审计要求保留八字兜底完整语句，已先排资金冲突、再运行原双否决、同序排序与截取，扫描分母不变。新增真实分支执行回归，相关 30/30、_test_logic_audit、_test_sort_slice、npm run check 通过。额外 _test_bazi（含已不存在的 _publish.py）、_test_gate_unknown 旧版页面等断言在 7d2d7916 复现相同失败，未改断言。只按原组合门禁合入，撤回按合并逆序，不改生产、交易、私有记录或独立执行线。

> 2026-12-12 #168/7644084564 原 QS44 13/14/31/32、REV-01，基于 e8675d96，20261212ae。原五期档案和同组完整日分布增加按入选日展开的对称涨跌图，两侧分母独立，未到期/缺项留空，按日期查看分母和未扣费均值，完全复用原档案与截止时点。原始引用截断不参与统计，单组最多 20 个入选日，无新请求或调度。局部72/72、npm run check，隔离原工作进程至 Chromium 4宽度双主题、中央组实测键盘与窄屏通过。未发布、未作有效性或真实设备认证。仅回退本次展示与字段，不改档案。

> 2026-12-12 #1043 继承 #1042 与 #1044，组合 176 项、check、原强停续算复验通过。DAT-02 #168/7644533371，承接 21794bae，1ebe916c 后追加真实子进程强停续算及残留暂存上限，120 项和 check 通过。原 422 资金适配器的规范行、分批回执及同日名册与消费者存入原私有追加链。117 项、check、隔离启动通过，脚本 audit-archived-funds.js 见同一 ARCHIVE_OPERATIONS.md。原现场未复验，不改正式入口或版本，撤程序保留私有档案。

> 2026-12-12 DAT-01/02 #168/7644533371，基线 640dce0e。原离线计划按已确认缺日选择私有哈希回执，按交易日防旧件覆盖，断点补算及逐股坏文件隔离。153 项、check、旧链升级与原双档重放通过。入口及证据见 docs/validation/fayo-data-capability-20261211/ARCHIVE_OPERATIONS.md。未接生产或新增源，不变正式版本。回退停调用并封存新链，已有迟到补件的分区不可交旧程序。

> 2026-12-12 #168/7644084564 原 CORE-DATA-01 资金消费者。20261212ad 在 #1033/95d25dc1 与 #1036/103d73f4 无冲突组合基础上接入原三日资金和 push2 回执。单扫描按交易所复用日历，资金原始估算不授予交易、通知或训练资格。缺数沿原规则，冲突/错日/未收盘/无时点不借量价或高分兜底放行，另有独立当日合格资金时沿原当日分支。原编辑端查本次扫描去向显示资金口径，不扩大权限。332 项、npm run check、隔离 Chromium 9宽度双主题查询与清除通过。可能减少原错误入选，实际影响需正式日回执；无新数据源、无生产发布、无实发。回退只撤本线代码增量，保留原档案和分支。

> 2026-12-12 #168/7644084564 原06 / QS44 组合，基线 dev 7d2d7916 已合 #1032。沿 #1033 保留 #1034、#1037 提交及本批修复。旧组合原证据哈希门禁失败，已逐字恢复 return-distribution.js，新增描述统计外移 gross-change-summary，原 DTL 数据及校验器未改动。原证据与关联 21/21 通过。20261212ac 在已授权的选股复盘与机会雷达内用同次读取按日按股核对正式和七类独立档案，保留旧版及撤回状态，研究不进正式分母。相关 57/57、npm run check、原 worker 与 Chromium 4 宽度双主题搜索/键盘/撤权通过。未签全天全策略、实发或真机，无生产操作。仅整体回退本次组合代码，原档案配置保留。

> 2026-12-12 #168/7644084564 原06.02/03/04 接续 30f36062。机会雷达按股票与原可见范围保留当日有效归档信号身份，分开计算当前同报价策略归因；新增身份触发一次原档案修订，重复输入不重复确认。原编辑端回执按独立触发时点核验，旧档未知时点不补造。原入口、策略、实发、交易及网页版本未变。四项新增反例改前均失败，改后相关 368/368 与 npm run check 通过。未部署或实发，仍待全生产者对账和真实送达验证。代码回退仅撤本批，不动历史档案。

> 2026-12-12 #168/7644084564 原17.10 继承 ffa1f02c。后台研究与短线 11 个入口不再从 public/nova 加载算法。沿既有模型镜像校验，新增 src/core/shortline、command-selection、research-review 同源业务部分与演示专用原 CSV，保留原网页资源；发布必须带齐 src，运行时不回退网页。诊断实现身份变更后不沿用旧身份签当前，保留历史档案。无 public 的独立进程测试通过，验证演示隔离、持久化、重开和主账只读。首轮 516 项中 3 项因学习说明 val 缺失失败，恢复原格式函数后相关 40/40 通过。无前端版本变化、未部署；可撤销本批提交，现场版本与恢复由 C 核实。

> 2026-12-12 续接 #168/7644084564，20261212ab 候选继承 e67954f5。QS44-13/14/31/33、REV-01 接入中央及独立策略分组的完整日中位数、极值与离散度，按原五期档案与截止时点重核，明确未成熟和不完整分母，长期限入选对照沿原诊断展示；无新增调度、策略晋级或独立效果认证。DES-B-LIVE-01.c 原 /api/config 仅单独保存布局元数据，既有编辑权限、修订冲突、私有持久化和事件读回；服务器不依赖卡片目录。npm run check、复盘与研究组合148项、配置与布局128项、producer-evidence 和 research-terminal 隔离浏览器通过。原生双客户端竞争写入拒绝及隔离服务重启恢复已核，未签现场设备、生产、真实通知和整章。回退本批代码保留配置原件，旧客户端遇新目录不可自动覆盖，生产交付由 C 执行。

> 2026-12-12 ACC-FINAL-04 / NOT-DAILY-REVIEW-01（#168/7644084564），从 fb8fd379 续接。20261212aa 候选沿 server 收盘四入口 → 原 daily-pick-read 工作线程 → 原私密复盘及 nova 选股复盘。只核上一交易日中央冻结首次入选，按原交易日历和同源不复权日线分开昨收与入选价，缺档/冲突保留，超长显示未列数量与原页日期。独立策略观察、对照和账户不纳入。原第 11 章条件沿台账逐项待验，全天覆盖、板块相对变化、完整归因及真实送达未签。npm run check、复盘/冻结/收盘/五期/缓存及 UI 组合 142/142 通过，首次撤回文案断言失败已按原 invalid-bar 口径纠正。未操作生产、实发或交易。回退仅撤销本批源码与同步版本，不回写档案，生产仍归 C。

> DAT-01/02 数据线 2026-12-12 仅隔离离线回执处理。追加三日资金候选校验和原选股条件共 29 项通过，未接正式池。新增入口 `node V6_BO/scripts/history-receipt-backfill.js /PRIVATE/history --status`，调度、暂停、恢复、限制与 204 项验证见[操作说明](docs/validation/fayo-data-capability-20261211/ARCHIVE_OPERATIONS.md)。没有安装、启用新源、联网补采、部署或生产状态变更。正式接线归 C。
> 继承 #1033 复盘等原发布内容。最新数据组合本地专项 84、原研究页双宽度通过，保留旧浏览器两次失败，证据见同目录 receipts-20261212。没有生产变更。

> #1030准确f14完整CI15499项127失败已保留：旧VM依赖/原子audit首行限制，当前只修显式测试接线与严格audit兼容，不放松生产无档案拒发或删除原负控；新准确组合门禁待。业务运行源与UI自f14无变，原已过局部/独审继承。CLI401改合法连接器正常前进提交，未修改发布门禁。

> 本批最终受影响组合97/97（fail/cancel/skip0）；独审所指邮箱reserved后权限缺口已冻结profile并复核主实例/revision/epoch/三项原配置，新增实际三类变更控制通过。原日报unknown恢复经只读独审未发现新阻断；准确完整CI、合并和生产各自待核。

> C WB-TKO-08当前：归档保护已接所有原投影改写入口，失败在unshift/裁剪/定时器前背压；原FSQ入队/派发预留/实际回执及既有邮箱前置耐久接线，回执保存失败unknown不重试。原日报pushedToday消费经完整链核验的原件预留恢复闭锁，不按盘中标题封锁新signal；现有gov/assistant/risk/repair原耐久合同继承。版本正式nova/server/SW同20261211ab，旧恢复双主页字节保留。阶段57/17/60与版本2项证据分列，不冒最终CI。准确组合门禁/正常合并待；严格九文件、18域/当次权威前置/旧程序保新回滚未过，未部署/实发，releaseReady=false。原数据缩水不据此结案；见原pushlog-archive-bounds README。

> C WB-TKO-08接续：原分段存储单次完整验证扫描已实现；保旧格式/API/锁，读取预算及新旧总记录数追加前检查，消除逐旧事件全链重读。新5旧4失败，受影响36首35过1错误码失败已单例修过，独审容量反例旧失败/新过；分阶段证据保留不冒最终组合门禁。发送前耐久/调用方背压/18域及保新回滚继续执行，未推送/部署/实发；见原pushlog-archive-bounds说明。

> 2026-12-11 WB-TKO-08原A2301有界归档适配仅本地候选：复用8e身份/原分段存储，7个必要控制通过；不接server、不改共享存储、不推送/开PR/部署。调用方活跃PUSH_LOG背压、发送前耐久资格及全域保新回滚仍阻塞，不能直接恢复旧归档接线。见 docs/validation/fayo-independent-audit-20261210/pushlog-archive-bounds-20261211/README.md；作者自测不代C独审。
> 库存收尾#1029追加：原个股分红档案与原新闻抓取范围诊断仅完成非生产接线和限定验收；完整新头门禁/正式合并另核。未创建新采集/任务/权限，原新闻风险准入、通知归档和C唯一发布门禁保持。

> 第四线库存候选：正常继承dev7ce与原1015/1017/1018/1021成熟成果；原研究静态阅读接线与SW sealed-research1成组。C仍唯一生产主体，本候选未部署、准确完整门禁待；回退保留全部原研究/失败/合法数据，无迁移/新权限/新采集/通知。工程证据与原未验条件见docs/validation/fayo-system-health-20261210/inventory-closeout-20261211/README.md。

> C当前正式基线84dcbcf0：#1026准确6fa已正常合并，原生15450/15450、完整CI48778187639与完整browser48778187622/149959432963及覆盖/有界逐提交成功，受测/实际tree3eb13d66一致。原DTL07全部祖先和153文件保留，不把后批461或重复前置c4冒已合。下一#1028只修原native历史研究P1并固化WorkBuddy-only事实，正常继承84、业务源与已独审11d相同；准确本头原门禁后再合，未生产部署。

> C原native研究P1下一候选：继承DTL原5失败证据、不重跑原9审计，native bar层复用shared原质量/修订谓词，保23:59/legacy/晚间/firstKnown与独立通道；43受影响回归及末2增量分别通过，独审无阻。父#1026/6fa冻结不动，准确后批门禁/合并/生产另核。按用户最新只确认WorkBuddy，不假定本机/不迁移；AGENTS与原本机文档补正，#168/7620239621。无策略/旧档/权限/生产动作或费用变化。

> DTL浅克隆修复统一接续：已正常保留最新dev84/C#1026原全部07成果和后续真实实验；重复#1027停止推进保草稿。新离线read-set包2103对象/8921514B、原证据断言及内核禁网保留；真实depth1原失败与修后2/2、私有篡改拒绝/清理及原ODB不变均有原字节回执。当前新组合源代码完成，独立复核/完整远端门禁另核，不能借旧461失败或旧07/C绿灯签本头。原80/452/35条件及仅01整项保持，329既有定位资产另补浅clone/私有归档两入口；未部署/实发/交易/正式调权/增费，所有旧新失败/数据/跨线历史保留。

> DTL统一去重更正：C#1026/dev84dcbcf0已正常包含07全部祖先与原153DTL逐blob成果，先前独立前置#1027属重复，保持草稿/分支/原在途证据，不再推进或作为依赖，不取消/借用旧作业。#1021恢复dev为base，当前后批直接正常继承84及C/A/D/QS完整历史；浅克隆最小离线Git证据包修复已真实depth1禁网通过，待新准确全门禁后正常合并。原461失败/历史不抹，原80/452/35签认/仅01映射保持；后批329定位资产、50段首组、native5000合成正触发、真实CPU/磁盘EIO/riskHTTP限定同场继续沿原RUNBOOK。原始失败CI与新私有同场28成员已owner-only Library保存，1636058B/SHA b0d0b13de9a59b0efafd19e4e1e2e9fbdfd9c6270d8be6233fb5914420f57a9f，未签服务端下载解包/跨机/常驻。无生产部署/重启/实发/账户交易/正式调权/新增费用，回退只撤本离线增量并保原件/跨线成果。

> DTL原80后续接续：后批正常保留#1021/461与原80来源，现已合入清环境一次只读核验、原80逐行缺数实核、重复形态50组、旧manifest身份分层、7缓存literal+1脚本wrapper继承；新增原native默认5000合成正触发（原collector失败与fixed一次成功分列）及真实CPU/磁盘EIO/riskHTTP一次6.981秒同场（旧.cjs前置错误0业务保留）。原80/452/35签认/仅01整项不变，新投影329定位资产且不重算旧市场/压力。原#1021/461完整15439中15437通过/1浅克隆证据回归失败/1原PowerShell环境跳过/0取消、完整browser通过；失败阻断合并，离线最小Git证据对象修复中。已按原64门禁正常拆为前置#1027/c4b7（42提交、自身完整门禁待）与后批#1021，不强推/改上限/假绿。全部原C/D/QS/A历史保留，生产发布仍原唯一owner。无生产/实发/交易/正式策略改动/新增费用；回退仅本离线增量，保全原件/失败/合法档案。

> DTL原80后批统一集成候选：正常保留#1021/07与dev24152/A#1024（含C#1022全部历史），继续原33/36/48/55/73/78。20共观察组合、真实封存unknown知识跨进程/到期/撤回与原字节恢复、4组条件消融及执行规则122旧CI控制均有实际证据；风险形态Fraction一处浮点边界失败与费用ledger抛错/最终状态未知保留，不宣称全部实验通过。新增证据完整性回归只读原80投影，定向1/1，最新准确组合完整门禁另验。原07准确主15401、完整浏览器/覆盖/合法逐提交已过，原51范围拒绝保留；07不代本候选。原80/452和35已签子条件不扩缩，中文/复现/共享QS-D合同仍沿DTL RUNBOOK/#168。私有原始附件已个人Pages保存、无共享授权，2720523B/SHA4778e8a6a4268191abcb882840b35ad5a646e6bd3682fff33c5692547db8e64e与服务回执一致；未签跨主机恢复、会员常驻或永久免费。未部署/重启/实发/交易/改正式策略/增费；回退仅撤本离线增量和回归，不删除合法档案或跨线成果。

> DTL原80后续知识/共观察批：从冻结#1021/07b正常接续，原33的20双/三组合及140状态独立差异0（只复用同600标签），原55真实封存unknown登记/跨进程/自然到期/撤回与原字节恢复均实际完成，未训练/成熟效果0；仅本机恢复，不冒跨主机或永久在线。追加原73证据完整性Node测试，沿原完整回归自动发现，定向1/1通过且未重跑市场/压力；原3扫描golden不动。原80/452范围不变，准确组合完整门禁及合并另验；#1021/07准确主15401/15401、覆盖与原smoke已过，完整浏览器仍等待，旧范围拒绝保留。原代码/数据/失败及C/D/A/QS成果完整保留；未部署/实发/交易/正式策略调整/增费。回退仅本离线工具/派生证据和新增回归，保合法档案。

> DTL原80统一接续：#1010/e10已准确28项全绿、15331/15331并正常合并d1da；#1016/ff0已准确42项全绿、15334/15334并合并1c4。#1021原39a阶段30项全绿/15334及浏览器成功已单存原身份；已正常继承dev47bc/C#1022及D/A完整历史，并合入真实日线五形态、四ambient合成方法控制、九native数据准入审计及原80投影，最终新组合门禁另验。原452条件不变，中文/实际结果/源码与复现均沿V6_BO/docs/validation/digital-twin-20261211/RUNBOOK.md。五native质量/修订反例只交原C责任线，未修核心；原报告/结果/失败不改，ambient只读核验自比较已修并保旧工具。无部署/重启/真实通知/交易/正式策略或费用变化，回退仅本DTL增量并保全所有合法证据/跨线成果。

> DTL原80后续有限实验/证据复用批次：继承冻结#1016/ff0及已合并#1010/d1da；只新增9000合成股单次负载（15.705秒、正常退出、退出后390.816MiB、eligible0）、5个5000普通任务队列洪峰（原createQueue、虚拟时钟/内存sink，未知与过期分列）、41条原准确CI控制与SIGABRT/OOM历史分层继承、第二次原BaoStock有界诊断（连接拒绝/SDK10002007，无行情包发布）。原80/452全部条件不变，中文与回执沿V6_BO/docs/validation/digital-twin-20261211/RUNBOOK.md。全部源/旧结果/失败保留，不把局部样本签生产上限、实际通知/收益或真实OOM根因。原#1016/ff0准确42项全成功、完整15334/15334及全浏览器通过，已正常合并1c4fc67c；本后批未合并/未部署。回退只撤本离线工具/投影，不删原档，不操作生产/正式策略/真实账户/飞书，不新增费用。


> C第二组合：#1025已于11:55:24Z正常合并dev9915b738，准确68原生15438/15438、21check及完整browser48773450179/149943206342成功，受测/merge同tree2fa017b3。当前#1026正常继承9915与原#1021/07完整DTL历史，按原32上限分26/19提交入库，不改DTL源码/原80与452条件。C竞价未知值/消息与模板增量35回归、独审已过；准确最终组合必要原门禁后正常合并，尚未部署，原18域/外卷/当次权威前置/保新回滚及真实主机条件不变。

> 同SYS007竞价草稿接续：原摘要/预览/一进二确认保资金未知/真零/1元，确认producer不补0；预览模板误将调用代码纳入正文已修。新增3消息旧失败，含原权限/排队/窗口与9归档的35项通过；不改原发送资格/策略/旧档案或生产，准确ready门禁另核。

> SYS007竞价未知值下一原子候选：依赖#1025/68原门禁，不改其冻结头；只修inferZTProb与logAuctionSignals强/次强新行三处未知资金补0。原函数三输出9控制旧6失败/新9过、原竞价边界6通过；不改评分/推送/原去重/1500容量/旧档案，不代422供数。准确后批门禁/合并/生产另核，原18域/保新回滚/常驻条件保持，费用0。见docs/validation/fayo-system-health-20261210/auction-funds-null-20261211/README.md。

> C最终资金组合：正常继承A#1024/dev24152e03全部原历史，保两侧交接；新增占比/证券显式冲突否决及合法控制通过，原32资金+11版本/离线43通过。bc5原全量两项旧版本固定预期失败保留，仅更新正式新日期，原隐私/三端一致/精确缓存/旧页字节锁不减；准确新组合完整门禁另核，未部署。原18域/当次权威基线/保新回滚、真实行情与送达、会员常驻门禁保持。

> 同批版本合同补正：ecff首轮发布交接门禁真实失败于server已改/前端meta与SW未同步；现按原合同三端及原缓存URL统一20261211aa，原18版本/交接测试通过，失败保留、新完整门禁另验，不改视觉/门禁或生产。

> SYS-007资金消费修复候选：继承已合#1022/dev47bc；两研究producer保未知/合法零、独立资金来源/单位/时钟及原始别名/否决，原件与投影共同约束展示；原+2仅接纳同研究日有原时点的合格估算，不套历史15秒门槛、不用receipt-only监控资格、不改变系数/排名门槛。失去无依据加分可能改变临界候选，不宣称结果全不变。原29行为旧28失败/新29过、相关70及原资金19、check证据分列，三个旧独立脚本在原47同样失败，原断言未删。APP_VER拟发布20261211aa，未部署。见docs/validation/fayo-system-health-20261210/research-funds-consumption-20261211/README.md；#168/7617547879。准确完整门禁/合并/生产另核，422实际覆盖、18域/保新回滚及会员到期常驻未认证，零新增费用。

> A接续（未部署）：C#1022已正常merge dev47bc/树ef9，A#1009与D#1019完整父历史已入；15401原生及完整browser/原门禁成功只为该组合。后续AUD-WORKSPACE-ERROR-01.adjacent仅worker原生I/O投影和真实HTTP回归，原b532代码/失败已持久、现正常继承47，准确新组合门禁/合并待；无依赖/配置/格式迁移，不单拷旧生产。必须C按完整可信闭包/18适用消费者/loaded身份/保新回滚统一发布；回退只撤本两catch增量，不删旧新数据或前批偏好保护。09:12成功备份/全根恢复证据继承不重跑，不能代所有生产门禁。



> DTL原80统一接续：#1010/e10已准确28项全绿、15331/15331并正常合并d1da；#1016/ff0已准确42项全绿、15334/15334并合并1c4。#1021原39a阶段30项全绿/15334及浏览器成功已单存原身份；已正常继承dev47bc/C#1022及D/A完整历史，并合入真实日线五形态、四ambient合成方法控制、九native数据准入审计及原80投影，最终新组合门禁另验。原452条件不变，中文/实际结果/源码与复现均沿V6_BO/docs/validation/digital-twin-20261211/RUNBOOK.md。五native质量/修订反例只交原C责任线，未修核心；原报告/结果/失败不改，ambient只读核验自比较已修并保旧工具。无部署/重启/真实通知/交易/正式策略或费用变化，回退仅本DTL增量并保全所有合法证据/跨线成果。

> DTL原80后续有限实验/证据复用批次：继承冻结#1016/ff0及已合并#1010/d1da；只新增9000合成股单次负载（15.705秒、正常退出、退出后390.816MiB、eligible0）、5个5000普通任务队列洪峰（原createQueue、虚拟时钟/内存sink，未知与过期分列）、41条原准确CI控制与SIGABRT/OOM历史分层继承、第二次原BaoStock有界诊断（连接拒绝/SDK10002007，无行情包发布）。原80/452全部条件不变，中文与回执沿V6_BO/docs/validation/digital-twin-20261211/RUNBOOK.md。全部源/旧结果/失败保留，不把局部样本签生产上限、实际通知/收益或真实OOM根因。原#1016/ff0准确42项全成功、完整15334/15334及全浏览器通过，已正常合并1c4fc67c；本后批未合并/未部署。回退只撤本离线工具/投影，不删原档，不操作生产/正式策略/真实账户/飞书，不新增费用。


> C #1022最终组合：正常继承ead8/#1020、D66cc完整A38历史及独审通过P0#1023/155f，原P1和全部记录保持；准确原完整CI/browser/覆盖通过后正常合并，生产仍须18域/权威基线/保新无损回滚等全部门禁。09:12新完整备份及全根恢复已实证，不重复；未部署业务或实发，零新增费用。

> EXT-7616516675-P1：C沿#168/7616781272修复每日同步诊断失败前误记完成、同timer诊断互相阻断。基线dev1c4fc67c，独立fix/fayo-diagnostic-retry-20261211；新7行为旧5失败/2通过、修后7/7；原准确性23/23、卡片42/42、guard5/5通过。可信度旧夹具未声明decisionEligible，在原基线同样27/28；补真实资格及false/未知反例后30/30，未放宽门禁。只改原同步生命周期，不机械加guard、改策略/发送/存储或UI；准确完整门禁/正常合并及生产另核。证据见V6_BO/docs/validation/fayo-system-health-20261210/external-patch-7616516675/README.md。回退仅本增量，保全部合法业务档案、A/D/C并行成果和原18域/保新回滚条件；零新增费用。

> 2026-12-11 外部补丁原EXT-7616516675-P0：multi-source-price-consensus复用原入口补可选OHLC/量额及投影前逐源否决；原公共probe volume必填合同不变。旧最终59项45过14失败，新关联106/106与check通过，独审97子集保原身份；源/回归/失败/边界及C集成验收见docs/validation/fayo-system-health-20261210/external-patch-p0-20261211/README.md。仅代码完成，准确组合完整门禁/合并/生产另验，不挤入A/D冻结头；P1 C/#1022、P2 D/#1019不抢改。原策略/许可/发送/数据格式保持，回退仅程序增量，保全部合法历史，费用0。

> DTL原80后续有限实验/证据复用批次：继承冻结#1016/ff0及已合并#1010/d1da；只新增9000合成股单次负载（15.705秒、正常退出、退出后390.816MiB、eligible0）、5个5000普通任务队列洪峰（原createQueue、虚拟时钟/内存sink，未知与过期分列）、41条原准确CI控制与SIGABRT/OOM历史分层继承、第二次原BaoStock有界诊断（连接拒绝/SDK10002007，无行情包发布）。原80/452全部条件不变，中文与回执沿V6_BO/docs/validation/digital-twin-20261211/RUNBOOK.md。全部源/旧结果/失败保留，不把局部样本签生产上限、实际通知/收益或真实OOM根因。原#1016/ff0准确42项全成功、完整15334/15334及全浏览器通过，已正常合并1c4fc67c；本后批未合并/未部署。回退只撤本离线工具/投影，不删原档，不操作生产/正式策略/真实账户/飞书，不新增费用。




> 2026-12-11 原行情容灾补缺：market-request-governor的私有冷却状态复用原bounded-evidence-json作非阻塞有界读取；16KiB/schema/owner/0600/nlink及供应商冷却保持。原41/41、消费者34/34、现有策略复盘合同54/54与check通过；准确完整门禁及生产另验，非真机/送达/全域恢复验收。无格式迁移、新源或费用；回退仅程序增量，保全部状态/历史。证据沿docs/validation/fayo-system-health-20261210/market-state-read-20261211/README.md，#168/7616095683；不抢A1009收口窗口，生产唯一主体及18域/保新回滚门禁不变。

> D最终组合：#1019/878已准确17绿/15365及全浏览器通过，因dev新入DTL#1016/1c4，正常继承其22原提交/研究与回归，D运行代码不变；两交接保双方。只新准确头必要门禁后合并，未生产操作/新增费用，D结束条件及原外阻仍沿LIVE_TERMINAL最终章。

> 2026-12-11 · D最后原专项收口候选：继承#1013/#1014/已合DTL d1da及A#1009冻结bae6，业务源保持原owner。只nova被动封存研究展示、原公开QS/DTL正文/回执及作用域CSS，SW research-publications1成组；原evolution可选发布DTO未供时用封存版本，不造数据/新源/新API/任务/权限。原后台UI依赖、布局持久字段/G17与生产门禁仍C；真机/生产/动态发布条件保LIVE_TERMINAL最终章节。准确门禁/合并另核，正常合并后D独立工程结束，未部署/重启/通知/交易或增费。回退仅本D UI/SW增量，保全部研究/失败及其他线历史，APP_VER不擅自发布。

> A研究错误边界后续（未部署）：linked-intelligence-job.js与research-workspace-job.js仅更改异常投影，保原HTTP状态/合法校验/存储与授权；无新依赖、配置或格式迁移。须随最新完整dev可信闭包统一发布，不向旧生产单独拷贝两文件；回退仅撤本两处源码，不删任何旧新合法研究、偏好或账户。原18域完整备份/隔离恢复/保新回滚、唯一C发布和真实送达门禁保持。55及15相关验证分别通过，新增原生故障状态边界1/1、原设备绑定测试提取1/1；业务兑换/原五断言保持。与1009同一最新组合门禁/合并，生产另验。

> A最终组合（未部署）：在最新完整dev及原依赖闭包上同批核验server.js授权码、src/server/private-otp.js、repair-pattern-observation-reader.js、四个可选证据读器、authority-audit-backup.js和nova/app.js。复用既有bounded-evidence-json与Node内置perf_hooks，不安装依赖/不迁移格式；UI仍原SW在线重验机制，不自行改APP_VER或D缓存。不能向旧生产仅覆盖本PR文件；须由C按完整可信manifest、完整备份/18域隔离恢复/保新回滚及原发布门禁统一发布。回退只撤对应源码，不清任何旧/新增合法档案、账户、配置或设备，不复活临时票据。原策略/评分/数据源/公私通知权限不变，零费用；准确新组合CI/浏览器与生产分别验收。

> QS四价版本比较（未部署）：只复用原Sina/Tencent档案，119同日四价476字段全相同，独立原响应复核误差0；真实零不当缺失/源认证/独立样本/交易许可。结果/中文图文在docs/research/qs-price-source-comparison-20261211，不重算DTL量差或容量、不改原行情准入/策略/权重/任务/生产。后批1017原数据与回执保持、方法核原Git版本；1015继续冻结等C窗口，准确完整门禁/合并/正式消费另验。零新采集/依赖/费用/实发/交易。

> QS实际研究接续（未部署）：仅docs/research/qs-price-distribution-20261211离线计算/结果/独立算术/中文图与44章证据快照；原119观察不冒策略样本，三种条件均值区间跨零。另续原量价因子实际计算，均不修改运行源码/配置/UI/策略/权限/格式或调度，无部署/真实外发/交易/新增费用；回退只撤本批离线派生材料，保留全部原档案与各线成果。#1015冻结等待C稳定窗口，草稿/本地算术不代完整集成门禁或正式消费者验收。

> DTL原80项接续批次：当前独立research/fayo-dtl-daily-20261211正常保留dev6eb/D#1014、冻结#1010/e10及全部QS/A历史。#1010/e10准确28项全成功、完整15331/15331（失败/取消/跳过0）及全浏览器通过，已正常合并d1da36e4/树07130fe0，未部署。真实归档容量119日期对×9条件与独立Fraction复核、指数/单股119对描述与独立复核、8合成扫描压力、14种合成污染、3个原自动回归金样本及封存判断解释均实际执行/复用，中文结果与接续入口见V6_BO/docs/validation/digital-twin-20261211/RUNBOOK.md。原80/452条件固定，工程/实验/缺数/外阻分列；局部不签整项。12月回执有限、BaoStock单次登录失败均保留具体范围，不阻已有日线。新批准确门禁/合并另核；无生产/真实通知/账户/正式策略修改或新增费用。回退仅撤本离线工具/回归接入，保留原始档案、失败和所有跨线成果。

> QS统计证据声明修复（未部署）：仅evolution-research-statistics的DSR/PBO两项前提、overfittingStudy完整历史限定原生true，拒绝字符串/数字/数组/对象冒充已确认研究证据；公式/正式策略/参数/权重/配置/权限/任务/通知均不变。原测试追加3反例，旧6通过/3失败、修后关联55/55；准确远端完整门禁及合并另验。程序化入口缺陷不冒已证HTTP/生产事件；本批源码/回归成组核验回退，保全部历史实验/数据与其他线成果。#1015/#1017冻结等C稳定窗口，零新增费用/生产/实发/交易。

> D最终组合接续：原#1013/f310的17/17及15317/15317、全浏览器成功作为原阶段证据保留；因dev新入QS#1012/7cf，正常合DTL#1010/b25所含最新dev及原历史到#1014，两个UI批次一次最终验证。仅交接冲突保双方，D未改QS/DTL/A核心；未部署，统一发布/完整恢复及全部原门禁不变。

> 2026-12-11 · D卡片生命周期：继承#1013/f310，仅workbench-editor重建先验后换/stop幂等/旧动作守卫/卡片库焦点续接，SW card-lifecycle1成组核验与回退，布局字段与业务源不变。原DOM反例/12原视图与原终端/单文件双端通过，准确最终门禁和合并另核；无发布/重启/通知/交易或新增费用，不解除全部原恢复及统一发布门禁。证据/余项沿docs/design/fayo-terminal-20261210/LIVE_TERMINAL.md，撤本增量保前批与全部历史。

> 2026-12-11 · D全站卡片/五维接续：基线devc88，正常继承A#1009/46299、DTL#1010/8cb9、QS#1011/0db4原业务历史，仅本D的nova展示规范/同股同截点研究/原主线与复盘重读、阴影主题与移动搜索；SW station-cards1成组核验/回退，不变更APP_VER/生产配置。准确组合门禁及合并待核，未部署/重启/发送/交易；原统一发布/18域恢复与保新回滚门禁不变。当前源/原证据/11项边界与剩余C接口、真机生产条件见docs/design/fayo-terminal-20261210/LIVE_TERMINAL.md。回退只撤D UI/CSS/SW与增量回归，保留全部其他线与原档案。零新增费用。
> DTL/QS第二次组合接续：正常继承dev7cf7ae18（QS#1012）及7737a633全部DTL/QS历史；保留原OHLC时钟源码、真实归档算术/图表与全部失败证据。仅两交接段落并集；本候选代码完成，交C稳定窗口后做一次准确最终门禁，旧773在跑结果保留原身份、不取消、不代新组合。无生产/实发/交易/新增费用。

> DTL/QS组合接续：正常继承dev6d6519c4（QS#1011）及8cb91370全部DTL实现/证据；QS原算法、规则与失败材料原字节保留。只合共享交接段落，本次单次Git HTTPS只读fetch成功，不代表写入认证；最终新组合必要门禁由原owner统一执行，不冒旧15274绿灯。无生产部署/重启/外发/交易/费用。

> DTL-01已合并#1008/c88b3c43，准确15250全过及浏览器/覆盖/逐提交成功，未部署。DTL-02/03组合沿#1010：原raw时钟/持仓必需报价不可知终止29项、原统一CLI三输入30MiB有界读取21项通过；原始失败与c9ee源码归档存V6_BO/docs/validation/digital-twin-20261211/，原第49/61批文档续接。Git传输认证失效，连接器等树发布后新准确门禁另核，不以首批绿灯签组合。回退仅撤本离线增量、不删档案，不操作生产/通知/交易/费用。

> DTL-02：paper-replay复用原dailyModelClock拒绝旧决策的晚到/无效/未收到修订窗口；前批DTL-01保持。原4控制旧3失败/1通过；持仓必需报价不可知终止实验不冒卖出/权益，最终5控制旧4失败/1通过、新关联29/29，合成失败/修后回执见V6_BO/docs/validation/digital-twin-20261211/receipt.json；原第49批文档续接。准确门禁另核，无生产操作/增费，不签全80项完成。

> QS-CONTRACT-01（仅离线研究工具，未部署）：原OHLC固定实例新增实际消费的30字段合同、完整结果与算术回执身份绑定、原元数据及未认证声明校验、动态中文图文与暂存发布；不改core/API/正式UI/数据格式/策略/权限/生产。生成器/合同/复核/渲染及同版本产物一起回退，保全原档案与失败历史；Python标准库控制接原Node测试，绘图仍仅现有matplotlib/中文字体，不增加安装或服务。尊重C稳定集成窗口，草稿不提前合并，不以本地/算术当正式页面或市场认证。详情docs/research/qs-statistical-completeness-20261211/CONTRACT.md。

> QS第二批（未部署）：原ohlc-volatility-research复用原model-evidence-clock，缺时钟旧描述兼容且合成隔离；同批源码/测试核验回退，不改格式/策略/权限/任务。新37项与失败反验见CLOCK.md，真实归档算术/图表复用原volatilityResearch消费者，独立效果0、供应商定稿未认证，不签正式UI/持续更新或市场规律。离线绘图仅现有matplotlib/中文字体，无新增生产依赖；精确门禁/合并另验，原完整恢复/统一发布门禁不变，保全全部旧新合法档案。

> QS-STAT-DENSE-01（未部署）：仅原evolution-research-statistics的DSR/PBO/bootstrap输入完整性校验与回归，不改算法、策略、配置、数据格式或权限，不增依赖。沿原研究消费者成组核验/回退，保全部实验及私有档案。根QS44永久索引/强制产品验收是用户补充；定向45/45及check通过，准确必要门禁另验。无生产/发送/费用，原完整恢复及统一发布门禁不变。
> DTL-01：离线paper-replay复用原时点名册，在信号收盘/执行开盘限制选股与买入，退出名册不禁合法卖出。基线437afa15；新合成反例旧5失败/1通过，修复后关联20/20及check通过，完整准确门禁另记。永久入口：V6_BO/docs/V6_第49批_离线模拟账户与研究闭环.md#dtl-012026-12-11-时点名册消费修复数字孪生执行线；#168/7612595865。仅离线研究，不部署/外发/交易/增费；回退仅撤本增量，不删历史。

> 同批原private-otp.js新增进程内单调截止（WeakMap不改外部记录格式），challenge/queued-code/grant继承原五分钟最早期限；原scope/三次/60秒/8次10分钟/公私通道与权限保持。真实300216ms旧反例及新9/原消费者75通过，回退仅模块/原测试，不恢复旧票据或修改账户。node:perf_hooks为内置依赖，无安装/费用；原绝对expiresAt仍供队列使用。

> 2026-12-11 A安全续作：接dev437afa15，只读证据入口复用bounded-evidence-json（原8/1/4/4MiB与schema/时效/只读权限保持），six-photo instrument白名单，authority-audit-backup META复用原captureBytes绑定已验manifest；原恢复格式/容量/账户锁不改。对应5模块须同批核验/回退，已有共享reader在原源码内不另安装依赖。定向118与META22通过，准确组合必要门禁另验；未部署，不解除18域/保新回滚/统一发布门禁，回退仅源码不删新增合法档案。

> 2026-12-11 DES-B-LIVE-01.b.producer-eval / .b.map-access：独立成熟证据/共用展示合同与热图联动，继承#1000/dev9871f4ec和Q#1006/3ef0cc4a原历史，不编辑核心。原GET/原分母/版本来源/负零未知/缺证原因保持，SF配色/键盘/原时点分别展示；定向/八明暗视图/五期限及继承证据见docs/design/fayo-terminal-20261210/LIVE_TERMINAL.md。新UI+CSS+SW producer-evidence1成组核验/回退，APP_VER不自行发布；准确门禁/合并以#168/PR回执为准，未部署/实发/交易。撤本UI增量不撤Q修复、不删任何原档案/他线成果。

> RES-QUANT-CLOSE-01：本智能研究线最后收口，仅复用原窗口校验器补齐producer证据时点/完整窗口/收益算式边界。本最终PR通过原门禁合并后正式结束本执行线，原Node积累/成熟/学习任务保持原授权机制；剩余实际样本、G17/联动、UI、会员到期主机与生产验收已交C/D/OPS/A。永久入口：docs/validation/fayo-intelligence-quality-20261130/producer-evaluation-20261211/README.md#永久接续与本执行线结束条件；#168认领7611527472。#997/#1005全部成果/失败/历史继承，不新开盘点/研究平台/收费服务。

> 2026-12-11 RES-QUANT-02：原daily-pick-read研究消费者新增七producer五期限独立评价，复用原冻结/成熟/持久化与评价器，保留中央池分母及正式规则。23+51定向与原学习运行36项通过、check通过；准确远端门禁/合并/生产另验。见docs/validation/fayo-intelligence-quality-20261130/producer-evaluation-20261211/README.md；#168认领7610355556。原记录、失败、未知、规则冲突和回退历史保留，不开新任务/采集/模型或费用；主机常驻及到期资源合同沿OPS原阻塞。
> 2026-12-11 · RES-QUANT-01（智能研究线）：基线dev2c9fdbb0，独立分支research/fayo-quant-validity-20261211；仅F01安慰剂日历逐索引自有/完整/递增校验及原回归，正式策略/参数/风险/通知/生产不变。19项统计反证、59项研究复用验证通过，完整门禁结果另记，不以定向代全量。260模块静态清单/数据与环境矩阵/30章缺口见docs/validation/fayo-intelligence-quality-20261130/quant-20261211/README.md；唯一认领#168评论7608151426/7608171915。真实收益排名/因子共振/衰减缺冻结成熟样本，未认证；回退只撤F01校验，不删实验与历史。未合并/部署/重启/实发/交易，零新增费用。
> 2026-12-11 · DES-B-LIVE-01：B研究方向接入正式nova首页、原生产者五期复盘、同股历史图及通知证券联动；正常继承dev2a34da3e/#994，不改核心/推送/生产配置。新模块与SW research-terminal1成组核验/回退，APP_VER不自行发布。跨设备布局前端桥接完成但后台字段未提供，不能冒同步验收。精确CI/合并/部署分别核实，发布仍统一主体。实际代码/增量证据/未完成项见[设计接续](docs/design/fayo-terminal-20261210/LIVE_TERMINAL.md)。

> 2026-12-11三专项统一收口：#1000正常归并#996和#999原提交与证据，唯一组合检查后正常合并；应用运行源码对devd700无变更，无生产部署/重启/实发/费用。原恢复及自然验收门禁保持。

> 2026-12-11 RES-FUSION-01续接：离线附件校验仅排除根MANIFEST.json，拒绝未登记的嵌套同名文件；旧临时反例误过、新反例拒绝。无运行发布或生产操作，回退仅撤维护工具及测试，原研究证据保留。准确新SHA门禁另验。

> 2026-12-11 RES-FUSION收口：根research:fusion:verify接只读MANIFEST校验，原Node回归验证维护消费者，CAP唯一身份/复核附件择优保留；无业务服务/策略/权限/数据格式迁移。只按准确候选必要门禁正常合并；未生产部署。回退本研究工具/附件、根维护命令和对应回归增量，保留其他线及全部历史。

> 2026-12-11 RES-FUSION-01：仅离线能力关系研究工具与证据附件，无运行模块/依赖/策略/参数/权限/调度变更，不进入生产发布清单。正式接入仍C统一处理，Q验证、D展示、A反验；未部署/发送/交易，零新增费用。回退只撤本研究目录及交接增量，保留全部合法历史和其他线成果。入口docs/research/fayo-capability-fusion-20261211/README.md。

> 2026-12-11 A独审成果收口：仅把既有无网络合成反例工具迁入原验证目录及更新接续入口，不由运行服务导入、不改变发布流程、无策略/配置/格式/接口变化。私有材料独立保存个人私有Library（固定标题见HANDOFF），未提交Git、未修改共享权限。工具可移植性与语法/diff已验，原业务证据继承，本PR准确门禁另验；回退只撤工具及指针，不删任何旧/新增合法证据。生产/18域恢复/保新回滚原门禁不变，未部署。

> 2026-12-11 AUD-NOTICE-TRANSPORT-BOUNDS-01：原公共/私密飞书传输增加64KiB响应上限及原15s/8s完整请求期限，终止底层I/O且保留unknown/去重；有界完整UTF8解码修复分片未知提示被误判接受。6个旧反例失败→修复通过，原传输/签名/历史54及相邻42项通过；准确完整门禁另验。仅业务server同批发布/回退，不改权限/配置/策略，保留全部新增档案；原完整恢复及保新回滚门禁不变，未部署/实发。见docs/validation/fayo-system-health-20261210/NOTICE_TRANSPORT_BOUNDS.md。

> 2026-12-11 AUD-BACKUP-BOUNDED-READ-02：仅离线演练预检的源文件/清单读取复用原有界恢复读器，保留32MiB/1MiB、锁/加密/隔离合同与合法档案；无格式迁移、运行依赖或配置变更。旧4反例失败、新原合计15/15通过，准确PR门禁另验。回退仅撤本CLI/测试增量，不删演练或业务历史。未部署，不解除完整18域备份/隔离恢复/无损回滚与统一发布门禁。

> 2026-12-11 CI-LAYERS-RESPONSE-01：仅原浏览器helper在实际请求发出时注册原20秒响应等待，不改产品/行情/策略/权限或断言。受控真实原后端11+11秒反例/双端候选已验证，准确组合门禁另验。WB1.6.6及17项已生效，源码GitHub403与完整恢复/保新回滚仍独立阻塞，不部署。

> 2026-12-11 #994撤出A-2301未安全候选：原分支/8e4da2da/fb0da7cb及证据保留，归档故障无界增长须独立修复后再整合。当前仅保留行情91de20b2原业务增量；原完整恢复/无损回滚/私有维护门禁不变，不部署。

> 2026-12-11最高优先行情恢复候选：接dev2c9fdbb0，仅em.js原无时点列表补价/完整请求期限及原测试，详见FULL_MARKET_ORIGINAL_QUOTE_RECOVERY.md；原15秒报价、限流和策略权限不变。完整门禁/恢复/无损回滚未过不发布，保留全部合法新历史，零新增费用。

> 2026-12-11 无人值守专项：仅维护文档与脱敏只读证据，入口 [普通用户手册及运维交接](docs/operations/unattended-20261211/README.md)。生产仍20261205aa，业务日期一致性失败、全域恢复及免费平台持续性未验；不部署/重启/外发/增费。回退只撤本批文档，保留全部业务及历史。共享状态沿#168 OPS-UNATTENDED-01..11，跨线缺陷归原owner。

> 2026-12-10 #993最终组合接dev abc0a4e1/#986，完整保留设计、#992与永久规则；复盘实现与兼容修复27834571相同。仅交接接续，需最新准确全门禁；未部署，原全域恢复及真实行情/资金/通知门禁保持。

> 2026-12-11 · DAT-01/02独立数据研究：基线dev2c9fdbb0，30方向矩阵/来源核查/长期保障及隔离候选见[本轮交付](docs/validation/fayo-data-capability-20261211/README.md)，认领#168评论7608198934。只增加研究附件，不部署；C的#994行情、A恢复、D界面及量化研究保持原owner。55项底座复用验证通过；Cloud报价3次超时，历史2次HTTP错误，未认证生产全市场/许可/资金覆盖。回退仅撤研究/本文档增量，保留所有原运行数据。

> 2026-12-10 REV-01独立发布五期限接续候选：pick-producer-freeze/daily-pick-review/原workspace需求投影成组核验，复用原算法、来源口径、日历与单槽，不改策略标准或净收益。派生回执追加共享表示，保留旧任务id/status及所有原/新增合法档案；回退程序不删历史。精确门禁/组合合并/生产自然成熟另验，未部署、重启、发送或交易。详见PRODUCER_REVIEW_CONTINUITY.md。

> 2026-12-10 RES-02g研究磁盘隔离候选：原路由/既有workspace worker/disk操作模块/缓存发布及screen与生命周期提交许可同批核验与回退；无新线程池、数据格式迁移或正式策略变更，保留全部合法研究缓存与原历史。精确候选CI、浏览器、正常合并和生产另验；原完整备份恢复门禁未解除，不部署/重启/发送/交易。详见docs/validation/fayo-system-health-20261210/RESEARCH_DISK_ISOLATION.md。

> 2026-12-10 永久继承入口：根AGENTS.md强制读取同一共享总表#168及按需历史索引，未新建台账。#985正常merge ba3f3b03，受测组合树9d21c133一致；正式通知工程合并不代表部署或用户接收。生产仍须唯一既有发布主体及完整备份/隔离恢复/数据连续性门禁，本次仅执行规范与恢复指针变更，不部署/重启/发送/交易。回退只撤本三份文档增量，不回退业务、台账历史或运行数据。

> 2026-12-10 · AUD-LOG-RESOURCE-01：仅离线audit-client-log-credentials.js改为逐项计数，避免16MiB内密集日志的匹配数组OOM；原3项/语法/diff通过，原PR门禁待。不是业务运行依赖，无数据格式/配置/权限/调度变化；不涉及生产部署/重启/轮换/费用。恢复只撤本CLI及测试，不覆盖其他线与日志；证据沿原independent-followup README追加。

> 长效恢复入口：依AGENTS强制先读本文件与context:resume；唯一共享总表#168由全系统体检线维护，历史要求附录7599545601/U44附录7600050260及设计更新7600053688按需读取。设计本聊天来源附件CHAT-D986不另作运行总账；其他会话44/28章节原文缺失不得凭空补写，第四线总验收不得由开发线代签。

> 2026-12-10 · 同一设计PR986续作：独立三方向Cloud预览、12套截图、原生布局/卡片模块和只读UI上下文；正式app不导入新workbench模块，不改后端/策略/推送/配置，不新增生产任务。沿既有发布者统一部署；预览3000仅本Cloud所有者可访问。代码/增量验证/旧提交覆盖缺口见docs/design/fayo-terminal-20261210/CONTINUATION.md，未宣称真实行情或生产闭环通过。

> 2026-12-10 · 独立设计线首批候选：基线dev8fb71777，新增nova卡片展示原语/历史微图数据表，沿用原decision-center/kline及reader，不改server/策略/推送/配置。新card-system.mjs、daily-candle-chart.mjs、decision-view.mjs、product-shell.css和sw.js缓存代次card-system1须同批核验/回退；不改变APP_VER生产版本。研究/原型/回归及缺口见docs/design/fayo-terminal-20261210/。未合并、部署、重启、发送或交易，零新增费用；原大体检及恢复门禁保持。
> 2026-12-10 · 独立线恢复登记（仅文档）：#987正常merge621b3a7b，原CI15155/15155与浏览器完成成功；主线新push另验。共享总表仍#168，认领评论7599258389与本聊天要求覆盖附录7599545601为恢复入口，由全系统体检线归并维护；原历史分母不变。#983用户最终已批准，GET403不重试，原网页步骤由用户操作，未应用。产品首页/卡片交#986，低优先级研究主线程阻塞反例交#985，独立线不改其文件。本次不改运行/配置/测试/工作流，继承准确业务证据，不重新跑旧全量，无部署/重启/轮换/发送/费用。

> 2026-12-10 · 第二独立线联合续作：dev04bfea4b（#982主线全绿），仅app.js搜索焦点与查询保持修复，原34双端用户路径通过；新增离线日志计数工具不属于运行依赖。在线SW原no-store重验保留，不碰#986认领的卡片/图表/SW或其他线server。#983保护JSON为待批准提案、当前集成administration读取403；历史日志指定文件ENOENT/尾部有限零匹配不能证明无泄露。准确候选门禁待PR，无生产动作或新费用。回退仅撤本批表现/工具，保留所有数据和其他线成果。见docs/validation/fayo-independent-followup-20261210/README.md。

> 2026-12-10 · 第二独立线诊断隐私修复候选：从dev8fb71777，仅client-error-diagnostics.js脱敏Webhook路径及合法Basic凭据，普通源码URL和正文保持；无配置/存储格式/依赖变化，与server/K线/发送器在途成果独立。原匿名错误路由与共享内容安全消费者56/56通过，准确HEAD完整门禁待PR。运行发布仅需该模块，回退仅撤该模块，保留全部新增合法数据；历史错误日志是否已有凭据未验，不自动清理日志。未部署/重启/回滚/发送/增费；原完整恢复门禁保持。详见docs/validation/fayo-independent-audit-20261210/README.md。

> 2026-12-10 · 盘中正式技术信号候选：接dev3c79ac15，修复正式行冻结忽略显式新闻依赖选项及govTake上游无条件完整快照阻断；六个原技术入口、similar/abmove中央类型按原规则独立审核，未知覆盖仍记unknown、已知风险/档案门禁不撤。并修冲板/起涨同步未发锁不退、起涨跨日永久去重。113/113定向、server语法/diff通过，准确完整门禁/合并及生产待验。详见docs/validation/fayo-system-health-20261210/INTRADAY_NEWS_DEPENDENCY.md。未发送、交易或新增费用；422资金与完整恢复仍未解决。

> 2026-12-10 · 独立后台共享模型候选：接已合并#972的dev3c79ac15；仅迁出原public共享纯模型/因子目录到src/core并调整消费者，原UI/算法/版本/权限保持。AST字面量依赖64→28，其中CJS25→0，其他ESM/动态/文件依赖仍需审，不宣称全系统已完成解耦。新增core及消费者须同批发布/回退，保留所有运行新增档案；完整恢复门禁未齐，未部署。验证失败与接续说明见docs/validation/fayo-system-health-20261210/shared-core/README.md。

> 2026-12-10 · 同类依赖核查补三条原日线观察：涨停前形态、连续收涨、全市场趋势的既有producer均只发送带原收盘日的技术研究观察，新闻覆盖不属其形态条件。与原一进二/连板一致显式可选覆盖；五条实际producer均保留已知/未知利空和损坏档案拒绝，不把研究观察升为即时推荐。即时、新闻驱动及混合次日计划维持原严格门禁。此增量改变组合源码，须新准确HEAD验收；旧头结果保留其范围。

> 2026-12-10 · 独立健康接线补缺候选：继承#971冻结组合，不改变其受测树。将原精选池/行情采集trace中最近真实失败接入现有私密分钟健康巡检，并让非新闻正式证据拒绝更新原_pushLast。真实trace及原pushAll拒绝组合33/33通过，server语法/diff通过；仍待准确候选原门禁及合并/部署，不实发测试。固定五平台架构/许可证核查见OPEN_SOURCE_DATA_RECHECK.md，未复制或安装上游。422资金、全域恢复及实际收件未验收，原182结束状态保持。

> 2026-12-10 · 独立全系统体检组合候选：从dev630ae50d完整保留#966/#967/#969现有修复，原分支和正常整合历史另存archive/fayo-assembled-reviewed-20261210。新增组合需自身准确HEAD原完整CI/浏览器/覆盖及正常合并；原单分支证据保留不冒充组合通过。生产仍20261205aa，完整备份因socket拒绝，422资金/正式送达/真机/全域恢复未验收，不部署。来源、回退和未完成见docs/validation/fayo-system-health-20261210/INTEGRATION.md；不重启原182验收。

> 2026-12-10 · 当前必要CI/恢复断点：#964已正常forward c0a274ed（仅3原fixture/合同），#965仅检查点及正常继承该上游；原28/28与新组合37/37是本地证据，准确新HEAD原全门禁未完成。网关新ops-extended ec2783b8已于12:38:52实际compiled==disk、无额外recover；新全root旧Dec9包恢复在inspect拒绝RESTORE_UNSAFE_OR_UNSUPPORTED_TAR_TYPE，1530ms不是恢复RTO。不得据此称旧tar损坏/全恢复或删成员绕过；旧SHRINK与309字节对象未知继续保留，业务修复未上线，正式161/182不变。

> 2026-12-10 · #965必要CI修复：仅缩HANDOFF唯一current至原4000字符内，完整旧文移marker外历史details，budget不变。原#964三fixture失败由其独立线修；#965实际15091/15087过/4失败中检查点超界由本线修，不冒称原native已pass。原9文件网关已于12:35:05.104Z签名commit1.6.3，备份su-backup-1796906105085-59022103，先前12:35:59 PID57895旧06baa与disk不一致的pending证据保留；12:38:52.270 PID25790实际compiled ops-extended47395B/ec2783b8与disk同、exactMatch=true，由自然启动激活，未额外recover；仅该模块范围，新fullroot隔离恢复尚未返回，F03/F07未签。原full-baseline SHRINK/309字节对象unknown保留，F02仍pending且反向接受建议撤回，正式161/182。本文档修复未生产操作。

> 2026-12-10 · 原F03启动流水保留最小stack候选（原base78ad0696/冻结ebf941保留，正常rebase到L28集成9b9234889037fd24472daf3d61459746164cd9ec）：仅修server启动merge隐式缺省500裁历史，以两个已读数组总长覆盖原去重并集，不读取后置DATA_CAP，不改helper缺省500、原运行期默认1500/压实/清理或通知权限。原函数/真实隔离磁盘回归旧1/4→新4/4，相关原生69/69、durable24/24、耐久9/9、cap6/6；额外历史load/codes/cloud断言在原基线亦失败，未降低原门禁。本组合准确HEAD全CI/浏览器/覆盖/正常合并另验，根在UI/L28上游正常合并后retarget核同树，尚未部署；根统一UI/L28精确组合，不把旧f15包称为新修复目标。原受控网关八文件1.6.2维护与recover成功仅为管理链；原完整baseline验收实际SHRINK/noDataLoss=false保留，309字节具体对象unknown。当前私有两轮post副本可比范围的119条outward状态记录保留不代替11:51全量前置证明或实际送达。禁止恢复旧副本覆盖新记录；原恢复与连续性门禁不变。回退只撤本候选server调用/原测试及记录，保留全部合法私有档案。正式161/182、余21，本修复新增原编号0；本线无生产写/恢复/重启/发送/新增费用。详细安全摘要见docs/validation/fayo-intelligence-skills-1.2/failure-repairs-20261208/PUSHLOG_STARTUP_RETENTION_FIX_20261210.json。

> 2026-12-10 · 当前L28有界stack待验候选：正式dev基线仍为78ad0696dfbd3f10529c898fba36237444a9cf90，formal161/182不变；原冻结fc456da67cf7943dd8ac15fc14e9e705b2d94f57及分支保留，在新分支fix/l28-producer-ui-stack-20261210正常rebase到已独审UI冻结548da214767672cf74b9b202cb64bd82a21195b6，待其正常合并后按原准确树门禁接续。原七发布点/授权worker/journal有界业务接续与原冻结候选逐字节保持；trend870/其余200行与原512KiB/2MiB/4MiB界保留，富历史超界仍未确认，不认证七路全容量；Node22组合71/71及原worker相关17/17通过，完整准确HEAD门禁及生产发布/次日回执仍待。#962原准确PR及同树合并成功保留；merge-push浏览器48533505381/job149106710421实际失败由独立PR963修复；本stack继承该已冻结上游UI，L28业务delta未追加，不能覆盖原失败。根线已确认网关1.6.2真实加载，旧业务程序未发布，原full_acceptance真实SHRINK仍使后续业务部署blocked；本候选继承原恢复/签名/回退门禁，未部署、重启或外发。

> 2026-12-10 · records-storage浏览器竞态上游阶段记录（基线最新dev78ad0696dfbd3f10529c898fba36237444a9cf90，正式仍161/182、余21）：原#962文档头bc64c447993b231ae9a1899fec11ed2246f52784与merge78ad完整树同为78771c1c3836735ce9e66468b5fe13f0f51c0dac，原PR完整CI48529698134/浏览器48529698126/覆盖48529698059成功，原#961成功证据继承。dev push的完整CI48533504740及冒烟48533504315成功，但浏览器48533505381/job149106710421在原records-storage第55行真实失败：summary先不稳定→节点detach→父details关闭后嵌套summary不可见，失败保留，不用docs-only或旧绿掩盖。独立代码头7e007022716ebb0cfe9aa30b0dbb5aa2fdb97040只改原research-records.js和原browser脚本；原自动GET可在用户展开后才返回，已修同有效封存recordId+symbol后台响应的被动开合/焦点保持，并重建最新事实。手动切记录、原代次/撤权/离线清空保持；不增加timeout、不force-click、不停轮询、不改价格/权重/交易/通知权限。真实原GET受控迟到回归旧UI失败、新UI1440/390通过，39/39原相邻测试与知识页双端原撤回/历史/撤权检查通过；这不是全CI或物理手机证据。最终准确HEAD完整CI/九视口/静态互动/逐提交覆盖与正常合并仍待，候选未部署。回退仅成组恢复这两个UI/原回归文件至78ad，保留全部私有档案和新合法业务状态，不重开A17/L16。此UI阶段记录时L28尚未冻结，未混入UI业务候选；现L28已在独立fc456冻结并只作为后续stack业务delta接续，上述历史与原失败保留。零新增费用，无生产动作或真实外发。

> 2026-12-10 后续实际预检：准确f15运行包976文件已本地校验，12个受保护依赖同SHA原位保留；原964文件完整隔离stage复用943、上传21，preview真实失败于原gate.js将!==比较误判为开启权限。已abort，未业务commit。最小gate修复本地10/10、原13自检/8跨模块及964纯分析重放通过，尚未安装；F02只读候选Node22独审9/9亦未安装。当前网关1.6.1不在其SUPPORTED_FROM，现管理桌面初始化平台错误，按原受控管理路径处理，不伪版本/回退绕过；原恢复/私有数据连续性门禁仍有效。详见本轮closure-161-20261210/F07_RUNTIME_PREVIEW.json，正式仍161/182、余21。

> 2026-12-10 · #961已正常同树合并f15efcb058f74312660d9265dbe9cd6b059094f9（tree8b460a64c5834b9853373cf5c6b85b0d5395a32a），原CI15073/15073、12作业及真实浏览器/覆盖/冒烟全成功。原A17/L16正式登记后161/182，余21。最新业务代码尚未生产部署；现网server SHA77a483eb401f82fc811df5efd7528c2c7830452f7921f9331c25a400f70d348b、APP_VER20261205aa、deployGitSha未知。网关独立原签名升级1.6.1与原Guardian真实恢复审计可复核，不能代替业务发布及F03/F07门禁。新Guardian09:41:38.629Z启动及task_query成功已解除旧缓存scope推定，不需为此再重启；该生命周期原因仍unknown。准确本地源码包已校验，待原runtime分区、动态依赖、适用私有域一致性恢复、专属备份及原正式签名发布门禁。连续证据见docs/validation/fayo-intelligence-skills-1.2/failure-repairs-20261208/closure-161-20261210/FORMAL_DELTA_161.json。

> 2026-12-10 · 原A17/L16及B01/L28消费者小组合（准备态）：基线dev 5784f8a03f90115d7829aa46f8b79b31ddf8b5fa。仅修复原六图历史研究读取被实时过期条件误挡、原风险中心丢失已校验PDF正文页码证据、原扫描回执未绑定当前行情发布代次三处真实缺口；不修改采集频率/上游、策略权重、账户、交易/通知权限或前端布局。历史NAV保留原时点和未认证单位，旧quote仍过期拒绝；正文只输出unknown/待核对线索；换代次扫描不得形成合法零冻结，旧档不重写。独立相关原回归及本组合172/172原生回归已过（0失败/取消/跳过），准确集成HEAD完整CI、浏览器、逐提交覆盖及正常同树合并待后续回执。正式159/182、余23在正式登记前不变。本候选未发布生产业务包；线上仍20261205aa及原server.js哈希，专用网关自身六文件签名升级1.6.1另有独立记录，不混入业务源码包。回退本组消费者及对应原测试，保留全部新合法研究档案、公告原件与冻结历史，不覆盖账户/配置/通知流水；新增外部费用0。

> 2026-12-10 · 行情恢复原链补缺（基线 9222b714a5e58832a90185338f675b48dc6145ce）：生产同日收盘报告已留档，但历史补采仅接当前报告及一个前日实时池，历史源暂不可用时没有复用原复盘读器的已核对同日档案。仅修改 shortline-market-backfill / shortline-v6-data 与原回归；原复盘读器负责拒绝记录及档案校验；历史封板/炸板成对验证、沿用原pair回执时间，旧无pair时采用原报告发布时点作为保守可知上界，不伪造源行情时间，不接受显式不完整/矛盾/拒绝包，不拼接新旧池、无全量龙头反馈不补零。只读复用已有来源，零新增费用，不改交易、账户、配置、历史及旧档。原完整CI、正常合并与实际生产三日指标复核待验；不得将补缺候选或夹具称为R24/其他原编号完成。回退撤销本批两个模块、原测试与本记录，保留所有合法档案。

> 2026-12-09 · 原141-B12 第三方离线审计必要隔离补缺（基线 9299a68c88858b328776b10c61d7a0de8446ba49）：只改原 scripts/audit/upstream-offline-contracts.py 及原操作说明，固定 Git 对象只读导出、复用已有 Bubblewrap/prlimit、无沙箱则拒绝，保留原四类审计和 Python 守卫。候选 blob 1f1ecbdf6bca26c208afa4499fdb13580de33b96 与本地实测源码一致；主/worker语法、固定对象导出、错头及链接拒绝、无 bwrap 退出2已实际核验。当前缺 bwrap 且原上游 Git DNS 不通，未运行真正隔离上游四类测试，不代签 B12 原全范围，153/182 不预增。原完整CI待验，零新增费用，无生产写入、发布、重启、真实外呼或通知。回退仅撤本批审计文件及记录，既有业务和历史证据不动。

> 2026-12-09 · 原141-L19竞价信号留档补缺（基线 114d36279458cbe7572b73867b111be6a5a5549b）：原竞价快照保存输入观察时点；原强势/次强留档增加原股票、阶段、来源、原价、报价/接收/实际写入时间的独立证据字段。缺失或矛盾明确unknown，不以今日日期补写未知历史，不改选股、评分、去重、原历史或次日结果公式。实际隔离V8执行9项断言、源及测试语法通过；原Node测试、全量CI、浏览器及生产真实竞价闭环待验，不提前计入完成。未部署、未重启、未实发、未交易，无新增外部费用。回退只撤本批源码、原测试及记录；既有数据保留。

> 2026-12-09 · 原141-B04时效门禁必要补缺（基线 6aeadc7a852be2c06078a8915ef556e8d19671df）：原共享报价视图将显式延迟模式/状态与原时点的新近性混淆，延迟标记可能进入当前价格使用门禁。仅在原quote-observation-view共享入口识别明确延迟声明，保留原报价/接收时钟与延迟身份、禁止授权当前成交/通知；沿原负面模式回归增加必要断言，测试项目数量不变。继承既有历史、休市、过期、未知及消费者回执；准确新头全量原CI、浏览器和完整原编号裁决仍待，不将隔离输入称生产实时行情。未部署、未重启、未实发、未交易、无新增外部费用。回退仅撤本批共享视图、同一原测试与此记录，保留原合法数据和其他任务。

> 2026-12-08 · 原141-B06真实缓存缺项续接（基线 3196ff4b2ee65c3871f2653df45dac4062646c7c）：12月7日13:15:46原行情快照5576唯一证券/当日13:54:12才取得的5581名册（回顾对账，不可用于更早决策）；缺5，后取得停牌资料匹配4、余1未知，额外及重复0。5576原报价时间及交易日为空，资金字段空、单位及复权身份缺失，均unknown且无交易/通知资格。原沪深研究日历下现有连续性模块实读缓存60/60、95/96、60/64，北交所另不冒认适用；三份腾讯前复权缓存首根正量但成交额0。确认原fetchKlineTx从第二根才算原估算额：本批复用原估算公式覆盖首根，不改变供应商/复权/单位，不把估算称真实成交额；原分页读侧正量零额投影null，合法双零保留，不改写缓存。隔离实际源码复现旧0→新100000（固定运输夹具）、原错误复权/重复拒绝与旧缓存不变断言通过；沿原测试文件追加断言、测试条数不变。原全量CI及准确同树合并仍待，未部署、重启、实发或交易，零新增费用，B06尚未整项结案，正式85/141、26/41保持。回退成组撤em.js及分页投影，保留全部合法档案及原供应商门禁。

2026-12-08 · PR840平台启动错误接续：准确整合头84f0187的原后端run47900303565在作业创建前startup_failure，实际jobs/artifacts均0；公开任务页给出GitHub内部unexpected error及请求编号。现有失败作业重试入口一次返回403“This workflow run cannot be retried”，该失败完整保留，未改写为代码失败或通过。将此实际回执正常追加原PR，由新提交的原push/synchronize事件重新核完整L4、70浏览器及后续阶段和全部真实提交smoke/coverage。源码、工作流、目录、权限、原23/41生效条件及零费用要求保持。原84自身没有smoke时仍须取得原准确SHA实际回执，不能只验下一头；详见同目录ci-startup-failure-84f0187.json。

> 2026-12-08 · 原共同归档阻塞 #879 续接用户明确取消固定150 MiB容量上限：原research.json不再设人为总字节配额，保留Node/V8实际可表示字节及字符边界、原大档案读写内存余量、原私有目录/完整性/原子写、原384 MiB工作线程及既有锁/55秒时限。原分块备份与读回继承同一技术边界，保留每块64KiB–4MiB、512KiB清单预算；清单超限在产生输出前拒绝，不删历史，不改原64MiB独立语义恢复演练范围。原150MiB+1实际序列化及分块回读断言替换原固定容量断言，原安全反例保留，待原准确新头CI实际执行。生产已有71,165,435B（约67.87MiB）低于原150MiB，取消配额不等于已解决当前archive-failed；既有#879内存拒绝/worker OOM分类保持。新源码仅经原必需准确头门禁后正常合并；独立带外恢复和正式发布门禁仍未解除，不生产部署、重启、回滚或增加费用/测试数量/原编号结案。

> 2026-12-08 · 共同生产阻塞：继承已合并#853。原生产只读实际 research.json 71,165,435 B（SHA256 5f66d0e2687df91dd6aa117e6d0dbb05dfda6d7e1f093dcf5629d318c8c3656e），原150 MiB容量代码已在线，df可用249G，非已证明磁盘/容量上限耗尽；生产归档仍partial/archive-failed，lastAttemptAt=1796724169231、lastSuccessAt=1796722086863、consecutiveMisses=5（原公开快照73181a9f…）。同花顺/Agu真实access-denied，东财部分历史源failed/no-usable-data。原旧工作线程384 MiB，原内存余量防护不得取消或扩大资源；当前精确主线分类器确实将SHORTLINE_ARCHIVE_MEMORY_PRESSURE和ERR_WORKER_OUT_OF_MEMORY归为通用拒绝。只修原归档错误传递，分别保留固定诊断码/503，原H02既有两个回归内追加必要断言，隔离执行原分类器修前0/2、修后2/2，不代表生产发生内存故障。原完整CI及部署预检仍待。生产旧版本和原签名/恢复门禁不变；平台独立恢复入口、实际全树安装证明及供数授权未具备，不伪造release或绕过权限；不启动新服务、不增加费用、不重验PDF，不改182正式台账。原B08/B32/B44/L39及41-F02等仅在实际满足各自退出时复用此共同证据；回退成组撤市场错误码与工作器，保留现有历史/重试与冷却。

2026-12-08 · PR840接续最新主线：已正常并入已合并#839的dev 137853ff，双方交接全文保留，原141权威与计数独立继承。修复头702ec61在旧base2d的完整后端14900/14900、69/69浏览器及其余原门禁实际全部通过；因主线变动，该结果已封存为tests-pass-base-stale，不能签新组合。新组合必须重验全部原L4、当前70浏览器目录及research36/static、逐提交覆盖、独审和正常同树合并，正式仍23/41；仅D01/D05条件满足后25/41、余16。新前端实际重建2,099,093字节、SHA256 c9eeb9381621acde463a6917711a37e43ef9a28abf32cc73da99ecc20f4f8d01，123/123实际输入与新组合一致，须续交同一原文件。原研究计算、真实成熟结果0、D05缺可信reader拒批及16项具体未验范围保持。源闭包/worker新身份与完整证据见 docs/validation/fayo-intelligence-skills-1.2/v3/increment-840-base-integration-20261208/。无生产部署、重启、实发、交易或新增费用。

> 下方旧批次记录按其当时源码和时间保留，不代替本次最新组合的实际门禁。

2026-12-08 · 原PR840门禁续修：旧候选55944e9的原后端14900/14900通过，但原69浏览器命令仅68成功，deep-research在保存请求完成前读取档案，碰到writer清理stage造成nlink/ctime变化而被原严格读取器拒绝。现仅修原隔离浏览器脚本的关系导入/对照封存等待顺序：原POST完整成功后严格读回并比对事件hash及历史前缀；原生产读写、权限、锁、页面、69目录和预算均保持。原保护31/31通过；本机浏览器缺实体，未冒称浏览器通过。准确新头全套原CI、独审及正常同树合并仍待实际回执，正式23/41；D01/D05条件范围和余16原项不变。旧失败与确定性因果反例见 docs/validation/fayo-intelligence-skills-1.2/v3/increment-840-browser-race-20261208/。无部署、重启、外发、交易或新增费用。

2026-12-08 · 原41剩余收尾：继承已生效#837的23/41与当前dev 2d2559c（#838原141资料保持）。本批仅D01有界离线研究处置、D05原条件生命周期控制登记为候选，须最终准确头完整L4、全部原浏览器步骤、独审及正常同树合并后25/41、余16；此前正式仍23/41。八均线与单边MAMA/FAMA/Hilbert、原A08固定响应、FRAMA下溢修复及真实诊断源码指纹已保存，34/34专项、94/94原消费者及独审9/9（包含于34，不累加）。真实旧120条行情仅有MA6/MESA88共同描述日期，16次原尝试成熟金融结果0，研究不晋级。D05八条控制经独审，缺可信原风险reader仍拒绝真实批准。

本地完整回归：14900项注册、14895通过、0失败、0取消、5因本机缺PowerShell或可选LightGBM/XGBoost跳过；原准确CI完整环境另验，不能把skip算通过。当前正式前端重建2,093,463字节、SHA256 b4ad6e53d78c793015213867ea4ce39c5b424efc6a3d59fb47fc0d4b8e01cfc4，与已交付原文件逐字节相同，123源一致。

已授权生产网关确有受控部署/重启/回滚及只读能力；本批仅只读。实际Linux/Node22.13.1/3000及17个点名程序文件与当前dev差异已存；完整加载构建与未明退出事件未认证。12月7日原复盘涨停51/51、炸板23/23且日期匹配/partial=false，但仍observed-unverified、源时点为空。业务停止后的独立恢复入口按F01单列；最新现存完整备份仍12月4日。零新增费用，无部署/重启/回滚/真实外发/交易/新供应商。

唯一原41入口：docs/validation/fayo-intelligence-skills-1.2/v3/increment-original41-current-20261207.md；准确生效关系见本PR正文及不可变正常merge提交。原41/Radar24/原141独立计数，原136/144/120历史子项及真实效果不连带签收。

发布/回退边界：本批仅research-adaptive-moving-averages.js、research-causal-cycle.js、evolution-research-statistics.js及其原诊断消费者同批核验；无配置、依赖或持久格式迁移，原6000观察及2MiB事件预算保持。回退保留全部旧与运行新增合法档案。现有server/sw/nova正式版本一致性与legacy主页原字节锁按当前实际消费者保持；离线变更以Git、formulaVersion和原递归源码指纹绑定，不改历史主页凑旧四端版本。

> 以下历史检查点保留其当时身份，不覆盖上面的当前准备状态和生效条件。

> 2026-12-08 · 原141验收登记 #839：报告#838已合并2d2559c0；准确源8e341d85的原完整CI已14909/14909、零失败/取消/跳过、12作业成功。最终准确登记头全门禁、原70浏览器及正常同树合并完成后当前79/141（A12恢复、A36/L18新结、A47续审）；详见docs/validation/fayo-intelligence-skills-1.2/failure-repairs-20261208/FINAL_ACCEPTANCE_839.md及同PR不可变merge记录。本登记只更新准确证据与原条款裁决，生产运行身份、启动方式、数据和发布权限不变；未部署/重启/实发/交易/新增费用。回退仍保留兼容观察reader/monitor与全部合法新旧档案，原成组回退规则保持。

> 2026-12-08 · 原141完整审查后的缺口修复候选：承接已封存141/141审查与原PR838，仅A12/A21/A36/L18/L23。原财务撤回先选修订再转未知、完整候选共享财务风险；原人工日志独立分日复盘不进选股分母；原四共享股票池发布复用有界观察入口。原配置14份共享引用须准确新CI后续绑，不沿用旧blob认证。原70个浏览器命令（保留69并增财务）及SW141-repair1同批核验。完整组合门禁及原编号裁决未完成，不提前增加绿色；A47继续复审。没有部署/重启/实发/交易/费用。财务/复盘/观察reader与消费者、nova/SW须同组回退；若未来生产写出新stock-pool-publication意图，须保留兼容reader或先按原门禁停用，不可用旧reader拒读或删除历史。本批无生产迁移或生产队列写入。详细证据见docs/validation/fayo-intelligence-skills-1.2/failure-repairs-20261208/INTEGRATION.md。

> 2026-12-08 最新原41登记：准备时主线18/41；本837候选仅在准确头完整门禁、实际交付及正常同树合并后23/41、余18。D01继续pending，零新增费用。

2026-12-08 · 原41总纲原PR837接续：完整继承dev #835 826e3aaf及原141台账，准备时正式18/41。本提交按原836机制条件登记B01/B06/C06/F04/F08；只有最终准确头全部原门禁、审查、正式前端实际提供及正常同树合并后才23/41、余18。da32后端14824/14825的旧失败与完整日志保留；临时curl转发器stdout排空修复后原容量91/91，业务时限和生产发布器未改。旧RSRS/fracdiff测试复用，DEMA/TEMA原诊断接线62/62并独审通过，6000根容量与私有写读完成；D01仍pending，未证明真实独立贡献。完整继承835的69项浏览器目录，原总预算35分钟和全部原断言保留。原正式前端2,093,463字节、SHA256 b4ad6e53d78c793015213867ea4ce39c5b424efc6a3d59fb47fc0d4b8e01cfc4已提供，123/123源匹配。8MiB前端与2MiB研究事件预算各自保持。65节保存稿已定位，另一本独立全文仍缺，不虚构日期或任务。无生产部署/重启/真实外发/交易/新费用；完整准确head、测试与实际merge同树关系见原837及不可变merge提交。唯一入口为docs/validation/fayo-intelligence-skills-1.2/v3/increment-original41-current-20261207.md。

发布与回退：本批仅离线研究模块、原统计接线、测试夹具和台账；没有配置或数据格式迁移。回退保留已继承835以及全部旧/新增合法私有档案；原生产准确加载身份、独立恢复及回滚条件继续保留。

> 以下较早检查点均按其当时源码和时间保留，不覆盖上述生效条件。

> 原41最新统一登记：正式18/41；继承837的五项候选，本最终组合实际验收/正常合并/原包提供后23/41。当前总表已合并本轮独有B01/E03/E05/F03证据；所有原状态与未验条件保留。

> 2026-12-07 · 原41总纲接续：#836已正常同树合并b0934d2b，五项生效，正式18/41。本批补原B01/B06/C06/F04/F08范围与原消费者证据，候选23/41、余18，仍待准确新头原门禁和正常同树合并；原固定分母、原141及全部历史剩余保持。运行源码/配置/依赖/启用状态无改，无持久数据迁移；回退只撤本批文档登记，保留全部原工程、历史与运行新增合法数据。生产只读仍20261205aa，独立恢复与准确加载身份未具备；本批未部署/重启/真实外发/交易/增费。当前完整长表：docs/validation/fayo-intelligence-skills-1.2/v3/increment-original41-current-20261207.md。

> 2026-12-07 · #835原141五项登记：基线73/141，源码d311e0b4与实际CI检出994d7a6f同树4455db11；原CI47851927187/verify146743379136实际14864/14864且0失败/取消/跳过，12作业成功。仅L17/L20/L21/L32/L33在最终准确头全部原门禁、实际浏览器及同树正常合并后73→78、63黄0红、A37/B24/L17。12份共享原引用保留previous并准确刷新，不重计任务；原16组141格齐全。源浏览器47851927498/146742575321已成功，69唯一原命令全部0且原三步成功；准确最终登记头另验。原141与原41独立计数，保留#836 b0934d2b 的原41 18/41、#834与Radar及全部历史，本轮未部署/重启/外发/交易/增费；详见linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json。 同批核验/回退财务、收盘题材/风险、原回验/策略/案例读取、worker/HTTP、nova和SW；无格式迁移，旧与运行新增档案保留，原生产门禁不变。

> 2026-12-07 · 原141 #835正常整合已合并#836：实际dev为b0934d2b008b86ab2c6c22b3fbf97510b7ce71a6，完整保留#834的已授权8MiB容量链与#836的原adaptive有界非阻塞读取修复、原测试和全部证据；原41按其已合并台账为18/41，独立于原141。原141正式仍73/141（A37/B24/L12），本轮仅L17/L20/L21/L32/L33五项候选；页面已明确策略按查阅截止重验、案例沿用已保存回验及其时间/hash。先前beee2945全量CI和69组浏览器成功仅属显示澄清与#836整合前历史。新组合准确源码及最后登记头均须完整原CI、全部原浏览器、审查及同树正常合并后才78/141、63黄0红、A37/B24/L17。双方全部交接历史、原141/41/Radar和旧/运行新增合法档案完整保留；未部署、重启、外发、交易或新增费用。 本批财报、题材/风险、复盘源读取与原消费者、nova/SW、#834容量消费者须按准确组合核验及回退；原生产身份、独立恢复、私有档案与回滚门禁保持。

> 2026-12-07 · 原141 #835补明回验时点：正式仍73/141（A37/B24/L12），本轮仅L17/L20/L21/L32/L33候选。beee2945准确源码原CI已14857/14857、12作业全成功、零失败/取消/跳过；原69组浏览器及全部三个原实跑步骤成功，17项checks全过，作为本次显示澄清前历史保留。已复现仅价格源撤回而未写新outcomes时：策略按查阅截止重核为未知，案例保留原已保存回验。页面补明两块依据、原回验生成时间/hash及知识版本截止，原旧失败仍可审计；不将旧案例状态误读为当前源认证。新准确源码及最后登记头均须完整CI、全部原浏览器和同树正常合并后才计78/141、63黄0红、A37/B24/L17。保留#834全部已合并成果/授权8MiB容量链、原141/41/Radar、全部历史及旧/运行新增档案；未部署、重启、外发、交易或新增费用。 回验案例显示语义与nova源/打包产物须同批核验，旧SOURCE证据不替代新源码；产品回退保留全部旧与新增合法档案及原生产身份、独立恢复和回滚门禁。

> 2026-12-07 · 原141 #835继续：正式73/141（A37/B24/L12），整合dev e02b5a0a及#834全部已合并成果。本轮仅L17/L20/L21/L32/L33候选；9d及6dd完整原生CI历史保留，原浏览器失败已复现并定位为直接保存与HTTP回读私密源目录不同、以及新增案例后的旧宽泛定位歧义。只对齐原fixture来源和原标签/首次入选身份，保留全部旧断言、时限及产品严格回验；原脚本1440/390全程通过。新准确源码仍需完整CI和全部69组原浏览器，最后登记头另验并正常同树合并后才78/141、63黄0红。旧失败/修复证明、双方交接、原141/41/Radar和旧/运行新增档案完整保留；无部署、重启、外发、交易或新增费用。 本次仅原浏览器fixture同源与明确定位修正，生产源码及原完整门禁不降级；产品回退仍须同批核验原私有读取、nova/SW和#834已授权容量消费者，保留全部旧及新增合法数据。

> 2026-12-07 · #835整合已合并#834：最新dev为e02b5a0a，完整保留原41消费者及其用户授权的本地HTML 8MiB/JSON/加密快照容量链、权限和32快照保护；本轮141的原2MiB打包回执仅属9d3deaea旧源码。SW共同代次为original41-closeout4-141-linkage1。原141正式仍73/141，L17/L20/L21/L32/L33须新组合准确源码完整CI、原完整浏览器及最终同树正常合并后才78；原9d CI成功保留，不替代新组合。双方全部历史交接、原141/41/Radar成果、旧档案和运行新增数据完整保留，无生产部署/重启/外发/交易/增费；同批核验和回退须保留合并引入的容量消费者与新增合法大快照。

> 2026-12-07 · 原141五项联动候选未部署：承接已合并#833 dev79d251bd，正式仍73/141；仅L17/L20/L21/L32/L33在准确源码完整CI、最终登记头全部原门禁及同树正常合并后73→78，A37/B24/L17，63黄0红。财报原读取、同域收盘池及题材/风险消费者、daily-pick原行情/执行回读与策略/案例索引、原worker/私有HTTP、nova原复盘组件及SW -141-linkage1须同批核验/回退。局部原生177/177、70/70、复盘40/40和三路原双端浏览器依据在linkage-closeout-20261207；完整本地回归及准确CI结果随后登记。静态构建仅去现有字典访问的冗余括号，原2MiB上限、1024发布预留和全部旧断言保留，当前实际2,091,749字节。无数据格式迁移、档案重写、新进程/采集/调度或收费依赖；回退撤本批源码/页面/登记及缓存代次，保留全部旧档案和运行新增数据。原41/Radar及原生产身份、独立恢复和回滚门禁保留，本轮未部署、重启、真实发送或交易。

> 2026-12-07 · 原41接续候选：834已正常合并e02b5a0a/tree9432，原A04生效后正式13/41。用户授权的本地HTML8MiB、91项容量及准确L4原生14818/14818/原浏览器66批69脚本已合入；当前包2,095,005B。新批只改原adaptive readBytes及其真实HTTP/有界读取反例（83/83、独立5/5），在原D01测试追加4项独立数学（24/24，运行公式不改、D01仍pending）。按原退出条件A01/A02/A05管理接续及A03/E02工程登记为候选，准确新头完整门禁/正常同树合并后才13→18/41；子项样本外/真机/生产仍保留，A03原6+量化4根因及扩展已独立复核，原signal两项旧失败已按精确blob补证。无持久格式/配置迁移；回退只撤本批程序与登记并保留所有旧/新增合法档案。未部署/重启/外发/交易/增费，原141台账不动。完整原ID长表见v3/increment-original41-continuation-20261207.md。

> 2026-12-07 · 原41-A03下一批候选：继承原834全部消费者与8MiB容量工程，原AUD-P2-004继续覆盖原adaptive-latest归档读取。已复现FIFO堵塞原HTTP及并行工作区、增长超已查size和同长度读取中变化；仅readBytes补非阻塞打开、size+1实际读取上界及元数据复核，原权限/封印/索引/恢复和8/16/128MiB归档门槛不变。整合83/83、独立5/5及静态通过，不叠加计数；原深审仍pending，准确组合CI/正常合并另验。无持久格式或配置迁移，不做读取侧修复/删除；回退只撤源码与登记，保留全部原档案和运行新增合法数据。未部署/重启/外发/交易/增费。证据docs/validation/fayo-deep-audit-20261203/adaptive-reader/receipt.json。

> 2026-12-07 · #834最终本地组合：正常整合实际dev79d251bd，原41继续，原141台账保持原blob不变。已修账本维修虚假成功、指标整体失效、C06数量/分价、助理空态与历史分页、信号场25+分页及可见标题，并修原行情夹具接收时钟；原assistant/market/opportunity完整双端实际通过。按用户明确授权，本地HTML预算2→8 MiB，JSON与加密快照分别按编码扩张设限，原取件与只读核验同步，真实curl大正文不再塞进配置单行；91/91容量回归及独立真实本地curl/快照重开回滚通过。新最终单文件2,095,005字节、SHA25615342fc6788bf445e0f6e43e527cab48a1f74a1af7e42d681b8d1ae42f593820，390/1440实跑，1024预留后余6,292,579字节。账户/成交/指标63、Web43、构建19、静态/类型通过；计数不叠加冒充全量。准确最终头完整L4/原浏览器及同树正常合并仍由本PR约束，只有A04满足后12→13/41。原权限、哈希、唯一发布者、32快照保护/留存/恢复保持，平台容量仍未知；回退须同批容量消费者核验并保留大快照及全部新增合法档案。无生产部署/重启/外发/交易/新增费用。证据：v3/increment-703-repairs-20261207及increment-703-evidence-20261207/resumed-834-receipt.json。

> 2026-12-07 · 实际接续PR#834：原703已于20:07:23正常merge2f73af97/tree484ac，零源码差异L0和覆盖已核，正式仍12/41。834从此真实dev补账本维修成本、指标整体失效、投资助理空态，并吸收原C06手动最低量/显式A股分价原HTTP反例修复；原自动lot/ETF/历史幂等和全部风险门禁保持。新组合完整L4、两处原浏览器失败及最终包体继续核验，只有A04在全部门禁与正常同树合并后候选13/41，其余原条件不提前结案。无生产部署/重启/外发/交易/费用，回退须本批账户应用/成交证据/BO-Web原算法、前端/SW共同核验并保留所有新增合法档案。证据见v3/increment-703-repairs-20261207及increment-c06-paper-boundary-20261207。

> 2026-12-07 · 原#703后续实际修复候选，未部署：原#753已正常merge515c/tree484ac、原41正式12/41，实际最终包2,095,767字节/SHA2567d478e2b…的身份仅属于该旧树。本批先正常收回原703已吸收祖先，再从实际dev承载新修复，账本原saveLegacy增加成本一致拒绝、指标包装保留整体失效，投资助理空态与SW同批核验；无数据/配置迁移。A04候选只有新准确头全原门禁/实际浏览器/审查和正常同树合并后才12→13，其余原条件不随测试数量结案。新UI必须重建最终单文件，严格保留2MiB与1024预留，不能沿用旧包SHA。回退按本批服务/消费者、前端/SW成组，保留新增合法私有数据和历史。生产仍未由本批发布或重启；独立生命周期入口、准确运行身份、完整候选与私有恢复条件未齐，无外发/交易/新增费用。证据见v3/increment-703-repairs-20261207.md、A04及历史来源续接回执。

> 2026-12-07 · #833最新组合登记：完整保留已合并原#753新dev515c7106，原141基线仍66；组合源码ba199811与实际检出295da925同树87a217d5，原CI47815801320/verify146617999961实际14801/14801且0失败/取消/跳过；源浏览器进行中快照不计通过，最终准确头原完整浏览器门禁仍待。新dev影响的11份引用保留previous并按新CI绑定，不重计任务；最终登记头全部原门禁及同树正常合并后仅七项生效为73/141、68黄、0红，A37/B24/L12，B05/B09/B11仍黄。原141/41/Radar台账各自保留；组合静态包超限失败和无损打包修复见INTEGRATED_833_ACCEPTANCE_RECEIPT.json，原字节上限及1024预留不变。原生产门禁和旧/运行新增档案保留，未部署/重启/外发/交易/增费。

> 2026-12-07 · #833组合静态修复：保留新dev #753后原单文件实测2,098,975字节超限（原18项15通过/3失败）；仅原无损文字打包补赋值与逻辑回退的受限常量，原字符串/权限扫描、2MiB上限与1024字节预留不变。修后2,094,224字节、SHA256 7df0ef5946578f9d53851d91595fc3b6dbb6aba2eae55991e2956d2140bbe515；214个public文件与123实际构建输入哈希均未变，构建19/19、原静态包与L38双端真实浏览器通过。新组合原生完整CI和受影响11份共享回执仍须准确提交续验；本地复验不提前结案。详情见continuation-20261207/integrated-dev-local-evidence.json。

> 2026-12-07 · #833续接新dev #753（515c7106）：保留原41/SIGNAL FIELD全部变更和双方交接；原141基线仍66/141，七项条件结案不混入其他专项。HANDOFF/DEPLOYMENT保留双方原文，SW合并knowledge2与original41-closeout2；原market.js与decision-evidence.js两边变更共同复核。此前3221bc89的CI保留为原源码回执，组合新源码须重新完整验收及同树正常合并；此段不认证新组合或生产发布。

> 2026-12-07 · 原141七项结案登记（#833）：源码3221bc89与实际检出49ad0f3d同树d021c771；原CI47809167629/verify146595303255实际14620/14620，0失败/取消/跳过。原A11/A29/B22/L25/L34/L35/L38仅在本PR最终准确头全部原门禁和正常合并后66→73/141（51.77%）、68黄、0红；分类A37/B24/L12。B05/B09/B11保留原全部范围黄，14份共享证据按实际源码复核但不重复计数；原参考登记16/工作流20，外部执行权限不变。完整原16组141格与逐标题回执见原LINKAGE矩阵末节、CONTINUATION_833_ACCEPTANCE_RECEIPT.json；本地首轮1失败/5环境跳过及Web同步复验保留。未部署、重启、真实发送或交易，零新增外部费用；原生产门禁及旧/运行新增档案保留。

> 2026-12-07 · 原141续接候选未部署：接#832正常合并1cbcb3bd，正式仍66/141；原十个ID的工程改动和隔离验收进入同批CI，不混入原41/24及新增专项。账号防御容量、历史/当前/模拟价、新闻规则、原财报缓存及原知识消费者须同批核验；nova价格口径展示与SW knowledge2缓存代次一并发布/回退，旧主页字节保留。无数据格式迁移、档案截断、外部包安装、新服务或调度，无费用/权限扩大。准确CI及正常合并不会代替既有生产发布、独立恢复与回滚门禁。本批未操作生产；回退撤销本批代码与登记，保留全部旧档案及运行期间新增数据。完整回执在原141验证目录continuation-20261207及同一PR。

> 2026-12-07 · 原#753真实浏览器门禁修复：在7c0b75d0整合最新dev1cbcb3bd，保留#830/#831/#832及双方文档。原浏览器job补现有V6_WEB锁定依赖；原研究helper修旧请求预耗尽最新响应预算，20秒与原51断言保持。正常及旧请求21秒延迟双端通过；原41定向251/251、构建18/18、CI登记22/22、静态/类型通过。实际单文件2,095,767字节，扣1024预留后余361；新准确头完整CI、全部原浏览器与正常同树合并另验。原41正式6/41，六项条件满足后12/41；原141与Radar分别继承。生产只读仍有准确身份、独立恢复、tar成套回滚等具体缺口，未部署/重启/外发/交易/增费。证据见docs/validation/fayo-intelligence-skills-1.2/v3/increment-41-gate-repair-20261207.json。

> 2026-12-07 · 原141十项结案登记：源码c2f3f3ff与实际检出c0e62627同树，原CI47794239889/verify146544347725实际14576/14576、0失败/取消/跳过。仅A31/A37/B13/B15/B18/B25/B31/B34/B36/B48；#832最终准确头全部原门禁与正常合并后56→66/141（75黄、0红）。新增两项原工作流登记，五项共享证据按实际CI刷新但不再计数；原外部/现场remaining保留。原LINKAGE矩阵末节列齐16组141格，统一回执保留来源、原失败与复验。未部署、重启、外发、交易或新增费用；同批核验/回退、旧与运行新增档案保留，原生产门禁不变。

> 2026-12-07 · 原141下一批10项候选：接#828已正常合并35250126，正式56/141；已正常续接#830及#831主线083f89c7，保留双方原交接、原报价/队列变更和SW14。仅推进A31/A37/B13/B15/B18/B25/B31/B34/B36/B48；原关系页面、原档案知识版本/有效期/反例索引、原Worker准入事务停用、同负载CPU及双端资源、真实本地TLS/curl计数、原因子信号重叠和实际模型/配置/合同身份绑定。复用原调度、私有配置、档案、页面及现有CI；没有新增运行服务、收费依赖、交易或发送。准确组合源码的原完整CI及浏览器、登记回填和正常合并完成前不增加分子；完成后仅这10个原ID使56→66，测试数量不计任务。源码/私有配置控制与知识读写消费者、信号版本证据、SW缓存代次须同批核验/回退；原档案及运行期间新增数据保留，不把撤回、过期、模型未知或生产现场未知改成已认证。未部署、重启、外发或交易；原生产门禁和全部历史交接保留。详细本地与准确CI回执在本次PR及原LINKAGE矩阵末节续记。

> 2026-12-07 · 原24项R12/R13增量未部署：原公开队列失败状态保留、同批原六目标识别及真实缺失读出。server.js、opportunity-observations、radar-rule-execution、radar-pattern-execution、native-technical-pattern-evidence、nova/radar-receipt-view与SW14须同批发布/回退，并保留#830及此前全部依赖；无数据格式迁移或私有配置写入。原生组合366/366、Web43/43、1440/390编辑/查看四旅程和静态通过，准确新CI与正常合并另验；全部门禁通过后原软件23/24，R24仍待生产。16:43–16:44只读确认生产20261205aa、单进程加载磁盘一致、网关independentRecovery=false及业务访问码保护，沿用既有独立恢复门禁，未部署/重启、外发或交易。完整范围见原Radar台账末节。

> 2026-12-07 · 原24项原价格证据修复，未部署：em.js仅补原spot未复权声明；Radar分离可核OHLC与未知归因；原历史比较拒绝明确错股/复权/撤回并禁缓存复用；analysis仅追加原回撤比例，原强势阈值/评分不变。上述em、analysis、opportunity-observations、native-technical-pattern-evidence、radar-next-session-review、nova/native-pattern-readout、nova/radar-receipt-view与SW13须同批发布/回退，无数据迁移或历史倒填，不删档案。原40文件442/442、Web43/43及双端页面通过；原Web构建生成包字节一致。新准确CI/同树合并见本轮PR。原24项软件结案纠偏20项，R19准确新门禁完成后21/24、工程23/24；生产验收R24仍未通过，原141/41不动。未部署、重启、外发、交易或增加费用。

> 2026-12-07 · 原41项最终主线同步：原候选8aadbcd2推送时主线已正常合入#828至35250126；完整纳入其18条路径及三个后台修复，两份交接文档保留双方全部原行和相对顺序。原41六项验收条件及12/41的合并生效条件不变；原141本批新增六项由#828继承，不重复计入41，原UI/静态产物源码未改变。新的准确组合全CI、浏览器与受测/合并树仍须验证，未部署。

> 2026-12-07 · 原41项六项收口发布边界：接原#753 4e967756并入dev f51925be，修复C08权益/退出回执、D04无效资金角色、补D06冻结暂停/显式恢复，继承E01设计整合与E04简报，完成E06真实单文件和缓存验证。最终组合定向477/477、Web43/43、构建18/18、CI登记16/16、静态/类型通过；实际Chromium与原SW迁移证据见 `docs/validation/fayo-intelligence-skills-1.2/v3/increment-41-closeout-20261207.json`。六项计数仅在#753准确最终全CI及实际浏览器通过、受测与合并树一致后生效，dev由6/41到12/41，剩余29；原141/Radar24计数继承不动。没有生产发布或重启。发布/回退须原决策证据与消费者、原实验写/读/摘要、nova与SW分别成组；保留所有历史和实验回执，暂停只在同步回放前，恢复后中断不得自动重跑。

> 2026-12-07 · 原141再次正常同步并行#829：最新dev f51925be，仅新增浏览器脚本及Radar文档/回执；本批业务源码与所选工作流文件无新增交叠。双方HANDOFF/DEPLOYMENT全部原行/顺序保留，A38历史9/10及17登记/16全匹配的披露不变。当前组合以其自身原完整CI、实际浏览器、覆盖/冒烟及正常合并为准；最终回执记同一PR#828和合并提交。原六项及50→56条件不变，未部署/外发/交易/增费。

> 2026-12-07 · 原141与并行#826正常合并续接：dev951a9acd；原e3d700e后台14468/14468通过，但新组合另验。仅共同HANDOFF/DEPLOYMENT前缀冲突，双方全部原行/顺序、Radar源码和测试均保留。本批3个core修复未变；A38共享journal新增可选内部预算，原默认读取及写入兼容，真实组合8文件81/81通过。按原B38保留d724精确历史回执，当前17份登记/16份全匹配，A38为9/10、files-changed；不删引用或改旧CI身份，不冒充当前整树验收。新组合准确CI、13条A38当前标题核对及浏览器/覆盖/冒烟和正常合并另验，统一记录在同一PR#828、其正常合并提交及原矩阵末节；正式仍50，六项仅全部通过并正常合并后56/141。未部署、外发、交易或新增费用。

> 2026-12-07 · 原141本轮10个原编号集中结案：#822已正常合并092bf400，A22/A26/A34/A41使正式46→50；#828本节在最终准确头原CI与浏览器门禁通过并正常合并后仅新增A32/A38/A46/A47/A48/B35，合计56/141（39.72%）、85黄、0红。源码d7246129与实际测试合并0fcd6b3e同树e0b38abd；V6 CI47770224197/verify146464976860原生14468/14468、0失败/取消/跳过。5项新增工作流86条、B35真实10次正常启动；A24/A25共享30条证据刷新但不重复计数，原51候选与50治理不增项。准确登记头CI仍由PR#828独立约束，详见原LINKAGE矩阵末节和WORKFLOW_SIX_828_ACCEPTANCE_RECEIPT.json。原本地首轮32失败/5跳过及32失败标题全部复验通过的记录保留，不冒充本地全量成功。未部署、未新增费用或外部服务、未真实发送或交易；原真实供数、用户账本、自然交易日结果和接收门禁保留。三个core修复须同批核验和回退，禁止删除原历史或运行新增档案。

> 2026-12-07 · 原141本轮六项集中收口候选（A32/A38/A46/A47/A48/B35）：继承原#822准确9db6c075及其四项结案候选，不重做已完成项。实际修复原报告引用撤回变化遗漏、盘后池expiredAt失效回执及自选条件字段顺序造成的重复提醒；原报告/盘后17文件129、盘前9文件125、自选3文件52、热点HTTP重启/原图表消费者及启动10真实实例均有本机原生回执。完整准确组合CI与原登记回填随后在同一PR完成。运行入口不变，三个原core文件须按本次提交一起核验和回退，不能删除运行期间新增档案。当前尚未部署，不新增收费、外部服务、行情采集、调度、发送或交易权限。生产真实供数、自然交易日结果、接收和持续稳定性保留在原未完任务。
> 2026-12-07 · 原24项 R22 / #829 验证入口续接：仅扩展原 scripts/fayo-opportunity-visual-browser.cjs，仍由现有CI登记运行；实际原HTTP/worker与合成档案完成1440/390、编辑/查看、非空/按日/未知收益/失效输入/权限/溢出验证，组合专项64/64。复用原#826的全部运行文件及发布/回退边界，本次R22测试无业务入口、配置、数据格式或缓存版本变更，撤回时只撤该测试增量。默认浏览器启动器缺实体二进制的失败已保留，改用现有固定Playwright1.57/Chromium143后实际通过，未安装新依赖。准确最终CI与同树合并见原#829；生产仍未由本轮部署/重启，原独立恢复等发布门禁未改变。真实行情、实体设备和实际送达未由夹具认证，原24/141/41状态及分母不调整。

> 2026-12-07 · 原24项 Radar #826：原编辑者跨日查询扩为最多512个留存证券日单元，整个查询共享32MiB/8192条日志预算；超限丢弃全部结果，旧32单元回执仍可读，原31日/1024根/512规则版本及每单元限制不变。原生Node24.22.3已复现新增磁盘测试正则错误（2通过/1失败），修复后后端、前端及真实磁盘/HTTP三文件54/54通过、0失败/跳过；正式雷达页双端浏览器与最终组合CI继续核验，最终结果见同一PR回执。影响原同源后台及nova入口；radar-strategy-cohort、radar-next-session-review、production-signal-journal、radar-cohort-view与sw须同批发布/回退，无数据迁移。未部署、重启、外发、交易或增加费用；生产版本和真实行情未因本批取得认证。详见 docs/FAYO_INTELLIGENCE_RADAR_1_0.md。

> 2026-12-07 · 原24项辣条 R16/R20 组合候选，未部署：保留#825同股同价/原版本共振及#826有界历史查询全部实现；生产程序、定时任务、外发和交易未修改。R20发布或回退须同批包含 production-signal-journal、radar-next-session-review、radar-strategy-cohort、nova/radar-cohort-view 与SW12；R16须同批包含 opportunity-radar、radar-public-strategy-review 与nova/radar-receipt-view。无持久数据格式迁移，旧32单元服务回执继续可读。现有#826新增磁盘回归正则修正及非空断言（1816d5f9）已按原文件原生验证；相关53个不同测试通过（本地HTTP路由未跑），完整组合CI及同树合并仍待准确头回执，不能借父级绿色。恢复可按原PR撤销同批代码，历史档案不删除；部署权限和现场验收沿用原要求。

> 2026-12-06 · Intelligence Radar 第二批：原公开扫描同一子批逐规则执行收据，区分真实计算、缓存复用、重复证券、报价门禁、旧报价跳过；五个已有分支分别记录命中/分支未产生命中/未到达分支，非独立策略完整性或全市场覆盖。新纯统计模块隔离 Node 22.16.0 实测11/11；原 evaluator、server、回读集成测试与精确组合CI待验。首批草稿CI虽成功但完整测试步骤跳过，不作完整结案。六类策略原口径核对见专项文档；不改原141、策略条件、评分、行情采集、调度、交易和通知权限；不部署。前端继续避开并行 #753。回滚须同批撤除 evaluator/server/雷达读侧/新增统计模块。

> 2026-12-06 · Intelligence Radar 1.0 增量后台首批候选：复用原机会雷达公开队列和原观察回执，独立保存公开子批，按规则 ID/版本与证券去重投影公开档案；过期、跨日、未知、私密证据隔离，不生成全市场完成百分比，不增采集、调度、交易或付费权限。本地隔离原生 Node 22.16.0 投影测试11/11，原雷达集成及完整CI待验；未合并、未部署、不修改原141项状态。前端等并行UI工作线协同。回滚须同批撤除原雷达新增调用与新投影模块。见 `docs/FAYO_INTELLIGENCE_RADAR_1_0.md`。

> 原141正式41/141（29.08%）、100未完：B26台账#817已正常merge 19fbff38，准确bbe4原生14173/14173、真实DOM9/research36/静态互动/覆盖/空审查及同树核验通过。接续原A23：固定发布方SDK0.9.4（wheel SHA0bf71c60）确认TCP EOF空读循环无退出，真实SDK本机合成协议复现旧3秒超时/新返回不可用；两种正常协议返回逐字节一致。六个原受限入口共用新轻量运输保护，父预算、许可/日期/权限及研究标记不改；6专项、29文件147/147、静态/固定类型/治理13通过。原SDK Mock夹具补显式运输依赖，原断言保留，首轮失败留档。原已允许私密入口一次有界真实调用返回source-failed、没有可用数据；A23仍黄，本补丁无新增完整结案。未安装/升级SDK或启用VIP/Token/新服务，未部署/外发/交易/改配置；共享helper与六个调用者须同批发布和回退。

> 原B26工程验收结案登记：#815准确c9b1d5ab原生14173/14173、0失败/取消/跳过，真实DOM9/research36/静态互动及提交覆盖均成功，审查/线程为空，最新26efe主线合并树与测试树2707a6e9相同；正常merge 0389171d且读回同树。按原登记四条件核验有效输入复用、证据共享、实际重复调用计量及不新增计费模型；原调用边界和费用/推理未认证状态保留。17个原消费者151/151及原4机制文件30/30，真实私密临时文件/HTTP和原界面消费通过。本登记合并后新增仅B26，41/141（29.08%）、100未完，原B03为4/10；当前主线正式40/141。本地120根合成档案100次抽测，命中校验P50约4.2ms/P95约7.9ms、额外历史请求0，非生产SLA。无生产部署、配置启用、费用、真实交易、外发或数据格式迁移。

> 原141正式进度更新：#816准确1a933a50已通过原生14153/14153（0失败/取消/跳过）、实际DOM9/research36/静态互动、覆盖及空审查；最新6839即时合并树等于测试树6f0c237f，正常merge 26efe27a且读回Git树相同。原L29正式结案，40/141（28.37%）、101未完，原C03为2/10；B26#815仍待最终准确头CI与原完整验收。保留双方全部旧交接和证据，下方39表均为之前时点。本合并不部署、不外发、不交易、不改权限或费用。

> 原B26失败回执与消费者复核：原受保护automatic-evidence失败响应也返回同一聚合复用计数，经原新鲜授权回包器隔离；真实临时服务HTTP编辑/只读/无会话验证，不调用外部行情或模型。新增负例旧29/30，新4文件61/61；17个去重原消费者151/151、0失败/取消/跳过；界面原模型来源可复用并显示0次新请求，6个共享在途/48条缓存边界、身份变化及倒退时钟通过。原回包器既有no-store不改，新HTTP测试首轮错误预期已修正并保留日志。server/automatic-research与单模型接口/问答消费者须同批发布和回退，无格式迁移；本轮无部署、配置启用、费用、外发或交易。准确新头CI与原B26整体结案另验，原正式39/141不变，L29登记仍待#816。

> 原B26显式模型复用候选：在原单模型适配器与原封存研究问答内共享同一档案/截点/事实/引用修订的在途与短期响应，保留每次权限及输出复验；失败/无效输出不缓存，不同适配器身份不共用。原比较回执现按本次实际适配器调用计数，缓存/在途为0，本地规则与历史适配器另计；modelCalled保留既有模型来源契约含义。真实本机HTTP协议样本2次问答1次请求，非模型推理质量认证。原源码负例11/15、新直接消费者71/71、静态/固定类型5.9.3/治理13通过；扩大模型范围323通过、4项原可选依赖跳过不算通过。准确头全CI及原B26完整结案仍待，原141状态不提前变绿。无配置启用、费用、部署、外发、交易或历史格式迁移。

> 原B26有效输入续修（#815候选）：原观察、证据包、日历、工作区和收盘成员均经原读取器捕获为不可变快照，同一快照用于指纹与计算；首次行情封存后重新绑定实际消费输入。新增每类真实读取计数，名称回退也使用共享快照；保留失败、时钟倒退与未使用供应商隔离门禁。4文件58/58、静态、原固定类型和治理13通过，原失败日志保留。全局模型复用/调用回执边界仍待核验，B26仍黄；准确组合头CI另验，不增加原141结案，不部署/外发/交易/新增费用。回退仅撤本补丁及测试，无数据格式或配置迁移。

> 原141主线接续：dev bf751a0b；#814准确2108bf56后台14151/14151、0跳过及覆盖通过，实际浏览器仍待，未合并。B26在work/fayo-141-b26-revision-closeout复现并修复原证据目录修订缓存旧读/跨修订单飞，18专项、4文件51关联、静态/类型及治理13通过；新准确头CI未验，原B26仍黄。新增本地计算与原证据读取计数，不冒充全局模型/HTTP物理次数。PR792形态读出同文件增量未覆盖，813/814无运行冲突。正式39/141及16组原表不变；不重复810—812、不部署、不外发或新增费用。见原B26-evidence-revision证据与LINKAGE矩阵末节。

> 原141台账同步：保留已合并#813原41专项全部源码、测试、证据及交接正文；仅融合共同文档前缀，原L29验收范围和证据不变。准确组合头另验CI，不借父级绿色。

> 原141接续：#814准确2108全CI成功（原生14151/14151、真实DOM9/静态互动、覆盖），准确本地31/31，审查线程空，最新bf751合并树同c008d0db，正常merge到dev fb89c893。原L29按身份/独立信号/反证/原综合研究/页面/有界归档/日结论消费完整结案，原矩阵本登记合并后40/141（28.37%）、101未完，仅C03+1。B26修订补丁#815仍黄色，其余有效输入和准确CI继续补验。无生产部署/外发/交易/新增费用。见原L29-814证据及LINKAGE最新16组表。

> 2026-12-07 · 原41专项 D08 原历史解释证据续接：同条件前向收益统计保持原样，引用只取实际参与统计的 paper-estimate 样本，绑定完整有序样本摘要、入/出场原归档及知晓时点；超出6条的引用明确标示截断，完整成员指纹仍纳入解释回执。原阻断样本仍可审计，不作为收益引用；保留原权限、截点、费用和模型输入上限。实际源码隔离12/12（确定性摘要替身，不是原生或真实模型验证），新增2个原生归档/问答回归，精确候选CI待验。未新增费用、部署、外发或交易；原41正式5/41，不改变原141分母。回退仅撤本轮源码和测试改动，无数据迁移。

> 2026-12-06 · SIGNAL FIELD E01/E02/E03/E05/E06/F04：原完整CI 47667772648（14244/14268，24失败）及浏览器 47667772660（5处失败）保留。修复真实页面布局/交互：原雷达列表优先且信号场按需展开、归档按钮明确可访问名称、窄屏三指数同排、原决策计划前置保留全部依据/风险、日期切换重验sent保护流水；原研究夹具补真实classList及复用实际researchDisplayPhase，保留九项旧断言并新增状态断言。同步dev40211c7的B27及PDF回执共6个不冲突路径，原141计数不改。5JS语法及12项源码约束核对通过；真实原生/九视口新头待验，无生产写入、外发或新增费用。

> 2026-12-06 · SIGNAL FIELD E06：正式CI 47667142094 因实际2,103,342字节超原2MiB硬限制失败；原CSV样例改用现有无损编解码器内嵌，保持原下载字节、源指纹、凭据与发布预留门禁。新增真实构建/VM回归，准确新头CI与真实浏览器待验；不改生产、不增费用。见 docs/validation/fayo-signal-field-20261206/stage-23-static-size.md。

> 2026-12-06 · SIGNAL FIELD/C08/D06：原#794 executionSummary只读消费接入原四体系比较页；未知/零、身份、权限、成交计数及仓位边界15/15隔离断言，新增15项仓库原生回归待CI。依赖已合并#794；本设计仍草稿，最新dev整合、真实双端DOM和完整CI未验，不变排名/账本/策略/发布/费用。证据 docs/validation/fayo-signal-field-20261206/stage-21-arena-execution.md。

> 2026-12-06 · #775 并行主线同步：原准确候选 4f81bbc5 的 V6 CI 47609954708、实际浏览器 47609954789、提交覆盖 47609954725 均成功；原全量测试、实际DOM九视口及静态互动步骤真实执行，审查线程为空。候选独有源码、测试和证据原blob保持；共同交接文档保留双方前缀与全部旧正文。同步基线 5f106788b5df203a171e4936c0fd5161790e5fb1，新准确头CI与合并树门禁另验；不改变141分母、不部署、不交易、不发送真实通知。

> 2026-12-06 V3 Arena 原实验复用及回读身份门禁候选：复用原登记/账本及读写共同权限与报告身份检查，重复实验身份、重复终态、成功失败冲突、报告/登记输入指纹及资金配置错配、明确权限冲突、已登记返回的竞争复用均禁止自动重放或偏选结果；正常相同身份重试保留原报告。隔离 V8 原4/20、候选20/20（锁、日志、摘要构造及摘要比较用测试替身；不是原生 Node/实际磁盘/浏览器或真实策略收益验收）。新增原生持久记录和回读、无写入/执行反例，准确头 CI 待验。native-strategy-experiment 与原 view 必须同批发布/回退；不改原存档格式、策略权重、生产权限、治理状态或分母；无部署、外发、交易。见原 v3/native-experiment-reuse-identity-isolated.json。

> 2026-12-06 · #774 并行主线同步：原准确候选 1a1be085 的 V6 CI 47610746337、实际浏览器 47610746353、提交覆盖 47610746326 均成功；原全量测试、实际DOM九视口及静态互动步骤真实执行，审查线程为空。候选独有源码、测试和证据原blob保持；共同交接文档保留双方前缀与全部旧正文。同步基线 5f106788b5df203a171e4936c0fd5161790e5fb1，新准确头CI与合并树门禁另验；不改变141分母、不部署、不交易、不发送真实通知。

> 2026-12-06 V3 原实验读取边界候选：复用原 storageReceipt.availability 区分档案未发现/已校验空档案，旧服务非空原记录仍可读；拒绝不完整页、矛盾 hasMore，缺失计数保留未知。准确原投影隔离 V8 6/16，候选 16/16（不是原生 Node 全量、HTTP 或浏览器实测）。新增原生、HTTP及浏览器断言待准确头CI，部署/回退须原 workspace/摘要/界面同批，未改变原历史格式、权限、权重或治理分母；无生产写入。见原 v3/native-experiment-storage-page-boundary-isolated.json。

> 2026-12-06 · #777 并行主线同步：原准确候选 09e01eee 的 V6 CI 47610675003、实际浏览器 47610675023、提交覆盖 47610674990 均成功；原全量测试、实际DOM九视口及静态互动步骤真实执行，审查线程为空。候选独有源码、测试和证据原blob保持；共同交接文档保留双方前缀与全部旧正文。同步基线 5f106788b5df203a171e4936c0fd5161790e5fb1，新准确头CI与合并树门禁另验；不改变141分母、不部署、不交易、不发送真实通知。

> 2026-12-06 V3 Arena 原四独立组合比较账本核对候选：在原同条件比较入口核对完整估值日期、期末现金加持仓按原收盘价估值、原收益/回撤汇总、成交/阻断/持仓计数、实现损益及成交研究权限；明确买入须绑定原信号及下一交易日，错配时保留诊断但不展示受影响账户收益。正常原比较结果不变；隔离 V8 原1/22、候选22/22（原策略组合源码，数据/哈希/费用/风控/结算依赖替身与合成历史；非真实磁盘、完整 Node/浏览器或生产验收，也不是逐分现金守恒认证）。新增原生回归保留既有测试，准确头全CI待验。仅调整原比较读侧，不增加账本、策略权重、权限或费用，无部署、外发、真实交易；原治理状态及分母不变。见原 v3/arena-portfolio-comparison-reconciliation-isolated.json。

> 2026-12-06 · #767冲突复验：#768已正式合并dev d02d746e，其Git树与原候选e055c732完全一致，原生CI 47602445514/job 145933714162 实际14042/14042、0失败/取消/跳过。A26交易日志、A36每日复盘的3条变化文件引用与13条既有测试回执已重新绑定准确受测源码；原12个工作流未验条件及权限限制不变。原34条复验引用仍与原日志匹配，全部10个参考及12个工作流的56个不同源/测试文件与本次dev树一致。保留双方原交接；新组合CI另验。无生产部署或新增费用。

> 2026-12-06 · 原141续接：dev 6bc13afe 真实原生14002/14002（CI 47593638597/job 145905683743）；#752/#754/#755已合并。A50实际5/5原生、固定上游README/目标许可blob及5条去重资源核对通过，本地只读索引范围独立结案（原工程30/141，统一台账待同步，非生产）。另7个原技能回执按当前Git树及34条真实测试引用重新绑定，参考6/10→10/10、工作流9/12→12/12仅为文件回执匹配；保留12项未验条件。新登记隔离22/22，完整候选CI待验；生产未写入/未部署/无新增费用。原证据见docs/validation/fayo-intelligence-skills-1.2/REFERENCE_MECHANISM_ACCEPTANCE_B41.md与A50_RESOURCE_INDEX.md。

> 2026-12-06 · #768 合并冲突复验：原候选 a9e544f0 的主CI、浏览器与提交覆盖均成功；保留原始复盘源码与原生测试的确切Git对象，合并已更新dev 11f3949c 的文档及其他成果，原记录完整保留如下。新组合CI仍待验，不增加原141项完整结案，不部署或写入生产。

> 2026-12-06 · 原B03/B04/B21/B22及L28/L32复盘门禁续接：在dev 04d36f9a 实修每日复盘同股归档冲突，先前不可交易/停牌证据不能被后续省略覆盖；父级与逐根quality/feed冲突、撤回及显式日K可得时钟倒序阻断归因。旧21组负例中20组失败，修复隔离44/44断言通过，2个正常T+1/T+3结果与旧源码逐字节一致；新增原生真实临时归档4组及五窗口回归，准确候选CI待验。隔离调用原实际stockWindow及提取的原declaredObservationProblem，不含Node文件IO；不冒充已执行新原生测试。#767旧候选CI运行中、主线推进后交接文档冲突仍待融合。原141工程核对30/141（台账待同步），本批无新增完整结案，无生产部署、历史写入、交易/通知权限、依赖或费用变化。回退仅撤该源码/测试补丁。

> 2026-12-06交接：dev已正常merge#766为04d36f9a（准确9b17原生14022/14022、实际DOM9/静态互动、覆盖/审查/合并树均过）；不是生产部署。原实验页面/分页保存在work/fayo-v3-experiment-ui，最终准确头CI仍待，不能借父绿。生产最后只读0145Z仍旧版partial/archive-failed，独立恢复/完整回滚/运行时预检及真实交易日门禁未通过。门禁未过前禁止部署/重启，本线程不外发或真实下单；完整接续命令与剩余范围见HANDOFF.md顶部。

> V3原实验目录界面：依赖#766准确9b17，原研究“数据诊断”页只读摘要，不新建导航或请求；归档未认证/失败/仅登记/冲突保留，无完整账户/收益排名。9数据边界、组合静态31/31、原治理13及1366/390深浅阅读面浏览器通过，原模型/纪律断言保留；最小目标44px，抽测对比5.59/6.48。静态产物2023119字节未发布；准确UI头CI及父#766全门禁仍待验。原任务/分母/生产门禁不变，无部署/通知/交易。见原v3/native-experiment-ui-*。

> V3组合本地验收：保留#764/#765原历史及4964bef8收据补丁，8个运行文件逐字节同父级，607实际JS文件6052/6052、0失败/跳过，专项61/61、静态/类型与治理13通过。新准确头全CI/审查仍待验；原50 ID、原141及V3未知分母/32模块保持，未合并dev/部署/通知/交易。见原v3/readback-identity-receipt-combined-*。

> V3组合候选：保留#764准确86f5与#765准确b957原提交，另含4964bef8回放收据补丁；4处冲突仅追加交接/原治理条件，全部50个原ID、32模块映射及未知分母保留，三个执行路径自动无冲突。#764后台14015/14015已过但浏览器仍待验；组合源码必须重验，不借单项绿。未合并dev/部署/通知/真实交易。

> V3回放收据续接：原独立归因补齐与原生输入相同的4条显式时间关系，内部倒序收据阻断，不能凭早于开盘进入收益/匹配分母；新报告标注v6-independent-receipt-2，旧报告不改写。新增3组反例旧均失败，等价ISO/数字及部分/缺省兼容保留；新专项36/36，606实际JS文件6036/6036、0失败/跳过，准确头CI另验。原治理14/21/38补路径，不改状态/原141/V3未知分母。无生产/通知/交易写入。见原v3证据。
> V3当前：#763准确1cff698b三CI及真实DOM9/静态互动、push smoke全部成功，原生14002/14002无跳过，审查线程空，Git merge-tree同22b360ff，正常merge到dev6bc13afe。只读历史批已在相同源码树上ff接主线，54/54及443JS4662/4662、静态/类型/治理13通过，新准确头全CI仍待验。原分母/状态不变，生产未部署。

> 只读历史最终54/54及443实际JS文件4662/4662、0跳过，静态/类型/治理13通过；真实CLI禁加载计算模块仍读原报告，历史截止不暴露后来终态，旧偏好/字节不改。依赖#763准确1cff，父浏览器/merge及本批新头CI仍待验，无生产动作/新任务分母。见原v3 readback证据。

> V3历史实验读回续接：依赖#763准确1cff698b，复用原私密日志只读目录/原研究导出及CLI显式原报告。按asOf及原证券范围，不依赖当前源码来读旧报告，不重算/重放/建目录或锁；重复ID/冲突/孤儿/未知协议或范围明确待核。54项专项/原协议及443JS消费者4662/4662、0跳过，静态/类型通过，治理补记另验。原14/28/38补路径不改分母/状态，无独立页面/新引擎/生产动作；父准确CI及本批新头都须另验。
> V3影子策略身份续接：复用正式多策略原身份判定，影子固定/动态比较遇重复ID或旧身份明确未知，不把版本/名称/暂停差异当独立证据；正式评分及同因子折扣保留。旧新增3组全部失败，新专项31/31；606个实际JS文件两组6035/6035、0失败/跳过，准确头CI另验。原治理14/38仅补路径/条件，不改状态、原141或V3未知分母。未部署/通知/真实交易。详见原v3/README.md。

> V3实验复核：登记ID明确限字符串，新增数字/布尔拒绝，避免与字符串锁键混淆且不建日志；41/41、442实际JS文件4649/4649、0失败/跳过，静态/类型及治理13通过。原4bbbaa4c及其CI保留为旧候选，新准确头必须另验；原历史实验范围/默认开关/生产阻塞不变，无生产/通知/真实交易。

> 历史实验最终本地41/41及442实际JS文件4649/4649、0跳过，静态/类型通过；原工作区摘要兼容、有界元数据及原偏好/字节保持。原治理14/37/38补路径，不改状态/分母。准确新头CI和实际实验未验，0037生产仍旧版partial/archive-failed且无独立恢复；无部署/通知/真实交易。详见原v3证据。

> V3当前：#760/#761/#762已按各准确头全CI及真实9视口/静态互动验收后正常合并，dev fbf7d40b；原生13971/13977/13982均0失败/跳过，Git live merge-tree同测试树，reviews/threads空。原v3 merged-ci回执留存，非生产验收。新历史实验复用原统一研究/四账户/私密日志与锁，显式启用且默认100万元、冻结实际参数/输入/源码观察；登记先于原生计算，失败及异常中断不自动重放，完整结果不截断。仍为历史基础部分，准确头CI/真实实验/界面及调度未验，原141/V3未知分母及32模块不变，无生产/通知/真实交易。

> V3组合冲突复核：只读查询上限100实际25个开放PR，四运行文件逐一按各头真实merge-base审查；除本执行器依赖#760/#761，仅旧草稿#702/#708共享账本/A08路径，两个草稿的这两文件SHA均与当前dev af7608aa相同，非新开发冲突。保留原分支，不借路径相同宣称整PR已集成；新A08仍待准确头全CI，无生产动作。

> V3当前：A08原10e15f6d与#761准确e936dad1（内含#760完整历史）在隔离分支融合；仅四处追加交接/治理冲突，原50 ID与双方条件保留。200实际JS文件2077/2077、0失败/跳过，静态/类型及治理13通过。#760准确0263后台CI实际13971/13971及覆盖/推送冒烟成功，真实浏览器仍待结果；#761覆盖首次GitHub错误/冒烟时序失败，确认真实冒烟后仅重跑该失败检查已成功。依赖及新准确头全部CI/审查前不合并或部署，原141/V3未知分母不变，无生产/通知/真实交易。

> V3风险指标续接：原A08修复ok内Infinity被JSON抹为null、市场残差中间平方溢出、无效日期及稀疏市场样本；缩放回归保留可表示残差，最终不可表示结果明确未知。相同5组旧0/5，15实际JS消费者115/115，静态/类型通过；固定种子200普通样本与旧指标容差一致、输入不变。原治理14/38仅补路径/条件，无排名/策略/生产权限变更。2330只读生产仍20261205aa、partial/archive-failed，PID改变无退出原因，非本执行器重启；原141/V3未知分母不变。#760/#761各准确头CI独立待验。
> V3当前：#761完整融合#760准确0263原历史，运行源码无冲突；四处追加记录/原治理冲突保留双方，原50 ID未变。风险门禁再复用既有冲突契约，明确非false的冲突声明保持未知；新相同6组旧1/6，187实际JS文件最终2009/2009、0跳过、静态/类型及治理13通过。首次组合2007/2008含1可选依赖跳过，固定解释器跟进7/7及最终重跑均留证，不抹失败/跳过历史。准确新头CI与依赖#760仍须实证，不借旧绿。无生产/通知/交易，原141/V3未知分母不变。

> V3独立风控续接：复现原行情停牌而策略省略字段时仍显示证据完整；原研究门禁改为候选+原行情+交集同股证据共同否决，未知风险不冒完整，保留候选排序/来源及输入。相同5组旧1/5、新相关16/16，21实际JS消费者193/193，静态/类型通过；其他股票风险不污染本股。原治理20/38仅补路径和条件，无生产/通知/交易，原141/V3未知分母及32模块状态不变。#760准确c7c401c0完整CI运行中，不借旧绿。
> V3当前：#759准确9b684dea三CI实际成功（后台13965/13965、真实9视口及静态互动、覆盖），已正常合并dev af7608aa。结算守恒接该主线仅追加文档冲突并保留双方，原治理自动融合；168个实际JS文件1840/1840、网页43/43、静态/类型及原锁构建通过，dist字节未变。新准确头CI仍待验。结算/账本必须同批发布或成对回退；无生产写入/通知/真实交易，原141/V3未知分母与32模块状态不变。

> V3结算续接：复用原账本批次数量守恒，补公司行为股份越界、合计成本写回及研究未知余额被||0抹零的问题；旧6组1/6，新专项22/22及118文件1208/1208、静态/类型通过，五类正常结算与固定旧源码完整结果相同。corporate-settlements与paper-account-ledger需同批发布/成对回退，无历史格式迁移或数据写入。原治理14/38补证，不借#759旧绿，原141/V3未知分母不变，无部署/通知/交易。

> V3当前：#758准确b762三CI实际全部成功（原生13956/13956、真实9视口/静态互动、覆盖），已merge到devba76bdc0，原#740原历史随之merged。时间线/研究来源接最新dev，仅追加记录/原治理冲突并保留双方；76文件854/854、网页43/43、dist一致、静态/类型通过。准确新头完整CI仍待验；生产治理未发布，无部署/通知/交易，原141/V3未知分母及32模块表不冒绿。见原v3证据。

> V3研究来源续接：原价格事件冻结入口复用身份/冲突校验，阻止归一化抹掉异股归属、父级/feed/逐根冲突或撤回；原档案字节保留。原4组旧1/4，新相关36/36及20文件227/227、静态/类型通过；未纳入#758、不借旧绿。#758 b762后台真实13956/13956及覆盖成功，准确浏览器仍待验。原治理2/3/38补证，原141/V3未知分母不变，无生产/通知/交易变更。

> V3续接时间线：devcc5a7a1c原只读投影补目标日15:00成熟性，过早/无效日期回执和修订不冒作已评价，较晚调度不阻止真实成熟；相同5组旧1/5、新5/5，相关95/95、静态/类型通过，原夹具调整为连贯目标日时钟并保留原断言。原治理21/38补证，无生产/账务/历史写入。#758 b762准确远端CI仍待验；生产2227只读仍partial/archive-failed、周五盘中缓存非收盘、无独立恢复。原141/V3未知分母不变，详见原v3证据。
> V3当前：#757准确bc0ceea6后台13944/13944、真实9视口/静态互动及覆盖全部成功，已正常merge为devcc5a7a1c。#758原6ed28268网页CI拦下遗漏重建的tracked analysis.bundle.js，后台跳过；现原锁依赖重建同SHA/99578字节，网页43/43与静态构建14/14通过，准确新头完整CI仍待验。原回执12组仅9匹配（24/42/43待复核）、参考10组6匹配，未刷新冒绿。未部署/通知/交易，原141/V3未知分母不变，见原v3证据。

> V3组合当前：#740原历史与5650e40d历史状态修复、#757依赖在7c663831完整融合，只有追加记录/原治理14与38冲突并保留双方；58文件632/632、静态/类型通过。#757准确bc0ceea6后台真实13944/13944及覆盖通过，浏览器22:19Z仍在运行；依赖及新准确头CI/审查全部通过前不合并/部署。原141/V3未知分母不变，无费用/权限/通知/交易变更，见原v3证据。

> V3量化续接：原#740七提交以dev71753b63隔离融合；原完整CI一项A5失败已复现（本地24/25），保留最终溢出拒绝并改为解析期望核验可表示标准差/夏普。57直接消费者、治理10/10、静态/类型通过；扩展入口误将.py交Node导致失败，Python跟进5通过/1可选依赖跳过，未借此称全套通过。准确最终头CI待验，未合并/部署/通知/交易，见原v3证据，原141与V3未知完成率不变。
> V3历史状态补缺：复用原共享historical-session，补两套旧账务及模型入口的null回填漏洞；相同6组旧0/6、新6/6，31消费者首次310/311被原浏览器源码一致性门禁拦截，同步既有vendor后311/311及双端60/60通过，静态/类型/治理10通过。新报告保留状态语义标识，旧缺省仍未认证。与#740待组合准确CI，不能借#757旧绿；未部署/外发/交易，原141/V3未知分母不变。见原v3证据。

> V3当前：#756准确6a4dd5b8三CI（含实际13937原生及9视口）通过，原4中间merge真实smoke补齐后覆盖复跑通过，已merge到dev71753b63；#752/#754/#755保留原历史随之合并。接续原治理34/38修复V1冷却分类迁移/域名根点绕过，255消费者、20治理、45格式回归及静态/类型通过；V1读/V2写保留旧other未归属限制。旧版本不能读V2，生产回滚连续性仍待验，不删冷却。准确新头CI待验，未部署/外发/交易，V3未知完成率/原141分母不变。见原v3/README.md。

> V3持续目标：#746准确8d942ce0三CI及实际浏览器均成功，主原生13923/13923，已正常merge到dev1ae2ae18（非部署）。隔离接续#752/#754/#755原历史，新增既有私密治理的文件回执摘要；12登记/10文件一致/2待复核，不当任务验收。新3反例旧失败，新最终105/105、原operations浏览器和治理13/13通过；摘要前融合完整13933通过/1平台跳过不能冒作最新全量。准确新头CI另验，原141分母不变。未部署/重启/外发/交易，无新增费用；生产归档旧版、恢复入口/真实交易日等阻塞保留。详见原v3证据。

> V3旧准确头d668ae41三CI实际成功（47565606141/47565606158/47565606259），主原生13916/13916、0失败/跳过。后续逐日状态/#743融合提交将统一推送另验，未借旧绿签收，未合并dev/部署；新提交仍保留独立恢复/授权/真实交易日门禁。

> V3并行冲突再核对：上限100检索返回29开放PR，28个其他准确头已取得；#753共享策略比较视图，旧#726/多份UI草稿共享路径均留档。#743已为当前候选祖先；其他草稿未合并/覆盖，git merge-tree仅文本预检，不借用其验收或改原141统计。证据在原v3目录。

> V3审计续接：固定上游SHA追加历史/依赖与#1/#64/#66/#69核对；原离线审计增加31条逐笔mock测试，100/100、0联网。生产3既有包tar完整性及隔离两程序提取通过，旧server不同于生产，私有数据/服务恢复及候选新备份仍未验。未部署/回滚/外发，见原v3证据。

> V3接续#743准确8160a680全部原提交：仅追加记录冲突两边保留，governor自动融合，41/41通过。旧→新私有冷却演练0联网、状态原字节保留；旧版会阻断全部来源，生产回滚连续性仍未通过，不删冷却绕限流。未启源/部署，准确合并候选CI另验，见原v3证据目录。

2026-12-05 · V3公平分组/路径门禁候选：原比较绑定行情/快照/Python证据/费用条件身份，缺证不分组、明确原生行情冲突拒绝；原持久研究账本复用privateRoot拒绝父路径链接、公开或非0700目录，每次操作重验。旧反例保留，11文件82/82及原运维全浏览器通过。路径检查非OS沙箱，旧不安全目录不自动迁移；排名/生产认证仍false，新CI待验，未合并/部署/外发。见 docs/validation/fayo-intelligence-skills-1.2/v3/README.md。

> V3最新验证：补齐隔离原模型依赖后完整后台13919通过/0失败/1 Linux无pwsh跳过，TAP完整性、原静态及类型检查通过；源码SHA/日志摘要已归档。只读发现网关容量源码已由60升级500（会话同常量），旧容量阻塞需重判，完整运行时预检及独立恢复仍待证，未部署。

> V3逐日状态续接：历史明确状态覆盖当前字段，未知状态拒绝，执行模型V3；旧3反例失败，新56/56及原operations浏览器通过。7个生产程序SHA已核对，治理配置生产缺失，候选未生效。首次全量缺Python模型依赖30失败/5跳过；隔离补原固定依赖后全量重跑中，准确新头CI另验。未部署、无账户/权限/通知变更，证据仍在原v3目录。

> 2026-12-05 V3续接：开盘涨跌停约束复用原historical-session，执行语义V2、旧回放须重算；治理表保留滚动/焦点。组合49/49、root审计64/64、原完整operations浏览器通过。官方日历唯一限预算调用503，未准入；#743 draft保留依赖，原141分母不变。准确新头全CI另验，未部署/重启/外发；生产恢复入口、真实交易日及T+n仍阻塞。证据见docs/validation/fayo-intelligence-skills-1.2/v3/README.md。

2026-12-05 · V3原治理/原运维接线候选：32需求模块关联原治理和L编号，不新增任务分母；有效任务数/完成率未知。39项原生及原运维19视图/38窄屏浏览器回归通过，390/1366新表真实夹具通过、无业务API调用。4acc108a三CI已实际成功；接收dev a59f7b59后79项组合通过，新UI头另验。生产server排除已检查网关挂载后精确匹配0960c363，完整目录/退出原因仍待；未合并、未部署/外发。见 docs/validation/fayo-intelligence-skills-1.2/v3/README.md。
> 2026-12-06 · 原A50资源索引实际接线：复用既有51候选及5条固定资源，原学习状态命令增加只读--resources查询及历史时点门禁。隔离实际11/11断言，新增5组原生测试待准确CI；未增加生产绿色、外部调用、费用、权限或部署。见[证据](docs/validation/fayo-intelligence-skills-1.2/A50_RESOURCE_INDEX.md)。
> 2026-12-06 · 原A37/B25/L34研究记忆及B03数据证据续接：以dev c34aff46 为基线，原个股记忆在归一化前拒绝父级/嵌套行情冲突、撤回和显式模拟标记；结果修订检查原始可得时间，等价ISO/毫秒不误报，不改历史首分数及未来截止条件。实际隔离源码85/85通过（原72项失败反例）；新增原生持久化与四时间字段回归2组，完整CI待验。未部署、未变更交易/通知权限、无新增费用；原A37/B25/L34/B03不提前销账。回滚仅撤本次源码补丁。

> 2026-12-06 第40批续：#745准确头原生13820/13820及所有必要CI通过，已合并dev 4bdd077f。#747已切回dev且并发追加L06验收台账35cb24d2，保留有效成果。集中修复原每日1/3/5/10/20日全窗口、重复结果、原共享学习标签冲突与时点缺口；隔离复盘原1/27→新27/27，B22反例失败→通过；准确新源码原生CI待验。主线台账17/141，候选18/141，其他现场要求保留，零费用、不改生产或权重/交易/通知权限。见[固定矩阵](docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md)。

> 2026-12-06 第39批：承接#745原正在CI的精确d044b44b候选，另建堆叠候选。L22原信号归档接续真实producer身份、旧档案无重复迁移、新记录本地指纹和原数据时间/口径/冲突门禁；实际隔离定向原5/27→新27/27，原真实扫描器/重启归档原生测试增强，尚待准确新头原生验收。主线16/141、候选继承L05为17/141，本批不新增正式绿，不改生产、账户、策略权重、通知、权限或费用，#727仍需合法解除60文件发布容量。见[固定矩阵第39批](docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md)。

2026-12-05 · V3流动性增量候选：原独立组合复用execution-risk前日参与率/成交额约束，支持分段退出与成本/费用守恒；旧7反例失败，6消费者文件44/44通过。显式配置才启用，默认研究数量保留，成交片段统计口径明确。新完整CI待验，未部署/外发，见 docs/validation/fayo-intelligence-skills-1.2/v3/README.md。

2026-12-05 · V3同条件回放候选15526b65：原strategy-portfolio-lab绑定行情/信号/配置摘要，阻止旧收益套用新输入；旧反例失败、五文件37/37通过。无绑定旧结果需重新计算，不改历史交易；仅输入一致性而非验收认证。连同上游69/69及CI策略54/54证据待同一新头CI，未部署。详见 docs/validation/fayo-intelligence-skills-1.2/v3/README.md。

2026-12-05 · V3续接：#746旧失败仅日志尾空格，已修；锁定依赖后CI策略54/54，上游固定SHA离线69/69、Arena既有四组合复用23/23通过。独立venv不进生产，未联网/部署/外发。最新完整CI尚待，不将既有离线组合误称Arena最终验收；见 docs/validation/fayo-intelligence-skills-1.2/v3/README.md。

> 2026-12-06 第38批：#727已正式合并至6c1766a6，最终CI13819/13819通过，尚未生产部署（原子会话60文件限制、交接92差异文件）。独立续接按原141项销账：L05研究机制在准确已合并Git树上完成独立验收，拟新增1绿（17/141）；L06独立冲突门禁实际修复，V8负向260/260、正常/访问器8/8，准确新头原生CI待验，不提前签收。仅业务风险研究模块、原生回归及三份台账变更，不重做#727、不改正式权重/交易/通知权限、不触碰生产。保留固定验收矩阵、真实行情/自然日/登录后对账、P0发布及稳定性阻塞。详见 [第38批](docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md)。

2026-12-05 · V3续接候选：原网关Retry-After超长秒数溢出改为拒绝，旧反例失败、新六文件82/82通过；a-stock-data AST抽取187函数非接口数、均未准入。#746旧头三CI成功，新源码另验。未部署，原141分母不变。见 docs/validation/fayo-intelligence-skills-1.2/v3/README.md。

> V3审计候选（2026-12-05）：仅文档/证据，未部署；生产工具观察20261205aa，不代表dev SHA已上线。61项定向离线回归通过，正式现场/完整CI待验。见 docs/validation/fayo-intelligence-skills-1.2/v3/README.md。
> 2026-12-05 多源V2/Arena统一续接：继承#727后基线6c1766a6；供应商故障桶隔离及40项定向通过，仅开发候选。三方审计、完整适配接线、竞技场及生产均未完成；不改原141项分母。检查点见 docs/validation/fayo-intelligence-skills-1.2/multisource-arena/ 。未部署、未外发、零新增费用。

> 2026-12-05 第37批续接 #727：原构建重生成analysis.bundle.js，修复第35/36批定向76项中的5项失败（不足形态日期残留、V2/legacy测试输出契约误用），复测76/76；原网页43/43。既有150 MiB三文件已与热修一致；原16绿保留，本批新增0，完整CI绑定本提交待验。未合并/部署/重启，生产20261205aa、partial与进程退出原因仍待现场。保留原64提交及所有CI门禁。详见固定验收矩阵第37批。

> 2026-12-05 · #726 Intelligent Linkage 1.4 第1批（8个小任务，仍属P0部分推进）：业务源码73d15d4b，基线dac6c766，3业务+3测试文件。复用原持久化读回/回滚写入器，失败保留最后有效快照、诊断回调隔离、历史嵌套实时认证禁止、跨日行情及资金不视为当前、健康原因一致；新增6个原生回归用例。隔离V8使用注入I/O通过13项断言，6文件语法编译通过，非原生磁盘或整机测试。此前基线四项CI成功，新源码四项CI已启动且待结果。生产最近核查20261205aa、双端200，行情仍partial；本批零生产写入、无新增外部采集或依赖。下一批5–10项，优先40条联动路径登记与实际请求治理边界；待原生回归、真实消费者、正式发布及现场证据，不签收任何完整联动。

> #720同批验收补齐：0960c363完整后台13530项中13528通过、2项为固定旧发版锚点；原完整浏览器145547618443已成功（18分25秒）。仅同步两处既有测试版号到20261205aa，保留所有一致性/缓存/隐私断言和旧主页字节锁；两文件定向11/11通过。上一轮均已结束后再提交，避免同范围并行重复执行；最终准确SHA仍由原智能CI必要门禁验收。

> 2026-12-05 · #720正式收口候选20261205aa，继承dev4a65e9d8及#719/#721/#723/#724全部成果。两份原失败作业为跨屏首页复盘日期说明对比度1.837<4.5，并非K线夹具；复用现有可读文字样式，指数来源冲突不再作为确定点位展示，历史收盘与盘中统计分离。补启动扫描单飞/已完成阶段复用，限制错误日志仅记录脱敏governor状态，不绕过供应商退避。双端共用nova入口，与server/SW同步版号；旧历史主页字节不改。定向59项通过，旧启动调度反例保留；浏览器/CI/部署结果以本PR准确SHA与最终回执为准。生产此前aa、数据恢复partial；未签收真实交易时段、真实收码或全部来源恢复。只增量部署确有差异的运行文件，保留网关及全部私有卷，不上传测试/CI/历史源码。

> 2026-12-05 · #726 联合专项续接：源码6ccc55e8，14项固定上游文档、11项根许可文件、5项去重资源引用；Node定向6/6、确切源码隔离真实登记51/50/20及122路线校验通过，90个去重治理路径。未新增外部调用/安装/启用；37项文档待核验，生产20261204aa、行情partial，未部署。原#720/#725协调，实际运行/费用/资源基线/全量验收待证。详见 docs/validation/fayo-intelligence-skills-1.2/README.md。

> 2026-12-04 最终主线88001cff后端13482/13482通过；浏览器两次触发原20分钟整作业时限，分别在research36尾部及最后旧静态交互处取消，没有断言失败。只将原串行整作业上限改为25分钟，逐字保留所有执行命令、视口与单项超时；不重跑后端作业、不盲目第三次重试原配置。em.js已受控部署、双端200、私有文件及飞书指纹一致；行情供应商限制仍未签收恢复。完整原CI继续，不引入并行#721大范围变更。

> 2026-12-04 · 独立CI降本专项：基线3acb1d89，保留#717—#719既有回执及#720独立整改。新增AST/依赖风险L0—L4、PR集中验收、准确身份复用与有界浏览器资源调度；未知升L4，原安全/完整发布门禁不放宽。74项定向、三个变异、最低Node22.6对应32项、静态与actionlint通过；新准确SHA完整CI及远端耗时另验，未部署。见[专项记录](docs/validation/fayo-ci-smart-20261204/README.md)。

> 2026-12-04 最终组合 3acb1d89：#718/#717/#719已正常合并；旧 GitHub workflow 416904867 已由管理接口正式停用（204，disabled_manually），未伪造旧私有 journal 或声称撤销未知凭据。最终浏览器 CI 两次在月K点击失败，实际夹具日K接口因自然日未来K线/缺原始接收时点而等待回源。仅为该浏览器夹具选择服务器最近交易日并登记接收时点，操作前断言真实日K响应和图形就绪；原8秒断言与正式交易日/定稿门禁不变。Node22.23.5定向4/4及Chrome158双端32路径通过；原正式CI继续执行，不部署未通过候选。生产 em.js 最小增量及最终部署回执另行核对，保留全部私有数据和网关。

> 2026-12-04 remedy防错修复：仅server.js三张注册表，yierBoot两次启动机会、四个skip原因及yierNoPool缺口登记；41处调用AST差集为空、隔离启动留痕/守卫反例通过、npm run check通过。旧_test_remedy.js基线与修后同为50/52（两项旧index路径断言）；保留原文件，按未改的实际assets/app.js消费者复核同断言52/52。双端/飞书/账户/配置源码未改，未现场部署/外发。生产据用户为#713，不与dev版本混同；回滚只撤注册补丁。

> 2026-12-04 · 数据质量P0续接 #714，版本20261204aa。统一报告 `docs/validation/fayo-data-quality-20261204/`。修复当前样本/历史混用、缺失补零、估算成交额、共用报价冲突/复权/停牌门禁及原生页面过期读回；定向及双端隔离证据不替代真实行情验收。100项已登记但生产逐项验收未完成；缺正式后台原始证据，未部署、未外发、未修改私有数据。仅使用原CI/升级器，保留15秒、四连板、权限及最新合法配置/账本。

> 2026-12-04 P0 紧急候选：基线 #713 e543577f3f76eca5dcfe7985626616078dd9fbd2。用户报告 002197 7.76/10.32，以及12-04盘中混入12-01/11-26历史统计。确认原共用卡片直接读 row.price、精选合并可能借用另一记录行情字段、盘中统计未完整核验日期/时效/范围。原 dashboard 对已有候选从原 stocks 独立读取近15秒报价（单源未认证），卡片分开原记录价；无独立报价时显示待核验。盘中统计沿用原15分钟天气时效，历史收盘参考另列。隔离JS纯函数实际 21/21 断言通过；新增原Node测试待CI。未取得生产API、后台12-01至12-04日志、真实多源回包及全市场/全部消费者/物理双端证据，不得结案；未合并、未发布、未外发、未改账户/配置/历史。回退仅撤销本补丁。

> 2026-12-03T17:47:32+00:00 · 低额度最终交付候选。正式 dev `ffa5bfa87062a606d39cc4e72aa93ac98be146cb` 已经由 #704、#711、#709 接收 B/C 与 #705 有效源码；本次不重复合并旧 B/C 代码。对照 #705 净 103 路径，其中 101 路径与已审 C 完全相同，另两处为当前 CI 门禁与研究任务元数据包装，原授权及数据时点逻辑保留。本次双父合并补回 #705 全 27 个原始提交来源，只增加已复现的账户整数分写回、显式重置本金校验和对账异常显示修复。原版三项金额反例失败、修后通过；同源最终 CI、整机及精确 SHA 部署包以本 PR 和最终下载凭证为准。未部署生产、外发通知或交易。以下保留历史检查点。

2026-12-03 UTC · #709合并门禁：8ab74363完整V6 CI、双来源完整浏览器及54/54提交覆盖全部通过。执行合并时dev已前进至bb95a3bb（#711），正常merge保留双方源码；唯一workflow冲突去除重复profile加载，保留#711实际浏览器步骤中的一次受限profile/PDF预检及全部原检查命令，不改运行代码、权限、配置和数据。新合并头继续原门禁，不扩展任务。

2026-12-03 UTC · #709仅处理合并阻塞：远端33668610全量13441项/18失败已保留，6类原因定向修复。旧封存分析缺systems时保留读取、不给评测样本；测试加载真实四连板模块，更新ESM表达式抽取、0700复制夹具及授权队列异步等待，全部原断言保留。最低Node22.6受影响45/45通过；新准确SHA仍须原CI门禁，未部署、外发0、交易0。用户取消新增收口任务，仅合并此前已保存成果，非阻断研究继续留档。

2026-12-03 UTC · 最新主线协调：实读dev更新为3f7fb754（#701和#704 A已合入，B/C仍分账），#709正常merge为5c5fb5b3，保留全部历史与完整A/B/C新增成果；33个重叠逐项记录。已证明A父e2a4在完整C9ebe中、最新3b市场测试增强已独立吸收；合并前后整棵树33667c7c完全相同，无程序回退。此前“dev仍0df”仅为当时检查点。P0在途撤权/P1金额保护、C01/C02与L04已逐批保存，最终同SHA全量/双端/构建/资源仍继续，未部署、外发0、真实交易0。证据docs/validation/fayo-dual-resume-20261203/latest-dev-3f7/。

2026-12-03 UTC · #709继续组合：保留#702/#703/#704及#705—#708全部有效检查点。b78精确源码的双Node完整回归、65命令浏览器63通过/2失败与远端CI失败已独立归档；#704被取消覆盖工作流第3次及b78覆盖通过不替代整机验收。新组合吸收Node22目录夹具修复、Ubuntu官方受限PDF profile、研究三层/四方向及自动读交互修复、四连板盘中新发现硬否决、新闻档案有界读取和原G08恢复证据。120项、独立全仓审计、最终准确SHA全量/双端/构建/资源仍继续；C/H及新增账本反例分支尚未收口，不签收全部。dev仍0dfb8d43，未部署，真实外发0、真实交易0。

2026-12-03 · be最终验收纠偏候选：保留#707准确6dab及64提交；双Node原全量各13344项/3失败/1原PowerShell条件跳过，已完整归档且不签收。三失败均为旧合成夹具明示unadjusted却含半分币，实际账本正确拒绝；只修测试构造，保留原断言并补非法raw拒绝及守恒反例，程序/权限/适配器不变。继承#705最新7286834e的文档回执；新候选准确SHA全量/整机/双端/构建另跑，未合并dev、未部署、外发0/交易0。

2026-12-03 · 新统一候选20261203be：保留#702/#703/#704原检查点，以#706的64提交只读组合为基线继续#707，并吸收#705的真实业务增量及独立失败修复。原7bbc最低22.6全量13318项/37失败已拒绝并归档；历史研究口径、通知适配与非法报价反例按唯一owner整改，修后同一个最终SHA全量/整机/双端/构建重跑，不拼旧绿灯。当前仅候选版本身份与SW缓存同步，未合并dev、未部署、真实外发0、交易0；现场/样本外/独立在线资源分别待验。

2026-12-03 · 双线组合候选20261203bd：继承dev0dfb8d43、原stage4 bff及#702续接1d2818bc、审计#701/#703冻结7cb4d44a，未合并未部署。财报/规则/因果与审计修复分账、共享文档保留两边；最终准确SHA全量、原整机联动、双端、2MiB/运行包及恢复另行实跑。120整项和全仓审计尚未签收；实机/独立主机/自然交易日保留阻塞。[组合入口](docs/validation/fayo-dual-resume-20261203/README.md)

2026-12-03 · 续接统一索引：保留全部120行/原47+73历史口径，接入各域源码/接线/定向/双端/数据阻塞证据；59 wired-partial不等于59完成，最终全项/整机仍未签收。新增records浏览器随原CI执行，不关闭门禁。原#702/#703/#704保存，主线dev仍0dfb8d43；后续按独立新组合SHA集中运行。

2026-12-03 · 组合检查发现并修CI漏接：4d331824变更263/263，但静态检查正确拦新财报浏览器未接线；补实际命令并修cjs清单盲区，原3个漏列cjs也进入同一原工作流。静态13/13与check通过，完整同版浏览器/最终CI仍待重跑，未部署。见docs/validation/fayo-stage4-20261203/ci-browser-wiring.md。

2026-12-03 · E03/E07/F05/F08原工具修复：分组0/0、错误置信度与t表、重复样本、非法日期/权重溢出/长数组边界均有旧失败；组合12/12，独立12k行短基准旧9814ms→新32ms（仅两个统计helper）。未晋级策略、未声称整机提速；最终组合另验，未部署。见docs/validation/fayo-stage4-20261203/statistical-boundaries.md。

2026-12-03 · 开发组合检查点：保留任务一全部原提交与最新接线，组合审计cd2f72fc（含0312883和quant c6dcf553的有效增量）；仅交接文字冲突合并保留双方，源码无冲突。新组合定向/完整回归继续，dev未变，未部署。

2026-12-03 · K01真实原消费者修复：缺涨跌幅不再显示+0.00%，缺风险不再称无特殊风险，移除无通道证据的60秒必发承诺；原producer/sender/公私传输/恢复124定向通过，0真实外发。保留所有实际节流和门禁，组合版号/全量后续统一，未部署。见docs/validation/fayo-stage4-20261203/notification-close.md。

2026-12-03 · 跨资产与离线挑战接线：继承276f487b，7项原journal研究进现有诊断worker/私有API/nova；独立输入指纹与2000事件预算保护，原行情不变时新研究证据使缓存失效。47定向及1440/390原生页通过，真实样本外/现场不签收；组合精确SHA继续验，未部署。见docs/validation/fayo-stage4-20261203/crossasset-wiring.md。

2026-12-03 · 原A01—A08/E01接线：共用原诊断worker/journal/私有HTTP/nova，严格日线身份时点及601根/4组预算；37项定向与1440/390真实浏览器展开、导出、授权、账户保护通过。仍为研究展示，未认证样本外增量或整机完成；最终统一SHA另验，未部署。见docs/validation/fayo-stage4-20261203/indicator-wiring.md。

2026-12-03 · E01续接：修复趋势扫描跨未来窗选优却将短窗终点当成熟时点的泄漏边界；独立旧失败反例已保留，原E01/D07与新反例两Node各5/5。仅离线标签，接线/组合新SHA全量继续，未部署。见docs/validation/fayo-stage4-20261203/label-maturity.md。

2026-12-03 · 第四阶段因果滤波批次84a41109：继承独立dedb3fa4修复A05全样本预热改历史状态、A03首个有效价到来才补空前缀。原8反例失败，两Node原A族各20项通过、正常递推数值旧源对照相等；无生产消费者，不晋级模型。下一步组合审计7cb4+本阶段头、统一版号和准确SHA全量/整机，未合并/部署。

2026-12-03 · 独立交叉复核补修：B06复用原日历严格时点解析，拒绝不存在/歧义时点；研究快照clone前拒绝getter/Proxy/非JSON结构。两个真失败反例已保存，规则/日历/证据组合通过，等待最终同版集中门禁，未上线。

2026-12-03 · 第四阶段C08/E06续接：独立子批次0e9beea7已cherry-pick为422b3522，恢复完整主体/单位/期间/版本比较和同累计触达事件上下文，终点不同窗口不强行单调。原10反例失败、准确子头两Node各25项通过；根同版全量另验。matrix保留全部120行，未签收整项，未接生产权限。

2026-12-03 · 证据辅助批次：H05/H08补实际取得时点、分支冲突/补充版本和必需重验；L01修同引用跨内容静默错读及嵌套元数据可变。4个旧候选失败反例→10项定向通过；仍是离线辅助，不是生产已接线。原失败日志与台账同PR保存，最终组合待新SHA全量。

2026-12-03 · 第四阶段规则批次B01/B02/B03/B06：沪深2026官方条文及暂缓范围已读取，按市场/日期/阶段修复影子笼子max/min与科创差异；缺日历的上市状态返回未知，不再自然日近似。整数分BigInt舍入及2026一档保护进入原风险投影但仍消费原limitFor，不自动晋级ST新比例表或放宽原排除。15项规则/原风险定向通过，完整组合及现场仍待验；120行原检查点已恢复，非完成率。[记录](docs/validation/fayo-stage4-20261203/README.md)

2026-12-03 · H03独立交叉复核补修：编号“（二）母公司利润表”等表头先规范标题编号，再执行原单位/期间作用域重置；保留新的真实失败反例，未将报表正文行当标题处理。继承cd98d2a7及其原57项，新的定向/最终组合回执分开记录，未部署。

2026-12-03 · 双线续接第一批：保留dev0dfb8d43与原第四阶段bff09ce9全部21提交；独立work/fayo-stage4-resume-20261203修复H03/C06原财报/商誉消费者的负数、单位继承及旧值回退，原反例失败已保留，定向后保存，最终组合全量另验。独立审计承接#701，不宣称120项完成/合并/上线，不改正式权限、策略或私有配置。[阶段记录](docs/validation/fayo-stage4-20261203/README.md)
2026-12-03 · 独立审计AUD-P2-003：补普通恢复stage及发布读回后的完整目录成员集核对，拒绝晚到未列成员。原两反例失败，69项相邻恢复/密文/账户引用包组合通过；03391前批准确67项及语法已过，失败记录继续保留。真实现场恢复与最终组合整机仍分开，未部署。[台账](docs/validation/fayo-deep-audit-20261203/README.md)

2026-12-03 · 独立审计aa69检查点纠正：最后portable普通恢复用例实际66/67，曾误记67通过；失败已保留，修复stage发布后同步旧路径的ENOENT，改用保留fd或新dest。原67项现完整通过，不降低断言；准确新提交另重验，aa69不作为通过交付。未部署、未触及真实私有目录。[证据](docs/validation/fayo-deep-audit-20261203/README.md)

2026-12-03 · 独立深审继续AUD-P1-002：普通备份/恢复输出目录绑定inode与Linux保留fd，防故障清理删替换目录和父路径重定向；复用原secure机制为共享helper。原3反例失败；aa69追加portable后实际66/67，旧文字误记现已更正；发布后改同步新dest，67项相邻组合再过，准确新提交另验；外层账户恢复交原G线唯一修改，非生产灾备签收。准确提交/原整机由总管组合验证。[台账](docs/validation/fayo-deep-audit-20261203/README.md)

2026-12-03 · 独立深审第三批：AUD-P1-001接通现行网关成功流水→原收盘复盘，补新标签兼容并保留投递回执、撤回/冲突、非训练门禁；原14/2失败反例修为组合43通过，原任务实际持久化和幂等。当前确认P1一项、P2两项，非全仓缺陷总数；继承#701/#703，生产未部署/外发，最终整机由总管组合SHA集中验收。[台账](docs/validation/fayo-deep-audit-20261203/README.md)

2026-12-03 · 独立深审第二批：AUD-P2-002修复私密风险发送器丢弃4xx业务回执而把未知误归为拒绝；真实localhost反例及风险/回执/monitor组合32项通过，原去重/权限/配置沿用，无真实外发。AUD-P2-001已保存a030341e/#703并精确浏览器/语法通过；全仓审计仍未完成，最终组合由总管统一验收，详见[独立审计记录](docs/validation/fayo-deep-audit-20261203/README.md)。

2026-12-03 · 独立深层审计续接（基线#701@0436ae96）。AUD-P2-001确认原持仓草稿断言仍可漏掉1000ms延迟重读，并混计旧路由/POST；修为本次路由GET/完成状态、clean刷新正见证和受控时钟观察。仅测试代码，原变异失败/通过证据分别保存，未变异浏览器及2项定向通过；最终准确SHA与组合整机另验。六个原CI作业列表为空，未绕过action_required。完整范围尚未审完，见[独立审计记录](docs/validation/fayo-deep-audit-20261203/README.md)。

2026-12-03 · 第三阶段 20261203bc 部署验收。当前工程组合以 dev 359736ac 与 #699 的 29a91535 为父基线。桌面和手机复用原后台、雷达及图表；最终组合 SHA、原全量回归、静态与完整包、重启读回分别由同版交付回执标识。现场独立主机、真实设备送达和生产升级仍缺实证。 [144项台账及正式页面](docs/validation/fayo-stage3/README.md)
2026-12-03 · 第二阶段继续至20261203ba：已接收dev合并#698的359736ac；本分支新增原扫描链13节点指标复用、字段依赖失效/上下文释放与原候选池有界串行刷新。保留原行情/权限/账户/策略及旧输出，零生产依赖与配置迁移。新准确SHA回归、容量及浏览器证据独立记录，不借az旧绿灯；#699仍待审，生产未部署。前65公开验收索引现已定位并与136项按主题关联。独立常开节点、真实手机与飞书双通道送达仍待现场条件，授权仍有效，本轮未外发。详见[第二阶段记录](docs/validation/fayo-stage2-20261203/README.md)。

2026-12-02 · 第二阶段继续至20261203az：原研究诊断新增独立OHLC波动/跳空与路径风险，描述性接收历史和过去因果训练输入分离，原证据变更使诊断失效；原HTTP/worker/journal/nova双端复用。无新依赖/策略投票或生产迁移。Render现有服务为空，WorkBuddy当前上下文403；已获飞书公共/私密各一条测试授权，但无可调用原生产发送端，实际未发送。136项仍保留未研发/未验范围，不能签收全部。详见[第二阶段记录](docs/validation/fayo-stage2-20261203/README.md)。

2026-12-02 · 第二阶段136项专项第一批（20261203ay，未部署）。锁定dev87516a8a及完整集成候选#698@86e8743e，独立work/fayo-stage2-20261203。原历史指标补未完成K线和日期门禁、八个原输出公式字典接原研究HTTP/nova双端；不新增生产依赖/后台/策略投票。136项与37组源码候选登记不等于完成，前65原文、样本外、真实节点/手机/送达/恢复仍阻塞。精确验收、范围及程序回退见[专项记录](docs/validation/fayo-stage2-20261203/README.md)。保留原唯一更新器、私有卷及全部最新合法配置/账户/权限/历史，不用源码或旧备份覆盖。
2026-12-02 · 20261203ax 最低 Node 版本补充。Node.js 22.6 至 22.11 需要显式开启同步加载 ESM。原 npm 启动入口、全量回归和 Windows/WSL 控制器现已提供兼容设置。NOVA 原生前端与共用短线 CommonJS 函数分别声明模块类型。Node 22.6 的相关 34 项及主机控制器 25 项通过，静态发布文件 SHA-256 与既有 22.16 构建一致。最新工程包摘要及精确提交见[PR #698](https://github.com/solviq87-cpu/v6-stock-system/pull/698)。

2026-12-03 · 20261203az 接入已经合入 dev 的 #697，父基线为 `f50b51e9d1820af489b32c3f097fa077037b6c0b`。保留原图表延迟加载、私密动态分组和模板重开/复制，撤回后的旧报价不可再次触发。图形选股同一原始时点的价格冲突会单独计入覆盖统计，未来评分不可用于当前排名。Node 22.6 可直接运行原前端测试入口。软件合并、正式部署及真机通知各有独立回执。交易时段双端另验证了前复权原图与不复权三线的共同交易日。[图表回执](docs/validation/fayo-system-integration/merge-chart-readback.json) · [合并验证](https://github.com/solviq87-cpu/v6-stock-system/pull/698)

2026-12-02 · 20261203ay 已修复最低 Node.js 版本的研究子进程。行情证据、样本隔离及压力研究由浏览器与后台共用同一套函数，Node.js 22.6 正常启动、后台工作器和命令行可直接读取。只有原回归中直接加载 ESM 的旧测试需要运行器兼容参数。两次冻结版本分别验收，最终提交、完整回归及包摘要见 [PR #698](https://github.com/solviq87-cpu/v6-stock-system/pull/698)。

2026-12-02 · 绯曜 20261203ax 集成候选基于 dev@87516a8a，运行代码为 `86e8743e9693418dea77daede278d49da6a12d36`。电脑与手机沿用原后台、信号档案、行情权限及私密队列。此次汇入 #697 的归档图层、#690 可选 iFinD 和 #683 私有部署核验，另修复过期行情、同股合并、条件乱序、缓存与提醒预留并发。原静态发布、Windows/WSL 包和完整源码包均按此 SHA 构建。原运行目录保留配置、授权、模拟账本、研究设备、信号及读取状态。正式部署、独立介质恢复、真机锁屏和个人电脑关机后联网仍待现场验证。 [验收索引](docs/validation/fayo-system-integration/README.md) · [PR #698](https://github.com/solviq87-cpu/v6-stock-system/pull/698)

专业图表候选 20261203av 接入已合并的原生机会雷达 #693、提醒修复 #694、统一卡片 #696 及图表与规则 #695，集成基线 87516a8a477ec4f3afc7053a34202fff3fef61e4。首页、盘中新机会、个股图层及收盘复盘入口与验收见 [专项记录](docs/validation/fayo-visual-research/README.md)。

原主实例及持久卷继续使用；附加帧、评分与编辑偏好存于 data/opportunity-study，原信号仍存原日/股目录。回退仅回程序，保留全部私有数据。当前未部署。

2026-12-02 · 组合版本 20261203ad 汇入 dev@b7d83f8 的 #696。首页接收和历史查询沿用同一雷达，详情热力图按选中日期读取档案；保留触发标记、冻结条件及原设置读回。构建和检查记录见 [PR #695](https://github.com/solviq87-cpu/v6-stock-system/pull/695)。

2026-12-03 · 原机会雷达独立首页卡片候选20261203ac，从dev@8d780160（#693）继续。复用同一原信号档案/行情/监控/P03/SSE，接收元数据在原V6_SIGNAL_EVIDENCE_DIR/receiver-preferences.json（0700/0600，有界、锁、原子写入）；需要纳入原私有持久卷与备份，不覆盖配置/账户/授权。原公开行情观察按原10只批次让出执行时间，待处理/故障状态如实显示；助理写后核对使用原独立读取路径。无依赖和金融数据库迁移，无新增AI/进程/定时器；原恢复主页字节保持。原行情手动stocks刷新复用allStocks锁、90秒冷却与供应商预算，休市不使用旧报价产生新实时观察。精确候选门禁和未验范围见docs/validation/fayo-opportunity-radar-20261203/README.md。代码回滚不回滚合法用户数据及档案。本窗口未部署、未外发、未交易。

2026-12-02 · 组合候选 20261203ac 已接入 dev@cfa3f738d9ce033518ed4c72aab8bf4550e91895 的 #694，包括原提醒正文、价格来源及观察条件到期处理。交付 SHA、组合回归、容量及运行包摘要见 [PR #695](https://github.com/solviq87-cpu/v6-stock-system/pull/695)。原 20261203ab 测量单列留档，生产待现场验收。

2026-12-02 · 候选 20261203ab 的生产代码为 `6da29588c6c7ca971ef382760f0f7b40376c67e6`。加入原机会雷达的冻结规则和事件，原研究页增加收盘条件、三线和轮动。静态包为 1,959,240 字节。原 Windows/WSL 程序包在隔离 Linux 上完成启动、停止及重启，测试配置、模拟账本摘要一致。本轮未部署，现场私有配置、设备、飞书及独立恢复待验。回退只还原程序，保留最新合法私有数据。 [专项证据](docs/validation/fayo-opensource-20261202/README.md) · [PR #695](https://github.com/solviq87-cpu/v6-stock-system/pull/695)
专业图表候选 20261203av 接入已合并的原生机会雷达 #693，基线 8d780160bc0f2c4da44458b63a353d6419c4481a。首页、盘中新机会、个股图层及收盘复盘入口与验收见 [专项记录](docs/validation/fayo-visual-research/README.md)。

原主实例及持久卷继续使用；附加帧、评分与编辑偏好存于 data/opportunity-study，原信号仍存原日/股目录。回退仅回程序，保留全部私有数据。当前未部署。

专业图表候选 20261203av 接入已合并的原生机会雷达 #693、#694 和统一卡片 #696，集成基线 b7d83f8f6a25f6de165a6c227f56f23c2d32369c。首页、盘中新机会、个股图层及收盘复盘入口与验收见 [专项记录](docs/validation/fayo-visual-research/README.md)。

2026-12-03 · 机会雷达消息正文候选 20261203ab，从 dev@8d780160 接续。原合并摘要明确渲染用户条件状态、原报价时点及风险。生产未部署。

2026-12-03 · 机会雷达候选 20261203aa。基线 dev@40829a1；原信号档案追加机会状态，原自选接口增加可选价格条件，旧记录兼容。双端入口与现场边界见 [专项记录](docs/validation/fayo-opportunity-radar-20261203/README.md)。生产版本待现场读回。程序回滚只回源码，保留最新私有卷与原信号历史。

2026-12-02 · 产品观察候选 20261202aj，从 dev@82f93c8 继续。三所挂牌与停复牌披露、原竞价截止与补证、盘前池外机会双端自动读回、选股分页及四策略实证见[专项回执](docs/validation/fayo-product-closure-20261202/README.md)。生产版本仍待现场读回。 名册恢复同时核对北交所首页声明的全部分页，旧档案可以离线重放。 竞价精选须有匹配的原始开盘字段及本股新鲜报价。
## 20261202if：iFinD 免费授权后自动核对候选（未部署）

复用原个股及后台报价核对、日历及30秒治理，真实免费权限与独占私有预算有效后默认补充官方iFinD。原公开决策证据、策略、账户和交易权限不变，无新增常驻任务。额外预算文件必须保留于私有持久卷，回滚不得恢复旧余额；缺失/跨月不自动初始化。见[专项说明](docs/validation/fayo-ifind-20261203/README.md)。后端/nova/SW同版，历史恢复主页不动。真实账号、CI、双端与生产部署未签收。

## 20261202ai：117项联动续验组合候选（未部署）

后端/nova/SW版本一致。无依赖、数据库或配置迁移，无新增后台服务/任务；保留原实例、私有卷、config/access及guard、飞书双通道、授权设备、账户/持仓及学习/研究。只更正发布阶段映射、局部状态失效与维护展开状态，不改原发送或审批。最终完整SHA及门禁见交付PR，不能用旧SHA签收。回滚只回程序、保留最新合法数据；旧版本设备名称清理风险须继续防护。真实平台更新/手机/送达/容器恢复仍由原授权软件现场验收，具体步骤见CAPABILITY_CLOSURE.md。当前单仓库不改可见性、历史或凭据。

## 20261202ah：117项研究接线续验（未部署）

兼容原日历证据的高精度时间，保留原值并向上取整检查可用性；修复采集完整观察被research36解包隐藏及逐股因子误渲染。没有配置或数据迁移、依赖或接口变化。server/nova入口/SW统一ah，原四策略、15秒报价门禁、授权、飞书与持久卷不变。保留#686设备名称保护，回退不得让旧清理逻辑误删真实设备；只回程序，不回滚最新合法私有数据。原WorkBuddy唯一正式实例及外部连续性检查继续有效。实际平台、手机、送达及容器外恢复来源未验；未部署。

## 20261202ag：117项业务路径续验与保护性修复（未部署）

在#684合并dev后继续20项原生路径；修复原回测输入成熟性及设备名称误清理。无新增依赖、接口、数据迁移、常驻进程或定时任务；版本server/nova资源/SW统一ag，旧恢复主页字节不变。沿用原实例、持久卷、配置目录、四个权威设置文件及唯一发布者；不覆盖飞书、授权、账户/持仓和研究数据。回退只回程序并保留最新合法数据；旧版本设备清理仍有名称风险，正式回退前须由部署方对原设备台账实施只读连续性检查。未部署，物理设备/真实送达/容器外恢复来源另验。单仓库未来转私有仅作兼容准备，不执行可见性变更。

## 20261202af：117项能力续验候选（未部署）

本轮修复研究输入/新回执时序、源码编辑代次及异常组件状态消费，并补工程验收；后端/nova/SW使用同一af代次，历史恢复主页字节不动，无依赖、数据库或私有配置迁移。保留全部既有#682成果及原117/40/305要求。最终SHA和当前门禁见本轮PR；开发工作源码回执不能代替提交验收。回退仅回退程序到82f93c8，不回滚账户、持仓、飞书、设备、学习或研究档案。生产仍由原授权软件执行，单独记录实际版本、配置连续性、实机、真实送达及重启恢复。详见 docs/validation/fayo-unified-acceptance-20261202/CAPABILITY_CLOSURE.md。

2026-12-02 权威状态/精细联动候选20261202ae：后端/nova/SW同步，基线dev8d0e130。只改原读取/完成通知和消费者；无依赖/数据库迁移。原配置目录、私有卷、连续性开关、凭据、账户和授权保持原路径，禁止源码包回写私有数据。源码回退至ad不回滚用户数据。真实部署仍由原授权软件执行，本窗口未部署。验收范围及待验见 docs/validation/fayo-unified-acceptance-20261202/LINKAGE.md。
2026-12-02 · 私有完整发布第一阶段候选：保留旧静态自动更新，新增离线签名/精确包校验及停写期间四个权威设置文件的外部基线比较；旧公开发布增加私有标记和可停用门禁。仅本地新增脚本12项隔离通过，完整CI/实际平台接线/容器恢复待验。未启用标记、未变更仓库可见性或生产配置、未部署。见[专项交接](docs/validation/fayo-private-deployment-20261202/README.md)。

## 2026-12-02 内生治理候选20261202ad（未部署）

基线已合并UI #680及保护性#679 / dev3071dbf。最小改动包括两处后台结果→原治理投影、原学习无新样本复用和实际特征/模型校验的有界推理缓存；保留权限、原始时间、风险、样本及审批语义；无新依赖、存储格式或数据迁移。开发阶段原ZIP校验器改分块摘要，格式及校验标准不变，本轮未重打包。完整源码及精确验收见交付PR；已有20261202ac工程包是上一UI检查点，不能当作ad源码。

升级和回滚仍由原部署软件保留原私有卷、飞书双通道、设备授权、账户与冻结历史执行。程序可回退3071dbf，禁止以旧配置或旧档案覆盖升级后的有效私有数据。原40项、真实手机、生产配置继承、送达、重启和未来交易日待验继续有效。[原台账中的最终执行版](docs/validation/fayo-lightweight-20261202/README.md)。

2026-12-02 内生式最小接线追加：原模型文件ver3及原始统计结构继续兼容，零新增复用原文件和推理缓存，规则缺失修复一次。模型保存失败停止成功回执。原资源准入开关及正式模型/权重/账户/飞书配置沿用原权限，生产未部署。验证与回滚见同一L01—L15专项记录。

## 2026-12-02 总管保护性优化候选

基线 dev@36f9daab。统一接收#668—#677已读取的精确候选，保全全部原提交及任务编号。代码回滚点、三种同SHA工程、真实恢复演练、依赖审计与待验条件见[专项记录](docs/validation/fayo-lightweight-20261202/README.md)。正式仍由原部署软件升级原实例并读回配置连续性，候选及主线各自强制检查另验。源码归档不得覆盖最新私有配置、权限、账户、账本、通知unknown或学习研究数据。
## 2026-12-02 三组统一集成候选（20261202ac，未部署）

本次接收 #668—#677，并复核随后出现的 #678/#679；共享文件逐函数融合。#679 独有的三形态工程包、逐文件校验及恢复索引、只读审计工具和网页开发依赖 ws 安全修复继续保留。最终工程提交、40项总表、305项原条款映射及准确测试范围见 [统一验收入口](docs/validation/fayo-unified-acceptance-20261202/README.md)，最终集中测试与CI回执绑定交付PR精确HEAD。

新版正式 `/`、`/m` 使用同一 nova 入口，后端、入口元信息、JS/CSS资源查询与 Service Worker 同步版号 `20261202ac`；历史恢复页面保持原批准字节，不代表当前运行版本。新缓存代次只管理公共壳；私有API、行情、账户和权限继续从受保护后端读取。标签一致不替代源码SHA、产物校验和实机验证。

仅授权原部署软件更新原实例。升级必须保留原 `V6_USER_SETTINGS_DIR`、持久卷、config.json/access.json及guard、设备授权、账户/持仓/账本、冻结名单、研究与学习档案和通知回执；启用既有 `V6_REQUIRE_EXISTING_USER_SETTINGS=1` 预检。飞书公共与私密通道沿用原值，禁止从源码包回写私有数据；不建立第二个发送主实例。代码回退也保留最新有效私有数据，旧版启动前沿用新版外部连续性检查，先隔离演练再由部署方操作。

用户此前报告线上仍为 `738c92b617b9ca0a790c989ac029881ef05a864e`。本窗口没有访问或改动生产、没有发送真实通知或执行真实交易；真实手机、现有配置继承、容器重建及未来交易日观察均单列待验，不能把隔离浏览器或网关受理当作实机送达。

2026-12-02 · 第一组 #670 对比度收口：精确基线 fbbcc150 的V6 CI（12351/12351）、双端浏览器及提交覆盖均成功；真实浏览器204份对比度报告仍有3209次低对比度观测，不能宣称视觉全验收。新候选修复浅/深阅读表面与股票背景过渡，保留23项真实CSS断言及失败记录；d0eab576 后待完整复验。与第二组05c29ddc预审30共同路径中18个不同，组合由总管执行。原发布入口、私有卷、风控与权限不变，未合并、未部署、未通知。[真实验收台账](docs/validation/fayo-ui-technical-feishu-20261202/README.md)。

2026-12-02 · 第一组 #670 续作：上一候选浏览器与提交覆盖已通过，原生12,342/12,350，旧VM缓存夹具8项及独立HTML2项启动失败已修复源码，待新HEAD复验。视觉取证接入原浏览器；实际隔离视口4/4、配置存储新旧回滚9组通过。旧版不识别新版严格配置连续性开关，正式回滚必须由部署方保留新版外部预检，核对原挂载、原权威文件与guard、最新配置修订，严禁空卷启动或旧备份覆盖新数据。隔离演练命令 node scripts/fayo-settings-rollback-rehearsal.js OLD_V6_BO NEW_V6_BO 只用可信源码目录，不读取生产配置。两组28个共同改动文件中12个完全相同、16个不同；总管须重新固定双方SHA并组合回归。74项为71部分实现、1组合验证待执行、0完整验收。[精确源码、验收及合并清单](docs/validation/fayo-ui-technical-feishu-20261202/README.md)。未部署、未修改真实凭据、未交易、未发真实通知。

2026-12-02 · 第一组 UI/联动/飞书候选 #670 续作：窄屏业务状态隐藏缺陷、资产与证据未知态、移动可见视口、诊断刷新及第9代静态壳已提交。两批74项台账为69部分实现、3待专项验证、0完整验收；32项隔离回归实际通过（8份精确blob核对），整仓/浏览器新HEAD/物理设备/生产/第二组组合尚未通过验收。保留原数据卷、配置、权限、风控和部署入口，不合并、不部署、不通知。#670叠加未合并#668，精确候选以PR HEAD为准。[完整台账](docs/validation/fayo-ui-technical-feishu-20261202/README.md)。

2026-12-02 · #669第六轮（06-01至07-04）固定10项：原证据缺口、影响、采集回执、来源时点/身份核验、模拟资产及用户确认成交隔离、持仓风险；6项新进入局部、4项继续完善，累计47局部、13待核、0完整。第五轮精确e83d1ea9远端30检查28成功、2浏览器失败；完整回归12352/12352、发布包通过。两浏览器均为业务状态提示被旧CSS隐藏，已提交可见性修复，当前候选CI另验。第六轮实际隔离检查15/15；未部署、未交易、未真实发送、未改变账户账本或原策略。见[第六轮](docs/validation/fayo-ux-depth-20261202/BATCH6.md)。

2026-12-02 · #669第五轮（04-03至05-06）10项局部整改，8项新进入局部、2项继续完善，总41局部、19待核、0完整。第四轮精确f5dec562回归12325项中12323通过、2失败，发布包检查通过；首屏几何和两项回归已做候选修复，尚未确认关闭。第五轮隔离16/16通过；复用#668选定双通道及设置连续性保护，未合并dev、未部署、未操作生产配置/卷、未发送真实通知、未交易。当前完整CI、截图、实机及跨升级验收待完成。见[第五轮](docs/validation/fayo-ux-depth-20261202/BATCH5.md)。

2026-12-02 · #669第四轮（02-05至04-02）10项局部整改：术语、首页原决策/关注与风险、市场行情/资金、六类选股目录与逐股说明；6项新进入局部、4项继续完善，总33局部、27待核、0完整。上一轮发布包校验通过、浏览器搜索回归已修原名称，最终精确CI另验。本轮隔离15/15通过；全库DNS不可达，未全量或双端真实运行。保留#668独立候选的配置/飞书/安全区；不部署不交易，原策略、权限、账户、私有卷不变。见[第四轮](docs/validation/fayo-ux-depth-20261202/BATCH4.md)。

2026-12-02 · 用户调整为每轮10项，#669第三轮01-01至02-04：共享普通/专业阅读模式、导航去重、低饱和粉色视觉、原117能力与17工作区/22池清点；27局部、33待核、0完整。上一轮静态包超限与回放原时间/指纹可见性远端失败已取证，继承#668精确构建修复并修正回放；新候选自身CI仍待核。未部署、未改变账户/策略/权限/私有卷/发布入口。见[第三轮](docs/validation/fayo-ux-depth-20261202/BATCH3.md)及[固定60项台账](docs/validation/fayo-ux-depth-20261202/README.md)。

2026-12-02 · 全系统页面布局与体验专项两批候选：dev@36f9daab7（#667），独立分支 work/fayo-ux-depth-20261202；两批局部源码修复，不是60项全部完成。19项局部、41待核验、0完整验收；隔离检查10/10，未运行整站构建、全量回归或真实浏览器。原入口 / 与 /m、账户/数据卷、策略及发布权限不变；与 #668 独立交接，最终候选SHA另验。未合并、未部署、未真实发送及交易。见[60项验收台账](docs/validation/fayo-ux-depth-20261202/README.md)。

## 2026-12-02 第三组事件身份与兼容路由（未合并/部署）

父b06e553f；原SSE仅增加不含业务载荷的随机版本化传输ID，原角色/鉴权、旧客户端数据不变；客户端有界重复抑制、未知及重连回读原权威接口，不增加业务写入、历史重放或私有卷。5组隔离JS检查通过（非新头原生/真实HTTP）；精确新CI、真实双端及组合待验。详见[第三组台账](V6_BO/docs/validation/fayo-realtime-coordination-20261202/README.md)。回退仅代码，不覆盖私有卷。

## 2026-12-02 第三组局部读取故障隔离续修（未合并/部署）

父33aa6ac2原生12333/12333、独立HTML13/13、三PR工作流成功。本轮统一现有订阅取消及同步/异步异常隔离，成功的权威状态读取不受卡片渲染错误影响；拒绝数组型无效快照。6组隔离JS行为检查通过，新精确CI、真机及组合待验。原授权、报价时点、私有卷、发布入口不变；回退仅代码，不覆盖生产卷。[第三组台账](V6_BO/docs/validation/fayo-realtime-coordination-20261202/README.md)。

## 2026-12-02 第三组刷新与缓存竞态续修（未合并/部署）

父7d383a14原生12329/12329、独立HTML13/13、三PR工作流均成功。本轮修手动刷新实际完成、候选池迟到缓存污染及快读/完整状态的单调计时和会话/路线隔离；5组隔离JS行为检查通过，新精确CI及真实组合待验。原授权、私有卷、发布入口不变；回退仅代码，不覆盖生产卷。[第三组台账](V6_BO/docs/validation/fayo-realtime-coordination-20261202/README.md)。

## 2026-12-02 第三组第一轮CI续修（未合并/部署）

父 a6eff827 原生12328/12328、静态容量通过，但独立HTML渲染2失败、浏览器等待状态超时、逐SHA覆盖缺smoke。仅修刷新节流的单调时钟及发布副本插入的字面量保真；原12秒断言、发布上限、权限、配置卷及部署入口不变。隔离2/2非新头全量；精确新CI及实际双端组合待验，不回写旧数据。详见[续接台账](V6_BO/docs/validation/fayo-realtime-coordination-20261202/README.md)。

## 2026-12-02 第三组实时协同候选（未合并/部署）

父版 33663cbc：原生12321通过；静态容量、浏览器完整状态等待及逐SHA冒烟门禁失败，均未解除。续作候选复用既有配置与SSE，静态发布仅压缩副本，保持原上限和认证空间，不迁移数据或配置。精确新提交CI、真实双端、配置继承与三组组合测试待验。详见 [第三组候选与限制](V6_BO/docs/validation/fayo-realtime-coordination-20261202/README.md)。回退只回退候选代码，绝不覆盖生产私有卷。

2026-12-02 · 第三组实时协同第一轮阶段候选（基线 36f9daab7ec367096650aa96ad1d5c4c1ca1b5d0）：原SSE改为权威快照失效提示，修复刷新中事件丢失、休市过滤和异常响应停止重连。未改变API、依赖、生产配置、私有数据或发布目标；仅隔离helper 11项本地通过，整合后全量/实机/CI待验。未部署。[阶段台账](V6_BO/docs/validation/fayo-realtime-coordination-20261202/README.md)。

独立 HTML 的桌面导航、登录和手机品牌图共用原 SVG。2 MiB 上限和 1,024 字节发布元数据预留均沿用原标准。

研究卡沿用原私有研究档案和既有授权，升级后访问策略与回测可核对封存股票、来源、原时间和手动运行入口。离线壳只缓存静态程序。
研究档案在电脑和手机共用原扫描版本。升级后缺输入清单的旧空记录显示未知，新建的明确空清单可显示零。保留原私有数据目录及历史回执。
2026-12-01 · E2续作追加候选：在前两批基础上修复逐日资金估算净额矛盾，证券状态报告保留异常原字节并拒绝部分HTTP及非法编码；原后台、账户、双端和生产发布配置不变。未部署，正式CI和实际接口待验。[专项台账](V6_BO/docs/validation/fayo-e2-market-data-20261201/README.md)。

2026-12-01 · E2集中第二批：原十四条历史输入逐行检查、BaoStock股票基础资料时点候选与E1精确类别供给只读审计；未部署，不扩许可、无生产配置或数据卷改动。原发布入口不变，按专项台账及精确CI验收。

2026-12-01 · E2集中第一批：增加只读行情/披露投影，修复原资金回执失效检查和龙虎榜当日收盘门禁；原发布入口和数据卷不变，未部署。见专项台账及精确CI。

2026-12-01 · E2 第2批候选：复用既有六图研究备份，修复 BaoStock 原生 date/time 的5分钟bar解析，仍保留研究只读及缺值/未来/周期门禁；未部署、未购买、未验证实盘或真实接口，见[同一专项交接](V6_BO/docs/validation/fayo-e2-market-data-20261201/README.md)。

2026-12-01 · E2 行情证据专项第1批候选：仅修复现有报价交叉核对诊断丢失逐源本地接收时点，原报价时点、15秒门禁、交易/通知/许可及正式发布入口不变。未全量检出/真实探测/运行精确候选测试，未合dev或部署；详见[专项交接与验收清单](V6_BO/docs/validation/fayo-e2-market-data-20261201/README.md)。

选股冻结与回验档案在原应用私有数据卷的 daily-pick-research 目录，继续使用原研究写锁和历史来源。升级、回退时保留目录；副本及网页读取没有写入权限。

本轮研究、模拟账户和双端变更及回退范围见[源码对标回执](docs/validation/fayo-final-ui-20261201/benchmark/README.md)。部署与现场签收由原部署软件执行。

首页账户摘要复用原私有卷与编辑身份。更新后可在 / 与 /m 核对空账本和同日扫描回执，旧进程缺少本次扫描回执时显示待核验。

短线研究页遇后端 WORKSPACE_BUSY 时，仅重读档案，切换页面会取消等待。首页使用更新的离线壳缓存。原部署流程更新后可分别通过 / 和 /m 验证无入选、决策失效、模拟持仓和确认成交入口。账户数据和权限继续沿用原服务端。

本次修复只影响旧信号交易日复算的汇总和跨市场证据读取。更新沿用原私有卷。回退时保全全部追加回执，旧版本会再次将首次跨口径复算列为冲突。

第二批双端候选基于已合入的 80b6a1af。正式路由为 / 与 /m，使用现有后端、账户和权限。完整包及部署交接须绑定最后合并 SHA，未进行正式实例部署。

总管集成候选含第七至九专项与决策首页双端改动。工程验证状态见[本轮台账](docs/validation/fayo-final-ui-20261201/README.md)。候选未正式发布；旧信号交易日复算使用新回执口径，恢复旧读取器前须验证其兼容性，并保留当前完整私有卷。

本轮首轮冻结8bad完整回归出现7个夹具装配失败及14个本地模型解释器失败（11496/11471/21/4）；已保留完整失败日志，并补真实共享锁依赖与反例、正确选择已有ML解释器，未改运行源码或减断言。精确新候选必须重新全量/CI验收，旧绿灯和旧失败均不替代新结果。

## 本轮六份交接及全分支接收（提交前冻结）

基线dev@110c609e；此前已受领的#641/#642/#643/#644不重复覆盖，新增#649/d73bb495、#645/140dadf77、#646/4ce713c2和经核验的日批只读观察补丁组合，#650开发分支排除。精确合并提交和其自身全量/浏览器/CI结果以统一集成PR最终回执为准，本段不借用源分支成绩。未部署、未实际外发、不新建正式实例；正式全部由原部署软件验收。

快照`.write-pending`须与同代次JSON一并备份，旧110c reader会忽略该标记，未解决时禁止直接回到旧reader或删标记放行。新policy字段、参与事件、research观察类型的旧读取/写回兼容另验，不用旧数据覆盖新卷。原用户配置、身份/通道、授权、账本、研究与unknown全部保全。详见[统一接收报告](docs/validation/fayo-final-optimization-integration-20261201/README.md)与[更新/数据/回退/线上清单](docs/validation/fayo-final-optimization-integration-20261201/UPGRADE_AND_ROLLBACK.md)。下方原记录按其日期与精确版本保留。

## 用户最新分工：正式部署交原部署软件

总管本轮负责成果合并、冲突处理、功能与缺陷复核、完整工程回归及GitHub交付。正式部署、云端运行、飞书真实接收、正式重启恢复及真机验证由原部署软件接手，不需要总管连接后台或索取凭据。仅更新已存在的正式实例，保全最新用户数据与配置，不创建重复主实例。[当前集成台账](V6_BO/docs/validation/fayo-push-integration-final-20261130/README.md)。

本轮CI补齐（父19eb5cdc）：两套原生11130/11130、两套47入口UI通过，但共享锁错误兼容及2MiB静态包门禁失败；已补兼容并仅压缩产物表达式，72后台及11构建检查通过。保留原发布上限、凭据/资源审查和全部测试；精确新提交六CI另验，未合dev或部署。[实际失败与增量证据](V6_BO/docs/validation/fayo-push-integration-final-20261130/CI_FOLLOWUP.json)。

本轮并发整改：原进程锁竞争改为明确冲突码，由原手动账本接口返回409；磁盘错误仍保留真实失败，不写入或自动重试。首轮集成11127项含2失败/4条件跳过，两个实际问题已修复，待新精确提交重新完整验收；并非上线证明。唯一当前检查点标记已修复，历史交接内容全部保留。[失败及修复证据](V6_BO/docs/validation/fayo-push-integration-final-20261130/REGRESSION_REPAIRS.json)。

## 当前本地集成检查点 · 推送与并行专项

基线 #641/52f5c15e；精确接收 #642/a2cbd607、#643/b548feec、#644/f78a00fb，已在隔离分支依次合并。共享认证/持仓冲突保留双方保护及历史证据；组合检查146、154、233及最新H01关联278分别通过，不累计。本轮原全量、双端与启动门禁待统一冻结验证；尚未合 dev、未部署、未外发。原36项和最终审核/生产证据/真实期限/成熟效果等余项不因合并解除。[接收与合并证据](V6_BO/docs/validation/fayo-push-integration-final-20261130/INTEGRATION.json) · [当前36项](V6_BO/docs/validation/fayo-push-integration-final-20261130/ACCEPTANCE_MATRIX.json)。下方记录按原版本保留。

本轮 H01 增量：规则 `.3` 与原运行器合法续审已完成，278 项关联（含真实 HTTP）及原静态检查通过；原 `.2` 的 19 文件可恢复核验。生产事实/最终审核/时效及其余原 36 项继续分轴待办，未合并或部署。[补充合同](V6_BO/docs/push-rules/CONTRACT_ACTIVE_RESERVATION_V1.md) · [本次证据](V6_BO/docs/validation/fayo-push-integration-final-20261130/H01_VALIDATION.json)。

# 本轮集成状态 · PR #641 / 52f5c15e

本轮继续总管接收与业务补齐，目标 dev；尚未合并、部署或真实发送。原私有卷、配置、账户、授权及未知结果占位全部保留。当前凭据归档清理不等同于历史风险消除，通道轮换需在飞书验证新通道后完成。[当前批次、证据与回退](V6_BO/docs/validation/fayo-push-integration-final-20261130/README.md)。以下按各自版本保留为历史发布记录。

# 天枢智策 V6 部署清单

## 2026-12-01 当前接续：仅修复午夜正例夹具，发布条件不变

原 PR #641、父 `d1b78cf9f704b63ecf7d75f7cb0793de29ac3f76`；当前冻结源 `cf7a907529a24ff4334f0a3af3354ef921b75d6030535f2ab106c186b58617b0`（2988文件）。唯一测试改动固定2026-11-26盘中时钟；生产运行字节、同日门禁、15000/15001边界与负例不变。当前只取得33/33关联、9/9真实边界及三本地门禁exit0同源；本精确新提交完整原生与两套47入口UI由原六CI另验，结果在PR正文和最终可复制交接。

d1历史六运行5成功1失败，PR原生10777/10777、push原生10776/10777且1失败，两套完整UI成功；7758本地10777/10773/4原环境skip也是历史。午夜反例、原错误与修复后结果均保留，不能把它们改写成当前cf7全通过。

没有合dev、部署或真实外发。正式H01、最终三审核/用途TTL/生产适配、全历史更正、期限/成熟效果与唯一主实例、独立私有卷、现场恢复和手机仍按原36项分别验收。回退先停新准入/写入，保全身份/路由、设备、账户/订单/研究和完整同版pushgov，不清unknown、不用旧卷覆盖新状态。

[当前接续与全部证据](V6_BO/docs/validation/fayo-assistant-push-continuation-20261130/ci-midnight-followup/README.md) · [完整交接](V6_BO/docs/validation/fayo-assistant-push-continuation-20261130/HANDOFF_COMPLETE.md)。下方内容明确保留为d1及更早历史，不是当前cf7门禁结论。

## 历史推送候选 · 2026-11-30 · 完整继承与修复后冻结

原PR #641、原分支，父3eb96d9a3e055deaf7b224cd3afa825f64fb1aab；本轮指纹7758c1c24e2df205bfe639690b2bafe8d99b34fca3a3ac73c8b12196b8991c7b。本地全量10777项：10773通过、0失败/取消、4条件跳过，静态及两种完整启动通过。精确本提交远端结果须在原PR取回执，本记录不借父版绿灯。

规则原字节安装、实际发送条件提示、原来源最终复核、手动备注授权/回执及历史分页已纳入；继承174文件及原始恢复字节全部保存。正式H01、三审核/TTL/生产适配、全生产者历史/真实期限/成熟效果以及现场恢复和手机仍分项待办。

候选继续草稿，未合dev、未部署、未真实外发，正式版本以原发布记录为准。仍使用原Node完整后台和唯一主实例；WorkBuddy仅静态页面。所有私有配置、身份通道、设备、账户/订单/研究及pushgov完整archive/index先保全再回退，unknown不得清除或自动重发。

完整交接及可复制步骤：V6_BO/docs/validation/fayo-assistant-push-continuation-20261130/HANDOFF_COMPLETE.md。以下记录按各自日期保留为历史。


## 历史推送候选 · 2026-11-30 · 完整继承与修复后冻结

原PR #641、原分支，父3eb96d9a3e055deaf7b224cd3afa825f64fb1aab；本轮指纹130ef243c9e0bf0cc0f2ee53e74b6c969056374d90e04de20193338286d3f09c。本地全量10777项：10773通过、0失败/取消、4条件跳过，静态及两种完整启动通过。精确本提交远端结果须在原PR取回执，本记录不借父版绿灯。

规则原字节安装、实际发送条件提示、原来源最终复核、手动备注授权/回执及历史分页已纳入；继承174文件及原始恢复字节全部保存。正式H01、三审核/TTL/生产适配、全生产者历史/真实期限/成熟效果以及现场恢复和手机仍分项待办。

候选继续草稿，未合dev、未部署、未真实外发，正式版本以原发布记录为准。仍使用原Node完整后台和唯一主实例；WorkBuddy仅静态页面。所有私有配置、身份通道、设备、账户/订单/研究及pushgov完整archive/index先保全再回退，unknown不得清除或自动重发。

完整交接及可复制步骤：V6_BO/docs/validation/fayo-assistant-push-continuation-20261130/HANDOFF_COMPLETE.md。以下记录按各自日期保留为历史。


2026-11-30 · 第二份推送续接：保全并纳入上一轮未提交成果，安装已交付规则的原字节，补原六中心事实及复核、手动备注队列权限/真实回执、已保存历史分页和明确发送阻断状态。运行目标仍为原完整 Node 后台与双端页面；未部署、未真实外发。当前精确组合检查见[本轮记录](V6_BO/docs/validation/fayo-assistant-push-continuation-20261130/README.md)，不移用父绿。H01/真实最终批准及用途有效期等余项保留；回退保全全部私有配置与同版档案，不把未知变未发送。

2026-11-30 · 原PR #641继续第二份业务集成：原周期/周资料、稳定身份与私密归属、普通运维/源码包可靠预留、设备审批时效及原历史更正显示已补实际入口；本轮冻结完整回归与正常/禁网启动见[本轮验证](V6_BO/docs/validation/fayo-assistant-business-integration-20261130/README.md)。新提交自己的CI/UI另取证；第一份H01/真实完整批准、全生产者历史及同消息效果仍有工程余项，正式单实例/私有卷/真实手机仍待现场。没有新增后台或发布者、交易、收费服务或外部API。回退保全新增稳定身份/通道绑定及完整同版推送档案；源码包未知占位不释放，旧卷不覆盖新账户。当前以Git源码SHA识别，未作为正式发布提升APP_VER。

### 并行参与计划专项接收记录（原记录保留，集成版本另验）

2026-11-30 · 参与计划与确认成交持仓闭环：基于原 PR #641 已提交头 `3eb96d9a3e055deaf7b224cd3afa825f64fb1aab`，独立分支 `work/fayo-position-lifecycle-20261130`。本轮两批补齐完整计划、原人工成交日志投影、持仓期风险监测、原私密队列和必要页面保存入口；原五秒主实例调度、行情时点、权限、订阅及独立风险继续生效。新增持久目录 `V6_PARTICIPATION_LIFECYCLE_DIR`（默认 `data/participation-lifecycle`）须与原 `V6_MANUAL_DECISION_LOOP_DIR` 一同持久化并备份；保存设置路径外置不能代替这两处完整持久盘。首次全量五条旧合同失败已保留原日志；修后再次冻结全量 10,514 项，10,510 通过、0 失败、0 取消、4 条件跳过，静态/原发布构建11项/正常与禁网启动/六组旧脚本通过，全部源码前后一致。最后仅调整拒绝测试合成数据，生产字节不变，静态11项/Python审计12项/1,707文件全库审计通过；本地全量仍绑定758659c，准确最新源码及远端回执分列。最终结果见[本轮交付](docs/validation/fayo-participation-lifecycle-20261130/README.md)及同目录 VALIDATION.json，不能移用父 CI。未合并、未部署、未真实外发；策略真实源、证券日历来源认证、桌面/手机现场、线上连续运行和策略效果分别待验。回退先停写保全全部原成交、公司行为、计划版本、监测/通知未知状态和原 pushgov 同版 archive/index；不以旧卷覆盖新记录，旧版本未识别新日志动作时不得继续写同一账本。

2026-11-30 · 原PR #641继续自检与恢复收尾：基于已通过六工作流的c9c0910，修复私密自检受理/拒绝/未知记录及即时持久化、原加密备份的校验后字节变化、路径/目标竞争与失败清理。保留旧包、原发送器、唯一后台和全部账户/风险链；Linux/WSL目录句柄强化与非Linux兼容范围分别记录。本次源码指纹和自己的完整回归、正常/禁网启动见[收尾验证](V6_BO/docs/validation/fayo-assistant-recovery-closeout-20261130/README.md)，父CI不移用为新头。原36表纠正已过CI/UI的旧pending，工程门禁和现场分别判断。当前未部署、未真实外发；缺正式Node和Cloud Studio管理入口，已有单条测试授权保持。设置目录外置不代表pushgov、data/durable及全部账户已有独立卷；实际恢复须核对最新代次及完整同版索引/归档，旧一致快照不能自证最新。回退保全全部私有数据，不使用旧硬编码备份脚本覆盖新状态。

2026-11-30 · 三组独立补丁集成：基于原PR #641最新dbed971a，保留原执行聊天全部生产者和严格统计成果，仅合并候选证据、五类摘要优先级/历史查询、五分钟授权码及权限代次；新增实际摘要适配反例已修复。当前组合重新冻结全量及原CI，父版本六绿不移用；详见[集成与验证](V6_BO/docs/validation/fayo-assistant-integrated-fixes-20261130/README.md)。候选按Git SHA识别，正式四端版本标识未作为新发布提升；未部署新后台、未改私有卷或账户、未真实外发。按期望分支头保存到原PR避免覆盖并行开发。回退保全现有配置/账户/设备及完整archive/index，保持未知占位，并核验旧程序保存minimumPriority字段与旧授权码行为。


2026-11-30 · 第二份原通知路径继续收尾：继续补齐原板块无候选观察、封板事实、学习与回验、旧定时摘要、四条复盘、新闻汇总、空计划/竞价摘要、持仓洗盘观察及浏览器普通复盘通知的实际保存设置消费；严格历史统计由原定时器调用原writer生成，私密发送检查提前到页面提醒之前。 本地冻结全量10275项：10271通过、0失败、0取消、4条件跳过，静态与完整后台正常/禁网启动通过；精确新CI/UI另验，父ef7双套浏览器失败不得挪用。只复用原定时器、私密发送器和严格统计writer，没有新增节点、数据卷或收费服务。当前Node软件入口/会话缺失，用户授权单条测试尚未外发；总管负责最终集成部署。回退保全完整私有记录与同版archive/index。见[本轮工程记录](V6_BO/docs/validation/fayo-assistant-continuation-20261130/COMPLETION_ROUND.md)。


2026-11-30 · 当前四生产者候选：原盘中、即时新闻、模拟成交通知及共用结构化股票入口已消费保存偏好并在发送前重查原事实；没有新发送器、定时器、数据卷或部署节点。最终本地冻结全量10064项：10060通过、0失败、0取消、4条件跳过，首次旧VM夹具缺实际依赖失败及修复45/45留档；原静态/后台/禁网启动通过。新精确CI/UI须在原PR #641取得；父28ab的六绿只为历史。用户报告手机现能收并授权单次测试，当前正式软件入口尚未取得，本轮未真实外发，未合并部署。规则H01/可信批准/全producer与现场分项待验，回退保全完整archive/index及私有数据。见[本轮实际接线](V6_BO/docs/validation/fayo-assistant-continuation-20261130/PRODUCER_PATHS.md)。


2026-11-30 · 最新待集成：五类定时报告跨日归档已接原pushgov单一原子写者，原旧日迟到回执不覆盖今日索引；原授权码通知迁到独立私密安全队列。新增archive有10000行/16MiB上限，原日内quota不改，更早历史unknown，不证明全部producer。回退必须先停写保全完整同版pushgov并验证旧写者兼容；旧程序只更新index会破坏绑定，不能删archive或用旧卷覆盖新记录。本地9961项9957过/0败/4条件跳过，静态/全后台正常与禁网启动过；新精确CI/UI以PR #641回执为准。未合并、未部署、未真实外发。见[本轮接续](V6_BO/docs/validation/fayo-assistant-continuation-20261130/FOLLOWUP.md)。

2026-11-30 · 第二份智能推送工程接续父 `d86d0c091960d4dcdcd569e5b60ad85913833a94`。本轮新增归属/状态链复核、当前规则批准的P0额度授权与普通/验证码/自检共用出站限流，修复原K线浏览器夹具缺观察档案。沿现有完整Node后台及双端入口，没有增加节点、发布者、采集或收费服务。另修OTP等待期间配置正本变化及挑战核验结束后的期限/权限漂移；正式安全队列复用原配置校验。原15秒报价、账户/风险/权限门禁保留。首候选远端主CI12/12、原生9917/9917；UI暴露旧隔离邮箱接线，后续只修测试provider并以2项真实HTTP反例确认。第二候选6adb3736两套主CI各12/12、原生9919/9919，设置及助理双端浏览器通过；整组随后暴露K线夹具父进程/固定后台写档时钟不同，现仅统一隔离seed并补真实HTTP前置，K线原UI断言与产品代码保持；另修助理历史显示读取原policy的优先级/规则版本，3新反例修前0/3、相关修后32/32，后端授权与H01不变。最新精确回归与CI见[本轮工程交接](V6_BO/docs/validation/fayo-assistant-continuation-20261130/README.md)，不能挪用父版9844全量及助理双端结果为新SHA结论。H01活动预留合同及可信生产事实适配仍待规则专项和总管；未合dev、未部署、未真实外发，正式通道/设备接收/持久卷和升级恢复另验。回退仅回代码，保留全部新私有记录。


### 并行云端可靠性专项接收记录（原记录保留，集成版本另验）

2026-11-30 · 云端可靠性专项已完成本地两轮开发/两轮检查，分支 `work/fayo-cloud-reliability-20261130`，基线 `15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb`。原全量9734项（9730通过、0失败、4原条件跳过），完整/禁网启动及合成数据恢复通过。未合dev/未部署/未真实外发；生产节点、卷及当前运行SHA仍待现场。保全新的 `access.json.guard`；保存失败停止推进、原幂等记录重放需再次确认，不用旧数据覆盖升级后的新记录。与#641和分析专项由总管合并后重新检查；本补丁未替代原静态发布者或创建收费资源。详见[完整交接](docs/validation/fayo-cloud-reliability-20261130/README.md)、[精确本地证据](docs/validation/fayo-cloud-reliability-20261130/VALIDATION.json)及[具体迁移/回退安排](docs/validation/fayo-cloud-reliability-20261130/OPERATIONS_AND_MIGRATION.md)。


### 并行智能分析专项接收记录（原记录保留，集成版本另验）

2026-11-30 · PR #643续接08内容接口补齐（未发布）：在原workspace GET/export接入冻结dailyResearchNotice，并提供原结构化复盘组合；事件hash/inputHash及原候选投影复核、正文/来源和类别绑定。新增9项、关联45/45、独立11/11、固定17依赖原复盘组合9/9通过；新2852文件完整原生9783项：9782通过、0失败/取消、1项本机PowerShell跳过，静态通过、字节前后不变；精确新头门禁单列。此前2fd六门禁成功、双套9774/9774及双端截图已归档，不能代替新源码。未新增API/调度/发送器，原账户/报价/权限/发布者保留。08共享生产caller/权威准入/原消息回执及09最终云端组合由总管合并复验，未合dev、未部署。[本次内容接口](docs/validation/fayo-intelligence-quality-20261130/continuation/daily-notice/README.md) · [历史精确CI](docs/validation/fayo-intelligence-quality-20261130/continuation/ci-2fd/README.md)。


2026-11-30 · 智能分析、选股质量与效果验证专项候选：复用独立分支 `work/fayo-intelligence-quality-20261130`，基线 `15cbd518`；补原研究候选冻结、来源/时点与反证传递、评估协议及完整分母、原研究页/导出日常结论。续接修复来源撤回状态丢失与非正执行时钟误采纳，原实例配置、发布者、账户与报价门禁保留。当前2850文件冻结源码全量9774项：9773通过、0失败/取消、1项PowerShell条件跳过；静态通过、字节前后不变。d8首PR浏览器复现原共享模板503竞争，已复用3eb96d9a单脚本等待顺序修复，原断言/超时不变；生产及原生测试字节不变，新精确CI另验。本专项未合并、未部署，新摘要仍report-only，正式消息接线由原推送专项与总管组合验收。[源码、接口、检查及回退](docs/validation/fayo-intelligence-quality-20261130/README.md)。



2026-11-30 · 上涨前形态/量价/修复研究专项两批候选：基于dev@15cbd518，在独立work/fayo-pattern-repair-20261130分支开发；第一轮5888ea17，第二轮精确代码见本交付Git记录及源码指纹。沿用原Node服务、kline缓存、公开未复权观察档案和研究哈希链；原nextplan单独接研究草案，原账户/止损/普通候选门槛保留，UI无改动。最终208/208定向、9871原生中9867通过/0失败/4原宿主或可选ML依赖跳过、静态及隔离HTTP通过。未合dev/未部署；总管需合并两组后验证最终组合及原CI。新修复提醒为assistant-policy-integration-pending：原统一助理暂无单股事件完整审核入口，范围兼容不授予发送权限，真实外发0。0成熟新规则效果样本，策略效果尚未验证；不能把研究草案、代码/HTTP通过标为线上持续运行或收益验收。私有原stock-observations只读复用；派生档案用V6_REPAIR_PATTERN_DIR或data/repair-pattern-research，回滚保留研究/回执及原账本配置，只切代码。[交付、规则、验证与未完成项](docs/validation/fayo-pattern-repair-20261130/README.md)。

2026-11-29 · 后续6412e2f5原生9663/9663、零失败/跳过，push双端通过；PR双端两次仅因原12分钟收尾取消。保持原时限/断言/页面，仅把四个独立历史夹具按最多两组并行排程，并收集新核验截图到原附件。运行和原测试字节不变，新精确门禁仍须通过后合并，正式实例尚未连接。

2026-11-29 · PR639历史候选清理已实际完成：dev@476297bc，合并头20job及9650原生全过；83原PR逐条关闭/head未变，开放0。现按用户“所有未完成都完成”继续：同日东财417/财联社422实取，修复休市资料核验断路、批次接收时钟与竞价上报误判；当前63行情/42P0专项及实际双端HTTP/存储失败核验通过，新精确全量/CI/合并仍待。正式实例尚未连接，不把隔离试验或源数据可用当已完成真实身份/真机/重启升级。原配置/账本/风险门禁/数据卷保全。[实际证据与全部事项台账](docs/validation/fayo-pending-verification-20261129/README.md)。

2026-11-29 · 用户授权复核历史开放 PR，实读83条。54条有明确收录/条件研究处置证据的旧候选已关闭，29条有效增量源PR保持开放待组合，原分支历史保留。独立组合补齐有效旧增量，包含费用与研究证据边界、离线介质安装及包路径集合校验；双端首次离线入口通过；冻结运行源码1dfe1de1完整原生9650项9646通过、0失败、4条件跳过，Python95/95、关键变异4/4。最终仅交接文档更新，运行及测试字节一致；新精确GitHub CI仍待。新候选未合入dev、未部署；用户当前部署目标仍是已验证的738c92b6。旧研究证据兼容选择待回报，不改写私有数据。[复核与验证边界](docs/validation/fayo-pr-cleanup-20261129/README.md)。

2026-11-29 · PR #637 已合入 dev@3c6b83c9，候选与合并源码树一致。合并后主 CI、Windows、冒烟通过。完整工程 build/verify 通过，仓库分片归档因旧整包 90 MiB 限制拒绝 106410201 字节的有效包。当前仅修交付边界与恢复脚本，使全包限额与单 blob 限额各自生效，单片32 MiB及原哈希、私密资料和不可变分支门禁保留。边界回归7/7，新精确CI及实际归档待验。原生产节点与私有配置仍未连接，原任务执行接口404、记载入口403，真实现场部署/飞书/重启升级继续待验。[当前检查点](HANDOFF.md)


2026-11-29 · 用户已批准最终界面方案，并要求同步完成 P0 持久化及私密飞书身份验证。本地候选基于 #636 完整工程，实现 17 个共享工作区、首页决策摘要、真实配置保存、密码/恢复标识/设备持久化和用途绑定的私密验证码。最终原生全量 9247 通过、0 失败、1 项 PowerShell 宿主条件跳过，关键变异 4/4；双端正常服务导航及设置保存专项通过。原 37 个浏览器脚本与静态页面 13 项通过，单文件样式构建兼容修复及发布守卫 11/11。当前最后生产回执为 #636，本候选尚待修复后的原 CI 与现场验收。授权主节点私有配置未挂载，旧全应用入口返回 403，真实飞书网关、设备收码与生产更新待验。[候选、功能索引与验收边界](V6_BO/docs/validation/fayo-636-product/README.md)


2026-11-29 · PR #636 已收到原地部署及 15:29 线上复核回执。现场报告 dev 合并提交 `bfbd9a84ccdade1392e8a4428cb8fa2f252a1ac8` 于北京时间 15:02:08 完成终检，应用版本 20261126ab、revision integration-audit-20261126-2，双端通过。15:29 对 3377 个程序文件逐一比对，差异位于两个 PWA 图标注入文件，核心文件哈希一致，现场保留现有部署。15:15 重启后双端 HTTP 200，账本只读复核内部一致。接续环境已核实该 SHA 的 Actions 主 CI 12/12 成功，并在完整源码工作树复跑固定变异 4/4。私密通知真机送达、成熟研究证据、授权行情源、备份连续性及长期观察继续分项待验。现场程序比对、服务、备份与生产账本结论来自操作方回执。[当前检查点](HANDOFF.md) · [合并头 CI](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46234149484)

2026-11-29 · PR #635 / dev@61995b39 据用户两批回执已原地部署（20261126ab，双端通过）。本次接续修复固定变异锚点、权威schema1只读审计、可选持仓通知去重启动诊断，以及F37.4受控研究/F49.3原私密消费者；另修原持仓消息角色ABA和新投影历史截点。复用现有完整V6_BO部署入口、数据卷和唯一发布者，无新API/模型/权限或UI改版。此修复候选需独立冻结全量、原CI及双端；尚未生产部署，不沿用61995旧绿灯。193项局部/35待逐项/0完整，源225/3、价值/授权/现场轴保留。[合同、验证与部署复验](docs/validation/fayo-deployment-receipts-20261129/README.md)


2026-11-29 · 两批集中收口：F40按20+20及G/H/R26已核；观察器两项/人工研究持续写入权限一项修复，原宏观时效与持仓同事件只读消费补接。192局部/36待验/0完整，191映射，J—O/源225-3保持。一个集中候选，最终冻结全量及源/主线门禁另验；新UI重新设计暂停、原15秒/账户/独立风险保持、未生产发布。 [整改/验收边界](docs/validation/fayo-r-final-20261128/CONCENTRATED-CLOSEOUT.md) 本地最终冻结9163/9163通过（0失败/跳过/取消），原双端1536/390通过；精确源和实际dev门禁分别另验。

2026-11-29 · 第二十九批原自动观察持续角色及恢复接线：两项角色生命周期缺陷，30新增及13文件关联139/139通过。复用原noticeAuthorityVersion/isReplica；三个原回执处理器可选提交授权；主角色推送入队恢复原start/wake，状态查询仍只读。F经理188/40/0不提高。新源码冻结后全量及原源/主线门禁另验，原9093不移用；新UI暂停、无生产发布。 [八检查点](docs/validation/fayo-r-final-20261128/BATCH29.md) · [原反例与守卫合同](docs/validation/fayo-r-final-20261128/batch29-verification.json)

2026-11-29 · 第二十八批九个相邻私有返回消费者接线：复用原身份/角色代次与共享适配器，原路由修前11/27、原生设备撤权持仓修前0/1；当前新增29及关联129/129通过。保留风险409冲突与no-store及全部原断言；最终冻结全量、新源/主线门禁另验。经理188/40/0不提高，新UI暂停、未生产发布。 [接线及边界](docs/validation/fayo-r-final-20261128/BATCH28.md) · [验证记录](docs/validation/fayo-r-final-20261128/batch28-verification.json) 最终冻结源码本地原生全量9093/9093通过，失败/跳过/取消0；新精确源及合并后主线门禁另验，未替代业务和现场签收。

2026-11-29 · 第二十七批12项准入复核：经理188/40/0及187映射保持，原15秒/账户/风险/日历不变。定向修复14个研究返回的撤权/角色ABA及2个旧JSON入口错误状态；原路由44项父14过30败、隔离原设备撤权HTTP父0过1败，修后新增48及关联212全过，首次夹具147/148失败记录保留且原断言未减。开批已验devdc4d49b自身9016/四门禁；新全量/精确CI另验，无新UI/API/依赖/发布者或手动发布。 [源码/反例/使用边界](docs/validation/fayo-r-final-20261128/BATCH27.md)。 最终14入口冻结源码本地原生全量9064/9064通过，失败/跳过/取消0；新精确提交及合并后主线门禁另验，不能代替现场或业务签收。

2026-11-29 · 第二十五/二十六批24项：原日历非法日期/表外年份误放行反例5项修前2过3败→修后5过，原8文件关联89通过。8补局部、7深化、9继续待，本地188/40/0、187映射；实际dev3ce6921自身9011与四门禁通过，正式180/48/0。新候选含最小运行修复和5测试，原全量/门禁须新精确头另验；无新UI设计、源/API/模型/依赖或发布权限。 [调度与运行回执](docs/validation/fayo-r-final-20261128/BATCH25.md) · [ETF及行业比较](docs/validation/fayo-r-final-20261128/BATCH26.md)。 本地新全量9016/9016、0失败/跳过/取消；首轮环境失败原记录保留。

2026-11-29 · 第二十三/二十四批两组24项原消费核对：复用源码整树一致的原30+49=79专项通过回执，本轮未重复执行；15补局部、5深化、4仍待，本地180/48/0及182映射。实际dev7272e81（#630）自身9011/9011、CI12/Windows3及四门禁通过，经理165/63/0。仅文档台账；宏观低频合同、真实信用许可、传播阶段及舆情条件继续待。新UI设计暂停，新精确头原全量/门禁另验。 [宏观流动性与新闻](docs/validation/fayo-r-final-20261128/BATCH23.md) · [工作台制度与政策](docs/validation/fayo-r-final-20261128/BATCH24.md)。

2026-11-29 · 第二十一/二十二批两组24项原消费集中核对：原32文件249+151=400专项通过，17补局部、2深化、5仍待；本地165/63/0及176映射，实际已验dev5dd2bbe仍148/80/0。#629原报价时钟修复已实际合dev，该头9011/9011、CI12/Windows3及四项通过；本批仅文档台账，新精确头原全量/门禁另验。API/完整导出、原工作区卡及Nova直接字段分轴，UI新设计暂停，不新增依赖/接口/权限或手动发布。 [机会与终端](docs/validation/fayo-r-final-20261128/BATCH21.md) · [联合风险与偏好](docs/validation/fayo-r-final-20261128/BATCH22.md)。

2026-11-28 · 第二十批F13.2报价时效P0修复：原异步采样后机会复核误用请求开始时间，将实际40秒旧价标10秒、采样新价标未知；现复用原validated decisionAt。新8反例父5/8→实际修后8/8，原关联37通过；原15秒边界、报价时间、分数排序和风险权限不变。经理仍148/80/0，计数未增加；PR629将以新精确头重跑原七门禁及全量，不能沿用afe旧绿灯。 [真实反例与最小修复](docs/validation/fayo-r-final-20261128/BATCH20.md)。

2026-11-28 · 第十九批F15/F16/F18十二项（本地待门禁）：原群体迁移/固定滞后、广度成交压力、准入L1/逐笔/样本成本和早期/沉寂观察消费者复用，原14文件97/97通过；9补局部、1深化，F18.2领先公司与F18.4当前多周期机会池仍待。本地148/80/0及170映射，实际dev52b2f55仍128/100/0且自身四项已独立通过；不新增源、运行代码、原测试、页面、模型或权限。 [十二项原消费与限制](docs/validation/fayo-r-final-20261128/BATCH19.md)。

2026-11-28 · 第十八批F10/F11十二项（本地待门禁）：原冻结多因子/等权线性、文本否定基线、状态/历史失败类比、受控提案/预注册/全局预算与原模型目录消费者复用，原179/179通过；11补局部，F10.4基础模型真实运行继续暂缓。本地139/89/0及168映射，实际dev52b2f55仍128/100/0且自身四项待验；运行代码/原测试/依赖/模型安装/页面/API/权限不变。 [十二项原消费者与限制](docs/validation/fayo-r-final-20261128/BATCH18.md)。

2026-11-28 · 第十七批F09/F12十二项：复用原趋势/反转/短线/事件候选、独立纸面组合、分环境期限/成本评价与研究参数回滚；原43+47共90通过，8补局部2深化，F09.5基本面与F12.5正式替换仍待。经理128/100/0及166映射，源225/3和J—O保持；运行代码/原测试/依赖/权限不变，无新UI设计。本头原精确全量/门禁另验，回退不覆盖新卷。 [十二项原消费与限制](docs/validation/fayo-r-final-20261128/BATCH17.md)。

2026-11-28 · 第十六批F08/F17十项：复用原跨市场/商品/同步AH/ETF/共享期现及共同冲击消费者，原23+24+7+6共60通过；9补局部1深化，经理120/108/0及164映射，源225/3和J—O保持。许可/领先/套利/净申赎/价值未认证不改，不新增引擎/采集/API/运行代码/原测试/页面或新UI设计。本头原精确全量/门禁另验，回退不覆盖新卷。 [十项实际证据](docs/validation/fayo-r-final-20261128/BATCH16.md)。

2026-11-28 · 第十五批F06/F07十二项：复用原产业/政策路径、原句收入/订单和成本敞口、事前预期/指引/权限、冻结同行和固定事件窗消费者，原3文件55通过；11补局部，F06.5领先关系待独立样本。经理111/117/0及162映射，J—O和源225/3保持。原能力共享不重复计权/造引擎；仅文档台账，无运行代码/原测试/页面/API/依赖/权限或新UI设计，本头精确原全量/门禁另验，回退不覆盖新卷。 [十二项原证据](docs/validation/fayo-r-final-20261128/BATCH15.md)。

2026-11-28 · 第十四批F01/F04十二项：复用原新闻/原文声明日志、调度、政策/海外线索、事件统计及修订消费者，原69+不重叠46共115通过；7新局部/2深化/3待，经理100/128/0及160映射，源225/3和J—O保持。F01.1/F04.2/F04.4缺完整消费者证据继续待验，不虚构官方权威/归因。仅文档/台账，无运行代码/原测试/页面/API/依赖/权限或新UI设计，本头精确原全量/门禁另验，回退不覆盖新卷。 [十二项证据](docs/validation/fayo-r-final-20261128/BATCH14.md)。

2026-11-28 · 第十三批F37/F48八项（未发布）：沿父#625实际devfc9接续第十二批75a06fc原映射，不改运行代码/测试/接口/依赖/界面。原反事实、拒绝分类、误拒、命中特征/固定扰动和时点重放消费者已核，原8文件71通过；6新局部1深化，F37.4问题→预登记研究队列仍待。经理93/135/0及158映射，源225/3及价值/授权/现场不变；不是因果收益/错误认证或自动权重批准。本头精确全量/正式门禁另验，回退不覆盖新数据卷。[八项原链路和限制](docs/validation/fayo-r-final-20261128/BATCH13.md)。

2026-11-28 · 第十二批F32/F33八项（未发布）：父#625实际devfc9树与bd7383a一致，候选9003及7门禁通过，父dev自身另验。复用原MFE/MAE、歧义/删失路径、结算费用/微观采样及配置容量，原8文件56通过；仅映射3新局部5深化，经理87/141/0及156消费映射。原J—O和源225/3不变，日极值/采样成本/参与率模型不冒充实际可成交。运行代码、测试、依赖、界面/风控账户/发布者不改，本头原全量/精确门禁另验，回退不覆盖新数据卷。[八项原消费者与限制](docs/validation/fayo-r-final-20261128/BATCH12.md)。

2026-11-28 · 第十一批F35/F36/F46十二项（未发布）：父#624实际dev6f自身8995及原四工作流通过，实际发布/工程包构建归档跳过。本批修原前向卡把有效数误标到期和隐藏区间分母/边界；最终8修前0/8、修后8/8，关联175+不重叠123和双端原档案读取通过。只读后端原统计，无新UI设计/算法/API/依赖/账户或风险权限变更。经理84局部/144待验/0完整、源225/3及价值/授权/现场不变，F46.3择时对照仍待。本头精确全量/正式门禁另验；回退不覆盖新数据卷。[十二项实际链路和限制](docs/validation/fayo-r-final-20261128/BATCH11.md)。

2026-11-28 · 第十批F31/F34八项（未发布）：父#623实际dev f6e5915与fee3同树，候选8987/7门禁通过，父dev自身另验。原共同预算及有界等额参考补原风险面板消费，8最终边界修前1/8、修后8/8，原F31 57和不重叠预算57、实际双端账户浏览器及静态打包10/禁网核心启动通过。只读原金融结果，无浏览器资金计算/新UI设计/API/依赖/账户或风险权限变更；76局部/152待验/0完整，F31.2缺净价值模型证据保持待验，源225/3及价值/用途/现场不变。本头完整原生/正式门禁另验；回退不覆盖新数据卷。[八项证据及限制](docs/validation/fayo-r-final-20261128/BATCH10.md)。

2026-11-28 · 第九批F29/F30八项原消费者映射（未发布）：父#622实际dev c6c5树与3c7候选相同，候选8987及7门禁通过，父dev自身另验。复用8项原研究/账户worker/关系与板块共跌消费者，原103及不重叠11专项通过；续查原组合分组/稳定性消费者纠正初始遗漏。只补文档/台账，运行代码/测试/依赖/资源不变，经理69局部/159待验/0完整；源225/3及价值/授权/现场列保持。无新UI/API/模型/权限或发布者变更；本头精确正式门禁另验，回退不覆盖新数据卷。[八项实际证据和限制](docs/validation/fayo-r-final-20261128/BATCH9.md)。

2026-11-28 · 第八批原深度报告缓存九边界（未发布）：父dev e60树与#621候选f155一致，候选8978及7门禁通过，父dev自身回执独立核验。本批复用原单一缓存/noticeAuthorityVersion/两个风险消费者及onReport，阻断角色恢复旧缓存、同钟低修订、超读截点和副本来源晋升；原生修前5/9、修后9/9，关联38+不重叠40，原1项真实HTTP强化复验通过（不重复计）。原写盘/出站guard、亏损防御、账户/15秒/T+1/独立风险/权限保持；无新UI/API/依赖/模型/发布者。61/167/0及源225/3不变，最终精确全量/正式CI另验。[真实源码、消费与边界](docs/validation/fayo-r-final-20261128/BATCH8.md)。回退不覆盖新账本或研究卷。

2026-11-28 · 第七批F27/F28八项（未发布）：父dev8dc自身8969/4核心/主CI12/Windows3通过，原实际发布与自动包构建/归档跳过。补F28原条件模型的私有档案→模块69→原HTTP/worker/双端及完整导出消费者；不增加算法、来源/API、依赖、账户、交易/训练/通知或发布权限。9边界父0/9、接线9/9，关联130及实际双端导入/数值查看/下载、原权限/账户保护通过；仅原字段释义与截点格式，不新设计UI。F27.4方法存在但无真实日历/同窗消费者，保持待验，不调阈值。经理61/167/0、源225/3，价值/授权/现场列不变；本头精确全量和正式门禁另验。[本批原消费者及限制](docs/validation/fayo-r-final-20261128/BATCH7.md)。回退不覆盖任何新账户或研究卷。

2026-11-28 · #620门禁续接及F19/F20八项（未发布）：父dev d10自身8963及4核心门禁已过；原74头8969及主CI/Windows等过，但PR浏览器1叶失败，失败保留，不能当全绿。仅同步原检查器当前DOM定位/点击/断言，强制刷新负对照复现旧句柄窗口；原3脚本本地13/13，全部原断言与软件HTML保持，不加超时、不新设计UI。原财报/指引/估值及结算/分布/路径/联合纸面分母核查新增7局部，F19.3仍待验，57/171/0；源225/3不变，无新算法/接口/依赖/交易或发布权限。新精确头原全量/双端/Windows/CI另验，回退不覆盖新数据。[业务口径](docs/validation/fayo-r-final-20261128/BATCH6.md)及[首次失败和同步修复](docs/validation/fayo-r-final-20261128/BATCH5.md)。

2026-11-28 · R第五批共享研究授权10边界（未发布）：接续#619实际dev d10c8b6（树与656一致、候选8963和7原工作流通过），dev自身与本头精确门禁独立核对；#618实际dev066自身8961/4核心已通过，原更新实际发布步骤跳过。原deep HTTP/共享workspace从请求及入队绑定既有撤权代次，旧回调/排队/跨代次读取/迟到结果不能恢复当前用途；原档案握手、队列预算、权限和数据门禁保留。定稿6行为修前5失败/1正常、修后6通过，原组合103/103；新头全量/双端/正式CI另验。原F轴50/178/0和源225/3保持，无新UI/API/依赖/发布者或手动部署，回退不覆盖新账户及研究卷。[本批共享边界与限制](docs/validation/fayo-r-final-20261128/BATCH5.md)。

2026-11-28 · R第四批F22/F24八项（未发布）：接续#618实际dev合并066e767（树与812d4e8相同），候选7原工作流及8961原生通过；dev自身和本头精确门禁分别验。原风险中心advanced账户worker返回前新增既有撤权代次检查，角色恢复不复活旧结果；原编辑者检查、账户、冻结资金、费用、15秒/T+1/独立风险及发布者不改。修前4/6、修后6/6，原关联169/169，含原saveCfg实际代次；原八项消费映射补齐局部证据，50局部/178待验/0完整，源225/3不变。静态/全量/双端/正式CI按新SHA另验；无新UI、API、依赖或手动发布，回退不覆盖新账户及研究卷。[本批反例和范围](docs/validation/fayo-r-final-20261128/BATCH4.md)。

2026-11-28 · R第三批F21/F23八项（未发布）：基线dev b567a82自身8950/8950及4核心CI已通过；本头另验。原获批因子缓存和冻结计划观察/通知回访补撤权代次，复用既有调度器，保留原排序分、批准模型、账户/15秒/T+1/风险与唯一发布者。新增11用例；修前计划6失败/2正常、因子3失败，原夹具依赖适配前95/96保留，修后106关联及71原研究通过。F经理轴42局部/186待验/0完整，源225/3不改；正式路由/互补/动态资金组合待验。当前精确全量、禁网服务、双端及正式CI另验，没有手动发布或真实交易；回退仅代码，不覆盖新数据卷。[实际消费及反例](docs/validation/fayo-r-final-20261128/BATCH3.md)。

2026-11-28 · R第二批（未发布）：已核#616实际dev d17d2bc及自身4核心CI/8936原生回归，不移作新头通过。按#430原模块复用时点校验；研究时钟不再接受载荷推进，未来/矛盾快照不污染共享观察器；保留现有广度/扩散/行业/拥挤算法。首候选fa6d0d1全量8949/8950发现本次接口结构遗漏，已恢复原近期结构的0合格行/null指标/status，保留原断言和失败证据；新精确全量/双端/正式CI另验。原账户、15秒、T+1、依赖及唯一发布者不变。回退不覆盖新数据卷；没有手动部署或真实交易。[变更和历史候选具体处置](docs/validation/fayo-r-final-20261128/BATCH2.md)。


2026-11-28 · R最终收口第一批（未发布）：复用既有撤权代次阻断恢复权限后的旧采集/详情，详情按原字段时点仲裁；定向补回遗漏的#573 F03.2原实现/工作簿/双端消费者和测试。修前7/8仲裁失败及缺模块留档；修后26关联、67上下游通过，当前精确全量/CI另验。608 PR隔离快照审计不改原历史、不关闭旧PR。dev自动发布耦合及保护权限403单列；不改owner、不合生产、不部署。[本轮依据](docs/validation/fayo-r-final-20261128/README.md)。


2026-11-28 · M总管依赖/离线八项收口（未发布）：沿#616@5873142追加只读离线制品校验及测试，原运行代码/依赖声明不变。198文件材料、57组件许可文本，空副本禁网安装/重建/三基础模型/原完整服务冷启通过；不含完整OS/WSL/可选SDK/权重及真机数据许可。原8918/7CI属5873142，本次精确SHA门禁另验。新UI重设计暂停，原账本/15秒/T+1/风险/权限/发布者不变，回退不覆盖新卷。见[范围与回执](docs/validation/fayo-m-offline-closeout-20261128/README.md)。


2026-11-28 · M总管F/G/H统一审查（未发布）：固定#612、#614@4151f12、#613@88d3c5；不重复合#615。共享合同语义融合并重建原bundle，源CI与组合分离；当前含UI8918/8918及原40浏览器通过；最终集中候选精确CI另验。四原UI补丁从c53314b4按序接入、新重设计暂停，原安全兼容不减；台账原12页保持，G/H/UI/M按来源分区，不新增业务签收。原账户、15秒/T+1/风险/权限/发布者不变，无API/依赖/采购新增，不合dev、不部署、回退不覆盖新卷。见[本轮集成](docs/FAYO_M_INTEGRATION_20261128.md)。

2026-11-28 · 三批固定交接统一候选（未发布）：来源#611/606/609与18源工作流已核，原#610193提交历史保留；修复组合兼容并保留共享能力。本地8721、相关241/共享107/禁网91/台账12及原40浏览器命令通过，旧离线鉴权断言适配75/75、离线7/7；唯一后续改动为静态测试而非生产鉴权，最终精确候选原CI另验，不移用旧绿灯。工程源声明225局部/3暂缓、0正式业务签收。证据见[三批集成](docs/validation/fayo-three-batch-integration-20261128/README.md)。不改原64与32/65上限、不合dev、不部署、不新增API/依赖；真实许可、价值、持续运行、双端/大陆现场及唯一发布机制仍独立验收，回退不覆盖新账本/研究卷。

2026-11-28 · 独立工程增量（原#574，未发布）：只读台账校验器按真实Git根目录绑定三文件，拒绝嵌套未跟踪同名副本；共享DOM夹具新增真实文本转换与null占位回归，不改外发运行代码。新原生8172、关联49、内核禁网49及静态通过，代码/工作簿/日志哈希见[当前证据](docs/validation/fayo-task-ledger-validator-20261128/README.md)；[外发隔离诊断](docs/validation/fayo-independent-qa-20261128/README.md)仅局部提案，真实截图明确合成环境。精确提交/组合CI及现场仍分别待验，CI排队不当通过；原228签收不增加，不合dev、不部署、不改账户/风险/15秒/唯一发布机制，回退仅限工程代码不覆盖账本。

2026-11-28 · 原#574统计一致性勘误（未发布）：50模块按228主表重算，F12旧汇总滞后已修正，其余49组保持原值；主表37局部/191待验/0签收不变，没有新能力或运行启用。F12组入口明确原同条件研究而非全策略晋级。只更新台账/交接，不改生产代码；最终组合与当前CI按新版本另验。

2026-11-28 · 机会查看时效台账深化（原#574，未发布）：沿原#562@86da6ec5064e5e5eee048f4a17900f2c41d361b9更新F13.2/F23.4同一任务，36局部/192待验/0签收不变；源8134、相关69、断网38、三宽原服务对照通过，金融输入隔离合成。组合与当前CI另验，现场/长期前向/原总管签收待验，不改账户/风险/发布者。[源证据](https://github.com/solviq87-cpu/v6-stock-system/tree/86da6ec5064e5e5eee048f4a17900f2c41d361b9/docs/validation/fayo-view-expiry-20261128)；回退只限源码，不覆盖新账本。

2026-11-28 · 台账收录原#578 @ `6c9319f4ee355d8f0562c8761723df3c41c28472` 的历史日期主卡深化：源8096、相关74、内核断网73、三视口12流程通过，未新联网。F27.4复用已有计划，特殊时段统计/阈值校正条件暂缓，证据与恢复条件已登记；不以设计决定计成功。当前36/192/0不变。精确CI及组合另验，未合dev/未发布。见[统一台账](docs/fayo-professional/README.md)。


2026-11-28 · 统一台账接续原#578 @ `dd8fe349f7ea7374c77091ca25bfb2eedbf975d3` 的F27.2/F27.3。两份实际公开PDF事实转述在原新闻链与双端分离计划、累计及已披露执行；宏观回购/债券不混入口径。源原生8088、相关66、内核断网65、三视口12流程通过；精确CI及最终组合另验。232项现36局部/192待验/0签收；供求冲击、增持/解禁、持续许可及现场仍待，不合dev、不发布。见[统一台账](docs/fayo-professional/README.md)。


2026-11-28 · 统一台账接续原#578 @ `6a27214fbb1a29b2e5d43b82369d7030ae9d8a2c` 的F27.1。仅将指数调样计划/名单节选的原新闻CLI、鉴权接口与双端实际消费计为局部证据；232项现34局部/194待验/0签收。源全量8071、相关49、内核断网48、三视口12流程通过；实际来源与合成撤稿单列。F27.4、完整催化日历、配置压力与持续采集/现场待验。精确CI及最终组合另验，不合dev、不发布。见[统一台账](docs/fayo-professional/README.md)。


2026-11-27 · 效率补充第03/10章：原 context:resume 的唯一标记仍包住旧集成记录，本批移至已核验统一台账检查点，原段落及其他历史完整保留。仅修改交接/说明，无运行代码、界面、采集、账户、风险或发布变更；原回执按精确源/组合 SHA 引用，新台账 CI 独立核验。复现与回退见[续接专项](docs/validation/fayo-context-resume-20261127/README.md)。未发布。

2026-11-27 · 统一台账 F42.1 停用原因消费 #578@a3c189692f93。被替代、撤稿、关联移除和本页链不完整分别解释，多原因和冲突保留。原事件19、相关37、源8059及三屏宽30流程通过；合成修订与三份真实PDF兼容分开。总账33局部证据、195待验、0签收。完整身份、现场及最终组合CI分别核验。
2026-11-28 · 原策略同条件历史回放候选（原#562，未部署）：复用原独立组合/CLI，显式进入原完整实验worker与PC/手机回测入口；原资金/费用/成交/退出段未改。归档120日K同一字节禁网解码，0/89共同评估、4行未知、无赢家；完整执行证据导出。新13、源8147、关联33、禁网32、5HTTP及三宽3流程通过。HTTP夹具UTF8分块修复，生产协议/原门禁不变。[数据、证据及回退](docs/validation/fayo-strategy-comparison-20261128/README.md)。全部新增权限false，原正式账户/15秒/审批/唯一发布保留；组合/当前CI及实机/大陆/前向待验。回退不覆盖新账本和研究档案。

2026-11-28 · 首页隐藏/离线刷新候选（原#562，未发布）：前端原5秒安全重验保留；隐藏不周期重绘、离线不自动读决策，恢复可见立即核验。首次可达本地后台读取保留。源8134、关联62、禁网38、三宽6浏览器流程及静态通过；2—3次离线请求尝试和4条隐藏DOM变更降为0是隔离窗口计数，CPU/整体性能、实机/大陆及前向待验。[复现与回退](docs/validation/fayo-decision-idle-20261128/README.md)。原后台风险、账户、15秒执行门禁、唯一发布者不变，回退不覆盖新账本/研究历史。组合及当前CI另验。

2026-11-28 · 机会查看本地到期重绘候选（原#562，未部署）：原服务三屏宽确认断网后原报价历史标签及后台结论过期显示会本地重绘；15秒边界不改，无新API/采集/账户/风险/发布者。源8134、关联69、内核断网38、静态与修前/后实际Chromium对照通过；合成输入、真实现场及前向/签收待验。组合和当前CI另验。[复现、实拍与回退](docs/validation/fayo-view-expiry-20261128/README.md)。回退只限源码，保留新账本与研究历史。

2026-11-27 · F03.6 已封存分钟基准跨重启候选（未部署）：复用原私有日志按结束日保存，路径 data/index-window-research/YYYYMMDD/。仅恢复研究参考，本交易日重新采样，不恢复执行报价或旧异常结论。最终8129原生、58关联、57内核断网、三种原鉴权HTTP及三屏宽9流程通过；金融输入为隔离合成，真实20日采样、现场备份/真机/大陆及前向价值待验。回退仅源码，保留新增研究日志及新账本；原15秒门禁、权限和唯一发布者不变。组合和精确新提交CI另验。见[复现、实拍与回退](docs/validation/fayo-index-history-20261127/README.md)。

2026-11-27 D组 #560 跨窗口原报价去重（未部署）：父 `3afba6a` 原生7189/7189、提交覆盖通过；跨窗口重用/倒退原报价会虚增质量覆盖及扭曲成本。修复共享每个供应商原时点高水位，独立窗口及旧快照语义不变。隔离V8修前28/30、修后30/30，原32项同步测试及新增2项正常对照保留；2项原CLI未执行。详见[验证记录](docs/validation/fayo-d-quality-cross-window-20261127/README.md)。新HEAD原生全量、双端、现场待验；不改变权限、账户、策略、发布机制，不合并、不部署。


2026-11-27 D组 #560 D67/D68 联动复核（未部署）：声明授权过期/撤销后禁止当前盘口风险观察，非盘口类别不得冒充授权盘口，显式错股或错日拒绝创建成交报价证据。隔离V8修前21/26、修后26/26，原18项保留。详见[专项记录](docs/validation/fayo-d-restored-final-boundaries-20261127/README.md)。完整CI与现场仍待，原账户及唯一发布机制不改。


2026-11-27 D组正式80项定义恢复后的第二批9项核对（未部署）：更新[原80项定义及验收台账](docs/FAYO_D_80_TASK_REGISTER_20261127.md)，D65/D67/D79补新闻修订时点、盘口稀疏档位与授权、重复证券健康证据边界；隔离V8修前30/40、修后40/40。其余6项核对既有实现，现场及长期运行未完成。[第二批证据](docs/validation/fayo-d-restored-batch2-20261127/README.md)。80/80仅代表编号及整改映射已覆盖，不代表完整验收；新SHA正式CI、真实授权及5/20/60日待核。总管统一发布。

2026-11-27 D组第一批9项并行对账补充：保留 ad07eb1 已提交成果，追加研究备用四项权限否决、等时通知权限冲突及合格市场中的错源成员隔离。V8隔离15/15、9/9；原80项完整编号见[台账](docs/FAYO_D_80_TASK_REGISTER_20261127.md)，补充证据见[记录](docs/validation/fayo-d-restored-batch1-reconcile-20261127/README.md)。正式新HEAD及现场待验，未部署。


2026-11-27 D组 #560 恢复80项正式任务书第一批9项核对：复用既有代码及正式父CI证据，新增D06/D07双源同时间冲突及D69有效覆盖拦截；修复EIA目录分类变化导致的唯一父CI断言失败。V8隔离组合30/30、双源新增7/7。详见[第一批核对及回归记录](docs/validation/fayo-d-restored-batch1-20261127/README.md)。原现场权限、完整CI与真实运行仍待验，不合并不部署。


2026-11-27 D组 #560 板块研究来源与时点收口（未部署）：复用严格原始采集窗口，拒绝合成快照、空白成员身份、模拟成员/报价、错股别名及稀疏冻结成员。隔离V8修前6/23、修后23/23，保留原4项同步测试，3项原服务/CLI未运行。详见[验收记录](docs/validation/fayo-d-sector-provenance-20261127/README.md)。真实授权、正式全量、双端待验；原编号覆盖不虚增，未部署。


2026-11-27 D组 #560 整体候选收口核查（未部署）：34份原PR的131个清单路径在父候选均存在；相对原dev新增90、修改57、删除0，工作流未改。补EIA已实现命名适配器的只读目录登记，ECB衍生交叉汇率归属原上游，122条路线分为98候选/19审查命名/2网关/3人工，权限保持原状。隔离V8实际20/20通过（2个原CLI测试未执行）；新HEAD全量及现场仍需验收。详见[整体收口与目录对账](docs/validation/fayo-d-overall-closeout-20261127/README.md)，不把新功能链或反例冒充原16个缺失定义编号。

2026-11-27 D组 #560 东财分页源身份与运输门禁（未部署）：拒绝重定向、错误HTTP与应用状态、异常分页分母、非规范代码及市场身份；过滤无效字段前检查证券重复，避免污染市场覆盖率。新增16个失败反例全部转绿，含4项对照修前4/20、修后20/20，含原7项时钟隔离回归27/27。详见[验证记录](docs/validation/fayo-d-clist-transport-identity-20261127/README.md)。不额外调用供应商，不改账户或策略，原编号覆盖不虚增；新HEAD全量、双端及真实现场待验。

2026-11-27 D组 #560 数据消费者时点联动（未部署）：复用原捕获窗口解析，候选交集使用原回执与查询时点，拒绝未来于回执的报价、错误时钟和显式倒置窗口。新增16个场景，12个修前失败、4个正常对照；含原5项修前9/21、修后21/21。详见[验证记录](docs/validation/fayo-d-candidate-quote-causality-20261127/README.md)。保留原评分与权限，不修改其他组执行清单，原编号覆盖不虚增；新HEAD正式CI、双端与现场待验。

2026-11-27 D组 #560 追加复核：基于已收录16项的 2a80f728，仅补显式非法/倒置扫描开始时点两反例。原生专项修前2/4、修后4/4，保留旧格式、重复与陈旧分类。详见[验证记录](docs/validation/fayo-d-capture-window-integrity-20261127/README.md)。不重计重叠修补，不改权限、账户、发布，未部署；新HEAD全量及现场待验。

2026-11-27 D组 #560 追加16项证据边界整改（未部署）：双源身份、权限及诊断完整性、报价跨日与重复计数、采集参数门禁。原生隔离专项修前11/27、修后27/27；新增16个反例全部通过，原10项及正常对照保留。详见[验证记录](docs/validation/fayo-d-evidence-boundaries-16-20261127/README.md)。新增整改不冒充原16个未恢复定义的D编号；不修改账户、原权限、发布者或现场状态，新HEAD全量及双端待验。

2026-11-27 D组 #560 继续整改（未部署）：指数双源采集冷却与回执下限绑定实际采集器调用时点，保留跨epoch冷却、原报价时点及只读门禁。隔离原生专项修前4/8、修后8/8；原4项保留。详见 [验证记录](docs/validation/fayo-d-index-dispatch-20261127/README.md)。新候选全量、双端、现场待验，不改发布者、账户、策略、权限，不虚增原编号覆盖。

2026-11-27 D组独立叠加补丁（基于 #558 的 `663ead8`，未部署）：修复采集排队后时钟复核与真实发起冷却，原生专项修前6/10、修后10/10，保留原6项测试。精确 [验证记录](docs/validation/fayo-d-cadence-dispatch-20261127/README.md)。不改原报价时效、权限、账户或唯一发布机制；新候选全量及现场验收待核，未覆盖16项原编号保持待核。

2026-11-27 总管第四批验收继续：在统一短线/智能中心撤销门禁候选 `4cdebeddffb1b8acb91730e514566d0e86b97f37` 上，收录B组#407第21批精确 `51ba6b0ae5bdd43b83f57e93499d074ffd14fd9b`（相对 `8c7e2a0fa3f4f54466f93e243b7ecfc0abfad745` 前进1、落后0，两个父blob与总管候选完全一致）。其他22个源PR #404—#406/#408—#426 head与原组合登记一致，原分支和历史均保留。B组新逻辑在原决策calculatedAt时点检验原quoteAt≤15000ms、拒绝显式冲突/错股/错日/来源矛盾，历史缺省仍保留未知，不将导入时间刷新为报价时间。B组原9+2隔离专项回执11/11；本候选逐blob保留B组两文件并添加实际持久模拟账户、AI严格学习/predict及智能中心成熟成交反馈共同验证15000/15001/3600000ms的原生联合测试。三份JS完成语法解析，新增原生测试待执行，不冒报通过。已核#427前一正式head bb31bdc 的PR CI 11/12 jobs、主verify进行中，逐提交覆盖与冒烟通过；候选不替代该版CI。现有10.4跨模块验证已有6466项原生证据，但待最新组合最终工作流；10.5授权真实主备、真机、通知，10.6签收及5/20/60交易日仍待，开发覆盖57/60不变。唯一现有任务总表及原部署发布者保留，不合dev、不发布、不外发、不实盘。

Windows/WSL 安装向导增加本机固定版本 Node 离线目录，Linux x64 已用官方压缩包禁出站安装并通过12项专项，Windows 真机及 ARM 待验。

与总管 #563 固定候选 `7f2340fdc64f44eda8905c32cbf94d3f5e5a0b89` 的隔离组合已消除三处路径冲突。74项关联测试、正常启动断网及 1366/390 浏览器通过。组合全量首次暴露休市恢复测试按运行日倒推14天，在周末产生非交易日快照。现固定周五快照与周日查询时间，两端公共快照与私密通知权限专项2/2通过；完整组合和真实现场分别验收。

2026-11-27 · 统一台账草稿 #574 的浏览器验证脚本使用同目录原子替换更新时间文件。后台研究与账本读取可以并发读取完整的测试时点。代码范围仅涉及隔离浏览器验证脚本，现场发布仍由原总管执行。

PR #562 将 Linux 内核禁出站的正常启动、离线历史研究和前端外部资源检查纳入 CI。该验证使用临时账户及本机回环客户端。复现命令及尚待现场验证的范围见[大陆自主运行证据](docs/fayo-professional/README.md#七本轮可复核证据)。

专业能力研究候选代码 `74c03d8d8a6c8dd77b38edd56029422752ded5ee` 已验证原生专项、隔离服务及双视口。生产部署与大陆目标节点待验，现有发布入口、设备审批与数据卷继续沿用。见[候选接线、验证和回退](docs/fayo-professional/README.md)。


2026-11-27 总管#427继续组合验收：父 `aea13a0` 原生6466/6466、零失败零跳过，独立20/40/24全通过，push/PR CI及冒烟/逐提交覆盖成功，联合原模拟持久账本/T+1/学习隔离及恢复时点测试实际通过；双端当时尚运行。上轮7项撤销复核补丁 `bb31bdc850dc10ce8363a1cf874699cba9d7f574` 已推进原集成分支并触发CI。本增量进一步统一sample-quality、learning与intelligence-research对已知撤销的检查，覆盖原数值模型训练sourceIds/trainCutoff和显式中心继承父版本的验证来源，不因新候选生成时间洗白旧训练；短线和智能中心停出受影响的评分，中心自动调权不出提案，批准保留原独立五关且拒绝受影响的中心基线，隔离样本不进入成熟成交学习报告。保留原审批/权重/账本/策略、缺血缘不冒称认证、已知历史时点边界。实际使用源模块的8组隔离反例通过；隔离加载器、未用依赖和摘要适配，另新增两组原生测试（共享血缘与真实中心报告/审批），须远端CI执行，不将隔离计为原生。精确新候选尚需回归和浏览器，真实行情/设备/通知及5/20/60日仍待；不发布、不实盘、不改唯一机制。


2026-11-27 总管#427补强10.3/10.4学习来源撤销与原五关审批：基于 `aea13a08159708fbdb2691443e519b3c9d48c65f`，旧候选来源若被隔离或在候选形成后才恢复，原五关结果不再可晋级；保留人工驳回及恢复后重新独立验证的路径。原短线predict研究评分在已知来源撤销时保持批准版本身份、评分null并提示复核；不自动回退/改权重，不把未来首次撤销倒填早期查询，缺旧血缘仅列unavailable，不宣称认证。严格学习入口额外拦截仍带旧verified标记的隔离记录。原始成交、账本、历史审批、策略权重、权限、生产发布均不修改；非严格结算事实可继续描述。七组新增隔离验证：修前2/7，修后7/7；实际learning/sample-quality/performance/settings源码，隔离未使用的K线生成、压力标签和随机ID；首次测试夹具漏原初始化explanations字段已补齐并完整复测。完整Node、实际档案/HTTP、其他模型评分路径及最终候选CI待核。仍沿用原#427和唯一发布机制，不宣称现场或持续交易日验收完成。


2026-11-27 总管第四批 #427 组合验收续接：固定已验收代码候选 `569c2a9635035d5a020bcd604de4c68a70b6cb27`，原生主回归6461/6461、0失败0跳过，另20/20、40/40、24/24，PR CI [45894243467](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/45894243467) 12/12 jobs通过，Push/PR双端浏览器、逐提交覆盖和冒烟合计6/6工作流通过。该结论仅对应上述精确SHA，不等于生产上线。B组#407第二十批 `8c7e2a0fa3f4f54466f93e243b7ecfc0abfad745` 已正式追加原分支；相对前一已全绿B版 `bcdc87e74fe098cbc246bd17ce65d5de784d75cf` 前进1提交、0落后，三文件父blob与#427一致。本次纳入其旧模拟学习关联失效隔离及原账本联动反例，另追加实际A组readLearningRows/predict消费链回归，核对旧认证撤销、已结算事实不变、恢复标签不得倒填较早时点和重复导入幂等。三份JS语法解析通过；新增实际文件系统/学习集成测试尚未在本地完整Node运行，须以本增量精确CI回执为准。原任务78项、四份补充、第四批60小项及现场台账保留；已部分修复57/60，10.4全链自动验收待新CI，10.5授权真实行情/双端真机/实际通知、10.6最终签收及5/20/60交易日持续观察未关闭。原权威模拟成交/账户、正式权重、权限、数据目录和唯一发布机制不改；未合dev、未部署、未外发、未实盘。回滚候选仅使用原固定SHA恢复代码，禁止用旧数据卷覆盖新账本。详见 [总管PR #427](https://github.com/solviq87-cpu/v6-stock-system/pull/427)。


2026-11-26 二轮优化原25/43/60/65：以已验收 dev@0c45291d 固定基线修复决策计划的事前校验唯一性及原交易日历收件边界；精确源逻辑、原因子模块和目录隔离测试修前4/9、修后9/9，新增5项。锁内/HTTP/原生Node及远端全量尚待新PR CI；未部署，原账户、模型权重、交易风控、私有档案及唯一发布机制均不改变。

2026-11-26 #368 统一集成复核：固定 `49b7c9c` 的7个原远端工作流全部通过，全量5888/5888、零失败零跳过；对13个开放源PR最新精确head做完整树比对，未发现dev原文件删除或源增量遗漏路径，组合差异仍需语义核查。原78台账的37个关联测试文件及代码/接口/验证引用路径均存在，六轴状态保持独立。新增原08/22/23/25/51/63不变价格的非标准样本修订留证，三个反例修前失败、修后通过，组合10/10；保留原价格时点与历史、原权限及唯一发布机制。精确新head结果与剩余边界见[WIP续接记录](docs/FAYO_INTEGRATION_WIP_20261126.md)。未合dev、未部署。 既有发布owner、配置和停写冷备条件保持不变。

2026-11-26 #368 续接原18/22/23：ECB、SEC、World Bank原研究采集器的完整响应接收时点独立于请求开始和原统计/申报日期，拒绝倒退或非法时钟，保留发布时间/修订未知及不可交易边界。新增三反例修前失败、修后关联36/36通过；无真实外部API调用，最终组合和统一事件档案仍需验收，详见WIP。

2026-11-26 #368 续接原48/29/05：原飞书队列排队、每次尝试/重试、阻断和未知结果的同源有界追踪已接入，保留原网关与实际送达边界、权限、私有内容及所有原业务门禁。新增反例4项修前失败、修后通过；最新业务与测试增量逐blob核验后组合专项172/172通过，静态检查通过。精确head全量、浏览器、生产/真实设备仍待；详见原WIP记录。未合并dev、未发布。

2026-11-26 #368 原78/22接续：修复真实运行采样忽略来源冲突、矛盾重复报价和最新失败采样的统计缺口。复现前20项18过2失败，修后20/20通过，关联运行验收、七维质量、系统健康、深度研究HTTP及工作区、报价证据、风险运行和worker预算75/75通过。源码实测基于已核验完整3963文件的4c2bdc6d，三个修改文件Git blob与本批远端一致，且与当前父提交相应原blob相同。保留原采样档案、账本、权限、15秒门禁和既有发布机制；待最新组合全量、双端和真实运行验收，未合入dev、未部署。

2026-11-26 #368 原76/48接续：成功恢复精确3963文件完整源码、逐文件SHA256/Git blob及tree/commit核验；复现并修复冻结减仓反向买入及隐私时间戳断言误判。修改后本地119项组合专项全过（0失败0跳过）、基线静态检查通过，仍须新精确head全量、双端及真实运行验收。原78编号、权限、账本、报价门禁与唯一发布机制不变；详见原WIP最新记录。未合入dev、未部署。

> 2026-11-26 第四组研究证据工作台源码候选：PR #358，`20261126ab`，原生双端 `evidence-20261126-2`，SW `evidence-workbench-2`。保留历史联动、新闻截点分页、共享模板、五问与个人纪律跟踪，补强提交授权和原证据身份；[接口、实际验收与回滚](docs/FAYO_EVIDENCE_WORKBENCH_20261126.md)、[66项状态和跨组冲突](docs/FAYO_66_INTEGRATION_STATUS_20261126.md)。尚未生产部署；精确提交以最终 CI 与交付回执为准。模板私有目录须纳入原卷停写冷备；若集成 #356 锁升级，禁止旧新写者混跑，停止全部写者后才能升级或回滚，不能运行时删除稳定 `.guard`。

更新日期 2026-11-26（北京时间）。查文件用途、发布入口和线上状态时以本页为入口。


仓库首页、两级 `AGENTS.md`、`npm run context:resume` 和正式应用管理者首页都固定指向这份文档。应用首页打开 `dev` 上的当前文档，访问权限由 GitHub 私有仓库管理。



## 2026-11-26 独立集成验证检查点（非发布）

原06运行就绪度、原任务实际时间回执、54共享worker只读诊断和最后20次/200ms原预演预算已进入隔离候选；编辑者双端复用同源状态，真实部署/生产能力未认证。任务54共享worker预算及原研究授权/高级风险HTTP兼容修复已进入隔离候选，原额度/鉴权/最终写入门禁保持，生产资源验收及精确CI待完成。账户防御隔离候选在首次组合浏览器失败后补回原首页风险与持仓直接区域，保留优先风险摘要通栏，现有几何测试不减；仍待新提交验收。复用 #366 后端合同，增加原同账本风险投影及发送前复核；[WIP 续接记录](docs/FAYO_INTEGRATION_WIP_20261126.md)列精确依赖与待测范围。未部署，原权限、账本与唯一发布机制保持，最新组别源码及双端仍待最终集成。

本工作树仅作各组补丁的组合验证，不推送 dev、不执行生产部署，也不是最终任务总表。最终总表、代码整合、合并与验收跟踪交给新总管聊天「绯曜 FAYO｜总管与最终交付」。以下各组原记录保留供追溯，其旧责任称谓和单组测试结果不代表当前最终集成状态。

当前隔离前端修订为 `integration-audit-20261126-2`，应用/缓存遵循组合版本 `20261126ab`；各输入精确 SHA、实际冲突及必要接线补丁另登记。本轮所有补丁到齐后才运行最终全量、完整服务与相关双端浏览器检查，未验收项保持未知。

## 2026-11-26 研究治理增量（PR #353，待统一集成）

研究中心、概率持久存证、候选前瞻试验与原结算校验的增量、验证回执和依赖见 [研究治理交接](docs/FAYO_RESEARCH_GOVERNANCE_20261126.md)。部署须包含同一最终合并SHA的完整原生后端与双端模块；新 `V6_SHORTLINE_DIR/probability-research` 以及原档案新增试验字段随原私有卷冷备，空目录GET不创建数据。正式概率CLI只消费原真实信号/观察；旧无范围声明、缺模型参数血缘和缺净盈利绑定不能补写成可信概率。

当前生产 worker 尚无独立完整队列/原组合风险可信回读适配器，已有数值模型升级缺证据时保持原版本。原五关、人工批准、账户与权限保持，风险阈值未放宽。第一组统一发布版本、前端修订与SW缓存，并在最终dev重新验证全量、接口、电脑/手机、安全和账户/账本一致性。原应用版本 `20261125ad`、部署入口和主副角色仍沿用下方检查点；本组源码/隔离测试不代表生产冷备、真实概率或目标节点验收。
## 2026-11-26 独立复核补丁（待第一组整合，未部署）

## 2026-11-26 独立复核补丁（待总管整合，未部署）

基线 `dev@b9b44474be7fd27732e37d868ed64dbfddd3e8e9`，分支 `audit/fayo-risk-integration-20261126`。按用户最新职责调整，最终代码集成和验收由总管聊天统一，本补丁以精确Git提交标识，未另占用正式appVer/前端修订/缓存号。总管整合所有共享前端后须一次同步版本、固定发布提交并重新验收，不能直接把本补丁当最终安装包。

本批修复自动成交落盘前原始报价15秒门禁、私密观察提醒逐对象升级身份和旧回执不确定性、实际浏览器workflow与14项必需检查候选。没有变更线上配置、后台启动方式、唯一发布者或交易权限。原权威账本格式不变；新自动成交会拒绝原来15—180秒间误放行的旧价，显式人工研究导入和已持久历史证据保持各自原合同。

本地完整回归5026通过/0失败/1项PowerShell环境跳过（共5027），专项35/35、完整服务隔离启动、双端8场景6视口已通过。具体环境、命令、日志哈希与不成立的环境首轮见[验证记录](docs/validation/fayo-supplement-20261126/README.md)。这些不是本机生产部署回执，最终提交的GitHub CI仍须单独读取。候选ruleset配置已补浏览器检查，但本聊天没有修改GitHub管理规则；远端生效仍须管理权限实读验证。

## 2026-11-26 独立复核与接续补丁（交新总管集成，未部署）

主补丁基线 `dev@b9b44474be7fd27732e37d868ed64dbfddd3e8e9`，分支 `audit/fayo-risk-integration-20261126`；本次增量基于 `#361@5ea32ac70a753ecf6880757630d219c05c2417df`，分支 `fix/fayo-review-handoff-20261126`。按用户最新职责调整，任务总表、最终集成、合并安排、验收和交付跟踪归「绯曜 FAYO｜总管与最终交付」。本补丁以精确Git提交标识，正式appVer/前端修订/缓存号由总管统一。总管整合所有共享前端后须一次同步版本、固定发布提交并重新验收，不能直接把本补丁当最终安装包。

本批修复自动成交落盘前原始报价15秒门禁、私密观察提醒逐对象升级身份和旧回执不确定性、实际浏览器workflow与14项必需检查候选。没有变更线上配置、后台启动方式、唯一发布者或交易权限。原权威账本格式不变；新自动成交会拒绝原来15—180秒间误放行的旧价，显式人工研究导入和已持久历史证据保持各自原合同。

主补丁#361的历史本地完整回归为5026通过/0失败/1项PowerShell环境跳过（共5027），专项35/35、完整服务隔离启动、双端8场景6视口通过。这些结果只对应原主补丁；本增量的命令、实际结果与源码哈希独立记在[验证记录](docs/validation/fayo-supplement-20261126/README.md)续接小节。这些不是本机生产部署回执，最终提交的GitHub CI仍须单独读取。候选ruleset配置已补浏览器检查，但本聊天没有修改GitHub管理规则；远端生效及绕过权限待总管协调管理者验证。

主补丁#361的schema2日志存在旧程序回滚重复发送风险，本增量 `fix/fayo-review-handoff-20261126` 改为新写schemaVersion3，新reader兼容v1/v2/v3。文件上限1MiB、每条最多200个critical hash，原事件身份与旧身份未知语义保持。回滚必须停通知并保全v3及新预留；旧发送器拒绝v3，禁止降schema、删除或旧日志覆盖来恢复发送。没有真实消息外发。账户和研究私有卷沿用原路径，源码bundle不代替停写冷备；不允许旧账本覆盖升级后新增业务。

独立依赖补丁 [#360](https://github.com/solviq87-cpu/v6-stock-system/pull/360)仅修#357测试夹具；四级风险补丁依赖#359，数据源真实性补丁另交可审查PR。原第一组按依赖整合并决定部署。继续保留全部四策略、角色、设备授权、原报价时点、账本和恢复记录。[78项状态](docs/FAYO_78_TASK_AUDIT_20261126.md) · [冲突与验收边界](docs/FAYO_SUPPLEMENT_REVIEW_20261126.md)
## 2026-11-26 来源真实性独立补丁

`fix/fayo-source-truth-audit-20261126` 基于 `b9b44474be7fd27732e37d868ed64dbfddd3e8e9`，交由新总管聊天「绯曜 FAYO｜总管与最终交付」统一整合、合并及验收跟踪；本轮未部署，也没有新增实盘权限或行情轮询。[修复与验收](V6_BO/docs/SOURCE_TRUTH_REVIEW_20261126.md) 覆盖 readiness 错把休市未请求计观察、AKShare 当前接口名兼容、历史证据身份和 122 路线的真实阶段。

离线入口 `npm run data:sources:readiness --silent` 不需新服务，输出 schema 2；消费者须处理授权/持续稳定/生产启用的 `null`。可选六图 Python 采集继续沿原显式入口，既有依赖 pin 不变；部署节点须登记实际 SDK 版本。当前/旧版接口的本地 stub 验证不代表真实行情接口成功。TickFlow/AShareAPI 仅为未实现候选，无凭据、授权或生产启用认证。

新程序读取旧六图接口名称时保留原 `reportedInterface`，不修改原报告。回退旧程序前须隔离验证其对新名称报告的接受能力；保全新增原始报告/日志，优先向前修复，不删证据或覆盖账户/成交记录。本分支已完成定向与隔离完整服务检查；冻结工作树全量 5009 项中 5008 通过、0 失败、1 项 PowerShell 环境跳过，TAP 完整性通过。远端精确 SHA CI 和真实部署回执分别登记，5/20/60 交易日观察仍未认证。

独立依赖补丁 [#360](https://github.com/solviq87-cpu/v6-stock-system/pull/360)仅修#357测试夹具；四级风险补丁依赖#359，数据源真实性补丁另交可审查PR。总管按依赖协调集成；生产部署仍由既有唯一发布者执行。继续保留全部四策略、角色、设备授权、原报价时点、账本和恢复记录。[78项状态](docs/FAYO_78_TASK_AUDIT_20261126.md) · [冲突与验收边界](docs/FAYO_SUPPLEMENT_REVIEW_20261126.md)

## 2026-11-26 最终快照同步后的报价复核（依赖#361）

`fix/fayo-post-fsync-quote-20261126`基于#361的`5ea32ac70a753ecf6880757630d219c05c2417df`，修复最终临时快照同步耗时后15,001毫秒报价仍可提交的已复现边界。`market-data-center.atomicWrite`增加可选同步发布前校验，账户持锁执行，在fsync/close后、rename调用前再次核对；拒绝清理临时文件且不替换权威账户。保留现有两参数消费者、历史成交和原账户格式。没有替换发布目标、角色或审批。

真实专项78/78、完整5034项（5030通过/0失败/4项原环境跳过）、完整服务隔离启动均已执行。独立审查撤去钩子时新增7例为3过4败；最终远端CI与组合SHA仍须另验，详见[补丁证据](docs/validation/fayo-post-fsync-quote-20261126/README.md)。这是用户态发布前复核，不声称操作系统调度与rename时钟具有事务原子性。

与#356合并时，`publish`须接收并传递`validateBeforeWrite`至`beforeRename`，并保留对账/readOnly/防御锁存；写防御状态没有新成交，不附加虚构报价要求。发布完整V6_BO且保全私有卷，现场尚未部署。回切不得用旧账本覆盖新增事件；旧版本仍含本次边界，优先保全现场后向前修复。

独立依赖补丁 [#360](https://github.com/solviq87-cpu/v6-stock-system/pull/360)仅修#357测试夹具；四级风险补丁依赖#359，数据源真实性补丁已提交 [#362](https://github.com/solviq87-cpu/v6-stock-system/pull/362)，67—78既有增量交接于 [#363](https://github.com/solviq87-cpu/v6-stock-system/pull/363)。新总管协调依赖、集成和验收；生产沿用既有唯一发布机制，不新增入口或发布者。本聊天没有正在进行的dev合并或生产发布。继续保留全部四策略、角色、设备授权、原报价时点、账本和恢复记录。[78项状态](docs/FAYO_78_TASK_AUDIT_20261126.md) · [冲突与验收边界](docs/FAYO_SUPPLEMENT_REVIEW_20261126.md)

当前接续保留#361完整成果，仅增加显式只读报价拒绝和通知回滚防重发。具体提交与增量PR见[本组交接](docs/FAYO_SUPPLEMENT_REVIEW_20261126.md#当前续接与总管交接--2026-11-26)，当前完整回归5034项中5030通过、0失败、4项环境跳过，完整性/静态检查/隔离启动通过；固定#356组合132/132、#359组合72/72。精确命令、跳过原因和环境限制见验证目录续接小节。原5027项、8场景6视口均为#361的历史记录，不能冒充新增量验证。

叠加修复PR #364的目标为audit分支，现有PR分支过滤遗漏该目标。本补丁同时扩展完整CI/提交覆盖/真实UI到audit与integration等现有开发分支族，保留全部作业和发布owner；这只补检查触发，不触发第二生产入口。

## 可以部署的内容

| 用途 | 源码位置及发布方式 | 当前状态 |
| --- | --- | --- |
| 完整后台与电脑、手机网页 | `V6_BO/`。Node 后端以 `server.js` 和 `src/` 为主，原生页面在 `public/nova/`，默认入口为 `/` 和 `/m`。Windows/WSL 使用 `V6_BO/scripts/build-windows-host-bundle.py` 打出的完整运行包，包内有一键安装入口、文件清单和 SHA-256。 | 完整运行包构建脚本可用；本工作分支20261126aa加入统一风险工作台与派生权益/提醒闭环，待最终集成验证，未切换生产。现场冷备、原账户、手机连接和私密推送需由目标设备验收。 [Windows/WSL 部署](ZERO_COST_HOST_DEPLOYMENT.md) |
| 指定 WorkBuddy 静态站 | 源码 `V6_WEB/workbuddy/index.html`，由 `V6_BO/scripts/build-workbuddy-static.js` 生成带源码版本的单文件 HTML。现有发布者负责发布并读回校验。 | 静态站承载浏览器页面。升级本次原生看板及其行情接口，请使用上方完整应用的部署入口。 [静态站发布](V6_BO/docs/AUTO_UPDATE_WORKBUDDY_20261113.md) |
| 独立只读行情预览 | `streamlit_readonly/`。公开行情、教学筛选和回测的部署入口是 `streamlit-release` 分支的 `app.py`。 | 源码已补合入 `dev`。独立预览的线上状态以实际托管服务为准。 [预览部署](streamlit_readonly/README_RELEASE.md) |
| Web 教学预览 | `V6_WEB/src/` 与 `V6_WEB/scripts/` 构建 `V6_WEB/dist/`。适合独立静态预览。 | 由本目录的构建脚本生成，正式 Node 应用使用上方原生页面入口。 |
| A 股短线研究台 | 正式入口集成于上方 V6 后台与绯曜研究工作区，前后端通过同源接口 `/api/research/shortline` 工作。 | 需部署完整 V6 版本。[部署与验收](#短线研究台部署与验收) |
| 短线研究台 1.0.0 兼容归档 | `ashare-strategy-lab/` 保存原独立版、20 项测试及旧版部署说明。 | 旧版浏览器记录按原域名、端口、浏览器导出留档。[原版操作说明](ashare-strategy-lab/README.md) |

运行包的完整文件列表以包内 `manifest.json` 为准。`source.json` 记录精确 Git 提交，`SHA256SUMS.txt` 可逐文件验证。部署前应在独立目录验包并验证启动。已有实例升级前备份运行目录，保留私有配置、设备授权、持仓、模拟盘、订单账本及推送流水，之后按既有更新器验收或回滚。 [更新与回滚](SAFE_AUTO_UPDATE_OPERATIONS.md)

## 2026-11-26 风险中心、账户风险与提醒闭环 · `20261126aa`

本组从 `dev@b9b44474be7fd27732e37d868ed64dbfddd3e8e9` 独立开发 `feat/fayo-risk-center-20261126`，负责 01、02、03、04、05、14、30。应用版本 **20261126aa**，原生双端修订 **risk-20261126-1**，SW 缓存后缀 **risk-center-1**。代码与接口已接入原后台；最终提交、PR、CI 与双端证据见 [本次验证](docs/validation/fayo-risk-20261126/README.md)，跨组接口与依赖见 [合同](docs/FAYO_RISK_INTEGRATION_CONTRACT_20261126.md)。当前未合入 dev、未部署生产。

新增私有派生目录默认为 `V6_BO/data/risk-evidence/`，可由 `V6_RISK_EVIDENCE_DIR` 指定原节点私有卷；`equity/` 保存按账户、期间、日期分隔的权益证据，`notifications/` 保存根因生命周期、查看、静音及投递预留。它们不是现金、持仓或成交账本。恢复、升级与迁移必须随原私有卷保留；损坏或容量超限时拒写并显示系统风险，不删除重建、不重放未知投递。GET 不创建或更新任何派生记录。原主实例每五秒调度，权益常规每分钟留样；观察缺档保留，采样回撤不是连续全历史最大回撤。

通知仍由原私密 `pushAll` / Feishu 队列发送，活跃计划仍由原持久观察回调唯一发起。网关受理与接收端确认分开；当前没有新增真实接收端回执来源，因此不能将受理认作送达。原日志 `status` 保留给去重与归因，新增只读 `deliveryLabel` 在原通知页准确显示。静音不更改后端限制，也不隐藏站内风险。缺数据、过期报价和冲突不得触发新的价格判断或自动清仓。

本组只提交源码、必要测试与精简文档。已有完整源码 bundle 已验证（SHA-256 `9ff7ccc75186fbd27ebe660ad6bd4fdf07e956b0106c0e0936f0aff310a1a232`），它不能代替现场程序、data、durable、权威账本及所有外部卷的停写冷备。本轮未取得生产私有卷、未发真实消息、未改变权限/角色/原风险配置。最终整合由第一组执行：保留各组小补丁，统一版本，再对合并后的精确 SHA 重跑全量、HTTP、双端、安全与账本一致性检查。
## 2026-11-26 补充增强（一）· PR #356，交接新总管集成

本组在 `dev@b9b44474be7fd27732e37d868ed64dbfddd3e8e9` 上继续原分支 `feat/fayo-advanced-safety-20261126`，补齐原账户对账/持久防御审批、组合容量和尾部证据、原历史时点/隔离/复核、历史证券状态、有界worker及加密隔离恢复入口。电脑 `/` 与手机 `/m` 复用同一原生风险模块。完整逐项状态、接口、验证、两个运维CLI和跨组合同见 [运行交接](docs/FAYO_ADVANCED_SAFETY_RUNTIME_20261126.md)。

本批不改变生产部署状态；新聊天“绯曜 FAYO｜总管与最终交付”统一协调最终集成、合并安排、完整包、appVer/双端修订/SW缓存及精确SHA验收和交付跟踪。已读取 #353/#357/#358/#359 的最新活动合同，保留全部组成果，尤其 #359 的统一风险工作台和唯一提醒链。现有 `20261125ad` 及此前记录保留于下方，不能将草稿PR当成已上线版本。

新增原账户可选 `reconciliationOpening/defensiveControl` 与原历史原始字节/隔离/复核证据须随原私有卷冷备。稳定flock `.guard` 要求升级和回滚前停全部同卷写者，禁止混用旧锁协议。**旧程序忽略新防御控制字段，回切后不得直接开放写入**；先保全限制事件及新流水，在隔离副本核对兼容和限制，再人工恢复。源码bundle只恢复源码，隔离加密演练不证明生产RPO/RTO；现场仍按 [当前交接](HANDOFF.md) 核验。

本聊天继续原 37—42、48—58 共17项开发、修复、测试和交接，不独立安排最终主线合并。当前无本聊天发起的合并或生产发布在途；生产仍沿用既有唯一发布机制，不因分工调整新增发布入口。最新续接代码和验证见同一 PR #356 及运行交接。

## 2026-11-25 联动与执行闭环 · `20261125ad`

本轮在 PR #350 合并提交 `d3585ff2e03300d303f502e3126d029650b0cdc6` 上补齐完整板块/日期联动、逐日资金刷新、逐股五维Q、95项完整观察、数值模型原五关与审批消费、真实执行清单、持久收盘日报和自动反馈送验。版本 **20261125ad**，双端修订 **center-20261125-3**，缓存 **decision-center-3**。目标 `dev`，开发分支 `feat/fayo-closure-code-20261125`。精确发布提交以最终CI和交付回执为准。[实现与边界](docs/FAYO_CLOSURE_20261125.md) · [验证记录](docs/validation/fayo-closure-20261125/README.md)

新私有目录为 `data/decision-sector-history/`、原 `V6_SHORTLINE_DIR` 下的 `execution-reports/` 与 `feedback-runs/`，随原卷和冷备保留。日报15:15后有界生成，迟到证据追加版本；反馈16:00后只自动送原验证，不自动批准或下单。首页读取内存清单与获批模型投影，不同步重放全日私有日志。计划、条件意图、成交与复盘依靠原引用关联，缺证据保留未知。

原研究计划内新增冻结因子引用，锁内固定原检查身份和事前数值，成交成熟后才可供训练；旧无引用计划不补造样本。若升级后已人工批准新数值模型，回切前须在隔离副本核对旧程序对新档案的兼容，保全新模型、引用与日报，禁止把数值系数按旧标签权重解释。

正式部署使用本页上方完整运行包与 [HANDOFF](HANDOFF.md) 当前五步交接。生产程序、data、durable、账本和外部私有挂载尚未在本工作环境取得，必须在目标节点停止全部写者并完成整套冷备。原账户/权限/设备/角色/账本、唯一静态发布者和交易门禁保持。双端真实首屏、实际日报与私密飞书送达不能用隔离测试代替。

首次冻结源码的本地全量4995项为4991通过、0失败、4项原可选环境跳过，完整服务隔离启动通过；双端完整首计划458/344毫秒。新增执行日报浏览器验收已接入原CI。所有测量均为隔离数据，后续边界修复与最终提交CI仍须按精确提交核对，详见本轮验证目录。

用户已要求本轮按代码差异提交。本轮PR仅保留源码、必要测试和精简交接说明，未上传完整工程或安装ZIP，新增截图及原始日志附件不入库。此前本地包属于最初验收提交的历史检查点；正式安装以本PR最终合并源码为准，按原更新流程在目标端核对或构建。

## 2026-11-25 处理中心补齐 · `20261125ac`

本轮补齐后复权多源采集与次日标签队列、财报原始字节核验和异步读取、六类模板/执行成本压力、复合筛选、持久模拟条件意图及原结算反馈。应用版本 **20261125ac**、双端前端修订 **center-20261125-2**、SW缓存后缀 **decision-center-2**。目标dev，开发分支feat/fayo-completion-20261125，改前基线7427debbcda37cbf6183af6e2627fc5fad02e301。具体发布SHA以本轮交付回执和最终必需检查为准。

PR #350同时整合已合入dev的PR #349：全计划持久观察作为唯一入区/止损/目标通知方，条件意图与原成交共用计划及事件引用；部分卖出后继续监控原剩余批次。中心反馈只提交服务器提案引用，后端用同一历史/日历/冻结上下文重算，再沿原五项验证和人工批准。自动历史采集只有一个后台入口，旧手动采集脚本保留独立诊断用途。

**现有20261123aa/ab都必须升级同一SHA的完整V6_BO，不能只覆盖nova与sw.js。** 新私有状态默认位于data/intelligence-center-history、data/paper-conditional-orders、data/shortline-research/plan-observations；财报沿用原stock-observations和evidence目录，原权威账本仍在原处。所有外置路径也须纳入节点停写冷备。新队列只保存用户条件意图及证据，不另记现金/持仓，不修改原paperBuy及原权限。

本轮按用户要求只交代码及验收，没有替生产实例冷备、部署、成交或外发。已备份并验证可访问源码；源码备份不等于生产卷备份。部署操作、两个入口、标题/修订、无review.date日期兜底、条件单/账本门禁、回滚和现场回执均有可复制的五步说明。

[当前检查点](HANDOFF.md) · [五步部署交接](docs/FAYO_COMPLETION_HANDOFF_20261125.md) · [本轮验证证据](docs/validation/fayo-completion-20261125/README.md)

## 此前 2026-11-25 智能选股处理中心增量（PR #348）

此轮将两份 20261123ab 任务合并，首页修订升为 **center-20261125-1**，应用版本仍为 20261123ab。部署内容包含新的后端权威决策、中心配置/研究计算与双端原生页面，必须按最终通过 CI 的同一 Git SHA 安装完整程序。旧纸面账户、持久账本、主副角色、设备授权及原交易门禁保持。[当前部署交接](HANDOFF.md) · [逐项实现与边界](docs/FAYO_INTELLIGENCE_CENTER_20261125.md)

改前已经完成可访问源码的 Git bundle 备份与验证。本工作区没有目标节点私有 data、durable 或账本，生产切换前必须停所有写者并另做完整冷备。未完成该冷备及账本核验不得把本地测试视为生产发布。现有 Windows/WSL、域名、端口和私有卷沿用原部署配置；本轮未购买服务、未改变部署角色、未发送消息。

双端验收先看首页天气、最多三卡和执行清单。无信号显示空仓，缺数据必须显示具体缺项。点击卡后核对详情、板块资金、模拟盘预填的代码与日期，返回恢复位置。确认模拟执行仍调用原 paperBuy，重复确认不得重复入账。原账户自动退出规则保持；冻结计划不是新后台条件挂单引擎。后复权样本、私密 webhook、实际资金去向等缺失时，应保留未就绪状态，不能演示填充。

浏览器、真实隔离 HTTP、研究因果边界及原模块回归证据均随仓库记录。目标节点的真实五秒首屏时延、生产账本与私密通道送达，以部署软件登录读回为准。失败时保全新增流水再回切旧程序；不得直接用旧账本覆盖升级后已产生的事件。

## 此前 2026-11-25 同版本迭代升级（PR #347）

把 [交接入口](HANDOFF.md) 当前检查点的整段文本复制给部署软件。此次改动跨越后台精选建池、权威模拟账本的只读收益投影、双端看盘界面及服务工作线程缓存。请部署同一 Git SHA 的完整程序，保留服务器私有挂载。停止所有写者后冷备现有安装及全部数据，记录回滚路径，再进行程序切换。

验收凭据为 Git SHA、包内逐文件校验、两端页面与权威模拟成交流水。应用版本和首页修订仍是 `20261123ab`、`home-20261123-2`。桌面 `/` 与手机 `/m` 使用同一后台。私密飞书凭据由节点持有人在已有通知设置中提供。线上实际成交和消息送达以该节点回报为准。

## 历史记录：双端交易日刷新与首页验收

已有实例可把整段升级要求直接粘贴给使用中的部署软件。[可复制的交接文本](HANDOFF.md#给部署软件的交接文本)

本次完整应用版本为 `20261123ab`，首页前端修订为 `home-20261123-2`。部署同一提交下的 `V6_BO/server.js`、`V6_BO/em.js`、`V6_BO/src/` 和 `V6_BO/public/`，保留目标节点现有数据目录。生产状态以目标服务的应用版本、两个入口和登录后的 `/api/state` 实际读回为准。

电脑打开 `/`、手机打开 `/m`。休市时，首页、行情、股票池和涨停复盘使用服务端 `closeSession.day`。查看首页六卡、同花顺逐股原因、首板和二板观察清单；查看市场分布时核对沪深京有效行情数、范围和来源。正常交易时恢复现有行情更新，周末保留周五收盘，长假依交易日历回溯。完整运行环境和回滚沿用下方部署方式。

「AI 选股」默认路由为 `/#/opportunities/ranked`。「规则交叉检验」位于 `/#/lab/strategies`，95 项规则位于 `/#/lab/shortline-library`。手机使用相同的哈希路由前缀 `/m#/`。两端从服务端读取最近交易日、原始行情时点及同日逐股原因。盘中可见页面每 5 秒检查共享行情；研究档案在进页、切换研究对象、联网恢复时读取并复用缓存。休市后的同日回执与补采结果到达时可更新界面。跨日缓存按交易日隔离。服务器原有 `V6_BO/data/` 及私有研究目录随原持久卷挂载，新版主实例会自动建立 `data/close-review-reports/` 保存每日复盘供重启读回。

### 双端布局与刷新验收

首页和其他工作区的运行时浏览器标题均为“绯曜 FAYO · 投资研究空间”。两端顶栏分行显示同一品牌及副标题。用已有权限打开电脑 `/` 和手机 `/m`，在 HTML 的 `meta[name="frontend-revision"]` 核对 `home-20261123-2`。展开更多研究，在没有复盘报告的当日核对涨停分类的来源日期、市场主线的统计范围及板块资金的金额单位。电脑查看“大盘一眼看”下方并排的机会与风险，手机按三段顺序查看。空记录默认显示单行状态，点开可查看原因。有同日数据后自动展开对应内容。分环境绩效、36 种策略、多端同步与逐股复盘位于“更多研究”。[手机预览](V6_BO/docs/previews/home-20261123-mobile.webp) · [电脑预览](V6_BO/docs/previews/home-20261123-desktop.webp)

直接打开电脑 `/#/lab/shortline-pressure` 或手机 `/m#/lab/shortline-pressure`，核对当前工作区和末端的二级标签都在导航栏可见范围内。手机从“我的”返回首页，当前栏应随之回到“首页总览”。窄屏首页三大指数同行，市场情绪与环境判断并列，风险提示通栏展示。

在“板块资金 → 指数雷达”展开“四大指数原始回执”。共享行情更新时，观察报价时点向前推进，已展开的回执应继续可读。取回时刻和每只指数的源端报价时刻可分别核对。打开两端首页应能看到左上角星图标识，`/nova/mark.svg` 的响应类型为 `image/svg+xml`。前一版本 `20261123aa` 的回滚点及复制给部署软件的完整指令见交接入口。[发布交接文本](HANDOFF.md#给部署软件的交接文本)

### 盘中行情与竞价升级验收

复制仓库根目录 [HANDOFF.md](HANDOFF.md) 顶部的发布文本，原地切换完整程序并保留现有持久卷。部署软件从外部访问时须使用该实例原有的有效登录态。程序自报版本以 `/api/lock/status` 为准。

| 入口 | 交易时段的验收项目 |
| --- | --- |
| 首页、`/api/state`、`/api/mobile-digest` | `marketClock.day` 为北京时间交易日。两次读取 `dashboard.indices[].quoteAt`，同一指数的时间随供应商发布向前推进。`indexChannels` 记录腾讯与新浪每次实际回执。 |
| 今日策略信号 | `marketDistribution.day` 与交易日一致，`adv + flat + dec = observed`。暂时返回样本统计时页面显示样本范围。展开详情后等待自动刷新，滚动位置和详情展开状态应保留。 |
| 竞价引力、竞价复盘、`/api/auction-resonance` | 查看 `auctionObservations` 的交易日、原始时刻、取得时刻与来源。09:25 后可见有证据的封板或昨日梯队高开，`items` 顶层仅统计原共振策略。`printCount` 为当日已核对价量的标的数，`channels.print` 记录最近一批的核对数、取数失败数和供应商 HTTP 状态。 |
| 周末及节假日 | 核对最近已收盘日及原始行情时间。升级及回滚时保留 `data/auction-observations/` 与原有数据卷。 |

首次切换应保留上一个运行目录。实际部署回执包括合并 SHA、appVer、原始报价时刻、竞价回执及持久化账户读回结果。

收盘复盘默认自动取最近已收盘的交易日。访问 `/api/close-review-evidence?list=1` 可核对服务端给出的日期，`?date=YYYY-MM-DD` 返回该日回执。最近五个交易日按需补采，持久卷中的更早归档可直接读回。旧版手工名单入口已退役。两端使用随运行包发布的 `/nova/tactics.js`，升级后可验证该脚本返回 HTTP 200 并能正常进入首页。运行所需规则随程序交付，行情由应用实例取得。

「涨停复盘」的原生路由为 `/#/pulse/review`。进入「龙虎榜梳理」核对交易所披露、买入前十、披露区间和营业部金额。首页的「涨停板·板块分类」、个股面板与复盘共用交易日和板块角色。颜色旁有角色文字，个股可查看原分类或同组高度、成交额和流通市值依据。股票数量按各来源覆盖范围分别核对。

本版主实例会自动建立 `V6_BO/data/dabanke-reviews/` 保存按交易日归档的公开复盘。将其随原数据卷备份。盘中多个页面共享同一份公共网页回包；收盘还会检查同日期复盘宝、交易所龙虎榜的披露。源端断连时继续使用带日期和来源的收盘档。披露日期、首次取得时间、融资资料日和人气观察时间各自保留。[打板客交易日复盘](https://www.dabanke.com/index-20261120.html) · [同花顺每日复盘](https://stock.10jqka.com.cn/fupan/20261120.shtml)

## 短线研究台部署与验收

研究页面依赖同一 V6 实例的身份权限、数据和研究 API。随完整版本交付 `V6_BO/server.js`、`V6_BO/src/`、`V6_BO/public/nova/` 及主应用其余资源。自动打包从精确 Git 提交读取源码，所有新增 JS、MJS、JSON 等静态资源与后端引擎均需在该提交中。运行包逐文件指纹见 `manifest.json` 和 `SHA256SUMS.txt`。

使用 V6 编辑者账户访问 `/#/lab/shortline-overview` 或移动端 `/m#/lab/shortline-overview`。从现有导航进入：

| 工作内容 | 研究区子路由 |
| --- | --- |
| 战法校验、记录与规则 | `shortline-new`、`shortline-checks`、`shortline-library` |
| 人工交易学习、参数候选与审批 | `shortline-trades`、`shortline-versions` |
| K 线历史回测 | `shortline-backtest`，合成教学数据位于 `/nova/shortline/sample-kline.csv` |
| 结构化复盘与纪律 | `shortline-review`、`shortline-mistakes` |
| 初次使用、演示与账户、同花顺导入 | `shortline-setup`、`shortline-import` |
| 时点参数、黑名单、网页通知和词典 | `shortline-settings`、`shortline-dictionary` |
| 同题材梯队、高标、公告压力和筹码序列 | `shortline-structure`、`shortline-pressure` |
| 检索日志、空仓记录、导出当日复盘包 | `shortline-journal` |

初次进入可直接在「开始使用与账户」体验演示。正式主账户及每个命名账户分别保存，演示数据在 `books/demo/` 下。账户选择仅影响本浏览器标签页。正式学习默认使用可重复的正式样本，样本质量筛选同时适用于回测和首页的多头、震荡、空头统计。在同花顺导入向导可核对导出路径、列映射、成交量与金额单位、出错行。导入旧日行情以服务器实际收件时点登记，未复权价格可供独立历史回放。

配置备份包含阈值、预设、黑名单与自定义标签，在「研究参数与黑名单」导入恢复。报表、冻结计划、审批历史及设备密钥属于服务端私有目录冷备范围。重置指定账户会删除其样本和学习版本，保留预设与账户，须输入该账户的确认文字。恢复旧版本前使用与旧包配套的私有目录备份。

自动校验共享个股、日期、样本范围和战法选择。题材保留原始提供商与统计范围，压力证据有披露及获得时间。后补证据可进入当前复盘，历史信号按当时时点过滤。因子词典包含 95 个 YZ 规则及 32 个扩展代号，映射有独立版本。新建模型会话加载所需释义，续用会话传代号及条件序号。信号与复盘在本机规则引擎执行，可选本机模型沿用原有人工审批门禁。

研究参数中可设置北京时间的收盘通知时刻。主实例在交易日后台生成站内通知，浏览器的系统通知需要用户在该设备授权并具备 HTTPS 和浏览器推送服务连通性。桌面和手机从同源页面查看正文。研究采集、回测及模拟推演均无券商交易通路。

同一 V6 实例的编辑者设备共享私人研究档案，查看角色和未登录用户无权读取。主实例接受写入，副本对编辑者开放读取。默认档案位于 `V6_BO/data/shortline-research/research.json`，Linux 直接启动时可用 `V6_SHORTLINE_DIR` 指定私有目录。Windows/WSL 安装器使用安装目录下的 `app/data/shortline-research/`。单独挂载时将该目录纳入冷备与恢复预演，保留所有者、目录 0700 和文件 0600 权限。升级或回滚前停止写入，恢复后先核对版本与摘要再开放编辑。

交易日北京时间 15:15 起，运行中的主实例使用现有收盘快照循环，按候选池和趋势池每分钟至多处理一只标的。系统使用原始行情日期，查重后保存校验、复盘和学习证据。对 V6 已结算模拟成交核对来源、开仓批次、时间和净成本后，按成交标识去重导入。已有人工执行账本完成对账后，V6 自动将匹配的成交、实际费用及冻结纪律并入研究档案；撤销、更正和重新对账会更新对应样本。原始账本继续保留。该流程无需浏览器保持打开。休市、缺数和副本角色在相应门禁处停止。

后台会保留真实时间戳与来源。多日市场数据允许用本次收到的历史观测生成当前复盘，回测仍按每个信号时可见的版本计算。沪深、单个交易所、整个市场及题材样本的统计口径独立展示。公共市场快照保存在 `V6_BO/data/market-recovery-public.json`，仅含行情和供数状态。把该文件与研究私有目录一同纳入备份，可在重启后继续展示最后核实的数据。

**已有 Windows/WSL 节点**使用现有更新器安装通过 CI 的完整版本。首次安装和回滚沿用一键包说明。停旧写者并冷备整个私有运行目录，保留旧包及源码 SHA；备份包含配置、鉴权、持仓、研究记录及数据目录。[Windows/WSL 部署](ZERO_COST_HOST_DEPLOYMENT.md) · [更新与回滚](SAFE_AUTO_UPDATE_OPERATIONS.md)

**已有 Linux 云主机**可使用 Linux Node.js 22.6+、Python 3、`flock`，将同一个完整版本部署到已有 V6 服务。新的隔离目录可从仓库根目录启动：

```bash
npm --prefix V6_BO ci --omit=dev --no-audit --no-fund
HOST=127.0.0.1 PORT=8787 npm start
```

同源反向代理对外提供 HTTPS，根路径、`/m`、`/nova/` 和 `/api/` 均指向这一个后台。使用持久磁盘和专用服务账户运行，登录时沿用 V6 设备授权。独立前端静态托管及旧版 8899 实例不能代替同源研究 API。目标机实际网络连通性、设备登录和数据迁移需在目标环境验证。

登录后分别在电脑和手机进入同一档案。在隔离主实例用教学数据冻结一份计划并保存执行，刷新另一台设备，确认计划、纪律事实和解释可重读。再以查看角色验证私有档案被拒绝，在副本验证写入被拒绝。使用缺失行情验证情绪返回“未判定”，用样例 CSV 检查信号日期与收益窗口后导出。参数版本仅在五道验证完成并获人工批准后变更。

## 历史文件和运行时数据

| 位置 | 用途 |
| --- | --- |
| `archive/`、`archive/*` 分支、`v6-archive-20261122` 标签 | 保存旧源码、压缩包、加密分卷、证据和恢复映射。只在审计和对应版本的恢复时使用。 |
| `V6_BO/public/index.html`、`V6_BO/public/mobile.html` 及相关旧页面 | 兼容入口、历史对照和回归。打包器仍保留这些文件，正常访问使用 `public/nova/`。 |
| `V6_BO/integration/` 内的历史报告、根目录 `docs/archive-intake/`、测试与测试结果 | 用于核对旧包、维护和验收。执行模板与脚本按各自目录说明使用。 |
| 已部署实例的 `config.json`、`access.json`、`holdings.json`、`paper.json`、`pushlog.json`、私有 `data/` 和 `durable/` | 属于实际运行数据，留在私有实例和受控备份。仓库内的参考配置使用 `*.example` 文件。 |

## 最新一次改动和发布状态

| 时间与版本 | 本轮变更和验证 | 部署及回滚状态 |
| --- | --- | --- |
| 2026-11-23 · 首页三段布局 `home-20261123-2` | 两端复用原行情回执。盘中数据变化保留已选机会和展开项。完整交接及原始回执预览均在仓库内。[改动与验收 #346](https://github.com/solviq87-cpu/v6-stock-system/pull/346) | 目标节点部署后同时核对前端修订与 `appVer 20261123ab`。 |
| 2026-11-23 · 双端布局与指数回执 `20261123ab` | 手机与电脑能直接定位到当前标签。窄屏首页三大指数同排，风险提示通栏。板块资金的行情更新保留已展开的指数原始回执。[改动与验收 #345](https://github.com/solviq87-cpu/v6-stock-system/pull/345) | 目标节点按顶部交接步骤验收，上一版为 `20261123aa`。 |
| 2026-11-22 · 上线前优化与联动 `20261122av` | 空库初始化、同花顺导入、独立账户、题材梯队、信号防抖、收益分布、A/B 与成本压力、日志导出、审批与词典均由原生 V6 入口贯通。390px 和 1366px 已从临时真实服务走通载入演示、导出 ZIP、切换账户和重置保护。 | 部署完整后台与双端页面。上一版源码为 `a73dc57514b18972887165a7e9aa831b3997b177`。目标主机运行版本、设备推送到达与真实样本绩效须分别现场核实。 |
| 2026-11-22 · 多源盘面恢复 `20261122au` | 在已合入的四模块版本 `dev@f67d5c7` 上补充境内指数、量价、分时、宽度和三交易日情绪来源。主实例启动和定时轮询会自动运行，电脑和手机可查询同一盘面采集进度。[代码与验收 #338](https://github.com/solviq87-cpu/v6-stock-system/pull/338) | 发布需要完整 V6 前后端。原有研究档案兼容；生产部署后核对实际线路、交易日和源端覆盖。 |
| 2026-11-22 · 原生短线研究台集成 `20261122at` | 基于 `dev@1b06be5` 合入已有 K 线学习页，编辑者自动取得后台同步的行情。当前发布代码见 [#337](https://github.com/solviq87-cpu/v6-stock-system/pull/337)。现有绯曜导航、同源权限及私有研究档案覆盖四个模块。Windows 打包器纳入已提交的 `public/nova/` 和 `src/` 文件；静态审阅包内联研究样式和 CSV。 | 目标实例版本待部署核实。回退使用当前部署节点的上一完整版本及该次升级前的研究数据备份。 |
| 2026-11-22 · K线统一学习 `20261122as` | 复盘→历史学习聚合历史K线、人工样本、原战法/回测和学习进度；复用原权限及人工日志。21 项 K 线专项、9 项原生打包、Web 构建与 41 项测试及隔离启动通过。完整回归与三视口浏览器结果以本次 PR 的 CI 为准。 [合并记录](V6_BO/docs/KLINE_FACTOR_LEARNING_REVIEW_20261122.md) | 本次只合并源码，未切换线上后端、角色或静态发布者。历史CSV仍为浏览器当前会话研究数据，需导出；不自动修改生产权重。恢复可回退本次 PR 或使用上一完整部署目录与私有运行备份。 |
| 2026-11-22 · 短线研究台 `1.0.0` | 独立源码的 18 个文件与已交付的 ZIP 逐文件一致。专项测试 20 项，已验解压启动与纯静态运行。 [研究台源码](ashare-strategy-lab/) | 独立研究应用。交付包 `TianShu-Ashare-Strategy-Lab-1.0.0.zip` 的 SHA-256 为 `c372d9070a0c08c774fd48aabb837811cd0869d3b3c08a7ee130de8a00003f1b`。目标服务器验收待完成。回退此版本只需停止独立服务并使用上一部署目录。 |
| 2026-11-22 · 固定部署交接入口 | 电脑、手机管理者首页的状态栏固定部署交接链接。仓库首页置顶，智能助手接手命令首行提示。手机选股快捷入口压成两列，系统精选刷新后在结果旁更新读取时间。关闭个股研究面板后，焦点随结果刷新留在原股票。 [代码变更 #334](https://github.com/solviq87-cpu/v6-stock-system/pull/334) | 影响原生网页和仓库续接命令。正式 WorkBuddy 后端仍运行 `20261116ac`，应用内入口随下一次完整部署生效。恢复时按 Windows 更新器记录的上一版本回滚。 |
| 2026-11-22 · 已合并 `c7bc7b33` | 飞书明确拒收、未配私密通道或静默拦截时退回消息额度。通知设置及投递追踪提示当前副本停用自动外发。推送专项 63 项、本地全量 4,403 项及 GitHub 合并前检查通过。 [代码变更 #332](https://github.com/solviq87-cpu/v6-stock-system/pull/332) | Windows/WSL 包 `TianShuV6-Windows-OneClick-1a7d915.zip` 已构建，1,151 项文件校验通过。构建源码 `1a7d91501839579941e49991f306ebc7e7a9fa64` 与合并提交的文件树一致。本轮未切换线上后端或角色，回滚时使用更新器记录的前一版本及私有运行备份。 |
| 2026-11-22 · 线上只读核实 | 用户当前 WorkBuddy `20261116ac` 为副本，私密飞书已配置，流水有 11 月 20 日涨停复盘的副本拦截。历史后端公开接口显示 `20261110cr` 自报主实例。 | 历史主实例的候选与投递流水仍须经该实例授权核验。下次正式发布后在接收端核实真实送达，并将验收结果记回本表。 |

功能提交 `8e4c46c` 的本地后台全量 TAP 为 **4,459 项通过，0 失败、0 跳过**，含短线专项 56 项。运行环境为 Node 22.23.5，将原生 Python 与装有模型依赖的 Python 分离，并使用 PowerShell 7.4.13 运行启动器专项。另行通过旧独立版 20 项、Windows 包测试 13 项、完整工程包测试 5 项、Web 构建及 41 项测试、FAYO 静态构建 9 项。完整服务隔离启动、鉴权、双端入口和源文件校验通过。用户设备、生产账户、实际网络与正式外发仍待现场验收。

集成 `20261122at` 的首次完整联测取自 `6bcfbfc2720e795db0baf944fb25344815c9b803`。Node 22 全量 4,511 项通过。Linux 包在隔离环境验证了全部文件哈希、双端首页、识别模块资源与未授权访问锁定。后续人工执行账本联动与并发读取修复的最终构建、校验值和远端检查见 [PR #337](https://github.com/solviq87-cpu/v6-stock-system/pull/337)。

以下是首轮集成的验证记录，早于 `20261122at` 的源码合并。该轮运行包和完整源码归档来自 `8e4c46c7fb860c1720c58ba20b4c4921e7923df4`。本地逐文件核验结果如下。

| 交付包 | 文件范围与验证 | SHA-256 |
| --- | --- | --- |
| `FAYO-V6-Windows-WSL-8e4c46c.zip` | 4,940,056 字节，1,141 个运行文件。18 个短线专用文件与 Git 源逐字节一致，已验证清单和包内全部哈希。Linux 隔离安装从 ZIP 初始化、启动 Smoke、读取双端首页、研究 MJS 与 CSV、核对未授权锁定并停止，出站记录为零。 | `d7cbc786a859e370d9e5ea0b1edc5fc7385e93c8174999c7233d55253b0c2088` |
| `FAYO-V6-full-source-8e4c46c.zip` | 89,875,905 字节，3,541 个 Git 追踪文件，含完整 V6 工程、测试与独立版 1.0.0 原始档。已逐文件执行工程包 verify。 | `4161cd92607508d8fc88f5e5eebd6dc7c7ed874eb0c9de3d794c7487f06dc0a9` |

从该提交重建可在仓库根目录执行，输出目录选用尚无同名文件的位置。

```bash
release_sha=$(git rev-parse HEAD)
python3 V6_BO/scripts/build-windows-host-bundle.py --repo . --sha "$release_sha" --output /tmp/FAYO-V6-Windows-WSL.zip
python3 V6_BO/scripts/build-complete-engineering-bundle.py build --repo . --sha "$release_sha" --output /tmp/FAYO-V6-full-source.zip
python3 V6_BO/scripts/build-complete-engineering-bundle.py verify --repo . --sha "$release_sha" --output /tmp/FAYO-V6-full-source.zip
```

历史版本 Windows/WSL 包（来源 `1a7d915`）的 SHA-256 为 `fecf70084b63e3803a6382cb6a8c98aa64d5899ed38fd81d8cc91b5cedee0a29`。


## 每次改代码都更新本页

1. 在同一 PR 更新上面的最新记录，写清实际变更、影响哪个部署目标、涉及的文件目录、提交或 PR、已完成的验证以及能否部署。当前提交尚未生成时用 PR 或可解析的源码提交作定位。
2. 有新包就填写文件名、源 SHA 和 SHA-256。有目录换用途、旧入口退役或迁移步骤改变时，同步修改上面对应行。仅变更代码的批次也要注明线上当前状态。
3. 正式发布完成后记实际目标、运行版本、校验结果和回滚位置。保留重要上一版本记录，以便找回可运行的包和确认实际发布差异。凭据与私人数据只写在私有回执。


## 补充增强（一）独立阶段记录（2026-11-26，未部署）

只读资金及历史时点诊断阶段，基线 `b9b44474be7fd27732e37d868ed64dbfddd3e8e9`，工作分支 `feat/fayo-advanced-safety-20261126`。实际范围、测试限制及后续接线见 [阶段记录](docs/FAYO_ADVANCED_SAFETY_PHASE1_20261126.md)。不改变上方当前生产发布检查点；未通过完整回归及双端验收前不得部署。


2026-11-26 #356 阶段二：原风险中心可选只读账户退出/对账观察与有界 worker，六组集成合同及验证边界见 [阶段记录](docs/FAYO_ADVANCED_SAFETY_PHASE1_20261126.md)。保持现有生产检查点，最终统一版本由集成组核验；未部署。


2026-11-26 #356 阶段三：原同卷账户/事务写锁共用稳定 flock guard，真实多进程死亡恢复专项4/4通过；部署/回滚必须停所有旧新写者，不混跑或在运行时删除 .guard。参见 [阶段记录](docs/FAYO_ADVANCED_SAFETY_PHASE1_20261126.md)。未部署。

## 2026-11-26 智能研究进化补充（二）阶段一（未发布）

复用原短线研究页与私有研究接口，增量研究分析字段、相似案例覆盖与因果/预热诊断；无新增私有运行目录或交易权限。见 [阶段报告](docs/FAYO_INTELLIGENCE_EVOLUTION_20261126.md)。完整应用仍沿用原部署入口；完整回归、隔离HTTP、双端浏览器、生产验证未执行，禁止依据本阶段稿切换生产。

## 2026-11-26 · #357预热测试依赖补丁（无运行变化）

`fix/fayo-warmup-fixture-20261126` 以 `9a1132264a191091ea526cba698177f2b5d0c703` 为基线，只修原44项测试夹具和增加正确同种子反例，相关42项通过，详见 [验证与依赖](docs/FAYO_WARMUP_FIXTURE_20261126.md)。生产源码、应用版本、缓存和持久数据格式未变，无需单独部署；没有执行生产切换。补丁供#357原组审查，原第一组保留最终合并入口。回退本补丁不涉及账本或任何业务数据恢复。

## 2026-11-26 智能研究进化补充（二）· 19 项（未发布）

[PR #357](https://github.com/solviq87-cpu/v6-stock-system/pull/357) 在 `dev@b9b44474be7fd27732e37d868ed64dbfddd3e8e9` 上补齐本组 19 项，入口为原电脑/手机研究工作区 `#/lab/evolution`，私有同源接口 `/api/research/evolution`。完整应用继续使用上方原部署入口；该改动同时包含后端、worker 和页面，集成后须使用同一精确 SHA 的完整程序。原账户、行情、风控、人工批准和唯一发布者不变。[实现与边界](docs/FAYO_INTELLIGENCE_EVOLUTION_20261126.md) · [测试与双端证据](docs/validation/fayo-evolution-20261126/README.md)

未新增私有运行根目录：分组/模板/布局、候选关联与诊断保存到原 `V6_RESEARCH_WORKSPACE_DIR` 哈希链，使用原 CAS、容量与锁内撤权检查。原人工执行记录只按历史时点读取。已有 factor agent 配置可由 `V6_FACTOR_AGENT_CONFIG_FILE` 指向其原私有绝对路径作只读试验审计；缺少配置/成熟收益矩阵时保持不可评估。

本分组保持主应用版本 `20261125ad`，资源修订为 `20261125ad-evolution1`、SW 后缀 `evolution-1`；最终版本、所有 66 项集成和生产验收由第一组统一处理。没有执行生产冷备、切换、真实交易或消息外发。回切旧程序前须保全新增研究事件链并验证旧 reader 对新类型的兼容；不得删除新事件重写 hash chain，也不得用旧账本覆盖新流水。

- 集成候选继续保留原首页三分区和独立风险摘要，研究提交早期/锁内/最终发布授权及原线程准入均不放宽；明确繁忙时执行清单保持未知并有界后台重试。本轮没有发布或生产验收。

- 七维32项评价及有限错误注入原代码、证据和两级只读命令已纳入 #368 隔离候选；真实评价输入尚须从原运行/研究/安全回执独立核验，不能据此授权交易或发布。见 [七维质量补充](docs/FAYO_PRODUCT_QUALITY_SUPPLEMENT_20261126.md)。

- 原48追踪候选只观察内存阶段及原研究/原账户调用，不新增账户、通知或生产发布入口；仅实际执行的跨度计入，缺失保持未知。未完成全链验收。

- 原67—78深度研究与运行验收接入隔离候选；沿用原研究私有档案、原权限、原账户及打包入口。验证worker使用54共享预算，失败与缺档不计有效天数但保留固定窗口。不得把读取成功当外部对账或实际通过。见 [原交接](docs/FAYO_DEEP_RESEARCH_20261126.md) 和 [当前WIP](docs/FAYO_INTEGRATION_WIP_20261126.md)。


- 2026-11-26 统一接续 #368：纳入 #353 最新实际封存时间门禁及原测试（原组07/08/09/10/12/13/21/24/25/26/28），基线 `ffd80165d28a5ae3716f62dca6c913d2e6111531` 已核对33项检查成功，新组合待CI；缺继承工作区、无法直接 clone，未本地全量、未合入dev、未部署。见 [现有WIP](docs/FAYO_INTEGRATION_WIP_20261126.md)。


- 2026-11-26 #368 接续原27及11新闻证据边界：从精确SHA的Windows CI运行包恢复隔离运行源码，移植#358最新新闻证据权威、失效/撤稿、持仓和自动跟随门禁；原账户、原quoteAt 15秒门禁、通知发送者不变。实际定向7/7通过，原0929夹具18断言通过；新增组合CI、全量与真实验收待核，未合入dev、未部署。详见现有WIP最新记录。


- 2026-11-26 #368 继续集成原11/15/16/17/19/27：#358最终head的剩余业务、双端及测试增量按精确blob/共享接线纳入；源PR历史验证与本组合CI分别记录，尚待组合全量、真实数据及跨组合同。隔离版本继续使用统一候选元数据，不将单组版本当发布版；不合入dev、不部署。


- 2026-11-26 #368 接续 #357 最新冻结源码：演化市场证据、模型因果/运行证据、阶段回放、统计与只读诊断安全、前后端原测试已接入；保留#360更严格预热反例与#356/#358/#363授权及共享预算。组合精确SHA的CI、全量、双端及真实验收仍待，不合并dev、不部署。

- 2026-11-26 #368 接续 #359 原账户/风控身份边界（原01/02/03/04/05/14/30与#356账户对账接口）：同一六位股票代码的数字/字符串身份共享集中度、冻结卖单、参与率、公司行为门禁，原账本对账、预演、计划观察同步；保留原订单/成交类型、事件哈希、权限、15秒及最终落盘前复验。隔离专项先红5/5后绿5/5，四文件语法通过；原#359八项测试原样纳入待CI；不是完整验收或生产发布。见现有WIP。

- 2026-11-26 #368 接续原03/04/14：按#359冻结源码补原账户权益冻结数量、冲突持仓估值、历史回撤时效及压力报告原quoteAt边界。隔离专项4项先全失败后全通过，与原账户同股/预演/冻结边界组合17/17通过；原组两份完整专项保留待新SHA CI。原账本、权限、15秒报价门禁及发布者不变；未合入dev、未部署。详见 [WIP](docs/FAYO_INTEGRATION_WIP_20261126.md)。


- 2026-11-26 全面进化续接原68/70/72：隔离复现异股价格反应、撤回盘口、模拟题材成员，修后3/3专项通过，保留原策略、权限、交易门禁与唯一发布机制。精确CI、完整回归、实际部署及真实运行尚待核验；见 [集成记录](docs/FAYO_INTEGRATION_WIP_20261126.md)。


## 全面进化方案 · 第十条健康回执完整性（原06/22/49）

仅增强现有运行就绪度只读输出：拒绝来源明确冲突、错误成功时点及尚未完成的两账户观察冒充正常。现有接口、版本与权限不变，无新增生产依赖。见 [隔离验证记录](docs/validation/fayo-health-receipt-integrity-20261126/README.md)。组合CI、双端、实际部署与持续运行待核验；不修改发布器及任何自动任务。


### 2026-11-26 · 78/22、风险通知回归增量
- 以并行更新 `2efe135cca3331b3141724fb5e5c4dc96963a17f` 为父，保留原交易日检查、冲突口径、失败分母及 latestLive。补充采样写入及历史报告双向资格门禁：非live混入不进入真实窗口；冲突、非法标识、截断与超预期分母仅保留失败尝试，不占有效时段；不改写历史哈希链。原01—05风险通知测试新增同一时点禁止解除断言，并推进真实证据时间及冷却时间后验证排队和再次失效，不放宽生产门禁。
- 本地基线为经完整3963文件及Git tree验证的 `4c2bdc6d8b763700cf7c0c09243784413349f81b`；先前 `11c12e6b606f7c5eb19d05ccb80d29724d0a5b11` 的三处代码/测试与已提交blob一致。首轮完整回归基于该业务源码：5791项、5788通过、2失败、1跳过（实际PowerShell环境），日志SHA256 `217856f01b603deb07bf155fa1f10ed29ea41f45250eed6961fcf57366442a60`。两失败为上述通知测试，修订后通知专项20/20。随后同步父提交新增的三处源码/测试blob并逐一校验（server `13d35b7e65d45b44d1a9b63f05afd4c0ff898bac`、runtime `3a7af533f45d06390b4d546bf78bbc36f35d8e00`、tests `722dab79404d0df36fa12de2cbfa22ed83973a34`），应用本批补丁。`TZ=Asia/Shanghai node --test tests/runtime-acceptance.test.js tests/deep-research-http.test.js tests/product-quality-evaluation.test.js tests/risk-workbench-runtime-notifications.test.js` 实测67/67、0失败0跳过，日志SHA256 `096b69c21fba918ec4200fb1d163d34783cb6292eb06e08599b83587694477dc`，diff检查通过。精确新组合全量及真实浏览器仍待验收；不把局部通过作为78项完成。
- 待办保留：30指标完整真实证据、真实数据与终端/账户/通知、5/20/60交易日、最终dev验收；无生产外发、实盘、开发锁或新增发布/自动任务。

### 2026-11-26｜原06/29等运行健康回执闭环（候选，未最终验收）
- 风险双账户检查以当轮开始时间、尝试序号、两个账户均完成和权限仍有效的完成回执为准；在途、权限失效、历史回执或时钟倒退均不能认证本轮正常。状态返回复制账户检查与错误记录。
- 冻结计划观察仅接受真实存储返回的 added/duplicate/alerts 完整回执，并验证当轮角色、交易日、会话、序号及完成时刻；失效后不重用上轮成功、不派发失去依据的提醒。历史财报采集和原反馈送验须匹配本轮尝试/结果，不把送验当成审批。原账户与执行门禁不变。
- 本地完整核验源码基准 4c2bdc6d8b763700cf7c0c09243784413349f81b；远端父提交 19ac3a5bbe813cf1c7ba717633966e6fc1bcaa60 的六个目标原 blob 与该基准逐个一致，新六个 blob 与本地实测字节逐个一致。三组专项修复前 23/26，修复后 26/26（0 失败、0 跳过）。扩大相关七组共 84 项，82 通过、2 失败，分别为 queued non-plan price clearances 和 queued rule breaches and clearances；以原始 risk-workbench-runtime.js 单独重跑两例仍 0/2，属已复现基线问题，未宣称修复，不放宽测试。专项日志 SHA256：修前 764d68be3e3e3a82b1cd64f6cab97aa99e0818076f7569793c5b5e0f84468256，修后 21a4386d8abc28d0075fde2d554349e500e569d9dcd2ec0c4f5c998429c98b1d。完整最新组合 CI、实际通知、部署、连续交易日验收仍待证据，不合并 dev，不新增任务或自定义开发锁。


### 2026-11-26 · 01—78原PR保全与样式回归补缺
- 以 `cc34632da912d4f284860e3a694033f79c1fb374` 为固定比较对象，逐个核对13个其他开放PR相对dev的源码树：除 #359/#366 的同一份样式测试未移植外，未发现其余业务/测试文件仍完全等于原dev或新增文件缺失；共享文件有差异不等于全部语义已验收。#364 已合入 #361 的 `535c09ed`，无需重复合并。保持原三栏和独立统一风险摘要，补充权威风险ID、三级状态、未知输入与跨列显示的静态断言，原断言全部保留；不强制恢复冲突的旧布局。#356/#359/#366 共11份原历史交接和验证资料按原blob补入，不冒充新版本测试。
- 本地固定CSS和浏览器脚本（与上述候选及父 `6f30d601fbe79bcd445d8523575f0c0553533832` 一致）上新增样式测试5/5通过，SHA256 `bb3bbce2b49f454abbd43ab25c7ba317d3b3c485b92478ec763f6dacf89b830d`。原关键变异脚本在恢复候选的源码副本实测4/4捕获（源码未变），日志SHA256 `3d88b3d1fcad8c34b654abc270ba053e5ccf9c2fdcf4e8799ffe3e35976af6d7`，仅限预定义变异。借用环境既有Playwright驱动启动真实Chromium 144.0.7559.96，原脚本访问回环HTTP遇 `ERR_BLOCKED_BY_ADMINISTRATOR`，停止余下本地浏览器，不绕过环境限制；CI双端仍须对应最终SHA验收。当前是 `#368` 集成候选，后续并行48/29/06更新全部保留，不声称它们已由之前的本地全量覆盖。


### 2026-11-26 · 完整回归复测回执（固定源码候选 cc34632d）
- 完整恢复基线 `4c2bdc6d8b763700cf7c0c09243784413349f81b`，经3963文件、Git tree与提交校验；本地后续7处运行/测试文件与 `cc34632da912d4f284860e3a694033f79c1fb374` 对应blob一致。先前首轮5791项的两项通知失败已闭环；修订后 `TZ=Asia/Shanghai npm run check` exit0，检查日志SHA256 `e3b4f00cd4e67f251091b44d85138adda6736c84aec5f1625c730dcff45e27bf`。
- 在该恢复源码副本实际执行 `TZ=Asia/Shanghai V6_NATIVE_PYTHON=/usr/bin/python3 V6_MODEL_PYTHON=/opt/pyvenv/bin/python3 V6_TEST_CONCURRENCY=6 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 npm test`：5795项，5794通过、0失败、1跳过、0取消、exit0，178.561s，TAP日志SHA256 `155ddb739fccd4543a2e83fcf21b01103506da7e977c38f92a6a2e221e019639`；唯一跳过为实际PowerShell wrapper环境依赖。该回执为固定候选业务源码/测试回归，不冒充部署或后续并行提交已覆盖。`19ac3a5b`、`6f30d601` 的通知与健康新增代码及 `7d3698be` 样式/历史证据补缺需由其对应精确版本CI复核；本地样式新增测试另5/5。原本地浏览器回环访问被环境管理限制，须核对原GitHub双端检查。
- 原78项六轴证据仍独立；完整新组合、真实行情授权与真实运行、30指标权威证据及5/20/60交易日未完，不填写虚假完成比例。未将草稿合入dev，未部署、未外发、未恢复开发锁或新增自动任务。


## 2026-11-26 接续：原18/22/23官方背景档案与历史证据
- 原18/22/23：ECB、SEC EDGAR、World Bank沿用原市场证据journal及raw blob，增加fayo-event-data-v1记录类型；原响应字节哈希、请求/接收/入档时点、首次本地已知、修订版本及历史as-of读取，缺真实发布时间保持null，拒绝未来时点、冲突、损坏哈希和公开目录。保持原接口默认不归档、不增加调度器；三个原手动采集命令可追加私有档案根参数。原market-data-sync.js支持只读 --background-as-of <private-archive-root> <provider> <scope-json> <ISO时点>。
- 本地从4c2bdc6d已验证3963文件完整基线恢复，14个变化业务源码按f2e1e448的Git blob逐个覆盖核验；新增专项5/5、基线相关回归32/32、8个改动业务文件node --check通过。专项模拟供应商响应，未执行真实供应商采集；没有宣称历史外部可用性、真实行情授权或完整78项验收。新版本全量CI及真实观察仍待验证。回退：仅回退本次源码增量，保留已有私有原始档案及hash链，不删除数据，不改dev、不部署、不新增自动任务或开发锁。


## 2026-11-26 接续：原48运行链路和原18响应兼容
- 原48：在原tick、rebuildPool、历史采集、因子与策略调用、候选池发布、原推荐闸门、快报合并加入真实执行span；合并只关联实际入选信号及正文段的来源，拒绝伪造/空span链接，不继承无关定时器。仍复用原账户执行及通知队列，未改变15秒门禁、候选策略阈值或推送语义。原系统运行就绪度增加仅编辑权限可读的26类阶段摘要、失败/拦截/未知/跳过计数与有实际计时样本的P50/P95，不公开trace/账户/原文，不认证端到端或接收端送达。跨worker链及真实接收回执仍待验证。
- 原18：SEC纯text响应保留明确decoded-body-text字节基准，并验证SEC及World Bank回退路径。原档案不冒充交易行情。
- 本地104项组合测试全部通过（含背景档案6项、实际tick/rebuildPool失败及快报关联/摘要5项和原93项相关回归，部分原测试来自已验证4c2bdc6d基线；14个f2e1e448变化业务源码逐blob核验）；5个本轮修改业务文件语法检查通过。保留原精选池跟单静态断言对等验证，未删除测试。此前f2e1e448的七个既有工作流已完成成功；本次精确SHA全量CI与双端浏览器结果须独立检查。回退仅回退本次源码差异，不清除原私有档案/账户/证据；不部署、不新增自动任务、不改变开发锁。


### 2026-11-26 续接：原任务48研究与因子工作线程回执
- 原 research-workspace-job、public-factor-job 接入真实派发及执行回执；继承仅内部签发的活动上下文，单次最多64个跨度，校验父子关联、类型、重复、断链及环路，丢弃错误回执；不向业务参数、响应或私有档案传输新增内部信封。既有授权检查、读合并、线程预算、超时及实际退出后释放不变。
- 编辑权限的系统运行就绪度面板现覆盖30类已观察阶段；工作线程缺回执仍是未知，未覆盖线程、跨主机、真实接收端送达和端到端耗时不能据此认证。
- 本地132项相关回归全部通过，6项新跨线程测试；实际工作线程、权限撤销、缺回执、重复及伪造/断链/超量、原研究与因子、预算、HTTP回归。以已校验3963文件原基线加最新业务改动执行，部分继承测试为原基线；精确远端全量CI待核。6个业务文件 node --check 通过。仅提交集成分支，无dev合并、生产发布或真实运行验收。


### 2026-11-26 续接：远端监控回归装载修复
- fd568b34 的双路全量 verify 报告9个 monitor-capacity 测试失败，错误是旧截取测试未闭合新增 trace.async 回调（missing ) after argument list）。修正测试装载的闭合及策略跨度清理；原生产巡检代码、220只预算、持仓优先、资金缺口、失败传播及全部原断言不变。
- 本地重跑原 monitor-capacity + 两组真实链路/跨线程测试24/24通过；修复后的精确远端全量仍待核。保留此前失败回执供追溯，未跳过检查、未删除测试、未发布生产。


### 2026-11-26 接续：原22/23/78持仓监控覆盖与真实质量证据
- 原监控请求容量220及持仓优先不变。重复冲突、明确来源冲突不得计有效持仓报价；内部签发的真实监控回执只对原持仓集合有效，按采样时原始报价重新计算15秒年龄，过期、换仓、未来或未完成回执不使用。完整持仓分母包含容量延后项，真实采集失败为零有效覆盖，未取到回执保留未知；不增加行情请求或交易权限。
- 现有runtime-acceptance私有分钟记录接入该原监控回执，日报区分有据样本和缺失分钟。原quality:audit显式计划可在runtimeSchedule登记heldPopulation={sha256,count}，sha256为排序去重六位代码数组JSON的SHA256；只计算该冻结持仓集合的有效股票×分钟覆盖，失败/缺失/变更不剔除分母，未登记不声称该指标可评价。不是全市场覆盖、独立来源授权或实盘效果证明。
- 基线 b3bf86e408864b5484a0dcd7b5ad2c2956530ea3 五个改动文件的本地原始blob与远端一致；语法检查3项通过；Node v22.16.0 实际命令 TZ=Asia/Shanghai node --test --test-concurrency=3 tests/monitor-capacity.test.js tests/runtime-quality-evidence.test.js tests/runtime-acceptance.test.js tests/runtime-acceptance-calendar-continuity.test.js tests/deep-research-http.test.js tests/product-quality-evaluation.test.js，75/75通过，0失败0跳过，含5项新增回归，TAP SHA256 ead524f550d2779ee67a5ceaa8a248e9dca0f1f65635e2714ed6b741d80e308b。完整工作树为恢复基线及已核验目标文件，未声称完整最新树的本地全量通过；新精确SHA由既有CI验证。保留原私有数据和回滚证据，不部署、不合入dev，不创建自动化任务或开发锁。


### 2026-11-26 接续：双端原运行观察结果
- 复用现有深度研究“版本与运行”及既有只读接口，不增加端点、后台任务或发布入口。共同界面显示原持仓巡检逐日取得/缺失分钟、已取得股票×分钟覆盖、原双账户本地一致/未成功/未知、日历范围与变更；范围不完整不得显示成已核实的完整交易日。原78项状态和完整证据导出保留。最近60日界面有界，缺失或计数矛盾保持未知，不宣称全市场或外部券商认证。
- 本地三个显示测试3/3通过，两个改动模块语法通过，npm run check通过；实际测试TAP SHA256 fbe160467daff4ef1fb750d2c5c5936997566adb1f2b186f7dd2c433d39fbc0b，工程静态检查SHA256 e3b4f00cd4e67f251091b44d85138adda6736c84aec5f1625c730dcff45e27bf。既有深度研究双端浏览器验收增加空态与范围检查，当前环境无playwright依赖未实跑新增浏览器断言，待新精确SHA远端CI；保持当前统一集成版本标识，最终统一发布时按既有机制同步更新。未部署/合并dev，不声称完整实机验收。


### 2026-11-26 接续：观察统计时点一致性
- 对超过15秒的采集尝试继续保留原日志、失败及尝试分钟，但逐日持仓覆盖及本地对账正面回执不得计为已验证；与冻结窗口质量评价口径一致。双端表头明确分母是已尝试分钟而非应覆盖的整个交易时段，正式窗口仍保留未尝试与缺失缺口。新增超时回归并增强界面断言。
- 本地相关四套测试38/38通过、0失败0跳过；含重复执行的既有测试，不作为原78任务完成率。未合入dev或部署，精确SHA远端检查仍待核对。

### 2026-11-26 — 原18/22/23项：官方背景档案接入原研究工作台
- 接续原集成分支 86d2d253dbda；沿用原档案、原 /api/research/deep 与原电脑/手机“事件与预期”页面，新增只读官方背景档案展示。ECB、SEC、世界银行的本地已知时点、版本、缺失值、来源哈希与损坏状态可追溯；不视为实时行情、交易信号或外部历史可知性证明。每次至多校验最近12个范围、24MiB原文，每范围展示最近5条；不认证全部历史原文。
- 操作员可选配置 V6_BACKGROUND_EVIDENCE_DIR 指向此前实际归档的私有背景数据根目录；未配置、未取得、损坏或超预算均明确显示未知或待校验。GET 不采集、不建档、不写交易；保留原编辑权限、撤权复核、请求参数限制和工作线程边界。无需新增定时任务或发布入口。
- 实测：基于已恢复工程，相关目标文件原 blob 与上述集成分支一致；12个相关测试文件共96项全部通过（0失败、0跳过），包括真实研究HTTP/工作线程、历史截点、损坏回执、权限撤销及界面零值/未知。日志SHA-256: 3e0bfdc46f3d5a5c6204ebe37257cd1a872f3906150812c4d5f9546063fe5e1b。变更的9个业务/测试文件 blob 与本地实测字节一致。另补原双端浏览器检查及无写入/无横向溢出断言，语法已检查；本地缺少Playwright，浏览器实跑及全量精确HEAD CI待验证。供应商响应为测试夹具，未进行真实供应商联网采集、生产部署或现场验收。原78项仍需按任务逐项关闭。


### 2026-11-26 接续：原78/22 运行采样失败门禁
- 当前统一候选父提交 `86d2d253dbda4c7b726e481afe7f48e5ce7f9036`；从该提交的 Windows CI artifact 15087502506 恢复隔离运行源码，内层 ZIP SHA256 `8d5a5f0cd09e6039dc8e3f19f5df39c4d4d4c98946f08ca695fa833b5af96fa1`，CRC、SHA256SUMS、sourceSha 及原采样模块 blob 均核验。混合有效报价与未来原时点、非法接收时间或非法价格的批次不能取得有效盘中时段，但保留实际失败采样与冻结统计分母；历史已有异常的 live 标记读取时重新校验，不改原哈希链。超过15秒的采样在日级与阶段验收中明确阻断，即使其他采样覆盖全部时段。无账户写入、交易、调度或发布机制改动。
- Node v22.16.0，`TZ=Asia/Shanghai node --test tests/runtime-acceptance-quality-boundaries.test.js` 实际修复前 0/3（3失败），修复后 3/3（0失败0跳过）；修前及修后 TAP SHA256 分别为 `80dd15cc2d65a6e6ddb988eaf08b7df64a1288473879ee46265ca85fc0753183`、`ded461f558197b2ed1fc4905ce2d8e00d4349822d77572f4be772c519c49ab0b`；两文件语法检查通过。恢复仓库目录结构并复用未变更的 .github 配置后 npm run check 通过。修后源码与测试的预期 Git blob 为 `0838d55d5a1e1d3f8b5316d74c7dc55638649c13`、`af78eca6fdc9e1056c826ccd515fd76a8cb403eb`。此运行包没有完整测试集；精确新提交的远端全量、双端和真实交易日验收仍待。未合并 dev、未部署。


### 2026-11-26 接续：运行质量历史截点门禁（原22/78）
- 接续 `564d3946b50c19c842bb69910a3e955aeaeec3c0`，复用原运行观察档案，记录本地回执准备时点 evidenceReadyAt；无外部时钟、实际持久化时点或真实外部可知性认证。历史评价不计入截止时点后才准备的成功或失败回执。旧正常记录只采用原15秒采集上界，旧超时/无可靠时钟回执仅允许当前本地读确认存在，历史截点保留未知；原文件不重写。无新增账户、锁、自动任务或发布入口。
- 在已校验的原86d2d253运行包上使用与父提交相同的目标源码和测试 blob 实际复现：原3项通过、新3项失败；修后 `TZ=Asia/Shanghai node --test tests/runtime-acceptance-quality-boundaries.test.js` 6/6通过，0失败0跳过，npm run check 与两文件语法通过。TAP SHA256 修前 `530ffc49b37336ba33f55a8a9799e9ffa43f90a6e1498f333358a7ef13a57e19`，修后 `d87db3a742c0bdc4a1a8935b2927bf3733074a29042b05c399a65c4374bb0043`。实测源码/测试 blob `cbaae2cf1dfe546973b6529efb6dba3be57fbb40` / `f42dc4fc3ac3ebcd18486b12ed9b4d23cea5d17c`；隔离运行包未包含完整新提交测试与其他新增工作台源码，不能据此称组合全量通过。精确新提交CI、双端、真实运行及dev集成仍待。


### 2026-11-26 接续：原04/22/49/60 条件计划与冻结触发门禁
- 父 `112e0449f303b4727caa6b9e6630e2fe4f7dcc91` 的 Windows CI artifact 15088545504（内层ZIP SHA256 `66042c3a58f4a499469497f7faf8fb6a637087687fa35f4a895c9cc96d602799`），校验1343条SHA256、sourceSha和原业务blob；从已验证完整旧源树恢复四个原测试且逐一核对同父blob。条件计划复用原paper-plan-observer完整报价及原始字段谱系校验；拒绝只读/模拟、冲突、未收到、缺完整来源、冻结前与非连续竞价报价。持久触发后、原执行前复核原授权、时钟、到期和同一报价身份；变化时等待下次完整核验。使用实际回读时点对账，避免原持久成交晚于巡检开始几毫秒而误报冲突。原账户唯一写入、原回执恢复、T+1、幂等、通知及已有锁不变；不新增自动化、发布入口或交易权限。
- 实测 Node v22.16.0。原测试夹具补充原字段谱系及子进程相同完整报价；新增4个反例，修前17项12通过/5失败；修后 `TZ=Asia/Shanghai node --test tests/paper-conditional-orders.test.js tests/paper-plan-observer.test.js tests/paper-execution-reports.test.js tests/paper-decision-plan.test.js` 50/50通过、0失败0跳过，2文件语法通过。修前TAP SHA256 `3164d70a8b6aa986d11ea0a8ef8edf87b6294f269ee5779ef06beca342d42242`，修后 `1781b339bfe66c360e350641e9b097f943ff2ef436588a971fab5eaa79e75fd6`，实际源码/测试blob `1a9e140e3bc7262333f1c14d8fd76dac77ae2eb6`/`2ab07dd2fd1cbe026f7cf011bf69036094050546`。本轮仅隔离专项；当前全量CI、双端及真实运行验收待，不称78项全部完成，未合并dev或部署。


### 2026-11-26 原42/03/22/53/38/39项：实际权益档案接入原高级组合诊断
- 以 `a40fda3da5694ed05894e3c3790d280adb1524b9` 为父，复用已有风险工作台的私有权益journal、原账户只读worker及原双端高级风险页面；按原账户阶段和现有现金/成交/公司行为连续性门禁，以最多120条既有采样和当前同账本估值计算最近连续观察区间的权益变动、比例、观察点回撤及起止回执。缺数、间断、错账户/阶段或估值不一致保持未知；不把局部区间当完整收益期，不假定原未提供的外部入出金为零。原完整TWR/MWR、基准及风险调整收益仍需真实边界，不新增采样器、账户、任务、锁或发布机制。worker有界投影同时保留四种报价冲突标记，不再丢弃限制证据。
- Node v22.16.0，在此前已校验112e0449运行载荷上叠加与父一致的已核验目标源码及原测试；新增实际worker及权益门禁3项修前0/3、修后3/3，最终含原账户权益、组合计算、worker和隔离真实HTTP等七文件共53/53通过、0失败0跳过。修前TAP SHA256 `d6616c6730ba5b76694bd8b95efd0cef78abf5bae19c410567db37a54f4b1edc`，最终组合 `a22d3358ec0d08969b244b158264bf7767c5273ac0638074d701e2ea078a2d8f`；四文件语法检查通过，实测blob为 `08e1e819415669c0475291d9ab55ed41ad745a17`、`a3c1504e7d40260ff8d8a0d679927e0b2187b795`、`02a00568ad61453ce4391d63fb70ebe35061ea06`、`0f731d540ad4890f1bcd3f1939a1cca07f5734fa`。当前环境并非完整最新工作树；新精确提交的全量CI、浏览器及实际数据观察未认证，未合入dev、未部署。


### 2026-11-26 原04/05/22/49/60 全量CI失败回归接续
- 核对 `a40fda3d` 的 GitHub Actions [实际失败运行45757929804](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/45757929804) 的 verify job 139700864419：11个失败均位于 decision-evidence-server-contract（6）和 paper-conditional-http（5）。测试原报价日字段使用旧紧凑格式而实时源契约为ISO，或继续使用早于冻结计划的报价，不能通过已加强的原门禁。仅修改原隔离测试夹具：使用实际实时报价日字段口径，推进测试时钟后明确注入新报价；新增真实HTTP断言，未更新的冻结前报价保持pending且账本字节不变。原策略批次、仓位、费用、撤权、取消、T+1、幂等和通知断言全部保留，生产代码及权限不放宽。
- 在已校验的隔离运行载荷上核对父提交 server/条件单/共享报价及两个测试与原helper blob，Node v22.16.0 实测两文件17/17通过、0失败0跳过，语法通过。TAP SHA256 `f7cb9c2c1d834e013e86cbfa6e3f1e4e84599a1154853bfe9cbd05d6e7ec3934`，实测测试blob `6f41c9ad7c1664445749497fca2af48011e2dde1`、`cc4b0c9bf84f5de72f500132ae0b05c62c8f8133`。组合最新精确SHA的全量CI仍待，不等同全部78项验收。未合入dev、未部署，不新增自动化或开发锁。


## 2026-11-26 · 原77/78：统一合并后的逐提交验证容量修复

- PR #368 已于北京时间16:17:42合入 dev，合并SHA `1474cfff32269e0093d00748efd70040e6c922d3`，候选 `9c949f77878409c5f61e09c15e5a1716002d545a`。旧PR覆盖失败 `pr-head-or-base-changed` 已被同候选、正确目标的 [45780553309](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/45780553309) 成功检查替代，保留历史记录。
- 合并后 [45781953372](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/45781953372) 实际失败 `nonforward-or-over-32-commit-push`。GitHub compare 确认原dev至合并SHA为完整58个新增提交，behind=0，直接双亲分别为原dev和已核对的PR头。原PR允许64提交，旧逐push上限32未考虑合并提交。复用原工作流，仅直接双亲合并上限65（64+1）；普通push仍32，拒绝强推、非前进、错误父关系、缺页、重复或超限；选择及状态写入一致，逐SHA真实测试和原官方回执检查全部保留。无业务、账户、数据、发布owner、自动任务或开发锁变更。
- 本地恢复旧包的工作流和原测试与当前dev目标blob逐字相同；所依赖的四个其他workflow及发布owner配置也与当前dev一致。Node22.16.0，`node --test V6_BO/tests/commit-check-triggers.test.js` 修前6/9（新增容量反例3失败），修后9/9、0失败0跳过。实测workflow blob `635650db382a5a2aebd2b06dfc6afbb951a028a3`，测试blob `edb7e3858bff30f55470b5f5ee9237ef42a10eec`；TAP SHA256 修前 `269f872d5fe5ed4613f2ba648310faf5eb5f98a1d56df545db949823d0c4bb98`，修后 `7e579cc76dfea30f6025109e54ff1015e77b54af7e2887466a54617bfe5ffb0d`。当前环境直接Git DNS仍不通，仅核对目标文件与运行专项，未声称完整最新工程测试已执行。
- 从精确已合并SHA建立本修复分支，既有新分支push检查会对该SHA单独产生真实回执；不改写原失败workflow或主线历史。后续独立修复PR以最新head和dev验证，实际CI和部署另验；不以修复容量或局部测试替代78项完整验收。回退只反向本次工作流和测试/说明，不动业务数据。


## 2026-11-26 · 原50/66及第四补充4.8/4.9、UI/UX：首页机会栏目上下文与缺数提示

- 基线 dev `5cc1d97b6d391cbbaf2f7e3ce5b3cec212efd740`，原 #374 智能学习修复已合入；#375 正独立修改其他研究、行情和模板模块，本批不覆盖其文件。目标原 home-layout.js Git blob `6e6e3c37a008af1cd68ff0c155e4eb9f016394fc` 与已核验历史源码恢复包中的原字节相同。
- 原首页首次加载前点击、过时栏目记忆、观察者继承编辑者栏目、离开页面的迟到回调、不同路由的记忆串写及不同交易日精选被显示为0只已实际复现。复用原双端共享home-layout.js：记忆绑定原路由，选择按当前角色重新校验，取消挂载后不处理旧交互，等待首批数据时给出加载态，不同日/缺少结果范围明确待核验；有效同日结果与原自动时段排序、四类机会、卡片、已有后端接口和风控均保留。仅修前端展示与交互，不授予任何后端权限或改变策略。
- 本地 Node v22.16.0 实际执行 `node --test tests/fayo-home-selection.test.js`（真实目标模块源码，隔离DOM及市场依赖夹具）：修前0/6，修后6/6，0失败0跳过；两文件 `node --check` 通过。实测源码blob `4003a4c52faba40b6216a7cfdbd2262bc41f7a00`、测试blob `288725bfd89dff5c3d56ba92432be86c1e3a0102`；修前/后TAP SHA256 `60e2bdb438a8945abe4bf37140194e1c2bcfbb3338ce0aa5d3ba68e0cac4304e` / `502e57e19751386ebb07663551b64767c01a2266050d23e8f5c35476721f1e0a`。当前容器直接Git DNS仍失败，未取得完整最新工程，本地专项不替代真实浏览器、全量回归或真机验收。
- 不改原生产发布机制、权限、账本、行情15秒门禁、不新建开发锁或自动任务；当前为代码修复候选，精确新提交的远端CI及双端须独立验证。回退仅反向本批源码/测试/说明，保留用户数据和原交接记录；不执行部署或宣称原50/66整项通过。


## 2026-11-26 · 原78/66与UI/UX：六阶段交付状态与缺口筛选

- #375 精确候选 `4463c19f1cafc231602c19c480e9d486781f6d1b` 的33项已列检查全部成功，两套V6 CI均通过，原专项组交接见[原PR](https://github.com/solviq87-cpu/v6-stock-system/pull/375)。已由统一接管者合入 dev@f8aa7cab21174721e9e79622cb46d0746581a037。该次合并相对旧dev仅12个原修改文件，不覆盖#376的5个原文件。生产部署与78项完整独立验收仍未认证。
- 继续现有#376，不新建任务或发布入口。原深度研究“版本与运行”页复用原78项六轴台账，补充六阶段固定分母统计、明确部分具备/失败阻塞/待核、缺失/重复/无效编号处理及可交互筛选。正向状态必须匹配该轴并存在原证据引用；明确说明正向登记不代表完整验收。长期验收仅在原布尔值严格为true时显示通过。原证据明细、完整导出、权限、账户和发布机制保留，无新增API、业务账本、开发锁或自动任务。
- 本地从已验证的 `1474cfff` 原Windows CI归档 artifact 15097988701 恢复目标前端，内层SHA-256 `5aee2269e1f61634b0dab8e0a58b62640001f91e2fabe661a5e394e92eb83efe` 与附带校验一致、ZIP CRC通过；目标源码 `0198433ce86de7ab0c1de5fb69ca61d0e16d8dc9`、ui.js `486cd673ccdfcbeca92c9131592b458bc2470f8c` 和原测试 `109bbf7526f47e674db9e325b6ebd3c1425df63f` 与当前主线精确blob一致。未安装运行包或读取生产数据；直接Git下载仍DNS失败。
- Node v22.16.0实际执行 `node --test V6_BO/tests/runtime-acceptance-view.test.mjs`，修前5/10（新增5反例全失败），修后10/10、0失败0跳过；两文件 `node --check` 通过。实测源码及测试blob `67cf81d0368b47d7dc87af0a09148a4032c9558c` / `a3cfed1c86e9b1bbcc5581827e287675b6b05ef3`；修前/修后日志SHA256 `92b8eb0035cb45846d83faae7f1803ed5233da6dc719ad043a50765050dacf13` / `2f5a25cb6ba10e4f8d79852da946e2b7156647d619adb118cadec5823a1b5933`。这是隔离DOM测试，不是完整真实浏览器或生产证据。#376原首页修复及测试原blob保留；合并最新dev后须重新执行完整CI及双端浏览器，统一发布版本与缓存随最终发布处理。回退仅反向本次前端/测试与说明，保全原历史及账本。未发布生产。

 
## 2026-11-26 · 原06/18/20/22/23/29/51/78：122条来源实际使用审计（第一批）

- 用户新增明确要求：所有接口既要核查适配器、调用与业务接线，也要核查原始时点、合法授权、实际运行、下游消费和失败回退。不以登记数量、成功返回、单次探测或代码路径存在当作已实际使用。沿用原78项与原来源目录，不新增任务编号、开发锁、调度器或第二套数据源系统。
- 基线 dev f8aa7cab21174721e9e79622cb46d0746581a037、#376 f5521f7842f0a4c97f0d28b46b2620ef721d357c。对原122路线审查 JSON 和当前 registry 逐ID、适配器名称核对一致；原审查中的实现/入口/读取者路径均存在于当前 dev 递归树。18条命名适配器、2条通用授权网关、3条人工导入、99条候选，仅为声明/静态盘点。已读主链 em.js 的 fetchAllStocks、fetchBatchSnapshot、fetchKline、fetchSectorFlow/fetchGlobal、备用 six-photo-backups 与 server.js 原 tick/rebuildPool/ingestPx/运行观察、背景档案读接口。路径存在不等于精确适配器曾被调用，宏观/历史/公告/只读备用不能冒充可交易实时行情。
- 在原 data:sources:readiness CLI 补充每路线声明分类和实际运行样本状态，可选只读模式：npm run data:sources:readiness --silent -- --runtime-root /private/runtime-acceptance （可再附原私有单次行情健康快照）。复用原运行报告/哈希链读取器，仅取每日末次合格样本（最多10只股票）；同日混版本、隔离记录、未来/旧价/冲突、错误路径及损坏记录不产生正向证明。确切来源标签只证明局部原运行报价样本，不证明包装调用、完整覆盖、授权、策略/账户/通知实际消费。未出现的路线保持未知，不输出私有价格、代码、目录或未知来源标签，不创建运行日志。
- 已核对本地恢复的目标及核心依赖 blob 与精确父树。Node v22.16.0，来源原回归及新6项：31/31通过、0失败0跳过，TAP SHA256 29db4e462e3e8fa1b1ac2a24d783211ea2698ffba7c1cf03b0fb257729b55ffd。前两轮本地缺根package/原120 ID夹具的失败已补回原字节，未删除断言。
- Q一致性修复：复用原目录身份，拒绝缺失/未登记/错配身份、重复来源和重复上游、非布尔支持状态、无效或后于审核时点的核验；未知不计分，原门禁/权重不变。新增2项修前6/8、修后含原相关回归35/35通过，TAP SHA256 0212b5b3e2282c74668ac250a7fe55ac839bdc5404ee745addb6077278fcfef6 / 1766ab448081991d288ad1532a8381575144e68a84ccdc601cf54a87dc486c53。六个目标源码/测试语法检查通过。
- #376 前一精确head两套真实浏览器失败为原深度研究脚本在旧折叠位置读到0/78。修正定位到现有78项任务明细，保留78行、原首行、长观察、权限及不写账户等断言，新增四种筛选的真实浏览器操作断言。新脚本本地仅语法通过，必须由新精确head远端浏览器复验。保留原失败回执。
- 下一批按122条原目录逐路线核实实际接口/来源ID→采集/档案→质量→业务消费者→实际消费回执及适用性。优先行情、K线、资金、板块、新闻、财报、全球市场；能合规使用且有实际价值的路线接现有消费者，验证后才启用；不可用或欠授权路线记录阻塞，不冒充成功，不购买、不高频探测、不扩大执行权限、不清除历史。当前没有生产私有运行卷或真实网络回执，不能统计真实已用接口数量，全部下游使用验收仍未完成。未部署、未合并dev。


## 2026-11-28 固定期限研究候选与三批交付组织

父源dc713d0；原财务、费用、独立风险与账户模块未改。显式原回测五期限，默认不额外计算；原生8158、关联/禁网各32与原服务三宽通过，最终组合及当前CI另验。用户要求按F01—18（100）、F19—37（76）、F38—50（52）三批组织，历史/合同/大陆/效率贯穿，原责任不变；最终UI仍在完整集成后。只有F12.3/F32.2拟增加局部证据，其余缺口不作通过。生产账户/15秒门禁/审批/唯一发布机制不变，未合dev、未部署；回退不覆盖新账本。

- 三批清单筛选范围同步至实际列/行，覆盖新增主批次列、总览三批行和功能映射；仅表格可用性修正，不改39/189/0及任何业务代码。


## 2026-11-28 独立工程校验工具（候选）

原#574增加只读台账CLI和自动发现专项，不改业务/股票导入/账户/风控/报价/发布。11新行为、相关/禁网27、原生8169通过，精确提交/CI与组合另验。依赖既有Python标准库，不依赖GitHub或新库；仅结构可离线，精确版本绑定须本地Git；strict不签发业务批准。39/189/0保持。外发31PR只读依赖/文件快照保留，未替其开发或合并。回退仅本工具/专项/文档，不动账本和原历史。


## 第一组固定交接增量留档（#614，原记录与状态保留）

2026-11-28 G组第二批阶段验收：d13a7dab正式CI主8122/8122、Web构建对账通过；真实源码载荷内核断网主/副实例四组合通过，新增可选Streamlit Windows安全版本门禁2/2。专项81绿14黄1总管灰；全依赖与跨组最终组合仍待，未发布。详见 [G专项台账](docs/FAYO_G_ENGINEERING_20261128.md)。

2026-11-28 G组第二批续验：修复实际Web CI的dist不一致（新bundle精确CI blob e44f5f3e566e，代码提交d13a7dab），8个本地分发3576个带哈希记录一致、5个本地模型在内核禁网条件下重复推理一致；专项67绿28黄1总管灰。新CI待验，真实许可/SCA/SDK/现场与最终集成仍待，不合并不发布。详见 [G专项台账](docs/FAYO_G_ENGINEERING_20261128.md)。

2026-11-28 G组第二批续验：模型档案与配置修订缓存栅栏原生8108/8108（b9cb931d，12/12 CI jobs），浏览器历史股票池与行情质量镜像隔离4/4，复用#615精确测试价值整改；64绿31黄1灰（总管最终全量）。后续组合正式CI待完成，不合并不发布。详见 [G专项台账](docs/FAYO_G_ENGINEERING_20261128.md)。

2026-11-28 G组第一批34项专项工程验收：固定aeb552b0原CI主回归8102/8102、12/12 jobs、浏览器/逐提交/Windows均成功，真实源码载荷1334/1334校验，新增34绿（61绿34黄1灰）。#612/#613/#615共享冲突及第二批剩余编号已登记，真实现场与总管完整签收仍待，不合并不部署。详见 [G专项台账](docs/FAYO_G_ENGINEERING_20261128.md)。

2026-11-28 G组最后4个待处理项：复用原四策略研究健康入口生成独立复核证据，补第三方遥测静态门禁及云SDK敏感日志保护；三组隔离回归9/9，27绿68黄1灰（最终全量由总管负责），不等于全量签收。最新CI、实际SDK和真实策略证据待验。详见 [G专项台账](docs/FAYO_G_ENGINEERING_20261128.md)。

2026-11-28 G组集中开发收口：修复获批模型撤销后旧排序元数据，复用F统一候选原--offline-dir入口（原dev反例1/3、F精确隔离3/3），完成精确Git树及依赖/采集入口核对；原27项验收证据不变，64项局部、5项无充分证据。最新全量CI、真实运行及总管签收未完成，不合并不部署。详见 [G专项台账](docs/FAYO_G_ENGINEERING_20261128.md)。

2026-11-28 G组开发优先：原工程清点工具增加真实测试引用、同名实现候选及npm完整性摘要长度和弱摘要识别，保留许可/安装/运行边界；新增完整Git树CI证据入口。新候选待实际执行，不调整任务颜色。详见 [G专项记录](docs/FAYO_G_ENGINEERING_20261128.md)。

2026-11-28 G组开发优先：复用公共日期契约、三项证据读取CLI共用有界只读模块，修复学习异常日期/坏K线/非法开盘收益；保留#612页面资源门禁并合并托管模型审计规则。局部反例已实测，原96项完整开发及新SHA集中验收未结束。不合并、不部署。详见 [G组专项记录](docs/FAYO_G_ENGINEERING_20261128.md)。

2026-11-28 G组开发优先续批：复用公共A股日期与四位年上限，保留15秒交易/90秒研究界限；修复获批因子缓存已观察停用后复活、在途旧结果与异常时钟。精确源隔离组合13/13；最新全量集成待验。详见 [G专项记录](docs/FAYO_G_ENGINEERING_20261128.md)。不发布、不合并。

2026-11-28 G专项第六批：两套K线缓存适配器共享OHLCV、日期、缓存时效与日线证据验证，保留V2独有逐日字段及旧入口；修复920板块分类差异和异常时钟。精确隔离新测试2/5→5/5，日期+K线组合9/9；全仓CI待验，暂不转绿。详见 [G专项台账](docs/FAYO_G_ENGINEERING_20261128.md)。

2026-11-28 G专项第五批：复用原A股公共日期契约，拦截隐式时间转换及超范围时钟；日历、行情时效、日K完成度原门禁保持。三源blob精确隔离反例1/4→4/4，全仓及集成CI待验；开发优先，不增加绿色。详见 [G专项台账](docs/FAYO_G_ENGINEERING_20261128.md)。

2026-11-28 G专项第四批：优先开发收口，暂停逐项变绿，新增只读精确Git树工程清点工具及5项隔离测试（本地5/5）；不安装、不联网、不改生产业务。完整工程执行与后续整改、正式CI待继续，详见 [G专项台账](docs/FAYO_G_ENGINEERING_20261128.md)。

2026-11-28 G组工程专项第三批局部候选：前序87978256802d正式8038/8038、12项CI及双端/逐提交通过；新增托管模型静态依赖门禁及9项Git隔离测试（修前2/9，修后9/9），新SHA全量待CI。未合并、未发布；详见 [G专项核查与交接](docs/FAYO_G_ENGINEERING_20261128.md)。

## 第一组并行专项历史回执（#615，保留原时间与口径）

2026-11-28 G专项首轮收口（未发布）：修复原变异回执分类误判，隔离9/9；新增策略/因子镜像字节守卫，夹具恢复6/6、真实树对应blob一致。业务、UI、发布者和依赖锁不变。发现旧浏览器研究合同及可选云备份依赖，留总管协调实际运行和接线。新SHA CI、现场待验。详见[收口记录](docs/validation/fayo-g-engineering-20261128/CLOSEOUT1.md)。

2026-11-28 G专项第3批（未发布）：原交接证据工具只验证清单完整性，不自签生产；严格模式保持外部签收未完成（exit2）。核122源登记及21路线27路径，无供应商访问/新依赖或部署机制变更。隔离专项11/11，当前新SHA正式CI、现场及总管签收待验。[第三批和96项台账](docs/validation/fayo-g-engineering-20261128/BATCH3.md)。

2026-11-28 第一组G专项第2批：复用F统一候选云模型及网页资源审计，补强扫描完整性、Git根与依赖名称，原CI审计步骤前新增隔离测试。专项10/10（修前4/10）；当前未运行完整源码树及新SHA全量CI。所有生产配置、版本、发布者、账户、交易及UI保持，不新增依赖或外部API。详见[第二批证据](docs/validation/fayo-g-engineering-20261128/BATCH2.md)；回退仅对应代码与CI步骤，不覆盖运行数据。

2026-11-28 第一组G专项第1批独立工程候选：仅开发续接工具、原TAP完整性验证与对应测试整改；不改生产业务、版本、部署目标、配置、账户或唯一发布机制。基线 dev b936ebdd；F统一候选#612 14ec08aa共享四个原工具/测试blob。实际隔离测试13项通过，原生完整仓库及新SHA CI待验。详见[专项证据](docs/validation/fayo-g-engineering-20261128/README.md)。仅回退候选代码文件，不覆盖运行数据。


## 第二组固定交接增量留档（#613，原记录与状态保留）

2026-11-28 H组 H04 并行增量兼容补强：复用原冻结成员身份，完整旧投影只读兼容，拒绝新旧混合或指纹变更，原写入精确旧字节幂等；轮动同评分组件口径。实际抽取逻辑6/6，新增4项原生待CI，不覆盖历史、不部署。详见 docs/FAYO_H_OPERATIONS_TASK_REGISTER_20261128.md。

2026-11-28 H组 H04.5：补原冻结板块成员身份及相邻同口径领先者交接回放；合成隔离V8专项6/6、原纯计算5/5，未实测两项原CLI及市场真实历史。第一批局部25/62，全组25/176，完整签收0；未部署、不改排名或交易权威。详见 docs/FAYO_H_OPERATIONS_TASK_REGISTER_20261128.md。

2026-11-28 H组 H01.8/9：复用原 host-audit 一次性真实CPU计数、OS内存、home盘容量采样，GPU/显存未知不补零。隔离原生Node 6/6（含真实测试容器OS读数），完整CLI/CI与实际用户主机待验；局部24/176，完整签收0，未部署。详见 docs/FAYO_H_OPERATIONS_TASK_REGISTER_20261128.md。

2026-11-28 H组第一批并行成果保留并整合：原基线8029项通过，专项22/62项取得本轮局部证据，全组22/176，完整签收0。补强诊断证据完整性与主备原尝试时点、回执分类；不覆盖并行恢复/主机修复。原生CI、36场景及真实环境待验。详见 docs/FAYO_H_OPERATIONS_TASK_REGISTER_20261128.md。

2026-11-28 H组第一批续接（未部署）：H01/H03 主机启动/健康回执的进程与安装版本一致性，隔离 V8 原 start/checkHost 专项修前2/10、修后10/10；原生CI/真机待验，未改权威账户或发布。 [176项台账](docs/FAYO_H_OPERATIONS_TASK_REGISTER_20261128.md)

2026-11-28 H组恢复链补充（独立草稿，未部署）：原 market-recovery 的异步日期/主副实例边界及归档失败后的提前成功投影，新增7项定向隔离源码用例修前1/7、修后7/7。复用原归档、退避及请求合并机制；不新增采集、服务、UI、API或权限，不更改账户/风险/发布权威。原生Node/HTTP及真实现场待验，已调用的外部归档不能由只读投影撤销；同日角色切换后又切回需上游单调epoch支持。详见[H组任务台账](docs/FAYO_H_OPERATIONS_TASK_REGISTER_20261128.md)。

2026-11-28 H组独立专项第1轮（未部署）：[176项台账及验证边界](docs/FAYO_H_OPERATIONS_TASK_REGISTER_20261128.md)。原 runtime-trace/readiness 复用并补有界故障分类、分组、时间及报价缺项证据，新增原生测试待 CI；隔离同步专项 8/8、原就绪度 9/9。H01 8项局部/8待核，专项完整验收0/176。未合并、未部署，原账户、权限、15秒门禁、UI及唯一发布机制不变。

八项智能能力专项独立分支 · 2026-12-01

基于 dev 110c609ee6c7a0854f7fbb51bb3f27bf52b6d074；第一批修复市场/板块/指数原始研究时点及候选解释的旧证据准入。隔离逻辑对照14/22→22/22，新增22项Node用例待精确提交CI；未执行完整回归，不改变正式权重、15秒执行门禁、发布者、数据卷或正式版本，不部署/外发。回退本专项代码即可，无账本迁移。原六专项及下列历史不变。见 [本轮证据](docs/validation/fayo-eight-core-intelligence-20261201/ROUND1_CONTEXT_FRESHNESS.md)。

##


2026-12-01 · PR #650 第七专项集中续接：以 f76c442f94cde4b33a4480ab42f2269961b68290 为基线，修复原公告多证券/原档案消费、复盘截点与未来样本污染、动态对照原收盘可知时间与全证券日历对齐、研究偏好证券身份冲突。原两批48项不改；原20项逐项清单未恢复，不把代码修复或测试数替代业务验收。七项隔离源码探针通过，原生回归及精确提交CI待验证；不部署、不发送、不变更权重/权限/账户及原15秒门禁。详见 [集中续接记录](docs/validation/fayo-eight-core-intelligence-20261201/CONCENTRATED_CONTINUATION.md)。回滚只revert本次提交，无数据迁移。


## 第九专项第一批增量 · 2026-12-01 · D03

学习日历缓存修复独立候选，隔离反例原版0/6、修复后6/6，未跑全量或部署；实际年度日历、其他消费者与剩余任务待验证。见 `V6_BO/docs/validation/fayo-deep-audit-20261201/D03_CALENDAR_RELOAD.md`。本增量不替换统一集成主线与其他专项交接。


## 第九专项第一批增量 · D01/D02及市场预期差范围增补

原60项、两批不变。D01启动头子进程4/4，D02隔离7/7，新增原业务入口集成用例待完整工程CI。未部署、未全量回归、未验证真实策略价值。见 V6_BO/docs/validation/fayo-deep-audit-20261201/D01_D02_RUNTIME_MARKET_FACTS.md 与 V6_BO/docs/validation/fayo-deep-audit-20261201/MARKET_EXPECTATION_SCOPE.md。


## 2026-12-01 第九专项 A组同批续作（#652，草稿，未合并）

- D04：按明确交易所交易日历计算 1/3/5/10 交易日评价窗口；拒绝缺失日期替代、停牌延长、重复样本及晚到信号；六联动消费者使用新口径。6 项隔离逻辑反例修前 0/6、修后 6/6。
- D06：全A首次采集进入原后台启动链；19组原定时器记录注册、启动、完成与超期，区分回调完成和业务成功。7 项隔离测试通过，包含原启动调用点检查，不等于整服运行或外部监督。
- D07：单日追踪和跨日汇总复用原进程锁；增加可恢复发布标记、完整性绑定和读取门禁。6 项文件系统/子进程回归已写入，尚待 Node CI 结果。旧残留锁需离线核验，不能自动清除；保留 pending 与历史，不可人工假定提交成功。
- D05：拒绝报告延长原事件明确有效期、拒绝审核适配器替换明确的原事件版本；3 项隔离契约测试修前 0/3、修后 3/3。测试替身不能当正式审批；原事实路径仍要求独立终审证据。
- 本轮隔离使用实际函数源码与必要环境/契约替身，不冒称完整 Node 回归。候选以 Git SHA 为准，未发布，未改变正式权限/策略权重/15秒报价门禁。仍需完整源码逐文件审查、真实生产审批/运行、全量回归。与 #651 的 learning-outcome-integrity.js 改动合并需保全双方修复。


## 第九专项第一批调度兼容增量 · 2026-12-01
父17ffb8b1原生11532项、11519通过、13失败；修正旧VM入口定位与原逻辑审计的调度包装器合同，保留原断言及新增绕过反例。新候选需自己的CI，未部署。完整证据见 V6_BO/docs/validation/fayo-deep-audit-20261201/D06_SCHEDULER_LIVENESS.md。原60任务/两批不变，第一批未闭环。


## 第九专项第一批来源、金融记忆与资源增量 · 2026-12-01
原来源交叉身份门禁、金融记忆有界读取与记录时点语义、可选资源准入未知状态收紧已修改并新增10个反例。新提交CI未确认，未部署，第一批仍未闭环。旧回执与记忆若不满足门禁必须保全原始证据并独立对账。见 `V6_BO/docs/validation/fayo-deep-audit-20261201/A_GROUP_DATA_MEMORY_RESOURCES.md`。


## 第九专项第一批IP与公司行为边界 · 2026-12-01
原认证 IP 规范化与原公司行为结算复用严格时点规则，精确父隔离反例1/6、修后6/6。保留前序修复；全量与正式环境仍需新提交自己的验证。见 `V6_BO/docs/validation/fayo-deep-audit-20261201/A_GROUP_IP_CORPORATE_BOUNDARIES.md`。

## 第九专项第一批：远端完整工程审计入口（#652，未部署）

- 官方 codeload ZIP 本地 DNS 失败，停止重复克隆；连接器 GET Git tree 已成功取得完整递归清单。固定 `f09ee7403e41679114b94c4566d59d9552b6079f` 的 tree `cbc75dbb99616a6c5678efd3952a0a0329025e2a`，未截断，6543 blobs、275950896 bytes。后续 SHA 重新统计，禁止复用旧数量。
- 原有完整包校验、后端/网页CI、浏览器及权限门禁不变；在原 V6 CI verify-web job 已有 TypeScript 依赖后补充只读完整 Git blob 字节/模式验证、JS/TS/Python/JSON 静态解析、相对依赖与调用候选索引、精确 blob 局部人工审计台账。产物只含元数据、位置和分类，不含源码、环境、运行数据或凭据。保留7天；不新增服务、不部署、不合并。
- 生产观察修复 `64236ee402022c27644f80723c6a0434fe03fbf0`：股票代码严格字符串、目标收盘必须晚于原信号时刻、拒绝非有限或浮点舍入为-100的收益；有限大值汇总防溢出，正常旧统计公式不变。实际隔离 1/8 → 8/8（提交说明误写2/8，以实际结果1/8为准），哈希替身；新增5个原生测试待精确头CI。历史信号及实际权威账户不改。
- 自动静态索引不等于逐文件逻辑审查、实际调用链或真实金融价值。历史/测试样例的语法发现保留待核，不改变原测试门槛；未支持类型逐项标记。审计脚本新增4项真实Git/文件系统测试，当前待Runner实际执行。新增清单与原CI均须取得准确头回执；旧绿灯不得套用。
- 与 #651 已确认4个共享路径：learning-outcome-integrity.js、six-linkage-research-runner.js、signal-outcome-journal.js、six-linkage-persistence.test.js；本增量避开，统一集成保全双方。原60项/两批不变，未完整闭环。回滚仅撤销本增量工具/CI接线与代码提交，保全原始档案。

## 第九专项第一批集中整改：原证据读取与进程锁边界

延续 #652，父提交 `5d7618deeab8e44a296c3d66a45aaa0800958a26`。原公共有界JSON读取器已拆出同一描述符验证的原字节/解析数据回执，既有 readBoundedJson 合同保持。交易日历与前瞻归档复用该读门禁，拒绝无效UTF-8、特殊文件、超限及读取期间文件身份/内容变化；归档不可变重放按原字节而非替换后的文本比较。旧PID锁恢复使用同一有界读取器，移除旧标记前再次核验完整文件身份，防止读取期间被改写的活跃标记遭清除；正常内核共享锁、回放恢复、旧归档与权限规则保留。新增6个原生回归测试，完整Node/CI结果待精确候选回执；本地未完整检出，不把语法解析当原生验证。此次源文件/测试路径与#651当时无交叉。未合并、部署、重写历史或修改策略/账户权威；仅在第一批原编号范围内继续，不新增第三批。

## 第九专项第一批：私有认证、配置正本与研究权益边界

父 `7564ac2fd7ece7f92b16d075e5cade2d40ef88bf`。上一个 PR CI run 46581745234 已成功，六项证据读取/旧锁新增原生反例均在日志通过；其检出的合并树为 e7347a700ffdd74807128951693ee04443054347，6548文件匹配；不复用其他提交的测试数量，以实际TAP为准。新增审计产物15454348511。静态解析通过不等同全源码逻辑审核。本次继续原第一批，不额外编号或拆批。

- 原认证/设置读写复用有界证据读取；16MiB一致读写门槛，拒绝无效UTF-8与读取竞态；仅初次确实缺失才可能迁移；悬空初始化标记不能复活旧配置。设置版本耗尽在写入前阻断；保存后以实际JSON正本作CAS对照。
- 原OS应急凭据严格有限整数时钟、真实私有文件字节、唯一回滚句柄与标记身份，保留原30分钟有效期、权限、一次消费和已知回滚重试。
- 原深层研究只读账户适配器拒绝溢出权益、未知订单状态下的可用资金与待卖数量、非有限同资金冻结。实际源码隔离投影5项：修前2/5，修后5/5，报价/持仓外围契约为替身。正式原生测试9项已写入，未宣称新SHA通过。
- 核实 #651 正在修改 production-signal-journal.js / signal-evidence-chain.js，本次未覆盖。已审阅其 #652 父版本原路径，发现归档累计读预算及并发EEXIST回执需在总管组合时核对；不擅自重写共享文件。
- 不合并、不部署、不重写原始账户、配置、历史；正式账户超出字节预算或旧配置有非法版本须保全原字节并独立核验。原32项仍需整体逻辑审查与验收，真实金融证据和运行观察单列。


### 第一批同一集中候选的读回复核

前提交 `7efde5d59849cbeb7f380db21d9c4e7ec69be3e7` 中研究订单身份正则转义在提交读回时被发现错误，已修正；正常卖单的实际源码隔离投影由失败恢复为通过，补正式原生正常卖单反例。设置首次迁移选举复用原永久guard的独占初始化，防止在读取旧配置后出现竞争初始化仍重新导入旧记录。增加实际文件系统反例。现有30分钟恢复码有效期、真实账户与策略权威不变。源码台账按实际读取并复核的精确blob登记局部逻辑审核；共享生产信号归档/证据链的发现列待统一复核，不覆盖#651。新头CI另验。

## 第九专项：原市场预期差与动态推演的同源证据接线

精确父 `d3f89ce87ad14d029905e2844ea1c7bf3b653ab7`。原A组时点门禁、B组06—07市场结构及情景研究共用原一次采集、相邻同样本扩张消费者。生产原报价字段 f17/f18 复用 em.js 已有开盘/昨收映射，不增加采集次数。原最近市场扩张在实际决策截点复验90秒研究时效、同日同交易窗与原接收时点；过期或未来捕获不生成当前情景。保留原扩张指标、原候选及独立15秒风控。

新增可追溯研究投影：同样本指纹、原报价/开盘一致性、上涨广度、涨幅中位数、等权涨幅、正负穿越、开盘缺口及相对开盘变化。八个候选情景中，可用证据支持或反对强势延续、高开回落、低开修复、冲高失败、趋势转弱；震荡、轮动、超预期反转需要更多独立证据，明确未知。不是已预测概率、真实归因或自动交易策略，也不是十阶段完整持久化或样本外验证。已有风险、权重、排序、推送、账户不变。

实际源逻辑隔离对照 1/6 → 6/6（原行情时间模块真实源码、散列替身）；新增5项正式Node回归待准确提交CI。与#650/#651本次源码测试无交叉，未部署、未合并。原60项定义与两批保持；仅记录已有实际研发证据，不把此增量写成全部完成。

## 第九专项第一批集中开发：运行回执、研究记忆与证据边界

父提交 `d3f89ce87ad14d029905e2844ea1c7bf3b653ab7`；保留原60项及两批范围和并行修改。修复4个生产模块：调度回执核对注册、完成、活跃计数、因果时点及旧回执；治理缓存同刻冲突隔离并保留排序高水位，拒绝非法日期与伪造衰减状态；冻结研究证据复用原有界字节校验和严格发布时间，拒绝隐式证券/摘要转换、无效UTF-8及读取竞态；日终对账差值防中间乘法溢出。新增8个原生回归测试（含多个反例），待候选CI。实际隔离执行调度实现及治理缓存、原时间校验器，JSON纯数据克隆替身，修前3/13、修后13/13；其余测试未提前标记通过。目标路径与#651当时无重叠。未合并、部署、调整账户或交易权限。

## 第九专项旧逻辑审计兼容修复
父 d3f89ce87ad14d029905e2844ea1c7bf3b653ab7 的全量CI run 46584971273，原生11622项、11621通过、1失败。失败为既有静态CAS审计仍要求旧的 JSON.stringify 直接写入和 structuredClone 缓存。修订原审计以同时核对序列化、实际JSON解析验证、版本一致性、原CAS、写盘后才更新缓存及原可靠writer完整门禁。新增原实际审计四个篡改反例。未删除检查或跳过失败，当前新头原生CI另验。


## 第九专项深层市场研究续作：组合共跌、跳空及首次披露

原 PR #652，基线 aece944a5f0806900d6d22ea637707037416aa6c。复用原组合 tailRisk/exitRisk 与 buildExpectationStudy；新增同窗共跌、行业敞口及固定压力情景，拒绝撤回、模拟、冲突和倒置时点；首次公告使用原始披露值及原事件匹配价格结果，修订值不冒充首次公告解释。研究档案读取增加非阻塞打开，非普通文件继续由原 fstat 拒绝。新增8项本地 Node 22 定向核心用例通过，另使用原完整组合函数隔离加载验证修前反例、修后门禁与实际消费者（依赖替身未调用）；完整仓库 CI、真实独立样本、持仓、正式运行及策略效果仍待核验。保留原交易、账户、T+1、15秒门禁和审批，不部署、不合并。本提交未包含之前交付的全部累计本地补丁；总管按 blob 核对合并，不重复计数。

## 第九专项：原四策略配对收益归因研究

父 `544fc813b5ac9ea36cf303b7d3be55f738424f3c`。在原 independent-strategy-attribution / strategy-evidence-replay 真实研究入口补齐明确收据时点、原纸面收益的毛价差/滑点/手续费/卖出税费差额对账、同证券日四策略完整决策配对、未知/未成熟/被风控阻断样本分母，及分样本窗口的独立比较。保留原策略自身 paper-estimate 与窗口统计。只有四策略均有明确结论且同一假设交易可计算时才输出配对；fail 的零仅是明确不参与现金基线，不是未知收益填零。信号显式收据晚于入场开盘阻断，缺收据的旧档保留为未认证研究。实际成本、真实成交、市场/行业风格独立归因与外部样本仍未认证，不自动晋级或修改权重。隔离源算术1/6→6/6（实际时点和涨跌停模块；历史验证、股票池和散列替身），5项原生回归待精确提交CI。未改#650/#651共享文件、未部署。


## 第九专项深层市场现象：反馈观察、档案与效果缺口

基线 89621b0b6db87a5cb4a3ad0bb01b5964b48a7b95。原题材研究增加同成分、同源、同交易时段的三点固定非重叠价格与广度反馈观察，保留正常、缺失及矛盾样本，不推断因果或市场共识。原 /api/research/deep/evidence 在现有编辑者授权和主实例保护下接受 type=archive-market-mechanisms、requestId、revision；服务端从原研究报告生成不可变 diagnostic 记录，GET 仅投影已归档历史及14项效果证据缺口和本次报告耗时。不得上传自造现象或自动外发、调权、批准、交易。5项纯函数在隔离V8执行通过，新增真实原私有journal Node测试等待精确提交CI；HTTP/worker全依赖、真实历史、自动运行、推送与成熟效果尚未验收。之前累计本地补丁另由总管按原blob整合，不重复计算任务。

## 第九专项：原研究结论、时间分层和归因证据闭环补强

以 `04fc4a69546a6cd1a78f06a8f87ed146c487d759` 原文件为依据，保持 #652、原60项和两批范围不变。已核对 #650/#651 无本次目标路径重叠。日常结论拒绝非法有效期、晚于归档时点的观测、同日但不属于原分析的板块关联。原市场状态比较在验证和测试阶段增加各自起点，避免训练样本重复进入样本外。同步因果审计拒绝缺失/异步输出和可变共享基准。原四策略直接归因保留原生版本和观察截止日；回放拒绝晚于证据包生成时点的显式时钟，采用缩放收益聚合与对数财富回撤，保留原纸面估算、风险、账户、交易、T+1、15秒及权限边界。

本次9个V8定向逻辑检查（哈希、深克隆、数据集、成交门禁及外围依赖为隔离替身）通过9/9，新增7个正式node:test用例，须以精确提交的CI结果为准。阶段边界与完整链路待原生回归，不把局部修复冒充整项完成。原始60项完整逐条文本目前未在所读仓库材料中找到；不另造编号。未部署、未合并，真实数据和逐文件人工审计继续单列。


### 2026-12-01｜深层市场运行机制48项补充研究（原两批各24项）累计补丁入库

延续原 #652，不另建专项。父提交 218ff2e787204ae4648a8d0276623a086bfbedad。此前未入库的28个文件已逐个核对blob并纳入；14个源码、12个测试、2个历史说明。保留并行市场开盘情景、时钟及原测试，状态研究同时保留严格ISO时间和独立样本窗口隔离，拒绝复制训练期作为测试期，并显式返回零可比测试覆盖。原60项专项范围不变，48项是本次用户提出的补充验收清单，不重复累加。未合并dev、未部署、未修改实盘账户或审批。局部原生测试125/125（不含入口隔离用例），另入口隔离4/4；局部目录缺完整仓库依赖，直接全选曾因入口缺依赖失败1项，使用明确隔离适配后入口3/3，非完整原生。全仓CI需以本候选独立结果为准，真实市场、前向样本与生产联动仍须补证。详见 V6_BO/docs/validation/fayo-deep-audit-20261201/DEEP_MARKET_48_INTEGRATION.md。


### 智能可靠性双批增量 · PR #665

本轮代码检查点 f8cd35b。使用既有原生研究、磁盘缓存与后台调度入口，部署配置无新增生产依赖或迁移。升级时保留完整私有研究/模型档案与磁盘缓存；停止在途缓存写入和后台扫描后再切换代码。具体兼容、回退、实际测试和未验证环境见[本轮交接](docs/intelligence-reliability/README.md)。本次 GitHub 交付不执行生产发布。


### 真实市场质量双批增量 · PR #666

受测源码8c2d607，已接收当前主线#660。使用既有服务入口、权限、研究和账户卷。前向协议升级需先确认读取器兼容，回退应保留全部新记录、原哈希与兼容读取器；其他模块无数据库迁移。切换前结束在途任务，保全最新用户卷。源码与负载/恢复/双端/完整回归及现场边界见[专项交接](docs/real-world-quality/README.md)，本轮没有生产发布。
### 证据专项 #661 · 待总管集成

新闻档案升级须先确认全部读者兼容新证据字段，再启写者。回退时保全已追加版本和原始证据。单次研究数据采集使用原私有研究目录；双端、推送、账户和部署沿用现有入口。专项的真实接口、回放边界和读者回退条件见[交接](docs/evidence-acquisition/README.md)。
## E1 证据核心独立首轮（未发布）

复用现有目录及血缘，新增研究只读契约，未接生产路由/调度、未修改发布目标及任何账户或数据卷。11 项隔离逻辑检查通过，原生及完整工程 CI 待精确提交。回滚仅撤销本轮提交；合并时保留 #660/#661 的现有修改。见 [契约、缺口及验证边界](V6_BO/docs/evidence-core/E1_CONTRACT_V1.md)。

E1 第二轮（未发布）：原 cadence 同会话最严格冷却和只读健康回执，原生定向1/5→5/5，原及新增隔离逻辑15/15。未改来源或正式权限/部署；合并时保留 #660/#661/#662。详见 [E1 调度健康](V6_BO/docs/evidence-core/E1_CADENCE_HEALTH.md)。

E1 第三轮（未发布）：原 system-readiness 响应新增 evidenceGapLedger，不新增 HTTP 路由和数据库，原就绪度/风控权限保持。新模块 Node 5/5，隔离原入口 1/1；全量与实际 HTTP 待验。无迁移，详见 [缺口台账](V6_BO/docs/evidence-core/E1_GAP_LEDGER.md)。

## E1 续作（草稿PR #663，未发布）

E1 续作冻结代码 0e22a1f6：12次提交/45文件，原财报补证、严格字节归档、原四策略证据检索、通用执行桥及静态缺口审计入口已提交。原生档案6/6、工作台4/4等定向结果与隔离测试分别记录；全仓审查、全域实接、真实运行与全量CI未完成。最新 #661 背景模块及根记录重叠，必须双保留。详见 [E1 22项验收台账与协调说明](V6_BO/docs/evidence-core/E1_HANDOFF.md)。草稿PR #663，未合并、未发布。 原部署和账户权限保持。不得因目录登记或传输成功授予真实采集/交易权限。现有私有归档无需迁移，实际旧档案兼容性待验；回退只撤销代码，保全新旧归档、角色代次、原始回执和全部私有数据。

## 全功能接通专项候选（未部署）

独立分支 `work/fayo-function-integration-validation` 保留 #661–664/#666 双边成果，补证回执、冻结完整性、推送身份、数据适配及跨页财报做增量修复。[完整交接](docs/function-integration/README.md) 分别记录代码、测试、真实接口、物理设备、生产与未来观察。使用最终精确验收SHA重新构建，沿用原部署者及私卷备份/恢复流程；没有修改生产配置、模型权重或权限。未合并、未部署、未通知、未交易。738c92完整SHA与源码树仅作历史核对，不能拿旧包替换本版。


## 双端UI技术与飞书防错两批续作（未发布）

叠加未合并#668的独立候选，仅修改原前端显示、表单、配置读取和网关拒绝提示；发布入口、私有持久卷、发送与鉴权门禁均不变。见[74项验收及回滚台账](docs/validation/fayo-ui-technical-feishu-20261202/README.md)。当前未确认本候选测试、未部署。总管按最终SHA组合验证；正常重启、彻底重建、真机与真实送达由部署方验证。回退仅代码与静态资源，保全新旧有效用户数据和配置。

本轮保护性候选同步PR #680 / dev@55fbcb76，继续采用20261202ac四端版本与原部署流程。原私有卷、飞书配置和权限不变；学习模型仍ver3，代码回滚保留最新模型及用户数据。


> 2026-12-05 · Intelligence Skills 1.2 第一批：基线 4a65e9d8，新增51项候选登记、只读 status/plan/verify 及零费用拒绝默认值；专项夹具与限制见 [阶段记录](docs/validation/fayo-intelligence-skills-1.2/README.md)。#720/#725 独立继续，未安装、未启用、未部署，不代表真实数据或费用授权已通过。


> 第41批 · 原A类十项参考机制集中收口：原51项登记内A01、A02、A03、A04、A05、A07、A08、A13、A16、A49已有准确已合并树的31份源码/测试指纹及40条原生测试引用。新增原skills-manager只读回执文件匹配及安全校验，保持REFERENCE_ONLY及所有外部/生产权限false；隔离16组通过，新准确PR原生验收待证。见[同编号参考机制证据](docs/validation/fayo-intelligence-skills-1.2/REFERENCE_MECHANISM_ACCEPTANCE_B41.md)。#747原复盘候选主CI13875/13875通过、浏览器待验，不中断其验收；无生产变更、零新增费用。


历史实验增量发布边界：新增 native-strategy-experiment.js 与原 unified-strategy-project 核心/CLI 同批发布或回退；未显式传 experiment / --experiment-config 不写新事件、不启用新任务。存储继续是旧 reader 认识的 diagnostic 事件，不迁移/删除用户日志、账户、设置或冷却；新 sibling 实验 guard 沿用原 Linux 内核锁规则，禁止删除来强制重试。生产进程身份、独立恢复入口、完整运行时预检、配置/数据备份及恢复等原门禁仍未通过，不能因本地试验或三已合并PR绿色而部署。


只读实验目录增量：新增native-strategy-experiment-view.js与原research-workspace、统一CLI同批发布/回退；仅增加读侧字段/原CLI开关，无新HTTP写操作或持久化格式迁移。旧报告始终从原journal按回执截止读取，完整报告仅显式私密CLI返回，不自动展开到原页面响应或发往飞书。旧缺失资料和矛盾终态不自动修复、重放或删记录；生产备份/实际版本/独立恢复等原门禁仍阻塞，不能因离线读取通过而部署。


> 2026-12-10 · 原复盘与收盘卡片可靠性补缺（基线 9222b714a5e58832a90185338f675b48dc6145ce）：原健康自愈遇非空旧复盘时不重算，改为仅在原涨停池日期已探测且等于已收盘交易日时重试；重算失败、仍旧日或held不发、不占原推送锁。原收盘观察14:54开始，各原只读计算器未成功准入时允许90秒后单次重试，不重入、不跨日、不在收盘后写入；待计算、显式错日或未来卡片不冻结为当日，合法零与历史保留。不改原账户、权限、交易、推送门禁，不新增供应商/依赖/费用。候选须通过原完整CI、正常合并和真实交易时段复核；不提前登记原编号结案。回退仅撤本批源码、原回归及记录，保留原合法档案。

> 2026-12-10 · 原L28七个实际选股发布入口冻结补缺（本地候选）：基线78ad0696dfbd3f10529c898fba36237444a9cf90；原中央只冻结准入卡片，不能覆盖全部原candidate/trend及五个独立名单。原七发布点同步冻结完整原行，沿同一runtime/授权worker/私有diagnostic journal登记1/3/5/10/20；主15秒/扫描代次、旧unavailable及中央分母不改，缺quoteAt/basis不补、晚采不倒填、不认证收益。Node22本地组合71/71及原worker相关17/17已过，完整准确HEAD原CI/浏览器/审查/合并和真实生产次日链待验；正式161/182，本项新增0。未生产部署、重启、采集、推送、交易或新增费用；回退成组撤hook/helper/runtime/worker/metadata/投影，保留全部旧及新增合法私有档案。详情见docs/validation/fayo-intelligence-skills-1.2/failure-repairs-20261208/L28_PUBLISHED_PRODUCER_FREEZE_20261210.md。

原182专项工程收口仅文档与Git成果保全，不启动生产发布。历史161及另线既有F02登记保留；独立大体检PR966/967/969不受本收口改动。清单与未解边界见docs/validation/original182-final-closeout-20261210/README.md。


## 2026-12-10 全系统体检独立首批（未部署）
原pushAll拒绝审计补证券与signalRefs，原发送、策略和权限不变，无迁移。验证及生产基线见[本批记录](docs/validation/fayo-system-health-20261210/README.md)。全量门禁及恢复连续性未通过不得部署；回退仅本批程序增量，保全全部私有历史。

第二批未部署：em.js独立供应商故障隔离、server技术观察新闻依赖与连板逐股高度门禁、现有私密运维告警及operational-health-failures.js同批发布/回退。无新数据格式迁移、源、收件人或费用。原309字节/SHRINK和完整恢复阻塞仍有效；不得用定向测试代替完整发布门禁。

独立大体检恢复：原逐提交状态写者只增加官方作业投影有界等待，权限/唯一SHA/失败拒绝不变；原CI源码与门禁回执分别保存。新备份在inventory因网关socket拒绝，无生产替换，完整恢复与发布仍阻塞。见独立体检README。
> 2026-12-10 · 本批仅修nova共用个股详情与搜索可发现性：基线489bc260d43dc931c613c933158c6592ac68192e。原K线响应已返回的开高低收按各股原日期/来源/复权口径展示；成交量/额只在原单位明确时展示，盘中取得的bar不因晚间读取变成收盘，历史有效数据保留原日。客户端无有效策略结论仅显示中性状态，原后台15秒/风控/交易/推送门禁与真实风险不变；去除四条默认等待和无内容研究卡，保留公告入口、资料缺失与原功能。手机增加文字搜索入口，退出搜索主动收起输入焦点。本分支未部署，不更改正式161/182；用户iPhone回执属原生产版本的部分证据，未代签新源码。只运行相关增量验证；回退本批前端/对应回归即可，保留全部合法业务档案。

架构与涨停池隔离后续候选：后台loadSystemPickRules改用src/core/system-pick-rules.mjs，同批发布/回退server.js及该纯模块；前端与原API字段保持。em涨停池单源冷却不再禁止独立观察备用，但未知日期不提升权限。证据及未解问题见docs/validation/fayo-system-health-20261210/RISK_REGISTER.md；未生产部署。

> 2026-12-10 技术通知剩余入口核查接续#973：确认原精选/趋势、板块、大单A/B、埋伏/补涨和tick四类型的新闻覆盖不是必要计算条件。精确类型策略及发送/快报逐条冻结均补可选覆盖，未知/新闻驱动/混合计划继续严格，已知风险和原模型/时效/配额不变。实际136/136组合与check通过，准确HEAD完整门禁及合并待；不混入#974/#975，不部署或实发。详见TECHNICAL_NEWS_CALLSITE_AUDIT.md。

> 2026-12-10 共享模型组合门禁发现诊断闭包固定JSON路径遗漏，准确4958完整CI23项失败保留。已为迁移后唯一因子源码目录补许可，私有/任意JSON门禁不变；实际171/171针对性回归通过，后续新准确HEAD完整门禁待，不部署。

> 2026-12-10 #974后续完整CI剩2项旧路径夹具错误，改为真实core数值模型加载并保留原件反伪造断言；实际45/45原件/源码闭包/边界回归通过。运行源码未再改变，最新准确提交完整门禁仍待；未部署。

> 2026-12-10 资金分批恢复候选：原pool普通失败吞为空、受限丢已成功批次及补齐计数不严三处缺陷最小修复；保留原批量/并发/预算/去重和供应商退避，真实零与缺项分离。原大单状态增加覆盖回执，并接现有私密健康告警，未发测试。冻结108/108组合通过，准确HEAD完整门禁及合并待。生产0/422、原始资金时点和全域备份恢复未通过；不宣称已恢复，不部署。详见FUNDS_BATCH_RECOVERY.md。

> 2026-12-10 全系统体检本批整合冻结：原#973/#974/#975/#976正常历史与分支保留，冲突仅交接文档并保留双方记录。实际组合263/263通过，原失败细分和新准确HEAD完整门禁待见RELEASE_CANDIDATE.md；不以多分支CI替代组合，不扩大功能。生产20261205aa、真实0/422、全量备份恢复/数据连续性、实际收件和真机未通过；无生产操作或新增费用。

> 2026-12-10 SYS-010 K线会话恢复独立接续#977：盘前目标改用原交易日历上一有效交易日；盘中源失败不再被原failed日标记锁到15:10，按原5分钟TTL和供应商governor恢复尝试，午休/反向时钟/定稿及来源门禁保留。旧准确源4项1过3失败，修后91/91及check通过；新准确HEAD完整门禁待，未部署。详见KLINE_SESSION_RECOVERY.md。

> 2026-12-10 SYS-011原发送回执恢复独立接续#978：相似走势同步未发及其/冲板/起涨的异步明确拒绝恢复自身去重和原冷却，旧回执不覆盖新标记，未知/已受理/矛盾或不全审计不重发。旧准确源2反例失败，修后112/112及check通过；新准确HEAD原完整门禁待。其他生产者及缓冲/报价时效仍未全面验，不宣称全链清零，无生产外发或新增费用。

> 2026-12-10 #977准确a37完整CI15145/15145、12作业及覆盖通过；浏览器旧“缺新闻必须无技术信号”断言失败保留。仅改该隔离契约，新增必要新闻拒绝/已知风险否决/刷新不重复的真实审核检查，原双客户端/SSE/历史断言保留；复用预装浏览器实际1440/390通过。运行源码与a37不变，新准确头正式门禁待，无生产外发。

> 2026-12-10 #978盘前K线浏览器夹具修正：旧准确5e完整15149/15149通过，浏览器原会话路径因显式“可用日线”夹具仍造今天末行而失败。仅对barEndAtLatestSession生成器按上一可用交易日对齐，生产K线门禁不变；真实原K线HTTP和双端32路径本机通过。新头完整门禁待，未部署。

> 2026-12-10 SYS-010同链磁盘缓存TTL补缺：原内存过期后被同一旧磁盘无条件命中，已补与内存一致的原5分钟门，旧准确源原反例失败，新相邻92/92通过；不借mtime/新报价给旧K线补时间，供应商门禁不变。新源码必须完整门禁，未部署。

> 2026-12-10 AUD-OTP-CLOCK-01：仅private-otp.js的观测时钟异常fail-closed及测试，原队列/HTTP等88/88通过，原PR门禁待；无持久格式/配置/凭据/角色/通道/定时任务变化。新程序仅从原授权模块加载；不清限流，不恢复旧挑战/临时授权。正式发布仍由唯一主体且须原恢复门禁，不在本线部署/重启/发送。回退只撤本模块，所有合法持久数据保留。
> 2026-12-10 SYS-011同链故障告警补缺：实际私密ok/msg/deliveryAudit明确拒绝释放健康日标记，未知/已受理/截断或矛盾审计继续去重；分钟巡检识别异步发送失败并先捕获再按扫描/发送/资金/新闻分键，保留原私密通道、日额度与唯一主实例。原实际发送/分钟路径123/123组合通过，准确新头完整门禁待；无实发、重启、部署、交易或新增费用。详见CONFIRMED_NONSEND_RECOVERY.md。

> 2026-12-10 SYS-012剩余埋伏/补涨/大单发送状态隔离：明确未发送恢复自身标记，未知与已受理保留；大单单卡撤销仅含本证券，同类共享间隔不连坐其他卡。修复空补涨名额和大单截止占位泄漏，中央撤销不重复计扣。旧准确4c的最终11项反例全失败，修后相邻60/60通过；新准确HEAD完整门禁待，无生产外发、部署或新增费用。详见PRODUCER_CLAIM_RECOVERY.md。

> 2026-12-10 SYS-013原盘中聚合期限修复：60秒等待与原15秒冻结报价门冲突，改按原quoteAt/显式期限提前同一聚合器，原审核、消息配额及每批上限不变；不借新报价续命。旧准确e5同组时间3项1过2失败，新相邻90/90通过；取消回调不能消费新批次。准确新头完整门禁待，未生产外发或新增费用。详见INTRADAY_DEADLINE_RECOVERY.md。

> 2026-12-11 AUD-BACKUP-BOUNDED-READ-01：仅离线私有导出预检读取边界，复用原有界证据读取器，拒绝增长/换名/FIFO，不增加部署或恢复入口，不变数据格式、权限及后台任务。原反例3失败、新原文件12/12通过，精确PR门禁另验。无生产发布/重启/实发或费用；回退仅本CLI及测试，保留全部备份和原件，完整备份/18域恢复/无损回滚仍按原证据独立验收。


## DTL原80项接续引用

原80/452、真实研究、失败及本线详细接续沿 [DTL RUNBOOK](V6_BO/docs/validation/digital-twin-20261211/RUNBOOK.md)、[逐项验收](V6_BO/docs/validation/digital-twin-20261211/ACCEPTANCE_80.md) 与唯一[#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168)。本线旧7810根交接完整原文及SHA保存在 [原文快照](V6_BO/docs/validation/digital-twin-20261211/root-handoff-7810/manifest.json)，原Git历史保留。为避免与C全局current反复冲突，本线仅维护原专项目录和此末尾引用；C最新全局检查点/部署条件逐字保留，不新增部署主体。本次正常继承dev51bd/#1042及所有C/DAT/QS/D/A成果，DTL新组合准确门禁另核，无生产操作、正式策略/权限变化或新增费用。

DTL原80/452非生产接续：#1049已正常合970、6f准确39检查/15783及browser成功；下一批实际失败知识/进程恢复/字节缓存111控制通过，原条件114/452。入口[V6_BO/docs/validation/digital-twin-20261211/RUNBOOK.md](V6_BO/docs/validation/digital-twin-20261211/RUNBOOK.md)。当前私有运行冻结f55，新typed K禁止交旧709读取器，切换先停旧/等在途/核预算及旧锁，不删历史。正式发布仍归C，本批未生产部署/实发/交易，自己的准确远端组合门禁另核。

DTL原编号验收接续：#1053统一受检分支已登记四批15/15/15/16条，合计14/80、175/452，收口52/55/63/76/79并继承67；详见[V6_BO/docs/validation/digital-twin-20261211/NUMBERED_ACCEPTANCE_20261212.md](V6_BO/docs/validation/digital-twin-20261211/NUMBERED_ACCEPTANCE_20261212.md)。实际dev合并与远端门禁另查#168，不借在途称已合；未新增实验/正式策略变更/生产操作/费用，API零运行依赖保持。


> 2026-12-13 DTL原80/452恢复：用户明确撤销本线停止决定，继承dev7145全部有效成果。原日线研究CLI仅修中文报告固定证券名，首次对已有四股各500根作收件后数学描述，不重复旧600000，不提升资料用途/时点/收益认证。原43a/f方法签认独审支持，最终候选/准确门禁/结果见V6_BO/docs/validation/digital-twin-20261211/value-resume-20261213/README.md。正式策略、账户、权限、生产路由/调度、数据格式不变，无迁移或生产发布；回退只撤本批CLI/文档并保留原输入、全部结果与失败。f55原进程未因本恢复自动重启，不盲跑旧PID launcher，永久OpenAI API零运行依赖、零新增费用。


> 2026-12-13 DTL原54a后续：已正常继承#1063/dev975。four-class-hypothesis薄消费者与archive-monitor同批发布/回退；仅显式--hypotheses-input-manifest启用原同一tick，默认不增字段/任务/目录，固定独立hypotheses-workspace，沿原锁、预算、源码身份/原件去重和成熟边界。10工程+4stub hook控制及旧74只读needs-data接线见DTL/four-class-hypothesis-20261213；不等合格真实四类正向或正式K/训练准入，54a不签。回退前撤该显式选项，保全所有原件/候选/失败和原兼容reader，不删新journal，不用旧709读typedK；无格式迁移或生产部署/f55升级。真实主机/长期资源/原C/A生产门禁仍由原owner核；准确组合CI/合并待，零费/OpenAI API零运行依赖。

> 2026-12-14 DTL分钟时点门禁修复（未部署）：原分钟回执仅要求北京时间 date+minute 不晚于首次可知、记录及查询时点，不强制盘后才可消费；完整日/不完整日数量独立保留，日线和整日覆盖仍按原收盘门拒绝未来资料。已复现 dev572 原可消费、#1104错误拒绝同一盘中样本；新增反例及相邻48/48、npm run check通过。仅修改 dtl-data-receipt-readiness 原入口与回归，无新阈值、采集、验收登记或生产动作，准确组合CI另核；回退本修复保留全部原始回执。


## 2026-12-14：F2 案例假设 CI 合同 fixture 校正（未部署）

`dtl-research-loop-f2.test.js` 原合成 row 把仅相隔 1 日的结果声明为 H5 成熟，准确组合下 3 个原测试先被成熟门正确拒绝。现将 fixture 改为明确跨 5 个后续工作日、互不重叠且已过去的窗口；保留 supported/refuted/样本不足、发现集重叠和负向知识入库的原断言，补压缩期限/跨期限/未成熟拒绝与失败试验记账反例。生产成熟/时点/同期限门禁和策略逻辑均无改动；合成 fixture 不作交易日历认证或市场验收样本。

本地原 F2 8/8，实验入口/知识/复盘合同/质量审计相关 47/47，`npm run check` exit 0，`git diff --check` 通过。准确新头完整 CI 由集成线统一执行；本提交只有测试与本交接说明，无新增生产部署、调度、数据迁移、验收登记或费用，沿原发布主体与门禁收口。


## 2026-12-14：近期案例 caller 范围与收益口径必要修复（未部署）

`readPickReviewResearch` 的近期案例汇总现在复用已读取的逐日原冻结入选/对照，并在同一原工作区快照上重验各期限价格；声明分母使用原期间冻结行的对象合同。缺冻结日、来源失败、不完整扫描或预算截断保留明确unknown，当前日行数不再代整个期间分母；成熟目标截止按查询asOf，冻结日期范围独立披露。原当前日复盘、selected-only健康分母、QS阈值和冻结档案不改写。

原 `stockWindow` 只有毛价变化与 `netReturn:null`。退化 caller 保留毛价观察计数，将同期限净结果明确标为缺原证据；仅声明costFingerprint不能把毛价变化变成净收益，独立的人工/纸面往返结算仍按原口径呈现，不自动充当固定H标签。

原caller三个反例修前0/3，修后新增4项（含已封存对照在原件撤回后不继承成功）及原复盘/分型/长期窗口/质量审计相关84/84通过，`npm run check` exit0、diff check通过。集成线须以本源最终bytes/SHA更新历史binding的current与acceptance内manifest哈希后统一完整CI；不改历史原绑定或条件计数。本批无生产部署、调度、账户、通知、费用或新增验收，沿原统一发布与回退主体。

同候选补核原回执冲突：已用原私有journal的重复fact身份/同期限窗口复现，dated reader保持conflict但新近期范围重算曾误恢复4条已验证案例。现新循环保留原窗口conflict及target/days身份门，行情原件重算不能解除歧义；原冻结分母保留，不写回旧回执。新增两项修前均失败、修后同组86/86通过，检查通过；源current绑定由集成线按本次最终字节统一更新。此修复仅补齐原门禁，不新增期限、阈值或验收。
# 2026-12-14｜#1104 集中门禁修复与在途去重（未部署）

- 原正文凭据识别与日志换行格式化分开；WORKSPACE_BUSY 未启动工作保留原重试；广度失败仍披露合格分母；H5 测试遵守原成熟窗，生产门禁不变。
- 近期案例使用原逐日冻结入选/对照和同一历史快照，完整范围才声明分母，冲突回执不可被重算清洗；固定期限毛价观察不再冒净收益。
- 状态卡复用正文/次要文字色修实测对比度，保留重复发布拒绝；纳入 #1105 独有 6.6 映射文档。#1106 独有缺陷批保留下一批去重，不能倒退本 PR 修复。
- 部署/回退必须按最终完整候选成组进行，保留私有 journal、冻结原件、历史绑定、配额和账户。当前没有发布、重启、timer 安装或通知外发；准确 CI/浏览器结果及14.a有限登记以 #1104合并和#168集中回执为准。

## 2026-12-14：通知规则源码续接绑定（未部署）

#1104 的新凭据检测实现已通过原专项，但旧 H01 精确源码 pin 与原导入字节恢复检查尚未续接，准确975候选完整主测试16128/16132、4失败。现保留全部旧manifest和原件，另存原content-safety源码/测试gzip及五文件当前指纹，只有精确已审实现继承H01能力，真实消息审查/授权/送达缺口仍unknown。相关328/328；新准确完整CI及独立审查另核，不增验收、不部署。见 [源码续接记录](V6_BO/docs/validation/digital-twin-20261211/content-safety-continuation-20261214/README.md)。回退需同组保留源码/规则身份与原预约journal，不删历史数据。

## 2026-12-16 天枢智策全页面真实数据接通专项（未部署）

基线 `dev@d2b38313`，隔离分支 `fix/tianshu-live-data-20261216`。40 卡 / 105 路由逐项真实接通：
市场/七池/个股/K线/搜索/六大策略、持仓/风险/模拟盘、复盘/竞价/决策中心/学习、
飞书日志/历史/通道/偏好、研究与高级子卡逐卡懒加载，清除正式模式演示/假空/假零/硬编码。
仅改 `V6_BO/public/nova/tianshu.html` 适配层与展示、SW 缓存哈希（`scripts/sw-cache-version.js` 生成）
与前端回归测试；不改认证、权限、签名、网关、Guardian、备份、恢复、停写、重启或发布流程，
不新增发布入口、不削弱门禁，写动作沿原后端动作与原权限/二次确认语义。
不改正式策略/权重/阈值/交易规则，不操作真实账户，零新增费用，隔离测试不触发真实飞书。
回退仅撤本批前端、SW 哈希与测试，保留全部私有数据与配置；隔离通过不构成生产授权。
正式发布与现网逐卡验收由正式授权流程完成。详情见
[专项记录](docs/validation/tianshu-live-data-20261216.md)。

## 2026-12-17 · #168 隔离候选与回退

- 基线 dev e59f7a05baefb499200029ae86561e6c90e84fbf。原 nova 入口、版本和部署工具不变。独立路径 /nova/muse-live.html 依赖同版本 nova 模块、原后端和现有授权会话，不能作为单个 HTML 离线打开。无数据库迁移。没有修改签名、认证、网关、Guardian、写权限、备份、停写、重启、通知与交易权限。
- 差量为只读界面、搜索与详情共用带原时点的报价、增量全扫稀疏补读合并、分批输入快照与过期分因。未知报价可能为空，保留原 15 秒门禁。Node 22.24.0 在 Linux 执行 node scripts/ci/release-compatibility.cjs，37 项通过。行情、权限、恢复、回放等 352 项隔离用例通过。未对生产签收。
- 仅由所有者按原授权发布流程操作。先在独立目录以 Git 候选 SHA 和原打包脚本 verify 核验 runtime 包及清单，保留当前运行版本、原签名包、配置和完整数据备份并验证恢复。先在隔离实例禁用外发及真实账户，使用原只读登录，在上述路径核对同日名册、池、个股与证据。包不含联调代理、会话、历史行情或密钥。无同日档案时页面应缺数，严禁复制预览凭据。远端检查、签名、身份及原发布门禁未通过时不得切换。
- 回退先停止使用独立页面。若已装后端，沿原流程停写排空并另存新增记录，用更新前核实的原签名版本整体恢复程序，避免新旧混用。保留数据和配置，先在空目录核对备份及新增记录，再验版本身份、账户、历史、通知流水和权限，确认无重发后恢复。不得用开发基线覆盖现场数据。仓库可对独立提交执行 git revert，经同样回归后再发布。

## #168 · 2026-12-17 增量隔离复验

沿用上节独立路径和原签名、权限、停写、备份及回退流程。此次前后端和 src/core 必须同版本，未迁移数据库。只读身份不展示持仓及模拟盘推导标记。无原时点的资金不能参与评分，可能减少可判定样本。核对涨停复盘与收盘差异、切换历史日及股票、断网重读、档案忙后恢复，另以隔离编辑会话核对专属工作区。Linux Node 22 发布兼容检查通过。无正式入口切换或生产操作。回退本次增量的开发参考为 3b3de5d，现场仍须回到安装前实际核实版本。

## #168 · 2026-12-17 浏览器缓存与历史导航

以 scripts/sw-cache-version.js 按原规则更新缓存摘要。未切换入口、权限、版本、存储格式、更新器或签名。核验同版资源，使用独立页面执行市场摘要、日线历史翻页及返回、未完整年线和重新载入，确认不残留旧日期简析。恢复时沿前节用现场原包整体回退，复核 Service Worker 实际接管版本及缓存内容，客户端不得混用。Windows 实机仍待核，隔离 Linux PowerShell 已执行包装器用例。

## #168 · 同一名册统计与隔离恢复

本批 em.js、server.js、src/core/market-batch-evidence.js 和独立页面须同版。新统计为可选字段，无旧数据迁移。缺少回执时显示待验。原包验签、停写与恢复门禁不变，沿上节回退，不得仅替换行情文件。原灾备脚本在隔离目录加密再解密，恢复临时身份、统计、学习历史、全市场和复盘快照并逐字节核对。错误口令、非空目标和篡改验证均拒绝。无现场账户或通知流水，现场恢复与回执未签。不得将隔离素材随包分发。

## #168 · C12 只读诊断

随同版本发布请求治理器和 Muse 页面。新增统计仅驻进程内存，重启重建，未改变限频、熔断持久化和 15 秒时效。兼容旧诊断缺字段。独立路径打开检测中心，展开每个来源，核对无样本时完成率与时延不报零。沿前节整体回退，复核原冷却状态，禁止清空限频文件。

## #168 · 只读争用兼容

隔离页兼容原板块归档的 422 WORKSPACE_BUSY，未改变原接口状态、权限及服务端任务队列。按原流程回退。复验同时打开 C26 的两种屏宽并检查后续读取，缺档与读取失败分别保留，未做外发。

## #168 · 2026 年休市表更正

如使用外置交易日历，仍以该日历为准，需单独核对 2026 年休市安排。内置回退表新增三个工作日休市。原启动逻辑 markNonTradeDaySamples 可能把这些日期误留的学习样本标为 void，发布前必须留存和核验学习历史原件及完整备份。在隔离副本比较受影响日期、均量、样本和下游判断，不得用新结果覆盖旧封存。回退时同时核对学习记录变化、安装后新增样本和缓存，不允许直接还原旧数据覆盖增量。沿用原签名与授权要求。本环境未部署生产或操作现场学习档案。

## #168 · C16 换绑与模拟账本查询兼容

仅独立分支。保留 POST 和原权限，新增同一路径 GET /api/research/order-account 供编辑身份读取 pool 或 pre，view 只允许 read、reconcile、audit、risk-evidence-status。禁止转发凭据到 URL，代理不得缓存。新页面与服务同版使用。只读预览不开放写入或外发。两个 fayo 浏览器脚本只用于临时测试环境，需要本机已有 Playwright 与 Chromium，不能指向生产。不引入数据迁移。回退时恢复上版 server.js、nova 资源及匹配的 sw.js，清除旧页面缓存，保留账户和审计目录，不用旧数据覆盖新增流水。

## #168 · 日线显示口径

基线 1634e15。仅调整 chartSeries 日线展示和隔离 Muse 历史详情，不写回缓存，不改策略或交易门禁。旧版本客户端需要能处理未知涨跌额和振幅。回退恢复同一版本的 stock-measurements.js、muse-live.js，重启隔离服务，刷新页面后核对日线，禁止覆盖实盘数据。

## #168 · 全市场名册回执扩展

兼容原字段。只在原始批次和同一名册具备时展示对应统计，禁止用收盘替代盘中。原 15 秒、策略风控和生产权限不变。回退恢复 7002b2a 的 em.js、market-batch-evidence.js、muse-live.js 和配套回归脚本，重启隔离进程。不覆盖名册或行情快照。此前版本缺少同时点冲突防护，回退后停止依赖该路径的正式判断。

## #168 · 进化诊断与长任务状态

以 790baa2 为增量基线。保持 package-lock.json 以及诊断实现依赖完整，使用匹配版本 Node，部署前核对 diagnosticImplementationManifest()。原 adaptive-market 与 complete-run 的请求路径增加 job=status 只读查询和 job=cancel 显式取消，仅同一编辑会话且标识匹配可取消。无新增定时器任务或持久化表。切换前排空原 worker。回退应同时恢复 server.js、src/server 相关任务模块、nova 模块和配套测试，不动研究原件。旧页面不能确认后台任务结束，重启后不从缺失状态推断已完成。

## #168 · 同日原始单位和零成交分类

基线 9acb65b。/api/state 新增 exchangeListing.quotes.measurements，同一快照按来源衍生，未增加轮询、数据库迁移或供应商请求。隔离页 /nova/muse-live.html 核对八项统计和零成交代码。旧后端无字段时不展示统计。回退同时还原 exchange-roster.js、stock-measurements.js、muse-live.js 及相关测试与交接文件，不重写行情或历史。回退后需人工排除零成交和撤回记录，禁止当作实时行情。

## #168 · C03/C38 原路由复核

2379e37 后新增 closeSession.archiveOnlyRead 能力标识。新版 Muse 在六个既有 GET 路由读取 archiveOnly=1 全板归档首屏，沿用 /api/v6/matches 分页及 /api/opportunity-radar/receiver 当前身份设置。旧服务不提供标识时不启动比对。前后端同时更新，避免路由落到未支持归档参数的旧服务。回退一起还原 server.js、src/core/v6-matches-snapshot.js 和 public/nova/muse-live.js 与配套测试文档，清除旧页面缓存重新打开。没有改变快照文件格式，不覆盖已有业务档案。回退版全部命中分页仍缺日期。

## #168 · 雷达历史与设置校验

54c99c3 后保持原接收配置路径与格式，服务工作线程资源摘要为 d64122c1a96e。切换前备份受保护的 receiver-preferences.json 及原信号档案。非法角色结构、非字符串或重复代码会显示不可用，先核对原件再从已验证的同账户备份恢复，不清空或覆盖历史原件。回退同时恢复机会雷达服务、Nova 原雷达组件、隔离页脚本、public/sw.js 和测试，重新装载页面，保留原价位观察和通知记录。没有切换生产版本或启用真实通知。

## #168 · 四指数回执

基线 356b347。复用 /api/reference-indexes 及既有并发合并，按用户展开读取。原接口增加 rejected 分因、禁缓存和错误脱敏，无持久化变更。服务工作线程资源摘要 c50a70ddd498。回退同步还原 server.js、public/nova/market.js、muse-live.html、public/sw.js 及相应测试，核对浏览器加载版本。旧实现无法隔离指数错码和同批异价，回退期间停用该单源作为判断依据。

## #168 · C14/C15 安全页
从 b388409 升级时同步 server.js 和 public/nova/operations.js。无存储结构变动，升级前私下备份 access.json，禁止将其放进交付包。签码须指定 edit 或 view。仅旧编辑改密调用保留省略身份。回退到 b388409 前暂停设备审批和撤销，旧版可能误批准或撤销多个设备。保留最新撤销记录，禁止恢复旧授权文件来回滚代码。

## #168 · 股票池异常、研究回执及私密通道
基线 4adf124，服务端、nova 及 sw.js 摘要 f1c40e93fc2e 同步。无存储迁移。回退按同版代码恢复并刷新脚本缓存，保留用户设置、模板和投递历史。回退后旧端可能把股票池失败误报为零，不得以此替代风险核对。回退前后均先查询投递流水，未知时禁止自动重发。正式入口及线上环境未切换。

## #168 · 洗盘观察只查已发布记录
从 c366107 同版更新 server.js、nova/muse-live.js。旧后台不识别 publishedOnly 参数，必须先升级后台再启用新版隔离页。回退先恢复 c366107 的隔离页并确认客户端退出旧页面，再回退后台，暂停从网页主动查询洗盘接口，防止旧服务读时触发通知。无数据迁移，保留原档案和纠错流水。

## #168 · C03 降级保护
f0e5d6e 后独立预览只访问专用只读路径。配对更新 server.js、public/nova/muse-live.js，隔离编辑代理仅允许该路径 GET。旧版无端点时显示不可用，不降级到主动扫描。回退直接采用 c366107，先切回页面，避免暂用 f0e5d6e 与更早后台混搭。

## #168 · 51cb554 后日线及证据回读
隔离环境同步 em.js、server.js、核心日线和研究工作线程，未迁移存储。保留原始缓存与研究审计文件。回退用此前已验整包和原数据目录，避免单退工作线程或投放历史校验失败的 51cb554。未切换线上服务。正式投放仍由所有人操作。

## #168 · 077c6d5 后量化时效
同步 server.js 和 src/core/candidate-scan-coverage.js，无数据迁移。仅隔离验证。若异常，暂停依赖该排名的下游，保留历史与审计，按原机制回退完整受测版本，注意旧版可能复用过期排名，不得据此推送或交易。未上线、未切正式入口。

## #168 · 55455bb 后动量和等待态
依赖同版核心行情模块，部署完整工程，旧客户端不得将空计数转为数值。隔离用例通过，未上线。若回退，须同步停用受旧缓存影响的正式下游，按原流程保留审计与行情时钟，等待新批次。

## #168 · 98491db 后研究证据链
同步 server.js、risk-evidence-view、linked-intelligence-job、nova/muse-live 和 research-extensions。原始记录与权限不迁移，回退用上个已验证完整包，清理静态资源缓存，注意旧版风险页可能把过期记成未知。隔离只读预览无真实发信或策略准入授权，仍由本人决定投放。

## #168 · 9947703 空目录恢复复验
本次只补 tests 和 #168 投影，应用包仍用 9947703（SHA-256 fc0f1dc8a89fa4120b246afb72509076e48d1832debcfff93a462309fb1d0b23），无需变更运行程序。测试用临时目录，未操作实际数据目录。回退仅撤销测试与投影，不覆盖用户数据、通知凭证或生产记录。

### #168 · REVIEW02/05 隔离复核
基于 75cccf1。只读联调页、em.js、server.js、src/core/kline-read-pagination.js 一并验证。隔离环境检查缺换手率不报零、历史无效日期在读取前驳回、原池板位和筛选回退一致。无数据迁移。失败时停止隔离实例，整体还原 75cccf1 并复核原行情档案，旧版缺值有误报风险。未切正式入口、未部署生产、未实发、未接真实账户。

### #168 · MD23/24 量价读数
9f2523f 上仅修改隔离 Muse 读数及证据说明，未改原行情、策略、正式入口或存储。隔离复查成交量与换手倍数分列和历史日期切换。如失败，恢复 9f2523f 的 public/nova/muse-live.js 并刷新缓存。未部署，未触发真实通知。

### #168 · 工作区受保护请求隔离
4699616 后修改 src/server/research-workspace-job.js，复验同参普通读可合并，带提交授权的并发请求不得继承另一调用方结果。无数据迁移。恢复时停写、排空队列、核验快照并整体还原 4699616，重启后保持相关写入关闭直至重新验证权限隔离。未改正式入口，未部署或对外发送。

### #168 · 行情诊断冷却
基于 f206ed3。默认诊断传输复用原供应商限频和冷却文件，沿用原权限和路径，不删除或重置冷却记录。回退时关闭独立诊断，整体恢复 f206ed3，核验受限来源仍处冷却后再开放普通采集。未切生产，未发真实通知。

### #168 · MD09 进程内故障暂停
基于 1a6bf54，market-request-governor、public-market、独立 muse-live 及关联测试。检查 C12 传输故障、上游冷却与恢复分列。停止隔离服务、整体退回 1a6bf54，原持久冷却和全部档案原样保留，回退后暂停故障来源直至复核。未改正式入口，未部署，未实发。

### #168 · 东财分页与本地熔断兼容
5f391a3 后只变更 em.js 及测试与记录。隔离核对完整页、重页、短页及上游明确拒绝。不要单独部署 5f391a3。若需撤销本批，停止采集和写入并整体恢复 1a6bf54，保留原数据和持久冷却，复核来源状态和快照日期。未改正式入口、未部署生产、未实发。

### 2026-12-17 #168 C37
仅隔离 /nova/muse-live.html 编辑且完整读取时显示案例依据。未部署。无需改库、权限、调度或发送开关。所有者如需回退，整体恢复 8d3be0d 静态资源及配套服务，刷新 SW 后核对双角色日期切换和只读权限。

### #168 C09 / MD23 · 12/17
7d4fa6b 包后增量。仅隔离风险视图编辑身份读取既有飞书配置，不授予权限、不触发发送。旧逻辑审计脚本与真实换手缺值口径同步。未部署。回退整体恢复 7d4fa6b 并核对只读身份零请求。

### #168 MD26
仅隔离验证，未上线。回退 13173f4 须保持信号和外发关闭，该版存在换手缺值加分问题。不得以新版本重算覆盖原冻结结果。

### #168 C38
仅隔离 Muse 引用已有涨速组件。未新增外部请求、授权、推送或开关。未部署。回退 693dff8 需整体还原并刷新 SW，复核只读权限和机会历史。

### #168 MD36
仅增加重点股快照诊断和原组件展开详情，不修改正式入口、信号或交易时钟。尚未部署。回退恢复 a783698 全套，清理旧 SW 资源，复核两权限和日期切换。旧快照无诊断时显示无法判断。

### #168 MD36 监控拒绝归因
仅原批次和监控间传递本轮拒绝原因，未改持久格式、调度、交易、通知和额度。未部署。回退 ea27259 全套并刷新 SW；该版部分已过滤报价会显示未返回，不能作为来源质量依据。

### #168 C12
仅原重点批次观察与隔离组件，未改采集额度、原交易门槛、权限或策略。回退恢复76d4fb4服务与静态文件并刷新页面。内存窗口重启清零，未采样应显示未知。未部署生产。

### #168 FN070/072
仅新增50a208e临时实例验收记录。未改变入口、账户或运行包，无迁移。原回退76d4fb4。

### #168 FN023–026、028–031、034–039
基线5a60ee2，原运行包50a208e。仅资产申报及模拟盘维护路径、现有 Nova 表单和回归。未改认证、发布、网关、策略、阈值或正式入口。持仓文件可选 costObservation 仅描述锁仓时申报成本。调用方维护模拟盘需明确 pool/pre，修改本金传整数元。回退按原流程停写、保留最新申报/快照、模拟盘权威账本及配置，恢复原整套程序并重载，核对两账户开关及资金，旧版不显示申报成本依据，勿使用旧版快捷锁仓和重置。生产未切换。

### #168 C28 FN042–045
253828d 基线。模拟账务接口仅收字符串账户标识，成功回执增加 accountId，配套 Nova 同步核对。未改权限、阈值、账务格式、入口或发布流程。不可混用新客户端和旧后端。回退需保留最新权威账本与权益事件，一起回退程序及静态文件至253828d，刷新后核对账户和版本。旧版缺少重复结算回执与严格标识校验，回退后先暂停相关写入。无生产部署。

### #168 C26 FN078、SYS03/07
基线43a53f7，观察任务、存储及原入口表单内校验。未改鉴权、原策略、交易、通知或发布流程。无迁移，不重写历史。回退先排空旧任务并备份原始观察、队列、研究记忆及所有者配置，恢复43a53f7整套程序，保留已封存历史并核哈希，回退后暂停自动采集直至完成身份和时点校验。未部署生产。

2026-12-17 · #1147 C22 · 仅供所有者核对，未部署。应用及 nova/research-extensions.js 同步更新。编辑启动历史评分须 POST /api/backtest，GET /api/backtest/result 只读，结果及编号在进程内，重启前保留必要记录。旧调用方需先核方法，不可重放写请求。回退时停新作业并等在途结束，保留账户、流水与历史目录，恢复 3c25f4b 应用和静态文件并清浏览器缓存。该旧版可能错认旧结果或在换手缺失时失败，回退期间暂停该研究动作。原入口未更改。

2026-12-17 · #1147 C29 规则证据。未部署。所有者回退须同时恢复 dcfdc94 的 server.js、src/strategy/research36*.js 和 public/nova/research.js，保留归档原文件及账户流水。浏览器清缓存后核对版本。旧版可能接收错股导入、漏查过期指标，回退后暂停36规则导入及研究比较。无数据库迁移。

2026-12-17 · #1147 后台监测。未部署。server.js 与 src/core/runtime-trace.js 成对更新。所有者回退应停止当前实例，保留数据、账本、队列和通知流水，恢复 876f936 同版服务与资源，避免双主并行。旧版可能看不到后台子回调拒绝且日志可能含异常原文，回退时限制日志访问、人工复核失败记录。未改策略、权限、告警发送或任务周期。

2026-12-17 · #1147 六条件与行情过滤。所有者回退应整版恢复7fca875，保留既有扫描归档和模拟盘流水，清静态资源缓存。新字段为可选，旧归档无获利盘依据时不回填。旧版本可能误舍入比例，回退须停用相关显示作判断依据。未修改正式入口或生产版本。

2026-12-17 · #1147 · 取代7fca875及bf2700c交接，两版不满足历史绑定校验。未部署。所有者须整包替换，server.js 与 runtime-trace.js 不能拆用。需回退时停止当前实例、备份现有私有数据及通知流水，整体恢复经核验的876f936应用和资源或本人原稳定版本，清缓存后重新核对。旧版需人工查调度异常，暂停并发源码保存。当前版本仅新编辑器提交expectedRevision时防旧版覆盖，不能保证旧客户端或多进程并行安全。源码汇总不能代替运行包或私有数据备份。

2026-12-17 #1147 C03 · 仅隔离。只读查档使用 GET，编辑 POST 不允许 archiveOnly 和无效条数。程序与 Nova 静态资源按同版本交付，无存储迁移。回退至 e213b93 整包，清理静态缓存，回退后仍须防止旧结果残留。未上线。

2026-12-17 #1147 · C35 隔离验证。原发布接口须显式提交 files 名单，旧前端缺 files 时拒绝，须和两端静态资源、_release_api.js 同版更新并刷新缓存。上线或回退均须所有者先停用发布执行器并人工核对在途指令，禁止重放。回退至 e213b93 或 1e09096 会恢复空选扩大至整批的缺陷，须保持发布功能停用。无真实发布、交易或通知。

2026-12-17 #1147 · C04 与全屏图。原发布路径未动。静态资源需含 public/nova/auction-review-summary.mjs，并和 app.js、market.js 及 Muse 文件同版。切换前须另存 auction_log.json 及 durable/auction_log.json，运行包不含用户现场记录。主档保留最近1500条，镜像保存跨窗口历史。回退仅限所有者停写核对增量后整版恢复，b0a17ff 旧版会错误截断，勿直接用旧版写入已恢复镜像。旧发布脚本 DATA_FILES 尚未核准，不签跨环境迁移。

2026-12-17 #1147 · 六条件快照及历史因子门禁只在隔离分支，整版部署时 BO 与 WEB 的 historical-session.js 须保持一致。历史报告不重写，旧报告需复核因子时点。退回16e093a前保留归档与审计，暂停旧版可能回写过时快照的扫描及研究，未切换正式系统。

2026-12-17 #168 C38 · 仅隔离 /nova/muse-live.html，沿用原版服务端编辑鉴权。GET /api/opportunity-radar 的 strategy-cohort 与 next-session-review 仍限编辑，外部只读入口不开放。回退时三个 Nova 脚本一起还原至 b60fe3b，旧版暂停从顶部进入雷达证据，不以精简界面缺项证明零值。无数据库迁移，不发布生产。

2026-12-17 #168 FN105–109。自 16e093a 起至 6d77b0a 旧包恢复资源哈希不符，b0a17ff 旧控制器亦不符合原基线，均勿部署。沿用 dev 冻结恢复资源。禁止通过旧版恢复页进行发布或竞价判定，旧版批量省略文件将被服务端拒绝。Nova 研究前后端配套更新，显式空列表或非法范围拒绝，无代码参数的查询才使用默认缓存。回退仅用原已签版本、停用相关研究与发布写操作，保留盘后归档，不降级权限检查。无生产切换。

2026-12-17 #168 C31。隔离编辑实验复用原研究工作器和日历，commonWindow 仅适用磁盘账本，默认不启用。回退至 53fc883 时停用联合账本和不能核实股票归属的缓存，保持原始档案。新指标证据随 BO 与 WEB/vendor 共同回退。未变更正式入口和原策略阈值。

2026-12-17 #168 C37 仅联调页面及原市场风险读屏纠正，无存储迁移。回退到 3125f8d 后禁用来源池直接跳转的复盘判定，须通过顶部涨停池检查；旧版空候选零风险无效。保留原入口，未执行生产操作。

2026-12-17 #168 原账本历史执行价格修正。前端、两个账本、历史执行门禁、服务及适配器同版。回退 d10666a 或更早版本时必须停用历史成交研究，其调整价标记可丢失。隔离此前模拟结果，保留原证据，不作为收益或学习依据，取得可追溯未复权日线和历史状态后重新核验。无数据迁移，不改变生产。

2026-12-17 #168 同版恢复 market-breadth、quote-observation-view、研究页面与 sw.js。无存储迁移。回退 bd63a44 必须停用依赖时效的市场环境判断，旧版将过期行情算入宽度条件。检查脚本 node V6_BO/scripts/sw-cache-version.js --check。未上线。

2026-12-17 #168 MD13。只读联调版同步 em.js、原分批证据、行情与雷达、详情及前端缓存。回退 b1cc918 整套时恢复东财等待汇总，停用依赖新逐批时点和报价编号的验收结论。保留原归档和退避记录，无数据迁移。仅所有者操作，禁止自动生产切换。

2026-12-17 #168 MD01 仅校正来源审计。沿用 7c27fb2 验包与回退，不开启 iFinD 及异动订阅。

### #168 FN112–114
仅隔离只读验证。后端逐票风险与原 Nova 研究报告一同切换，无架构迁移。退回 bf20a00 须停用研究决策判断，旧版会在整体达标时误接纳单票超时。检查同日源时点、逐票年龄、交集及拒绝原因；旧缓存不能用作实时证据。

### #168 MD14 EV11
仍限隔离验证。原接口加可选批次和本地异动发布时点记录，无迁移。回退24c3e55整包后C12不显示分批回执，旧版策略和雷达的历史批次命中不能作发布时有效命中，继续停用实时发布。

### #168 ACT13 REVIEW06/07
隔离只读。恢复14d960a整包时搜索缺过期提示，迟到日线不自动重核，部分待判角色依据会不可见。禁止将该版本搜索观察价用于实时判断。无需数据库迁移。

### #168 ACT14 MD30
隔离只读，前后端与服务工作线程同版。C40仅展示截点已知交易日历，休市仍允许查询历史档案。回退5581e27整包后跨日须重载，组合研究覆盖率不可用作行情质量依据。无数据库变更。

### #168 ACT15 C10
保持 V6_ENABLE_OFFLINE_ORDER_API 默认关闭。若此前已用独立离线API，在副本用原选项只读复核v6-offline-orders.json，非整分旧命令可能拒绝重放，原件保留，不重算后覆盖。回退e55cde5整包后不要启用离线成交，旧版可能舍入越限，C10同屏显示两账户。未改动正式账户和交易入口。

### #168 FN082 / FN083 / FN086 / FN087
仅限本人隔离验证。保持 Muse 预览只读，研究写入仅在临时编辑目录验证。无冻结成员与行情证据时不得以现时板块替补。回退使用上一独立运行目录和对应静态资源，保留历史归档原件。旧版联动观察可能忽略输入代码，回退后停用该动作。

### 12/18 北京 · MD11、MD12
仅在隔离副本验证。回退到 1a3d12f 或更早版后禁用跨版本当前价核验结论，旧版可能按发布时间展示较旧报价或遗漏被缺字段包遮挡的冲突。保留原始收件及冲突记录，不以新版替写旧记录。

### 12/18 · 本地隔离验证
本批未通过远程发布门禁，不得以本包替换生产。新建空目录核对SHA256，保留用户现有私有数据，原运行目录不变。回退先关闭隔离进程，恢复上一独立副本，检查服务端与页面版本一致。退回13873c3后停用第14池模型份数结论，旧界面可能读取第13池数量。不得从旧包恢复凭据或以临时学习库覆盖原始档案。
C09 无存储迁移。回退 b6d425d 时保持原模拟账本不变，清除浏览器静态缓存后复核版本，旧版无集中度面板。
12/18 仅隔离验证。退回 de820a6 必须同时退回服务端和静态资源并清缓存，暂停使用跟踪收益、复盘收益判断；旧版缺少冲突及时点防护。没有数据迁移，不覆盖历史。
12/18 行情冲突修复无数据迁移。回退47db286后不可依据同秒重复字段或同轮冲突恢复判断实时有效性。
12/18 仅隔离服务验证，无数据迁移，回退0a1eed8时停用跨批次雷达结论。
12/18 仅供隔离复测，无持久化迁移；整体回退上一独立目录，旧版不能核验量差原值。17a9818 未通过原验收文件绑定，请勿发布旧包。
12/18 POOL02 只在隔离环境同版更新前后端，重启后核对名册摘要与排名前剔除数，旧档缺证据保持未知。无存储迁移。回退至 996d48b 独立目录时暂停使用量化排名与空池结论。
12/18 SYS08 隔离复验须同步 client.js、muse-live.js、shortline-host.mjs、服务端工作区及服务工作线程。无需迁移。整目录回退 dff5c88 后避免连续切换研究工作区，旧版双层退避可能延迟。出现 WORKSPACE_BUSY 需核对最终读回，禁止补发写请求。
12/18 MD12 MD14 MD16。前后端整版同步，重启清空临时补价缓存，旧回执无名册摘要保留未知。回退到 b90d58b 时停用跨轮补读和独立当前报价判断，无持久化迁移。不得替换真实档案。
12/18 停用 b6d425d、de820a6、47db286、0a1eed8、17a9818、996d48b、dff5c88、b90d58b、d9983d0 这一段源码的旧包（已定位到8个压缩包，0a1eed8仅列源码）。切勿将其用作安装或回退。恢复控制器原批准 SHA256 为 69b8d0490c5220652ecdca2f2a81205809b8bfb42f87db438faf2711f023f7a9。仅整目录回退至原已验证签名安装，保留原运行数据，不混用历史脚本。
12/18 SYS08 C23，原工作区普通对账读取按需加载，只有 GET 遇明确忙拒绝可重试。前后端同步，未迁移账本。仅供隔离核验。如需撤销本次修改，整目录切回 921be57 隔离包，旧版人工样本繁忙时须手动重读。生产仍限原已批准签名包。
12/18 MD02 仅隔离包候选。新版同花顺 windowLimitCount 为统计窗口内板数，limitUpCount 只给明确连续数，旧档不重标。隔离回退可用7503f13，禁用其同花顺板位判断。未改生产、入口、阈值与数据格式存量。
12/18 POOL07 C37 板位与主线只读核对。无存量改写，保留强势非涨停股显式0板。仅限隔离，整目录回退至已核验7503f13，回退版不得用于同花顺板位或主线排名。旧发布脚本缺席不得临时恢复。
12/18 SYS17 POOL13 仅新隔离目录。原ztpre.json不迁入试验库。新增throughDay只记录已消费标签日期，旧prog仅行号时保持待核，不可回推或删档。回退仅可切回独立目录，封存增量，禁止让旧版续写新库；2288a31仅用于只读对照，禁用旧涨停前学习。原生产入口未变。
12/18 SYS01 SYS02 仅隔离。无存量迁移。调整交易日探测与复盘档案展示，旧45fa49a只允许离线核验，不能使用该版的空日探测状态。切回独立目录前停写并封存新流水。

MD13 分组判定仅在隔离环境验证。随同一版本发布 server.js、行情批次模块、策略观察模块和 muse-live.js，回退时整体恢复前版 c77d1db。无存储迁移，不改变扫描周期或通知配置。

MD07 更新 em.js，不改配置或数据。隔离环境回退至214c4cf会恢复已知补价丢失问题，禁据此判实时覆盖。

C12 诊断同时更新 diag_snapshot.js 和 public/nova/muse-live.js。旧包722b104不具此证据，回退后禁止把财报更新时间当源时点。未改正式入口。

C15/C16 基线 7847c3b。仅 Nova 设备和安全设置的证据展示及异常阻断。未改密码、设备、签名、认证接口或正式入口。g204 36/36，隔离双角色双宽度正常、零值与冲突复测通过。不发码。回退整版至7847c3b，旧界面缺剩余期限及脱敏交叉核对，不据其确认账户状态。

日线校验批次以 13cf901 为基线。stock-measurements、quote-observation-view、muse-live.js 同版本交付。g208 127项与 price208 联合档案复核。无策略、资金阈值或入口变化。回退至13cf901须禁用未确认日线的量比及学习参考。未上线。

停用 4e68f87 包，缺盘后支撑压力和收盘量比。修正版只在已收盘、同日同票同编号的复算层恢复显示。回退须使用已验证基线，禁止使用 4e68f87 或将 13cf901 的晚到数据作当时信号。SYS49 测试计时变更不涉及生产认证、接口或超时配置。无实际部署。

STR08 MD24 仅隔离核验，00bd302 包未包含本轮日线可知时间及撤回拦截，不能用于策略签收。无表结构修改。回退时停止受影响的信号判定并保留原始时点和撤回记录，勿从旧缓存恢复受影响判断。

STR08 R06 仅隔离，禁止将 659777b 单独用作雷达回退版本。保留原 61/80 根窗口及 15 秒时限，发布前仍需自然盘中和完整回归。

C38 R06 仅隔离，服务与机会雷达静态文件及原 SW 哈希同步核验。回退时保持外发关闭，旧版需禁止跨日雷达判读。未改变生产入口。

EV15 STR08 仅隔离。9228a21 及先前版本不用于三日资金判定，回退保留原始接收时点、证券和修订流水，暂停该判断直至重新核验。无生产变更。

8fc3e89 仅隔离核验，runtime ZIP SHA256 0f3affa8ebbe7d83388ebb58db62c89adf7aae79f412a27d7ef37a4bf8834426。独立解压读屏与工程验证不构成上线许可。受测代码与后续台账补证分开记录。

C03 POOL12 仅隔离。需配套更新 server.js、fund-history-cache、command-selection-view、opportunity-observations 和 Nova 资源及服务工作线程。隔离预览只读允许 selection-command/context 的 days=1至10 或既有条件读取及 opportunity-radar 的 market-frame 日期查询，禁止写入和真实外发。回退停用旧版趋势资金判断，保留原始流水。未切生产。

POOL01 C03 仅隔离预览。共享展示快照新增可选 candidateProof，仅为扫描范围证明。旧版不能识别有效空池，切回前保留原档并禁用旧版精选池判定，重验当轮扫描和页面。SYS49 回放只用隔离合成样本，禁止写入真实历史。

REVIEW12 MD26 C37 仅隔离。配套 server.js、nextplan.js、fund-history-cache、Nova market.js 与 muse-live.js、sw.js，未改正式入口或阈值。旧包 93e50b6 不用于次日计划、零流向或主线成分缺失判定。回退保留原始快照，禁以历史区间参与。未作生产发布、发信或交易。

MD02 MD07 MD09 仅隔离 em.js 与 server.js 同步。058f1cc 及之前禁用于备用源异常下的全市场判定。回退时暂停相关判定并保留主备回执及原名册，重核无越界、冲突、重复请求后才可恢复。未切生产。

C06 MD11 仅隔离 Muse 的 muse-live.js。旧版 f410234 及以前不据独立简析作同股同日判断。预览保留原始 K 线，简析与图表冲突或接口故障须单独核验。未改正式入口。

### #168 隔离整合回归 2026-12-26

整合基线 a846db3347735896dd44eb0e9f4457e0cd351610。发布入口、身份、授权前检查、存储和生产回滚流程不变。仅在候选与 CI 内固定诊断指纹对应的 Node 22.23.4，保留两亲本和 WB126 历史服务端登记，单独核对凤凰服务端及 25 文件策略指纹。Linux 回归逐文件保存失败，缺项、重复、独立 HTTP 失败均拒绝放行。两项执行器负控通过。未授权发布，不执行生产操作。撤回本批用 git revert 对应修复提交，恢复原执行器后仍须人工核齐全部回执。

### 2026-12-26 独立逻辑审计候选 FAYO-LOGIC-2b95326e
仅隔离分支，基于 #1151 的 2b95326ef37203ebb36bd76e149c5eee000f1372。差量涉及 C20 渲染、研究净损益与试验预算、日报差分、模拟权益、观察存档、行情锁和通知容量。未修改发布入口、身份、凭据、正式策略、部署或数据。已在临时目录和本地 HTTP 复现，旧分币测试重复使用同一权益原件，与防重复入账冲突。基线 CI 未通过，禁止发布。复现与限制见 docs/validation/fayo-logic-20261226/。未接入可直接弃用，隔离验证回退到上述 SHA，保留原始账本、观察和通知证据，不回写历史。运行时若有残锁应先人工核对。

独立候选后续至 8abf9361 增加 C19、总市值软偏好、流通市值精度、原始回执一致性、行情和风险时点、跨年、手续费与影子回滚保护。原发布入口和正式身份保持，未触及远端运行环境。临时服务 HTTP 和发布兼容通过。WB129 受影响 84 条仍失败 16 条，低开与模拟分币原合同有冲突，不合并、不部署。各次指纹与回退路径见 docs/validation/fayo-logic-20261226/README.md。原学习冷恢复凭据保留在 2b95326e 和 90a8143f8 提交中。

### 统一接管 2026-12-26 #1151
基于 2b95326e，吸收独立审计 03a940ac 及后续修复，供统一候选联调。发布入口、发布权限和线上状态未改变。业务差量、双恢复、冻结清单逆向校验与未验范围见 docs/validation/fayo-unified-20261226/。出现问题以 2b95326e 为前一候选对照，保持历史账本和通知原档。未合并或安装，待统一回归。

### #1151 前端构建一致性修复
30fe4d0f 的前端构建校验发现分价计算对应的 analysis.bundle.js 未同步。用原构建命令重建，仅更新该产物。验收判据不变，Windows 与浏览器记录各自绑定实际提交。

### #1151 首装、账户、历史读取与模拟盘
基于 220b7c97。首装前检查更新不创建恢复目录，升级演练失败释放进程及事务锁。过期授权按原时限清理，不放宽有效限流。盘后复盘复查时点与文件权限，只探查已登记的价格文件。模拟盘读取按同一响应时点核对冻结及可用资金。升级前停机备份私有目录，异常时保留事务日志并核实是否已有新增流水，禁止覆盖新账。原冻结证据及门禁保留。

同批修复 L21 对封板、炸板截面和获利概率的混淆。隔离模拟测试复用推进时钟，区分建仓与观察时点，保留盘外拒绝、账本不变、持久化失败回退等断言。生产交易时钟和执行规则未改。

### #1151 单所有者、模拟账户和行情显示修订（北京时间 2026-12-28）

基线 `0f37b1c235cc1e4b01b81a15ae43fc931bc6b6c0`。保留原程序发布入口、鉴权、私密恢复、外部版本锚、停写备份和回退流程。没有改生产配置、数据库格式、发布权限或网关。仅在隔离目录使用测试账户和合成行情。

- 云档案沿用既有请求号、全局版本与账户版本。拒绝数组名称、非字符串请求号、超额新增记录和过期账户覆盖。重复请求先核原回执。客户端拒收错版或授权已换的回执。若旧事件格式异常，保全原件，先隔离复核，禁止重置或自建账户。
- 本机模拟账本在原锁和原子替换前重验连续交易区间、报价时效及订单时钟。未引入新账本。申报资产簿的新增和清空校验原版本，冲突时刷新后复核，结果未知时禁止直接重试。
- 凤凰仍取原接口。核查证券、同钟冲突及撤销，保留入选原价与行情价格边界。全部命中按原游标核计六条件，未完成的计算保留缺口。更新原离线外壳缓存。旧设备审批路由仍拒绝。WB123 读取 #1150 板块原件，当前同日规则由 fayo-same-day-board 单独验证。WB124 对原始路由集合验证精确增删。未更改诊断、信号及服务端冻结值。
- Linux Node 22.23.4 隔离测试中，CAS 86/86、鉴权及账本 70/70、模拟关联 857/857 分组通过（存在重合）。连续竞价前、午休与收盘边界拒绝，最后合法毫秒保留。原诊断实际依赖 459 个，paper-application-service.js 内容变化。冻结 456 与正式发布门禁待解。Windows 可见首启、正式数据与回退仍待核。
- 升级前停写并完整备份原卷、配置、设备凭证、模拟账本、云档案事件与可信锚，保留旧安装包和校验。隔离还原核版本、余额、持仓成本、交易、回执和撤权；校验失败停用。回退先停写保全新增事件，隔离验证旧程序可读同一最新权威数据后再切换。不可读时保持停写并对账，禁止用旧快照直接覆盖新增记录或恢复已撤权凭证。

#### 同批隔离启动及写入复审

在 882e378e 的解包控制器正常模式注入只记录并拦截外连的测试护栏，发现只读桌面仍尝试请求行情。修订原市场请求治理器，在 V6_LOCAL_READONLY_MARKET=1 时于预算分配前拒绝，错误标识为 local-readonly，不登记虚构的供应商状态。另拦截独立的 Python 名册补抓，允许读取已经存在的本地名册。仅约束只读模式，不改变已授权采集端的调度。单独验证启动路径时网络尝试从 15 降为 0，测试拦截本地任务工作线程，不能据此保证全程无外连。首次试装仍须在外网隔离、回环可用的环境完成。

云端新写入须在原账户版本上恰好递增一，旧事件读取和原请求重试仍走原路径。账户版本跳变经原客户端拒绝，刷新后连续版本可写。模拟盘权威文件发布前比对原报价，拒绝在落盘期间被改价、撤回、换股或改变交易资格的输入。新增反例修前失败，修后行情治理和历史回归 93 项、名册 1 项、模拟报价提交 40 项、CAS 88 项分组通过。恢复和回退沿用上节，同一历史卷先校验，禁用不匹配的版本。保持冻结检查的原基准。

#### Windows 独立安装的旧配置拦截

153f6d47 解包复测中，同步已关闭但旧上游地址和令牌仍存在时，副本启用原发布轮询且本机应急恢复不可用。合成测试由额外护栏拦截请求，未外发。本机独立启动检查现与应急恢复前提一致，有旧上游地址或令牌即拒绝普通启动与自检，不改配置，不带出敏感值。遇到拒绝先保全整卷，按原账号和数据归属核对副本，不可重新初始化或直接回退到会轮询的旧版本。生产发布流程和授权副本不变。控制器、原安装器、恢复及安全更新等隔离回归 81/81。WB123 对本轮行情拒绝分支逐字节核对唯一插入位置，原并发读取实现保持历史摘要校验。其他冻结门禁仍按真实结果阻断。
