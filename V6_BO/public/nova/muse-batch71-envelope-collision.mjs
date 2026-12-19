// batch71 line10 信封重名修复；batch73 已集成：豁免表迁叶子模块
// muse-envelope-collision-table.mjs（单一真源），semanticsEntryGate
// 开头统一应用 stripValidatedCollisions。本文件保留兼容 re-export 与
// gate71（现与直调 gate 等价，附 stripped/invalid 明细）。
import { semanticsEntryGate } from './muse-wiring-envelope.mjs';
import { stripValidatedCollisions } from './muse-envelope-collision-table.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';

export { COLLISION_EXEMPT_71, stripValidatedCollisions }
  from './muse-envelope-collision-table.mjs';

export function gate71(id, payload) {
  const { stripped, invalid } = stripValidatedCollisions(id, payload);
  const gate = semanticsEntryGate(id, payload);
  if (!gate.ok && payloadRejection(payload) && !stripped.length)
    return { ...gate, stripped, invalid };
  return { ...gate, stripped, invalid };
}
