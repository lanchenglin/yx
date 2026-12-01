"""Exercise the loopback-to-UDS transport and public-output bounds without model access."""
import asyncio
import base64
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import entry


class EntryTest(unittest.IsolatedAsyncioTestCase):
    async def test_bridge_roundtrip_and_local_scope(self):
        # This is only a byte bridge. The relay, not this transport, enforces model policy.
        seen = []
        async def echo(reader, writer):
            seen.append(await reader.readline())
            writer.write(b'data: {"stream":true}\r\n\r\n'); await writer.drain()
            writer.close(); await writer.wait_closed()

        with tempfile.TemporaryDirectory() as tmp:
            socket_file = str(Path(tmp) / 'model.sock')
            async with await asyncio.start_unix_server(echo, socket_file):
                with patch.object(entry, 'SOCKET', socket_file):
                    async with await asyncio.start_server(entry.bridge, '127.0.0.1', 0) as tcp:
                        addr = tcp.sockets[0].getsockname()
                        reader, writer = await asyncio.open_connection(*addr)
                        writer.write(b'POST /v1/chat/completions HTTP/1.1\r\n'); await writer.drain()
                        self.assertEqual(await asyncio.wait_for(reader.read(), 2), b'data: {"stream":true}\r\n\r\n')
                        writer.close(); await writer.wait_closed()
            self.assertEqual(seen, [b'POST /v1/chat/completions HTTP/1.1\r\n'])

    def test_container_does_not_emit_empty_or_oversized_artifacts(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / 'blob'; p.touch()
            with self.assertRaises(ValueError): entry.encode_zip(p)
            p.write_bytes(b'fixture'); self.assertEqual(base64.b64decode(entry.encode_zip(p)), b'fixture')
            with p.open('ab') as f: f.truncate(4 * 1024 * 1024 + 1)
            with self.assertRaises(ValueError): entry.encode_zip(p)


if __name__ == '__main__':
    unittest.main()
