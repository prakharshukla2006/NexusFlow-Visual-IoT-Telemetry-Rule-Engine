/**
 * NexusFlow Live HTTP + WebSocket End-to-End Integration Test Suite (Week 4)
 * Boots an isolated backend instance on port 4199, connects a real WebSocket client,
 * and verifies real-time telemetry ingestion, Time-Series persistence, RxJS rule alerts,
 * Ping/Pong RTT, and Outbound Webhook/Mock SMS dispatches.
 */

import { spawn } from 'child_process';
import { WebSocket } from 'ws';

const TEST_PORT = 4199;
const HTTP_BASE = `http://127.0.0.1:${TEST_PORT}`;
const WS_ENDPOINT = `ws://127.0.0.1:${TEST_PORT}/ws/telemetry`;

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ [HTTP+WS E2E] PASS: ${message}`);
    passed++;
  } else {
    console.error(`  ✗ [HTTP+WS E2E] FAIL: ${message}`);
    failed++;
  }
}

async function waitForHealth(retries = 20) {
  for (let i = 0; i < retries; i++) {
    try {
      const resp = await fetch(`${HTTP_BASE}/health`);
      if (resp.ok) return await resp.json();
    } catch {
      // Wait 250ms before retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Server failed to become healthy within timeout');
}

async function runE2E() {
  console.log('========================================================================');
  console.log('🔌 NexusFlow Live HTTP + WebSocket E2E Integration Verification');
  console.log('========================================================================');

  const serverProc = spawn('node', ['dist/server.js'], {
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      NEXUS_DISABLE_DISK_JOURNAL: 'true',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let ws;
  try {
    const health = await waitForHealth();
    assert(
      health.status === 'ok' && health.activeRulePipelines >= 1,
      `Test 1: Isolated server booted on :${TEST_PORT} (${health.version}, activePipelines=${health.activeRulePipelines})`
    );

    const receivedEvents = {
      established: null,
      pong: null,
      telemetryFrames: [],
      ruleAlerts: [],
    };

    ws = new WebSocket(WS_ENDPOINT);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('WS open timeout')), 4000);
      ws.on('open', () => {
        clearTimeout(timer);
        resolve();
      });
      ws.on('error', reject);
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.event === 'connection:established') receivedEvents.established = msg.payload;
        if (msg.event === 'server:pong') receivedEvents.pong = msg.payload;
        if (msg.event === 'telemetry:data') receivedEvents.telemetryFrames.push(msg.payload);
        if (msg.event === 'rule:alert') receivedEvents.ruleAlerts.push(msg.payload);
      } catch {
        // Ignore parse failures
      }
    });

    // Wait briefly for connection:established
    await new Promise((r) => setTimeout(r, 300));
    assert(
      Boolean(receivedEvents.established?.clientId) && receivedEvents.established?.streamingRateHz === 1,
      `Test 2: WebSocket handshake received clientId=${receivedEvents.established?.clientId}`
    );

    // Send client:ping and verify server:pong
    ws.send(JSON.stringify({ event: 'telemetry:subscribe', payload: { machineId: 'T-101' }, timestamp: Date.now() }));
    ws.send(JSON.stringify({ event: 'client:ping', payload: { clientTime: Date.now() - 5 }, timestamp: Date.now() }));
    await new Promise((r) => setTimeout(r, 250));
    assert(
      typeof receivedEvents.pong?.latencyMs === 'number' && receivedEvents.pong.latencyMs >= 0,
      `Test 3: WebSocket client:ping -> server:pong RTT measured (${receivedEvents.pong?.latencyMs} ms)`
    );

    // Trigger REST ingestion -> verify WebSocket telemetry:data push & Time-Series query
    const ingestResp = await fetch(`${HTTP_BASE}/api/telemetry/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        machineId: 'T-101',
        temperature: 91.7,
        vibration: 3.1,
        pressure: 126.2,
        rpm: 3250,
        power: 455.0,
      }),
    });
    const ingestJson = await ingestResp.json();
    await new Promise((r) => setTimeout(r, 250));

    const matchedWsFrame = receivedEvents.telemetryFrames.find(
      (f) => f.machineId === 'T-101' && f.temperature === 91.7
    );
    assert(
      ingestResp.status === 201 && Boolean(matchedWsFrame),
      'Test 4: POST /api/telemetry/ingest broadcasted matching 91.7°C frame live over WebSocket'
    );

    const tsResp = await fetch(`${HTTP_BASE}/api/telemetry/timeseries/T-101?limit=5`);
    const tsJson = await tsResp.json();
    const persistedHit = (tsJson.data || []).some((d) => d?.measurements?.temperature === 91.7);
    assert(
      tsResp.ok && tsJson.collection === 'telemetry_readings' && persistedHit,
      'Test 5: Ingested frame persisted in Time-Series collection & queryable via REST'
    );

    // Simulate 5 hot ticks to trigger default SMA(5) RxJS rule -> verify live WebSocket rule:alert & dispatch log
    for (let i = 0; i < 6; i++) {
      await fetch(`${HTTP_BASE}/api/workflows/simulate-tick`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          machineId: 'T-101',
          timestamp: Date.now() + i,
          metrics: { temperature: 92.4, vibration: 3.0 },
        }),
      });
    }
    await new Promise((r) => setTimeout(r, 350));

    assert(
      receivedEvents.ruleAlerts.length > 0,
      `Test 6: Live RxJS pipeline rule excursion pushed ${receivedEvents.ruleAlerts.length} rule:alert event(s) over WebSocket`
    );

    // Trigger Mock SMS test dispatch & inspect /api/alerts/dispatches
    const smsResp = await fetch(`${HTTP_BASE}/api/alerts/test-dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel: 'mock_sms', machineId: 'T-101', actualValue: 92.4 }),
    });
    const smsJson = await smsResp.json();
    const logResp = await fetch(`${HTTP_BASE}/api/alerts/dispatches`);
    const logJson = await logResp.json();

    assert(
      smsResp.status === 201 &&
        String(smsJson.receipt?.payload?.sid || '').startsWith('SM') &&
        logJson.stats?.total >= 1,
      `Test 7: Mock SMS & Webhook receipts tracked cleanly in /api/alerts/dispatches (total=${logJson.stats?.total})`
    );

    const clearResp = await fetch(`${HTTP_BASE}/api/alerts/dispatches`, { method: 'DELETE' });
    const clearJson = await clearResp.json();
    assert(
      clearResp.ok && clearJson.stats?.total === 0,
      'Test 8: DELETE /api/alerts/dispatches clears outbound receipt history cleanly'
    );
  } finally {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.close();
    }
    serverProc.kill();
  }

  console.log('========================================================================');
  console.log(`Results: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

runE2E().catch((err) => {
  console.error('E2E Error:', err);
  process.exit(1);
});
