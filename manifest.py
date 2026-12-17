import subprocess as s,hashlib,sys,os
rev=sys.argv[1]
ls=s.check_output(['git','ls-tree','-rz',rev])
p=s.Popen(['git','cat-file','--batch'],stdin=s.PIPE,stdout=s.PIPE)
for line in ls.split(b'\0')[:-1]:
 head,path=line.split(b'\t',1);mode,t,sha=head.split()
 assert t==b'blob'
 p.stdin.write(sha+b'\n');p.stdin.flush()
 h,k,n=p.stdout.readline().split()
 assert h==sha and k==t
 data=p.stdout.read(int(n))
 assert len(data)==int(n) and p.stdout.read(1)==b'\n'
 print(hashlib.sha256(data).hexdigest(),mode.decode(),int(n),os.fsdecode(path),sep='\t')
p.stdin.close();assert p.wait()==0
