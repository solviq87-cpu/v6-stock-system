"""SYS22. Cold start and live reread of interrupted private watch commits."""
import hashlib,json,signal,subprocess,tempfile
from pathlib import Path
from verify_brief58 import main,local_pair,expect

here=Path(__file__).resolve().parents[1]
proof=(here.parent/'docs/validation/fayo-1149-watch-capacity.json').read_bytes()
full=json.loads(proof)['full']
assert len(full)==20 and full[0]['condition']['approachDistance']==0

def interrupt(file,point,writer=here):
    proc=subprocess.run(['node','-e',"""
      const fs=require('node:fs');
      const store=require('./src/core/fast-stock-watch').createFastStockWatch(process.argv[1]);
      const op=process.argv[2],original=fs[op];
      fs[op]=(...args)=>{original(...args);process.kill(process.pid,'SIGKILL');};
      store.set(process.argv[3],false);
    """,str(file),point,full[-1]['code']],cwd=writer,timeout=10)
    assert proc.returncode==-signal.SIGKILL

def prepare(launch):
    def start(root,*args,**kwargs):
        file=root/'data/fast-stock-watch.json'
        file.parent.mkdir(mode=0o700)
        file.touch(mode=0o600)
        file.write_text(json.dumps(dict(schemaVersion=1,items=full),ensure_ascii=False))
        before=file.read_bytes()
        interrupt(file,'fdatasyncSync')
        assert file.read_bytes()==before and file.stat().st_nlink==1
        # Exercise the legacy interruption with its original writer. Keep
        # both old names in place while reopening with the new server.
        with tempfile.TemporaryDirectory() as tmp:
            for rel in ('src/core/fast-stock-watch.js','src/core/bounded-evidence-json.js','src/server/settings-paths.js'):
                dest=Path(tmp)/rel
                dest.parent.mkdir(parents=True,exist_ok=True)
                dest.write_bytes(subprocess.check_output(['git','show',
                    '0c4d18209584cd9d40b8a375fa8b36f080a88438:V6_BO/'+rel],cwd=here))
            interrupt(file,'linkSync',tmp)
        assert file.read_bytes()==before and file.stat().st_nlink==2
        return launch(root,*args,**kwargs)
    return start

def verify(browser,base,password,root):
    edit,view,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    file=root/'data/fast-stock-watch.json'
    endpoint=base+'/api/fast-stock-moves/watch'
    checks=[]
    def compare(rows,phase):
        assert json.loads(file.read_bytes())['items']==rows and file.stat().st_mode&0o077==0
        res=edit.request.get(endpoint,headers=headers)
        assert res.json()==dict(ok=True,limit=20,items=rows)
        expect(watch).to_contain_text(f'{len(rows)} / 20')
        for row in rows:expect(watch).to_contain_text(row['name']+' '+row['code'])
        expect(watch).to_contain_text('不高于 45.17 元 · 接近差值 0 元')
        checks.append(dict(phase=phase,items=len(rows),bytesHash=hashlib.sha256(file.read_bytes()).hexdigest()))
    edit.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    edit.goto(base+'/',wait_until='domcontentloaded')
    expect(edit.locator('#identityName')).to_contain_text('当前会话',timeout=18000)
    edit.get_by_role('button',name='推送记录与偏好',exact=True).first.click()
    watch=edit.locator('#selfSubList')
    compare(full,'cold-start-after-link')
    interrupt(file,'renameSync')
    edit.get_by_role('button',name='重新读取自选',exact=True).click()
    compare(full[:-1],'reread-after-rename')
    expect(watch).not_to_contain_text(full[-1]['code'])
    watch.locator('.list-item').filter(has_text=full[-2]['code']).get_by_role('button',name='删除').click()
    expect(watch).to_contain_text('18 / 20')
    compare(full[:-2],'new-page-write')
    assert not events.read_text()
    return dict(sourceHash=hashlib.sha256(proof).hexdigest(),checks=checks,notifications=0,
                scope='private watch SIGKILL only, no physical power loss')
if __name__=='__main__':main(verify,prepare)
