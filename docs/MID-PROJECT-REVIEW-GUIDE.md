# 🏛️ NexusFlow — Project Review Defense Dossier & Complete Explanation Guide

* **Project Title:** NexusFlow – Visual IoT Telemetry & Rule Engine
* **Student / System Architect:** Prakhar Shukla (Solo Full-Stack Developer)
* **Review Date:** December 9, 2026
* **Official Repository:** [GitHub / NexusFlow-Visual-IoT-Telemetry-Rule-Engine](https://github.com/prakharshukla2006/NexusFlow-Visual-IoT-Telemetry-Rule-Engine.git)
* **Branch:** `main` (All milestones & stability fixes verified and pushed)

---

## 🎯 1. 60-Second Opening Statement (Tell the Reviewer This First)

> *"Good day, evaluators. My name is Prakhar Shukla, and I have architected and built **NexusFlow**, a full-stack Industrial IoT (IIoT) telemetry monitoring platform and visual reactive rule engine.*
>
> *In traditional industrial systems, creating a new equipment alert—like triggering an alarm when a gas turbine's 5-point moving average temperature crosses 85°C—requires developers to modify, test, and redeploy backend code. NexusFlow eliminates this bottleneck by turning rule logic into **declarative visual configuration**.*
>
> *Operators visually design pipelines using drag-and-drop nodes (`Data Source`, `Moving Average`, `Threshold Check`, `Action Alert`). The frontend serializes the graph into structured JSON, my Express backend validates it using **Kahn's Topological Sort algorithm** to mathematically guarantee a loop-free Directed Acyclic Graph (DAG), and the runtime compiles it into an **RxJS reactive stream pipeline**. Sensor frames and alerts stream continuously at 1Hz over an RFC 6455 **WebSocket gateway** into a React + Recharts industrial SCADA dashboard with real-time Web Audio siren alarms.*
>
> *Up to today's review, I have completed all Week 1 & Week 2 milestones plus end-to-end hardening: achieving **285,255 writes/sec** on the ingestion benchmark (exceeding the 5,000 writes/sec target), **42/42 passing automated tests**, and **100% live REST/WebSocket verification**."*

---

## 🧭 2. What I Built Till Now (Module-by-Module Explanation for the Reviewer)

Use this breakdown to explain each part of the project cleanly when walking the reviewer through your code and UI:

### Module A: Industrial SCADA Dashboard (Frontend — Week 1 + Enhancements)
* **Tech Stack:** React 18, TypeScript, Vite, Tailwind CSS, Recharts (chosen over Chart.js in `docs/ADR-001-chart-library-selection.md` for crisp SVG scaling, React composability, native `<Brush>` timeline zoom, and `syncId` crosshair locking).
* **Real-Time Telemetry Visualization:**
  * **Device Filter Bar & Fleet Status Grid:** Tracks 4 industrial units (`T-101` Gas Turbine, `C-204` Centrifugal Compressor, `H-302` Hydraulic Pump, `G-501` Turbogenerator) across Temperature (°C), Vibration (mm/s), Pressure (bar), Speed (RPM), and Active Power (kW).
  * **4 Live Metric Cards & SVG Sparklines:** Show instantaneous readings, rolling 5-point moving average (`MA(5)`), and dynamic warning/critical limit badges.
  * **3 Synchronized Recharts View Modes:** *Focus* (AreaChart with `<Brush>` scrubber, timeframe slicing `[1m, 5m, 15m, 1h, Live]`, and threshold reference lines), *Dual Sync* (`syncId` locked Temperature vs Vibration scrubbers), and *Fleet Overlay* (comparing all 4 machines simultaneously with spread delta $\Delta = \text{Max} - \text{Min}$).
  * **Diagnostic Analytics:** *Equipment Health Radar* (5-axis normalized equilibrium index), *Operational Band Histogram*, *Static Baseline Calibration Inspector* (comparing live values against ISO 10816 golden-run curves), dynamic Threshold Config Modal, and one-click CSV Audit Export.

### Module B: High-Throughput Backend & RFC 6455 WebSocket Gateway (Week 2)
* **Server Stack:** Node.js, Express, TypeScript, and `ws` (`server/src/server.ts`, `wsServer.ts`, `telemetrySimulator.ts`).
* **Bi-Directional Protocol (`docs/websocket-protocol-spec.md`):** 8 strongly-typed event schemas (`telemetry:subscribe`, `telemetry:unsubscribe`, `client:ping`, `connection:established`, `telemetry:data`, `telemetry:history`, `rule:alert`, `server:pong`).
* **Frontend Socket Resilience (`NexusWsClient` & `useWebSocketTelemetry`):** Features automatic exponential backoff reconnection (1s–10s ceiling), 5-second ping/pong RTT latency tracking, and automatic fallback to a mean-reverting client simulator if the backend is offline.
* **REST API Endpoints:** `/health`, `/api/machines`, `/api/telemetry/history/:machineId` (static calibration baseline), and `/api/telemetry/ingest` (high-throughput ingestion gateway).
* **Benchmark Result (`ingestion-benchmark.js`):** Processed 10,000 sensor frames in 35.06 ms (**285,255 writes/sec**, +0.32 MB heap delta) using O(1) sliding FIFO buffers—exceeding the 5,000 writes/sec target by **57x**.

### Module C: Visual Rule Canvas, Kahn's DAG Validator & RxJS Stream Compiler (Week 2)
* **Interactive Canvas (`VisualWorkflowCanvas.tsx`):** Drag-and-drop node studio supporting `Data Source`, `Moving Average`, `Threshold Check`, and `Action Alert`. Features animated SVG Bezier edges, live telemetry evaluation badges directly on canvas nodes, dynamic node creation/deletion, custom link routing/unlinking, and JSON inspector/export.
* **Graph Validation Engine (`workflowValidator.ts`):** Validates React Flow JSON graphs (`docs/workflow-schema-spec.md`), enforces node bounds (`windowSize` 1–100, numeric thresholds, valid operators & action channels including `webhook`, `mqtt`, `sms`, `mock_sms`, `browser_push`, `audio_beacon`), blocks invalid port directions (`ActionAlert` outgoing / `DataSource` incoming), and runs **Kahn's Topological Sort** to reject cyclic feedback loops in $O(V + E)$ time.
* **RxJS Reactive Execution Engine (`reactiveStreamEngine.ts`):** Implements `Observable`, `Subject`, `bufferCount`, `map`, `filter`, and `tap` to compile validated JSON DAGs into live streaming pipelines without dynamic `eval()`.

### Module D: SCADA Safety Alarms & End-to-End Stability Fixes
* **Web Audio API Industrial Siren (`audioAlert.ts`):** Zero-dependency dual-tone sawtooth siren (`880 Hz -> 1175 Hz`) with proactive asynchronous `AudioContext.resume()` handling browser autoplay locks and a dedicated Alert Rules & Action Center tab.
* **Full Stabilization Fixes Verified Today:** Resolved `power` metric definition crashes in Fleet Overlay, aligned `mqtt`/`sms`/`audio_beacon` validation between canvas and backend, stabilized `App.tsx` interval lifecycles with ref-backed WebSocket handlers, fixed stale state in `ThresholdConfigModal`, wired live WebSocket latency & dynamic alert badges across Navbar/Sidebar/Banner, enabled true timeframe slicing, improved canvas drag offsets, and optimized Vite vendor chunks.

---

## 💡 3. Top Evaluator Viva Questions & Crisp Answers

1. **Why must the workflow graph be a Directed Acyclic Graph (DAG)?**
   Telemetry flows unidirectionally (Source $\rightarrow$ Transform $\rightarrow$ Condition $\rightarrow$ Alert). A cycle would cause infinite feedback recursion and memory blowouts in a reactive stream. Kahn's topological sort guarantees $O(V + E)$ cycle detection and deterministic compilation order.
2. **How does Kahn's Algorithm work?**
   Compute the in-degree of every vertex, enqueue vertices with in-degree `0`, repeatedly dequeue vertices into the execution order while decrementing neighbors' in-degrees (enqueuing any that hit `0`), and verify all $|V|$ vertices were visited. If visited $< |V|$, a cycle exists.
3. **Why use a 5-point Moving Average instead of raw instantaneous readings?**
   Physical sensors suffer transient EMI spikes and mechanical jitter. A Simple Moving Average ($\text{SMA} = \frac{1}{N}\sum x_i$) acts as a low-pass filter so single-tick noise doesn't trigger false emergency alarms.
4. **Why serialize workflows to JSON instead of generating dynamic JavaScript?**
   Declarative JSON eliminates code-injection risks (`eval` / arbitrary execution), allows schema versioning & MongoDB storage, and decouples visual authoring from the execution engine.
5. **Why Recharts over Chart.js?**
   Per `docs/ADR-001-chart-library-selection.md`, Recharts renders resolution-independent SVG for 4K SCADA screens, integrates natively with React state, and provides declarative `<ReferenceLine>`, `<Brush>`, and `syncId` synchronization.
6. **Why WebSockets instead of HTTP Polling?**
   HTTP polling wastes bandwidth on repeated TCP/header overhead. A single persistent RFC 6455 socket streams compact telemetry frames with sub-15ms RTT and built-in heartbeat health monitoring.

---

## 💻 4. 5-Minute Live Demo Script

1. **Terminal 1 (Backend & Audit):** Run `npm --prefix server run audit:midproject` (shows 10/10 scorecard), then `npm --prefix server start` (starts REST API + WebSocket hub on port `4000`).
2. **Terminal 2 (Frontend):** Run `npm --prefix client run dev` and open `http://localhost:5173`.
3. **Live Dashboard:** Point out live 1Hz telemetry on 4 cards, Recharts *Focus* / *Dual Sync* / *Fleet* views, `<Brush>` zoom, *Timeframe* slicing, and *Static Baseline Inspector*.
4. **Visual Rule Canvas:** Open *Visual Rule Canvas*, drag nodes smoothly, switch to *Linear DAG* or *Multi-Branch* and click **Validate Graph (DAG)** (green topological sequence), then load **Cyclic (Error Demo)** and click Validate to demonstrate instant Kahn cycle rejection. Open **Inspect JSON** to show serialized schema.
5. **Ingestion & Alarms:** Open *Time Series Ingestion* to inject a spike (`88.5°C`) via `POST /api/telemetry/ingest`, then open *Alert Actions & Rules* and click **Test Web Audio Alarm** to demonstrate the 880Hz industrial siren.

---

## 🧪 5. Verified Test & Benchmark Summary (42/42 Passed)

| Suite / Verification Check | Command | Measured Result |
| :--- | :--- | :---: |
| **Client Telemetry Smoke Suite** | `npm --prefix client run test:telemetry` | **12/12 Passed** |
| **Workflow Graph DAG Suite** | `npm --prefix server run test:workflow` | **10/10 Passed** |
| **Reactive Stream Engine Suite** | `npm --prefix server run test:stream` | **10/10 Passed** |
| **Mid-Project Master Audit** | `npm --prefix server run audit:midproject` | **10/10 Passed (100%)** |
| **Ingestion Stress Benchmark** | `npm --prefix server run benchmark:ingestion` | **285,255 writes/sec** (+0.32 MB heap) |
| **TypeScript & Vite Production Build** | `npm run lint` & `npm run build` (client + server) | **0 Errors, Optimized Chunks** |
| **Live Server HTTP/REST Smoke Probe** | `/health`, `/machines`, `/history`, `/ingest`, `/workflows/validate` | **All Endpoints OK (200/201)** |
