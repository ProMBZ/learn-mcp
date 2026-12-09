# Step 21 observability

GearStock emits operational traces without copying inventory, supplier, payment or note contents into logs.

## Trace contract

The request span records only bounded operational fields:

- `tool_name`
- authenticated `org_id` and `user_id` identifiers, when available
- current role
- duration
- outcome (`ok`, `denied`, `validation_error` or `failure`)
- stable error category, never a secret or raw database message
- request ID for correlation

Part names, descriptions, supplier messages, PO notes, prices, payment details, access tokens, confirmation state and database URLs are deliberately excluded. Business values are data, not log instructions.

## Where to inspect

1. Use the Cloudflare Worker Logs/Traces view for the selected environment.
2. Filter by the request ID returned by the MCP response or by `tool_name` and outcome.
3. Compare production and staging separately; do not combine environments in a shared dashboard.
4. For local checks, run the architecture and test commands from the step folder and retain the command output with the submission evidence.

## Operational limits

Observability is currently intended for debugging and audit correlation, not as a business-data export. A trace showing a successful tool call does not prove that the caller was allowed to see another tenant: that property belongs to the OAuth membership check and database RLS tests.
