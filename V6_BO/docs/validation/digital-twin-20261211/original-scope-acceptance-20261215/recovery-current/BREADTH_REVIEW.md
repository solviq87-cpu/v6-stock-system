# 原09.c/d/e/f有限核查材料

结论：四条均有可提交主线审查的有限真实生产派生原档核查候选，未自行签认，正式43/80、371/452不变。可复用现存市场聚合资料，不能继续一概描述为“只有五股、缺任何市场分母”。本轮只读原档、核字节身份并独立复算，不重跑市场实验、原测试或外部采集。

真实原件身份有两层：主线从原生产网关取得的 `market-recovery-public.json`（68188 B，SHA256 `9e556db5b841633fa50a5439aec86ee1eff4079e58036a8c135cad6f43305122`）是公共恢复状态原档；`dabanke-20261207.json`（69532 B，SHA256 `c4d140e08058027661c6f753493c6d1009766f11e7f85f1fad4560940115f415`）是原打板客收集器的生产派生存档。两者都不是供应商响应HTML，也不是独立供应商认证。SHA校验均与主线声明一致。

`dabanke-20261207.json` 的 day=2026-12-07、mode=收盘、version=1；index.url为 `https://www.dabanke.com/index-20261207.html`。按原 `dabanke-review.js:8,95` 删除所有 knownAt 后重算revision得到 `db893f259f3884a8`，与原档一致。这是内部内容完整性核查，revision只有16位十六进制且特意不含knownAt，不能认证收件时钟。原读/原子落盘合同在同文件35–62行，生产目录声明在 `V6_BO/server.js:13384`。

|原ID与原句|本轮实际核查|有限候选及局限|
|---|---|---|
|09.c 核查市场广度|12/07沪深京A含ST：1556+3887+135=5578，声明总数5582，缺4，覆盖99.9283%；上涨占有效27.8953%、下跌69.6845%。12/10沪深两市乐咕口径：4362+747+113=5222，上涨83.5312%、下跌14.3049%。|可候选为两个分别标日期/口径的事后广度核查。不能拼成同口径连续恢复窗；12/10的total由涨跌平相加得到，非独立名册分母，不能凭complete=true认证全市场完备。|
|09.d 核查上涨家数|12/07正向5桶53+36+80+232+1155=1556，与headline一致；12/10上涨4362且与同日跌平共同闭合5222。|可候选为各来源声明范围内上涨家数核查；没有伪造逐股列表去过原逐股consumer。|
|09.e 核查下跌家数|12/07负向5桶49+166+411+1114+2147=3887，与headline一致，持平135；12/10下跌747/持平113。|可候选为同日同范围下跌家数核查；缺4不算持平、不补零。|
|09.f 核查涨跌停结构|12/07原派生档upLimit53/downLimit49与两个limit桶一致；11桶总计5578，非限停正向1503/负向3838，涨跌停合计102；涨停/有效0.9502%、跌停/有效0.8785%。|可候选为该日该口径的来源聚合结构核查。未独立核供应商桶文字/边界定义、各板制度及逐股判定；不冒完整逐股涨跌停或真实撮合验收。原句不额外叠逐股撮合/历史全市场重演前提。|

公共恢复档12/07记录与原收集器index.distribution全部业务字段一致，仅knownAt不同。原收集器分布quoteAt为北京时间12/07 16:35:25，index与distribution声明knownAt为12/07 16:44:00.656（1796633040656）；顶层knownAt为后续其他频道收齐的12/07 23:07:49.557（1796656069557）；公共恢复记录knownAt为12/08 13:42:41.956（1796708561956）。不能用顶层最新时钟取代分布原时钟，也不能把公共恢复后收记录抹成当日收盘已知。12/10乐咕quoteAt为15:00，knownAt为23:05:12.026。今天取得这些档案，档内时钟只说明原收集器声明；晚到本身不阻挡当前描述性核查，只禁止回填历史决策可知。

12/14新浪60/60只证明“V6股票列表抽样”60只的42涨16跌2平，不是全市场。11/27记录无total/flat、12/09为4/5581，均不能补成全市场。state.history中没有adv/dec，coverage按kind/scope保留最近一条，不能把它当完整逐日广度档案。当前referenceDay=12/14、phase=partial、缺adv/dec与archive-failed仍是另一当前状态，不撤销较早已保存值。

供应商路径可追到原解析器 `shortline-breadth-fallback.js:126–168,183–194,238–240`：乐咕只声明 `https://www.legulegu.com/stockdata/market-activity`（无旧日参数）；打板客先 `https://www.dabanke.com/index-YYYYMMDD.html`，latest时才备试根页。乐咕检查同日meta/table的涨跌一致、来源沪深口径和收盘时标；打板客检查同日收盘、声明范围、有效/总数、11桶与headline闭合。相关测试是人工fixture，只说明解析控制，不能冒真实正文。原HTTP封装 `research-curl-bytes.js:36–55` 临时body最终删除，未找到对应供应商HTML的永久路径/正文SHA。

仓内两个12/07只读摘要可以继承为历史运行状态旁证（来源available标签），不能当这两批数值的独立正文：`docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json`，13872B/SHA `bf34295b2238089652b89324d91269b0300cf5b56d597b09f45b2e4e88f4c942`；`v3/increment-production-observation-current-20261207.json`，9462B/SHA `96fbcf673ce6b1007e302dcae769f266ea73f656a511d354d6ada005a57ae158`。全仓精准文本检索及1934个gzip/zip成员只读扫描，命中域名的压缩包只有before/after解析器源码备份；未定位本批供应商正文，不等于声称生产别处绝不存在正文。

主线补取回执在 `/workspace/private-prod-evidence/public-breadth-20261215/receipts.json`：打板客仅一次真实HTTP403；乐咕随后被同一原governor本地拦截，未取得乐咕响应，不能将回执status403说成乐咕实际响应403。不重试、不绕限；当前失败不使既有原档自动失效。

四项原责任仍为DAT/C原市场供数、DTL原核查，是否按上述proofLimit登记由唯一主线/原独审裁定。若要提高到供应商原始真值/桶定义独立确认，精确缺口是原取得时的供应商响应和响应SHA/回执，或当前合法可得的同日期正文及当前收件时钟；这类增强缺口不自动叠为原三句额外条件。原供应商用途/许可未知单独保留，不能用source标签、URL、HTTP、用户授权或revision替代，也不扩签09.a。

逐项机器材料见 `breadth-four-conditions.json`；原字段摘录和独立算术见 `breadth-observed-records.json`；源文件哈希/定位见 `breadth-source-manifest.json`。这些是仓库外核查报告，不是新增业务专项或台账。

2026-12-15主线追加只读副本核查：postclose档68085B/SHA `ab7552b4a416dfed360163a98d160ffb3d2740e89bf26b167040a4cd04b1cb5d` 与上述旧档的history/coverage/indexSeries逐值不变，仅状态日/尝试重试信息和missingFields键变化。没有新12/15收盘数据；missingFields缺键不认缺项解决。详见postclose-original-delta.json；上述聚合/原22.b计算未重跑。
