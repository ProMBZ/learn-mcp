import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@modelcontextprotocol/ext-apps";
import "./styles.css";

type ReportStatus = {
  runId?: string;
  status?: string;
  stage?: string;
  error?: string | null;
  reportId?: string | null;
  report?: {
    currency?: string;
    totals?: { revenue?: number; orders?: number; units?: number };
  } | null;
};

function TaskStatus() {
  const [app] = useState(() => new App({ name: "GearStock Report Task Status", version: "1.0.0" }));
  const [runId, setRunId] = useState("");
  const [data, setData] = useState<ReportStatus | null>(null);
  const [message, setMessage] = useState("Start a report or enter an existing report ID.");
  const [busy, setBusy] = useState(false);

  async function load(id: string) {
    if (!id) return;
    setBusy(true);
    try {
      const result = await app.callServerTool({ name: "get_report_status", arguments: { runId: id } });
      const payload = result.structuredContent as ReportStatus | undefined;
      if (payload && typeof payload.status === "string") {
        setData(payload);
        setMessage("");
      } else {
        setMessage(result.content?.find((item) => item.type === "text")?.text ?? "No report status returned.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load the report.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    app.ontoolresult = (result) => {
      const payload = result.structuredContent as ReportStatus | undefined;
      const taskId = (result as unknown as { taskId?: string }).taskId;
      const id = payload?.runId ?? taskId;
      if (id) {
        setRunId(id);
        if (payload?.stage) setData(payload);
        else void load(id);
      }
    };
    app.connect().catch((error: unknown) => {
      setMessage(error instanceof Error ? error.message : "Could not connect to the host.");
    });
  }, [app]);

  useEffect(() => {
    if (!runId) return;
    const timer = window.setInterval(() => void load(runId), 4000);
    return () => window.clearInterval(timer);
  }, [runId]);

  async function confirm(confirmed: boolean) {
    if (!runId) return;
    setBusy(true);
    try {
      await app.callServerTool({ name: "confirm_report_period", arguments: { runId, confirmed } });
      await load(runId);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not submit confirmation.");
      setBusy(false);
    }
  }

  async function approve() {
    if (!runId) return;
    setBusy(true);
    try {
      await app.callServerTool({ name: "approve_report", arguments: { runId } });
      await load(runId);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not submit approval.");
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>Sales report task</h1>
      <p>Track the durable report Workflow, confirm long periods, and review publication status.</p>
      <div className="toolbar">
        <input aria-label="Report ID" placeholder="Report or task ID" value={runId} onChange={(event) => setRunId(event.target.value)} />
        <button disabled={busy || !runId} onClick={() => void load(runId)}>Refresh</button>
      </div>
      {data ? (
        <section className="task-card">
          <div className="summary"><strong>{(data.status ?? "unknown").replaceAll("_", " ")}</strong><span>{data.stage ?? ""}</span></div>
          {data.error ? <p role="alert">{data.error}</p> : null}
          {data.status === "awaiting_confirmation" ? (
            <div className="toolbar">
              <button disabled={busy} onClick={() => void confirm(true)}>Confirm long period</button>
              <button disabled={busy} onClick={() => void confirm(false)}>Cancel report</button>
            </div>
          ) : null}
          {data.status === "awaiting_approval" ? <button disabled={busy} onClick={() => void approve()}>Approve and publish</button> : null}
          {data.report ? (
            <div className="summary report-summary">
              <span>{data.report.totals?.orders ?? 0} orders</span>
              <span>{data.report.totals?.units ?? 0} units</span>
              <strong>{data.report.currency ?? "USD"} {Number(data.report.totals?.revenue ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
            </div>
          ) : null}
        </section>
      ) : <p>{message}</p>}
      {busy ? <p>Refreshing report status…</p> : null}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<TaskStatus />);
