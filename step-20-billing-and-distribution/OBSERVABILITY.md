# GearStock Step 18 observability

## Enabled telemetry

The Step 18 Worker enables Workers Logs and Traces in wrangler.jsonc. The configured head sampling rate is 100%, which is appropriate for a low-volume staging/test deployment. Cloudflare automatically traces Worker invocations and supported platform operations. The application adds nested custom spans for MCP tool callbacks, tenant PostgreSQL transactions, Queue batches, scheduled event-outbox publication, sales-report Workflow executions and CompanyEvents Durable Object alarms.

Spans use Cloudflare's tracing.enterSpan API. They nest under the active invocation and end when their callback settles. Span attributes are filtered by sensitive-name patterns; raw tool arguments, CSV content, customer/product text, OAuth and confirmation tokens, passwords, email addresses and exception messages are not attached.

## Structured logs

Each completed MCP tool writes a structured log with event, tool_name, user_id, org_id, duration_ms, outcome and error_type. The same metadata is stored in the D1 audit table. Do not add raw arguments or exception messages.

## Where to look

1. Cloudflare Dashboard -> Workers & Pages -> learn-mcp-step-18 -> Observability.
2. Use Logs to filter event = gearstock.mcp_tool.completed, then group by tool_name or outcome.
3. Use Traces to open a Worker invocation and inspect nested MCP tool, Neon transaction, Queue, Workflow and Durable Object spans.
4. Correlate the D1 audit row with tool name, user/company IDs and timestamp. The log omits raw inputs and exception messages by design.
5. Use Worker metrics for request volume, errors, CPU and duration. Query structured tool logs for tool-level counts and duration distributions.

Queue and Workflow work runs in separate invocations. Use carried request/job IDs to correlate log records. Cloudflare trace parentage is not claimed to propagate automatically across those invocation boundaries.

## Sampling and cost

A 100% sampling rate is suitable for a small test environment, not a permanent high-volume production default. Review account observability ingestion and retention before higher traffic. Lower head_sampling_rate when trace/log volume grows.

## References

- https://developers.cloudflare.com/workers/observability/traces/custom-spans/
- https://developers.cloudflare.com/workers/observability/logs/workers-logs/
- https://developers.cloudflare.com/workers/observability/traces/

## Local CI test mode

Vitest sets `remoteBindings: false` so CI runs the Worker runtime locally and does not need a Cloudflare API token. Remote-only bindings such as Workers AI must be mocked in offline tests; live model calls belong in the separately controlled retrieval evaluation, not the standard Vitest suite.
