# 部署回执CLI两项集中修复

基线 `61995b396008cf5303f0b2a45845fe1fca08281d`。两项均已复现并修复，五个独占变更文件，未创建提交/PR，未访问现场账户。

1. 固定四项关键变异中 duplicate-fill-booked 匹配旧字符串，原结果3 killed/1 inconclusive。现对准原Object.hasOwn分支，新增两项真实业务合同：重复成交与进程重启后的原回执必须成功返回、资金持仓事件不变。跳过分支导致后置校验崩溃仍不算killed；严格分类器未改变。原七项账本测试全部保留，canDeploy固定false。
2. paper-audit原来只接受offline-paper-session，故合法schema1权威订单/账本误报完整性失败。现按明确格式分别调用原历史回放或原只读权威服务/对账机制，不转换、不重写、不恢复账本。报告标明format/mode、内部对账与外部未验、只读状态；备份独立核验，连续性单独报告。未知格式、非法账本、重算哈希仍错的资金/幂等、软链接、损坏备份和多余CLI参数均拒绝。

修前新增8项2过6败；中间30项29过1败（真实分类器拒绝非断言崩溃，日志保留）；最终7文件41/41通过，其中新增12、原关联29，失败/跳过/取消0。五文件语法及差异空白检查通过。固定变异真实命令最终4/4 killed，0 survived/inconclusive，canDeploy=false。

仅隔离合成数据验证；原定完整回归、精确CI及更新后现场重跑由总管集中完成。factor-shadow-archive及chain-readiness原输入限制正确，本组未改其接受无证据或pool.json。全部源码/日志哈希、命令及限制见cli-fixes.json。
