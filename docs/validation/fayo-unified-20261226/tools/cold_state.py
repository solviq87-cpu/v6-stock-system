# The historical quote assets in verify_pages85.prepare are unavailable.
# Run the same four UI assertions on a clean installation, with no outbound connections.
import sys,subprocess,runpy
from pathlib import Path
sys.path.insert(0,str(Path('scripts').resolve()))
cases=runpy.run_path('scripts/verify-state-entry.py')
original=subprocess.Popen
def local(*args,**kw):
 if args and args[0]==['node','server.js']:
  block=kw['cwd']/'offline.cjs'
  block.write_text("require('node:net').Socket.prototype.connect=function(){throw Error('Offline')}")
  kw['env']['NODE_OPTIONS']='--require='+str(block)
 return original(*args,**kw)
subprocess.Popen=local
cases['main'](cases['verify'])
