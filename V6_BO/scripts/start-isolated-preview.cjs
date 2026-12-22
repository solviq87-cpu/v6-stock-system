'use strict';
// Run with a private working directory containing current/ and settings/.
// The Cloud launcher supplies the exact portal hostname on each wake.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const host=process.env.CODEX_PREVIEW_HOST;
assert.ok(typeof host==='string'&&/^[a-z0-9-]+--3000--preview\.chatgpt\.site$/.test(host));
const root=process.cwd(),app=fs.realpathSync('current/tian-shu-windows-host/payload');
const settings=path.join(root,'settings');
assert.ok(app.startsWith(root+path.sep)&&fs.realpathSync(settings)===settings);
assert.equal(fs.statSync(settings).mode&0o077,0);
assert.ok(fs.existsSync(path.join(app,'server.js')));
assert.ok(!fs.existsSync(path.join(app,'access.json'))&&!fs.existsSync(path.join(app,'config.json')));
const env={HOME:process.env.HOME,PATH:process.env.PATH,HOST:'0.0.0.0',PORT:'3000',TZ:'Asia/Shanghai',
 V6_LOCAL_PAPER_REPORT_ONCE:'1',V6_PUBLIC_ISSUER_READ:'1',QD_CLOUD:'1',QD_PUBLIC_URL:'https://'+host,V6_ISOLATED_BOOT_SMOKE:'1',V6_USER_SETTINGS_DIR:settings};
for(const k of ['V6_KLINE_CACHE_DIR','V6_STOCK_OBSERVATIONS_DIR','V6_LOCAL_BREADTH_DIR','V6_CLOSE_HISTORY_DIR']){
 const value=process.env[k];
 for(const dir of value.split(path.delimiter))assert.ok(path.isAbsolute(dir)&&fs.statSync(dir).isDirectory());
 env[k]=value;
}
if(process.env.V6_SIGNAL_EVIDENCE_DIR){
 const dir=process.env.V6_SIGNAL_EVIDENCE_DIR;
 assert.ok(path.isAbsolute(dir)&&fs.realpathSync(dir)===dir&&dir.startsWith(root+path.sep));
 assert.ok(fs.statSync(dir).isDirectory()&&!(fs.statSync(dir).mode&0o077));
 env.V6_SIGNAL_EVIDENCE_DIR=dir;
}
process.umask(0o077);
process.chdir(app);
process.execve(process.execPath,[process.execPath,'server.js'],env);
