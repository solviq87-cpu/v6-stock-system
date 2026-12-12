# 原04/09：存量官方归档增量事实研究（待静态复核，未执行）

基线为 `2c961aa87c2d418ec2f389012ad0e4af46afdb4f`。本工具不新增专项、来源、研究库、调度器或界面，不接原K线、策略、知识或交易消费者。新研究只限下列两个尚未见已有结果的维度；不是04整项或09.a/h预先通过。

## 继承与输入

原资料均在 `docs/validation/fayo-data-capability-20261211/real-intake-20261212/`。继承 `consumer.json`、`independent-seat-audit.json` 已有4份/40席位/190条A股及84比较0差异，不重做这些计数或独验。既有统计检索范围为该目录README、consumer、独验结果与原 `lhb-evidence`/`official-security-observations`；未见下述方向集中度或预定年末生命周期切片，不能声称穷尽仓库外所有研究。

北交所与深交所法律原文已保存，分别SHA256为 `31175bd12ff21ab20d639bcb0c9a99186d799d25d6b723f506289ee96d8f5d10`、`5398c463263421a98cbf90918dcaa16d6d70ef80f2052a9d0c19c1606ab27936`。仅沿原声明的非商业浏览下载、离线研读用途，不授予商业使用或再分发。SSE不在新增使用范围。原raw、席位名称/逐行金额不再复制或输出到公有研究记录。

### 北交所：2026-12-11四份明确披露

固定920092、920196、920298、920309。`disclosures.json`只保存文档身份；原consumer的depts按名称合并，已经丢失原方向/排名，不能反推。因此仅为首次方向指标读取已有4份JSONP：严格JSON解析，绝不执行JavaScript，不重跑原C整组consumer或84次对账。

复用原文档manifest、meta、source-inventory、JSONP包装和单位页合同。身份为原披露id+方向+原pm，原始行不按机构名称去重，匿名同名不认定同一主体。买榜只取 `data[0].inList[*].jgmrje`，卖榜只取 `data[0].outList[*].jgmcje`；每方向原前五列表单独计算：

- 前五内部金额集中度HHI = 五个原方向金额平方和 / 该方向五额合计平方。
- 最大席位金额占比 = 该方向最大原金额 / 该方向五额合计；并列只报告原排名，不输出机构名称。

原金额必须是十进制字符串，按原元单位解析成BigInt分，不把已舍入Number冒十进制原值。保留精确分子/分母；显示比例四舍五入到12位小数。金额缺失/格式不支持、方向/排名缺失、单位未知或合计为0，各返回明确unknown；0金额本身有效。不同方向、条目不相加/相减，不推全股成交份额、净流、机构主体集中度或全市场情况。来源身份/hash变化则拒绝整组，不发布旧输入结果。

### 深交所：已终止A股上市实例的后验切片

只读取既有 `securities.json` 中 `exchange=SZSE, shareClass=A, sourceRef=szse-delisted-xlsx` 的已规范实例，不重新解析XLSX。原213中的23条B股不进入研究。按原identity（含上市日期）识别实例，不仅按symbol去重；同实例冲突拒绝，完全相同重复不成为新实例。

事先固定六个年末日期：2000、2005、2010、2015、2020、2025年12月31日，不事后选截点。每个截点只报告以下四个互斥数量：

1. 后验重建存在：上市日≤截点<终止日。
2. 未上市：截点<上市日。
3. 已终止：终止日≤截点。
4. 日期边界未知：日期缺失/非法、终止早于上市、原identity或日期含义不符。

这是有限、按后来的终止档案选出的190个实例，不是全深市、全A、完整退市历史或无幸存者偏差研究。它回答“今天档案声明的生命周期在这些日期如何分布”，不回答“当时系统已知/允许交易哪些证券”。来源元数据零行与工作表213的冲突保留；历史名称、ST、停牌均unknown，不填默认。

## 时钟、保存与唯一执行门禁

生命周期本地可用时点1797066245836、披露本地可用时点1797066436974及逐文档原receivedAt原样保留。来源首次公开/首知时间未知，不拿本次计划或执行时间回填。结果的 `recordedAt` 只在实际执行外层取当前钟。所有结果均 `historicalDecisionCertified/canTrade/canNotify/canTrain=false`。

本轮仅准备脚本与私有O_EXCL计划，不运行统计、不声称通过。私有owner归档目录必须0700，计划0600；计划绑定准确工具提交、工具字节、全部既有输入的长度/SHA、上述参数和限制，不复制raw。静态复核后由root另写0600 `authorization.json`，精确绑定计划SHA和源码提交、`allow:true`。脚本不会生成授权。

唯一组应由原runner在Node22、原 `V6_BO/tests/helpers/deny-network-connect.py` 内核出站拒绝下执行，外层30秒、CPU5秒、V8 old-space256MiB、core0。256MiB是V8 old-space而非整个进程RSS承诺。标准输出/错误、退出码、命令/源码hash由原runner存到同一owner私有归档，不依赖私有Node绝对路径。脚本入口为：

```text
node --max-old-space-size=256 V6_BO/docs/validation/digital-twin-20261211/official-archive-increment.cjs --execute-reviewed-plan /PRIVATE/OWNER/plan.json /PRIVATE/OWNER/authorization.json
```

计划和授权通过后、首次计算前O_EXCL写execution-claim；已有claim不自动重跑。全部输入提交前再验原hash；仅私有结果/完成或失败产物，O_EXCL并fsync、不覆盖旧件。失败保留，不循环重试。此准备不启动研究进程、不改生产、零采集/模型/SDK/API/新费用。

执行成功后另形成中文真实数值解释、未知与源身份，公有仅允许聚合、方法、范围及hash；是否满足原04/09自身条件由结果后独立判定，缺项仍保留。
