# 固定依赖提交的推送组合复验

日期：2026-11-30（Asia/Shanghai）。本次复用原 `../../push-interop/verify.cjs`，未改变测试断言、准入规则、发送器或依赖工程。

## 结果

原 20 项组合测试 **20/20 通过，0 失败、0 跳过、0 取消**。测试进程退出码 0。

| 依赖 | 精确提交 | 实际加载文件 |
|---|---|---|
| A/B/C 规则专项 | `8a54454bb86aa60c4bcf77c4a4dca9ca9ceb30fb` | 10 个，均与提交字节一致 |
| 个人助理原研究 producer | `3eb96d9a3e055deaf7b224cd3afa825f64fb1aab` | 3 个，均与提交字节一致 |

之前回执使用的助理 `investment-assistant-preferences.js` 仍有原未提交修改。本次先确认该文件与旧回执的工作区 SHA256 相同，再从两处既有仓库建立独立、稀疏的本地只读依赖副本，检出上表精确提交。组合测试只使用这些提交中的文件。原工作区的 HEAD 和全部已加载源文件在前后核对中未改变。

因此，本次 20 项组合回执不再依赖那份未提交的 preferences 字节。该工作区的周日摘要增量仍归其原专项保全和提交；本次没有对该增量作验收或回退。

本专项研究代码在测试时仍为原开发分支未提交成果，实际加载文件的 SHA256 及运行期间字节不变检查保存在 `results.json`。应以最终统一提交和源码清单绑定此证据，不得把开发基线 `15cbd518…` 误写为研究实现提交。

## 范围

所有正控制只使用原 `fixtureOnly` 内存事实和审核身份。依赖写入尝试 0、联网尝试 0，未调用真实队列、生产 resolver、发送器或设备。新日常研究摘要依然 `report-only`，生产消息 ID 为 null，`canNotify=false`、`canTrade=false`。

本次仅消除了组合回执的未提交依赖问题。新摘要的实际生产 producer 接线、真实消息关联、更正/撤销、重启消费与设备送达仍须由相关专项在最终组合版本验证；20/20 不代表这些事项已完成。

## 复现

从本仓库根目录执行，将两个环境变量明确指向已授权且检出上表提交的独立工程。原脚本会记录实际加载的文件及其与 HEAD 的字节关系；不得用不同版本替换后沿用本回执。

```sh
FAYO_RULES_ROOT=/path/to/rules-at-8a54454b \
FAYO_ASSISTANT_ROOT=/path/to/assistant-at-3eb96d9a \
node --test --test-reporter=tap \
  docs/validation/fayo-intelligence-quality-20261130/push-interop/verify.cjs
```

- `DEPENDENCY_COMPARISON.json`：原工作区字节、原回执字节与本次固定提交字节的比较。
- `verification.tap`：此次原断言的完整执行日志。
- `results.json`：逐项结果、全部实际加载文件 SHA256、未变化检查和隔离范围。
- `REPLAY_RECEIPT.json`：退出码、固定依赖提交、13 个依赖文件一致性与原工作区未变化结论。
