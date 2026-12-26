"""SYS17. Restart with the original full-market shape archive and its closing inputs."""
from verify_trend98 import prepare,local_pair,main
from pathlib import Path
import hashlib,json,os,shutil

def seed(launch):
    def start(directory,*args,**kwargs):
        shutil.copy2(os.environ['FAYO_SHAPE_MODEL'],directory/'ztpre.json')
        return launch(directory,*args,**kwargs)
    return prepare(start)

def verify(browser,base,password,root):
    editor,_,_,_,_,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    digest=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
    original=digest(os.environ['FAYO_SHAPE_MODEL'])
    path=root/'ztpre.json'
    assert digest(path)==original
    url=base+'/api/ztpre'
    before=editor.request.get(url,headers=headers).json()
    assert before['ok'] and before['n']==382604
    run=editor.request.post(url,headers=headers,data={'n':20},timeout=180000).json()
    history=run['ingest']
    print(str(history)[:240])
    assert run['ok'] and history['ok'] and history['added']==0 and history['codes']==5566
    after=editor.request.get(url,headers=headers).json()
    codes=[row['code'] for row in after['items']]
    assert after['n']==before['n']==history['total'] and before['rules']==after['rules']
    assert len(set(codes))==20 and codes==[row['code'] for row in run['items']]
    assert not events.read_text() and digest(path)==original
    return dict(before=before['n'],after=after['n'],ingest=history,codes=codes,unchangedSha256=original,
                notifications=0,day=after['basis']['day'],source='ths',mode='historical-restart')

if __name__=='__main__':main(verify,seed)
