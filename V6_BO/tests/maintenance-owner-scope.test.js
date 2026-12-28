'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const source=file=>fs.readFileSync(path.join(root,file),'utf8');

test('release probes never send a credential in URLs or treat a business response as maintenance authorization',async()=>{
  assert.doesNotMatch(source('_release_publish.js'),/[?&]token=|syncUpstream\.token/);
  const credential='isolated-replica',calls=[];
  let leaked=false;
  const https={request(opts,accept){
    calls.push(opts);
    const response=new EventEmitter(),req=new EventEmitter();
    const status=opts.path==='/api/lock/status',business=opts.path==='/api/state';
    req.end=()=>{
      response.statusCode=business&&!leaked?403:200;
      accept(response);
      response.emit('data',JSON.stringify(status?{appVer:'fixture',pushRole:'primary',role:null,hasPassword:true}:
        business?{locked:!leaked}:{ok:true}));
      response.emit('end');
    };
    response.setEncoding=()=>{};
    return req;
  }};
  const context={module:{exports:{}},URL,require(name){
    if(name==='https')return https;
    if(name==='./config.json')return {syncUpstream:{token:credential}};
    if(['./_change_tracker.js','./_release_api.js'].includes(name))return {};
    throw Error('no external modules in release probe');
  }};
  vm.runInNewContext(source('_post_publish_check.js'),context);
  const {checkRelease}=context.module.exports;
  assert.equal((await checkRelease('fixture')).ok,true);
  assert.deepEqual(calls.map(x=>x.path),['/api/lock/status','/api/state','/api/heartbeat?role=replica']);
  assert.ok(calls.every(x=>x.method==='GET' && !x.path.includes(credential)));
  assert.equal(calls[0].headers['X-QD-Token'],undefined);
  assert.ok(calls.slice(1).every(x=>x.headers['X-QD-Token']===credential));
  leaked=true;
  assert.equal((await checkRelease('fixture')).ok,false);
});

test('collector synchronizes only the inbox, never initiates a push or marks historical messages sent',()=>{
  assert.doesNotMatch(source('_collect_changes.js'),/\/api\/push-note|notifyNew\(/);
  const result=execFileSync(process.execPath,['_test_collect_changes.js'],{cwd:root,encoding:'utf8',timeout:20000});
  assert.match(result,/29 通过 \/ 0 失败/);
});

test('restore and post-publish clients use private deployment credentials, reject redirects and never perform interactive login',()=>{
  const script=String.raw`
import io, os, json, tempfile, urllib.request
from unittest.mock import patch
import _fetch_online_data as restore
import _sync_local_after_publish as sync
class Opener:
    def open(self, req, timeout):
        assert req.get_method() == 'GET'
        assert req.full_url == sync.ONLINE+'/api/sync/export'
        assert req.unredirected_hdrs.get('X-qd-token') == 'fixture-recovery'
        return io.BytesIO(b'{"ok":true,"files":{}}')
def fake(handler):
    assert handler.redirect_request(None,None,302,None,None,None) is None
    return Opener()
with patch.object(urllib.request,'build_opener',fake):
    assert restore.read_sync_export(sync.ONLINE,'fixture-recovery')['ok']
    for host in ['http://invalid.example','https://invalid.example/foo','https://user@invalid.example']:
        try: restore.read_sync_export(host,'fixture-recovery')
        except ValueError: continue
        raise AssertionError('invalid destination allowed')
with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ,{},clear=True):
    sync.ROOT=folder
    assert sync.replica_token() is None
    for address in ['https://different.invalid',sync.ONLINE]:
        with open(os.path.join(folder,'config.json'),'w') as out:
            json.dump({'syncUpstream':{'enabled':True,'url':address,'token':'fixture-recovery'}},out)
        assert sync.replica_token()==('fixture-recovery' if address==sync.ONLINE else None)
`;
  for(const file of ['_fetch_online_data.py','_sync_local_after_publish.py'])
    assert.doesNotMatch(source(file),/\/api\/lock\/(?:unlock|trust)|[?&]token=|--password|--token/);
  execFileSync(process.platform==='win32'?'python':'python3',['-B','-c',script],{cwd:root,timeout:20000});
});
