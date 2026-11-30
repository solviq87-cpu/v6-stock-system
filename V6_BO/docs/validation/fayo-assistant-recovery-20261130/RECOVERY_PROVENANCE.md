# 绯曜投资助理：恢复来源与新候选记录

日期：2026-11-30。本文记录已执行的原件排查、可见原文保全、新实现及独立复核，不填写最终全量测试统计。

**本轮没有找回上一批完整 Git 对象、源码树、ZIP 或 patch，不能宣称恢复了原最终提交的精确字节。** 六个模块取得了完整的可见历史版本或其完整原补丁；随后在新的正式开发基线上重新集成，并对缺失部分明确采用新实现。旧验收数字不作为本轮候选的测试结果。

本轮基线为已合并 #640 的 `15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb`，工作分支为 `recovery/fayo-assistant-center-20261130`。最终候选提交、源码清单、全量结果、CI 与部署状态由总管在本轮 `VALIDATION` 和交接记录中填写。

## 一、原交付标识及未恢复范围

以下标识来自本会话交接资料，是本次检索的目标，不能当作原件已经取得的证明。

| 项目 | 原交付标识 |
| --- | --- |
| 上一批开发基线 | `476297bc5fd3b309b638639b3638e0a27b8dafa9` |
| 上一批分支 | `feat/fayo-assistant-center-round1-20261130` |
| 原源码提交 | `2b12a9f961e0f7292b4d58e1167b88f40f02db27` |
| 原交付提交 | `967043c0ead055450e904b8854e6346120184a92` |
| 原源码树 | `7e9db2b91830e8073fc3aa41265ae62b41fc1041` |
| 原 ZIP 尺寸 | 3,611,415 bytes |
| 原 ZIP SHA256 | `bce69dccfcffdde65d34e5dda459155aa6fcc0a2c70a2ba9205b16676534cc86` |
| 原 patch 尺寸 | 2,050,868 bytes |
| 原源码/测试/配置 manifest 的 SHA256 | `8d7c5930b5c5354c4309a36bb33240d94237e7397c1960669a926dac8c6d4f2c` |

原 manifest 的完整内容没有取得。它的摘要不能还原任一文件，也不是最终 `server.js` 的文件哈希。本轮未取得原最终 `server.js`、完整原索引实现、完整原额度测试、完整原 runtime 测试或全部原 HTTP 测试的独立原件。可见片段的修订时点不同，不能拼接后称作旧最终整文件。

## 二、原件排查的实际范围

### Git 对象、引用与 reflog

对 `/workspace`、`/tmp` 中发现的五个本项目 Git 库，枚举现存本地对象（包含未引用对象）、refs 和 reflog。三项目标 SHA 在下表各库中均未命中；相关 refs 中也未找到助理交付或 `push-policy` 分支。

| 排查时的仓库路径 | 本地对象 | commit / tree / blob / tag | refs | reflog |
| --- | ---: | --- | ---: | ---: |
| `/workspace/scratch/6d905908104f/v6-stock-system` | 6,659 | 2 / 1,588 / 5,069 / 0 | 2 | 2 |
| `/workspace/scratch/58a117ba9138/fayo-rules-recovery` | 23,965 | 3,453 / 15,451 / 5,060 / 1 | 655 | 5 |
| `/workspace/scratch/3760809212fb/v6-stock-system` | 4,844 | 10 / 1,443 / 3,391 / 0 | 5 | 16 |
| `/workspace/scratch/9c577a556361/v6-stock-system` | 15,471 | 1,930 / 8,120 / 5,421 / 0 | 293 | 5 |
| `/workspace/scratch/9dffe103f177/v6-stock-system` | 4,908 | 2 / 1,419 / 3,487 / 0 | 3 | 6 |
| 合计 | 55,847 | 跨库含重复对象，不是去重计数 | 958 | 34 |

规则恢复库使用 promisor 远端。首次普通对象查询出现按需取回等待，已中止；随后显式关闭 lazy fetch 和可选锁，仅枚举本地已存在对象。未执行 GC、checkout、reset、更新 refs 或发布，未读取凭据，未复制其他聊天未提交的规则源码。该库的结论不覆盖尚未加载的远端对象。

另通过 GitHub 连接器核查了已提交分支、PR、提交和固定 #640 文件：该次核查没有找到已知 `fix/fayo-push-policy-round1-20261130` 的正式远端交付；固定 #640 也不包含旧桥约定的两份规则模块。后续发现的规则任务新契约须按正式交付版本另行集成，不能用此前草稿替代已提交来源。

### 文件尺寸和压缩包目录

在排查时刻，枚举了 `/workspace`、`/tmp` 下 26,698 个可访问文件；没有文件符合原 ZIP 或原 patch 的给定尺寸。未找到 `.bundle`，也未找到目标助理索引、额度测试、目标提交或树命名的文件。后续新增的恢复文件不计入这次扫描数字。

已检查的本项目归档和补丁包括：

- `v6-baseline-7bd9864.tar`：196,904,960 bytes，4,805 个成员；目录索引不含助理目标文件或 Git objects。
- 2026-11-22 的 K 线历史学习候选 ZIP：53,374 bytes，7 个成员；不含上述目标或 Git objects。
- 两份旧 `review.patch`：各 69,913 bytes、同一 SHA256 `4ed27674eb101f771309959d3329950504b57e58553ecb7ad4f295b4d9fe5d62`；不是目标 patch，正文无目标 SHA 或助理文件名。
- 两个新 clone 中的十份旧 UI/独立 QA patch：878—17,706 bytes，不含目标 SHA 或助理文件名。

与本项目无关的应用归档未打开。唯一明确的枚举权限缺口为 `/workspace/library-files/lost+found`，返回 Permission denied，未尝试绕过。Personal Context 的精确文件检索返回当前会话不可用，未取得原始工具文本。以上是已排除范围，不表示已穷尽所有可能的外部备份。

详细排查记录保留在工作区 `recovery/audit/RECOVERY_FINDINGS.md`。

## 三、六个模块的可见原文恢复

“可见原文恢复”指原协作代理仍可见的完整历史源码读回，加随后完整、可见的已执行补丁。恢复后的 SHA256 只用于标识本轮保全副本；没有原 ZIP、原 Git 对象和逐文件 manifest 供独立比对，不能据此认证与旧最终交付字节一致。

| 模块 | 可确定的恢复来源 | 新候选中的边界 |
| --- | --- | --- |
| `src/core/investment-assistant-message.js` | 内容代理完整原读回和后续完整补丁，含资金原时点、标题白名单、正文预算和渲染字段 | 恢复的是该代理最后可见版本，不认证未观察到的后续根修改 |
| `src/core/investment-assistant-center.js` | 内容代理完整原读回和后续完整补丁，含日历、消息身份、新闻标签/ID 和五报告组合 | 同上；模块恢复不代表所有原业务 producer 已迁移 |
| `src/core/investment-assistant-preferences.js` | 调度代理完整原读回及混合分类补丁 | 取得完整可见原版本；最终旧 manifest 未取得 |
| `src/server/investment-assistant-settings.js` | 调度代理完整原读回及设置校验补丁 | 取得完整可见原版本，复用原配置权威与修订检查 |
| `src/server/investment-assistant-policy.js` | 调度代理完整原读回及标量白名单、来源指纹、正文一致性和异步失败补丁 | 旧可见版本得到保全；本轮正式目录契约适配是另行新增的工程修改 |
| `src/server/investment-assistant-runtime.js` | 调度代理完整原读回及来源、预览、异步、expired/revoked 补丁 | 原可见版本另存；本轮补写的缺规则原因保留明确标为 NEW，不属于原字节恢复 |

来源目录与清单：

- `recovery/content/RECOVERY-PROVENANCE.md`、`recovery/content/SHA256SUMS`。
- `recovery/schedule/README.md`、`recovery/schedule/RECOVERY-MANIFEST.json`。
- 原可见 runtime 位于 `recovery/schedule/original-visible/V6_BO/src/server/investment-assistant-runtime.js`；本轮新增差异位于 `recovery/schedule/NEW-missing-rules.patch`。

以上路径相对于本次工作区，不是应用运行依赖，也不等同于已经归档进远端 Git。总管封存证据包时应保留这些清单及其对应原文。

### 测试和 server 片段

内容代理保全了完整可见的中心测试，及消息测试中若干完整 test 块和明确标注不完整的头尾片段。调度代理保全了偏好、设置、旧规则桥和新闻复核的完整可见测试版本；runtime 只有 21 个完整原测试体，因此另建 `investment-assistant-runtime.recovered-subset.test.js`，没有冒充原完整测试文件。缺失规则诊断的三项测试及本轮缺失测试补全均为新写。

`server.js` 的设置助手、session、snapshot、appendLog、新闻审查、sender、GET、read/append 索引接口及单行 digest 接管，有不同阶段的原读回片段。较早 sender 曾把 priority 转为布尔，后续完整原函数已经保留 P0—P3 字符串及同一 sourcePolicy。最终持仓/自选名单即时重读、完整持久化区块和完整最终 server 文件没有可验证的原文，必须按新修改记录。

## 四、本轮明确新写的部分

本轮先保全原文，再在 #640 基线上完成下列新候选修改；不得把它们包装成找回的旧文件。

| 新修改 | 处理范围 |
| --- | --- |
| `assistant-dispatch-index.js` | 新写纯元数据 schema 和状态迁移校验，沿用已观察到的 `normalizeRecord / normalizeIndex / nextRecord` 契约 |
| `server.js` 普通额度及索引持久化 | 新写 save/load、早期加载/延后绑定、msgGate、read/append 和局部 release；继续使用同一个 `pushgov.json` |
| `assistant-message-quota-persistence.test.js` | 新写真实临时文件、新进程、保存失败、未知占位和 runtime 重启去重测试 |
| runtime 原因保留及根接线补全 | 新写缺规则诊断、当前持仓/自选范围重读及对应边界；按完整可见片段重新集成设置、GET 与原 digest guard |
| 正式规则目录适配 | 新增 `assistant-catalog-rule-adapter.js`；对接 `evaluatePushRules(input,{now,resolveEvidence,timingPolicies})` 的工程契约，默认缺规则或缺可信事实适配仍阻断 |
| 飞书普通队列和安全 lane | 本轮新增四级优先级/到期处理及独立验证码 lane，复用原队列和私密 probe；原 OTP 增加精确到期时点与 isCurrent 守卫 |
| 管理入口及集成验证 | 本轮设置/预览/历史入口、HTTP、UI 和消息边界测试是当前候选工作，不冒称原完整 UI 或原验收资料已恢复 |

新索引仅保存有限元数据，不写正文或验证码。坏或缺失的助理索引与普通额度分域；同日旧记录缺少普通计数时暂停普通额度准入，合法后续日期才可初始化。整文件损坏和已观察到的回退不能自动归零；普通保留/释放及索引写入须确认文件同步、目录同步和读回，未知结果保留占位。

## 五、负对照、失败记录与本轮局部复验

下面仅记录已经结束、可从现存日志核对的局部运行。不同组合包含重叠测试，**不能相加作为最终测试总数**。表中的早期失败保留原文件，不用后续绿灯覆盖。

| 阶段及证据路径（工作区 `recovery/` 下） | 实际记录 | 解释及后续证据 |
| --- | --- | --- |
| `audit/quota-index-baseline.tap` | 34 tests：6 pass / 28 fail | 固定 `15cbd518…` 原 server 的负对照；测试环境仍有新纯 schema 模块，不能称作原完整工程回归，也不能把每个失败都计为不同生产缺陷 |
| `audit/quota-index-first-fixture-failure.tap` | 34 tests：33 pass / 1 fail | 测试标题“大单资料”未匹配原“大单流入”分类；修正输入以实际命中原类别，未放宽分类规则 |
| `audit/quota-index-current.tap` | 34 tests：34 pass / 0 fail | 新额度/索引候选专项，含实际新进程恢复与原 runtime 消费持久索引 |
| `audit/quota-index-related.tap` | 26 tests：24 pass / 2 fail | 临时 stage 缺 `strategies`、`scripts` 路径；真实集成目录复验见下一行 |
| `audit/related-integrated.tap` | 26 tests：26 pass / 0 fail | 原发送、隐私、签名及观察器在实际集成目录通过 |
| `http-tests.tap` | 4 tests：1 pass / 3 fail | 初次尚未注入索引读写函数，助理视图出现 503/字段缺失；未把配置局部通过写成全路由通过 |
| `http-quota-integrated.tap` | 38 tests：38 pass / 0 fail | 集成后的 HTTP＋额度组合；包含上面的 34 项，不能再次累计 |
| `security-runtime-tests.tap` | 54 tests：53 pass / 1 fail | 原 OTP 状态测试要求 sender 包含显式 unknown 处理，首次新入口未满足该检查 |
| `security-runtime-tests-fixed.tap` | 54 tests：54 pass / 0 fail | 修复后同组合复验，保留首次失败文件 |
| `catalog-contract-tests.tap` | 52 tests：51 pass / 1 fail | 加载期间源文件变化被报为 `RULE_READ_FAILED`，原契约期望 `RULE_VERSION_CHANGED_RESTART_REQUIRED`；失败保留 |
| `catalog-security-fixed.tap` | 34 tests：34 pass / 0 fail | 相关规则/安全组合修复后结果，非完整全量 |
| `final-contract-quota.tap` | 67 tests：67 pass / 0 fail | 当前契约/额度局部组合，文件名中的 final 不代表最终全量或现场签收 |
| `schedule/_validation/tests.tap` | 64 tests：64 pass / 0 fail | 调度代理在隔离目录验证恢复可见版本和明确 NEW 修复；命令及依赖见相邻 `run.json` |
| `schedule/round2-queue-validation/legacy-first-failure.txt` | 22 个断言通过 / 1 个失败 | 原队列夹具时钟未统一，观察到第二条 gap=1199ms；保留原 stdout。后续时钟注入不放宽原 1200ms 要求 |

另外，原 `_test_msg_gate.js` 的 40 个断言及 `_test_return_contract.js` 的 25 个断言在临时集成候选上通过；它们是旧守门断言，不能与 Node 原生 test 数混算。

本轮独立复核还实际复现了安全 lane 两个问题：已观察到入队检查时钟前进后，派发回退仍外发；以及 accepted 与 unknown/timeout 矛盾回执仍显示 accepted。根代理修复单调时钟及回执判定后，原反例分别得到 **0 次发送且 blocked**、**unknown**。新增回归也覆盖 watchdog 超时后的迟到成功回执。这里只使用明确标注的本地传输夹具，没有真实外发。

`full-regression-first.tap` 保留整轮首次原始输出。本文件不推断其收口结论，不填入运行中的中间计数；最终完整运行、退出码、跳过原因、TAP 完整性和源码哈希清单由总管另行记录。

## 六、#640 已合并成果的独立复核

在索引/额度集成后，将以下四段与固定 `15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb` 的原文逐段比较，结果均为字节一致：

| `server.js` 区块 | 已确认保留 |
| --- | --- |
| `atomicWrite` | 可选第三参 `onFailure` 和原布尔返回合同 |
| `refreshLimitReviewEvidence` | 原时点、同日核验、持久化读回及失败原因 |
| `refreshSectorsZT` | 原来源 session 及涨停池刷新路径 |
| `sectorsZT` 定时器 | 盘中刷新与休市核验分支；新增摘要接管没有替换该分支 |

这证明这四段未因本次集成回退，不等于对所有业务、最终 CI 或正式节点完成签收。后续若继续修改这些区块，应重新核对。

## 七、真实验收及保存承诺的边界

本次恢复、局部测试和隔离 HTTP 验证不能替代以下现场证据：真实飞书网关、用户手机实际接收及接收证据、真实账户 OTP 输入/修改密码/找回/设备授权、正式双端完整业务流程、实际容器回收、独立持久卷与备份恢复、正式升级后私有数据保留、唯一正式推送实例及大陆网络长期运行。各项以最终任务表和现场回执单独标记，不能以网关 accepted 冒充用户已收到。

普通与安全 lane 的独立队列不等于同一机器人的全路径平台限流已经完成。规则目录契约适配也不等于规则所有者已正式交付，更不等于可信事实适配和全部原 producer 已通过联调；缺依赖时保持阻断。

当前单文件实现能检测进程已经观察到的文件变更/回退、结构损坏和未确认写入。如果容器冷启动前整份 `pushgov.json` 已被替换为内部一致的旧快照，单文件自身不能证明它曾被回退；独立卷、备份代次与实例权威仍需现场核验。隔离测试中某种写入失败保留旧配置，也不代表所有磁盘故障及回滚失败情况下都保证旧活动文件可用，应按原保存器的 unavailable/备份保留状态如实处理。

六个模块的可见版本恢复、新写补全、工程联调、正式规则交付和真实现场验收分别记账。**最终完整测试统计留给总管填写；本文不延用旧轮绿灯，不认证原精确提交恢复，不认证部署完成。**
