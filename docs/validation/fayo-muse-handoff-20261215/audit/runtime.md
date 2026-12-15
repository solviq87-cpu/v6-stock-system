# 后台运行链与未接线审计

对 Git 树 3210a8b31d4335482cc701734a38f54e48b8c1cb 的 12,076 个受控文件进行清点。以下行号均相对 V6_BO，单独的运行证据见 [生产回执](../ops/prod.md)。首发尚未通过。代码路径可查与实际运行结果分别列示。

|环节|当前入口与消费|首发核查结果|
|---|---|---|
|行情|server.js:4300、19361 刷新股票、板块和涨停池。14304–14318、23110–23134 注册恢复与收盘留存。external_data.js 同快照校验两融来源、单位、交易日及新旧合计。|交易日不同的盘中和收盘数据不得覆盖。生产恢复为 partial。抽查 5 股价相同，但[同报价时点验证](../ops/quote-clock.json)均未知。|
|策略|server.js:20569 刷新策略卡，6972–7081 归并机会雷达，14396–14603 绑定量化批次。|确认现有代码保留策略身份。生产竞价和量化卡日期偏旧，未证实当日四体系全量真实扫描与逐股分母。|
|评分|server.js:14574、14800、15166、15583 保存原分与平滑分。kline-score-rows.js 拒绝不合资格的金额输入。|五条真实样本条件覆盖均为 partial。概率未独立校准，不得展示为已证胜率。|
|选股|server.js:5266、5854 跟踪选股，14603 发布六条件快照。15671、15716–15821 处理涨停前发现和漏网学习。|错日、无时钟、未来哨兵不得混入当日。封板前发现只计同池和先于封板的有效证据。保留哨兵上限 20，不能推定没有记录等于未入选。09.r 缺实盘异常与决定同一身份。|
|风控|server.js:10536、11276、21496、23096 对应发送治理、持仓巡检和参与生命周期。holdings.js:930 申报视图缺价返回未知。|保留原权限、委托边界和未定风险。当前行情样本不足，零风险条数不能证明巡检成功。|
|飞书|server.js:11276、11453–11520 保存意图并处理队列回执，私密失败不改发群。src/server/investment-assistant-policy.js:55–71 动态读取规则。|历史六条网关受理，未获得本轮同信号终端送达。15.b 必须保留同事件的 eventAt、detectedAt、dataUpdatedAt、strategyRespondedAt、notifiedAt，未知段不按零延迟。|
|跟踪|server.js:78、113、141、5266，src/server/daily-pick-runtime.js:114、140–160 按生产者和原日冻结，队列设容量和代际约束。|原发布记录需和选股、通知、追踪、回验用同一身份串联。现场未核齐，旧备份未覆盖当前跟踪目录新增事实。|
|自动复盘|server.js:16950、19954、23093 调度。src/server/daily-pick-runtime.js:49、54、79–85 原冻结、轮转到期更新及补史。|原 15 秒 tick 已接入，依赖主实例和配置。1、3、5、10、20 交易日不是自然日。实际 review.json 仅 7/57 条可用历史，未验全链。已有调度不等于所有独立工作器都已启用。|

## 无直接调用与重复成果

[逐模块清单](modules.csv)覆盖 src 下 750 个模块。[扫描原始结果](dependencies.json)含调用点、动态引用及未发现外部标识符的函数。Node 24 在仓库根目录执行 node --expose-internals /交接目录/audit/scan.cjs 可重建扫描。仅本地分析使用内置解析器，生产没有新增运行依赖。

- 解析 3,843 份 JS、TS、CJS 和 MJS 文件，9,540 条本地引用，解析错误 0。从 server.js 按字面引用可达的 693 个文件中未发现不可解析的本地路径。脚本传参、动态加载、配置及浏览器事件不在静态证明范围。
- 636 个 src 模块从服务端入口静态可达，73 个通过工具脚本可达，40 个只找到测试入口，1 个不被外部模块直接导入。其中 push-rules/index.js 和 content-safety.js 经服务端动态文件表载入。src/data/tactics.ts 由 tsconfig.json 编译到 public/nova，不属于漏装的后台代码。
- notification-identity-reconciliation 与 notification-dedup-audit 能做诊断，未见线上定时四方对账。quote-ssot-diagnostic 有 CLI，operational-health-failures 可消费 quoteSsot，正式服务未把真实三视图组装给该字段。此处不将可选诊断等同于已上线告警。当前不得用接收时间代替行情时点启用告警。
- server.js 中 probDefOfType、effProb、setAllStocks、readAssistantDeliveryArchive、assistantDeliveryArchiveStatus、newsWarnsSector、tradeDaysLeft 未见函数体外直接标识符引用。部分由隔离夹具或历史回归引用，保留源码，未将其计为现行入口。
- 两份短线归档分片和字节包组件明确仅供离线恢复演练。没有将它们作为线上存储补丁。短信、研究影子模块、旧订单存储及未准入的供数适配器不自动启用。其他旧分支已合并、替代与保留依据见 [分支审计](branches.md)。

## 变更证据

[原归档控制](runtime-race-before.json)与[修后控制](runtime-race-after.json)显示撤销主实例后返回 403 时，旧程序会留下 revision 1，新程序不写。另有 33 条恢复控制通过，见 [测试输出](runtime-second.tap)。仅为隔离验证。漏选隔离反例与补齐依赖后的补验见 [29 句报告](../acceptance/batch1.md)。早期补丁是中间证据，最终 c92c9cf7 另限定 preN 与分母同池，并验证冲板必须先于第一条封板。收盘冻结 HTTP 通过，见 [回执](close.tap)。两融 13 条通过见 [记录](d4.log)。最终组合以 git 目录的准确头 CI 为准。

### 新头增量

a1a3dcaf 相对 c92c9cf7 变动八个文件，增加历史绑定清单和原始字节 gzip，现共 12,078 个 Git 文件。差量限于 HANDOFF、DEPLOYMENT 和数字孪生验收目录。业务服务、公共客户端、模块及测试源码相同，沿用上述扫描。补齐原 51 条投影和固定的唯一历史绑定后，[原 8 项检查](../acceptance/binding-repair.tap)全部通过。首轮失败保留在合并记录中。

### #1127 接入后的核对

最终候选 a19b9304 承接远端 #1127。它相对 a1a3dcaf 只变更 HANDOFF、DEPLOYMENT、legacy 恢复用 app.js 及其测试中的摘要常量。全部 public 文件与 dev a7f1a530 相同。server.js、业务模块与当前 Nova 客户端无差异。版本和历史控制器 [3 项](legacy-reconciled.tap)与受影响的[两融投影、缺项和 HTTP 6 项](d4-legacy-reconciled.tap)通过。旧 D4 结果仅归原头。当前受测 Git 树为 7478f9147473a64bf254aaed90abd740f759bf6d。
