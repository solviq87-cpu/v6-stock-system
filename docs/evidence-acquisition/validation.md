# 专项验证记录

## 环境与口径

开工基线为 `fdf171efb22c56973580b4d3804eade50cd4ebc3`。#659 合并后重新取 `dev` 的 `c958da0c151255dc72abd762726e884cc3a3aadd` 为对照，首次代码提交为 `216834b8e100f839b0451fc35252ac617b942330`，最终业务代码为 `b75531e361f2a0dce86a490b388b9821349accfa`。各固定提交分别在独立 worktree 运行。北京时间 2026-12-01 晚间，在 Linux x86_64 容器（4 vCPU 配额、16 GiB 内存限制）内使用独立 worktree 和临时 HOME。Linux 内核 6.18.64，Chromium 156.0.8078.79。Node 22.23.5，轻量 Python 3.13，独立模型环境 Python 3.12.14、scikit-learn 1.8.0、LightGBM 4.6.0 和 XGBoost CPU 3.1.3。各版本使用相同解释器，模型原生线程池为 1，回归文件并发为 2。

全回归定义沿用根目录 `npm test`，包含 `V6_BO/tests/*.test.js` 与 `*.test.mjs`；独立策略实验室、服务启动和网络依赖审计另外执行。TAP 分母取 Node 输出的 tests，跳过、取消和失败单列。运行时长为进程墙钟时间，CPU 为整次子进程树消耗的用户＋内核时间，峰值 RSS 为单个子进程最大值。共享测试机存在调度噪声；这些数值不构成生产 SLA。

## 反向情形与证据路径

以下路径相对于 `V6_BO/tests/`，表内短名均有 `.test.js` 后缀。桩响应验证业务状态转移和拒绝边界。请求失败、修订、权限限制的独立上游观测在本目录的供应商记录中单列。

|任务书编号|受检问题|用例及限制|
|---|---|---|
|1–3、21|主备故障、全部失败、恢复|phase4-market-failover-recovery、historical-quality-hardening、fayo-d-failover-recovery-integrity。核对故障后尝试清单、缓存身份和恢复回执|
|4|接口改名|six-photo-akshare-compatibility 检验 AKShare 新旧函数名、实际调用名、异常后不盲试别名；未登记改名的自动发现尚无验收证据|
|5–8、13、15|字段漂移、空值、零值、迟到、时间错误和错证券|market-data-quality-gates、quote-source-window-quality、fayo-d-pit-macro-source-integrity、data-source-readiness-audit|
|9–10|同上游接口、新闻转载|multi-source-publisher-lineage、news-evidence-content-coverage。原文去重针对相同标题及正文；改写转载的语义识别未验收|
|11–12|传闻、标题与正文冲突|phase4-issuer-news-integrity、fayo-a-news-integrity。新闻标题和否认正文可回归，复杂 PDF 全文解析仍需独立样本|
|14、20|财报修订、防未来信息|sec-companyfacts、historical-corporate-pit、historical-cross-source-safety，涵盖有日期的申报修订与交易生效边界|
|16–19|正反证据、高分缺证、重算、撤销|news-final-recommendation-gate、news-producer-dispatch-recheck、risk-workbench。检查新闻回撤、排队消息再次核验和来源冲突的解除条件|
|22–23|重启与并发|evidence-market-acquisition 检查恢复重试时刻、并发任务去重；多实例生产故障切换另验|
|24–25|后台争用、实时风控|worker-budget-jobs、assistant-priority-queue 验证资源槽和优先级。交易高峰的生产 P95/P99 延迟尚无观测|
|26|不可信文本|evolution-workflow 测试指令注入、权限升级等输入；外部恶意 PDF 沙箱未在本次验收|
|27–29|双端、原策略和推送|cloud-dual-device-refresh、strategy-engine-boundaries、news-producer-dispatch-recheck、独立策略实验室以及隔离完整服务双入口。本地 API 和合同测试不能替代物理 PC/手机联机验收|
|30|新增处理耗时和存储|相同批次重放，对比 CPU、墙钟、峰值内存和归档字节；实盘业务负载未采样|

## 未取得的验收数据

生产关键证据总需求分母、正式推送的人工真值、遗漏推送集、跨策略样本外评估、生产成本与延迟均缺少本次同一条件下的观测。生产风控与账户接口验证须由有权限的总管完成。未向真实账户执行操作，未向用户发送正式提醒，未部署。

## 同批真实响应的业务回放

2026-12-01 保存东方财富 F10 四只股票的最新报告期与单季响应各一份，8 份响应均含 12 条记录。以同一保守观察时刻 `2026-12-01T12:36:00Z` 调用两个版本的 `parseFinancials → financialFeatures → buildFinancialHealthEvidence`；消费层状态取 `metrics[id=operatingCashToProfit]`。保守观察时刻晚于所有输入落盘，原始文件仅保存在本机临时目录。股票均取截至 2026-09-30 的最新报告，两个端点来自同一供应商。

|股票|报告期原始响应 SHA-256|单季响应 SHA-256|消费状态（基线 → 专项）|值与单位|
|---|---|---|---|---|
|600000|`0097360abf15caa710a9b24126bafa151caed21ec1565df85dc167284e1f8ea3`|`7b8eceb57f80a5eb81682cbb26e57bdc30861b5b0d3f262274938ba1ff06ac82`|unknown → unknown|缺项|
|600519|`c6cb34d4f3ab4169b5fbe99c97fbc12bcf880d0d91efb61e35a2bb73ed9d229c`|`bb9fae8050868a263602dcd3c753e01c34e7b20567dbd198b809a3ca6d20ef85`|unknown → observed|1.259930743101 倍|
|000858|`855076ac1e5d955c2f13f2b34c42e704c6d8f7cef279d5eaa2425382f6715af7`|`5094209b69905d10566e402d14cdda4379879f33309d7548b98463a949804504`|unknown → observed|0.004682793948 倍|
|000001|`8358402d4059257423398f9e2012e8993687da96a4d7e1c6219d90c4aee8b43e`|`5382cc27a038d42e5b6e6ea21a10371eb49fce2b8a82b1c344f20fee9a12e388`|unknown → unknown|缺项|

该字段在两个有可比科目的非金融样本中从 0/2 提高到 2/2，两家银行对照均保持未知（0/2 误填）。四个研究输出的 `canTrade` 始终为 false。分母为这次点选的观测样本，不能外推到全部 A 股；上游原始年报逐笔核实率与线上持续可用率待测。

## 热路径资源对照

合成 64 个具有供应商修订时刻的标题/摘要（同一证券、不同事件）；向相同新闻台账连续送入同一批 6 次，再读取收齐后的时点视图。每批含 64 条、每次接收时钟增加 1 秒。运行时没有网络操作。基线 c958da0 与冻结代码 b75531e 分别建立空目录，每版全新进程交替运行 10 次。下表为各项中位数，RSS 含 Node 运行时。2026-12-01 13:27 UTC 测量期间同一主机并行运行全回归，CPU 时间和磁盘字节比墙钟时间更适合在此环境比较。[20 轮测量逐次记录](validation/news-benchmark.jsonl)

|版本|归档的版本总数|六批新增记录数|墙钟 ms|CPU ms|峰值 RSS KiB|磁盘净留存 B|文件系统输出块|
|---|---:|---|---:|---:|---:|---:|---:|
|基线|128|64, 64, 0, 0, 0, 0|173.79|167.63|61614|124166|1024|
|专项|64|64, 0, 0, 0, 0, 0|117.14|115.31|61236|62737|512|

首轮已观察到修订版本，随后重复响应没有新事件或新修订。基线对第二次响应多登记了 64 个版本。专项每轮保留 64 条。十轮重复使用同一组输入，唯一事件数仍为 64。磁盘净留存按归档目录常规文件字节量统计。该测量局限于采集与查询，不覆盖开盘交易队列。

下面的复测脚本在任一目标 worktree 根目录执行。

```javascript
'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {performance} = require('node:perf_hooks');
const journal = require(path.resolve('V6_BO/src/core/news-evidence-journal'));
const now = Date.parse('2026-11-23T16:10:00+08:00');
const directory = fs.mkdtempSync(path.join(os.tmpdir(),'fayo-measure-'));
const rows = Array.from({length:64},(_,i)=>({code:'event-'+i,title:'fixture '+i,summary:'corrected text '+i,
  showTime:now-3000,revisedAt:now-1000,url:'https://example.test/disclosure/'+i,stockList:['1.600000']}));
const disk = p => fs.statSync(p).isDirectory() ? fs.readdirSync(p).reduce((n,f)=>n+disk(path.join(p,f)),0) : fs.statSync(p).size;
try {
  const resourceBefore = process.resourceUsage(),cpuBefore = process.cpuUsage(), start = performance.now();
  const batches = [];
  for(let k=0;k<6;k++) batches.push(journal.captureProviderBatch(directory,rows,{now:now+k*1000}));
  const q = journal.queryAt(directory,{now:now+6000,asOf:now+6000});
  const cpu = process.cpuUsage(cpuBefore), res = process.resourceUsage();
  console.log(JSON.stringify({seconds:(performance.now()-start)/1000,cpuUs:(cpu.user+cpu.system),maxRssKiB:res.maxRSS,fileSystemRead:res.fsRead-resourceBefore.fsRead,fileSystemWrite:res.fsWrite-resourceBefore.fsWrite,
    retainedBytes:disk(directory),captures:batches.map(b=>b.captured),rejected:batches.map(b=>b.rejected),total:q.total}));
} finally {fs.rmSync(directory,{recursive:true,force:true});}
```

## 基线、首次提交与首轮开发快照

2026-12-01 在相互隔离的 Git worktree 执行根目录 `npm test`。以下各行按当次实际 TAP 汇总，工作目录、命令、UTC 起止时间、资源测量、返回码与原始输出哈希均可核对。[压缩日志索引](validation/log-index.json)

|版本|总数|通过|失败|条件跳过|墙钟秒|
|---|---:|---:|---:|---:|---:|
|开工基线 `fdf171efb22c56973580b4d3804eade50cd4ebc3`|11975|11974|0|1|415.62|
|#659 合入后的基线 `c958da0c151255dc72abd762726e884cc3a3aadd`|11977|11976|0|1|576.90|
|未提交的首轮开发快照，父提交为开工基线|12010|12007|2|1|582.77|
|专项首次提交 `216834b8e100f839b0451fc35252ac617b942330`|12014|12013|0|1|582.53|

各版本均无取消项。跳过项为 Linux 不具备的 Windows PowerShell 原生执行。后三套并行占用同一宿主 CPU，不能按全量运行墙钟推算生产延迟。首轮快照在开工基线上包含 33 个修改或新增文件。[当时逐文件 SHA-256](validation/first-snapshot.json)

首轮快照第一处失败为原来源目录计数未随国债路线从候选变为命名适配器而更新。第二处为并发冻结协议夹具写入就绪 JSON 和父进程读取重叠，文件已存在但内容尚不完整，导致 `Unexpected end of JSON input`。专项首次提交的全量通过；随后将该夹具改为先写临时文件再同目录重命名，保持原并发断言，并在 10 个独立进程重复通过。

在首次提交上，来源审核浏览器实测 320、390、1440 像素宽度；待核验详情还在 390 和 1536 像素验证成功、ENOSPC 与非当日状态。隔离环境没有证实用户物理设备、真实推送或生产网络路径。

## 收益率档案回退演练

在临时研究库混合两份合成的 World Bank 年度修订与 249 行真实财政部 CSV，模拟先安装新版、退回旧版继续写入、再升级。旧版 c958da0 先写原系列，候选 e9a333c 和最终 b75531e 在两个独立临时库追加财政部原件。旧版概览仍能读取 1 个原系列，新版读取 2 个系列。旧版随后写入 World Bank v2，新版校验两个系列均可用，财政部原字节 SHA-256 仍为 `cf2fa3da7f160384b63d2ead698532b1d76cd9f789ce4911e2304db85b14e6d5`。新闻归档有不同的格式兼容条件，交接见 [历史证据报告](history.md)。两轮演练的原始结果分别见日志索引的 `handoff-treasury-rollback` 和 `release-treasury-rollback` 项。

## 最终提交的定向复验

下表均来自冻结业务代码 `b75531e361f2a0dce86a490b388b9821349accfa`，`V6_BO` 目录的 Git tree 为 `b9d30dead52a13a6a310b09161d2fc70bd8c4848`。各组测试存在交集，不能把行数加总成独立样本数。索引中 `release-*` 对应本提交，只有 `release-counterfactual` 使用基线生产代码叠加新版测试。[逐命令、起止、资源和原始日志](validation/log-index.json)

|组别|观测结果|
|---|---|
|改动的 18 个测试文件|在基线检出目录只替换或新增这 18 个测试文件，执行 215 项，164 通过、51 失败。基线缺少新建的公告导入及国债模块，两个测试文件在加载阶段失败。冻结版本完整执行 225/225，通过同源报价、模拟目录、公告撤回、财务缺项等反例。两次分母随成功加载的用例变化|
|相关业务组合|537/537 通过，包含改动的用例和相关历史、风险、新闻、行情补证、推送与优先级调用链|
|来源、策略及安全|来源套件 66/66、独立策略实验室 20/20、网络依赖审计自身的 Python 测试 12/12。未取得本期四套策略的独立样本外业绩|
|配置、服务与网络|原有 npm check 校验通过，含 89 个原生前端模块。单独检查 1776 个 Git 跟踪的运行时文件，未发现已配置的托管模型、第三方遥测或外部页面资源特征；禁出站启动、正常启动和桌面/手机共用服务入口均通过|
|八份真实响应回放|四只股票、96 条上游行；输入哈希、最终消费状态与上表一致。现金流指标 2 条有值，2 条因缺项保持未知，四组均无交易权限|
|隔离浏览器的六个既有入口|来源审核 320/390/1440 像素，无页面异常或意外外部请求；待核验抽屉在 390/1536 像素成功读取，另验证移动宽度 ENOSPC 与非当日记录；风险、情报与决策版面各通过 390/1366 像素，风险原账、决策账本保持一致；助理通过 390/1440 像素存取与故障恢复。发送正式消息数为 0|

待核验抽屉使用本地测试账户与合成台账。它返回的 `available`、`failed`、`not-current-date` 以及原台账、策略池前后一致性断言结果均在 `release-browser-pending`。物理手机、实盘网关、推送终端送达及生产部署仍待总管验收。[桌面成功截图](validation/viewport/success-1536.png) · [移动宽度成功截图](validation/viewport/success-390.png) · [移动宽度空间不足截图](validation/viewport/ENOSPC-current-390.png)

## 冻结前后独立全回归

2026-12-01 UTC 各自运行根目录 `npm test`，两轮的条件跳过均为 Windows PowerShell 原生用例。未执行的条件用例单列。

|版本|UTC 区间|用例|通过|失败 / 取消 / 跳过|墙钟秒|子进程树 CPU 秒|最高单进程 RSS KiB|
|---|---|---:|---:|---|---:|---:|---:|
|`e9a333c4baf4d24d6510b20adc8597bf038f6ad3`|13:20:06.082 至 13:27:08.706|12034|12033|0 / 0 / 1|422.62|808.42|457396|
|`b75531e361f2a0dce86a490b388b9821349accfa`|13:27:09.556 至 13:34:10.521|12035|12034|0 / 0 / 1|420.97|810.67|468120|

在候选 e9a333c 之后，最终代码补充了原始巨潮整页响应声明的保留与扫描器回归。对应反例进入本轮测试，冻结代码回执支持独立复核。[最终全量原始 TAP](validation/release-full.log.gz) · [候选全量原始 TAP](validation/handoff-full.log.gz)
