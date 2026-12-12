# Week 3 Progress Report & Write-Up

* **Project:** NexusFlow – Visual IoT Telemetry & Rule Engine
* **Team Member:** Prakhar Shukla (Solo Full-Stack Developer / Member 4 Scope Lead)
* **Role:** Real-Time Dashboard, Live Rule Execution & Alert Integration
* **Milestone Focus:** Connect live charts and display rule events; wire live telemetry into compiled RxJS pipelines; canvas execution feedback
* **Date Completed:** December 12, 2026
* **Status:** Complete & Verified (**50/50 Total Automated Assertions Passed**)

---

## 📝 Portal Submission Write-Up (Copy-Paste Ready for Week 3)

```markdown
### 1. What Did You Build This Week? (Features)
- Multi-Branch RxJS Pipeline Compiler Upgrade (`server/src/services/reactiveStreamEngine.ts`):
  * Upgraded `compileGraphToPipeline()` to perform depth-first DAG branch extraction across every `dataSource -> [movingAverage] -> thresholdCheck -> actionAlert` path rather than compiling only the first node match.
  * Multi-branch fork workflows (such as Dual Anomaly Guard with fast SMA=3 critical webhooks and slow SMA=10 warning MQTT branches) now execute all branches simultaneously over a shared multicast `Subject`.
  * Added live telemetry counters (`branchCount`, `evaluatedCount`, `triggeredCount`, `lastTriggeredAt`) exposed via `GET /api/workflows/active/pipelines`.
- Real-Time Rule Alert WebSocket Bridge (`server/src/server.ts`, `telemetrySimulator.ts`):
  * Bridged `WorkflowExecutionRegistry.getInstance().onAlert(...)` directly into `wsServer.broadcastAlert()` so live excursions detected by compiled RxJS DAG pipelines push `rule:alert` events over `/ws/telemetry` in real time.
  * Implemented per-(workflow + machine + metric + severity) alert cooldown deduplication (`6,000 ms`) to prevent flooding operator alert drawers during sustained overheating or vibration spikes.
- Live Charts Connected to Rule Events & Anomaly Pin Markers (`TelemetryTrendsChart.tsx`, `DualMetricsComparisonChart.tsx`, `LiveRuleStatusBar.tsx`):
  * Connected live `rule:alert` streams and `highlightAnomalies` controls directly to Recharts `<ReferenceDot>` excursion pins on both single-metric AreaChart and thermal-mechanical Dual Synchronized charts, displaying real-time triggered event counts.
  * Built `LiveRuleStatusBar.tsx` on the main Live Dashboard to display active backend RxJS pipelines, live evaluation/trigger counts, latest rule excursion banner, and one-click navigation to the Visual Rule Canvas.
- Live Canvas Execution Feedback & Animated Flow Pulses (`VisualWorkflowCanvas.tsx`):
  * Connected canvas Bezier edges to live threshold excursion state: triggered rule edges glow in rose (`#fb7185`) with accelerated `1.1s` animated packet pulses, switching back to smooth `2.0s` cyan flow when nominal.
  * Added interactive **Test Live Tick** trigger (`POST /api/workflows/simulate-tick`) and an inline live monitor below the canvas showing active compiled RxJS pipelines and dispatched trigger events.
- Real-Time Audit Stream Integration (`AuditLogViewer.tsx`, `App.tsx`):
  * Replaced static-only audit table state with live operational event logging tracking real-time `rule:alert` dispatches, DAG validations/deployments, rule threshold updates, and CSV exports.
- Dynamic Host / LAN API Resolution (`client/src/config/apiConfig.ts`):
  * Centralized API and WebSocket URLs via `VITE_API_URL` / `VITE_WS_URL` or dynamic `window.location.hostname`, allowing seamless connections from localhost, mobile devices, and teammate laptops on LAN.
- Week 3 Automated Verification Suite (`server/scripts/test-week3-live-rules.js` / `npm run test:week3`):
  * Added 8 dedicated assertions verifying multi-branch fork compilation, independent SMA(3)/SMA(5) branch execution, live `onAlert` WebSocket bridge callbacks, evaluation counters, and hot-redeployment subscription cleanup.

### 2. Fixes & Engineering Challenges Solved
- Resolved multi-branch DAG execution blind spot where `compileGraphToPipeline()` only compiled the first `movingAverage` / `thresholdCheck` branch in a forked workflow graph.
- Eliminated duplicate alert storms by deduplicating compiled RxJS pipeline alerts via a per-branch cooldown map and silencing redundant simulator fallback alerts when an active RxJS rule already monitors the machine.
- Connected previously unwired `highlightAnomalies` toggle props in `App.tsx` to `TelemetryTrendsChart` and `DualMetricsComparisonChart` so operators can toggle anomaly markers live.
- Removed hardcoded `localhost:4000` URLs across `websocketClient.ts`, `VisualWorkflowCanvas.tsx`, `WsNetworkDiagnosticsModal.tsx`, and `IngestionBenchmarkConsole.tsx` so multi-device LAN testing connects cleanly to the backend host.

### 3. Blockers
- None. All Week 3 deliverables ("Connect live charts and display rule events" and live RxJS rule execution) are complete, verified, and ready for Week 4 final integrations (outbound HTTP webhooks, simulated SMS delivery, MongoDB Time Series persistence, and final demo).

### 4. Learnings & Next Steps (Week 4 Plan)
- Learned how to prevent double-firing observers during hot workflow redeployment by cleaning up RxJS `Subscription` handles cleanly per workflow ID and applying cooldown windows on real-time WebSocket alert broadcasts.
- Next week (Week 4): Outbound Webhook HTTP POST Dispatcher, Mock SMS Gateway, MongoDB 5.0+ Time-Series persistence integration, and full End-to-End Capstone Verification.
```

---

## 🧪 Week 3 Automated Verification Scorecard

Run anytime in `server/`: `npm run test:week3`

| Test Assertion | Verified Condition | Status |
| :--- | :--- | :---: |
| **Test 1** | Multi-branch fork DAG compiles into 2 independent RxJS branches | ✅ PASS |
| **Test 2** | Fast branch (`SMA=3`, `webhook`) dispatches 3 critical alerts | ✅ PASS |
| **Test 3** | Slow branch (`SMA=5`, `mqtt`) dispatches 1 warning alert | ✅ PASS |
| **Test 4** | Live pipeline counters track 5 evaluations & 4 triggers accurately | ✅ PASS |
| **Test 5** | `WorkflowExecutionRegistry` registers multi-branch pipeline cleanly | ✅ PASS |
| **Test 6** | Live `onAlert` WebSocket bridge listener receives all 4 events | ✅ PASS |
| **Test 7** | `getActiveWorkflows()` exposes live evaluation & trigger metrics | ✅ PASS |
| **Test 8** | Hot redeployment cleanly unsubscribes stale RxJS observers (0 leaks) | ✅ PASS |
