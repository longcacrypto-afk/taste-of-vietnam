// =============================================================================
// WebSocket Live Merchant Dashboard — RFC 6455 (Node.js built-ins only)
// Module M6/M9: Real-time KPI ticks, OCR queue updates, live impressions
// =============================================================================

import { createHash } from 'node:crypto';
import { verifyToken } from './authService.js';

const WS_ALLOWED_ROLES = new Set(['merchant', 'merchant_owner', 'merchant_staff', 'admin', 'super_admin']);

// ── RFC 6455 helpers ──────────────────────────────────────────────────────────
function computeAccept(key) {
  return createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');
}

function encodeTextFrame(text) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81; // FIN + text opcode
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function encodeCloseFrame() {
  const frame = Buffer.alloc(2);
  frame[0] = 0x88; // FIN + close opcode
  frame[1] = 0x00;
  return frame;
}

function decodeClientFrame(buf) {
  try {
    if (buf.length < 2) return null;
    const opcode = buf[0] & 0x0F;
    if (opcode === 0x8) return { type: 'close' };
    if (opcode === 0x9) return { type: 'ping' };
    const isMasked = (buf[1] & 0x80) !== 0;
    let len = buf[1] & 0x7F;
    let offset = 2;
    if (len === 126) { len = buf.readUInt16BE(2); offset = 4; }
    else if (len === 127) { len = Number(buf.readBigUInt64BE(2)); offset = 10; }
    if (!isMasked) return { type: 'text', text: buf.slice(offset, offset + len).toString('utf8') };
    const mask = buf.slice(offset, offset + 4); offset += 4;
    const decoded = Buffer.alloc(len);
    for (let i = 0; i < len; i++) decoded[i] = buf[offset + i] ^ mask[i % 4];
    return { type: 'text', text: decoded.toString('utf8') };
  } catch { return null; }
}

// ── Build KPI Snapshot (strictly from real store counters, zero fabricated numbers) ─
function buildKpiSnapshot(store) {
  const analytics = store?.analyticsEvents || {};
  const campaigns = store?.campaigns || [];
  const totalImpressions = campaigns.reduce((sum, c) => sum + (Number(c.impressions) || 0), 0);
  const totalClicks = campaigns.reduce((sum, c) => sum + (Number(c.clicks) || 0), 0);
  const dirClicks = Number(analytics.direction_click) || 0;
  const orderClicks = Number(analytics.order_click) || 0;
  const ctrPct = totalImpressions > 0 ? Number(((totalClicks / totalImpressions) * 100).toFixed(1)) : 0;

  return {
    type: 'kpi_snapshot',
    data: {
      impressions_7d: totalImpressions,
      direction_clicks_7d: dirClicks,
      order_clicks_7d: orderClicks,
      ctr_pct: ctrPct,
      ocr_pending: (store?.ocrQueue || []).filter(i => i.status === 'pending_review').length,
      ocr_total: (store?.ocrQueue || []).length,
      campaigns_active: campaigns.filter(c => c.status === 'active').length,
      fraud_blocked_total: (store?.fraudLog || []).length,
      analytics,
      connected_at: new Date().toISOString(),
      ws_version: '1.1'
    }
  };
}

function extractWsToken(req, parsedUrl) {
  const qToken = parsedUrl?.searchParams?.get('token');
  if (qToken) return qToken.trim();
  const auth = req.headers?.authorization || '';
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return null;
}

// ── Main Setup ────────────────────────────────────────────────────────────────
export function setupWebSocket(server, store) {
  const clients = new Map(); // socket -> { interval, user_id, role }

  server.on('upgrade', (req, socket, _head) => {
    // Only serve /ws/merchant path
    let parsedUrl = null;
    try { parsedUrl = new URL(req.url, 'http://localhost'); } catch {}
    if (!parsedUrl || parsedUrl.pathname !== '/ws/merchant') {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }

    // Verify JWT token & merchant/admin role
    const token = extractWsToken(req, parsedUrl);
    const claims = token ? verifyToken(token) : null;
    if (!claims || !WS_ALLOWED_ROLES.has(claims.role)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nContent-Type: text/plain\r\n\r\nUnauthorized\r\n');
      socket.destroy();
      return;
    }

    const key = req.headers['sec-websocket-key'];
    if (!key) { socket.destroy(); return; }

    // RFC 6455 handshake
    const accept = computeAccept(key);
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n` +
      '\r\n'
    );

    // Send initial real KPI snapshot
    let prev = buildKpiSnapshot(store).data;
    try { socket.write(encodeTextFrame(JSON.stringify({ type: 'kpi_snapshot', data: prev }))); } catch {}

    // Broadcast real store deltas every 10 seconds (only real increments, never random numbers)
    let sessionImpressions = 0;
    let sessionClicks = 0;
    const interval = setInterval(() => {
      if (socket.destroyed) return;
      const curr = buildKpiSnapshot(store).data;
      const impDelta = Math.max(0, curr.impressions_7d - prev.impressions_7d);
      const clickDelta = Math.max(0, (curr.direction_clicks_7d + curr.order_clicks_7d) - (prev.direction_clicks_7d + prev.order_clicks_7d));
      const ocrResolved = Math.max(0, prev.ocr_pending - curr.ocr_pending);
      const fraudDelta = Math.max(0, curr.fraud_blocked_total - prev.fraud_blocked_total);
      prev = curr;
      sessionImpressions += impDelta;
      sessionClicks += clickDelta;
      const tick = {
        type: 'live_tick',
        data: {
          impression_delta: impDelta,
          click_delta: clickDelta,
          session_impressions: sessionImpressions,
          session_clicks: sessionClicks,
          ocr_pending: curr.ocr_pending,
          ocr_resolved: ocrResolved,
          ad_fraud_blocked: fraudDelta,
          direction_clicks_7d: curr.direction_clicks_7d,
          order_clicks_7d: curr.order_clicks_7d,
          timestamp: new Date().toISOString()
        }
      };
      try { socket.write(encodeTextFrame(JSON.stringify(tick))); } catch {}
    }, 10000);

    clients.set(socket, { interval, user_id: claims.sub, role: claims.role });

    // Incoming message handler
    socket.on('data', (buf) => {
      const frame = decodeClientFrame(buf);
      if (!frame) return;
      if (frame.type === 'close') {
        try { socket.write(encodeCloseFrame()); } catch {}
        socket.destroy();
        return;
      }
      if (frame.type === 'ping') {
        // Respond with pong text frame
        try { socket.write(encodeTextFrame(JSON.stringify({ type: 'pong', ts: Date.now() }))); } catch {}
        return;
      }
      if (frame.type === 'text' && frame.text) {
        try {
          const msg = JSON.parse(frame.text);
          if (msg.type === 'ping') {
            socket.write(encodeTextFrame(JSON.stringify({ type: 'pong', ts: Date.now() })));
          } else if (msg.type === 'request_snapshot') {
            socket.write(encodeTextFrame(JSON.stringify(buildKpiSnapshot(store))));
          }
        } catch {}
      }
    });

    const cleanup = () => {
      const c = clients.get(socket);
      if (c) { clearInterval(c.interval); clients.delete(socket); }
    };
    socket.on('close', cleanup);
    socket.on('error', cleanup);
  });

  return { clients };
}

// ── REST endpoint payload (for testing without WS client) ────────────────────
export function getWsTestPayload(store) {
  return {
    endpoint: 'ws://127.0.0.1:3000/ws/merchant',
    protocol: 'RFC 6455 WebSocket',
    usage: 'Connect via WebSocket to receive live_tick every 5 seconds',
    initial_payload: buildKpiSnapshot(store),
    sample_live_tick: {
      type: 'live_tick',
      data: { impression_delta: 4, click_delta: 1, session_impressions: 42, session_clicks: 7, timestamp: new Date().toISOString() }
    },
    send_commands: [
      '{"type":"ping"} → {"type":"pong","ts":1234567890}',
      '{"type":"request_snapshot"} → kpi_snapshot payload'
    ]
  };
}
