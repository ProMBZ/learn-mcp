# GearStock sales data model

The source-of-truth data is the staged spreadsheet in \`staging.flat_sales\`. It is intentionally denormalized so the anomalies are visible. The normalized model is:

- \`customers(org_id, customer_id)\`: customer facts are stored once per company.
- \`categories(org_id, category_id)\`: product categories.
- \`products(org_id, product_id)\`: product catalogue and current list price.
- \`orders(org_id, order_id)\`: the order header and its customer.
- \`order_items(org_id, order_id, line_no)\`: one product/quantity/sale-price line.

Every primary and foreign key includes \`org_id\`. A product or order in one company therefore cannot be referenced by another company's row, even before row-level security arrives in step 6.

\`unit_price\` deliberately lives on \`order_items\`, although catalogue price lives on \`products\`. It records the price the customer actually agreed to at the time of sale; changing the current catalogue price must not rewrite old invoices.

The source rows also keep \`product_names_cell\` with a semicolon-separated value in selected rows. That violates 1NF: one cell contains more than one fact. The normalized rows store one product per order line.

The demo row for Maya Chen contains two different cities in the flat table. That is an intentional update anomaly for the comparison tool to expose. The first normalized customer row selects one source city; the staging anomaly remains visible and should be corrected at the source rather than silently guessed.