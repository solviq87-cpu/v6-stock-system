import hashlib,json,pathlib,socket,sys,threading,zlib
wheel,helper,mode=sys.argv[1:]
sys.path[:0]=[wheel,helper]
import baostock.util.socketutil as sdk
import baostock.common.context as context
import baostock.common.contants as cons
from baostock.data.messageheader import to_message_header
if mode=='guarded':
    from baostock_transport import install_baostock_transport,_bounded_socket_class
    install_baostock_transport(sdk)
results=[]
for kind in ['uncompressed','compressed']:
    body=b'synthetic protocol fixture; not a market quote'
    data=zlib.compress(body) if kind=='compressed' else body
    typ=cons.COMPRESSED_MESSAGE_TYPE_TUPLE[0] if kind=='compressed' else '00'
    packet=to_message_header(typ,len(data)).encode()+data+b'<![CDATA[]]>\n'
    server=socket.socket();server.bind(('127.0.0.1',0));server.listen(1);peer=server.getsockname();errors=[]
    def serve():
        try:
            connection,_=server.accept()
            with connection:
                connection.recv(256)
                for i in range(0,len(packet),5):connection.sendall(packet[i:i+5])
        except BaseException as error:errors.append(type(error).__name__)
        finally:server.close()
    thread=threading.Thread(target=serve,daemon=True);thread.start()
    cls=_bounded_socket_class(socket.socket,peer,1,4096) if mode=='guarded' else socket.socket
    with cls() as client:
        client.connect(peer);context.default_socket=client
        answer=sdk.send_msg('offline-protocol-fixture')
    thread.join(2);assert not thread.is_alive() and not errors
    assert isinstance(answer,str) and 'synthetic protocol fixture' in answer
    results.append({'kind':kind,'sha256':hashlib.sha256(answer.encode()).hexdigest(),'bytes':len(answer.encode())})
print(json.dumps(results))
