# PR1122 新增 8cc 七文件独立增量审查

准确 head `8cc89ee86e9b588011a2d178089fe929ea9f2a90`，tree `442dacc38d6cf56c01395a8158dc5b4d884ff996`，唯一父 `39d6f746cefe36d8e7b6b90d781231496342d4e7`。GitHub Git commit 原元数据、单提交七文件清单和原件已保存在 download-bundle.json；逐件重算 Git blob 与接口 SHA 一致，SHA-256 及字节数见 fingerprints.json。没有把原39d或修复96的结果覆盖到8cc。

| 原路径 | Git blob | 字节 |
|---|---|---:|
| `V6_BO/public/nova/app.js` | `35847db550e56aa3f9c359aa83350abfda078c3c` | 65808 |
| `V6_BO/public/nova/client.js` | `1ab32f07d65c2023eb1c0159fb068536dd85c9c8` | 27554 |
| `V6_BO/public/sw.js` | `3adf5b081600a36257cb92d199eb4cf2073163df` | 9125 |
| `V6_BO/src/core/batch41-remaining-audit.js` | `940b66f2a01a459daa80ceae5af170306d4927f1` | 4924 |
| `V6_BO/tests/batch41-remaining-audit.test.js` | `ce5f66e3be3a8aafa5fe4694d446c5a507929e69` | 2403 |
| `V6_BO/tests/refresh-cadence-ssot.test.js` | `e0c5c8b9c826f4b20c945acdf2309f461c449d31` | 6484 |
| `V6_BO/tests/service-worker-upgrade.test.js` | `e192fee190f2edb2f2eca3bab00f28c3a7fbbd47` | 6920 |

## 选择性继承结论

**可以选择性继承五个公共 UI/SW 文件；不要整体合并七文件。** 五文件为 `public/nova/app.js`、`public/nova/client.js`、`public/sw.js`、`tests/refresh-cadence-ssot.test.js`、`tests/service-worker-upgrade.test.js`。它们属于原65.d「研究前端故障传播」、65.e「验证必要依赖与可选依赖隔离」、74.d「识别数据不一致」及80.n「形成版本升级回归场景」的现有必要维护，不增加验收句或分母，不重复签这些已验条件。

app/client 只把原5000/10000毫秒提为同值导出常量，并在原cadence测试绑定既有 REFRESH_LAYERS.focus.producerMs。把常量代回原数值后，poller函数体及app全文与父版本逐字相同；client其余身份、权限、私有API请求和解码逻辑原字节不动。隐藏/离线停轮询、resume、AbortSignal、会话切换、退出解绑、刷新队列和跨股/日/版本晚响应防护均没有新增行为。它是防未来漂移的维护，不能冒本批已新增刷新效果或重新开发原流程。

SW独有行为是公共壳遇401/403、redirect或private响应时从只删该URL改为删当前整代；新增拒缓存 Vary: */Authorization/Cookie/X-QD-Token。原私有API、源码包、携带鉴权头、凭据查询参数仍走networkOnly，既有公共目录/仅v参数白名单不变。未发现本增量扩大私有缓存面或更改通知/交易状态。新两条SW测试对应整代撤销和身份Vary，不替代原私有API边界测试。

静态身份控制8/8通过，见 static-result.json。对94条原PRECACHE按原 scripts/sw-cache-version.js 算法实际读取父版本公共资产、叠加本提交三公共文件，重算为 `e911f3e78a5d`，与8cc嵌入值一致；PRECACHE原顺序不变。此计算为内容身份核对，不是浏览器或市场实验。选择性接入若同批另有公共资产变化，仍须沿原自动脚本生成该最终树哈希。

## 已合成果去重

已分别读取#1107 merge `d3f7b66d5513980349d8d29aabe08997ca6ae7f4`、#1117 merge `aff5f78c4ef683a8cac8b0455695d71fe0e1bad0`、#1120 merge `3618cbcc7d2f9659c49c8a9c2c26ac7fe3d36916` 三公共文件。app/client三版与39d及ROOT63原字节相同，本次只是上述常量提取。SW在#1117/#1120已继承自动内容哈希，此次没有重做算法，只更新有效哈希并加整代撤销/Vary守卫。父39d三公共文件与ROOT63同字节，五文件不会恢复这些已合版本之前的UI。

扫描真零和持久化、机会池策略身份/首时、固定T+1/3/5/10/20、原冻结与昨日复盘分母已有原实现：`opportunity-radar.js:298–315,332,464–469`、`pick-producer-freeze.js`、`daily-pick-review.js`、`pick-review-diagnostics.js`，及原 dtl-breadth-persistence-scan-frozen 等已有专项。#1107原冻结窗口，#1117原评分/重复推荐分母和#1120真实学习后效均直接继承；新四个审计函数没有接入或修复这些真实调用链。

## 排除新增 audit 模块和对应测试

`src/core/batch41-remaining-audit.js`及其test只有相互引用，没有服务或CLI消费，也没有80/452原编号映射。注释#3/#4/#7/#8/#11/#12是批内主题号，不是原验收编号。其内容不能等同“10条完成”，不能登记扫描实际持久化、全策略身份、真实成熟窗口或原入选全分母已验证。

为保留可复现边界，仓外仅执行四个纯函数负输入，输入/原输出见 diagnostic-boundary-probe.cjs/result.json：

1. 模块6–22行：selected=-1、expectedListed=-100、uniqueReceived=-1且自报persisted=true仍ok=true。并未读原持久化字节或验证分母。
2. 26–44行：code='bad'、firstSeenAt='not-a-clock'、firstPrice=-1仍ok=true；也未按证券日、来源和版本核原身份。
3. 49–61行：null样本、调用方统一elapsed=20会产生五个id=null到期任务；这不是原交易日/冻结逐样本成熟检查。
4. 65–75行：未提供picks即返回total=0且denominatorComplete=true。它只证明自分的类别和等于输入数组长，不能证明原应读/实读/遗漏分母。

这些是未接诊断的证据能力不足，建议不继承这两个文件，直接使用已有原链；不另开修复专项或加新验收标准。模块84–87行还硬编码“#1105内容未进dev、nova待另行立项”。原交接明确#1105已关闭且有效增量已覆盖；#1107已合档 resume-integrity-20261214/README.md 的在途去重也记录状态卡主体/独有保护和映射已承接。PR未单独合并不能推成其有效内容未覆盖，这个常量属于错误历史结论，prototypeDelivered亦无本增量原件支持。

## 门禁与证据边界

五个必要维护文件未见独立源审阻断；整七文件不建议直接继承，具体需排除上述audit模块/test。没有修改任何作者树、ROOT63、源码或台账。没有重跑96/57、原市场研究、浏览器、完整门禁、生产请求或通知；没有重启/部署/账户动作。正式新增验收0，批内10主题不得当原10条验收。原63完整失败及PR1124在途门禁均原样保留；主线选择性形成新的准确候选后沿原全部门禁验收，旧39d结果不覆盖8cc。
