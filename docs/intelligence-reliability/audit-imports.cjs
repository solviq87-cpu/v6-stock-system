'use strict';
// Offline repository inspection only. Use Node 24 --expose-internals to access its bundled parser.
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const path = require('node:path').posix;
const acorn = require('internal/deps/acorn/acorn/dist/acorn');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trimEnd();
const revision = git('rev-parse', '--verify', '--end-of-options', `${process.argv[2] || 'HEAD'}^{commit}`);
const files = git('ls-tree', '-r', '--name-only', revision, 'V6_BO').split('\n').filter(file =>
  /^V6_BO\/(?:[^/]+|(?:src|public|scripts|tests)\/.+)\.(?:js|mjs|cjs)$/.test(file));
const blobs = execFileSync('git', ['cat-file', '--batch'], {
  input: files.map(file => `${revision}:${file}\n`).join(''), maxBuffer: 64 * 1024 * 1024
});
const graph = new Map(files.map(file => [file, new Set()]));
const hashes = new Map(), unparsed = [], unresolved = [];
let cursor = 0, dynamicExpressions = 0;
for (const file of files) {
  const line = blobs.indexOf(10, cursor);
  const length = Number(blobs.toString('ascii', cursor, line).split(' ')[2]);
  if (!Number.isSafeInteger(length)) throw new Error(`git blob missing for ${file}`);
  const body = blobs.subarray(line + 1, line + 1 + length);
  cursor = line + 2 + length;
  if (file.startsWith('V6_BO/src/')) {
    const hash = createHash('sha256').update(body).digest('hex');
    if (!hashes.has(hash)) hashes.set(hash, []);
    hashes.get(hash).push(file);
  }
  const source = body.toString('utf8');
  let ast;
  for (const sourceType of ['script', 'module']) {
    try { ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType, allowHashBang: true, allowReturnOutsideFunction: sourceType === 'script' }); break; }
    catch { /* Next parser mode; preserve skipped filenames below. */ }
  }
  if (!ast) { unparsed.push(file); continue; }
  const nodes = [ast];
  while (nodes.length) {
    const node = nodes.pop();
    let arg;
    if (['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration', 'ImportExpression'].includes(node.type)) arg = node.source;
    else if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'require') arg = node.arguments[0];
    if (arg) {
      const specifier = arg.value;
      if (typeof specifier !== 'string') dynamicExpressions++;
      else if (specifier.startsWith('.')) {
        const name = path.join(path.dirname(file), specifier);
        const found = [name, `${name}.js`, `${name}.mjs`, `${name}.cjs`, `${name}/index.js`].find(candidate => graph.has(candidate));
        if (found) graph.get(file).add(found);
        else unresolved.push([file, specifier]);
      }
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) { for (const child of value) if (child?.type) nodes.push(child); }
      else if (value?.type) nodes.push(value);
    }
  }
}

const coreFiles = files.filter(file => file.startsWith('V6_BO/src/'));
const imports = new Set([...graph.values()].flatMap(targets => [...targets]));
const components = [], stack = [], onStack = new Set(), order = new Map(), low = new Map();
function visit(file) {
  const index = order.size;
  order.set(file, index); low.set(file, index); stack.push(file); onStack.add(file);
  for (const next of graph.get(file)) {
    if (!order.has(next)) { visit(next); low.set(file, Math.min(low.get(file), low.get(next))); }
    else if (onStack.has(next)) low.set(file, Math.min(low.get(file), order.get(next)));
  }
  if (low.get(file) !== index) return;
  const group = [];
  let last;
  do { last = stack.pop(); onStack.delete(last); group.push(last); } while (last !== file);
  if (group.length > 1 || graph.get(file).has(file)) components.push(group.sort());
}
for (const file of files) if (!order.has(file)) visit(file);
const fromServer = new Set(), pending = ['V6_BO/server.js'];
while (pending.length) {
  const next = pending.pop();
  if (fromServer.has(next)) continue;
  fromServer.add(next);
  for (const child of graph.get(next)) pending.push(child);
}
console.log(JSON.stringify({ revision, parser: acorn.version, files: files.length, sourceFiles: coreFiles.length,
  distinctEdges: [...graph.values()].reduce((n, edges) => n + edges.size, 0), dynamicExpressions,
  unresolvedLiteralReferences: unresolved.length, unparsed,
  srcReachedFromServer: coreFiles.filter(file => fromServer.has(file)).length,
  srcWithNoObservedImport: coreFiles.filter(file => !imports.has(file)),
  stronglyConnectedComponents: components,
  srcByteIdenticalGroups: [...hashes.values()].filter(group => group.length > 1) }, null, 2));
