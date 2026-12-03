'use strict';
// Observe the original joint replay with two additional loopback SSE clients.
// The observer wraps only the existing test-fixture factory in this forked test process.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {setTimeout: delay} = require('node:timers/promises');
const root = path.resolve(process.argv[2] || '.');

function subscribe(f, role, token) {
  return new Promise((resolve, reject) => {
    const events = [];
    const req = http.get({hostname:'127.0.0.1', port:f.port, path:'/api/stream',
      headers:{authorization:'Bearer ' + token}}, res => {
      if (res.statusCode !== 200 || !res.headers['content-type']?.startsWith('text/event-stream')) {
        res.destroy();
        return reject(new Error(role + ' failed stream authorization'));
      }
      let pending = '';
      res.setEncoding('utf8');
      res.on('data', chunk => {
        pending += chunk;
        if (pending.length > 512 * 1024) return req.destroy(Error('fixture SSE frame budget'));
        const frames = pending.split(/\r?\n\r?\n/);
        pending = frames.pop();
        for (const frame of frames) {
          const lines = frame.split(/\r?\n/);
          if (!lines.includes('event: signal')) continue;
          const data = lines.filter(s => s.startsWith('data:')).map(s => s.slice(5).trimStart()).join('\n');
          const cursor = lines.find(s => s.startsWith('id:'))?.slice(3).trim() || null;
          const message = JSON.parse(data);
          if (!Array.isArray(message.items)) continue;
          for (const row of message.items) {
            events.push({code:row.code, event:row.event || null, cursor});
          }
        }
      });
      resolve({role, events, close:() => req.destroy()});
    });
    req.once('error', reject);
  });
}

function installObserver() {
  const fixture = require(path.join(root, 'V6_BO/tests/helpers/v6-studio-fixture'));
  const createFixture = fixture.createFixture;
  fixture.createFixture = async options => {
    const f = await createFixture(options);
    const streams = [];
    try {
      streams.push(await subscribe(f, 'editor', f.token));
      streams.push(await subscribe(f, 'viewer', f.viewerToken));
    } catch (error) {
      for (const s of streams) s.close();
      await f.close();
      throw error;
    }
    const close = f.close;
    f.close = async () => {
      try {
        for (let i = 0; i < 60 && streams.some(s => !s.events.length); i++) await delay(25);
        const summary = Object.fromEntries(streams.map(s => [s.role, s.events]));
        fs.writeFileSync(process.env.FAYO_JOINT_STREAM_RECEIPT, JSON.stringify(summary), {mode:0o600});
      } finally {
        for (const s of streams) s.close();
        await close();
      }
    };
    return f;
  };
}

function main() {
  const current = !process.argv.includes('--legacy');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-joint-stream-'));
  try {
    const receipt = path.join(tmp, 'stream.json');
    const run = execFileSync(process.execPath, ['--require', __filename, path.join(__dirname, 'joint-replay.cjs'), root], {
      encoding:'utf8', timeout:60000, env:{...process.env, FAYO_JOINT_STREAM_RECEIPT:receipt},
    });
    const r = JSON.parse(run), streams = JSON.parse(fs.readFileSync(receipt));
    const summary = {};
    for (const [role, events] of Object.entries(streams)) {
      assert.ok(events.length, role + ' received public stock event');
      const rows = events.filter(row => row.code === r.intraday.code);
      assert.equal(rows.length, 1, role + ' gets public discovery exactly once');
      const {event, cursor} = rows[0];
      if (current || event) {
        assert.equal(event?.id, r.intraday.triggerId);
        assert.equal(event.subject, r.intraday.code);
        assert.equal(Date.parse(event.time), r.intraday.discoveredAt);
        assert.equal(event.source, '/fayo/signal-journal');
        assert.equal(event.data.quoteAt, r.intraday.originalAt);
        assert.equal(event.data.receivedAt, r.intraday.receivedAt);
        assert.equal(event.data.tradeDate, r.intraday.day);
        assert.equal(event.data.scope, 'public');
        assert.ok(cursor && cursor !== event.id);
      }
      summary[role] = {matchingItems:rows.length, durableBusinessId:event?.id || null,
        transportCursorPresent:!!cursor, publishedDay:event?.data?.tradeDate || null};
    }
    console.log(JSON.stringify({sha:r.sha, scope:'two loopback authorized SSE clients',
      archiveId:r.intraday.triggerId, originalAt:r.intraday.originalAt, roles:summary}, null, 2));
  } finally {
    fs.rmSync(tmp, {recursive:true, force:true});
  }
}

if (process.env.FAYO_JOINT_STREAM_RECEIPT && require.main !== module) installObserver();
else if (require.main === module) main();
