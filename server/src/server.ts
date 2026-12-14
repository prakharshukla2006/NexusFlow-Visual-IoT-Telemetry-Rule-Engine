import express from 'express';
import http from 'http';
import cors from 'cors';
import { NexusWebSocketServer } from './websocket/wsServer.js';
import telemetryRoutes from './routes/telemetryRoutes.js';
import workflowRoutes from './routes/workflowRoutes.js';
import alertDispatchRoutes from './routes/alertDispatchRoutes.js';
import {
  startTelemetryBroadcaster,
  INITIAL_FLEET_MACHINES,
} from './services/telemetrySimulator.js';
import { WorkflowExecutionRegistry } from './services/reactiveStreamEngine.js';
import { AlertDispatchRegistry } from './services/alertDispatchService.js';

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

// Mount API routes
app.use('/api', telemetryRoutes);
app.use('/api', workflowRoutes);
app.use('/api', alertDispatchRoutes);

// Basic health check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'nexusflow-telemetry-engine',
    version: '1.4.0-w4',
    connectedWsClients: wsServer.getConnectedClientCount(),
    activeRulePipelines: WorkflowExecutionRegistry.getInstance().getActiveWorkflows().length,
    dispatchedActions: AlertDispatchRegistry.getInstance().getStats().total,
    timestamp: new Date().toISOString(),
  });
});

const server = http.createServer(app);
export const wsServer = new NexusWebSocketServer(server);

// Week 3: Bridge live RxJS WorkflowExecutionRegistry alerts -> WebSocket Hub (with per-rule cooldown)
const alertCooldownMap = new Map<string, number>();
const ALERT_COOLDOWN_MS = 6000;

WorkflowExecutionRegistry.getInstance().onAlert((dispatched) => {
  const dedupKey = `${dispatched.workflowId}:${dispatched.machineId}:${dispatched.metric}:${dispatched.severity}`;
  const now = Date.now();
  const lastSent = alertCooldownMap.get(dedupKey) || 0;
  if (now - lastSent < ALERT_COOLDOWN_MS) {
    return;
  }
  alertCooldownMap.set(dedupKey, now);

  const machine = INITIAL_FLEET_MACHINES.find((m) => m.id === dispatched.machineId);
  const severity =
    dispatched.severity === 'critical' || dispatched.severity === 'warning' || dispatched.severity === 'info'
      ? dispatched.severity
      : 'warning';

  const mappedActionType =
    dispatched.actionType === 'mock_sms' ||
    dispatched.actionType === 'webhook' ||
    dispatched.actionType === 'browser_push' ||
    dispatched.actionType === 'mqtt' ||
    dispatched.actionType === 'sms' ||
    dispatched.actionType === 'audio_beacon'
      ? dispatched.actionType
      : 'webhook';

  const actionStatus =
    mappedActionType === 'mock_sms' || mappedActionType === 'sms'
      ? 'mock_sms_sent'
      : mappedActionType === 'webhook'
      ? 'webhook_delivered'
      : 'dispatched';

  const alertId = `ALT-RX-${now.toString().slice(-5)}`;
  const destination = dispatched.target || 'https://api.factory.internal/alerts';

  // Execute outbound Webhook / Mock SMS integration asynchronously
  void AlertDispatchRegistry.getInstance().dispatchAlertAction({
    alertId,
    ruleId: dispatched.workflowId,
    ruleName: dispatched.workflowName,
    machineId: dispatched.machineId,
    machineName: machine?.name || dispatched.machineId,
    metric: dispatched.metric,
    severity,
    threshold: dispatched.thresholdLimit,
    actualValue: dispatched.triggerValue,
    actionType: mappedActionType,
    destination,
  });

  wsServer.broadcastAlert({
    id: alertId,
    ruleId: dispatched.workflowId,
    ruleName: dispatched.workflowName,
    machineId: dispatched.machineId,
    machineName: machine?.name || dispatched.machineId,
    metric: dispatched.metric,
    severity,
    threshold: dispatched.thresholdLimit,
    actualValue: dispatched.triggerValue,
    timestamp: new Date(now).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }),
    actionType: mappedActionType,
    actionStatus,
    actionDestination: destination,
  });
});

// Start background telemetry simulation producer
startTelemetryBroadcaster();

server.listen(PORT, () => {
  console.log(`=======================================================`);
  console.log(`⚡ NexusFlow Telemetry & WebSocket Engine Active`);
  console.log(`📡 HTTP Ingestion Gateway:  http://localhost:${PORT}`);
  console.log(`🔌 WebSocket Stream Hub:   ws://localhost:${PORT}/ws/telemetry`);
  console.log(`📊 Static History API:      http://localhost:${PORT}/api/telemetry/history/:machineId`);
  console.log(`=======================================================`);
});

export { app, server };
