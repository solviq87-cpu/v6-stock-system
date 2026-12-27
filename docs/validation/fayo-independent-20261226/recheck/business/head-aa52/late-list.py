"""Normal revocation check with two delayed, unmodified responses from the temporary loopback fixture. No login module changes."""
from pathlib import Path
import tempfile,subprocess,sys
D=Path(__file__).resolve().parent
src=(D.parent/'continuity/owner-bound.cjs').read_text()
def replace(old,new):
 global src
 assert src.count(old)==1
 src=src.replace(old,new)
replace("?.[1]||null});", """?.[1]||null;
    (s.errors??=[]).push({phase:e.phase,kind:err.name,line:s.errorLine,
    lines:[...String(err.stack||'').matchAll(/tianshu[.]html[^:]*:(\\d+)/g)].map(x=>x[1]).slice(0,6)})});""")
replace("  const p=m.p;","""  const p=m.p;
  e.scope+=' This repeat also delays one unmodified native list response after revocation until the usual secondary session refresh.';
  await p.route('**/api/lock/devices',async route=>{
   const reply=await route.fetch();e.listStatus=reply.status();
   await hold;
   try{await route.fulfill({response:reply});e.listReleased=true}catch{e.listReleased=false}
  },{times:1});""")
replace("release();await p.waitForTimeout(250);","e.phase='release-held';release();await p.waitForTimeout(700);")
if '--check-login' in sys.argv:
 replace("e.phase='cold-reload';","""e.phase='settle-observation';
  const at=Date.now();
  await p.locator('input[name=password]').waitFor({timeout:20000}).catch(()=>{});
  e.followup={ms:Date.now()-at,visible:await p.locator('input[name=password]').isVisible(),
    absent:await p.evaluate(async()=>!(await import('/nova/client.js')).getSession()),
    privateNodes:await p.locator('#paperChoice,#holdingRows,#deviceList,#sessionFacts,#riskAlerts').count()};
  e.phase='cold-reload';""")
with tempfile.TemporaryDirectory()as t:
 script=Path(t)/'owner-bound.cjs';script.write_text(src)
 raise SystemExit(subprocess.run(['node',script]).returncode)
