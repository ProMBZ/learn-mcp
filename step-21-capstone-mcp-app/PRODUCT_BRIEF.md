# GearStock — Product Brief

**Working product name:** GearStock  
**Product category:** AI-native inventory and purchasing copilot  
**Initial target market:** Independent automotive repair shops in the United States, beginning with New York for discovery  
**Delivery model:** Multi-tenant remote MCP application, used from Claude and ChatGPT

## 1. Product thesis

GearStock helps an independent repair shop understand what parts and consumables it has, identify what needs replenishment, manage supplier information and prepare purchase orders through natural-language conversations and interactive MCP App screens.

It is an inventory and purchasing product, not a complete shop-management or repair-order platform.

## 2. Primary users

- **Shop staff:** view parts, check stock, record permitted stock movements and prepare purchase-order drafts.
- **Shop manager / owner:** all staff capabilities plus supplier management, reorder policy changes, purchase-order approval and inventory reporting.

The application must enforce roles on the server. A UI-only disabled button is not an authorization control.

## 3. Core workflows

1. Find a part by SKU, name, manufacturer or fitment reference.
2. View on-hand, reserved, incoming and reorder-threshold quantities.
3. Record a stock receipt, usage or count adjustment with a reason.
4. Compare supplier price, availability and lead time.
5. Identify items below reorder thresholds and explain the suggested quantity.
6. Prepare a purchase-order draft for a selected supplier.
7. Require an authorized manager to approve the draft.
8. Record receiving against an approved purchase order and update the stock ledger.
9. Review inventory valuation, low-stock items and purchasing activity.

## 4. Initial business entities

- Company / shop tenant
- User and role (provided by the bootcamp auth foundation)
- Part / SKU
- Inventory location (only if discovery confirms multiple bins or locations are needed)
- Stock balance
- Stock movement / adjustment
- Supplier
- Supplier part and price / lead-time reference
- Purchase order
- Purchase-order line
- Approval record

Use the simplest normalized relational model that meets the actual shop workflow. Do not add catalog complexity, vehicle fitment data, barcode scanning, multi-location stock or external supplier integrations without evidence that the target customer needs them.

## 5. Initial MCP capabilities

Candidate tools to refine during Step 21 design:

- `search_parts`
- `get_stock_levels`
- `record_stock_movement`
- `list_suppliers`
- `suggest_reorders`
- `create_purchase_order_draft`
- `get_purchase_order`
- `approve_purchase_order`
- `receive_purchase_order`
- `get_inventory_summary`

Every read and write must derive the tenant from verified authentication context. A tool argument must never be trusted to select another company.

## 6. Interactive MCP App screens

- Parts and stock table
- Reorder review and purchase-order draft form
- Purchase-order detail / approval card
- Inventory KPI dashboard

The AI host chooses an appropriate screen based on user intent. The same core operations must remain available through plain MCP tools if a client does not render a particular extension.

## 7. Two planned capstone extras

1. **Resources and prompts:** company-scoped supplier terms, catalog references and a weekly stock-review prompt. This is useful because staff need a stable reference source and a repeatable review workflow.
2. **Skills over MCP:** a `weekly-reorder-review` skill describing how to inspect low stock, compare supplier options, prepare a draft and explain each recommendation. Plain-tool fallback is required for clients that do not support the Skills extension.

For each extra, document its actual need, why a simpler option is insufficient and its operating cost. Do not implement an extra merely to increase the technology count.

## 8. Explicitly out of scope for the first version

- Full shop-management software
- Repair orders, labor scheduling and technician time tracking
- Customer CRM, invoicing and payment processing
- Direct payment to parts suppliers
- Automatic purchase-order transmission to supplier portals
- Live supplier marketplace integrations
- Vehicle diagnosis or repair recommendations
- AI-generated inventory writes without a user-authorized tool call and required confirmation

## 9. Discovery questions that must be answered

These are assumptions, not facts about every repair shop. Validate them with a real shop owner or manager before the capstone is finalized.

1. Which categories of parts and consumables are physically stocked versus ordered for a specific repair?
2. How are on-hand quantities recorded today: shop software, spreadsheets, paper or memory?
3. How often are stock counts updated, and who can change them?
4. How are suppliers selected: preferred supplier, price, availability, delivery time or warranty?
5. What does purchase-order approval look like, and who is allowed to approve?
6. Are there multiple stockrooms, shelves or locations that need separate balances?
7. Which existing shop-management, accounting or parts-catalog systems must integrate?
8. What is the financial or operational cost of a stock-out or incorrect order?

## 10. Validation status

No customer interview has been conducted for this brief yet. The first real interview must replace these assumptions with the shop's actual language, workflow and acceptance criteria. Do not present this draft as customer-validated.

## 11. Commercial hypothesis

Initial positioning: a focused AI inventory and purchasing copilot for independent shops that want faster stock checks and more controlled replenishment without replacing their existing shop-management platform.

Pricing is **not set**. Establish value, workflow frequency, current software spend, supplier behavior and willingness to pay during discovery before writing a price into the final client proposal.
