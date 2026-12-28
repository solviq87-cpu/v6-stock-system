'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');

const repo = path.resolve(__dirname, '../../..');
const evidence = path.join(repo, 'docs/validation/fayo-c/strategy');
const patch = path.join(evidence, 'research36.patch');
const sha = data => createHash('sha256').update(data).digest('hex');
const loadWb122 = () => {
  const input = fs.readFileSync(path.join(repo, 'docs/validation/fayo-wb122-real-market-input-20261225.json'));
  const sha256 = sha(input);
  if (sha256 !== '0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6')
    throw Error('WB122 input mismatch');
  return {...JSON.parse(input), sha256};
};

// Test the proposal on copies only. Never modify the integrated candidate.
function stage() {
  const dir = fs.mkdtempSync(path.join(repo, '..', '.c-strategy-'));
  const cleanup = () => fs.rmSync(dir, {force:true, recursive:true});
  const base = path.join(dir,'V6_BO');
  try {
    fs.mkdirSync(base);
    fs.cpSync(path.join(repo,'ashare-strategy-lab'),path.join(dir,'ashare-strategy-lab'),{recursive:true});
    for (const file of fs.readdirSync(path.join(repo,'V6_BO'))) {
      if (/^[^/]+\.js$/.test(file) || ['src','strategies','config','scripts','tests','package.json','package-lock.json','public'].includes(file))
        fs.cpSync(path.join(repo,'V6_BO',file),path.join(base,file),{recursive:true});
    }
    const {FINAL_EVALUATION_ARTIFACT_ALLOWLIST} = require('../../../V6_BO/src/core/final-evaluation-artifacts');
    for (const entry of FINAL_EVALUATION_ARTIFACT_ALLOWLIST)
      fs.cpSync(path.join(repo,entry.path),path.join(dir,entry.path));
    execFileSync('git',['init','-q'],{cwd:dir});
    for (const flags of [['--check'],[]])
      execFileSync('git',['apply',...flags,patch],{cwd:dir});
    return {dir,base,cleanup,load: name => require(path.join(base,'src',name))};
  } catch (e) { cleanup(); throw e; }
}
module.exports = {repo,evidence,patch,sha,loadWb122,stage};
if (require.main === module) {
  const {base,cleanup} = stage();
  try {
    const tests = ['research36','research36-observation','research36-family-comparison',
      'strategy-registry-coverage','dtl-strategy-history-boundaries'];
    if (process.argv.includes('--projection')) tests.push('final-evaluation-80de-projections');
    execFileSync(process.execPath,['--test',...tests.map(s => 'tests/'+s+'.test.js')],{cwd:base,stdio:'inherit'});
  } finally { cleanup(); }
}
