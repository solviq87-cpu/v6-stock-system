# 第四阶段账户域续接检查点

本记录仅管理 B07/G01/G02/G03/G04/G08，原第四阶段分母仍为 120；不替代独立审计台账，不把本批 166 个定向测试当作整机签收。

- 开工基线：`51cea27f0ec77ebd28239fee3d8d07f5b7982c5c`；分支 `work/fayo-stage4-account-close-20261203`。
- 完整保存 SHA 以此文档所在 Git 提交及远端回读为准；后续共享集成必须重新绑定最终 SHA。
- 仅使用系统临时目录、原生隔离 HTTP fixture、明确标记 `simulated` / `isolated-test-not-official` 的研究资料；真实账户、凭据、交易及外发均未操作。
- 原实现：`paper-application-service.js`、`paper-account-ledger.js`、`paper-order-state-machine.js`、`trading-fees.js`、`corporate-settlements.js`。原消费者：`POST /api/research/order-account`；正式原生页面 `public/nova/operations.js` 的权威账务工作台。未新建账本、账户引擎、数据库或常驻服务。

## 真实反例和改动

**S4-ACC-001（G02，P2）**：原均价反复使用已舍入四位的上次均价。100 股@10、200 股@10.01、后续十次100股@10.02，原值10.0170，独立整数分总额/1300股为10.0169。修复仅改变新订单状态的均价算法：从原始成交金额补偿求和后一次舍入，`averagePriceVersion:2`。现金、费用、FIFO批次及原成交字段不变。原无版本状态按 V1 原算法逐字段/指纹严格重放，读操作不迁移、不写回；未知版本拒绝。

**S4-ACC-002（B07，P2，共享前端修复另行引用）**：原 `position.sellable` 是上次入账时缓存，跨日读不能表示当前可卖；原页面成本取 `costBasis/basis`，实际成本位于 `lots[].cost`。后端在原 `reconcile` 回执增加 `positionReadout`，绑定原快照版本、指纹、中国交易日和检查时点，复用原账本 T+1/公司行为及预留逻辑，给出合资格、待卖预留、当前可用股数与明确剩余成本。原快照保持原样。主前端由产品工作线单一负责，本分支不修改主前端。

`result.positionReadout` 合同：`version/accountRevision/snapshotFingerprint/accountFingerprint/tradeDate/checkedAt/readOnly/canTrade/source/positions`。每行含 `symbol/quantity/remainingCost/costKnown/lotCount/recordedSellableQuantity/sellableQuantity/lotReservedQuantity/pendingSellQuantity/availableQuantity`。成本单位人民币元，为剩余批次总成本且已含买入费；不得再次加 `lot.fee`。明确零成本合法，缺失成本返回 `null`。读回不授权订单。

## 六项逐行状态

| taskId | 原要求及本批实际证据 | 实现/消费路径与输入时点 | 当前状态、限制及下一步 |
| --- | --- | --- | --- |
| B07 | T+1新买不可卖、跨日缓存与当前资格区分、卖单预留/取消释放、配股5股及整仓零股退出均经实际HTTP；当前可用不得重复扣减或漏扣。 | 原submit/fill/cancel/settle/reconcile→原账本；新`paper-account-readout.js`只读投影。冻结11-16至11-18中国交易日，每次行情timestamp与原测试时钟一致。 | API隔离核验通过；双端当前可卖/成本展示由产品线接续；交易所/证券类别制度正式认证及最终整机不由此测试追认。 |
| G01 | 原申报、部分/最终成交、取消、不可成交分开；停牌、封板价、错股、过期、错误成交量单位拒绝且权威文件逐字不变。 | 原HTTP→application→订单状态和账本；无券商连接，行情显式simulated，研究撮合仅在已有量能/价格门禁内。 | API隔离核验通过；不把研究成交冒充真实排队或成交保证，真实执行仍无授权。 |
| G02 | 部分成交余量、取消后拒绝成交、重复回执幂等、冲突回执拒绝；独立整数分均价反例修复，旧状态读不改写、后续真实成交自然生成V2。 | `paper-order-state-machine`、`paper-order-store`、application与ledger-reconciliation共同消费者；真实HTTP连续13次成交。 | 缺陷修复及相邻定向通过；最终集成SHA全量待根执行。旧运行程序回退限制见下。 |
| G03 | 同订单当日最低佣金只计一次；日期有效费率切换、转让费、卖出税、部分成交差额及明确费用证据通过真实HTTP。 | 原`trading-fees`→原application feeFor→同一账户事件；冻结研究费率v1/v2，v2在生效日前已知。 | API隔离核验通过；夹具费率不是实际券商账单或三所正式费率认证；未改原成本配置。 |
| G04 | 独立算术逐批核对：100股成本1005.10，200股成本2100.21，后批200股成本2205.22；FIFO出售前两批，费用不重复加，剩余批次原样。 | 原账本交易→现金、lots、costBasis、realizedPnl；新只读成本仅汇总明确lot.cost。 | API/FIFO算术核验通过；未切换成本算法。主页面读回与双端由产品线验证。 |
| G08 | 跨三日买卖、部分成交与取消、独立进程重开权威文件、配股现金扣款/新批次、幂等权益、冲突拒绝、205股分200+5退出。最终现金100691.57，逐笔已实现盈亏691.57，与初始现金100000守恒。 | 实际HTTP原后台和独立Node进程重建原application只读服务，所有状态为系统临时夹具。另运行既有SIGKILL/损坏恢复反例。 | 隔离核验通过；不冒充真实停牌/券商结算、自然交易日、全后台长期恢复或独立备份介质现场验收。通用恢复目录安全缺陷归独立审计，账户专属备份衔接另记。 |

## 命令与结果

1. 新均价反例修复前：`node --test tests/stage4-paper-average-price.test.js`，4项中1过3失败，实际10.0170/10.0172而期望10.0169/10.0171；原始回执外部`accounts-average-before.log`。
2. 新当前可卖读回反例修复前：`node --test tests/stage4-paper-account-readout.test.js`，1失败，缺`positionReadout`。
3. 原生HTTP接线：`node --test tests/stage4-paper-account-http.test.js`，2/2，0失败/取消/跳过/TODO。跨日确实使原登录到期；通过原密码API重新登录继续，没有延长或绕过授权。
4. Node22.16.0定向23文件，`--test-concurrency=2`：166/166，0失败/取消/跳过/TODO，约15.1秒。包含以上3个新测试文件、原订单状态/存储/账本/对账/费用/公司行为、原15秒报价、自动执行、真实HTTP计划/条件单和SIGKILL恢复测试。完整命令及原始TAP在外部`/workspace/fayo-resume-evidence/next/accounts/account-domain-targeted.log`。

没有运行本批整仓回归、最终浏览器双端、自然交易日或生产实机验收；这些证据须由最终组合版补齐。

## 成本、兼容与回滚

- 新增运行依赖0，外部服务/API调用0，未复制第三方源码；数学修复及投影为原工程实现。均价重放仍O(事件数)，只读持仓投影O(批次数+持仓数+订单数)，待卖预留一次归组且超安全整数时保持未知，本批未做整机性能优越性承诺。
- 无账户格式迁移，读V1不写V1；新状态显式V2是添加字段，旧客户端可兼容读既有字段。静态容量及最低Node22.6由最终集成另验。
- **程序回退必须保留V1/V2兼容读回**：完全旧的reader不认识V2状态及其指纹，不能把旧程序直接指向已生成V2的新权威文件。需要回退新功能时保留此兼容读取和数学识别层，禁止用旧备份覆盖合法新增成交或权益数据。尚未进行任何生产迁移/部署。
- 展示读回可回退到明确未知/上次缓存，不能回退为伪造当前可卖；现金、订单、费用、成本及原风险门禁不放宽。
- 下一批：账户专属`authority-audit-backup.js`目录所有权竞态复现与修复、共享前端读回交叉验证、最终集成准确SHA全量及现场阻塞清单。

## 账户备份恢复相邻修复（独立审计 AUD-P1-002 的同一缺陷续接）

本批继承独立审计 `aa69ebfc57cb1b96c8dbd4f5c293bef5ffb1ba57`、`03391afc63415578832a0216cf37782f6de10426` 及 `0312883e2165f3e82a36c338dd3b4770dd697e67`，不把它们另计为账户工作线新发现。总管将底层恢复成功回执的最小兼容扩展及账户专属外层交给本分支单一修改。

- 新最小反例3/3修复前失败：inner restore完成后替换外层stage、lower backup失败前替换metadata临时目录，会被外层finally误删foreign.txt；最终发布rename前替换父目录为符号链接，会把foreign目录发布为verified。均为临时目录故障注入，未操作生产。
- `eb47e80517907cb44d057cc7ac2c70fcb1ffcfc0` 给底层成功restore增加 `publicationIdentity:{dev,ino}`，最后sync后再次核验原目录身份；预览/失败无成功身份。该回执不是令牌，不包含配置或秘密。
- 外层 `authority-audit-backup.js` 复用审计线 `private-output-directory`，绑定原parent/临时stage的retained descriptor，清理前核验对象身份，最终发布后核验完整成员、原账户快照指纹、审计头和事件数。inner会合法替换初始空目录，外层必须消费底层发布身份，不能事后盲信lstat；缺身份即拒绝。
- 同时保留初始目录描述符到清理完成，防止其被inner删除后inode立即复用、让foreign目录误匹配旧stat而被删除。没有保留描述符且身份不确定时留存受保护临时目录，不冒险递归删除。
- 新5项外层/3项底层，以及原普通/加密备份、CLI、账户审计轮换、恢复、字节完整性、部分写入及SIGKILL相邻入口合计88/88，0失败/取消/跳过/TODO；完整TAP见 `account-close.authority-after.tap.gz`，修复前见 `account-close.authority-before.tap.gz`。
- Linux/WSL受保护写入使用原目录描述符；另验证描述符不可用时普通备份/预览/恢复仍可运行。此模拟不冒充Windows现场或对恶意父目录的OS隔离保证。备份格式和现有账户状态未迁移；仍须最终组合SHA全量、正式恢复及独立介质现场验收。
- 回退：保留共享目录身份防护和底层publicationIdentity，暂时停用受影响的账户审计包发布，不回滚账户/审计新增记录，也不退回裸路径递归清理。

### 原成交暂存入口的相邻核验

继续追踪同一 `AUD-P1-002`，确认原application手工`fill`的`.paper-stage-`与原自动`saveLegacy`的`.legacy-stage-`也有目录替换后裸finally误删的问题。两条真实入口反例修复前2失败、普通兼容1通过；修复后复用同一个原账本`stagedTransaction`，保留原父目录/暂存目录身份，原ledger仍负责金额、FIFO、T+1及幂等。目录变化使整笔权威事务拒绝，外来目录保留；原权威快照逐字不变。该修复不扩大为主快照原子写入或全仓任意存储已认证。

增加上述反例与helper无retained descriptor的普通兼容后，账户域24文件最终定向169/169，0失败/取消/跳过/TODO；原15秒、最终fsync跨界拒绝、已提交重试、实际HTTP链路及多日费用/成本守恒均保留。精确源提交应取本记录本次Git提交；最终集成必须重新跑相应链路和全量。前后原始回执分别为 `account-close.paper-stage-before.tap.gz`、`account-close.account-domain-stage-after.tap.gz`。
