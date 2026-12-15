# batch3 恢复检查记录

2026-12-15 北京时间。本次仅能访问 Cloud 实例 ccarenv_b64_Y2NhcmVudl82NjI2YjE0ZjNmNGM4MTkxOGI4MGIwOGM4OTlhMWIyOA。实例配置没有原环境引用；当前工具仅支持本实例状态/配置，无历史实例挂载或备份恢复接口。未据此断言原实例已删除。未更改环境配置或生产。

## 实际检查

- /workspace/strategy、/workspace/batch3、/workspace/evidence：不存在。/workspace/v6-stock-system 是本次从 dev 新克隆，非原主树恢复。
- /workspace、/tmp、/home/agent、/mnt、/media、/var/backups、/opt：遍历目录与文件名寻找 .git、batch3、冻结回执分支名称、新测试文件名、patch/diff/bundle/bak/backup/swp/swo 和编辑器历史目录。排除 node_modules、虚拟环境、缓存和Python包；Git对象另用fsck检查。扫描无权限错误。
- 当前Git worktree：仅新克隆主树和本次隔离树；无原batch3登记。stash为空；fsck无悬空对象。reflog只有本次clone、worktree创建和新提交，不能恢复旧未提交字节。reflog中worktree创建的reset记录来自git worktree add内部操作，未执行用户工作树reset。
- VS Code/Cursor本地及远端History/Backups、JetBrains数据、root常见历史目录：所列路径均不存在。详细逐路径结果在 recovery-git-editor.json。
- /workspace/shared/downloads、library-files、scratch、/mnt、/media、/var/backups：空目录。
- 远端分支：未找到 dtl/frozen-market-receipts-20261215。其他同名batch3为旧日期/其他专项，不能代替本次差量；不重放。仓库内integration-source.bundle只指向历史206c411d，非33d81a10后的未提交差量。
- 搜索命中的历史patch/diff均在已跟踪历史证据路径，本次新增bundle为rebound-25a54e64.bundle；未发现dtl-projection-evidence-boundaries.test.js原件。

## 结论与解除条件

当前可访问位置没有原batch3差量，尚不能确认原实例或外部备份是否存在。需要原Cloud实例入口、挂载盘或原编辑器历史/patch包；恢复后先只读核基线33d81a10300e2dec701d0a85eb5e14bf1283e432，保存已暂存/未暂存/新增文件完整字节与SHA，再在原分支继续，对最新dev解决绑定差异。不得把本次独立重现修复当作恢复的15条差量。第40批未登记完成。

## 当前修复移植

原22.b提交25a54e641e74be75816494fb8216647f7eebf9d4已在#1109，bundle已验证，依赖基线2d7bdab13e5f7920ff8bc6ec1d75c94ee526ed9b。后续30.c/30.h修复在新隔离树capital-portable，不写入原三个旧副本。每项保留修前失败；补丁须在恢复后逐文件核差异，不能覆盖原未提交工作或整批盲应用。
