/**
 * NexusFlow Week 3 Verification Suite: Live Rule Execution, Multi-Branch DAGs & WS Bridge
 *
 * Tests:
 * 1. Multi-branch fork DAG compilation (PRESET_FORK with fast SMA=3 & slow SMA=10 branches)
 * 2. Both branches execute independently on incoming stream frames
 * 3. WorkflowExecutionRegistry real-time alert listener (onAlert) fires on rule triggers
 * 4. Telemetry evaluation counters (branchCount, evaluatedCount, triggeredCount) track accurately
 * 5. Hot-redeployment cleanly unsubscribes previous RxJS subscriptions (zero duplicate alerts)
 */

import {
  compileGraphToPipeline,
  WorkflowExecutionRegistry,
} from '../dist/services/reactiveStreamEngine.js';

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ PASS: ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failed++;
  }
}

console.log('===============================================================');
console.log('⚡ NexusFlow Week 3 Live Rule Execution & Stream Integration Suite');
console.log('===============================================================');

const forkWorkflow = {
  workflowId: 'wf-w3-fork-test',
  name: 'Multi-Branch Dual Anomaly Guard',
  version: '1.0.0',
  nodes: [
    { id: 'src-1', type: 'dataSource', data: { machineId: 'T-101', metric: 'temperature' } },
    { id: 'ma-fast', type: 'movingAverage', data: { windowSize: 3 } },
    { id: 'ma-slow', type: 'movingAverage', data: { windowSize: 5 } },
    { id: 'thresh-fast', type: 'thresholdCheck', data: { operator: '>', limit: 84.0 } },
    { id: 'thresh-slow', type: 'thresholdCheck', data: { operator: '>', limit: 80.0 } },
    { id: 'act-fast', type: 'actionAlert', data: { severity: 'critical', actionType: 'webhook', target: 'https://api.factory.internal/alerts' } },
    { id: 'act-slow', type: 'actionAlert', data: { severity: 'warning', actionType: 'mqtt', target: 'mqtt://broker.local/sensors/t101' } },
  ],
  edges: [
    { id: 'ef-1', source: 'src-1', target: 'ma-fast' },
    { id: 'ef-2', source: 'src-1', target: 'ma-slow' },
    { id: 'ef-3', source: 'ma-fast', target: 'thresh-fast' },
    { id: 'ef-4', source: 'ma-slow', target: 'thresh-slow' },
    { id: 'ef-5', source: 'thresh-fast', target: 'act-fast' },
    { id: 'ef-6', source: 'thresh-slow', target: 'act-slow' },
  ],
};

// Test 1: Multi-Branch Fork Compilation
{
  const alerts = [];
  const res = compileGraphToPipeline(forkWorkflow, (a) => alerts.push(a));
  assert(res.success && res.pipeline?.branchCount === 2, 'Test 1: Multi-branch fork workflow compiles into 2 independent RxJS branches');

  // Feed 5 hot readings: SMA(3) fires at sample 3,4,5; SMA(5) fires at sample 5
  const temps = [85.0, 86.0, 87.0, 88.0, 89.0];
  temps.forEach((t, idx) => {
    res.pipeline.feed({
      machineId: 'T-101',
      timestamp: 1000 + idx * 1000,
      metrics: { temperature: t },
    });
  });

  const critCount = alerts.filter((a) => a.severity === 'critical' && a.actionType === 'webhook').length;
  const warnCount = alerts.filter((a) => a.severity === 'warning' && a.actionType === 'mqtt').length;

  assert(critCount === 3, `Test 2: Fast branch (SMA=3, webhook) dispatched 3 critical alerts (got ${critCount})`);
  assert(warnCount === 1, `Test 3: Slow branch (SMA=5, mqtt) dispatched 1 warning alert (got ${warnCount})`);
  assert(res.pipeline.evaluatedCount === 5 && res.pipeline.triggeredCount === 4, 'Test 4: Pipeline counters accurately tracked 5 evaluations & 4 triggers');

  res.pipeline.unsubscribe();
}

// Test 5-8: WorkflowExecutionRegistry Live Alert Listener & Hot Redeployment
{
  const registry = WorkflowExecutionRegistry.getInstance();
  registry.clear();

  const streamedAlerts = [];
  const unsubListener = registry.onAlert((a) => streamedAlerts.push(a));

  const regRes = registry.registerWorkflow(forkWorkflow);
  assert(regRes.success && regRes.branchCount === 2, 'Test 5: WorkflowExecutionRegistry registered multi-branch pipeline');

  // Feed 5 high values -> should notify real-time onAlert listeners
  [85, 86, 87, 88, 89].forEach((val, idx) => {
    registry.feedTelemetry({
      machineId: 'T-101',
      timestamp: 2000 + idx * 1000,
      metrics: { temperature: val },
    });
  });

  assert(streamedAlerts.length === 4, `Test 6: Live onAlert WebSocket bridge listener received 4 alerts (got ${streamedAlerts.length})`);

  const active = registry.getActiveWorkflows();
  assert(
    active.length === 1 && active[0].evaluatedCount === 5 && active[0].triggeredCount === 4,
    'Test 7: getActiveWorkflows exposes live telemetry evaluation & trigger telemetry'
  );

  // Hot re-deploy modified threshold (raise limit to 95 so old subscription must not double-fire)
  const updatedWf = JSON.parse(JSON.stringify(forkWorkflow));
  updatedWf.nodes = updatedWf.nodes.map((n) =>
    n.type === 'thresholdCheck' ? { ...n, data: { ...n.data, limit: 95.0 } } : n
  );
  registry.registerWorkflow(updatedWf);

  const countBefore = streamedAlerts.length;
  [88, 89, 90, 91, 92].forEach((val, idx) => {
    registry.feedTelemetry({
      machineId: 'T-101',
      timestamp: 9000 + idx * 1000,
      metrics: { temperature: val },
    });
  });

  assert(
    streamedAlerts.length === countBefore,
    'Test 8: Hot re-deployment cleanly unsubscribed previous RxJS observers (0 stale triggers)'
  );

  unsubListener();
  registry.clear();
}

console.log('===============================================================');
console.log(`Results: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
