# 日常研究正文适配独立复核

检查者未编写 `research-daily-notice.js` 及其工作区接线。输入通过原 `appendEvent` 写入隔离临时档案，再经原 `readEvents` 和 `buildDailyConclusion` 生成；不是仅凭人工拼接摘要作正控制。未改变生产源码、发送队列、配置或原消息状态。

## 首轮发现与闭合

首轮 **9/11 组通过，2 组失败**，原结果逐字保留在 `before.json`：

1. 原市场引用已经 `withdrawn`，正常原摘要只进入观察项；把传入摘要中的观察项手工移到优先项、清除理由并改 `eligible` 后，原适配器仍返回 `prepared`。
2. 修改传入原事件的 `data.rows[0].name`，保持事件原 hash 不变，原适配器仍返回 `prepared`。

作者修复后，适配器校验完整原事件 body hash 与 inputHash，并复用原摘要投影核对候选、风险、分母、去向等字段。上述两个原反例断言保持；修后 **11/11 组全部通过**。本目录未替作者更改实现。

| 独立检查组 | 最终结果 |
|---|---|
| 原 hash 链来源、冻结附件、分类及待准入状态 | 通过 |
| 相同原事件在稍晚同日读取，正文及身份稳定 | 通过 |
| 旧日或显式历史查询 | 拒绝准备 |
| 未来摘要/未来来源回执 | 拒绝准备 |
| 撤回/不完整原证据 | 保持观察项，不变成优先项 |
| 原复盘正文及 source.review 保留，组合正文/来源指纹绑定 | 通过 |
| 正文、原来源、股票代码或类别被改而沿用旧摘要 | 拒绝组合 |
| 既有消息 ID、旧准入/批准、重复附加 | 拒绝借用 |
| 到期及跨日组合 | 拒绝；到期前原正控制通过 |
| 同源撤回观察被手工升为优先 | 拒绝准备 |
| 原事件内容与 hash 不匹配 | 拒绝准备 |

含股票的正文将 `market/sector/stock/research` 分类完整带出；观察项说明中的 `600003` 也进入代码范围。附件及组合结果仍为 `canNotify=false`、`canTrade=false`、`authorizesDelivery=false`，消息 ID 为空，准入、来源审核、订阅复核和原回执继续待原通道处理。

## 冻结与复现

`daily-notice-independent-review.json` 保存修后逐项结果及三个受检文件 SHA256。归档时从可移植脚本重跑，源码前后 hash 一致，网络调用及真实消息发送均为 0。

在仓库根目录运行：

```sh
node docs/validation/fayo-intelligence-quality-20261130/continuation/daily-notice-cross-review/daily-notice-independent-review.cjs
```

可用 `FAYO_REPO_ROOT` 显式指定完整检出。脚本仅在系统临时目录创建/清理合成研究档案，并写自己的结果 JSON；不改运行源码。

到期组的修后正控制改为在原 capture 设置 `expiresAt`，先确认可准备/组合，再在该到期点确认拒绝；没有通过手改摘要绕开新来源校验。首轮两个缺陷的复现输入和拒绝断言未减弱。

这 11 组是软件边界检查，不是自然市场样本或投资效果证据。正式原 producer/规则组合由根执行者另行验证；本目录不执行发送器、不证明网关或真机送达，也不将 prepared/composed 状态当作批准。
