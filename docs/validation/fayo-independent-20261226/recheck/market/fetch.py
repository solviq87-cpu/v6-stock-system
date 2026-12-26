"""Low frequency public research files, deterministic receipts, no credentials or encrypted inputs."""
import sys,os,subprocess,hashlib,json,time,datetime as dt,html,urllib.parse as up,ssl
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import HTTPError
def utc():return dt.datetime.now(dt.timezone.utc).isoformat(timespec='milliseconds')
def sha(x):return hashlib.sha256(x).hexdigest()
def fetch(name,url,referer=None,data=None,as_json=False):
    folder=Path('raw');folder.mkdir(exist_ok=True)
    file=folder/name
    meta=folder/(name+'.meta')
    assert file.parent==folder
    assert url.startswith('https://')
    if meta.exists():
        old=json.loads(meta.read_text());assert old['url']==url and old.get('post')==data
        if file.exists():assert sha(file.read_bytes())==old['sha256'];return file.read_bytes()
        return None
    info=dict(name=name,url=url,referer=referer,post=data,startAt=utc())
    hdr={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/121.0.0.0 Safari/537.36'}
    if referer:hdr['Referer']=referer
    if as_json:
        hdr.update({"Content-Type":"application/json","Origin":up.urlsplit(url).scheme+"://"+up.urlsplit(url).netloc})
        info["as_json"]=True
    req=Request(url,headers=hdr,data=(json.dumps(data).encode() if as_json else up.urlencode(data).encode()) if data else None)
    ret=None
    try:
        try:r=urlopen(req,timeout=22)
        except HTTPError as e:r=e
        raw=r.read(12_000_001)
        info.update(status=r.status,headers={k:r.headers[k] for k in ('date','content-type','content-length','last-modified') if k in r.headers},bytes=len(raw),sha256=sha(raw))
        if r.status==200 and len(raw)<=12_000_000:file.write_bytes(raw);ret=raw
        elif len(raw)<1000:print(raw[:100])
    except Exception as e:info.update(error=type(e).__name__,message=str(e)[:160])
    info['knownAt']=utc()
    meta.write_text(json.dumps(info,ensure_ascii=False,indent=2))
    print(name,info.get('status'),info.get('bytes'),info.get('error'),info.get('message'),flush=True)
    return ret
if __name__=='__main__':fetch(*sys.argv[1:])
