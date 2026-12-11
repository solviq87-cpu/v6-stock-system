# 原73：把证据核验接入现有完整回归

原扫描金样本继续保留。本批新增一个 `tests/dtl-evidence-integrity.test.js`，由原 `run-full-regression.sh` 的测试发现机制自动执行；不新增工作流、调度或研究系统。

测试只经原内核禁网包装调用既有 `check_acceptance_80.py --check`，核原80/452、结果正文、原源码与证据身份。它不重新执行形态、扫描压力、队列、知识登记、模型或市场采集。损坏或SHA绑定失配的已登记证据会使原回归失败；历史源码按实际固定Git版本校验，不要求未来核心永远等于旧代码。

实际定向执行一次：1/1通过，失败、取消、跳过均0，约5.95秒。原Node spec输出保存在 [evidence-integrity-regression.txt](evidence-integrity-regression.txt)，命令、退出码与源摘要见 [回执](evidence-integrity-regression-receipt.json)。不是TAP、完整CI或新市场实验；后续准确组合的完整回归另取真实结果。

```sh
node --test --test-reporter=spec V6_BO/tests/dtl-evidence-integrity.test.js
```

需要完整本地Git历史对象及已有Node/Python/libseccomp；缺对象明确失败，不自动联网补取。原80验收条件和生产、策略、通知、账户均不改。后续验收进度可以增加，测试不锁死已签条件数量，也不把工程核验当策略效果。

该回归核验证据完整性，不要求所有研究假设成立。独立实验退出1或保留差异时必须显示真实失败；档案校验通过不能把它变成“全部实验通过”。原定向1/1的校验器及输入已存于Git提交5a7feee1，其摘要保留在回执；后续增加证据后的准确完整CI另验。
