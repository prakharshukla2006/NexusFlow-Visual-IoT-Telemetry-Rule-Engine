# 🏆 NexusFlow — Final Capstone End-to-End Demo Runbook (Week 4)

* **Project:** NexusFlow – Visual IoT Telemetry & Rule Engine
* **Architect & Solo Developer:** Prakhar Shukla
* **Status:** **100% Complete (Weeks 1–4 Verified, 59/59 Tests Passing)**

---

## 1. Pre-Demo Automated Verification (Run Before Presenting)

```powershell
# Verify Frontend builds & telemetry tests (12/12)
npm --prefix client run lint
npm --prefix client run build
npm --prefix client run test:telemetry

# Verify Backend builds & all 6 verification suites (47/47)
npm --prefix server run lint
npm --prefix server run build
npm --prefix server run test:workflow
npm --prefix server run test:stream
npm --prefix server run test:week3
npm --prefix server run test:dispatch
npm --prefix server run test:e2e
npm --prefix server run audit:midproject
npm --prefix server run audit:capstone
```

---

## 2. Live 5-Step Capstone Walkthrough

1. **Start Backend Engine (`Terminal 1`):**
   ```powershell
   npm --prefix server start
   ```
   Opens HTTP Ingestion/Workflow/Alert Gateway on `http://localhost:4000` and WebSocket Stream Hub on `ws://localhost:4000/ws/telemetry`.

2. **Start Frontend SCADA Client (`Terminal 2`):**
   ```powershell
   npm --prefix client run dev
   ```
   Open `http://localhost:5173`.

3. **Live SCADA Dashboard & Rule Events (Weeks 1–3):**
   * Show live 1Hz telemetry cards, Recharts **Focus** (`<Brush>` + timeframe slicing + `<ReferenceDot>` anomaly pins), **Dual Sync** (`syncId`), and **Fleet Overlay** ($\Delta$ spread + `power` metric).
   * Show **Live RxJS Rule Engine** status bar and **Static Baseline Inspector**.

4. **Visual Rule Canvas, JSON Import & Multi-Branch Execution (Weeks 2–4):**
   * Switch to **Visual Rule Canvas**. Click **Import JSON** and load `docs/sample-workflows/multi-branch-anomaly-dag.json` (or switch presets).
   * Click **Validate Graph (DAG)** ➔ shows Kahn Topological Sort order, then click **Deploy to Engine** and **Test Live Tick** to trigger live RxJS rules and glowing rose excursion pulses on canvas edges.

5. **Time-Series Storage, Outbound Webhooks & Mock SMS (Week 4):**
   * Open **Time Series Ingestion**: submit a telemetry spike (`88.5°C`) via `POST /api/telemetry/ingest` and watch **Persisted Documents** increment in the `telemetry_readings` Time-Series storage panel.
   * Open **Alert Actions & Rules**: click **Test Web Audio Alarm** (880Hz/1175Hz two-tone siren), **Test Webhook POST** (`HTTP 200`), and **Test Mock SMS** (`SM...` Twilio receipt).
   * Open **Audit & Stream Logs**: filter live operational traces and click **Export CSV**.
