import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { AppLayout } from './components/layout/AppLayout';
import { DeviceFilterBar } from './components/dashboard/DeviceFilterBar';
import { SystemHealthBanner } from './components/dashboard/SystemHealthBanner';
import { TelemetryMetricCard } from './components/dashboard/TelemetryMetricCard';
import { TelemetryTrendsChart } from './components/dashboard/TelemetryTrendsChart';
import { DualMetricsComparisonChart } from './components/dashboard/DualMetricsComparisonChart';
import { StreamPlaybackControls } from './components/dashboard/StreamPlaybackControls';
import { MachineStatusGrid } from './components/dashboard/MachineStatusGrid';
import { RecentAlertsFeed } from './components/dashboard/RecentAlertsFeed';
import { ThresholdConfigModal } from './components/dashboard/ThresholdConfigModal';
import { WsNetworkDiagnosticsModal } from './components/dashboard/WsNetworkDiagnosticsModal';
import { StaticBaselineInspector } from './components/dashboard/StaticBaselineInspector';
import { EquipmentHealthRadar } from './components/dashboard/EquipmentHealthRadar';
import { FleetComparativeOverlayChart } from './components/dashboard/FleetComparativeOverlayChart';
import { MetricDistributionHistogram } from './components/dashboard/MetricDistributionHistogram';
import { LiveRuleStatusBar } from './components/dashboard/LiveRuleStatusBar';
import { VisualWorkflowCanvas } from './components/canvas/VisualWorkflowCanvas';
import { AlertRulesManager } from './components/alerts/AlertRulesManager';
import { IngestionBenchmarkConsole } from './components/ingestion/IngestionBenchmarkConsole';
import { AuditLogViewer, AuditLogEntry, INITIAL_AUDIT_LOGS } from './components/audit/AuditLogViewer';
import { useWebSocketTelemetry } from './hooks/useWebSocketTelemetry';
import { audioAlert } from './utils/audioAlert';
import {
  MOCK_MACHINES,
  METRIC_DEFINITIONS,
  INITIAL_ALERTS,
  generateHistoricalTelemetry,
} from './data/mockTelemetry';
import {
  MetricType,
  SensorThresholds,
  TelemetryDataPoint,
  TelemetryFeedMode,
  RuleAlertEvent,
} from './types/telemetry';

export const App: React.FC = () => {
  const [machines, setMachines] = useState(MOCK_MACHINES);
  const [selectedMachineId, setSelectedMachineId] = useState<string>('T-101');
  const [selectedMetric, setSelectedMetric] = useState<MetricType>('temperature');
  const [alerts, setAlerts] = useState<RuleAlertEvent[]>(INITIAL_ALERTS);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(INITIAL_AUDIT_LOGS);

  const appendAuditLog = useCallback(
    (entry: { level: 'INFO' | 'WARN' | 'CRIT' | 'DAG'; source: string; message: string; metadata?: string }) => {
      const now = new Date();
      const ts = `${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}.${String(now.getMilliseconds()).padStart(3, '0')}`;
      setAuditLogs((prev) => [
        {
          id: `LOG-${Date.now().toString().slice(-5)}`,
          timestamp: ts,
          ...entry,
        },
        ...prev.slice(0, 49),
      ]);
    },
    []
  );

  // Active Navigation Tab: 'dashboard' | 'canvas' | 'ingestion' | 'alerts' | 'audit'
  const [activeTab, setActiveTab] = useState<string>('dashboard');

  // Feed Mode: 'live_websocket' vs 'static_baseline' (Week 2 Milestone)
  const [feedMode, setFeedMode] = useState<TelemetryFeedMode>('live_websocket');
  const [isWsModalOpen, setIsWsModalOpen] = useState<boolean>(false);

  // Playback & View controls
  const [isStreaming, setIsStreaming] = useState<boolean>(true);
  const [streamSpeed, setStreamSpeed] = useState<number>(1);
  const [audioEnabled, setAudioEnabled] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<'single' | 'dual' | 'fleet'>('single');
  const [highlightAnomalies, setHighlightAnomalies] = useState<boolean>(true);

  // Custom thresholds map (allows real-time adjustment per metric)
  const [thresholdOverrides, setThresholdOverrides] = useState<Record<string, SensorThresholds>>({});
  const [isThresholdModalOpen, setIsThresholdModalOpen] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Refs to avoid re-subscribing WebSocket or resetting intervals on state changes
  const thresholdOverridesRef = useRef(thresholdOverrides);
  thresholdOverridesRef.current = thresholdOverrides;
  const selectedMachineIdRef = useRef(selectedMachineId);
  selectedMachineIdRef.current = selectedMachineId;
  const feedModeRef = useRef(feedMode);
  feedModeRef.current = feedMode;
  const isStreamingRef = useRef(isStreaming);
  isStreamingRef.current = isStreaming;

  // Static baseline dataset (Week 2 static dashboard chart reference)
  const staticBaselineStore = useMemo<Record<string, TelemetryDataPoint[]>>(() => {
    const staticMap: Record<string, TelemetryDataPoint[]> = {};
    MOCK_MACHINES.forEach((m) => {
      staticMap[m.id] = generateHistoricalTelemetry(m.id, 30);
    });
    return staticMap;
  }, []);

  // Store telemetry buffer per machine
  const [telemetryStore, setTelemetryStore] = useState<Record<string, TelemetryDataPoint[]>>(() => {
    const initial: Record<string, TelemetryDataPoint[]> = {};
    MOCK_MACHINES.forEach((m) => {
      initial[m.id] = generateHistoricalTelemetry(m.id, 25);
    });
    return initial;
  });

  const handleAlertFromWebSocket = useCallback(
    (newAlert: RuleAlertEvent) => {
      setAlerts((prev) => [newAlert, ...prev.slice(0, 9)]);
      setToastMessage(`New Alert: ${newAlert.ruleName} on ${newAlert.machineName}`);
      appendAuditLog({
        level: newAlert.severity === 'critical' ? 'CRIT' : newAlert.severity === 'warning' ? 'WARN' : 'INFO',
        source: 'RxJSRuleEvent',
        message: `${newAlert.ruleName} triggered on ${newAlert.machineId} (${newAlert.metric}: ${newAlert.actualValue})`,
        metadata: `Threshold: ${newAlert.threshold} • Action: ${newAlert.actionDestination}`,
      });
      if (newAlert.severity === 'critical') {
        audioAlert.playCriticalAlarm();
      } else if (newAlert.severity === 'warning') {
        audioAlert.playWarningBeep();
      }
    },
    [appendAuditLog]
  );

  const handleTelemetryFromWebSocket = useCallback((point: TelemetryDataPoint) => {
    if (feedModeRef.current === 'static_baseline' || !isStreamingRef.current) return;

    setTelemetryStore((prevStore) => {
      const currentList = prevStore[point.machineId] || [];
      return {
        ...prevStore,
        [point.machineId]: [...currentList.slice(-29), point],
      };
    });

    const overrides = thresholdOverridesRef.current;
    const tempCrit = overrides.temperature?.critical ?? 85.0;
    const tempWarn = overrides.temperature?.warning ?? 80.0;
    const vibCrit = overrides.vibration?.critical ?? 4.8;
    const vibWarn = overrides.vibration?.warning ?? 3.5;

    setMachines((prevMachines) =>
      prevMachines.map((m) => {
        if (m.id !== point.machineId) return m;
        const nextStatus =
          point.temperature > tempCrit || point.vibration > vibCrit
            ? 'critical'
            : point.temperature > tempWarn || point.vibration > vibWarn
            ? 'warning'
            : 'operational';
        return {
          ...m,
          lastHeartbeat: 'Live',
          metrics: {
            temperature: point.temperature,
            vibration: point.vibration,
            pressure: point.pressure,
            rpm: point.rpm,
            power: point.power,
          },
          status: nextStatus,
        };
      })
    );
  }, []);

  // WebSocket Telemetry Hook integration (Week 2)
  const { networkStats, reconnect } = useWebSocketTelemetry({
    machineId: selectedMachineId,
    initialData: telemetryStore[selectedMachineId],
    feedMode,
    onAlertReceived: handleAlertFromWebSocket,
    onTelemetryReceived: handleTelemetryFromWebSocket,
  });

  const selectedMachine = machines.find((m) => m.id === selectedMachineId) || machines[0];

  // Active chart data: either static baseline reference or live stream buffer
  const currentChartData =
    feedMode === 'static_baseline'
      ? staticBaselineStore[selectedMachineId] || []
      : telemetryStore[selectedMachineId] || [];

  // Active definition merged with any runtime threshold adjustments
  const currentMetricDef = {
    ...METRIC_DEFINITIONS[selectedMetric],
    thresholds: thresholdOverrides[selectedMetric] || METRIC_DEFINITIONS[selectedMetric].thresholds,
  };

  // Toast auto-clear
  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 3500);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  // Sync audio service with state
  useEffect(() => {
    audioAlert.setEnabled(audioEnabled);
  }, [audioEnabled]);

  // Live telemetry stream simulator (runs as fallback when offline or in standalone simulation)
  useEffect(() => {
    if (!isStreaming || feedMode === 'static_baseline' || networkStats.status === 'connected') return;

    const tickIntervalMs = Math.round(2500 / streamSpeed);

    const interval = setInterval(() => {
      const now = Date.now();
      const timeFormatted = new Date(now).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      });

      const overrides = thresholdOverridesRef.current;
      const tempCrit = overrides.temperature?.critical ?? 85.0;
      const tempWarn = overrides.temperature?.warning ?? 80.0;
      const vibCrit = overrides.vibration?.critical ?? 4.8;
      const vibWarn = overrides.vibration?.warning ?? 3.5;

      const latestByMachine: Record<string, TelemetryDataPoint> = {};

      setTelemetryStore((prevStore) => {
        const nextStore = { ...prevStore };

        MOCK_MACHINES.forEach((baseMachine) => {
          const currentList = nextStore[baseMachine.id] || [];
          const lastPoint = currentList[currentList.length - 1];
          if (!lastPoint) return;

          // Gentle mean-reverting random walk around each machine's baseline profile
          const tempPull = (baseMachine.metrics.temperature - lastPoint.temperature) * 0.08;
          const newTemp = Number(
            Math.max(45, Math.min(115, lastPoint.temperature + tempPull + (Math.random() * 1.4 - 0.7))).toFixed(1)
          );
          const vibPull = (baseMachine.metrics.vibration - lastPoint.vibration) * 0.1;
          const newVib = Number(
            Math.max(0.4, Math.min(8.0, lastPoint.vibration + vibPull + (Math.random() * 0.36 - 0.18))).toFixed(2)
          );
          const pressPull = (baseMachine.metrics.pressure - lastPoint.pressure) * 0.1;
          const newPress = Number(
            Math.max(60, Math.min(200, lastPoint.pressure + pressPull + (Math.random() * 2 - 1))).toFixed(1)
          );
          const rpmPull = (baseMachine.metrics.rpm - lastPoint.rpm) * 0.1;
          const newRpm = Math.max(800, Math.min(4200, Math.round(lastPoint.rpm + rpmPull + (Math.random() * 30 - 15))));
          const powerPull = (baseMachine.metrics.power - lastPoint.power) * 0.1;
          const newPower = Number(
            Math.max(80, Math.min(750, lastPoint.power + powerPull + (Math.random() * 8 - 4))).toFixed(1)
          );

          // Calculate 5-point moving average
          const recentPoints = [...currentList.slice(-4), { temperature: newTemp, vibration: newVib }];
          const tempAvg = Number(
            (recentPoints.reduce((acc, p) => acc + p.temperature, 0) / recentPoints.length).toFixed(1)
          );
          const vibAvg = Number(
            (recentPoints.reduce((acc, p) => acc + p.vibration, 0) / recentPoints.length).toFixed(2)
          );

          const isAnomaly = newTemp > tempCrit || newVib > vibCrit;

          if (isAnomaly && baseMachine.id === selectedMachineIdRef.current) {
            audioAlert.playCriticalAlarm();
          }

          const newPoint: TelemetryDataPoint = {
            timestamp: now,
            timeFormatted,
            machineId: baseMachine.id,
            temperature: newTemp,
            vibration: newVib,
            pressure: newPress,
            rpm: newRpm,
            power: newPower,
            temperatureAvg: tempAvg,
            vibrationAvg: vibAvg,
            isAnomaly,
          };

          latestByMachine[baseMachine.id] = newPoint;
          // Maintain sliding window buffer of 30 points
          nextStore[baseMachine.id] = [...currentList.slice(-29), newPoint];
        });

        return nextStore;
      });

      // Update machine instantaneous readings synchronously from the newly computed points
      setMachines((prevMachines) =>
        prevMachines.map((m) => {
          const latest = latestByMachine[m.id];
          if (!latest) return m;

          return {
            ...m,
            lastHeartbeat: '1s ago',
            metrics: {
              temperature: latest.temperature,
              vibration: latest.vibration,
              pressure: latest.pressure,
              rpm: latest.rpm,
              power: latest.power,
            },
            status:
              latest.temperature > tempCrit || latest.vibration > vibCrit
                ? 'critical'
                : latest.temperature > tempWarn || latest.vibration > vibWarn
                ? 'warning'
                : 'operational',
          };
        })
      );
    }, tickIntervalMs);

    return () => clearInterval(interval);
  }, [isStreaming, streamSpeed, feedMode, networkStats.status]);

  const handleAcknowledgeAlert = (id: string) => {
    setAlerts((prev) =>
      prev.map((a) => (a.id === id ? { ...a, acknowledged: true } : a))
    );
  };

  const handleAcknowledgeAll = () => {
    const pendingCount = alerts.filter((a) => !a.acknowledged).length;
    if (pendingCount === 0) return;
    setAlerts((prev) => prev.map((a) => ({ ...a, acknowledged: true })));
    appendAuditLog({
      level: 'INFO',
      source: 'OperatorAction',
      message: `Acknowledged all ${pendingCount} pending alert(s) in Alert Action Center`,
    });
    setToastMessage(`Acknowledged ${pendingCount} pending alert(s)`);
  };

  const handleSaveThresholds = (newThresholds: SensorThresholds) => {
    setThresholdOverrides((prev) => ({
      ...prev,
      [selectedMetric]: newThresholds,
    }));
    appendAuditLog({
      level: 'INFO',
      source: 'RuleConfig',
      message: `Updated ${currentMetricDef.label} limits for live evaluation`,
      metadata: `Warn: ${newThresholds.warning} • Crit: ${newThresholds.critical}`,
    });
    setToastMessage(`Updated ${currentMetricDef.label} limits: Warn ${newThresholds.warning}, Crit ${newThresholds.critical}`);
  };

  const handleResetDefaults = () => {
    setThresholdOverrides((prev) => {
      const next = { ...prev };
      delete next[selectedMetric];
      return next;
    });
    setToastMessage(`Reset ${currentMetricDef.label} thresholds to system defaults`);
  };

  // Export current telemetry buffer to CSV
  const handleExportCsv = () => {
    const dataToExport = currentChartData;
    if (!dataToExport || dataToExport.length === 0) return;

    const headers = ['Timestamp', 'Time', 'MachineID', 'Temperature(C)', 'Vibration(mm/s)', 'Pressure(bar)', 'RPM', 'Power(kW)', 'TempAvg(C)', 'VibAvg(mm/s)', 'Anomaly'];
    const rows = dataToExport.map((pt) => [
      pt.timestamp,
      `"${pt.timeFormatted}"`,
      `"${pt.machineId}"`,
      pt.temperature,
      pt.vibration,
      pt.pressure,
      pt.rpm,
      pt.power,
      pt.temperatureAvg ?? '',
      pt.vibrationAvg ?? '',
      pt.isAnomaly ? 'TRUE' : 'FALSE',
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `nexusflow-telemetry-${selectedMachineId}-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    appendAuditLog({
      level: 'INFO',
      source: 'AuditExport',
      message: `Exported ${dataToExport.length} telemetry samples for ${selectedMachineId} to CSV`,
    });
    setToastMessage(`Exported ${dataToExport.length} samples for ${selectedMachineId} to CSV`);
  };

  const activeAlertCount = alerts.filter((a) => !a.acknowledged).length;
  const latestPoint = currentChartData[currentChartData.length - 1];

  return (
    <AppLayout
      currentTab={activeTab}
      onSelectTab={setActiveTab}
      activeAlertCount={activeAlertCount}
      onOpenWsDiagnostics={() => setIsWsModalOpen(true)}
      wsStatus={networkStats.status}
      feedMode={feedMode}
    >
      {/* Toast Notification Banner */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-cyan-950 border border-cyan-500 text-cyan-200 px-4 py-2.5 rounded-lg shadow-2xl text-xs font-mono flex items-center space-x-2 animate-bounce">
          <span className="w-2 h-2 rounded-full bg-cyan-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* View Switcher based on Sidebar Navigation */}
      {activeTab === 'canvas' ? (
        <VisualWorkflowCanvas
          currentLiveMetrics={selectedMachine.metrics}
          selectedMachineId={selectedMachineId}
          onAuditEvent={appendAuditLog}
        />
      ) : activeTab === 'alerts' ? (
        <AlertRulesManager
          alerts={alerts}
          onAcknowledgeAlert={handleAcknowledgeAlert}
          onAcknowledgeAll={handleAcknowledgeAll}
          thresholdOverrides={thresholdOverrides}
          onOpenThresholdModal={() => setIsThresholdModalOpen(true)}
          audioEnabled={audioEnabled}
          onToggleAudio={() => setAudioEnabled(!audioEnabled)}
        />
      ) : activeTab === 'ingestion' ? (
        <IngestionBenchmarkConsole />
      ) : activeTab === 'audit' ? (
        <AuditLogViewer logs={auditLogs} />
      ) : (
        <>
          {/* Top Device Filter Bar */}
          <DeviceFilterBar
            machines={machines}
            selectedMachineId={selectedMachineId}
            onSelectMachine={setSelectedMachineId}
          />

          {/* Selected Unit Health Banner */}
          <SystemHealthBanner
            selectedMachine={selectedMachine}
            totalMachines={machines.length}
            anomalyCount={selectedMachine.status !== 'operational' ? 1 : 0}
            latencyMs={networkStats.latencyMs}
          />

          {/* Live RxJS Rule Execution Status Strip (Week 3) */}
          <LiveRuleStatusBar
            latestAlert={alerts[0]}
            wsConnected={networkStats.status === 'connected'}
            onOpenCanvas={() => setActiveTab('canvas')}
          />

          {/* Stream Playback & SCADA View Controls */}
          <StreamPlaybackControls
            isStreaming={isStreaming && feedMode === 'live_websocket'}
            onToggleStreaming={() => setIsStreaming(!isStreaming)}
            streamSpeed={streamSpeed}
            onChangeSpeed={setStreamSpeed}
            audioEnabled={audioEnabled}
            onToggleAudio={() => setAudioEnabled(!audioEnabled)}
            viewMode={viewMode}
            onChangeViewMode={setViewMode}
            highlightAnomalies={highlightAnomalies}
            onToggleHighlightAnomalies={() => setHighlightAnomalies(!highlightAnomalies)}
          />

          {/* Primary 4 Metric Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {(['temperature', 'vibration', 'pressure', 'rpm'] as MetricType[]).map((metricKey) => {
              const baseDef = METRIC_DEFINITIONS[metricKey];
              const activeDef = {
                ...baseDef,
                thresholds: thresholdOverrides[metricKey] || baseDef.thresholds,
              };
              const val = latestPoint ? (latestPoint[metricKey] as number) : selectedMachine.metrics[metricKey];
              const hist = currentChartData.map((p) => p[metricKey] as number);
              const ma =
                metricKey === 'temperature'
                  ? latestPoint?.temperatureAvg
                  : metricKey === 'vibration'
                  ? latestPoint?.vibrationAvg
                  : undefined;

              return (
                <TelemetryMetricCard
                  key={metricKey}
                  definition={activeDef}
                  currentValue={val}
                  movingAverage={ma}
                  historicalPoints={hist}
                  isSelected={selectedMetric === metricKey}
                  onSelect={() => setSelectedMetric(metricKey)}
                />
              );
            })}
          </div>

          {/* Main Multi-Metric Time-Series Chart (Recharts) */}
          {viewMode === 'single' ? (
            <TelemetryTrendsChart
              data={currentChartData}
              selectedMetric={selectedMetric}
              onSelectMetric={setSelectedMetric}
              machineId={selectedMachineId}
              overrideThresholds={thresholdOverrides[selectedMetric]}
              onOpenThresholdConfig={() => setIsThresholdModalOpen(true)}
              onExportCsv={handleExportCsv}
              feedMode={feedMode}
              highlightAnomalies={highlightAnomalies}
            />
          ) : viewMode === 'dual' ? (
            <DualMetricsComparisonChart
              data={currentChartData}
              machineId={selectedMachineId}
              tempThresholds={thresholdOverrides.temperature}
              vibThresholds={thresholdOverrides.vibration}
              highlightAnomalies={highlightAnomalies}
            />
          ) : (
            <FleetComparativeOverlayChart
              telemetryStore={telemetryStore}
              machines={machines}
              selectedMetric={selectedMetric}
              onSelectMetric={setSelectedMetric}
              thresholds={thresholdOverrides[selectedMetric]}
            />
          )}

          {/* Calibration, Distribution & Equilibrium Section */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-12 xl:col-span-6">
              <StaticBaselineInspector
                currentValue={latestPoint ? (latestPoint[selectedMetric] as number) : selectedMachine.metrics[selectedMetric]}
                metric={selectedMetric}
                machineId={selectedMachineId}
                isStaticMode={feedMode === 'static_baseline'}
                onToggleStaticMode={() => setFeedMode(feedMode === 'static_baseline' ? 'live_websocket' : 'static_baseline')}
              />
            </div>
            <div className="lg:col-span-12 xl:col-span-3">
              <MetricDistributionHistogram
                data={currentChartData}
                selectedMetric={selectedMetric}
                machineId={selectedMachineId}
                thresholds={thresholdOverrides[selectedMetric]}
              />
            </div>
            <div className="lg:col-span-12 xl:col-span-3">
              <EquipmentHealthRadar machine={selectedMachine} />
            </div>
          </div>

          {/* Bottom Grid: Industrial Fleet Status & Real-Time Alerts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-12 xl:col-span-7">
              <MachineStatusGrid
                machines={machines}
                selectedMachineId={selectedMachineId}
                onSelectMachine={setSelectedMachineId}
              />
            </div>
            <div className="lg:col-span-12 xl:col-span-5">
              <RecentAlertsFeed
                alerts={alerts}
                onAcknowledgeAlert={handleAcknowledgeAlert}
                onAcknowledgeAll={handleAcknowledgeAll}
              />
            </div>
          </div>
        </>
      )}

      {/* Threshold Configuration Modal */}
      <ThresholdConfigModal
        isOpen={isThresholdModalOpen}
        onClose={() => setIsThresholdModalOpen(false)}
        definition={currentMetricDef}
        onSaveThresholds={handleSaveThresholds}
        onResetDefaults={handleResetDefaults}
      />

      {/* WebSocket Network Diagnostics Modal (Week 2) */}
      <WsNetworkDiagnosticsModal
        isOpen={isWsModalOpen}
        onClose={() => setIsWsModalOpen(false)}
        networkStats={networkStats}
        feedMode={feedMode}
        onChangeFeedMode={setFeedMode}
        onReconnect={reconnect}
        selectedMachineId={selectedMachineId}
      />
    </AppLayout>
  );
};

export default App;
