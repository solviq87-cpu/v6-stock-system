'use strict';
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const repo=path.resolve(process.env.FAYO_REPO_ROOT||path.join(__dirname,'../../../../..')),file=path.join(repo,'V6_BO/src/core/market-regime.js');
const code=execFileSync('git',['show','15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb:V6_BO/src/core/market-regime.js'],{cwd:repo,encoding:'utf8'});
const m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));m._compile(code,file);
const prior=m.exports.classifyMarket,current=require(file).classifyMarket,keys=['breadthScore','indexTrendScore','marketVolumeScore','riskScore','volatilityScore','sentimentScore'];
const compare=r=>({regime:r.regime,attackScore:r.attackScore,defensiveScore:r.defensiveScore,weights:r.weights,inputs:r.inputs});
let comparisons=0;
for(let n=0;n<729;n++){
 let q=n;const input={};for(const key of keys){input[key]=[0,50,100][q%3];q=Math.floor(q/3);}
 assert.deepEqual(compare(current(input)),compare(prior(input)));comparisons++;
}
const report={status:'passed',scope:'deterministic numeric valid-input compatibility; not economic evidence',comparisons,
 originalRevision:'15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb',inputGrid:[0,50,100],fields:keys,
 checked:['original regime classification','attack score','defensive score','strategy family multipliers','legacy diagnostic inputs'],differences:0};
fs.writeFileSync(path.join(__dirname,'valid-market-compatibility.json'),JSON.stringify(report,null,2)+'\n');process.stdout.write(JSON.stringify(report)+'\n');
