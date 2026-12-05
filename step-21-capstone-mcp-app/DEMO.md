# GearStock three-minute demo script

**Demo data only.** Use a dedicated non-production Neon branch and two synthetic shop accounts. Never display a real shop's supplier terms or credentials.

1. **Sign in and select a shop (20 seconds).** Connect from Claude or ChatGPT, sign in and select the synthetic shop. Explain that the token binds the session to one company.
2. **Find a part (25 seconds).** Ask for a specific SKU. Show the parts screen and read on-hand, reserved, incoming and available quantities.
3. **Check low stock (35 seconds).** Ask what needs replenishment. Show the reorder review; explain how incoming stock and reservations affect recommended quantities. Point out that supplier prices and availability are manually maintained references.
4. **Create a draft (30 seconds).** Ask for a draft purchase order with an example quantity. Show the confirmation request and draft PO. State clearly that nothing has been sent to a supplier.
5. **Show manager control (35 seconds).** Switch to a staff user and attempt approval; show the server denial. Switch to the manager and approve the same draft after explicit confirmation.
6. **Receive a partial delivery (25 seconds).** Record a smaller quantity than ordered. Show on-hand rising, incoming decreasing and the PO moving to partially received.
7. **Close on limits (10 seconds).** Show the inventory summary. State that this first version does not transmit supplier orders, make payments, import a historical catalogue or track multiple stock locations.
