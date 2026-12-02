# iFinD 官方只读报价接入候选

基线 ce84abc53ac4c06d16e95385cfb5daa74bf11249。复用既有 scripts/multi-source-quote.js 与 multi-source-price-consensus.js 的 extraSources；不改东财/腾讯主链、交易、账户、UI、调度或策略权重。

## 官方依据与借鉴

- https://quantapi.10jqka.com.cn/gwstatic/static/ds_web/quantapi-web/help-center/manual.html ：THS_RQ 官方 HTTP POST 接口、access_token、codes、indicators。
- https://quantapi.10jqka.com.cn/gwstatic/static/ds_web/quantapi-web/help-center/permission.html ：免费版按字段计量；账号实际权限、费用及额度须由操作者核实。
- https://github.com/seuzxh/ifind-sector-attribution ：参考独立配置和客户端分层思想，不复制其代码或凭据。
- https://github.com/chievan/dolphindb-iFinD ：参考公开客户端组织思路，不引入依赖或代码。

## 启用及边界

现有命令无参数变更，不请求 iFinD。仅显式调用 `node scripts/multi-source-quote.js 600000 --ifind` 才尝试一次四字段查询。由获授权的部署者在私有环境中提供 V6_IFIND_ACCESS_TOKEN、V6_IFIND_FREE_PLAN_CONFIRMED=1、V6_IFIND_REMAINING_CELLS（官方账户当时确认的余额，至少4）。不得将凭据写入命令历史、GitHub、日志、前端或测试。该余额是操作者输入，不是官方自动核验，也不是跨次月度扣额账本。每次最多一只沪深股票、四字段、一次请求，禁止重试和后台自动轮询。官方计量超出四字段或未提供 dataVol 时拒绝使用响应，但已发出的请求可能消耗额度。无凭据、无授权确认、预算不足或工作日连续竞价窗口之外不发 iFinD 请求；工作日时钟不等于交易所日历认证。后续补强：在实际 iFinD 请求之前复用原 readResearchCalendar 的显式覆盖日历；日历缺失、损坏、尚未取得、超出覆盖范围或当日未列入均不消耗 iFinD 额度。该日历仍非独立交易所认证。原公开行情探测及其既有可选日历语义保持不变。

只接受严格匹配证券、明确北京时间 tradeDate/tradeTime、有效数值及 dataVol 的预期 JSON 结构。真实返回形状尚待授权样本确认。未知时点不以接收时间替代；15秒后只保留历史观察属性；不采集订单，不入执行价格，不触发通知或学习。原共识核验在最终读时再次检查时效和来源身份。所有输出保持 canTrade=false；来源一致不等于独立认证或实际可交易。

## 验证及待办

Node v22.16.0 本地21项适配器隔离测试通过，使用合成 HTTP 响应，不使用网络和真实 token。提交的适配器/测试须逐 blob 与本地验证值核对。另有实际原共识接线测试，须 CI 执行。全量回归、真实 iFinD 授权和返回结构未验，未部署。尚不接正式策略、竞价、问财、历史行情或北交所；待实际授权样本、单位和免费额度核实后复用原入口扩展。不新增常驻进程、依赖、付费服务或交易权限。

## 续作候选（原 #690，2026-12-02）

发现原 iFinD 适配器仅校验连续竞价星期和分钟，无法区分工作日休市与日历失效，可能误耗免费额度。本次仅增加原研究日历门禁及跨日期接收时钟拒绝；不新增接口、任务、网络请求或依赖，旧命令及共识算法不变。新增4个适配器测试和3个原 checkMultiPublicPrices 接线用例（公开源原投影、原上游身份、时效、可选源失败隔离）。源端字节使用隔离合成样本，全部真实外部接口与生产环境仍待授权验证。新增测试提交前仅进行源码审查，精确提交CI结果待取得；不得沿用前一提交成绩或把夹具称为真实行情。

## 默认自动使用（用户最新要求）
已增加共享预算自动适配器及CLI默认使用：V6_IFIND_ACCESS_TOKEN、V6_IFIND_FREE_PLAN_CONFIRMED=1、V6_IFIND_BUDGET_FILE（私有绝对路径）配置真实有效后，不需要--ifind开关。官方权限页列出免费实时行情300万单元格/月；FAQ同时提示免费资格可能涉及终端产品，须核实实际账户。预算必须由部署者先核实并独占预留；文件夹0700、文件0600、持久卷，示例 {"schemaVersion":1,"month":"2026-12","remainingCells":4}，4仅示例，不是实际额度。原Linux flock、原子替换、fsync保证并发与重启保守扣额；每次请求前扣4，失败不退，缺失、损坏、跨月、耗尽或锁失败均不请求。禁止自动补额、自动付费。原显式单次诊断仅适用于没有共享预算且单独核实额度的人工调用；不得以它重复花费同一账户预留额度。生产预算及令牌不得入Git；程序回滚不可恢复旧余额。实际供应商授权/计量/字段仍待验证。本阶段新增7项测试代码，未执行精确CI；原双端核对入口接线另见后续提交。
