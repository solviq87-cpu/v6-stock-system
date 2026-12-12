# 原55.b失败实验知识来源合同

本适配仅接已经保存的 ablation500 独验失败，不运行谓词、价格标签、策略、预测、模型或行情接口。固定来源为 e1e85c130e95005e0fed3c1382c8e0f478ba6b6c、600000、Tencent、未复权、2024-11-21至2026-12-11。1个谓词边界与64处统计传播合计65差异，不是65个独立缺陷，不代表亏损、原生预测错误或全部失败归因完成。原结果、原失败和452台账不改，本文不签55.b/c验收。

只支持以下原字节，不是通用文件导入。提供者和证券身份来自这个固定原回执证据族的映射，不额外声称供应商认证。

|角色|字节|SHA256|
|---|---:|---|
|plan|1425|64e08adb2baf33a069cc60b0a90aa38943447735dc54cf8ed9c158792e78f6f2|
|result|617216|7a8e7aeee3d507ab4b09e152fe8a38760cfd2e6aa63ea1189e0081f0d702dd34|
|independent|9828|3e23badddf57afd9d4695c00367d42a0397a3cc9d818464a50f6d3b8a38ddfec|
|receipt|355|fdc0741411da8243f8e864710cd4860c2e1fd6b27fa780a7c10ef7d6710cb238|

原plan及receipt的无密元数据在 [experiment-failure-source-20261212](experiment-failure-source-20261212/) 保留。测试从已公开projection恢复原result的JSON字节并核对上述原hash，没有重算任何数据；公开independent已与原字节一致。实际导入读操作者明确提供的私有原件，不读测试夹具。

私有manifest须为0600普通本地文件，来源四文件也须0600、每个不超过1MiB，不能位于public、符号链接或输出workspace/diagnostics内。manifest不超过16KiB，四角色必须齐全、无重复；path须为绝对路径且原basename分别为plan.json/result.json/independent.json/receipt.json。使用以下字段；files每项还须填写上表的bytes与sha256。

    {
      "schemaVersion": 1,
      "mode": "dtl-ablation500-experiment-failure-v1",
      "caseId": "dtl-ablation500-20261212",
      "sourceCommit": "e1e85c130e95005e0fed3c1382c8e0f478ba6b6c",
      "symbol": "600000",
      "provider": "tencent",
      "priceBasis": "unadjusted",
      "from": "2024-11-21",
      "to": "2026-12-11",
      "active": true,
      "independentCompletedAt": null,
      "marketEnvironment": "unknown",
      "files": []
    }

independentCompletedAt必须保留null：原receipt.completedAt只说明实验主计算完成，不是独验完成时间。市场环境unknown；登记asOf/registeredAt/recordedAt均来自现在，不接受manifest倒填旧日期。原sourceFirstKnownAt和实验完成时间分开保存。来源正文以原字节base64保存在既有workspace diagnostic，原代码和四hash不可被调用方摘要替代。

原K新增 experiment-failure 类型，中文assessment为“独立核验未通过”，可经原workspace及K索引展示/导出，priceBasis与symbol过滤有效。current-research仅表示工程材料在当前索引有效，所有交易、通知、训练、预测及决策资格仍为false。readKnowledgeForDecision显式只收conclusion/counterexample，永不收本类型；不改D前端。

可选导入默认关闭，仅复用原monitor同一个5分钟timer：

    node V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs /PRIVATE/original-plan /PRIVATE/monitor FULL_GIT_SHA --experiment-failure-manifest /PRIVATE/failure-manifest.json --once

不依赖价格组已projected，不触发额外策略计算；原计划暂停/零预算时不新增导入。四角色原件、manifest和当前源码在提交前重验。相同证据换manifest路径、请求ID或列表顺序不新增来源/K；已有记录用原exact幂等append做耐久确认，不延长有效期。source已存而K未存时只补K。原24小时期限、版本/撤回、500条K与withdrawal余量沿原K；相同证据撤回后不自动复活。

文件换字节、范围未知或时钟矛盾不生成新K；当前来源换字节会追加当前unavailable状态，旧历史截点保留。设置active=false沿原K撤回；旧原件和K不删除。显式导入错误只作工作流诊断，不伪装成实验失败来源。真正保存失败只登记一次；无法保存失败则停此可选导入，尝试在原有bounded diagnostics保存停用标记。有效dataset、正常结论及原ops不受影响。

新来源+K写入前，按原readEventReceipt物理事件与字节预留3个事件、每事件2MiB（含失败余量）；恢复只需2个。保留原2000事件、128MiB和单事件2MiB门禁，容量只背压、不删旧、不扩core、不承诺无限积累。
