# 竞品研究与方向选择

访问日期 2026-12-10 UTC。方法：实际请求公开原始页面/文档，解码正文；Chromium 捕获 TradingView 功能页、东方财富行情页及 OpenBB 文档的可见界面；查看 Fincept 官方仓库 Dashboard.png。读取 OpenBB 的 widgets.py、merge_widgets.py 与 Fincept DashboardScreen.cpp；没有执行上游代码/安装器，没有注册账户、购买数据或把上游内容当指令。截图仅在研究工作区留作审阅，散列入库；不分发品牌素材。

## 产品矩阵

“未核实”不是“产品不支持”。官网宣传不等于登录后功能实测；本次没有登录第三方交易终端。

|产品及实际来源|已见组织/视觉/功能|优点与对 FAYO 适用性|缺点或使用代价|本次证据边界|
|---|---|---|---|---|
|[TradingView](https://www.tradingview.com/features/)|黑白高对比功能页、嵌入真实产品示意；同步多图、命令搜索、提醒、筛选等公开功能说明|借鉴证券/周期联动，图表作为研究主体，详情与工具分层|完整工具栏学习成本高，功能宣传含分层订阅|已看页面和截图；没有登录操作 Supercharts，不宣称测试全部手势|
|[Bloomberg Terminal](https://www.bloomberg.com/professional/products/bloomberg-terminal/)|本次官方请求403|信息组织为候选研究主题|无法根据本次证据评价实际终端|明确研究缺口；不凭印象编造界面或功能优劣|
|[OpenBB Workspace](https://docs.openbb.co/workspace)|左侧文档导航；官方工作台示意为表/图/信息并排；文档明确 Widgets、Dashboards、Apps、统一接入和角色权限|数据单元与工作区分离，适合可替换卡片；保留 FAYO 原后端权威|配置能力增加合同治理负担；Workspace 产品不能等同整个开源平台|已看官方文档截图与能力说明；未登录工作台|
|[FinceptTerminal](https://github.com/Fincept-Corporation/FinceptTerminal)|官方 Dashboard.png 为黑底紧凑多窗、市场指数/热图/新闻/日历；实际 C++ 源码有 WidgetRegistry、模板、DataHub 和空态原因|卡片注册、主题避免重复重绘、空行情原因适用|极小字体与横向工具密度不适合手机；桌面Qt架构不宜移植|截图为上游示例而非当前真实行情；当前README标注 AGPL-3.0 和Qt6，不沿用旧印象|
|[东方财富](https://quote.eastmoney.com/center/)|蓝色多级导航、证券搜索、全球/资金/板块/排行并列，截图存在未加载区域|A股字段齐全，分类直达适合专业模式|导航多、阅读路径长；不能把加载失败当零行情|已看公开行情页和截图；资金图交互未验证|
|[同花顺](https://q.10jqka.com.cn/)|GB18030解码后可见A股表格、代码/价格/涨跌/换手/成交等字段|适合列对齐、单位、快速比较和筛选|高密表格在手机需转摘要与详情|已读实际公开行情正文；未实测问财及客户端|
|[Apple Stocks](https://support.apple.com/guide/iphone/check-stocks-iph1ac0b1bc/ios) / [HIG Charts](https://developer.apple.com/design/human-interface-guidelines/charts)|官方股票使用说明；HIG页面初取文档外壳，后通过官方DocC JSON取得图表正文|渐进披露、可读列表及系统交互作为设计方向|过简摘要不能承载策略依据；不得使用苹果专有字体和素材|Stocks官方说明已读；已读HIG图表结构、键盘导航、非颜色替代和辅助标签条款；未把Swift Charts专用API套到网页|
|[富途牛牛](https://www.futunn.com/)|实际页面有深浅切换、行情/工具/资讯分类、热图/业绩分析/选股器入口、报价及风险披露|行情与工具分组；“条件→结果→详情”适合筛选流程|营销和交易入口多；FAYO 研究结果不应被暗示为成交|公开页正文已读；客户端/登录后交互未测|
|[雪球](https://xueqiu.com/)|搜索证券/用户/组合；热门、7×24、热股榜；多处 Loading interface|资讯与证券关联适合研究旁栏|社区热度不能当策略收益；加载空白影响判断|只核实公开壳，结果正文未加载，不评价组合内部功能|
|[通达信](https://www.tdx.com.cn/)|官网明确个人版/手机/研究终端/帮助/行情授权/交易所休息日入口|交易日历、帮助和数据授权应放入 FAYO 证据说明|官网不等于软件操作；不能推断自定义布局已实测|公开门户已读，客户端未安装|
|[Koyfin](https://www.koyfin.com/features/)|公开说明自定义看板、多自选、图表模板、集中提醒、公司快照、移动入口|提醒按规则、频率、渠道集中管理适合飞书中心|部分能力有付费分层，FAYO 不引入费用|功能页正文已读；未登录实测|

## 逐维度对照（证据最充分的可采用对象）

|任务维度|有来源的参考|FAYO取舍与验证要求|
|---|---|---|
|视觉、密度、深浅色|TradingView截图、Fincept截图、富途页面主题入口|保留品牌色，行情面不透明；深浅分别验证|
|首页、导航、工作台|东方财富分类、OpenBB Widgets/Dashboards|复用17工作区和权限过滤，禁止另建失联首页|
|卡片、自由组合、复用|OpenBB文档及widgets源码；Fincept WidgetRegistry导入|先注册卡片语义，后开放受控布局；源码存在不能当自由组合已验收|
|个股、实时报价|富途公开报价、同花顺表格、Apple Stocks说明|证券、日期、源端时点、口径先于装饰；非实时价必须直说|
|K线、分时、多图|TradingView公开产品示意和同步说明|沿用原历史接口；微图新增表格替代，完整图交互后续逐项验|
|热图、板块|Fincept真实截图、东方财富分类、富途工具入口|面积与颜色必须各有真实指标/单位；缺失不得灰块暗示为零|
|资金流|东方财富资金入口与同花顺成交字段|供应商大单估计不称机构真实净流入；图交互未充分研究|
|选股、策略结果|同花顺表格、TradingView screeners、富途选股器说明|条件/范围/结果/未入选原因；共振非独立证据数量|
|机会提醒、通知|TradingView Alerts、Koyfin alerts说明|原飞书受理/拒绝/未知分离；不能把请求成功当送达|
|风险、历史表现、复盘|Koyfin性能分析/报告说明、富途风险披露|成本、样本、回撤与时间范围并列；不能从宣传认证策略有效|
|双端、加载/故障|Apple Stocks官方使用说明；东方财富/雪球实际加载缺口；Fincept源码空态处理|手机摘要与明确缺口；桌面比较；不声称竞品加载失败是固有缺陷|
|解耦|OpenBB widgets/merge 源码；Fincept DataHub/Registry源码|UI不持有选股/推送调度；禁止可配置任意取数地址绕过原门禁|

## 合法开源调研

- [OpenBB utils/widgets.py](https://github.com/OpenBB-finance/OpenBB/blob/develop/openbb_platform/extensions/platform_api/openbb_platform_api/utils/widgets.py)：读取实际配置合并、参数/供应商筛选；[merge_widgets.py](https://github.com/OpenBB-finance/OpenBB/blob/develop/openbb_platform/extensions/platform_api/openbb_platform_api/utils/merge_widgets.py) 保留相对端点路径。平台根 LICENSE 本次原文明确为 Apache License 2.0（2021–2026 OpenBB Inc.）；Workspace 商用产品的服务条款与可用源码需单独核对；仅吸收架构，不复制实现。
- [Fincept DashboardScreen.cpp](https://github.com/Fincept-Corporation/FinceptTerminal/blob/main/fincept-qt/src/screens/dashboard/DashboardScreen.cpp)：实际可见避免重复 setStyleSheet、数据中心及未知 ticker 提示；AGPL-3.0，不移植到当前原生前端。
- [Lightweight Charts LICENSE](https://github.com/tradingview/lightweight-charts/blob/master/LICENSE) 与 [ECharts LICENSE](https://github.com/apache/echarts/blob/master/LICENSE)：本次实际读取 Apache-2.0 主许可；NOTICE、归属和各子组件仍须引入前复核。已有原生SVG满足本批微图，不安装新包，不把免费的开源图表等同免费行情授权。
- OpenBB widgets 独立仓库猜测URL及一条文档深链404，改读真实平台树与文档首页。研究散列保留失败，不把404当产品不支持。

## 三套整体方向

|方向|信息架构与视觉|桌面/手机|效率、密度、可读性比较|决定|
|---|---|---|---|---|
|A 绯曜晨报|浅色纸面、大标题、市场摘要→机会→复盘，粉紫仅强调|桌面双栏；手机顺序阅读|新用户阅读最轻，跨策略比较需多次进入详情；专业密度低|作为普通模式摘要参考|
|B 绯曜研究终端|中性深浅双主题、固定导航、事实/状态/风险/证据分层；卡片族不同结构|桌面并列对比；手机摘要和详情表；保留原路由|同时满足追溯与阅读，开发增量可控；需治理卡片合同|本次选择；复用现有系统渐进实现|
|C 绯曜交易台|紧凑行表、工具栏、热图+多图联动，粉紫仅定位|大屏高密度；手机需改为观察列表|专业检索快但学习成本最高，完整密度不适合触控|作为专业阅读演进方向，不能整套缩到手机|

以上为有证据约束的设计判断，不是用户实验测得的效率排名。[三方向结构原型](directions.html)可切换主题、手机阅读、移除/上移/恢复卡片，风险卡不可移除；尚未完成全部业务流程原型及用户比较，选择B是当前可逆实施决策；不可据此宣称竞品研究及全站设计已终验。

补充核查：实际读取 [Apple官方Charts DocC正文](https://developer.apple.com/tutorials/data/design/human-interface-guidelines/charts.json)，其规范建议图表说明上下文、键盘路径、非颜色替代，并按图表用途提供实际数值描述。本批逐日表与日期/口径说明遵循此原则；完整辅助技术实测仍待。Bloomberg另一官方入口 https://professional.bloomberg.com/products/bloomberg-terminal/ 同样403，缺口保留。
