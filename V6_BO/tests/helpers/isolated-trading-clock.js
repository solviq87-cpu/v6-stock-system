'use strict';
const fs = require('node:fs');
const path = require('node:path');

// The parent and every boot of the temporary server share one advancing clock.
// Only the spawned fixture loads this file's generated preload. No production flag.
module.exports = function isolatedTradingClock(tmp, start = '2026-11-05T09:30:00+08:00') {
  const shift = Date.parse(start) - Date.now();
  const preload = path.join(tmp, 'isolated-trading-clock.cjs');
  fs.writeFileSync(preload, `
    const WallDate = Date;
    const now = () => WallDate.now() + (${shift});
    globalThis.Date = new Proxy(WallDate, {
      get(target, key) { return key === 'now' ? now : Reflect.get(target, key); },
      apply() { return new WallDate(now()).toString(); },
      construct(target, args, ctor) {
        return Reflect.construct(target, args.length ? args : [now()], ctor);
      }
    });
  `);
  return { preload, now: () => Date.now() + shift };
};
