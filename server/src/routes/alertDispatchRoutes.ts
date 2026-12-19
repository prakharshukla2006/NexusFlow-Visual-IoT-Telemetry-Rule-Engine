import { Router, Request, Response } from 'express';
import { AlertDispatchRegistry, DispatchChannel } from '../services/alertDispatchService.js';

const router = Router();
const dispatcher = AlertDispatchRegistry.getInstance();

// GET /api/alerts/dispatches - Retrieve outbound Webhook & Mock SMS delivery log
router.get('/alerts/dispatches', (_req: Request, res: Response) => {
  res.json({
    status: 'success',
    stats: dispatcher.getStats(),
    data: dispatcher.getHistory(),
  });
});

// POST /api/alerts/test-dispatch - Manually dispatch a test Webhook POST or Mock SMS alert
router.post('/alerts/test-dispatch', async (req: Request, res: Response) => {
  const {
    channel = 'webhook',
    machineId = 'T-101',
    machineName = 'Industrial Gas Turbine 01',
    metric = 'temperature',
    severity = 'critical',
    threshold = 85.0,
    actualValue = 87.9,
    destination,
  } = req.body || {};

  const validChannel: DispatchChannel =
    channel === 'mock_sms' ||
    channel === 'sms' ||
    channel === 'webhook' ||
    channel === 'mqtt' ||
    channel === 'browser_push' ||
    channel === 'audio_beacon'
      ? channel
      : 'webhook';

  const receipt = await dispatcher.dispatchAlertAction({
    alertId: `ALT-TEST-${Date.now().toString().slice(-4)}`,
    ruleId: 'RULE-MANUAL-TEST',
    ruleName: `Operator ${validChannel === 'mock_sms' ? 'Mock SMS' : 'Webhook'} Verification`,
    machineId,
    machineName,
    metric,
    severity,
    threshold: Number(threshold),
    actualValue: Number(actualValue),
    actionType: validChannel,
    destination:
      destination ||
      (validChannel === 'mock_sms' || validChannel === 'sms'
        ? '+1 (555) 019-8422 (Factory Ops)'
        : 'https://api.factory.internal/alerts'),
  });

  res.status(201).json({
    status: 'success',
    message: `Dispatched ${receipt.channel} test alert (${receipt.status})`,
    receipt,
    stats: dispatcher.getStats(),
  });
});

// DELETE /api/alerts/dispatches - Clear recorded outbound dispatch receipts
router.delete('/alerts/dispatches', (_req: Request, res: Response) => {
  dispatcher.clear();
  res.json({
    status: 'success',
    message: 'Cleared outbound dispatch receipt history',
    stats: dispatcher.getStats(),
  });
});

export default router;
