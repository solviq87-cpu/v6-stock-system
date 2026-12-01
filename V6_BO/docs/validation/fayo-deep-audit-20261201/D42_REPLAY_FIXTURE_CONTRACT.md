# D42 回放测试接口同步

上一个完整CI 46591468798：11665项，11659通过、6失败。六项均为 fayo-d42-native-input-admission.test.js 中回放替身仍导出 replayStrategyEvidence，生产原生入口已调用 replayNativeStrategyEvidence，导致测试未到原断言即 TypeError。同步该测试替身接口，新增断言每次准入测试均调用原生回放边界一次、传递原历史对象、保留原生来源与完整signals；保留原全部六项准入断言、生产代码及真实回放测试。不跳过、不修改交易门禁。语法和调用契约已核对；本候选实际全仓CI结果待验证。
