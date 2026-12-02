# iFinD 官方只读报价接入候选

基线 ce84abc53ac4c06d16e95385cfb5daa74bf11249。复用既有 scripts/multi-source-quote.js 与 multi-source-price-consensus.js 的 extraSources；不改东财/腾讯主链、交易、账户、UI、调度或策略权重。

## 官方依据与借鉴

- https://quantapi.10jqka.com.cn/gwstatic/static/ds_web/quantapi-web/help-center/manual.html ：THS_RQ 官方 HTTP POST 接口、access_token、codes、indicators。
- https://quantapi.10jqka.com.cn/gwstatic/static/ds_web/quantapi-web/help-center/permission.html ：免费版按字段计量；账号实际权限、费用及额度须由操作者核实。
- https://github.com/seuzxh/ifind-sector-attribution ：参考独立配置和客户端分层思想，不复制其代码或凭据。
- https://github.com/chievan/dolphindb-iFinD ：参考公开客户端组织思路，不引入依赖或代码。

## 启用及边界

现有命令无参数变更，不请求 iFinD。仅显式调用 `node scripts/multi-source-quote.js 600000 --ifind` 才尝试一次四字段查询。由获授权的部署者在私有环境中提供 V6_IFIND_ACCESS_TOKEN、V6_IFIND_FREE_PLAN_CONFIRMED=1、V6_IFIND_REMAINING_CELLS（官方账户当时确认的余额，至少4）。不得将凭据写入命令历史、GitHub、日志、前端或测试。该余额是操作者输入，不是官方自动核验，也不是跨次月度扣额账本。每次最多一只沪深股票、四字段、一次请求，禁止重试和后台自动轮询。官方计量超出四字段或未提供 dataVol 时拒绝使用响应，但已发出的请求可能消耗额度。无凭据、无授权确认、预算不足或工作日连续竞价窗口之外不发 iFinD 请求；工作日时钟不等于交易所日历认证。

只接受严格匹配证券、明确北京时间 tradeDate/tradeTime、有效数值及 dataVol 的预期 JSON 结构。真实返回形状尚待授权样本确认。未知时点不以接收时间替代；15秒后只保留历史观察属性；不采集订单，不入执行价格，不触发通知或学习。原共识核验在最终读时再次检查时效和来源身份。所有输出保持 canTrade=false；来源一致不等于独立认证或实际可交易。

## 验证及待办

Node v22.16.0 本地21项适配器隔离测试通过，使用合成 HTTP 响应，不使用网络和真实 token。提交的适配器/测试须逐 blob 与本地验证值核对。另有实际原共识接线测试，须 CI 执行。全量回归、真实 iFinD 授权和返回结构未验，未部署。尚不接正式策略、竞价、问财、历史行情或北交所；待实际授权样本、单位和免费额度核实后复用原入口扩展。不新增常驻进程、依赖、付费服务或交易权限。
