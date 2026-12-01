# E1 第四轮：原时点变更、反证回执、保守裁决和补证计划

父 daab22ce2340b9ceda6acad7e7ce0fee72a074e8，复用 E1 v1 契约和原 source registry。新接口不引入新服务、DB或 scheduler。回放只选择截点已收到的原始记录；撤回、撤权、替换必须由原受信档案 reader 同步核对原始字节及事实、来源、版本、目标回执，拒绝自报已核验。精确同源同回执、同版本及原字节哈希绑定；不跨证券/口径覆盖。保留原记录与变更链；新版本还须单独通过原记录验证，不能由撤回推导新事实。变更 ID 冲突隔离。

反证 search receipt 是单独的受信原查询回执，绑定事实、待检验值、精确来源、检索范围、实际起止时间与原响应哈希；有限范围未找到不是全面证明；未执行、缺回执、失败或过期保持 unknown。有效反证线索和同事实不同有效值必须冲突待裁决，禁止多数票消除；明确不认证提供商独立性或概率。

分级 G0 unavailable / G1 receipt-bound / G2 catalogue-corroborated / quarantined。等级表示局部证据状态，不替代原策略、交易、授权、模型训练等独立门禁。计划先复用现有证据，再筛登记供给，避已使用的上游组和原健康回执中处于冷却或正在运行的路径，最多10条候选，不自动启用来源、无真实采集。由现有调度 owner 在明确授权及真实回执后消费 planEvidenceFollowup。reviewEvidenceTransition 比较同需求的历史与当前截点，明确 reanalysisRequired/correctionRequired；保留原结论，不直接重算或覆盖原模型。后续接入原工作台及原业务调度，真实来源、归档 binding 和自动任务执行尚待验收。

实际隔离 V8 运行原契约11及新8测试，共 19/19；使用原 registry、原 lineage、实际函数，node:test 和断言为同步最小替身；未进行完整 Node/CI/真实供应商测试。无数据迁移，不部署。原测试保留。新增测试路径 V6_BO/tests/e1-evidence-lifecycle.test.js。#660/#661/#662/#664 并行共享边界保留。
