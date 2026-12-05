# GearStock pilot client discovery and acceptance record

**Status:** no customer interview has been conducted. This document is a template and a test plan, not a claim of client validation.

## Intended customer

Independent automotive repair shop in the United States. Initial discovery focus: New York City area. The shop's actual size, parts categories, current software and purchasing workflow are unknown until interviewed.

## 30-minute discovery agenda

1. How do you record parts and consumables today?
2. Which items are stocked and which are ordered per repair?
3. Who performs stock counts and who may adjust quantities?
4. How do you choose between suppliers: price, availability, delivery time, warranty or preferred relationship?
5. Who approves a purchase and at what value threshold?
6. What are the consequences of a stock-out, duplicate purchase or incorrect count?
7. Which shop-management or accounting system already owns this data?
8. Would a separate stock copilot fit beside that system, and what would make it worth paying for?

## Assumptions to validate

- A single stock location is enough for the first pilot.
- One shop uses a shared parts catalogue and a small supplier list.
- A manager wants to approve replenishment before any external order is placed.
- Supplier price and availability can initially be entered and refreshed manually.
- Staff would benefit from natural-language lookup and a clear stock table.

## Pilot scope

Included: SKU catalogue, on-hand/reserved/incoming balances, stock movements with reasons, manually maintained supplier offers, low-stock suggestions, internal purchase-order drafts, manager approval, receiving records and inventory summary.

Not included: repair orders, invoicing, payments, vehicle fitment, barcode scanning, multiple stockrooms, live supplier API integrations, automatic supplier email/order transmission or historical migration without a separate quote.

## Pricing hypothesis

Initial pilot subscription hypothesis: **US$99 per shop per month**, with data cleanup/onboarding quoted separately. This is not a final offer; validate willingness to pay against current software spend, order frequency, stock-out cost and saved staff time.

## Customer interview notes

- Interview date: pending
- Shop name: pending
- Interviewee and role: pending
- Current stock process: pending
- Current supplier process: pending
- Main pain point in the customer's words: pending
- Existing systems / integrations: pending
- Required workflow changes: pending
- Willingness-to-pay evidence: pending
- Follow-up owner and date: pending

## Acceptance tests for the shop to run

All tests are **pending** until a real shop user performs them. Do not mark any as passed from automated CI alone.

| ID | Customer-facing acceptance test | Expected result | Status |
| --- | --- | --- | --- |
| AT-01 | Staff searches a SKU and opens the stock table | Correct tenant's part and quantities appear | Pending |
| AT-02 | Staff records a physical count adjustment with a reason | On-hand and stock movement ledger update atomically | Pending |
| AT-03 | Manager reviews low stock and prepares a purchase draft | Reorder quantity includes reserved and incoming stock; draft is not transmitted | Pending |
| AT-04 | Staff attempts to approve the draft | Server rejects the action; manager approval is required | Pending |
| AT-05 | Manager approves, then staff records a partial delivery | Incoming falls, on-hand rises, received quantity and PO status update consistently | Pending |

## Demo feedback and sign-off

- Demo date: pending
- Screens shown: pending
- What the shop understood immediately: pending
- What caused confusion: pending
- Missing workflow: pending
- Required changes before pilot: pending
- Acceptance sign-off: pending
