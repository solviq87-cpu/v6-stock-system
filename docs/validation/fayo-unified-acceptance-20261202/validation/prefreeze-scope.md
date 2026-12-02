# 提交前定向预演

prefreeze-source、version-parity、bundle-profiles、prefreeze-final-target 的 JSON 记录的是当时 Git HEAD；命令执行时工作树含尚未提交的已审查修改。因此这些日志只证明提交前的定向预演，不能以 JSON 的 HEAD 或 V6_BO 树断言为该提交的完整测试结果，不能代替最终候选验收。全部原始结果保留供复现问题追踪。最终只使用干净冻结提交上的回执及 GitHub 精确版本 CI。
