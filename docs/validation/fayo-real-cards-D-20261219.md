# 10号 D批 40卡真实回包逐卡推进（2026-12-19）

本地源 `~/workspace/fayo-frontend-wiring-src`，只 #1149，
未推送、未合并、未部署、不签收，零新增费用，未造数据。
新建 `V6_BO/public/nova/muse-real-cards-d.mjs` +
`V6_BO/test/muse-real-cards-d.test.mjs`，不改他人/共享文件。

## 基线与本批突破

- batch-c 同跑基线（本批实测复算）：有值 75 / 缺失 218 /
  未判定 4（297 指标实例，唯一绑定有值 48），真达 8 卡
  （C01/C02/C03/C05/C06/C07/C17/C38），全指标仅 C05。
  注：任务口径「0/40」指真实后端回包逐卡签收 0/40，
  adapter 真实行情喂数真达 8 卡，两口径分开不混。
- 本批实取 fetchedAt 2026-12-19T14:55:42.622Z，交易日
  2026-12-18 收盘。新增公开真实值四组：
  1. **两融** `external.items.margin.*`（C01/C02/C17/C38
     共享 7 字段）：上交所官方日频汇总实取——融资余额
     1,152,846,083,868 元、融券余额 18,025,044,138 元、
     合计 1,170,871,128,006 元（rz+rq=total 对账平）。
     深交所同日实测 `data=[]` 未出（12-17 有：融资
     10,405.51 亿），**不拿异日拼同日合计**，只供沪市
     单市、`partial=true`、note 明示缺深市/北交所、
     `sourceQuoteAt=null`（日频无源报价时点）。有值
     +24 实例（6 字段×4 卡），sourceQuoteAt 4 实例
     ok-null 未判定。
  2. **K线分页** C06：腾讯日K更早分页探针实测存在
     （本页最早 2026-09-18 之前仍有行），`hasMore=true`、
     `nextEnd=20260918` 游标。有值 +2。C06 仅剩
     `paperHidden` 缺失（后端配置）+ amount/quoteAt
     未判定。
  3. **真实池适配器元数据**（单列 7 实例，不与行情真值
     混计）：wash boardFallback=false/note 来源披露/
     freezeUnavailable=false/snapshotRetained=true，
     shortline freezeUnavailable/snapshotRetained，
     matches snapshotId 适配器指纹。timing/cycle 形状
     未定不猜不供。
  4. **search 名册扩容**：C05 items 由样本 4 代码扩至
     腾讯 aStock 全扫描 4,605 行（沪深主板+创业板，
     不含科创/北交，scope 明示）；有值仍 5/5，
     样本范围如实升级。
- 结果：**有值 108 / 缺失 181 / 未判定 8**（唯一绑定
  有值 63/268），真达仍 8 卡、全指标仍仅 C05，
  note 0/31，verdict invalid 7 / wiring-complete-offline 1 /
  missing 14 / blocked-no-contract 17 / local-only 1。
  `responseVerified=false`，真实回包签收 0/40 不变，
  326 转完整 0、正式签收 453/1229 新增 0。

## 发现的上游缺陷（待中央修，本批未改共享文件）

判定真源 `payloadRejection` 把契约字段 `marketFrozen:true`
（行情冻结，C03 七池契约字段）误判 `locked` 整包拒绝：
实测喂 wash/shortline 后两路由全部字段 rejected，C03
有值 12→7。后端真实回包在非交易时段 marketFrozen=true
时同样会被整包误杀，属高风险口径缺陷。本批撤供该字段、
在专项中登记已知缺陷断言（中央修复后断言翻转并恢复供数）。
其余元数据键（freezeUnavailable/snapshotRetained/
boardFallback/note/snapshotId）逐键探针无误杀。

## 40卡逐卡（有值/总、缺失、未判定、note）

| 卡 | verdict | 有值/总 | 缺失 | 未判定 | note |
|---|---|---|---|---|---|
| C01 刷新与时点状态胶囊 | invalid | 14/27 | 12 | 1 | 0/0 |
| C02 市场脉冲 | invalid | 14/20 | 5 | 1 | 0/0 |
| C03 机会池（七池） | invalid | 19/65 | 44 | 2 | 0/0 |
| C04 竞价复盘 | blocked-no-contract | 0/0 | 0 | 0 | 0/4 |
| C05 全局搜索 | wiring-complete-offline | 5/5 | 0 | 0 | 0/0 |
| C06 个股详情 | invalid | 22/25 | 1 | 2 | 0/0 |
| C07 自动推送偏好与实发 | invalid | 3/21 | 18 | 0 | 0/0 |
| C08 持仓资产簿 | missing | 0/12 | 12 | 0 | 0/0 |
| C09 风控巡检 | missing | 0/12 | 12 | 0 | 0/0 |
| C10 模拟盘 | blocked-no-contract | 0/0 | 0 | 0 | 0/3 |
| C11 推送记录与回执 | missing | 0/5 | 5 | 0 | 0/0 |
| C12 检测中心 | missing | 0/7 | 7 | 0 | 0/0 |
| C13 身份与访问 | missing | 0/6 | 6 | 0 | 0/0 |
| C14 口令安全（修改密码） | blocked-no-contract | 0/0 | 0 | 0 | 0/2 |
| C15 设备授权与管理 | missing | 0/5 | 5 | 0 | 0/0 |
| C16 找回手机 | missing | 0/3 | 3 | 0 | 0/0 |
| C17 板块主线与指数 | invalid | 14/20 | 5 | 1 | 0/0 |
| C18 ETF 及大资金 | missing | 0/5 | 5 | 0 | 0/0 |
| C19 政策事件与新闻公告 | blocked-no-contract | 0/0 | 0 | 0 | 0/5 |
| C20 策略竞争 | blocked-no-contract | 0/0 | 0 | 0 | 0/0 |
| C21 AI 研究与因子 | blocked-no-contract | 0/0 | 0 | 0 | 0/0 |
| C22 历史回测 | blocked-no-contract | 0/0 | 0 | 0 | 0/4 |
| C23 复盘进化与学习 | missing | 0/7 | 7 | 0 | 0/0 |
| C24 研究档案 | missing | 0/3 | 3 | 0 | 0/0 |
| C25 通知路由与通道 | missing | 0/5 | 5 | 0 | 0/0 |
| C26 数据采集与研究证据 | blocked-no-contract | 0/0 | 0 | 0 | 0/0 |
| C27 权威账本 | blocked-no-contract | 0/0 | 0 | 0 | 0/1 |
| C28 风险证据导入 | blocked-no-contract | 0/0 | 0 | 0 | 0/1 |
| C29 36 规则 | blocked-no-contract | 0/0 | 0 | 0 | 0/1 |
| C30 自适应与完整实验 | blocked-no-contract | 0/0 | 0 | 0 | 0/1 |
| C31 缓存磁盘实验 | blocked-no-contract | 0/0 | 0 | 0 | 0/4 |
| C32 模型运行与容量检测 | blocked-no-contract | 0/0 | 0 | 0 | 0/1 |
| C33 系统就绪与版本 | missing | 0/6 | 6 | 0 | 0/0 |
| C34 受控源码 | blocked-no-contract | 0/0 | 0 | 0 | 0/0 |
| C35 发布收件箱 | blocked-no-contract | 0/0 | 0 | 0 | 0/0 |
| C36 外观与本机偏好 | local-only | 0/0 | 0 | 0 | 0/0 |
| C37 决策中心与每日选股复盘 | missing | 0/7 | 7 | 0 | 0/0 |
| C38 机会雷达与异动盯盘 | invalid | 17/28 | 10 | 1 | 0/0 |
| C39 投资助手 | blocked-no-contract | 0/0 | 0 | 0 | 0/4 |
| C40 证据工作台与深度研究 | missing | 0/3 | 3 | 0 | 0/0 |

invalid 7 卡字段 invalid 数为 0（有值+缺失+ok-null），
源于缺路由 issue 口径（B 批已登记），非真实值无效。

## 缺失归属（181 实例，公开行情已到顶）

- state 其余（snapshotSchemaVersion/sessionRole/
  closeSession/configRevisionHint）+ diag 7：后端快照/
  诊断真值，C01/C02/C17/C38/C12。
- C03 44：quant/auction/intraday 三池成员资格（样本股
  冒充已剔除）、preseal 11、marketFrozen×5（判定真源
  缺陷，修后可供）、timing/cycle 形状未定、hit id/text
  策略命中真源。
- 持仓/风控/推送/身份/设备/配置/研究/决策/证据
  （C07 其余、C08、C09、C11、C13、C15、C16、C18、
  C23、C24、C25、C33、C37、C40）：后端账本/会话/
  通道真值，公开源无，喂入即冒充。
- 18 卡无契约指标（note 12 + 无证据 6）：待主工程补
  字段契约后才能逐指标判定；note 31 字段全缺失如实。
- 下一突破口排序：①中央修 marketFrozen 误杀（+5 实例
  且防后端回包整包误拒）；②深交所两融同日出数后
  margin 升双市（仍 partial 缺北交所）；③正式入口
  登录真实回包逐卡（0/40 的真正解除条件）；④18 卡
  补契约。

## 实测

- 专项 `muse-real-cards-d` 4/4（两融解析对账/异日不拼/
  enrich/已知缺陷登记，真实捕获样本）；关联回归
  D+B+batch-b+batch-c+card-evidence+module10 共 21/21。
- 实跑 `runBatchD` 真实取数两轮（首轮上交所连接超时
  暴露无降级缺陷，已修重试+降级登记不崩批；次轮
  108/181/8）。未跑全量（并行线同目录改动中）。
- 未验：真实后端回包逐卡、正式入口登录、真机、盘中、
  飞书实发、写闭环；待中央攒批推送 #1149。
