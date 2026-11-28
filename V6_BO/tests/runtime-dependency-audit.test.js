'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

const scanner = path.resolve(__dirname, '../../scripts/audit-no-openai-runtime.py');
function fixture(t, files, mutate) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'v6-runtime-audit-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  function put(rel, value) {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, value);
  }
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  };
  git('init', '-q');
  put('scripts/audit-no-openai-runtime.py', fs.readFileSync(scanner));
  for (const [rel, value] of Object.entries(files)) put(rel, value);
  git('add', '.');
  if (mutate) mutate(root);
  const result = spawnSync(process.env.V6_NATIVE_PYTHON || 'python3', ['scripts/audit-no-openai-runtime.py'], { cwd: root, encoding: 'utf8' });
  assert.ifError(result.error);
  return result;
}
function blocked(t, files, expected, mutate) {
  const result = fixture(t, files, mutate);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, expected);
  return result;
}

test('original OpenAI host guard still blocks production source', t => {
  blocked(t, {'V6_BO/src/sample.js': 'fetch("https://api.openai.com/v1/models")'}, /OpenAI API host/);
});
test('hosted DeepSeek and Anthropic indicators are blocked', t => {
  const r = blocked(t, {
    'V6_BO/src/sample.js': 'fetch("https://api.deepseek.com/v1/chat/completions")',
    'V6_WEB/src/client.ts': 'const key = process.env.ANTHROPIC_API_KEY;'
  }, /hosted model API host/);
  assert.match(r.stderr, /V6_WEB\/src\/client.ts: hosted model credential variable/);
});
test('independent strategy lab and readonly application are scanned', t => {
  const r = blocked(t, {
    'ashare-strategy-lab/public/client.js': 'import "@google/genai";',
    'streamlit_readonly/app.py': 'from google import generativeai'
  }, /ashare-strategy-lab\/public\/client.js: hosted model SDK/);
  assert.match(r.stderr, /streamlit_readonly\/app.py: Python hosted model SDK/);
});
test('requirements, constraints and pyproject declarations cannot hide SDK dependencies', t => {
  const r = blocked(t, {
    'V6_BO/tools/requirements-models.txt': 'openai[realtime]>=1.0\n',
    'streamlit_readonly/constraints.txt': 'google-genai==1.0\n',
    'streamlit_readonly/pyproject.toml': '[project]\ndependencies = ["anthropic>=1.0"]\n'
  }, /requirements-models.txt: hosted model Python requirement/);
  assert.match(r.stderr, /constraints.txt: hosted model Python requirement/);
  assert.match(r.stderr, /pyproject.toml: hosted model Python manifest dependency/);
});
test('lockfile package entries and frontend inline calls are blocked', t => {
  const r = blocked(t, {
    'V6_WEB/package-lock.json': '{"packages":{"node_modules/@anthropic-ai/sdk":{"version":"1.0"}}}',
    'V6_BO/public/example.html': '<script>fetch("https://api.moonshot.cn/v1/chat/completions")</script>'
  }, /package-lock.json: hosted model package dependency/);
  assert.match(r.stderr, /example.html: hosted model API host/);
});
test('configuration and Windows deployment scripts are scanned', t => {
  const r = blocked(t, {
    'V6_BO/.env.example': 'GEMINI_API_KEY=fixture-only',
    'V6_BO/install.cmd': 'curl https://fixture.openai.azure.com/openai/models'
  }, /\.env.example: hosted model credential variable/);
  assert.match(r.stderr, /install.cmd: hosted model API host/);
  assert.doesNotMatch(r.stderr, /fixture-only/);
});
test('missing or non-UTF8 tracked runtime file is a failure, not a clean scan', t => {
  const r = blocked(t, {'V6_BO/src/missing.js': 'x', 'V6_WEB/src/invalid.js': Buffer.from([255, 254])},
    /missing.js: runtime file could not be safely inspected/, root => fs.unlinkSync(path.join(root, 'V6_BO/src/missing.js')));
  assert.match(r.stderr, /invalid.js: runtime file could not be safely inspected/);
});
test('symlink replacement of tracked runtime file is rejected', t => {
  blocked(t, {'V6_BO/src/app.js': 'x', 'outside.txt': 'x'}, /app.js: runtime file could not be safely inspected/, root => {
    const f = path.join(root, 'V6_BO/src/app.js');
    fs.unlinkSync(f);
    fs.symlinkSync(path.join(root, 'outside.txt'), f);
  });
});
test('local-model names, approved market interfaces, and historical test fixtures remain allowed', t => {
  const r = fixture(t, {
    'V6_BO/src/app.js': 'const model = "DeepSeek-R1-Distill-Qwen-7B"; fetch("https://qt.gtimg.cn/q=sh600000");',
    'V6_BO/tools/requirements-models.txt': 'torch>=2.0\ntransformers>=4.0\n# optional old openai integration\n',
    'V6_BO/docs/history.json': '{"old":"https://api.openai.com"}',
    'V6_BO/tests/example.js': 'fetch("https://api.openai.com");',
    'streamlit_readonly/tests/example.py': 'import anthropic',
    'V6_WEB/src/app.js': 'const mode = "local";'
  });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /PASS:/);
});

test('integration candidate external page asset guard is preserved alongside hosted-model rules', t => {
  const r = blocked(t, {
    'V6_BO/public/fixture.html': '<link rel="stylesheet" href="//cdn.example.invalid/ui.css"><a href="https://example.invalid/evidence">citation</a>',
    'V6_WEB/workbuddy/fixture.css': '@import "https://cdn.example.invalid/style.css";',
    'ashare-strategy-lab/public/fixture.htm': '<img srcset="local.png 1x, https://cdn.example.invalid/image.png 2x">'
  }, /external page resource/);
  assert.match(r.stderr, /fixture.html: external page resource/);
  assert.match(r.stderr, /fixture.css: external page resource/);
  assert.match(r.stderr, /fixture.htm: external page resource/);
  assert.doesNotMatch(r.stderr, /cdn.example.invalid/);
});
test('local shipped resources and ordinary external evidence hyperlinks stay allowed', t => {
  const r = fixture(t, {
    'V6_BO/public/fixture.html': '<link rel="stylesheet" href="./style.css"><script src="./app.js"></script><a href="https://example.invalid/evidence">source</a>',
    'V6_BO/public/style.css': 'body { background: url(./local.png); }',
    'ashare-strategy-lab/public/fixture.htm': '<img src="./local.png">'
  });
  assert.equal(r.status, 0, r.stderr);
});


test('root and application bare env files and root requirements are guarded', t => {
  const r = blocked(t, {
    '.env': 'DEEPSEEK_API_KEY=fixture-only',
    'V6_BO/.env': 'GEMINI_API_KEY=fixture-only',
    'requirements.txt': 'anthropic>=1.0\n'
  }, /requirements.txt: hosted model Python requirement/);
  assert.match(r.stderr, /(^|\n) - \.env: hosted model credential variable/);
  assert.match(r.stderr, /V6_BO\/\.env: hosted model credential variable/);
  assert.doesNotMatch(r.stderr, /fixture-only/);
});

test('root and nested lock and Python package declarations are guarded', t => {
  const r = blocked(t, {
    'package-lock.json': '{"packages":{"node_modules/example/node_modules/@anthropic-ai/sdk":{"version":"1.0"}}}',
    'V6_BO/Pipfile': '[packages]\nopenai = "*"\n',
    'streamlit_readonly/uv.lock': '[[package]]\nname = "google-genai"\n',
    'poetry.lock': '[[package]]\nname = "anthropic"\n'
  }, /package-lock.json: hosted model package dependency/);
  assert.match(r.stderr, /V6_BO\/Pipfile: hosted model Python manifest dependency/);
  assert.match(r.stderr, /streamlit_readonly\/uv.lock: hosted model Python manifest dependency/);
  assert.match(r.stderr, /poetry.lock: hosted model Python manifest dependency/);
});

test('grouped and multiline Python SDK imports are guarded without importing packages', t => {
  const r = blocked(t, {
    'V6_BO/src/grouped.py': 'import json, anthropic as provider\n',
    'streamlit_readonly/multiline.py': 'from google import (\n    auth,\n    genai as provider,\n)\n'
  }, /grouped.py: Python hosted model SDK import/);
  assert.match(r.stderr, /multiline.py: Python hosted model SDK import/);
});

test('root and application local-only dependency configuration remains allowed', t => {
  const r = fixture(t, {
    '.env': 'V6_LOCAL_MODEL=DeepSeek-R1-Distill-Qwen-7B',
    'requirements.txt': 'numpy>=1.0\n',
    'V6_BO/Pipfile': '[packages]\nnumpy = "*"\n',
    'streamlit_readonly/uv.lock': '[[package]]\nname = "numpy"\n',
    'package-lock.json': '{"packages":{"node_modules/example/node_modules/qs":{"version":"1.0"}}}',
    'V6_BO/src/local.py': 'import json, math\nfrom . import anthropic\n'
  });
  assert.equal(r.status, 0, r.stderr);
});
