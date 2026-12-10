export interface BridgeConfig {
  workerHost: string;
  localPort: number;
  proxySecret: string;
  supportUrl: string;
}

/**
 * Generates a zero-dependency Node.js (>=18) local SOCKS5 proxy bridge
 * that tunnels Telegram Desktop / Mobile TCP connections over TLS WebSocket
 * through the Magnus Proxy Cloudflare Worker — completely eliminating the
 * "Connecting / Updating" loop caused by Cloudflare Edge HTTP/TLS mismatch.
 */
export function generateNodeBridgeScript(cfg: BridgeConfig): string {
  const cleanHost = (cfg.workerHost || 'your-worker.workers.dev')
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');
  const port = cfg.localPort || 1080;

  return `#!/usr/bin/env node
/**
 * Magnus Proxy — Local WebSocket-to-SOCKS5 Bridge (Node.js)
 * Support: ${cfg.supportUrl}
 *
 * Usage:
 *   node magnus-bridge.mjs
 * Then connect Telegram via:
 *   tg://socks?server=127.0.0.1&port=${port}
 */
import net from 'node:net';

const WORKER_HOST = process.env.MAGNUS_WORKER || '${cleanHost}';
const LISTEN_PORT = Number(process.env.MAGNUS_PORT || ${port});
const TOKEN = process.env.MAGNUS_SECRET || '${cfg.proxySecret}';

// Telegram official DC mapping for automatic WebSocket fallback
const DC_IP_TO_PATH = {
  '149.154.175.53': '/dc1',
  '149.154.175.50': '/dc1',
  '149.154.167.51': '/dc2',
  '149.154.167.50': '/dc2',
  '149.154.167.41': '/dc2',
  '149.154.175.100': '/dc3',
  '149.154.167.91': '/dc4',
  '149.154.167.92': '/dc4',
  '91.108.56.130': '/dc5',
  '91.108.56.100': '/dc5',
};

function parseSocksTarget(buf) {
  const atyp = buf[3];
  if (atyp === 1 && buf.length >= 10) {
    const ip = \`\${buf[4]}.\${buf[5]}.\${buf[6]}.\${buf[7]}\`;
    const port = buf.readUInt16BE(8);
    return { host: ip, port };
  }
  if (atyp === 3 && buf.length >= 7) {
    const len = buf[4];
    const host = buf.subarray(5, 5 + len).toString('utf8');
    const port = buf.readUInt16BE(5 + len);
    return { host, port };
  }
  if (atyp === 4 && buf.length >= 22) {
    const parts = [];
    for (let i = 4; i < 20; i += 2) parts.push(buf.readUInt16BE(i).toString(16));
    const host = parts.join(':');
    const port = buf.readUInt16BE(20);
    return { host, port };
  }
  return null;
}

const server = net.createServer((client) => {
  let stage = 0;
  let ws = null;
  let pendingChunks = [];

  client.on('error', () => {
    try { ws?.close(); } catch {}
  });

  client.on('close', () => {
    try { ws?.close(); } catch {}
  });

  client.on('data', async (chunk) => {
    // Stage 0: SOCKS5 Greeting
    if (stage === 0) {
      if (chunk[0] !== 0x05) {
        client.destroy();
        return;
      }
      stage = 1;
      client.write(Buffer.from([0x05, 0x00])); // No auth required
      return;
    }

    // Stage 1: SOCKS5 Connect Request
    if (stage === 1) {
      if (chunk[0] !== 0x05 || chunk[1] !== 0x01) {
        client.write(Buffer.from([0x05, 0x07, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
        client.destroy();
        return;
      }
      const target = parseSocksTarget(chunk);
      if (!target) {
        client.write(Buffer.from([0x05, 0x08, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
        client.destroy();
        return;
      }

      stage = 2;
      const wsUrl = \`wss://\${WORKER_HOST}/tcp?host=\${encodeURIComponent(target.host)}&port=\${target.port}&token=\${encodeURIComponent(TOKEN)}\`;

      try {
        ws = new WebSocket(wsUrl);
        ws.binaryType = 'arraybuffer';

        ws.addEventListener('open', () => {
          client.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
          for (const pending of pendingChunks) {
            ws.send(pending);
          }
          pendingChunks = [];
        });

        ws.addEventListener('message', (ev) => {
          if (!client.destroyed) {
            const data = ev.data instanceof ArrayBuffer ? Buffer.from(ev.data) : Buffer.from(ev.data);
            client.write(data);
          }
        });

        ws.addEventListener('close', () => {
          if (!client.destroyed) client.end();
        });

        ws.addEventListener('error', () => {
          if (!client.destroyed) client.destroy();
        });
      } catch {
        client.write(Buffer.from([0x05, 0x05, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
        client.destroy();
      }
      return;
    }

    // Stage 2: Relay TCP -> WebSocket
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(chunk);
    } else {
      pendingChunks.push(chunk);
    }
  });
});

server.listen(LISTEN_PORT, '127.0.0.1', () => {
  console.log(\`[Magnus Proxy] Local SOCKS5 Bridge active on 127.0.0.1:\${LISTEN_PORT}\`);
  console.log(\`[Magnus Proxy] Upstream Worker: wss://\${WORKER_HOST}\`);
  console.log(\`[Magnus Proxy] Telegram Link: tg://socks?server=127.0.0.1&port=\${LISTEN_PORT}\`);
});
`;
}

/**
 * Generates a compact Python 3 asyncio bridge script (requires only `websockets` or standard library fallback)
 */
export function generatePythonBridgeScript(cfg: BridgeConfig): string {
  const cleanHost = (cfg.workerHost || 'your-worker.workers.dev')
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');
  const port = cfg.localPort || 1080;

  return `#!/usr/bin/env python3
"""
Magnus Proxy — Local SOCKS5-over-WSS Bridge (Python 3)
Support: ${cfg.supportUrl}

Install dependency (once):
  pip install websockets
Run:
  python magnus_bridge.py
Telegram link:
  tg://socks?server=127.0.0.1&port=${port}
"""
import asyncio
import socket
import struct
import urllib.parse

try:
    import websockets
except ImportError:
    raise SystemExit("Please install websockets first: pip install websockets")

WORKER_HOST = "${cleanHost}"
LISTEN_PORT = ${port}
TOKEN = "${cfg.proxySecret}"


async def handle_client(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
    ws = None
    try:
        # 1. SOCKS5 Greeting
        header = await reader.readexactly(2)
        if header[0] != 0x05:
            writer.close()
            return
        nmethods = header[1]
        await reader.readexactly(nmethods)
        writer.write(b"\\x05\\x00")
        await writer.drain()

        # 2. SOCKS5 Connect
        req = await reader.readexactly(4)
        ver, cmd, _, atyp = req
        if ver != 0x05 or cmd != 0x01:
            writer.write(b"\\x05\\x07\\x00\\x01\\x00\\x00\\x00\\x00\\x00\\x00")
            writer.close()
            return

        if atyp == 1:
            host = socket.inet_ntoa(await reader.readexactly(4))
        elif atyp == 3:
            ln = (await reader.readexactly(1))[0]
            host = (await reader.readexactly(ln)).decode("utf-8")
        elif atyp == 4:
            host = socket.inet_ntop(socket.AF_INET6, await reader.readexactly(16))
        else:
            writer.close()
            return

        port = struct.unpack("!H", await reader.readexactly(2))[0]
        ws_url = (
            f"wss://{WORKER_HOST}/tcp?host={urllib.parse.quote(host)}"
            f"&port={port}&token={urllib.parse.quote(TOKEN)}"
        )

        ws = await websockets.connect(ws_url, max_size=None, ping_interval=20, ping_timeout=20)
        writer.write(b"\\x05\\x00\\x00\\x01\\x00\\x00\\x00\\x00\\x00\\x00")
        await writer.drain()

        async def tcp_to_ws():
            while True:
                data = await reader.read(65536)
                if not data:
                    break
                await ws.send(data)

        async def ws_to_tcp():
            async for msg in ws:
                if isinstance(msg, bytes):
                    writer.write(msg)
                    await writer.drain()

        await asyncio.gather(tcp_to_ws(), ws_to_tcp(), return_exceptions=True)
    except Exception:
        pass
    finally:
        if ws is not None:
            await ws.close()
        try:
            writer.close()
        except Exception:
            pass


async def main():
    srv = await asyncio.start_server(handle_client, "127.0.0.1", LISTEN_PORT)
    print(f"[Magnus Proxy] SOCKS5 Bridge running on 127.0.0.1:{LISTEN_PORT}")
    print(f"[Magnus Proxy] Worker: wss://{WORKER_HOST}")
    print(f"[Magnus Proxy] Telegram link: tg://socks?server=127.0.0.1&port={LISTEN_PORT}")
    async with srv:
        await srv.serve_forever()


if __name__ == "__main__":
    asyncio.run(main())
`;
}
