# 原47.g/h短TMPDIR工程变体：仅准备，未执行

原固定`reviewed-once-47gh`已因Chromium `Socket path too long`启动失败并独立提交，完整原件和失败回执保留，47.g/h没有签认。本变体只解除已证的Unix socket路径长度限制，不改变输入或结果预期寻绿，不把路径错误泛化成seccomp或产品错误。

`study-short-tmp.py`读取已冻结的原`study.py`，先核其SHA及原plan SHA；在内存中只替换一个`'TMPDIR':str(private/'tmp')`为`'TMPDIR':DTL47_SHORT_TMP`。原launcher文件不写入。派生全文另存`short-tmp-derived-launcher.py.txt`供静态对照；必要的PLAN/RUN_ID全局身份分别指向新冻结计划与`reviewed-short-tmp-once-47gh`，不覆盖失败组。

只有未来获新授权执行时，才用标准库`tempfile.mkdtemp(prefix='f47-',dir='/tmp')`创建随机唯一0700、当前用户所有的短目录，并核路径UTF-8长度≤40字节。Chromium仍用原新profile/新context、single-process/no-zygote/pipe及完全相同参数。原kernel拒网包装器、file白名单、输入deepFreeze、四显示控制、Node heap、CPU/30秒预算均保持。原study.cjs、fixture、public两模块及原14件准备产物不变。

本变体的源码载入只定义原launcher函数，`__main__`关闭；默认/`--prepare`及`--static-check`不启动browser。新计划绑定旧失败receipt `82625d7afe046ac41aef4f85347ffc5f93ad429fa13ba090fdb5a6f6547d2b00`与旧plan，另要求root及独立审阅者为新plan、原child、本wrapper和原fixture四个SHA建立新批准回执。旧批准不可用于本变体。**现在没有新批准，也未分配短TMPDIR或运行变体。**

输出使用新固定run-id的0700目录，存在即拒绝；不换run-id自动重试。底层运行回执保持原逻辑，另加`short-tmp-binding.json`记录实际短目录、权限、派生launcher及原回执SHA；它是新增wrapper记录，不篡改旧receipt成员表。结束后只尝试删除本次空短根目录，不递归删除任何文件；非空则保留并如实记载。无正式UI/策略/权限、市场/历史计算、账户/通知或新增费用。
