# 绯曜 FAYO · personal.4 隔离安装验证

2026-12-29，个人试用开发候选。按 [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168) 北京时间 17:30 增补要求核对。**22 池已有工作台入口，尚未完成真实全市场生产和本人飞书送达验收。**

## 安装和恢复

- [隔离安装包](FAYO-selection.zip) 使用 `integration/fayo-1151-personal-governance-20261229` 的 [2660dcc00dcc9406001799397367414bf920915e](https://github.com/solviq87-cpu/v6-stock-system/tree/2660dcc00dcc9406001799397367414bf920915e) 构建。后续证据提交补充说明、测试和产物，不更换运行代码。
- SHA256 为 `9085b1ef6e5f85a18af498da181a672f3d10abd01c40385b971526878c47f600`。压缩包 1,442,393 字节。已核对包内清单和 [264 个运行文件的 SHA256](evidence/runtime-sha256.json)，逐件对照固定提交的 Git 内容一致。没有生产签名或线上 CI 放行声明。
- 适用于 Linux 或 WSL 新目录。需要 Node 22.6 以上、Python 3、curl 和 flock。沿用原宿主脚本目录名。按包内 [PERSONAL.md](../../../V6_BO/deploy/windows-host/PERSONAL.md) 操作，使用私有初始化凭据自行设密码。仅本机回环监听，未启动公网服务。工作台关页后要保持宿主运行。没有 Windows 原生安装器。
- 在解压的 `tian-shu-windows-host` 内，先运行 `sha256sum -c SHA256SUMS.txt`。核对成功后用 `sh init.sh --home "$HOME/.fayo-personal" --bundle "$PWD"` 初始化全新目录，再用 `sh start.sh --home "$HOME/.fayo-personal"` 启动。入口为 http://127.0.0.1:8787/ 。首次本机凭据存放于 `$HOME/.fayo-personal/run/owner-setup-token`，请勿外传。
- 备份、恢复和回退前停止服务，保存完整私有安装目录，使用匹配版本的宿主工具将副本恢复到新位置。切勿把旧副本覆盖回新增记录。原完整版保持 `f70ee23781e88556096b0f6855b3511302681466`，精简交接基线为 `9664a7410882b9b144330324c15062ec12ba8853`。旧补丁未重放。

## 本次实际验证

[结构、清理范围和复现](README.md) · [22 池原件及未接通项](pools.md) · [浏览器记录](evidence/browser.json) · [安装记录](evidence/install.json)

|范围|结果|证明边界|
|---|---|---|
|[个人版](evidence/personal.tap)|99 项通过|Node 22.24.0。原池算法、证据、去重、回看、风险、断网私密通知和失败分支。包含单测与隔离样本。|
|[架构与缓存](evidence/architecture.txt)|249 个可达依赖，18 个测试文件通过|与上行同组，不能相加。工作线程、模块边界、重复实现、体积、静态白名单及旧缓存升级。缓存后缀 `2d696d2b5a55`。|
|[名册与资金](evidence/related.tap)|52 项通过|原交易所解析、板块覆盖、量额及资金回执。初次沙箱禁止 Python 子进程，原断言在允许启动子进程的隔离环境复跑。|
|[宿主构建](evidence/build-tests.txt)和[发布兼容](evidence/compatibility.txt)|31 项和 37 项通过|原构建、签名门、停写、恢复与回退兼容检查。未部署。|
|实际安装|临时本人身份完成初始化、登录、权限拒绝、后台文件变更、关页扫描、重启和篡改拒绝|在首次请求前核对落盘结果。原始 600007 日线两批到达，首批到检查点 108 毫秒，计算分别为 80 和 100 毫秒。仅本机测量。|
|原池文件变更|隔离接力归档写入后、查询前已有检查点，二进三与连板接力共享信号，撤回后不再展示|原始日期留档，不参与推荐。微型交易所档案与合成日线另验证完整零、命中及缺少非命中证券。|
|版本切换|旧版 → 新版 → 旧版 → 新版，另验停机备份和新目录恢复|对照 `ef9367eeedb7f428807377dd1f937951e87489c3` 的独立试验目录，只转移隔离测试账户和原件。生产更新授权未验证。|
|页面|375、390、402、430、1366 像素下操作，另检查 320、393、1536、1920 宽度|Chromium 模拟。涵盖 22 池、竞价与接力切换、次日计划、历史有结果、资料不足、零命中、风险、搜索复制、跟踪、授权收件、撤权与重登。未使用本人手机。|

![策略页](evidence/strategies-390.png)
![个人选股](evidence/daily-390.png)
![桌面宽度](evidence/daily-1366.png)

[历史档案复验](evidence/archive.json) 使用同一包的 24 只历史股票。12 月 24 日有 9 条形态观察。相对交接版的 8 条，补齐价格、前收变化和真实量比后增加 688981。12 月 25 日 12 条，28 日无数据返回 null。688981 两日量比分别为 0.9387 和 1.0857。600007 的相邻未复权收盘价从 21.00 到 21.24，变化 +1.1429%。缺人民币成交额凭证，观察无正式推送和学习资格。

## 旧断言仍未通过

[逐文件指纹及差异](evidence/legacy-comparison.json) · [前轮原因定位](legacy.md)

对精简源提交 9664a741 和本次 2660dcc0，在同一 Node 版本逐个执行下列未改动文件。测试文件的 SHA256 相同。两版均有 117 项通过、20 项失败，另有一个文件在注册测试前加载失败。以下计数不与上表合计。保留所有失败，未重新冻结基线。

|V6_BO/tests 中的原文件|两版通过 / 失败|未通过原因|
|---|---|---|
|learning-outcome-integrity.test.js|10 / 9|抽取原单体学习写入函数。一个报错从缺 openUserConfigStore 变为缺 seedLearnFromHistory，其余失败名称和状态相同。|
|feishu-archive-admission.test.js|11 / 1|原服务端 pushedToday 抽取失败。|
|fayo-ux-acceptance-group1.test.mjs|7 / 3|旧路由、工作区和界面字面量断言。|
|stock-measurements.test.js|40 / 1|原 studio 测试定位点缺失。|
|fayo-listed-policy.test.js|1 / 2|同一原 studio 定位点缺失。|
|closing-card-snapshot.test.js|20 / 1|原页面 closedPoolArchiveState 不存在。|
|phase4-live-fourteen-evidence.test.js|28 / 3|依赖旧单体十四条件、竞价及 chartFocus 源码。|
|market-breadth-publication.test.js|加载失败|引用旧页面 stateObservationLines，未进入测试计数。|

## 仍未开放

当日行情、同批竞价分时、全市场已结算日线、封板、板块成分、日内资金、完整新闻覆盖及有效模型须分别具备原凭证。部分仅在原服务内存中存在的采集结果无法从档案恢复。现版读取可核对的私有原件，**没有新增获准的行情源**。原池接口缺证据标未判定，留档单列。今日没有被验证的正式候选。盘中 10 分钟分批、重点 5 秒和 15 秒即时资格均未实测达标。

原有私密渠道、本人、主实例、时效、静默、额度、撤权、发送前复核和持久去重仅作断网验证。无获准实发，原件不能给自己授权。网关回执不能代表本人已读。没有可核验的实收样本，端到端 P50、P95 和超时率均不可计算。未自动改权重，历史补录不进入正式学习。无生产部署、真实交易、付费采集或分支合并。
