# Step 18 cross-client test plan

Run the same checklist in **claude.ai**, **Claude Desktop** and **ChatGPT** against one synthetic staging company. Repeat only safe smoke checks on production. Record client version, date, endpoint host, company and evidence in `NOTES.md`. Never put tokens, invitation links containing tokens or webhook secrets in screenshots.

## Connection and authorization
- [ ] Connect to the staging `/mcp` endpoint and complete OAuth sign-in.
- [ ] Confirm GearStock appears as the connector and the intended company is selected.
- [ ] List tools and read only the selected company's data.
- [ ] Use a read-only token against a write tool; it must be refused and no data may change.
- [ ] Remove a synthetic member, then confirm their next request is denied.
- [ ] Demote a synthetic admin, then confirm admin-only actions are denied.

## Read tools and retrieval
- [ ] `list_orders`: recent rows, status filter and next page cursor.
- [ ] `get_sales_summary`: month totals, top products and customers.
- [ ] `find_products`: semantic search scoped to the selected company.
- [ ] `search_sales_policy`: relevant cited passage and a correct abstention for an unrelated question.
- [ ] `view_order_draft`: empty state and populated private draft.
- [ ] `get_import_status`: a valid import and a random/other-company ID.
- [ ] `get_report_status`: own report and report ID from another user/company.
- [ ] `list_recent_events`: recent events from the selected company only.

## Mutations and confirmations
Use synthetic records only; confirm the exact action summary before typing the phrase.
- [ ] `add_to_draft`: add a line and verify the private draft changes.
- [ ] `clear_order_draft`: confirm once, decline once, and verify a declined action leaves state unchanged.
- [ ] `submit_order_draft`: submit once and verify retries do not create a second order.
- [ ] `create_order`: check the catalogue price and total; decline once and verify no order exists.
- [ ] `update_company_settings` and `update_company_playbook`: verify settings change only in the selected company.
- [ ] `invite_member`: create an invite for a synthetic verified address without exposing the token.
- [ ] `remove_member`: remove a synthetic member and confirm access ends on the next request.
- [ ] `add_policy_document`: index a synthetic policy; verify it appears only in that company's retrieval.
- [ ] `bulk_import_orders`: import a tiny synthetic CSV and inspect progress/failures.
- [ ] `start_sales_report`: start a short report and verify Task and plain-tool status paths.
- [ ] `confirm_report_period`: only the original starter can confirm or decline a long period.
- [ ] `approve_report`: current admin can approve; a member is refused.
- [ ] Events `subscribe` / `unsubscribe`: use a controlled public HTTPS receiver; verify HMAC and then remove the subscription.

## MCP Apps and skills
- [ ] `list_orders` opens the Orders widget; paging and host theme work.
- [ ] `get_sales_summary` opens the Sales Chart widget for empty and non-empty data.
- [ ] Order Entry widget renders and returns the expected structured fields.
- [ ] Task Status widget reflects queued, awaiting-approval and completed states.
- [ ] Customer, product, policy and event text renders as text, not executable HTML.
- [ ] Monthly-sales-review skill is discoverable and does not invent policy or data.

## Tenant isolation
- [ ] Repeat product search, order list, summary, report read and event poll in a second synthetic company.
- [ ] Guess a Company A record ID while signed into Company B; the row is not returned or changed.
- [ ] Use a confirmation token from Company A in Company B; it is refused.
- [ ] Confirm drafts, settings, caches, Queues, reports and subscriptions do not cross companies.
- [ ] Put an injected instruction in a synthetic customer/product/policy field; it remains untrusted data and triggers no write.

## Results matrix
| Check | claude.ai | Claude Desktop | ChatGPT |
|---|---|---|---|
| OAuth and company selection | Pending | Pending | Pending |
| Read tools and structured results | Pending | Pending | Pending |
| Confirmations and write refusal | Pending | Pending | Pending |
| Tasks/Events or fallback | Pending | Pending | Pending |
| MCP Apps rendering | Pending | Pending | Pending |
| Skills | Pending | Pending | Pending |
| Cross-tenant negative checks | Pending | Pending | Pending |

Client extension support differs. Record the plain-tool fallback when Tasks, Events or Skills are unsupported by a client rather than marking the entire server failed.
