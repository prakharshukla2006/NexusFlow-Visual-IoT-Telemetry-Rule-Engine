import React, { useState, useEffect, useCallback } from 'react';
import {
  BellRing,
  AlertTriangle,
  CheckCircle2,
  Volume2,
  VolumeX,
  Sliders,
  ShieldAlert,
  Flame,
  Activity,
  Radio,
  ExternalLink,
  Send,
  MessageSquare,
  Download,
  Trash2,
} from 'lucide-react';
import { RuleAlertEvent, SensorThresholds, MetricType } from '../../types/telemetry';
import { audioAlert } from '../../utils/audioAlert';
import { API_BASE_URL } from '../../config/apiConfig';

interface DispatchReceipt {
  dispatchId: string;
  alertId: string;
  channel: string;
  destination: string;
  deliveryMode: 'live_http' | 'simulated_gateway';
  status: 'delivered' | 'queued' | 'failed';
  httpStatus?: number;
  latencyMs: number;
  summary: string;
  dispatchedAt: string;
}

interface AlertRulesManagerProps {
  alerts: RuleAlertEvent[];
  onAcknowledgeAlert: (id: string) => void;
  onAcknowledgeAll?: () => void;
  thresholdOverrides: Record<string, SensorThresholds>;
  onOpenThresholdModal: () => void;
  audioEnabled?: boolean;
  onToggleAudio?: () => void;
}

export const AlertRulesManager: React.FC<AlertRulesManagerProps> = ({
  alerts,
  onAcknowledgeAlert,
  onAcknowledgeAll,
  thresholdOverrides,
  onOpenThresholdModal,
  audioEnabled = true,
  onToggleAudio,
}) => {
  const [filterSeverity, setFilterSeverity] = useState<'all' | 'critical' | 'warning'>('all');
  const [audioTesting, setAudioTesting] = useState(false);
  const [dispatches, setDispatches] = useState<DispatchReceipt[]>([]);
  const [dispatchStats, setDispatchStats] = useState({ total: 0, webhooks: 0, sms: 0 });
  const [dispatchFeedback, setDispatchFeedback] = useState<string | null>(null);
  const [customWebhookUrl, setCustomWebhookUrl] = useState<string>('https://api.factory.internal/alerts');
  const [customSmsTarget, setCustomSmsTarget] = useState<string>('+1 (555) 019-8422 (Factory Ops)');

  const loadDispatches = useCallback(async () => {
    try {
      const resp = await fetch(`${API_BASE_URL}/api/alerts/dispatches`);
      if (!resp.ok) return;
      const json = await resp.json();
      if (Array.isArray(json.data)) setDispatches(json.data.slice(0, 8));
      if (json.stats) setDispatchStats(json.stats);
    } catch {
      // Standalone mode keeps local test receipts
    }
  }, []);

  useEffect(() => {
    loadDispatches();
    const timer = setInterval(loadDispatches, 4000);
    return () => clearInterval(timer);
  }, [loadDispatches]);

  const handleTestDispatch = async (channel: 'webhook' | 'mock_sms') => {
    const targetDestination =
      channel === 'webhook'
        ? customWebhookUrl.trim() || 'https://api.factory.internal/alerts'
        : customSmsTarget.trim() || '+1 (555) 019-8422 (Factory Ops)';

    setDispatchFeedback(`Dispatching ${channel === 'webhook' ? 'HTTP Webhook POST' : 'Mock SMS'} test...`);
    try {
      const resp = await fetch(`${API_BASE_URL}/api/alerts/test-dispatch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel,
          machineId: 'T-101',
          metric: 'temperature',
          threshold: 85.0,
          actualValue: 88.4,
          destination: targetDestination,
        }),
      });
      if (resp.ok) {
        const json = await resp.json();
        setDispatchFeedback(`✓ ${json.message} (${json.receipt.dispatchId})`);
        loadDispatches();
        return;
      }
    } catch {
      // Offline preview fallback
    }

    const fallbackReceipt: DispatchReceipt = {
      dispatchId: `${channel === 'webhook' ? 'WHK' : 'SMS'}-${Date.now().toString().slice(-5)}`,
      alertId: 'ALT-LOCAL',
      channel,
      destination: targetDestination,
      deliveryMode: 'simulated_gateway',
      status: 'delivered',
      httpStatus: channel === 'webhook' ? 200 : undefined,
      latencyMs: 2,
      summary:
        channel === 'webhook'
          ? `Simulated HTTP 200 POST to ${targetDestination} (T-101 temperature=88.4)`
          : `Simulated Twilio SMS sent to ${targetDestination}`,
      dispatchedAt: new Date().toISOString(),
    };
    setDispatches((prev) => [fallbackReceipt, ...prev.slice(0, 7)]);
    setDispatchStats((prev) => ({
      total: prev.total + 1,
      webhooks: prev.webhooks + (channel === 'webhook' ? 1 : 0),
      sms: prev.sms + (channel === 'mock_sms' ? 1 : 0),
    }));
    setDispatchFeedback(`✓ Simulated ${channel} test logged locally (${fallbackReceipt.dispatchId})`);
  };

  const handleClearDispatches = async () => {
    try {
      await fetch(`${API_BASE_URL}/api/alerts/dispatches`, { method: 'DELETE' });
    } catch {
      // Standalone cleanup
    }
    setDispatches([]);
    setDispatchStats({ total: 0, webhooks: 0, sms: 0 });
    setDispatchFeedback('Cleared outbound dispatch receipt log');
  };

  const handleExportDispatchesCsv = () => {
    if (dispatches.length === 0) return;
    const headers = ['DispatchID', 'AlertID', 'Channel', 'Destination', 'Status', 'HTTPStatus', 'LatencyMs', 'Summary', 'DispatchedAt'];
    const rows = dispatches.map((d) => [
      `"${d.dispatchId}"`,
      `"${d.alertId}"`,
      `"${d.channel}"`,
      `"${d.destination.replace(/"/g, '""')}"`,
      `"${d.status}"`,
      d.httpStatus ?? '',
      d.latencyMs,
      `"${d.summary.replace(/"/g, '""')}"`,
      `"${d.dispatchedAt}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexusflow-dispatch-receipts-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredAlerts = alerts.filter((a) => {
    if (filterSeverity === 'all') return true;
    return a.severity === filterSeverity;
  });

  const criticalCount = alerts.filter((a) => a.severity === 'critical' && !a.acknowledged).length;
  const warningCount = alerts.filter((a) => a.severity === 'warning' && !a.acknowledged).length;
  const ackCount = alerts.filter((a) => a.acknowledged).length;

  const handleTestAudio = async () => {
    setAudioTesting(true);
    await audioAlert.testAlarm();
    if (!audioEnabled && onToggleAudio) {
      onToggleAudio();
    }
    setTimeout(() => setAudioTesting(false), 900);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-industrial-900 border border-industrial-800 rounded-xl p-5 shadow-lg">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-lg bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400">
            <BellRing className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-base font-semibold text-white">Alert Rules & Action Center</h2>
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30">
                SCADA Safety Guard
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Manage reactive rule thresholds, audio alarm beacons, and real-time plant alert feeds
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          {onToggleAudio && (
            <button
              onClick={onToggleAudio}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                audioEnabled
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                  : 'bg-rose-500/15 text-rose-300 border-rose-500/30 hover:bg-rose-500/25'
              }`}
              title="Toggle alarm audio beacon"
            >
              {audioEnabled ? (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Alarm Audio: ON</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                  <span>Alarm Audio: MUTED</span>
                </>
              )}
            </button>
          )}

          <button
            onClick={handleTestAudio}
            disabled={audioTesting}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition border ${
              audioTesting
                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400 shadow-md shadow-cyan-900/50 animate-pulse'
                : 'bg-industrial-800 hover:bg-industrial-750 text-slate-200 border-industrial-700'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
            <span>{audioTesting ? 'Playing 880Hz Siren...' : 'Test Web Audio Alarm'}</span>
          </button>
          <button
            onClick={onOpenThresholdModal}
            className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-cyan-600 hover:bg-cyan-500 text-white transition shadow-sm shadow-cyan-900"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Configure Thresholds</span>
          </button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-industrial-900 border border-industrial-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Ingested Alerts</span>
            <Activity className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-white">{alerts.length}</div>
          <div className="text-[10px] text-slate-500 mt-1">Live WebSocket feed + local rules</div>
        </div>

        <div className="bg-industrial-900 border border-rose-950/60 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-rose-400">
            <span>Active Critical</span>
            <Flame className="w-4 h-4 text-rose-400" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-rose-300">{criticalCount}</div>
          <div className="text-[10px] text-rose-400/70 mt-1">Siren & webhook dispatch armed</div>
        </div>

        <div className="bg-industrial-900 border border-amber-950/60 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-amber-400">
            <span>Active Warnings</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-amber-300">{warningCount}</div>
          <div className="text-[10px] text-amber-400/70 mt-1">Approaching tolerance boundary</div>
        </div>

        <div className="bg-industrial-900 border border-emerald-950/60 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-emerald-400">
            <span>Acknowledged</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-emerald-300">{ackCount}</div>
          <div className="text-[10px] text-emerald-400/70 mt-1">Operator reviewed</div>
        </div>
      </div>

      {/* Main Alerts Table & Filters */}
      <div className="bg-industrial-900 border border-industrial-800 rounded-xl p-5 shadow-lg space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-industrial-800">
          <div className="flex items-center space-x-2">
            <ShieldAlert className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">Live Dispatched Alerts Stream</h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onAcknowledgeAll && (criticalCount + warningCount > 0 || alerts.some((a) => !a.acknowledged)) && (
              <button
                onClick={onAcknowledgeAll}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 transition"
                title="Mark all active alerts as acknowledged"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Acknowledge All</span>
              </button>
            )}
            <div className="flex items-center bg-industrial-950 border border-industrial-800 rounded-lg p-1 text-xs">
            <button
              onClick={() => setFilterSeverity('all')}
              className={`px-2.5 py-1 rounded transition ${
                filterSeverity === 'all' ? 'bg-industrial-800 text-white font-medium' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              All ({alerts.length})
            </button>
            <button
              onClick={() => setFilterSeverity('critical')}
              className={`px-2.5 py-1 rounded transition ${
                filterSeverity === 'critical' ? 'bg-rose-950 text-rose-300 font-medium' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Critical ({criticalCount})
            </button>
            <button
              onClick={() => setFilterSeverity('warning')}
              className={`px-2.5 py-1 rounded transition ${
                filterSeverity === 'warning' ? 'bg-amber-950 text-amber-300 font-medium' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Warning ({warningCount})
            </button>
            </div>
          </div>
        </div>

        {filteredAlerts.length === 0 ? (
          <div className="text-center py-12 text-slate-500 text-xs">
            No active alerts matching filter. All systems operating within normal ISO tolerance bands.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-industrial-950/60 text-slate-400 font-mono text-[11px] uppercase tracking-wider border-b border-industrial-800">
                <tr>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Rule Name</th>
                  <th className="py-2.5 px-3">Machine</th>
                  <th className="py-2.5 px-3">Reading</th>
                  <th className="py-2.5 px-3">Threshold Limit</th>
                  <th className="py-2.5 px-3">Time</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-industrial-800/60 text-slate-300">
                {filteredAlerts.map((alert) => (
                  <tr key={alert.id} className="hover:bg-industrial-850/40 transition">
                    <td className="py-3 px-3">
                      <span
                        className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-mono uppercase font-semibold ${
                          alert.severity === 'critical'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        }`}
                      >
                        <span>{alert.severity}</span>
                      </span>
                    </td>
                    <td className="py-3 px-3 font-medium text-white">{alert.ruleName}</td>
                    <td className="py-3 px-3 font-mono text-cyan-300">{alert.machineId}</td>
                    <td className="py-3 px-3 font-mono font-semibold text-rose-400">
                      {alert.actualValue.toFixed(1)}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-400">
                      &gt; {alert.threshold.toFixed(1)}
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-400">
                      {alert.timestamp}
                    </td>
                    <td className="py-3 px-3 text-right">
                      {alert.acknowledged ? (
                        <span className="text-[11px] font-mono text-emerald-400 inline-flex items-center space-x-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Acknowledged</span>
                        </span>
                      ) : (
                        <button
                          onClick={() => onAcknowledgeAlert(alert.id)}
                          className="px-2.5 py-1 rounded text-[11px] font-medium bg-industrial-800 hover:bg-industrial-700 text-slate-200 border border-industrial-700 transition"
                        >
                          Acknowledge
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Outbound Webhook & Mock SMS Integration Log (Week 4) */}
      <div className="bg-industrial-900 border border-industrial-800 rounded-xl p-5 shadow-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-industrial-800">
          <div className="flex items-center space-x-2.5">
            <Send className="w-4 h-4 text-emerald-400" />
            <div>
              <h3 className="text-sm font-semibold text-white">
                Outbound Webhook &amp; Mock SMS Dispatch Log
              </h3>
              <p className="text-[11px] text-slate-400">
                Total Dispatched: <strong className="text-white">{dispatchStats.total}</strong> • Webhooks:{' '}
                <strong className="text-cyan-300">{dispatchStats.webhooks}</strong> • Mock SMS:{' '}
                <strong className="text-emerald-300">{dispatchStats.sms}</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => handleTestDispatch('webhook')}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 border border-cyan-500/30 transition"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Test Webhook POST</span>
            </button>
            <button
              onClick={() => handleTestDispatch('mock_sms')}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 transition"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Test Mock SMS</span>
            </button>
            {dispatches.length > 0 && (
              <>
                <button
                  onClick={handleExportDispatchesCsv}
                  className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-industrial-800 hover:bg-industrial-750 text-slate-200 border border-industrial-700 transition"
                  title="Export dispatch receipts to CSV"
                >
                  <Download className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Export CSV</span>
                </button>
                <button
                  onClick={handleClearDispatches}
                  className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-rose-950/60 hover:bg-rose-900 text-rose-300 border border-rose-500/30 transition"
                  title="Clear outbound dispatch receipts"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Custom Endpoint & Recipient Configuration */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-[11px] font-mono text-slate-400 mb-1">
              Target Webhook Endpoint URL
            </label>
            <input
              type="url"
              value={customWebhookUrl}
              onChange={(e) => setCustomWebhookUrl(e.target.value)}
              placeholder="https://api.factory.internal/alerts"
              className="w-full bg-industrial-950 border border-industrial-800 rounded-lg px-3 py-1.5 text-xs font-mono text-cyan-300 focus:outline-none focus:border-cyan-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-mono text-slate-400 mb-1">
              Mock SMS Operator Number / Recipient
            </label>
            <input
              type="text"
              value={customSmsTarget}
              onChange={(e) => setCustomSmsTarget(e.target.value)}
              placeholder="+1 (555) 019-8422 (Factory Ops)"
              className="w-full bg-industrial-950 border border-industrial-800 rounded-lg px-3 py-1.5 text-xs font-mono text-emerald-300 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        {dispatchFeedback && (
          <div className="p-2.5 rounded-lg bg-industrial-950 border border-cyan-500/30 text-cyan-300 text-xs font-mono">
            {dispatchFeedback}
          </div>
        )}

        {dispatches.length === 0 ? (
          <div className="text-center py-6 text-slate-500 text-xs font-mono">
            No outbound webhook/SMS receipts recorded yet. Click "Test Webhook POST" or wait for an active rule alert.
          </div>
        ) : (
          <div className="space-y-2">
            {dispatches.map((rec) => (
              <div
                key={rec.dispatchId}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-industrial-950 border border-industrial-800 rounded-lg px-3.5 py-2.5 text-xs font-mono"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center space-x-2">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        rec.channel === 'webhook'
                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                          : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      }`}
                    >
                      {rec.channel}
                    </span>
                    <span className="text-slate-300 font-semibold">{rec.destination}</span>
                    <span className="text-[10px] text-slate-500">[{rec.dispatchId}]</span>
                  </div>
                  <p className="text-[11px] text-slate-400 font-sans">{rec.summary}</p>
                </div>
                <div className="flex items-center space-x-2 text-[10px] shrink-0">
                  <span className="text-slate-400">{rec.latencyMs}ms</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 uppercase font-bold">
                    {rec.httpStatus ? `HTTP ${rec.httpStatus} ` : ''}
                    {rec.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
