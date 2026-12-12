import React, { useEffect, useState } from 'react';
import { GitBranch, Zap, ArrowRight, Radio, CheckCircle2, Flame } from 'lucide-react';
import { API_BASE_URL } from '../../config/apiConfig';
import { RuleAlertEvent } from '../../types/telemetry';

export interface ActiveRuleSummary {
  workflowId: string;
  workflowName: string;
  machineId: string;
  metric: string;
  windowSize: number;
  threshold: string;
  severity: string;
  branchCount?: number;
  evaluatedCount?: number;
  triggeredCount?: number;
}

interface LiveRuleStatusBarProps {
  latestAlert?: RuleAlertEvent;
  wsConnected: boolean;
  onOpenCanvas: () => void;
}

export const LiveRuleStatusBar: React.FC<LiveRuleStatusBarProps> = ({
  latestAlert,
  wsConnected,
  onOpenCanvas,
}) => {
  const [pipelines, setPipelines] = useState<ActiveRuleSummary[]>([
    {
      workflowId: 'wf-turb-temp-default',
      workflowName: 'Turbine Bearing High Temp Protection',
      machineId: 'T-101',
      metric: 'temperature',
      windowSize: 5,
      threshold: '> 85',
      severity: 'critical',
      branchCount: 1,
      evaluatedCount: 0,
      triggeredCount: 0,
    },
  ]);

  useEffect(() => {
    let active = true;
    const fetchPipelines = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/workflows/active/pipelines`);
        if (!res.ok) return;
        const json = await res.json();
        if (active && Array.isArray(json.data) && json.data.length > 0) {
          setPipelines(json.data);
        }
      } catch {
        // Standalone mode retains default summary
      }
    };

    fetchPipelines();
    const timer = setInterval(fetchPipelines, 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [wsConnected]);

  const totalEvaluated = pipelines.reduce((acc, p) => acc + (p.evaluatedCount || 0), 0);
  const totalTriggered = pipelines.reduce((acc, p) => acc + (p.triggeredCount || 0), 0);

  return (
    <div className="bg-industrial-900/90 border border-industrial-800 rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs font-mono shadow-md">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center space-x-2">
          <span className="p-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-400">
            <GitBranch className="w-3.5 h-3.5" />
          </span>
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-white font-semibold">Live RxJS Rule Engine</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                {pipelines.length} Active {pipelines.length === 1 ? 'Pipeline' : 'Pipelines'}
              </span>
            </div>
            <div className="text-[10px] text-slate-400">
              Streaming evaluations: <strong className="text-cyan-300">{totalEvaluated}</strong> • Triggers:{' '}
              <strong className={totalTriggered > 0 ? 'text-rose-400' : 'text-emerald-400'}>{totalTriggered}</strong>
            </div>
          </div>
        </div>

        {/* Active Pipeline Chips */}
        <div className="hidden xl:flex items-center gap-2 pl-2 border-l border-industrial-800">
          {pipelines.slice(0, 2).map((p) => (
            <div
              key={p.workflowId}
              className="flex items-center space-x-1.5 px-2.5 py-1 rounded bg-industrial-950 border border-industrial-800 text-[11px]"
            >
              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
              <span className="text-slate-200">{p.machineId}</span>
              <span className="text-slate-500">•</span>
              <span className="text-cyan-300 capitalize">{p.metric}</span>
              <span className="text-amber-300 font-bold">{p.threshold}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Latest Live Rule Event + Jump to Canvas */}
      <div className="flex flex-wrap items-center gap-2.5">
        {latestAlert && (
          <div className="flex items-center space-x-2 px-2.5 py-1 rounded-lg bg-rose-950/30 border border-rose-500/30 text-[11px]">
            <Flame className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span className="text-rose-200 truncate max-w-[260px]">
              Latest: <strong>{latestAlert.machineId}</strong> {latestAlert.metric} ({latestAlert.actualValue})
            </span>
          </div>
        )}

        <button
          onClick={onOpenCanvas}
          className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 transition text-[11px] font-semibold"
        >
          <Zap className="w-3.5 h-3.5" />
          <span>Visual Rule Canvas</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
};
