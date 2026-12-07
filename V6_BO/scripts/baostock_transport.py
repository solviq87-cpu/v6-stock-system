"""Bound only the existing optional BaoStock SDK transport, before login.

The SDK is not bundled or installed here. Original source permission checks,
parent subprocess deadlines, parsing and research-only flags remain authoritative.
"""
import importlib
import math
import time
import types
import zlib

_TIMEOUT = 5.0
_MAX_MESSAGE = 4 * 1024 * 1024
_MAX_REQUEST = 64 * 1024
_PUBLIC_PEER = ("public-api.baostock.com", 10030)


class _ModuleView:
    def __init__(self, original, **overrides):
        self._original = original
        self._overrides = overrides

    def __getattr__(self, name):
        if name in self._overrides:
            return self._overrides[name]
        return getattr(self._original, name)


def _bounded_socket_class(base, peer, timeout, max_bytes, clock=time.monotonic):
    class BoundedSocket(base):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            self._last_clock = None
            self._deadline = self._now() + timeout
            self._received = 0
            self.settimeout(timeout)

        def _now(self):
            at = clock()
            if isinstance(at, bool) or not isinstance(at, (int, float)) or not math.isfinite(at) or at < 0 or (self._last_clock is not None and at < self._last_clock):
                raise ValueError("BaoStock transport clock is invalid or reversed")
            self._last_clock = at
            return at

        def _peer(self, address):
            if address != peer:
                raise PermissionError("BaoStock research permits only the public peer")
            self.settimeout(timeout)

        def connect(self, address):
            self._peer(address)
            return super().connect(address)

        def connect_ex(self, address):
            self._peer(address)
            return super().connect_ex(address)

        def send(self, data, flags=0):
            if not data or len(data) > _MAX_REQUEST:
                raise ValueError("BaoStock request exceeds transport budget")
            self._deadline = self._now() + timeout
            self._received = 0
            self.settimeout(timeout)
            # SDK send_msg ignores send's return value. Publish a whole request
            # or fail, rather than accepting a partial TCP write as success.
            super().sendall(data, flags)
            return len(data)

        def recv(self, size, flags=0):
            remaining = self._deadline - self._now()
            if remaining <= 0:
                raise TimeoutError("BaoStock response deadline exceeded")
            self.settimeout(min(timeout, remaining))
            data = super().recv(min(size, max_bytes - self._received + 1), flags)
            if not data:
                raise ConnectionError("BaoStock connection closed before a complete response")
            self._received += len(data)
            if self._received > max_bytes:
                raise ValueError("BaoStock response exceeds transport budget")
            return data

    return BoundedSocket


def _bounded_decompress(data, wbits=zlib.MAX_WBITS):
    decoder = zlib.decompressobj(wbits)
    result = decoder.decompress(data, _MAX_MESSAGE + 1)
    if len(result) > _MAX_MESSAGE or decoder.unconsumed_tail or not decoder.eof:
        raise ValueError("BaoStock compressed response is oversized or incomplete")
    return result


def install_baostock_transport(transport=None):
    if transport is None:
        transport = importlib.import_module("baostock.util.socketutil")
    peer = (transport.cons.BAOSTOCK_SERVER_IP, transport.cons.BAOSTOCK_SERVER_PORT)
    if peer != _PUBLIC_PEER:
        raise ValueError("Unreviewed BaoStock public endpoint")
    previous = getattr(transport, "_fayo_transport_guard", None)
    if previous is not None:
        if transport.socket.socket is not previous[0] or transport.zlib.decompress is not _bounded_decompress:
            raise ValueError("BaoStock transport changed after validation")
        return previous[1]
    bounded = _bounded_socket_class(transport.socket.socket, peer, _TIMEOUT, _MAX_MESSAGE)
    receipt = types.MappingProxyType({"scope": "optional-baostock-public-transport",
        "timeoutSeconds": _TIMEOUT, "maxWireBytes": _MAX_MESSAGE,
        "maxInflatedBytes": _MAX_MESSAGE, "quoteCertified": False})
    transport.socket = _ModuleView(transport.socket, socket=bounded)
    transport.zlib = _ModuleView(transport.zlib, decompress=_bounded_decompress)
    transport._fayo_transport_guard = (bounded, receipt)
    return receipt
