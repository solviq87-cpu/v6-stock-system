# R16 兼容性更正

固定 `649386b78cd12f41f0698da6368d01a2973d6f23`。此前 [522f](radar-timing.md) 与 [6493](radar-6493.md) 的隔离数据对应 [第一版](radar-timing-v1.patch)。主验收加测时发现，第一版把来源观察时刻设为第二次观察前 501 毫秒时，提前返回的结构缺少 familyReview。独立重放 `tests/radar-public-review-clock.test.js` 第 63 行，原 6 条中 1 条失败，实得 undefined，预期 null。

[第二版补丁](radar-timing.patch) 仅在 `src/core/radar-public-strategy-review.js` 新增的两个冲突出口明确返回 familyReview 为空值。未改测试或正常结果。七个原文件的筛选范围和前后哈希见 [140 项通过记录](radar-v2-tests.json)。[层级复核](radar-layer-v2.json) 与 [原读取链回放](radar-clock-v2.json) 相对第一版均只有源码摘要改变，原先的正常确认、时钟拒绝、缓存冲突和成熟门禁结论不变。未在主工程落地。

沿用 [6493 的复演命令](radar-6493.md)，传入 radar-timing 即为第二版。若要比较第一版，请在另一干净副本只应用 radar-timing-v1，不叠加两份。
