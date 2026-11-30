# 原生 CI 证据：d1b78cf9

预期头 `d1b78cf9f704b63ecf7d75f7cb0793de29ac3f76`；树 `62cafd7ffbd2258464c6f21979b4db500975ebf2`；源指纹 `7758c1c24e2df205bfe639690b2bafe8d99b34fca3a3ac73c8b12196b8991c7b`。

两次均为原始 attempt 1，没有重跑；每个 job 自身 head_sha 和 attempt 已逐项检查。24 份完整解码原日志以确定性 gzip 保存，所有原字节、存储字节及解压 SHA 已复核。

## pull_request · [46456444625](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456444625)

结论 `success`；job 统计 `{'success': 12}`；实际 checkout `11e480a07d5e8807bb8e1c30cde7a152389904cd`，实际树 `62cafd7ffbd2258464c6f21979b4db500975ebf2`。

主 verify 完整 npm test：`{'tests': 10777, 'suites': 0, 'pass': 10777, 'fail': 0, 'cancelled': 0, 'skipped': 0, 'todo': 0, 'duration_ms': 279883.813566}`。

| Job | 结论 | 回执 |
|---|---|---|
| cloud-records-backup-preflight | success | [141980642263](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456444625/job/141980642263) |
| cloud-records-http-auth | success | [141980642735](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456444625/job/141980642735) |
| cloud-records-cas-client | success | [141980642757](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456444625/job/141980642757) |
| cloud-records-real-login | success | [141980642814](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456444625/job/141980642814) |
| verify-web | success | [141980642817](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456444625/job/141980642817) |
| workbuddy-readonly-audit | success | [141980642822](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456444625/job/141980642822) |
| a-share-session-data-quality | success | [141980642867](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456444625/job/141980642867) |
| verify | success | [141980642931](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456444625/job/141980642931) |
| cloud-records-cas | success | [141980642947](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456444625/job/141980642947) |
| multi-source-data-lineage | success | [141980642967](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456444625/job/141980642967) |
| cloud-ledger-failclosed | success | [141980643005](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456444625/job/141980643005) |
| cloud-records-ledger-anchor-audit | success | [141980643026](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456444625/job/141980643026) |

完整主日志：`run-46456444625-attempt-1/jobs/141980642931-verify.log.gz`；原 SHA256 `0d24e3f1c6905fd3ac5704735ad02e70bb5455ad3496b213ba5a561fa30421ff`。

## push · [46456424812](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456424812)

结论 `failure`；job 统计 `{'success': 11, 'failure': 1}`；实际 checkout `d1b78cf9f704b63ecf7d75f7cb0793de29ac3f76`，实际树 `62cafd7ffbd2258464c6f21979b4db500975ebf2`。

主 verify 完整 npm test：`{'tests': 10777, 'suites': 0, 'pass': 10776, 'fail': 1, 'cancelled': 0, 'skipped': 0, 'todo': 0, 'duration_ms': 277614.321891}`。

| Job | 结论 | 回执 |
|---|---|---|
| cloud-records-cas-client | success | [141980572503](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456424812/job/141980572503) |
| cloud-records-http-auth | success | [141980572737](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456424812/job/141980572737) |
| workbuddy-readonly-audit | success | [141980572857](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456424812/job/141980572857) |
| cloud-records-ledger-anchor-audit | success | [141980572858](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456424812/job/141980572858) |
| a-share-session-data-quality | success | [141980572954](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456424812/job/141980572954) |
| cloud-records-cas | success | [141980572980](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456424812/job/141980572980) |
| verify | failure | [141980573016](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456424812/job/141980573016) |
| cloud-records-real-login | success | [141980573055](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456424812/job/141980573055) |
| cloud-ledger-failclosed | success | [141980573112](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456424812/job/141980573112) |
| verify-web | success | [141980573184](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456424812/job/141980573184) |
| multi-source-data-lineage | success | [141980573401](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456424812/job/141980573401) |
| cloud-records-backup-preflight | success | [141980573439](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46456424812/job/141980573439) |

完整主日志：`run-46456424812-attempt-1/jobs/141980573016-verify.log.gz`；原 SHA256 `38b57a2616c609688ec004a83d8b721f2b950fa33f8050652c4ad4f827608fa5`。

唯一主测试失败原文：

```
2026-11-30T16:00:11.2999855Z # Subtest: authority quote projection may value holdings without granting an execution permission
2026-11-30T16:00:11.3000994Z not ok 2228 - authority quote projection may value holdings without granting an execution permission
2026-11-30T16:00:11.3001519Z   ---
2026-11-30T16:00:11.3001802Z   duration_ms: 1.599179
2026-11-30T16:00:11.3002129Z   type: 'test'
2026-11-30T16:00:11.3003026Z   location: '/home/runner/work/v6-stock-system/v6-stock-system/V6_BO/tests/deep-research-workspace.test.js:35:1'
2026-11-30T16:00:11.3003700Z   failureType: 'testCodeFailure'
2026-11-30T16:00:11.3004021Z   error: |-
2026-11-30T16:00:11.3004335Z     Expected values to be strictly equal:
2026-11-30T16:00:11.3004678Z     
2026-11-30T16:00:11.3004954Z     null !== 2000
2026-11-30T16:00:11.3005243Z     
2026-11-30T16:00:11.3005555Z   code: 'ERR_ASSERTION'
2026-11-30T16:00:11.3005900Z   name: 'AssertionError'
2026-11-30T16:00:11.3006244Z   expected: 2000
2026-11-30T16:00:11.3006548Z   actual: ~
2026-11-30T16:00:11.3006851Z   operator: 'strictEqual'
2026-11-30T16:00:11.3007154Z   stack: |-
2026-11-30T16:00:11.3007780Z     TestContext.<anonymous> (/home/runner/work/v6-stock-system/v6-stock-system/V6_BO/tests/deep-research-workspace.test.js:38:93)
2026-11-30T16:00:11.3008468Z     Test.runInAsyncScope (node:async_hooks:214:14)
2026-11-30T16:00:11.3008937Z     Test.run (node:internal/test_runner/test:1047:25)
2026-11-30T16:00:11.3009512Z     Test.processPendingSubtests (node:internal/test_runner/test:744:18)
2026-11-30T16:00:11.3010311Z     Test.postRun (node:internal/test_runner/test:1173:19)
2026-11-30T16:00:11.3010856Z     Test.run (node:internal/test_runner/test:1101:12)
2026-11-30T16:00:11.3011447Z     async Test.processPendingSubtests (node:internal/test_runner/test:744:7)
2026-11-30T16:00:11.3011860Z   ...
2026-11-30T16:00:11.3012408Z # Subtest: authority projection subtracts open sell remainders and preserves T+1 and lot reservations
2026-11-30T16:00:11.3013245Z ok 2229 - authority projection subtracts open sell remainders and preserves T+1 and lot reservations
2026-11-30T16:00:11.3013830Z   ---
2026-11-30T16:00:11.3014126Z   duration_ms: 0.680185
2026-11-30T16:00:11.3014435Z   type: 'test'
```

PR 实际 checkout 为 GitHub 合并提交；已另存该提交 API，确认其树与本次精确头的树完全相同。成功的 PR 运行不能覆盖失败的 push 运行结论。

失败诊断及固定夹具验证另存 `midnight-fixture/`；此摘要保留首次真实失败。
