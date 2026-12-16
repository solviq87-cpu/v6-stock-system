# 两融五文件独立复核

只读 /workspace/d4-margin-source，工作树干净。dev 3618cbcc → 9fe583ae0de58c947034578924ba890955221c65 → aada8bae5552ad21ec1161e82fd414a5ace8178d，最终 tree fbe45da13acb068aac122b8ffb6f1b46789f5c1c。原 #1123 目标与首提交逐文件 Git blob 前缀一致。后提交变更四文件，外部池测试沿用首提交。

| V6_BO 相对路径 | 首提交 | 最终 |
|---|---|---|
| external_data.js | 18909b5f6 | 4b7cd0db4 |
| public/assets/app.js | 1aa77d166 | 3f145101c |
| tests/data-d4-margin-exchange.test.js | 990e5ef47 | 8e9f30184 |
| tests/fayo-d-external-pool-integrity.test.js | 5e6f5258a | 5e6f5258a |
| tests/fayo-d-market-disclosure-integrity.test.js | 2afc5a69c | 2afea2074 |

## 结果及范围

在原生产者合法有效输出、旧东财缓存和现有显示函数范围，未发现三项原失败残留。独审没有重跑 42 项、读取生产数据文件、调用采集器或请求市场接口。原作者 TAP 摘要仅为继承，本次独立逐段对照控制和代码。

- d4-source-before.tap SHA256 f7f50b20b5ea9bb1ce2428d557a299d8f31432f44bbb4970173e373631aa0001，3 项失败。d4-source-after.tap SHA256 3e9b38a2455f1fe9960f2ba3c72a771c482f3b913a0cc49928fbf567cf8b2f11，42/42 通过，原三红同名项位于第 3、5、10 行。
- external_data.js 157–176 对同一沪市日期的余额、总额以及两项附属字段作冲突筛除。等值重复留一份，任一冲突整日剔除，结果与先后顺序无关。未核单位的 rzmre 和 rqmcl 只保留原值，标准化数为 null。
- 178–198 要求深市单表、单行、指定目录、页签及声明日期；各余额标签分别核对。jrrzmr 与 jrrjmc 按原列语义及单位读取，原反例 627 元和 36 股保持 627 与 36。缺标、净额、股与份混称都不能冒毛额或股数。已知列的实际零保留 0。未知附属列和合计保留原值和标签，已知合计才作一致性检查。上海未核买入量额时，双所对应汇总也为 null。
- 203–223 只对两个分所身份、币种、日期和非负余额合格且同日的记录合计。单所或异日仅保留分所，合计金额为空。双所异日合计日期为空，无按收件日补交易日。汇总带排除北交所的 scope、displayOnly、sourceQuoteAt=null。新 rzBuyAmount 为融资买入额，无法替代 3618cbcc 旧 external_data.js 133–135 的 rzBuy（RZJME 净买入）。旧档只保留原实际存储值，过去未入档的源值无法补证。
- 343–365 失败沿用旧字段并标 stale。新 partial 携带旧 summary 作为 previousSummary，后续 partial 继续取该原 summary，不逐次嵌套。不依此宣称系统永久归档全部历史。
- public/assets/app.js 665–740 的 renderExternal 要求新源、明确合计范围、分所、同日及分项相加相符才标“沪+深，不含北交所”。旧源保留原日期并标范围未核，缺日明确显示暂缺。partial 分列本次分所与可用的历史留存。该渲染依赖数据生产者验证，页面自身不做完整日期鉴真。测试从原 app.js 摘取真实函数、注入 DOM 容器。public/index.html 99、587 是旧页面，server.js 28461 将正式入口映至 /nova/index.html。因此不能外推到 Nova 双端已显示或生产部署。
- 225–267、319 保留限制错误上抛和进程内一小时一轮缓存，复用不赋新 receivedAt。每轮可能包含多个物理请求。external_data.js 26–38 仍走 requestResearchBytes，src/core/research-curl-bytes.js 10、30–43 使用现有 governor、HTTPS 限制和上海官方 Referer。原来源声明位于 external_data.js 116–122，执行拼接位于 234 和 245，完整模板如下。

上交所 https://query.sse.com.cn/marketdata/tradedata/queryMargin.do?isPagination=true&pageHelp.pageSize=10&pageHelp.pageNo=1&pageHelp.beginPage=1&pageHelp.cacheSize=1&pageHelp.endPage=5&stockCode=&beginDate=<YYYYMMDD>&endDate=<YYYYMMDD>&tabType=

深交所 https://www.szse.cn/api/report/ShowReport/data?SHOWTYPE=JSON&CATALOGID=1837_xxpl&TABKEY=tab1&txtDate=<YYYY-MM-DD>

上交所 endDate 为北京时间当日，beginDate 向前 12 个自然日。深交所取沪市首三候选日期；若沪市无有效记录则从昨日倒查四个自然日。模板仅用于源码定位。未据此证明访问许可、供应商真实性、全市场覆盖、资金净流或策略价值。原 80/452 本次新增验收 0。
