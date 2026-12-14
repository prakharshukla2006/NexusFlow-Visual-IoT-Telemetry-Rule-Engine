/**
 * NexusFlow Outbound Webhook & Mock SMS Alert Dispatch Service (Week 4)
 * Handles T4.01 (Outbound HTTP Webhook POST Dispatcher) & T4.02 (Mock SMS Gateway).
 */

export type DispatchChannel = 'webhook' | 'mock_sms' | 'sms' | 'mqtt' | 'browser_push' | 'audio_beacon';

export interface AlertDispatchInput {
  alertId: string;
  ruleId: string;
  ruleName: string;
  machineId: string;
  machineName: string;
  metric: string;
  severity: 'info' | 'warning' | 'critical';
  threshold: number;
  actualValue: number;
  actionType: DispatchChannel;
  destination: string;
}

export interface AlertDispatchReceipt {
  dispatchId: string;
  alertId: string;
  channel: DispatchChannel;
  destination: string;
  deliveryMode: 'live_http' | 'simulated_gateway';
  status: 'delivered' | 'queued' | 'failed';
  httpStatus?: number;
  latencyMs: number;
  summary: string;
  payload: Record<string, unknown>;
  dispatchedAt: string;
}

const MAX_DISPATCH_HISTORY = 100;

function isInternalMockEndpoint(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    return (
      u.hostname.endsWith('.internal') ||
      u.hostname.endsWith('.local') ||
      u.hostname === 'example.com' ||
      u.hostname === 'factory.internal'
    );
  } catch {
    return true;
  }
}

export class AlertDispatchRegistry {
  private static instance: AlertDispatchRegistry;
  private history: AlertDispatchReceipt[] = [];

  private constructor() {}

  static getInstance(): AlertDispatchRegistry {
    if (!AlertDispatchRegistry.instance) {
      AlertDispatchRegistry.instance = new AlertDispatchRegistry();
    }
    return AlertDispatchRegistry.instance;
  }

  private recordReceipt(receipt: AlertDispatchReceipt): void {
    this.history.unshift(receipt);
    if (this.history.length > MAX_DISPATCH_HISTORY) {
      this.history.pop();
    }
  }

  public async dispatchWebhook(input: AlertDispatchInput): Promise<AlertDispatchReceipt> {
    const start = Date.now();
    const dispatchId = `WHK-${start.toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`;
    const destination = input.destination || 'https://api.factory.internal/alerts';

    const webhookBody = {
      event: 'nexusflow.rule.alert',
      version: '1.0',
      dispatchId,
      alertId: input.alertId,
      rule: {
        id: input.ruleId,
        name: input.ruleName,
      },
      machine: {
        id: input.machineId,
        name: input.machineName,
      },
      telemetry: {
        metric: input.metric,
        actualValue: input.actualValue,
        threshold: input.threshold,
        severity: input.severity,
      },
      timestamp: new Date(start).toISOString(),
    };

    let deliveryMode: 'live_http' | 'simulated_gateway' = 'simulated_gateway';
    let status: 'delivered' | 'queued' | 'failed' = 'delivered';
    let httpStatus = 200;

    // Attempt live HTTP POST only for non-internal real endpoints
    if (!isInternalMockEndpoint(destination) && typeof fetch === 'function') {
      deliveryMode = 'live_http';
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 1500);
        const resp = await fetch(destination, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-NexusFlow-Event': 'rule.alert',
            'X-NexusFlow-Dispatch-Id': dispatchId,
          },
          body: JSON.stringify(webhookBody),
          signal: controller.signal,
        });
        clearTimeout(timer);
        httpStatus = resp.status;
        status = resp.ok ? 'delivered' : 'failed';
      } catch {
        httpStatus = 504;
        status = 'queued';
      }
    }

    const latencyMs = Math.max(1, Date.now() - start);
    const receipt: AlertDispatchReceipt = {
      dispatchId,
      alertId: input.alertId,
      channel: 'webhook',
      destination,
      deliveryMode,
      status,
      httpStatus,
      latencyMs,
      summary: `HTTP ${httpStatus} webhook POST (${input.machineId} ${input.metric}=${input.actualValue})`,
      payload: webhookBody,
      dispatchedAt: new Date().toISOString(),
    };

    this.recordReceipt(receipt);
    return receipt;
  }

  public dispatchMockSms(input: AlertDispatchInput): AlertDispatchReceipt {
    const now = Date.now();
    const dispatchId = `SMS-${now.toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`;
    const recipient = input.destination || '+1 (555) 019-8422 (On-Call Ops)';
    const messageBody =
      `[NEXUSFLOW ${input.severity.toUpperCase()}] ${input.machineName} (${input.machineId}) ` +
      `${input.metric} reached ${input.actualValue} (limit ${input.threshold}). Rule: ${input.ruleName}`;

    const twilioMockPayload = {
      sid: `SM${now.toString(16)}${Math.floor(Math.random() * 1000)}`,
      from: '+18006398769',
      to: recipient,
      body: messageBody,
      numSegments: Math.ceil(messageBody.length / 160),
      provider: 'NexusFlow-Mock-Twilio-SMS',
      status: 'delivered',
      timestamp: new Date(now).toISOString(),
    };

    const receipt: AlertDispatchReceipt = {
      dispatchId,
      alertId: input.alertId,
      channel: 'mock_sms',
      destination: recipient,
      deliveryMode: 'simulated_gateway',
      status: 'delivered',
      latencyMs: 3,
      summary: `SMS delivered to ${recipient}: "${messageBody.slice(0, 68)}..."`,
      payload: twilioMockPayload,
      dispatchedAt: new Date(now).toISOString(),
    };

    this.recordReceipt(receipt);
    return receipt;
  }

  public async dispatchAlertAction(input: AlertDispatchInput): Promise<AlertDispatchReceipt> {
    if (input.actionType === 'mock_sms' || input.actionType === 'sms') {
      return this.dispatchMockSms(input);
    }
    if (input.actionType === 'webhook') {
      return this.dispatchWebhook(input);
    }

    const now = Date.now();
    const receipt: AlertDispatchReceipt = {
      dispatchId: `ACT-${now.toString().slice(-6)}`,
      alertId: input.alertId,
      channel: input.actionType,
      destination: input.destination || `${input.actionType}://scada-bus`,
      deliveryMode: 'simulated_gateway',
      status: 'delivered',
      latencyMs: 2,
      summary: `${input.actionType.toUpperCase()} dispatched for ${input.machineId} (${input.metric}=${input.actualValue})`,
      payload: {
        ruleId: input.ruleId,
        machineId: input.machineId,
        metric: input.metric,
        actualValue: input.actualValue,
        threshold: input.threshold,
        severity: input.severity,
      },
      dispatchedAt: new Date(now).toISOString(),
    };

    this.recordReceipt(receipt);
    return receipt;
  }

  public getHistory(): AlertDispatchReceipt[] {
    return [...this.history];
  }

  public getStats(): {
    total: number;
    webhooks: number;
    sms: number;
    other: number;
    avgLatencyMs: number;
  } {
    const total = this.history.length;
    const webhooks = this.history.filter((r) => r.channel === 'webhook').length;
    const sms = this.history.filter((r) => r.channel === 'mock_sms' || r.channel === 'sms').length;
    const other = total - webhooks - sms;
    const avgLatencyMs =
      total > 0
        ? Math.round(this.history.reduce((acc, r) => acc + r.latencyMs, 0) / total)
        : 0;
    return { total, webhooks, sms, other, avgLatencyMs };
  }

  public clear(): void {
    this.history = [];
  }
}
