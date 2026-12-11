# 原独立反例工具

这两份已执行的合成反例从临时目录转入仓库，继续服务 #168 的 AUD-NOTICE-TRANSPORT-BOUNDS-01 与 AUD-LEGACY-PERSISTENCE-ACK-01，由 C 修复、A 反验。不是新运行服务或测试套件，不修改生产、发送通知或读取真实配置。只有显式 CLI 运行才执行反例；模块巡检的 require() 不执行实验。

从任意目录明确指定待核查的独立源码检出目录：

```sh
node /path/to/repo/docs/validation/fayo-independent-followup-20261210/tools/notice-drip-audit.cjs /path/to/checkout
node /path/to/repo/docs/validation/fayo-independent-followup-20261210/tools/legacy-write-audit.cjs /path/to/checkout
```

省略参数时核查工具所在仓库。输出当前检出的 HEAD，不把旧结果当最新证据。需要回放旧缺陷时，在对应旧提交的独立检出运行；不要回退共享工作区。`*.baseline.json` 是先前 754763bd 的真实合成观察，不能冒充修复后或生产验收。notice 工具只执行原测试 fixture 的定义前缀，使用模拟 HTTPS 和时钟；边界不匹配即拒绝。legacy 工具只在临时 0700 目录执行原 atomicWrite，恢复本子进程 umask 并清理合成文件；它不模拟断电。

#995/#1002 既有 CI 与专项证据继续继承，不为保存工具重跑业务套件。私有原件及日志审查材料已另外保存到用户个人私有 Library，未放入 Git；后续有权任务可按固定标题「绯曜 FAYO 独立审计私有证据存档」查询，文件具有持久引用及完整包校验清单。共享台账记录保存状态，无须依赖临时 Cloud 路径或原聊天。历史 309B/2301B 实际影响、18域恢复和生产验收不随工具入库而通过。
