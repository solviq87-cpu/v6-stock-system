'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
for(const file of ['v6-complete-engineering-bundle.yml','workbuddy-auto-update.yml']){
 const content=fs.readFileSync(path.join(root,'.github/workflows',file),'utf8');
 test(file+' legacy path requires public repository and enabled legacy release',()=>{
  assert.match(content,/github\.event\.repository\.private == false/);
  assert.match(content,/vars\.V6_PUBLIC_LEGACY_RELEASE_DISABLED != '1'/);
  const at=content.indexOf('name: Refuse private source in legacy public release');
  assert.ok(at>content.indexOf('uses: actions/checkout@'));
  assert.ok(at<content.indexOf(file.startsWith('workbuddy')?'V6_WORKBUDDY_SHARECODE:':'uses: actions/upload-artifact@'));
 });
 test(file+' actual shell gate blocks marker file, directory and dangling link',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-public-guard-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const block=content.split('name: Refuse private source in legacy public release\n')[1].split('        run: |\n')[1].split('\n      - ')[0];
  const shell=block.split('\n').map(l=>l.startsWith('          ')?l.slice(10):l).join('\n');
  const run=()=>spawnSync('bash',['-e','-c',shell],{cwd:dir,encoding:'utf8'}).status;
  const marker=path.join(dir,'.fayo-private-release');
  assert.equal(run(),0);fs.writeFileSync(marker,'');assert.equal(run(),1);fs.unlinkSync(marker);
  fs.mkdirSync(marker);assert.equal(run(),1);fs.rmdirSync(marker);
  fs.symlinkSync('missing-target',marker);assert.equal(run(),1);
 });
}
