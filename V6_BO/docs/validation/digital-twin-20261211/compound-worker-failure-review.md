# 原24/65/66/70：本组在服务启动前失败，组合未验收

唯一baseline运行器尝试退出1、未超时；原stderr明确`Cannot find module './compound-worker-preload'` / `MODULE_NOT_FOUND`。原因是本DTL运行器省略`.cjs`后缀，而Node默认省略后缀查找不含该扩展。静态语法/生成代码检查没有检查模块解析，这是工具前置缺陷，不是行情、策略、磁盘、风险HTTP或生产故障。

实际私有服务启动0、CPU工作组0、缓存准备写0、磁盘故障注入0、风险HTTP0。错误发生在require注入器的顶层，早于fixture函数调用；private children记录与生成preload均未创建，私有归档当时只有recovery.json和固定源码manifest。不得把计划中声明的1组当实际已运行，也不能据无结果推断服务会成功或失败。

原plan、原工具、空stdout、1167字节stderr、result、receipt、基线中文均冻结保留，未覆盖/修改/补字段，未重试。stderr只含模块错误和仓库源码位置，无私有fixture/归档路径、账户正文或凭据；原字节完整保留并另外复制到0700私有目录的0600文件。服务完整stdout/stderr未创建，不冒空文件或helper last16KiB。

实际worker/同场/预算保护/旧cache保护没有进入执行，本组不签原24/65/66/70任何组合覆盖。后续如继续，最小工具修改建议只是显式`.cjs`导入；当前冻结工具不修改，任何新运行均另固定版本/身份和预声明，本次不自行重跑。

`compound-worker.py --check baseline`只核已保存失败字节、固定Git和中文一致，verified只表示失败档案可追溯，绝不代表业务成功。原失败检查与源码/退出码边界见compound-worker-failure-review.json。实际原80表/452条件、core/helper/test/rootdocs、当前冻结PR及生产均未改，费用/真实通知/交易0。
