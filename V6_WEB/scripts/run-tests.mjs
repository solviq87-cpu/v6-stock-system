import {spawnSync} from 'node:child_process';
import {readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const tests = fileURLToPath(new URL('../tests/', import.meta.url));
const files = readdirSync(tests).filter(name => name.endsWith('.test.mjs')).sort();
if (!files.length) throw new Error('No frontend test files found');

const [major, minor] = process.versions.node.split('.').map(Number);
// On Node 22.6–22.11 jsdom's CommonJS CSS dependency needs synchronous ESM.
const flags = major === 22 && minor < 12 ? ['--experimental-require-module'] : [];
const run = spawnSync(process.execPath, [...flags, '--test', '--test-concurrency=1', ...files], {
  cwd: tests,
  stdio: 'inherit'
});
if (run.error) throw run.error;
process.exitCode = run.status ?? 1;
