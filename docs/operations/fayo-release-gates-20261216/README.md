# 天枢智策发布门禁差量与原 WorkBuddy 工单

本目录随 [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7764364327) 维护。**仅已完成隔离验证，未取得本次网关生产授权。** 本文补充[首发工单](../FAYO_FIRST_RELEASE_WORKBUDDY.md)，保留其业务验收与保新回退要求。业务包仍为 [0fa43dac](https://github.com/solviq87-cpu/v6-stock-system/commit/0fa43daceee45040cefb0544a737ce0c5d0099b0) 的 1708 份原程序。不得使用随运维资料前移的分支头重新打包。

## WorkBuddy 接收入口 · #1136 之后的隔离适配器差量

[直接下载隔离验证包](FAYO-1136-isolated.zip)。接收时从本文件所在的同一提交取包。无需上传原件、转发聊天、重打业务包或重跑历史测试。仅在原件的**临时副本**核对字节，原文件、网关、Guardian、业务端及生产环境均不写入。

| 对象 | SHA-256 |
| --- | --- |
| FAYO-1136-isolated.zip（18816 字节） | `c84ca91469091639178971a66a46b98426130f6ec6cb38df1bc56b6abfdb7b1f` |
| 原隔离脚本 wb-adapter-1136.cjs | `2c98cc0623e3914d86359ec6637179a2b9482d7ac91e96e956ebecd06ccef898` |
| 包内 isolated-only.patch | `d826ae25744303965aa8d3023b5ceef1bc2dfab4c4faa69ef12eaa3e9e547007` |
| 补丁应用后 wb-adapter-1136.cjs（结果表中名为 isolated-fixed.cjs） | `e47e1bdb88fedf7e226f4231cab476f2fb45067e7109418c1c8995ca920c022c` |
| 包内 isolated-fixed.result.json | `a6fc412431a2f0e64163cf0b83beaabc086593eec5fc0cc885e452dddff5b923` |

原始集成回执摘要为 `063be049f215b511eb3a41e8754d6d9853b5bcd9b96a339bc8ab577e790a7d62`。PR #1136 的源提交为 `e8c7dc53400bb2f2d4d29292a15fd2b90aa62b70`，合并到 dev 的提交为 `b3fe95a4be557fada3e22c17a708a8917638bf2d`。二者文件树相同。下文的网关补丁 `next-release.patch` 在包内 results.json 的 hashes 中沿用隔离生成时的文件名 `release.patch`，请按摘要区分，勿取本目录的历史同名文件。

### 只核验交付，不启动测试服务

原 WorkBuddy 持有 wb-adapter-1136.cjs。以下命令在临时空目录运行，目录中只放该脚本的原件副本和本次下载的 ZIP。Linux 下使用原有工具，任一不符即停止。接收不需要生产授权、控制台截图或停写。

```bash
set -eu
echo 'c84ca91469091639178971a66a46b98426130f6ec6cb38df1bc56b6abfdb7b1f  FAYO-1136-isolated.zip' | sha256sum -c -
echo '2c98cc0623e3914d86359ec6637179a2b9482d7ac91e96e956ebecd06ccef898  wb-adapter-1136.cjs' | sha256sum -c -
unzip -p FAYO-1136-isolated.zip isolated-only.patch > isolated-only.patch
echo 'd826ae25744303965aa8d3023b5ceef1bc2dfab4c4faa69ef12eaa3e9e547007  isolated-only.patch' | sha256sum -c -
git apply --check isolated-only.patch
git apply isolated-only.patch
echo 'e47e1bdb88fedf7e226f4231cab476f2fb45067e7109418c1c8995ca920c022c  wb-adapter-1136.cjs' | sha256sum -c -
node --check wb-adapter-1136.cjs
```

核对成功即可在原交接记录中区分“隔离差量已接收”和“现网能力已证实”。撤销临时副本的差量可用 `git apply --reverse isolated-only.patch` 并重新比对原件。不得把此脚本部署到业务树。包内测试只可在独立、可丢弃且不共享现网网络的环境运行，测试占用其私有回环端口 3000，禁止在托管现网的终端启动。

### 接口变化与故障验证

- #1136 的五项本地操作、签名、鉴权和两份网关候选字节保持不变。差量只针对 WorkBuddy 的隔离适配器。旧写者已退出时，旧回执会把仍存活的新写者遮住，触发 `WINDOW_OR_PROOF_LOST`。在独立环境使用正确端口仍能复现。
- `activate` 在候选与恢复进程启动后保持只读，绑定独立挑战、当前 PID、启动刻度、已加载程序和落盘摘要。`inspect` 以当前活进程为准。双进程冲突拒绝，旧进程回执不得证明新进程已停。验收失败时对仍在运行的候选再次实际排空，不能用旧进程退出跳过本次排空。
- `observe` 必须实读监听响应，失败不得回填子进程 PID。`exercise` 从归档同时恢复程序和页面。包内 boot/open 只用于测试进程的私有通信，不构成生产控制入口或授权。原维护端需要有真实等效的写入准入、受控恢复及读回能力。
- 包内保留故障日志、原对照和修复结果。四项隔离结果分别为正常发布、重启被拒后回退、错误移动页面二次排空并回退、重放被拒。两条回退链均须确认旧进程及数据读回并恢复准入，发布结果仍失败。CI 直接取包中旧、新两段写者选择逻辑，以真实子进程覆盖旧证明、并存冲突和启动刻度变化。

### 授权次序

授权前仅确认原主体能操作所有适用写者的停写、排空、复起，并确认现有恢复材料可读、覆盖范围和保留期限足够。允许原受支持的等效恢复依据，无需另购快照或把控制台归属治理列为首发条件。能力缺失或无法举证时保持原状。

**先取得一次正式授权，再实际独占并现场重取审计锚。** 管理窗口在 R2 prepare 前取得。业务窗口在管理变更验明后另行开启，按原流程实际排空、备份、恢复演练、写入与验收。不得把生产停写、创建授权文件或当次生产备份作为申请授权的前提。本交付不授予生产权限。

## 当前候选与原工单差量

以 #1135 为已通过的隔离基线。原 [release.patch](release.patch)、19 项旧测试和结果保留作历史对照。**当前仅用 [next-release.patch](next-release.patch) 从原件直接生成，两份补丁不得叠加。** 只在原隔离副本运行 `git apply --check next-release.patch`、`git apply next-release.patch`，核对下表。基线未变时无需重复其他预检。

原管理进程仍使用五个本地操作。改动集中在下列两个环节。

- 原 `drain` 须提供同一受信本地通道的 `drain.prepare(request)`。管理端先关闭准入，原有全部写者各自在准入处登记完整写入及派生任务，排空并按原存储语义落盘。候选的 `createWriterFence({id,flush})` 提供进程内 `run`、`prepare` 及原请求持有者的取消恢复。管理端从原通道实收逐写者挑战、绑定、进程及起始时刻、计数、落盘摘要，复核清单及独占后才执行原停止操作。停后按进程和清单复核。缺任一受支持接线均拒绝。单独引入函数不能证明现网写者已接入。禁止将测试进程、信号、冻结标记或空队列代作真实回执。中断后只允许在仍持有同一租约和冻结的 CREATED 任务下续接已记录的专属备份。原绑定程序重新验证字节，未持有者、篡改和重放均拒绝。
- 失败时先重新排空候选，按原机制恢复专属程序。旧进程由原 `activate` 受控复起，`observe` 实读旧程序、监听归属、账户历史与全部适用域。验证成功后依原所有权解除冻结，发布结果仍失败。若新进程根本未启动，仅验证持续停写，不重复停进程。归属丢失、恢复或读回失败时保留恢复检查点，禁止按成功放行。

### 隔离证据

[42 项私有依赖实接测试](maintenance.test.cjs)和[实际结果](maintenance.tap)使用临时目录、临时密钥、回环服务和合成业务数据。复现时将测试置于原隔离环境 validation/，同级目录 candidate/ 为下表候选，deps/ 为原依赖。端口 3000 仅在隔离环境使用。[成对签名安装和逐字节回退](maintenance-compatibility.json)复用原兼容脚本。公开 CI 从本次补丁提取真实函数并在临时目录实测，复用 R2 的签名和中断恢复测试。两层证据分别记录。现网接线和保留期仍以原维护主体的实际证据为准。

## 只修发布链路

- 原门禁调用不存在的写前恢复方法，有限验收也没有成功通路。原 WorkBuddy 独立进程用 `release-gates.js` 的 `createWorkBuddyMcp(options, maintenance)` 调原认证发布入口。仅复用原鉴权、签名、白名单和审计，外部工具参数不能传入维护能力或通过状态。普通业务进程不能重启自身后自证成功。
- 在实际排空后才建立当次备份。冻结 watchdog 仅保护恢复顺序。排空被拒、旧进程仍存、同一应用出现新写进程、所有权或基线变化即停止。由原管理者在事件处理期间持有排他控制，进程筛查只能补充原全部写者的排空证明。
- 恢复演练按阶段比对。旧程序和回退程序对应旧清单，新程序对应保留网关挂载后的目标清单。其余数据域保持同口径读取，另在隔离副本验证回退后新增记录仍可读取。真实备份完整性、全根隔离恢复、适用域、9 个权威文件和回退计划必须同时匹配。
- [固定版 server.js](https://github.com/solviq87-cpu/v6-stock-system/blob/0fa43daceee45040cefb0544a737ce0c5d0099b0/V6_BO/server.js#L25632-L25641) 未注册独立的 `/api/health` 路由。改为核对原 `/api/lock/status` 返回结构和加载版本、实际新进程和监听归属、入口加载摘要、目标 SHA、[双端入口](https://github.com/solviq87-cpu/v6-stock-system/blob/0fa43daceee45040cefb0544a737ce0c5d0099b0/V6_BO/server.js#L28532-L28533) 响应与目标 HTML 字节摘要，以及原鉴权 `business_acceptance` 的账户、授权、学习及通知文件指纹。暂存版本号与 APP_VER 分开验证。锁页、伪 200、旧页面和错误版本都拒绝。实际设备、行情和通知送达仍需首发工单验收。

## 已核对的唯一差量

发布器使用两份原程序在隔离目录中生成候选。[next-release.patch](next-release.patch) 的 SHA256 为 `1c34a4a4e6a73d59830ac570a8ad440b6087ebc68a83b1d1f4e444e9a6a6a41b`。原件只留在原私有维护环境，禁止在生产树直接执行补丁。下表为安装前后完整文件 SHA256。

| 文件 | 原件 | 候选 |
| --- | --- | --- |
| release-gates.js | `37341884c2a007428fcd90af2fc7c079a6222a71decfcb4a2f2d283754a5f5ef` | `0cce9d88cf54fce41a4b830a69ca0d21eda5b822ed03bdb69523be5f4f8626f5` |
| release-tx.js | `9e6bae5edc42df0cd5d03086d2cbcf614344f855c1ab10f3c3fae2795d6fa293` | `b3e5de7f85e29a4c3cce057a687a6b68ff4b1cd283519b33f4b3430e288e0ae6` |

原隔离目录中仅对两份准确原件的副本 `deploy-gateway/` 执行 `git apply --check next-release.patch`、`git apply next-release.patch`。按表比对产物，禁止直接覆盖现网或复用早期候选。正向及反向重建均已在隔离目录逐字节核对。

### 授权前只补现场差额

1. 保留原 R2 核包、签名挑战、原公钥及审计验证。用原管理发布人可协调暂停的已有依据确认能安排独占窗口。真正激活时点为**取得固定包授权后、R2 prepare 前**。此时只暂停其他管理提交、回滚及会并写审计的动作。此阶段业务继续运行，原应用的协作排空候选不属于管理独占的条件。不得在申请授权前索要已激活回执、`approval.json` 或 `window.json`，也不得提前填值。
2. 复用原平台已存在的卷、受保护快照或原恢复机制。由原所有者核对其覆盖证据目录或上级路径、原主体停止执行器后仍能读取恢复、实际保留期限覆盖原回退期，给出脱敏依据引用、摘要和期限。子目录由 R2 prepare 创建，事先缺目录不能单独判失败。路径存在、临时写读、历史回执或手填期限也不能作为保留证明。未能证明时不申请生产授权。
3. 使用此前已对接的五项本地操作，确认原端可真实管控生产写者和独立恢复。仅在隔离端核对此次变化，`inspect` 仍报暂存版本，`exercise` 的 program 域实读各阶段程序清单，`observe` 实读生效清单和 APP_VER。禁止复制测试对象、测试密钥或脚本中的合成响应。原端不能合法停写或复起时不得进入安装。无需重复 1708 文件、原测试或预检。只在原交接处返回新增事实。

### 一次授权后沿原通道顺序执行

1. 用户一次授权须覆盖本次管理基线、两文件、固定业务包、短时停写和受控恢复、真实验收及相应原路回退。业务包旧授权不覆盖管理变更。原发布主体先取得实际管理独占，记录当前链尾与有效时间，再创建受保护的真实授权与窗口文件。窗口最长 30 分钟，保留期限须另覆盖原回退要求。无法取得独占或审计发生意外漂移时拒写。
2. 仅首次需要修复现网起点时，按 [#1131 固定 R2 原执行文本](https://github.com/solviq87-cpu/v6-stock-system/blob/a94b2cc78f263b177b88fc70558b9e0fda70b5f4/docs/operations/fayo-gateway-168-baseline-20261216/WORKBUDDY_EXECUTION.md) 及[外部摘要](https://github.com/solviq87-cpu/v6-stock-system/blob/a94b2cc78f263b177b88fc70558b9e0fda70b5f4/docs/operations/fayo-gateway-168-baseline-20261216/bundle/ARTIFACT.json)执行。专属备份、原登记快照、隔离恢复及验签后仅修改 self-upgrade.js 的受支持起始版本，登记仍为既有 1.6.8。禁止降版、改白名单、修改 Guardian、重放旧授权或热注入。磁盘验证通过后，由原维护主体确认签名发起端已正常加载修复。
3. 仅通过原签名 begin、chunk、preview 和未修改的 Guardian 验签提交上述两文件，递增目标 1.6.9。保留原专属回退点，核对成对字节、登记和实际加载。原维护上下文无法按受支持方式加载时停止。管理窗口结束后，常规业务更新直接用已验证的维护入口，不再执行第 2、3 步。
4. 由原独立进程在新业务窗口调用原认证 `release_commit`，绑定准确业务 SHA、已核暂存会话和真实授权。默认不传备份参数，由原维护端排空全部适用写者后当次只建一次。若中断前已生成同窗专属备份，须同时绑定原 taskId、名称与摘要。通过写前恢复门禁再提交，原端受控激活并回读。核对原维护准入恢复、真实业务和设备，按[原工单](../FAYO_FIRST_RELEASE_WORKBUDDY.md)回执。不得把程序验收当作用户已收到通知或 iOS 已实测。
5. 发生失败按发生阶段倒序处理。排空后写前失败由原主体核对旧服务，受控恢复后按原所有权解除冻结。提交后必须重新排空，确认持有独占才可从当次专属备份回退程序，保留新增私有数据。磁盘恢复后另验旧运行、数据和准入。若需撤回管理变更，先由原 Guardian 用当次专属备份成对撤回，再在登记和身份吻合时按 R2 独立 rollback 或 recover 恢复原引擎。窗口失效、归属不明、登记变化或证据缺失时保留现场，禁止强行解锁或重放。

## 历史基线验证边界（#1135）

Node 22.13.1 [19 项隔离差量](delta.tap)全部通过，含连续两次正常更新，各有独立任务、会话、租约与备份。另有[签名安装及逐字节回退](compatibility.json)，只调用原验签引擎，未启动或改写 Guardian。用[测试代码](release.delta.test.cjs)及[兼容测试](compatibility.test.cjs)复现时，应沿用原私有隔离目录的同级 candidate、deps、orig，分别放入 validation 和 compatibility 子目录。测试依赖原 MCP、备份及业务读取模块，使用合成应用、临时密钥和本机回环端口。先前 WorkBuddy 隔离对接针对早期两文件，未将其记为本次最终字节的现场验收。未安装、未部署、未实发。51 条延期原条件保持暂停，零新增费用。
