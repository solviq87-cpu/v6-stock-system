import contextlib, io, json, pathlib, socket, sys, threading
wheel, helper, mode = sys.argv[1:]
sys.path.insert(0, wheel)
sys.path.insert(0, helper)
import baostock.util.socketutil as sdk
import baostock.common.context as context
server=socket.socket();server.bind(('127.0.0.1',0));server.listen(1);peer=server.getsockname()
def serve():
    connection, _=server.accept()
    with connection:
        connection.recv(256)
    server.close()
threading.Thread(target=serve,daemon=True).start()
if mode=='guarded':
    from baostock_transport import _bounded_socket_class
    cls=_bounded_socket_class(socket.socket,peer,1,4096)
else:
    cls=socket.socket
client=cls();client.connect(peer);context.default_socket=client
print('OFFLINE_SDK_READY',file=sys.stderr,flush=True)
with contextlib.redirect_stdout(io.StringIO()):
    result=sdk.send_msg('offline-protocol-fixture')
client.close()
assert result is None
print(json.dumps({'mode':mode,'returnedUnavailable':True,'quotePublished':False}))
