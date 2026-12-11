# 时钟实验独立审阅与核验修订

两组实验均已完成，本页只澄清边界、修正只读核验，不新增扫描或 native 运行。原结果、预声明、运行回执、stdout/stderr及原中文报告保持原字节；[修订身份与实际核验](clock-review-revision.json)分别绑定旧工具压缩件和当前工具。

## 已查明的 native 缺口

[原9控制组](native-clock-audit-baseline.md)中5个反例成立：未完成、非最终、质量不可用、不新鲜和未收到修订的bar，仍进入 native 价格因子路径。共享门禁在同一23:59上海截点拒绝它们。总体策略仍未知，不能说已经错买、漏选或产生收益。

原报告“完整真实prefix”的准确含义是**本次合成输入的完整前缀**，不是历史市场真实数据。22点已收到修订、23点合法同日收件、既有closed:false拒绝和GPT/Python独立证据通道都保留。唯一修复责任仍为C原研究/native入口线；DTL没有修改核心、策略或门槛。

原运行前后枚举的692个源码文件不含其间接依赖 `V6_BO/analysis.js`。审阅时该文件字节与固定1c4fc67c相同，摘要单独保存；这是**事后读取**，不能补称原运行时已枚举全部依赖。原目标runner、共享clock、原始输出和具体反例均可核对，但不据此认证完整进程依赖封闭性。

## ambient 只读核验修正

旧 `ambient-clock.py --check` 有一行把同一路径stdout与自身比较，不能验证其与结果JSON里的parsed一致。本次独立读取4份原始输出，实际都与parsed相同；原4/4结论保留。

当前核验器改为 `JSON(stdout)==parsed`。原v1工具完整压缩保留，旧receipt仍绑定旧工具；核验时分别验证旧压缩件和当前工具摘要，不改旧receipt。实际只读验证4份输出相等，并将4份parsed的case在内存中故意改错，四次均被拒绝；没有写改原结果、再跑扫描或把核验当市场实验。

```sh
python3 V6_BO/docs/validation/digital-twin-20261211/ambient-clock.py --check baseline
python3 V6_BO/docs/validation/digital-twin-20261211/native-clock-audit.py --check baseline
```

两命令实际退出0。这里只证明保留证据的对应关系，不能代替全系统虚拟时间、分钟回放或生产验收。无真实通知、交易、生产动作或新增费用。
