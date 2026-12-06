"""Offline transport contracts. Loopback bytes are synthetic, never market data."""
import pathlib
import socket
import sys
import threading
import types
import unittest
import zlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "scripts"))
import baostock_transport as guard


class FakeSocket:
    def __init__(self, *args, **kwargs):
        self.writes = []
        self.connected = []
        self.reads = 0
        self.parts = [b"unchanged bytes"]

    def settimeout(self, value):
        self.timeout = value

    def connect(self, address):
        self.connected.append(address)

    def connect_ex(self, address):
        self.connected.append(address)
        return 0

    def sendall(self, data, flags=0):
        self.writes.append(bytes(data))

    def recv(self, size, flags=0):
        self.reads += 1
        return self.parts.pop(0)[:size]


def transport():
    return types.SimpleNamespace(socket=types.SimpleNamespace(socket=FakeSocket), zlib=zlib,
        cons=types.SimpleNamespace(BAOSTOCK_SERVER_IP="public-api.baostock.com", BAOSTOCK_SERVER_PORT=10030))


class Boundaries(unittest.TestCase):
    def test_scope_and_idempotence(self):
        raw_socket, raw_inflate = socket.socket, zlib.decompress
        sdk = transport()
        receipt = guard.install_baostock_transport(sdk)
        self.assertIs(guard.install_baostock_transport(sdk), receipt)
        self.assertIs(socket.socket, raw_socket)
        self.assertIs(zlib.decompress, raw_inflate)
        with self.assertRaises(TypeError):
            receipt["timeoutSeconds"] = 100
        sdk.socket = types.SimpleNamespace(socket=FakeSocket)
        with self.assertRaises(ValueError):
            guard.install_baostock_transport(sdk)

    def test_public_only_peer(self):
        sdk = transport()
        guard.install_baostock_transport(sdk)
        client = sdk.socket.socket()
        for address in [("vip-api.baostock.com", 10030), ("public-api.baostock.com", 80), ("127.0.0.1", 10030)]:
            with self.assertRaises(PermissionError):
                client.connect(address)
            with self.assertRaises(PermissionError):
                client.connect_ex(address)
        self.assertEqual(client.connected, [])
        client.connect(("public-api.baostock.com", 10030))
        self.assertEqual(client.connected, [("public-api.baostock.com", 10030)])
        sdk = transport()
        sdk.cons.BAOSTOCK_SERVER_IP = "unreviewed.example"
        with self.assertRaises(ValueError):
            guard.install_baostock_transport(sdk)

    def test_complete_write_and_read_budget(self):
        now = [1.0]
        cls = guard._bounded_socket_class(FakeSocket, ("public", 1), 5, 8, lambda: now[0])
        client = cls()
        self.assertEqual(client.send(b"request"), 7)
        self.assertEqual(client.writes, [b"request"])
        with self.assertRaises(ValueError):
            client.send(b"x" * (64 * 1024 + 1))
        self.assertEqual(len(client.writes), 1)
        client.parts = [b"12345678", b"9"]
        self.assertEqual(client.recv(8), b"12345678")
        with self.assertRaises(ValueError):
            client.recv(8)

    def test_deadline_and_clock(self):
        for bad in [True, float("nan"), float("inf"), -1]:
            cls = guard._bounded_socket_class(FakeSocket, ("public", 1), 5, 1024, lambda: bad)
            with self.assertRaises(ValueError):
                cls()
        now = [1.0]
        cls = guard._bounded_socket_class(FakeSocket, ("public", 1), 5, 1024, lambda: now[0])
        client = cls()
        client.send(b"request")
        now[0] = 7
        with self.assertRaises(TimeoutError):
            client.recv(8)
        self.assertEqual(client.reads, 0)
        now[0] = 6
        with self.assertRaises(ValueError):
            client.send(b"another request")
        self.assertEqual(len(client.writes), 1)

    def test_eof_is_not_empty_market_data(self):
        # The real OS closes the loopback stream after sending its fixture bytes.
        server = socket.socket()
        server.bind(("127.0.0.1", 0))
        server.listen(1)
        peer = server.getsockname()
        errors = []
        def serve():
            try:
                connection, _ = server.accept()
                with connection:
                    self.assertEqual(connection.recv(64), b"request")
                    connection.sendall(b"unchanged protocol fixture")
            except BaseException as error:
                errors.append(error)
        thread = threading.Thread(target=serve, daemon=True)
        thread.start()
        cls = guard._bounded_socket_class(socket.socket, peer, 2, 1024)
        try:
            with cls() as client:
                client.connect(peer)
                client.send(b"request")
                data = b""
                with self.assertRaises(ConnectionError):
                    while True:
                        data += client.recv(7)
                self.assertEqual(data, b"unchanged protocol fixture")
        finally:
            server.close()
            thread.join(3)
        self.assertFalse(thread.is_alive())
        self.assertEqual(errors, [])

    def test_compressed_response_is_bounded_and_preserves_bytes(self):
        raw = b"unchanged protocol bytes" * 10
        self.assertEqual(guard._bounded_decompress(zlib.compress(raw)), raw)
        self.assertEqual(guard._bounded_decompress(zlib.compress(raw) + b"framing"), raw)
        with self.assertRaises(ValueError):
            guard._bounded_decompress(zlib.compress(b"x" * (4 * 1024 * 1024 + 1)))
        with self.assertRaises(ValueError):
            guard._bounded_decompress(zlib.compress(raw)[:-2])


if __name__ == "__main__":
    unittest.main()
