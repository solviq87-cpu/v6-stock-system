# 后台合并记录

核对时间 2026-12-15T15:01:00+00:00。正式 dev 为 `3dea8e24a226b399869d637d1e4354f1d66476e8`。PR 按 merge 方式保留父提交。合成提交是 GitHub PR 的检验对象，实际合并 SHA 单列。线上未部署。

## 远端变更与历史处理

- 接管 dev 为 #1123 的 00f9dbf6e0deaae51616a423915cce6f8ecd87ff。#1121 的原增量已由 #1123 承接。
- #1068 旧头 4568ec51237b415c96f77b98132fdeef81079054 在 2026-12-15T13:36:52Z 关闭。#1108 已保留按日期处理的原 36.h，旧固定规则未合入，原分支仍在。
- #1127 的单文件校验变更由另一流程于 2026-12-15T13:58:48Z 合入 a7f1a530bd9df5f5d66b95ae3a923cb4c841f8f0。此前 #1124 的恢复控制器方案被该基线替代。两条后台 PR 都完全继承 dev 的 public 目录。合并差量不含页面或入口改动。
- 原 #1124 头 25e7d057 和 #1126 头 c92c9cf7、a1a3dcaf 保留在历史中。原[五项失败](1126-first-failure.md)及修后结果分别记录。受测头变更后不把旧结果转作新头通过。

## [#1124](https://github.com/solviq87-cpu/v6-stock-system/pull/1124) · 2026-12-15T14:32:08Z

- 受测头 `154f07c8a3b389a22c4fc3e5042a5dd1bb3b471b`
- PR 受测合成提交 `193c73d2dcc224d11c77e30d7add55dcbbfffd7b`
- 合并前 dev `a7f1a530bd9df5f5d66b95ae3a923cb4c841f8f0`
- 实际合并 `98da69895f5b175967323df6d658ba83771d9451`
- 三者相同的源码树 `fd9a6f92459193b36a686d851bbe16c34ffc6cbf`（受测头、受测合成提交、实际合并）。
- [门禁 20/20](pr1124-gates.json)，[主测试 16481/16481](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/49557742767/job/152589522113)，失败、取消、跳过、待办均为 0。[浏览器](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/49557742701/job/152588768141)通过。完整源码包为 CI 临时产物，摘要见[校验回执](1124-verify.json)，未作生产部署。
- 有限登记原 30.e，累计 48/80、399/452。

## [#1126](https://github.com/solviq87-cpu/v6-stock-system/pull/1126) · 2026-12-15T14:32:29Z

- 受测头 `a19b930461ffb7d1a0ec047709495b806602c383`
- PR 受测合成提交 `cf6dc005cb786bea329b09e92b1251feaeadad86`
- 合并前 dev `98da69895f5b175967323df6d658ba83771d9451`
- 实际合并 `3dea8e24a226b399869d637d1e4354f1d66476e8`
- 三者相同的源码树 `7478f9147473a64bf254aaed90abd740f759bf6d`（受测头、受测合成提交、实际合并）。
- [门禁 21/21](pr1126-gates.json)，[主测试 16488/16488](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/49557766010/job/152589543452)，失败、取消、跳过、待办均为 0。[浏览器](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/49557765962/job/152588850544)通过。完整源码包为 CI 临时产物，摘要见[校验回执](1126-verify.json)，未作生产部署。
- 有限登记原 26.a、30.a 和整项 26，累计 49/80、401/452。42.b 保持未验。#1126 受测头已经含 #1124 的全部内容，合并后再次核对同树。

## 保留与审计

#1125 仍为 OPEN，冻结头 `307e20869d2543eb124ac34bd2fd1348731975c0`。未修改、合并或部署。审计增量见[最终 PR 清单](../audit/pr-current.csv)和[最终分支清单](../audit/branches-current.csv)。远端 1275 条分支、1117 个 PR。757 个 PR 合入各自目标，359 个关闭，1 个仍打开。以 dev 为目标且已合入的 752 个 PR 的合并提交全部在当前祖先图。旧差异按原审计记录保留，未删分支。

## 合并后 dev 自动检查

下表直接对应两次合并提交。共 6 项自动工作流全部成功。浏览器使用隔离页面，未替代 MUSE 的双端联合验收。完整回执见 [push.json](push.json)。

|PR|准确合并提交|检查|结果|完成时间 UTC|
|---|---|---|---|---|
|#1124|`98da69895f5b175967323df6d658ba83771d9451`|[V6 UI Browser Geometry](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/49564050703)|通过|2026-12-15T14:59:48Z|
|#1124|`98da69895f5b175967323df6d658ba83771d9451`|[V6 CI](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/49564050617)|16481/16481|2026-12-15T14:48:23Z|
|#1124|`98da69895f5b175967323df6d658ba83771d9451`|[V6 Per-Commit Smoke](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/49564050649)|通过|2026-12-15T14:35:49Z|
|#1126|`3dea8e24a226b399869d637d1e4354f1d66476e8`|[V6 UI Browser Geometry](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/49564124979)|通过|2026-12-15T15:00:18Z|
|#1126|`3dea8e24a226b399869d637d1e4354f1d66476e8`|[V6 Per-Commit Smoke](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/49564124992)|通过|2026-12-15T14:33:26Z|
|#1126|`3dea8e24a226b399869d637d1e4354f1d66476e8`|[V6 CI](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/49564124995)|16488/16488|2026-12-15T14:44:19Z|

准确提交的主套件和原源码包摘要见 [#1124](1124-merged-verify.json) 和 [#1126](1126-merged-verify.json)。最终 dev 的完整源码包经过 12,078 个 Git 文件核对，压缩包共 183,655,759 字节，SHA-256 为 `de6c901ec9da5cea366e8ce3e06726d5fb52a68e45693afa64d6eabb64504195`。这是 CI 临时工件校验证据，未作为现网程序包或生产数据备份。
