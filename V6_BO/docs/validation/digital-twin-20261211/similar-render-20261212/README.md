# 原47.g/h：既有相似案例renderer的人工展示控制（未执行）

只接续原47.g“展示失败案例”、47.h“展示不确定性”。基线`2c961aa87c2d418ec2f389012ad0e4af46afdb4f`，不新建UI、工作台、采集或研究引擎；不修改任何public源码、CSS、正式策略/权重、风险门禁、原表或根交接。**当前只有工具/fixture/静态预备，没有启动浏览器、执行renderer、形成截图或新增验收。**

原`public/nova/similar-case-readout.mjs`的`similarCaseReadout(value,scope,ctx)`与原`ui.js`会由新Chromium上下文直接以file模块原样加载，调用原h创建真实DOM。不是只运行已签过的`readSimilarCases`，不是fake DOM，也不把源码字符串断言当展示验证。已有完整应用browser helper会复制/启动服务、引入登录及业务；这里没有必要，故只复用其已安装Playwright/Chromium调用方式，使用一次性本地测试文档，不启动server或端口。

已通过路径解析、package元数据和版本命令确认本机Node22.23.5、Playwright1.62.1、Chromium156.0.8078.79存在，未运行browser可用性探测，不承诺运行一定成功。新组用headless single-process/no-zygote及pipe传输，配合原kernel拒连接包装器；单进程模式减少受拒绝的跨进程Unix消息需求，仍是真Chromium DOM。该组合尚未实跑，若原网络包装器或browser启动不兼容，保留唯一组失败，不自动放网、换输入或重试。`--allow-file-access-from-files`仅服务一次性新profile内的原模块加载；页面请求还只允许测试HTML及两份指定源码，其他请求拒绝。无登录、用户会话、cookies、真实接口、账户、飞书、外部模型或新费用。

## 人工fixture和事前预期

`fixture.json`全部是手工展示输入，**不是原引擎输出、真实行情、历史匹配、生产战绩或策略胜负**。股票代码只是有效形状标识。查询截点固定为2026-11-13 15:00北京时间（早于当前时间）；不改系统/浏览器时钟，也不回填首次可知时间。

|控制|人工输入与原renderer预期|
|---|---|
|负价变和未知|匹配2/成熟1/未知1；首例人工T+5收盘价变−3.25%、相似值0.8，另一例available=false/outcome=null。真实DOM/text/截图需出现负价变、未知、数量、原“不是上涨概率”“未认证交易净收益”“同源不视为独立共振”及源身份限制。|
|abort保护|复用上述同一个已挂载node；原本地按钮仅调用spy，abort后原node隐藏/清空，保留的旧按钮不得新增spy调用。|
|零匹配|匹配/成熟/未知均0；原文“原引擎在该截点未返回匹配案例；不推断全市场没有相似走势”必须实际可见，另保存DOM/text/截图。|
|非编辑权限|同人工输入但role=view/canEdit=false；原“需要研究编辑权限”实际可见、没有案例article或新增本地回调。|

fixture在browser内deepFreeze，JSON前后逐字相同；原源码和fixture的磁盘字节前后分别绑定SHA。原代码不提供独立“小样本显著性”提示，本工具不发明这类文案或把2例当统计研究；用现成计数、未知和零匹配披露验证其既有边界。负价变不是含分红/费用收益、可成交收益或策略失败认证。展开原details只为读取已有来源说明，不新增产品内容。截图显示醒目“人工展示夹具：非真实行情、历史案例或战绩”；不作D视觉/多设备验收。

## 静态预备和受限执行

`study.py`默认或`--prepare`只用Git/文件读取生成O_EXCL计划和两份原源码快照；`--static-check`只核身份。已有计划不覆盖。工具不在import时启动浏览器。

后续必须另有root及独立审阅者的批准回执，绑定plan、child、launcher、fixture SHA。只有显式`--run --review-approval <私有回执>`能启动组；固定run-id`reviewed-once-47gh`及0700私有输出目录，存在即拒绝，不能换run-id自动寻绿。回执门禁用于防误执行，不冒生产权限或加密签名认证。现在没有批准回执，也没有运行组。

唯一组最多30秒外层，CPU每进程8秒、继承单CPU、nice10、core0、Node old-space256MiB，Chromium单进程/renderer limit1。CPU限额不是跨进程总和，Node heap不是Chromium RSS硬上限；Linux退出后wait4不是整个主机峰值或并发RSS总和。全新允许列表环境不继承供应商/AI/Cloud凭据或可选研究变量；不读取token文件或`.env`。kernel包装器在exec前做实际ENETUNREACH负控，再由Node/browser子树继承；本轮预备没有执行该包装器。

实际执行若获授权，将保存全部stdout/stderr、真实DOM、visible text、两张headless截图、拒绝请求/本地spy/页面错误、源码输入摘要及退出/超时/资源回执。输入或断言/运行失败原样保留，首次错误停止，不改fixture、expected或产品文案求绿；无fake DOM第二组，不重复市场/策略计算或旧有效测试。静态准备不算47.g/h已完成；真实组与独立结果核验后再由root登记原条件。
