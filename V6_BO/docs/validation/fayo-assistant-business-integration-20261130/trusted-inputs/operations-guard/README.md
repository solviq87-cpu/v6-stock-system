# 原普通系统通知偏好限制模块

基线 `3eb96d9a3e055deaf7b224cd3afa825f64fb1aab`。本子代理只修改新模块 `V6_BO/src/server/assistant-operations-producer.js` 和新专项 `V6_BO/tests/assistant-operations-producer.test.js`；server 接线、原入口行为复现和回执处理由总管负责。没有真实外发、生产配置读取或新数据 writer。

## 确切 API

```js
const {createOperationsProducerGuard} = require('./src/server/assistant-operations-producer');
const guard = createOperationsProducerGuard({
  purpose, text, generatedAt,
  readConfiguration, // sync: {revision, configured, preferences}
  isCurrent,         // sync: strictly true only for this original native event
  isPrimary,         // sync: original primary authority
  privateReady,      // sync: original private recipient remains usable
  clock              // defaults to Date.now
});
// frozen {purpose, text, generatedAt, beforeSend}
// beforeSend() -> frozen {ok:true} or sticky {ok:false,reason,why}
```

允许的 purpose 只有 `opening-diagnostic`、`manual-review-failure`、`manual-auction-failure`、`source-package-ready`。其他 purpose（包括 health-alert、device-approved、security-notice、account-otp、user-note、P0）拒绝。无效参数同样返回可查询的拒绝 guard，不产生发送权限。

构造时即核验并绑定原配置 revision / configured 状态。已保存设置必须通过 `assistantSubscription(center:'operations',kind:'summary',contentCategories:['operations'])`；未配置旧用户保持原行为。任何已在途配置修订/改类、关闭、删除后均不能让该消息恢复为旧用户允许。新事件可在当前有效配置下重新构造。每次 isCurrent 回调前后均重核原主实例、私密通道、时钟和配置；原事实变化、撤权、时钟回退、异步回调或异常使该事件永久拒绝。

`text` 是原精确最终正文字符串，`generatedAt` 为本次原生成时点，二者不会刷新。原生成时点不得由排队/重试时间替换；原是否仍有效由 isCurrent 判定。本模块不提供用途 TTL、规则 allow、source-review、机会级别、P0、网关或设备回执。普通风险和安全事件不在本模块用途枚举内。

原 `pushAll` 调用点传 `beforeSend:guard.beforeSend` 并使用相同 `guard.text`。原 `feishuProbe` 的第5参需要严格 boolean，使用 `()=>guard.beforeSend().ok===true`，保留 probe 自己的配置/primary epoch/平台调度终检。不得把该 bool 当 `.2` 正式规则审核。

## 实际验证

- `before.json`：原当前 source 静态证据与 helper 原不存在事实。没有把这个静态检查写成实际原入口失败测试；原入口修前行为由总管另测。
- `after-first.tap`：首轮新13 + 原偏好17，共30/30通过，0失败/跳过/取消。
- `async-before.tap`：后续新增的有效异步异常反例在首版实际0/1通过，失败为 rejected clock Promise 的 unhandledRejection；保留未删除。
- `after-final.tap`：修复异步时钟及主权限Promise/后续抛错的拒绝处理后，新14 + 原偏好17，共31/31通过，0失败/跳过/取消。

最终命令：

```sh
node --test --test-reporter=tap tests/assistant-operations-producer.test.js tests/investment-assistant-preferences.test.js
```

专项使用真实原 `openUserConfigStore` 和临时私有文件，验证成功保存/快速 off-on 撤销旧通知、失败CAS不撤销原通知、重启读取保持配置、磁盘损坏拒绝；其余检查包括固定用途、不变全文/生成时点、模式/分类收窄、当前源变化、原主实例/私密撤权、时间倒退、异步/异常严格拒绝、不增添批准或时效字段。两文件 node --check 和定向 git diff --check 通过。

当前结果仅覆盖模块与原偏好/配置保存组合；不能替代总管四个生产入口实际接线测试、全量回归、正式部署或手机真实接收。回退仅移除新 helper 与对应原调用点接线，不改写 access/config、通知去重历史、原账户或研究记录。
