# 首轮失败原样保留

- head：87053386f4ac2842b8dc0eb26187cb75982bd294
- CI：https://github.com/solviq87-cpu/v6-stock-system/actions/runs/49722857629
- job：153170743877，Verify source and run tests
- 实际：16506 tests，16505 pass，1 fail。
- 失败：6464 actual app state reader preserves a successful transport read when component rendering fails
- 位置：V6_BO/tests/fayo-realtime-coordination.test.mjs:176
- 错误：ReferenceError: returnToTianshu is not defined
- 关键栈：readState (evalmachine.<anonymous>:64:2)，test.mjs:192:15。

此轮未通过，不合并、不部署。仅补原VM测试新增模块依赖，保留原断言；原审查及生产保护不改。未完成的旧头浏览器运行在候选更新前按实际状态保留，不声称通过；最终准确head按原CI规则完成必要门禁。
