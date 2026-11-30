# 原日历测试夹具：三时区只读复核

本复核没有修改仓库测试或运行代码。完整测试文件与不可变基线 `15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb` 一致；生产 `isTradeDay`、连续交易时段、节假日表及最大覆盖年片段均与基线一致。源码哈希和逐项结果见 `review.json`。

原测试把 `2026-10-01` 等民用日历日期构造为固定 `10:00+08:00` 的绝对时点，却把生产函数摘到没有运行服务器第 2 行 `process.env.TZ = 'Asia/Shanghai';` 的 VM。生产函数按 `getFullYear/getMonth/getDate/getDay` 消费本地日历字段。在洛杉矶宿主中，原国庆输入实际成为 9 月 30 日，原周六输入成为周五，配置日历的 2030 年 1 月 8 日成为 1 月 7 日，导致两个测试失败。

## 原全文与仅替换夹具的对照

| 独立 Node 进程的宿主时区 | 原测试 | 仅在内存替换 `at(s)` |
|---|---:|---:|
| UTC | 5/5 | 5/5 |
| Asia/Shanghai | 5/5 | 5/5 |
| America/Los_Angeles | 3/5，2 失败 | 5/5 |

每组都执行相同五个原测试，0 跳过。候选只替换一处 helper，测试正文和全部原断言通过逐字反向替换比对保持不变；没有换掉被测生产函数、放宽日历期限或改变预期值。各组 TAP 原样保存在本目录。

建议根代理在首次全量失败日志收齐后，只作以下夹具修正：

```js
// The extracted legacy function consumes local civil calendar fields;
// the full server pins that local calendar to Asia/Shanghai at startup.
const at = s => {
  const [year, month, day] = s.split('-').map(Number);
  return new Date(year, month - 1, day, 10);
};
```

这也与原文件的“未来未覆盖工作日”用例已经采用的 `new Date(year, 0, 10, 10)` 语义一致。在生产上海时区，候选与原 `10:00+08:00` 代表相同的绝对时点；在摘录函数的其他宿主时区中，候选仍提供原测试指定的民用日期和当地 10 点。

全量重跑继续保留默认宿主环境，不通过全局设定时区隐藏其他失败。此检查仅解释原日历摘录测试的夹具问题，不替代独立的中国交易日、绝对报价时点或跨日业务验证。
