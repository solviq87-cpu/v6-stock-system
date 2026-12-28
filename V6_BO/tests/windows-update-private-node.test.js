'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const {prepareCandidate} = require('../deploy/windows-host/safe-updater');

test('use the private Node distribution only for its own updater checks', async () => {
  const sha = 'a'.repeat(40), home = '/home/owner with spaces';
  const original = home + '/.local/bin:/usr/bin:/bin';
  for (const arch of ['x64', 'arm64']) {
    const bin = path.join(home, '.local/share/tian-shu-node', 'node-v22.23.5-linux-' + arch, 'bin');
    for (const execPath of [path.join(bin, 'node'), '/usr/bin/node', path.join('/other', bin, 'node')]) {
      const runtime = {env: {PATH: original, HOME: home}, arch, version: 'v22.23.5', execPath};
      const calls = [];
      const prepare = vm.runInNewContext('(' + prepareCandidate.toString() + ')', {
        process: runtime, path, fs: {mkdirSync() {}}, REMOTE: 'offline',
        requireThat: (ok, code) => { if (!ok) throw Error(code); },
        run(command, args, options) {
          if (command === 'git') {
            assert.equal(options.env.PATH, original);
            return args.includes('rev-parse') ? sha : '';
          }
          assert.equal(command, 'npm');
          assert.equal(options.env.HOME, '/isolated/preflight/synthetic-home');
          assert.equal(options.env.PATH, execPath === path.join(bin, 'node') ? bin + path.delimiter + original : original);
          calls.push(args[0]);
          if (args[0] === 'test') throw Error('isolated-test-boundary');
          return '';
        }
      });
      await assert.rejects(prepare({sha}, '/isolated/preflight'), /isolated-test-boundary/);
      assert.deepEqual(calls, ['ci', 'run', 'test']);
      assert.equal(runtime.env.PATH, original);
    }
  }
});
