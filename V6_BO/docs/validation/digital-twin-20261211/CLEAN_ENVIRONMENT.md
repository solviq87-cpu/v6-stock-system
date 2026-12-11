# 原77/76：清空继承环境后的原证据校验

固定648f445038d4770b883b73a93382a66937744123，只实际运行一次原80 checker的`--check`及其原有只读helper。原输出为80项、452条件、272个资产路径存在、保存的35条件及1整项声明，投影一致；这不是重新验收这些业务条件，也不是后来root版本已全部实测。没有重算市场、形态、策略、扫描、压力、收益或模型。

|本次实测|结果与边界|
|---|---|
|原80 checker及原helper|主子进程退出0，无超时，8.335690秒；AS512MiB、CPU10秒、外层20秒、core0；目标源码/JSON/MD字节不变|
|清空环境|`env -i`后恰6个变量：PATH、LANG、LC_ALL、TZ、GIT_NO_LAZY_FETCH=1、GIT_TERMINAL_PROMPT=0；没有继承AI、供应商或Cloud凭据环境变量；没有更改系统HOME等配置|
|主Python隔离|Python3.12.14、`-I -S -B`实测生效；sys.path只有所选解释器stdlib/zip/lib-dynload；主进程文件模块来源未见site-packages/dist-packages|
|子进程观察|原checker直接产生37次子命令：11个Python只读helper和26个Git读取；按原命令运行并继承清空环境。主`-I -S`不会自动传给helper，未认证其完整imports或孙进程环境/加载树|
|内核拒网|原libseccomp.so.2 wrapper先作负控制；实际launcher再观察本地connect_ex=101（ENETUNREACH），子树继承内核filter；没有拉取缺失Git对象或新采集|
|Git版本探针|同一清空环境中`git --version`退出0，2.56.1；Git历史对象仍是实际读取依赖，不代表仓库所有对象完整或已备份|
|Node版本探针|同一标准PATH下`node --version`报ENOENT，原失败完整保留；没有补PATH、安装或重试。该版本探针不是业务运行|
|文件观察|主进程audit记录202个仓库读路径、写事件0；该audit不跨exec，不能签整个子树绝无文件写入。原checker及helper选择的都是只读入口，没有恢复/查询/保存知识运行|

与已有普通`--check`相比，本次主动移除了继承的凭据、PYTHONPATH、用户site和主进程site自动加载路径，验证了此限定入口在明确环境变体下仍能核保存证据。它没有卸载SDK，也没有证明机器上不存在SDK；helper未采完整imports，不能把主隔离外推到所有进程。原风险形态独立核验退出1、源码身份缺口等旧失败仍按原checker合同保留，不被本次退出0洗成成功。

## 实际依赖与没有验证的入口

本次通过依靠已有Python标准库、Git本地对象、原档案/JSON/压缩证据及原kernel禁网所需Linux libseccomp。主Python绝对路径仍位于本Cloud提供的运行时；清空环境不等于替换或移除了Cloud。Git缺对象/档案缺失会阻相应核验，本次未删除对象作新反例，也没有联网补齐。

原知识`knowledge-archive.py --check baseline`和`knowledge-archive-recover.py --check`随原主checker只核旧字节/Git/回执；**本组没有新恢复，也没有对恢复后知识重新查询**。旧知识恢复的成功仍是原环境/原run-id身份，不冒成本变体的新恢复证据。

静态定位：`knowledge-archive-recover.py --restore-dir`核原公开源档、两份诊断gzip与工具hash；`knowledge-archive-restore.py`要求全新非符号链接0700目录、按原字节恢复三事件，再通过原wrapper启动`node --max-old-space-size=256 knowledge-archive-restore-child.cjs`；child只读原workspace/knowledge API，不save/训练/市场。该分支此次未执行。恢复业务需要Node可解析、完整历史Git/源档/恢复包和私有目录权限，不能由Python只读校验通过推断已具备。

只读查普通shell能将Node解析到当前Cloud的`/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node`，而本次标准PATH不含该目录；只记录路径，未在新环境添加或再次执行。后续持续主机须明确提供所需运行时及资产，再以新身份核原恢复入口。本包不购买主机、不装包、不新建调度或平台。

## 保存和接续

plan/result/run-receipt保存完整命令、真实退出、stdout/stderr、实际环境/flags、主模块来源、原子命令及hash；review/publication绑定最终解释、静态依赖源码和正文。只读复核`python3 V6_BO/docs/validation/digital-twin-20261211/clean-environment-check.py --check isolated648`只核本次已存字节，不再执行原80 checker。新工具不由服务加载，不改core、registry或rootdocs，不push/发布。

最初准备的da8环境工具在实际运行前依root建议换为本648f独立工作树；da8没有执行过本组，不冒重复尝试或偷换旧回执。实际仍是同一Cloud Linux；没有跨主机迁移、持续守护进程、会员到期运行、长期可用或永久免费证明，不能签完整77。
