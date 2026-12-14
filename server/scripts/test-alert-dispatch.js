/**
 * NexusFlow Alert Dispatch Integration Suite (Week 4 - T4.01 & T4.02)
 * Verifies Outbound Webhook POST payloads, Mock Twilio SMS delivery receipts,
 * bounded FIFO history (<=100 entries), and aggregate counters.
 */

import { AlertDispatchRegistry } from '../dist/services/alertDispatchService.js';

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
console.log('🔔 NexusFlow Outbound Webhook & Mock SMS Dispatch Test Suite');
console.log('===============================================================');

async function run() {
  const registry = AlertDispatchRegistry.getInstance();
  registry.clear();

  // Test 1: Outbound Webhook Dispatch (Internal Simulated Endpoint)
  const webhookReceipt = await registry.dispatchAlertAction({
    alertId: 'ALT-1001',
    ruleId: 'wf-turb-temp-default',
    ruleName: 'Turbine Bearing High Temp Protection',
    machineId: 'T-101',
    machineName: 'Industrial Gas Turbine 01',
    metric: 'temperature',
    severity: 'critical',
    threshold: 85.0,
    actualValue: 88.6,
    actionType: 'webhook',
    destination: 'https://api.factory.internal/alerts',
  });

  assert(
    webhookReceipt.channel === 'webhook' &&
      webhookReceipt.status === 'delivered' &&
      webhookReceipt.httpStatus === 200 &&
      webhookReceipt.payload.event === 'nexusflow.rule.alert',
    'Test 1: Webhook dispatcher formats standard JSON event payload and delivers HTTP 200 receipt'
  );

  // Test 2: Mock SMS Gateway Dispatch
  const smsReceipt = await registry.dispatchAlertAction({
    alertId: 'ALT-1002',
    ruleId: 'wf-vib-guard',
    ruleName: 'Compressor Bearing Vibration Watch',
    machineId: 'C-204',
    machineName: 'Centrifugal Gas Compressor',
    metric: 'vibration',
    severity: 'warning',
    threshold: 3.5,
    actualValue: 3.82,
    actionType: 'mock_sms',
    destination: '+1 (555) 019-8422',
  });

  assert(
    smsReceipt.channel === 'mock_sms' &&
      smsReceipt.status === 'delivered' &&
      typeof smsReceipt.payload.sid === 'string' &&
      smsReceipt.payload.sid.startsWith('SM') &&
      smsReceipt.payload.to === '+1 (555) 019-8422',
    'Test 2: Mock SMS dispatcher generates Twilio-compatible SID and delivered receipt'
  );

  // Test 3: Dispatch Stats Accuracy
  const stats = registry.getStats();
  assert(
    stats.total === 2 && stats.webhooks === 1 && stats.sms === 1 && stats.other === 0,
    'Test 3: Dispatch statistics count webhooks, SMS, and totals accurately'
  );

  // Test 4: Bounded FIFO History Invariant (<= 100 entries)
  for (let i = 0; i < 110; i++) {
    registry.dispatchMockSms({
      alertId: `ALT-BULK-${i}`,
      ruleId: 'RULE-BULK',
      ruleName: 'Stress Test',
      machineId: 'T-101',
      machineName: 'Turbine 01',
      metric: 'temperature',
      severity: 'info',
      threshold: 80,
      actualValue: 81,
      actionType: 'mock_sms',
      destination: '+1-555-0100',
    });
  }
  assert(
    registry.getHistory().length === 100,
    `Test 4: Dispatch history FIFO ring buffer stays bounded at 100 entries (got ${registry.getHistory().length})`
  );

  registry.clear();
  console.log('===============================================================');
  console.log(`Results: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

run();
