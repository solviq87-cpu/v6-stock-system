"""Check frozen recovery files separately from the actual legacy HTTP clients."""
import hashlib,json,tempfile,sys
from pathlib import Path
from urllib.request import urlopen
from urllib.error import HTTPError
from verify_restore61 import instance

def digest(data):
    return hashlib.sha256(data).hexdigest()

with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    with instance(root) as (base,_):
        editor=root/'public/assets/app.js'
        original=editor.read_bytes()
        assert digest(original)=='f7a0d9ce37b9c61200b540a1a1020278189039f22416aac04f42ab8d9d14afd1'
        result={'frozenController':digest(original),'http':{}}
        expected='4fd5d0adc107f7a1da96489f6be3bf96cebebf10083c715e21dd2eb70285bc77'
        for path in ['/assets/app.js','/assets/app.js?v=20261115dc','/legacy/m','/legacy/mobile.html','/m','/mobile.html']:
            with urlopen(base+path) as response:
                data=response.read()
                assert 'no-store' in response.headers['Cache-Control']
            result['http'][path]=digest(data)
            if path.startswith('/assets/'):
                assert digest(data)==expected and b'clearSourceSession()' in data
            elif path.startswith('/legacy/'):
                assert digest(data)=='038a3b1bc4dd0dfb5d26892c8c5ec41a725e73aeb150ff9d5d131ab08a499848'
            else:
                assert data==(root/'public/nova/tianshu.html').read_bytes()
        editor.write_bytes(original[:-1])
        try:
            urlopen(base+'/assets/app.js')
            raise AssertionError('unknown controller served')
        except HTTPError as error:
            assert error.code==503
            result['corruptRejected']=error.code
        finally:
            editor.write_bytes(original)
        assert digest(urlopen(base+'/assets/app.js').read())==expected
        result['restored']=True
with open(sys.argv[1],'x') as output:json.dump(result,output,indent=2)
