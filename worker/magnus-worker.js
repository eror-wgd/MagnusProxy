// Magnus Proxy (ماگنوس پروکسی) — Standalone Cloudflare Worker
// Fixed Connection-Loop Edition · Zero Error 1101 · Ready for jasaz.pages.dev
// Support: https://t.me/KhodePICKO

const MAGNUS_CONFIG = {
  brand: 'Magnus Proxy',
  supportUrl: 'https://t.me/KhodePICKO',
  defaultSecret: 'd8a4b2c9e1f034567890abcdef123456',
  fakeTlsDomain: 'cloudflare.com',
  localBridgePort: 1080,
  enableDirectTcp: true,
  enablePortalPage: true,
};

const TG_DC_ENDPOINTS = {
  '1': 'https://pluto.web.telegram.org/apiws',
  '2': 'https://venus.web.telegram.org/apiws',
  '3': 'https://aurora.web.telegram.org/apiws',
  '4': 'https://vesta.web.telegram.org/apiws',
  '5': 'https://flora.web.telegram.org/apiws',
  '1_media': 'https://pluto-1.web.telegram.org/apiws',
  '2_media': 'https://venus-1.web.telegram.org/apiws',
  '3_media': 'https://aurora-1.web.telegram.org/apiws',
  '4_media': 'https://vesta-1.web.telegram.org/apiws',
  '5_media': 'https://flora-1.web.telegram.org/apiws',
  '1_test': 'https://pluto.web.telegram.org/apiws_test',
  '2_test': 'https://venus.web.telegram.org/apiws_test',
  '3_test': 'https://aurora.web.telegram.org/apiws_test',
};

const ALLOWED_CIDR_PREFIXES = [
  '149.154.160.', '149.154.161.', '149.154.162.', '149.154.163.',
  '149.154.164.', '149.154.165.', '149.154.166.', '149.154.167.',
  '149.154.168.', '149.154.169.', '149.154.170.', '149.154.171.',
  '149.154.172.', '149.154.173.', '149.154.174.', '149.154.175.',
  '91.108.4.', '91.108.5.', '91.108.6.', '91.108.7.',
  '91.108.8.', '91.108.9.', '91.108.10.', '91.108.11.',
  '91.108.12.', '91.108.13.', '91.108.14.', '91.108.15.',
  '91.108.16.', '91.108.17.', '91.108.18.', '91.108.19.',
  '91.108.20.', '91.108.21.', '91.108.22.', '91.108.23.',
  '91.108.56.', '91.108.57.', '91.108.58.', '91.108.59.',
  '95.161.64.', '95.161.65.', '95.161.66.', '95.161.67.',
];

function safeCloseSocket(ws, code, reason) {
  try {
    if (!ws) return;
    const validCode =
      typeof code === 'number' &&
      code >= 1000 &&
      code <= 4999 &&
      code !== 1004 &&
      code !== 1005 &&
      code !== 1006 &&
      code !== 1015
        ? code
        : 1000;
    ws.close(validCode, typeof reason === 'string' ? reason.slice(0, 120) : '');
  } catch {
    try {
      ws.close();
    } catch {}
  }
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store',
    },
  });
}

function isOfficialTelegramIp(host) {
  if (!host || typeof host !== 'string') return false;
  const trimmed = host.trim();
  for (let i = 0; i < ALLOWED_CIDR_PREFIXES.length; i++) {
    if (trimmed.startsWith(ALLOWED_CIDR_PREFIXES[i])) return true;
  }
  return false;
}

function isOfficialTelegramHost(host) {
  if (!host || typeof host !== 'string') return false;
  const lower = host.trim().toLowerCase();
  return (
    lower === 'telegram.org' ||
    lower.endsWith('.telegram.org') ||
    lower === 't.me' ||
    lower.endsWith('.t.me') ||
    isOfficialTelegramIp(lower)
  );
}

function resolveTargetDc(url) {
  const path = url.pathname.toLowerCase();
  const dcParam = (url.searchParams.get('dc') || '').toLowerCase();
  if (dcParam && TG_DC_ENDPOINTS[dcParam]) return TG_DC_ENDPOINTS[dcParam];

  const hostParam = (url.searchParams.get('host') || '').toLowerCase();
  if (hostParam && isOfficialTelegramHost(hostParam) && !isOfficialTelegramIp(hostParam)) {
    const subPath = url.searchParams.get('path') || '/apiws';
    return 'https://' + hostParam + subPath;
  }

  if (path.includes('/dc1_media')) return TG_DC_ENDPOINTS['1_media'];
  if (path.includes('/dc2_media')) return TG_DC_ENDPOINTS['2_media'];
  if (path.includes('/dc3_media')) return TG_DC_ENDPOINTS['3_media'];
  if (path.includes('/dc4_media')) return TG_DC_ENDPOINTS['4_media'];
  if (path.includes('/dc5_media')) return TG_DC_ENDPOINTS['5_media'];
  if (path.includes('/dc1')) return TG_DC_ENDPOINTS['1'];
  if (path.includes('/dc2')) return TG_DC_ENDPOINTS['2'];
  if (path.includes('/dc3')) return TG_DC_ENDPOINTS['3'];
  if (path.includes('/dc4')) return TG_DC_ENDPOINTS['4'];
  if (path.includes('/dc5')) return TG_DC_ENDPOINTS['5'];
  if (path.includes('/apiws_test')) return TG_DC_ENDPOINTS['2_test'];
  return TG_DC_ENDPOINTS['2'];
}

async function handleWebSocketRelay(request, url, ctx) {
  const targetUrl = resolveTargetDc(url);
  const requestedProto = request.headers.get('sec-websocket-protocol') || 'binary';

  const upstreamHeaders = new Headers();
  upstreamHeaders.set('Upgrade', 'websocket');
  upstreamHeaders.set('Connection', 'Upgrade');
  upstreamHeaders.set('Origin', 'https://web.telegram.org');
  upstreamHeaders.set('User-Agent', request.headers.get('user-agent') || 'Mozilla/5.0');
  upstreamHeaders.set('Sec-WebSocket-Protocol', requestedProto.includes('binary') ? 'binary' : requestedProto);

  let upstreamResp;
  try {
    upstreamResp = await fetch(targetUrl, { headers: upstreamHeaders });
  } catch (err) {
    return jsonResponse({ ok: false, error: 'Upstream WebSocket connect failed', detail: String(err) }, 502);
  }

  const upstreamWs = upstreamResp.webSocket;
  if (!upstreamWs) {
    return jsonResponse({ ok: false, error: 'Upstream did not return WebSocket', status: upstreamResp.status }, 502);
  }

  const pair = new WebSocketPair();
  const clientWs = pair[0];
  const serverWs = pair[1];

  serverWs.accept();
  upstreamWs.accept();

  let closed = false;
  const closeBoth = (code, reason) => {
    if (closed) return;
    closed = true;
    safeCloseSocket(serverWs, code, reason);
    safeCloseSocket(upstreamWs, code, reason);
  };

  serverWs.addEventListener('message', (event) => {
    if (closed) return;
    try {
      upstreamWs.send(event.data);
    } catch {
      closeBoth(1011, 'Upstream send failed');
    }
  });

  upstreamWs.addEventListener('message', (event) => {
    if (closed) return;
    try {
      serverWs.send(event.data);
    } catch {
      closeBoth(1011, 'Client send failed');
    }
  });

  serverWs.addEventListener('close', (ev) => closeBoth(ev.code, ev.reason));
  upstreamWs.addEventListener('close', (ev) => closeBoth(ev.code, ev.reason));
  serverWs.addEventListener('error', () => closeBoth(1011, 'Client error'));
  upstreamWs.addEventListener('error', () => closeBoth(1011, 'Upstream error'));

  const responseHeaders = new Headers();
  responseHeaders.set('Sec-WebSocket-Protocol', requestedProto.includes('binary') ? 'binary' : requestedProto);

  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(
      new Promise((resolve) => {
        const timer = setInterval(() => {
          if (closed) {
            clearInterval(timer);
            resolve();
          }
        }, 5000);
      })
    );
  }

  return new Response(null, { status: 101, webSocket: clientWs, headers: responseHeaders });
}

async function handleTcpTunnel(request, url, env, ctx) {
  const secret = (env && env.PROXY_SECRET) || MAGNUS_CONFIG.defaultSecret;
  const token = url.searchParams.get('token') || '';
  if (secret && token !== secret) {
    return jsonResponse({ ok: false, error: 'Unauthorized tunnel token' }, 403);
  }

  const host = (url.searchParams.get('host') || '').trim();
  const port = Number(url.searchParams.get('port') || '443');
  if (!isOfficialTelegramHost(host) || ![80, 443, 5222].includes(port)) {
    return jsonResponse({ ok: false, error: 'Target blocked by Telegram allowlist', host, port }, 403);
  }

  let connectFn = null;
  try {
    const socketsMod = await import('cloudflare:sockets');
    connectFn = socketsMod.connect;
  } catch {
    return jsonResponse({ ok: false, error: 'cloudflare:sockets unavailable on current Worker compatibility date' }, 501);
  }

  const pair = new WebSocketPair();
  const clientWs = pair[0];
  const serverWs = pair[1];
  serverWs.accept();

  let tcpSocket = null;
  let writer = null;
  let closed = false;

  const cleanup = (code, reason) => {
    if (closed) return;
    closed = true;
    try { if (writer) writer.releaseLock(); } catch {}
    try { if (tcpSocket) tcpSocket.close(); } catch {}
    safeCloseSocket(serverWs, code, reason);
  };

  try {
    tcpSocket = connectFn({ hostname: host, port });
    writer = tcpSocket.writable.getWriter();
  } catch {
    cleanup(1011, 'TCP connect error');
    return new Response(null, { status: 101, webSocket: clientWs });
  }

  const pumpPromise = (async () => {
    try {
      const reader = tcpSocket.readable.getReader();
      while (!closed) {
        const result = await reader.read();
        if (result.done) break;
        if (result.value && result.value.byteLength > 0) serverWs.send(result.value);
      }
      cleanup(1000, 'TCP EOF');
    } catch {
      cleanup(1011, 'TCP read error');
    }
  })();

  serverWs.addEventListener('message', async (event) => {
    if (closed || !writer) return;
    try {
      const chunk =
        event.data instanceof ArrayBuffer
          ? new Uint8Array(event.data)
          : typeof event.data === 'string'
            ? new TextEncoder().encode(event.data)
            : new Uint8Array(event.data);
      await writer.write(chunk);
    } catch {
      cleanup(1011, 'TCP write error');
    }
  });

  serverWs.addEventListener('close', (ev) => cleanup(ev.code, ev.reason));
  serverWs.addEventListener('error', () => cleanup(1011, 'WS error'));
  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(pumpPromise);

  return new Response(null, { status: 101, webSocket: clientWs });
}

async function runDcDiagnostics() {
  const targets = [
    { id: 'DC1', name: 'Pluto (US-Miami)', url: 'https://pluto.web.telegram.org/' },
    { id: 'DC2', name: 'Venus (NL-Amsterdam)', url: 'https://venus.web.telegram.org/' },
    { id: 'DC3', name: 'Aurora (US-Miami)', url: 'https://aurora.web.telegram.org/' },
    { id: 'DC4', name: 'Vesta (NL-Amsterdam)', url: 'https://vesta.web.telegram.org/' },
    { id: 'DC5', name: 'Flora (SG-Singapore)', url: 'https://flora.web.telegram.org/' },
  ];

  const checks = await Promise.all(
    targets.map(async (t) => {
      const started = Date.now();
      try {
        const res = await fetch(t.url, { method: 'HEAD' });
        return { id: t.id, name: t.name, ok: res.status > 0 && res.status < 500, status: res.status, latencyMs: Date.now() - started };
      } catch (err) {
        return { id: t.id, name: t.name, ok: false, status: 0, latencyMs: Date.now() - started, error: String(err) };
      }
    })
  );

  return { brand: MAGNUS_CONFIG.brand, support: MAGNUS_CONFIG.supportUrl, timestamp: new Date().toISOString(), checks };
}

export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      const upgradeHeader = (request.headers.get('upgrade') || '').toLowerCase();

      if (upgradeHeader === 'websocket') {
        if (url.pathname.startsWith('/tcp')) return await handleTcpTunnel(request, url, env, ctx);
        return await handleWebSocketRelay(request, url, ctx);
      }

      if (url.pathname === '/health') {
        return jsonResponse({ ok: true, brand: MAGNUS_CONFIG.brand, support: MAGNUS_CONFIG.supportUrl });
      }

      if (url.pathname === '/diag') {
        return jsonResponse(await runDcDiagnostics());
      }

      const secret = (env && env.PROXY_SECRET) || MAGNUS_CONFIG.defaultSecret;
      const socksLink = 'tg://socks?server=127.0.0.1&port=' + MAGNUS_CONFIG.localBridgePort;

      if (url.pathname === '/bridge.mjs') {
        const script = [
          "import net from 'node:net';",
          "const HOST = '" + url.host + "', PORT = " + MAGNUS_CONFIG.localBridgePort + ", TOKEN = '" + secret + "';",
          "const parse=(b)=>{const a=b[3];if(a===1&&b.length>=10)return{h:b[4]+'.'+b[5]+'.'+b[6]+'.'+b[7],p:b.readUInt16BE(8)};if(a===3){const l=b[4];return{h:b.subarray(5,5+l).toString(),p:b.readUInt16BE(5+l)};}return null;};",
          "net.createServer((c)=>{let s=0,w=null,q=[];c.on('error',()=>{try{w?.close()}catch{}});c.on('close',()=>{try{w?.close()}catch{}});c.on('data',(d)=>{if(s===0){if(d[0]!==5)return c.destroy();s=1;return c.write(Buffer.from([5,0]));}if(s===1){const t=parse(d);if(!t)return c.destroy();s=2;w=new WebSocket('wss://'+HOST+'/tcp?host='+encodeURIComponent(t.h)+'&port='+t.p+'&token='+encodeURIComponent(TOKEN));w.binaryType='arraybuffer';w.addEventListener('open',()=>{c.write(Buffer.from([5,0,0,1,0,0,0,0,0,0]));q.forEach(x=>w.send(x));q=[];});w.addEventListener('message',e=>{if(!c.destroyed)c.write(Buffer.from(e.data))});w.addEventListener('close',()=>{if(!c.destroyed)c.end()});w.addEventListener('error',()=>{if(!c.destroyed)c.destroy()});return;}if(w&&w.readyState===1)w.send(d);else q.push(d);});}).listen(PORT,'127.0.0.1',()=>console.log('Magnus Bridge active: tg://socks?server=127.0.0.1&port='+PORT));",
        ].join('\n');
        return new Response(script, {
          headers: { 'Content-Type': 'application/javascript; charset=utf-8', 'Content-Disposition': 'attachment; filename="magnus-bridge.mjs"' },
        });
      }

      const html = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Magnus Proxy — ماگنوس پروکسی</title><style>body{margin:0;font-family:system-ui,sans-serif;background:#0b0f17;color:#e2e8f0;padding:24px 16px;line-height:1.7}.wrap{max-width:760px;margin:0 auto}.card{background:#111827;border:1px solid #1e293b;border-radius:12px;padding:20px;margin-bottom:16px}.mono{font-family:monospace;direction:ltr;text-align:left;background:#090d14;border:1px solid #1e293b;border-radius:8px;padding:10px;font-size:13px;word-break:break-all}.btn{display:inline-block;padding:10px 16px;border-radius:8px;background:#0284c7;color:#fff;text-decoration:none;font-weight:600;font-size:13px;margin-top:10px}</style></head><body><div class="wrap"><div class="card"><h1>Magnus Proxy · ماگنوس پروکسی</h1><p>پشتیبانی تلگرام: <a style="color:#38bdf8" href="${MAGNUS_CONFIG.supportUrl}" target="_blank">t.me/KhodePICKO</a></p><div class="mono">${socksLink}</div><a class="btn" href="${socksLink}">اتصال مستقیم تلگرام (پس از اجرای پل محلی)</a> <a class="btn" style="background:#1e293b" href="/bridge.mjs" download="magnus-bridge.mjs">دانلود پل Node.js</a></div></div></body></html>`;

      return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
    } catch (err) {
      return jsonResponse({ ok: false, error: 'Magnus Worker Safe Recovery', detail: String(err) }, 500);
    }
  },
};
