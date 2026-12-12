# 原72/74：有界版本退化探测计划

本组只接续原72.a、74.a/b/c，不改原80/452台账、正式源码、策略参数、权限、生产或冻结f55。基线ddee；没有新专项、真实行情、API、模型、通知或账户操作。

三个新必要小正控制：100股明确合成、每日变化幅度小于0.2%的正常输入走原scanUniverse及原project；原positive-pressure构造缩为100股走原myrules.scan，默认minHits6仍为6；100条唯一合成消息走原createQueue，保默认200队列、1200毫秒间隔、2次重试和25000毫秒guard。时间是显式历史研究/队列时间，不签03虚拟交易时钟。eligible0不认合法零机会。

输入在运行前一次生成、检查OHLC/pct自洽并压缩冻结；计划保存全部原源码/工具字节及事前期望。首个正常控制在固定100/usable100合同成立后只保存一次完整业务golden，后续不得覆盖。原tests/*.test.js发现机制消费该公开合成输入和golden；不依赖私人数据、外部Node路径或特殊Cloud权限。

三个缺陷分别只在被测模块的隔离内存_compile文本中注入：扫描入口漏1股；原十四条件在计算完真实14条条件后错误用15替代阈值判定；原queue.send入口漏最后一条。原业务函数和依赖实际执行，不改返回JSON、不stub业务返回、原磁盘/default6不改。全部为synthetic fault/noncandidate，不是生产缺陷发现、策略候选或修复。

一次30秒有界组以同一Node --test入口先跑3正控制，再按测试名分别运行3种缺陷，要求对应明确业务差异的AssertionError和非零退出；加载、格式、超时错误不能签退化探测。每Node旧生代256MiB不是RSS硬上限；无外路由netns、CPU20秒/core0。原失败完整保存，不自动修复重跑，不跑旧5000、全市场、消融或旧正控制。

计划冻结时状态：尚未运行。以下实际记录为后续追加，原计划未预称成功。

## 实际记录：一次有界组

2026-12-12 13:59 UTC，在运行前冻结源码31a0e0b2d3f885162e9a4dfebd8cbf8dd6290f3b上执行一次；Node22.23.5，独立无外路由netns仅lo，4个Node进程总计1.741秒，0重试、0采集、0费用、0真实通知、0账户写入。原始完整TAP、stderr、6个实际业务输出、事前plan和回执已封存于同目录`version-regression-probe-evidence-20261212/`；`manifest.json`逐件绑定原始/压缩SHA。回执公开投影仅将私有Node缓存路径正规化，原始回执SHA仍绑定且私有原文保留。全组原扫描/策略/通知与其依赖磁盘字节前后一致。

|原实际业务|新必要小正控制|隔离内存noncandidate故障|原测试入口实际拒绝|
|---|---|---|---|
|scanUniverse＋原project|100输入、100总数、100 usable、100 fresh、100 simulated；正常小波动；eligible0不作合法零|同输入在扫描入口漏1股，实际扫描/输出99|退出1，AssertionError `SCAN_RANGE_REDUCED`|
|原myrules.scan十四条件|100输入、100 pass；每股真实计算11 hits/14 known/0 unknown；原DEFAULTS.minHits6|仅判定比较误用15，真实条件结果仍11/14，pass100降0|退出1，AssertionError `STRATEGY_PASS_COHORT_LOST`|
|原createQueue|100实际sendOnce尝试、100唯一成功回调，默认间隔1200ms，队列清空|原send入口遗漏第100条，尝试及回调实际各99|退出1，AssertionError `NOTIFICATION_OMITTED`|

基线一个Node --test进程的3项全通过；其后3个进程各按test-name选择对应原测试，均得到预声明业务断言失败。其他两项只是该次选择未运行；测试文件没有CI skip/豁免。不是加载失败、格式失败或超时，不把三个预期红灯写成三个普通测试绿灯。策略内存版本和通知内存版本均不是正式候选，磁盘默认及正式策略完全未改。

正常输入指纹`fb941fb3bf5a9f7799f4c600c8dcdd3c6547875aafc371cb57de93a6b8a18809`；策略`81f13c68d9cb2f6a17840e6ebe1e7d89f6921ac094207b4c4fa76d8560da6aab`；通知`b39ee5f84695c489098c5f347e09084892165ba686508ce54b2dbd1af7be1d06`。每个原/故障配对输入完全相同，原输入未被消费者修改。

原/内存故障加载SHA分别为：scanner `bd392e9e...811067`/`06ea6434...ca352`；myrules `d5a6516d...a2528`/`72f2fc74...1ad2a`；queue `17e8f63f...c3c8d`/`9cebd9d0...9de79`。完整SHA在各原业务输出及TAP diagnostic内；原/变加载SHA不同且磁盘SHA不变。

72.a的补充限于这一明确合成正常小波动golden，使用原scanner完整业务投影；固定标量期望和输入在运行前冻结，完整golden由首个正控制首次保存，不冒独立预计算oracle或真实市场正常期。74.a/b/c的补充限于这三种有界隔离版本退化被真实原消费者与原测试发现，不证明全部未来缺陷、全市场覆盖、策略收益或真实消息交付。无需借其他编号成熟才承认该隔离验证动作，但不能从此签其他编号。

封存时静态发现原project含可选`ladder.reason:undefined`，而JSON持久化会省略该属性；因此普通未来golden比较需先转成同一JSON投影，避免把序列化差异当业务退化。该测试合同兼容修正另存源码身份，不把31a组日志冒称修后源码执行。原31a全部记录保留。

## 普通持久化入口兼容核查

父任务明确授权后，将上述唯一测试兼容修改冻结到61c45b573882daf9504600211a9ad0ebfe316781；14:04:41 UTC只运行一次无capture、无fault、无test-name过滤的普通Node --test入口。三个小正控制3/3通过、0跳过、0失败，0.689秒；完整golden与全部原业务源码不变。没有重跑三个故障版本或任何旧大实验。新结果、事前plan、完整TAP、stderr和三个业务输出封存为`persisted-positive-*`，由`persisted-positive-manifest.json`逐件绑定。

新测试SHA256为`4da0cf4d37af413008f60a7636498aabfb10b59866b429e57da08fa60a72b0dc`。该manifest还逐段记录scanner原故障先触发的范围断言、策略完整test body及通知完整test body的前后SHA；三者全相同。兼容修正只改变golden实际对象的JSON持久化表达，不修改原project、原字段、数字、阈值或放宽比较。31a原三负控制证明的是相同未改的实际业务判定与断言；不把它写成61c新负控制实际重跑。

建议按自身文字验收原72.a“黄金样本覆盖正常行情”、74.a“识别扫描范围缩小”、74.b“识别策略失效”、74.c“识别通知遗漏”，均限于上述明确合成输入、原消费者和指定故障类型。未编辑原台账，留独立复核与父任务统一登记；未推送或触发新CI。其他编号、真实市场/真实通知/生产或全缺陷覆盖未据此签署。
