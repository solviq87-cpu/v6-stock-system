#!/usr/bin/env python3
"""Only for a fresh user+network namespace; loopback up, no external interface/route."""
import errno,json,os,pathlib,socket,subprocess,sys
private=pathlib.Path(sys.argv[1]);subprocess.run(['/usr/sbin/ip','link','set','lo','up'],check=True)
links=json.loads(subprocess.check_output(['/usr/sbin/ip','-j','link','show']));routes=json.loads(subprocess.check_output(['/usr/sbin/ip','-j','route','show']))
assert len(links)==1 and links[0]['ifname']=='lo' and not routes
with socket.socket() as probe:
 probe.settimeout(.5);code=probe.connect_ex(('198.51.100.1',9));assert code==errno.ENETUNREACH,code
record={'netns':os.readlink('/proc/self/ns/net'),'interfaces':[x['ifname'] for x in links],'loUp':'UP' in links[0]['flags'],'ipv4Routes':routes,'externalNegativeControl':{'reservedDocumentationAddress':'198.51.100.1','port':9,'errno':code,'expected':'ENETUNREACH'},'loopbackHttpExplicitlyAllowed':True,'noHostNetnsMutation':True}
fd=os.open(private/'namespace.json',os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,'w') as f:json.dump(record,f,indent=2);f.write('\n')
os.execv(sys.argv[2],sys.argv[2:])
