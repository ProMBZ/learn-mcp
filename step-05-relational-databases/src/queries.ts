export const BUSINESS_QUESTIONS = [
  "monthly_revenue",
  "top_products",
  "best_customers",
  "order_status_counts",
  "average_order_value",
  "sales_by_city",
  "repeat_customers",
  "revenue_by_category",
  "units_sold_by_product",
  "recent_orders",
] as const;

export type BusinessQuestion = (typeof BUSINESS_QUESTIONS)[number];

export function businessQuestionSql(question: BusinessQuestion): string {
  switch (question) {
    case "monthly_revenue":
      return `SELECT date_trunc('month', o.order_date)::date AS month,
        round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS revenue
        FROM orders o JOIN order_items oi USING (org_id, order_id)
        WHERE o.org_id = $1 AND o.order_date >= $2::date AND o.order_date < $3::date
        GROUP BY 1 ORDER BY 1 DESC LIMIT $4`;
    case "top_products":
      return `SELECT p.product_name, sum(oi.quantity)::int AS units_sold,
        round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS revenue
        FROM order_items oi JOIN products p USING (org_id, product_id)
        JOIN orders o USING (org_id, order_id)
        WHERE o.org_id = $1 AND o.order_date >= $2::date AND o.order_date < $3::date
        GROUP BY p.product_id, p.product_name ORDER BY revenue DESC LIMIT $4`;
    case "best_customers":
      return `SELECT c.customer_name, c.email, count(DISTINCT o.order_id)::int AS orders,
        round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS revenue
        FROM customers c JOIN orders o USING (org_id, customer_id)
        JOIN order_items oi USING (org_id, order_id)
        WHERE o.org_id = $1 AND o.order_date >= $2::date AND o.order_date < $3::date
        GROUP BY c.customer_id, c.customer_name, c.email ORDER BY revenue DESC LIMIT $4`;
    case "order_status_counts":
      return `SELECT o.status, count(*)::int AS order_count
        FROM orders o WHERE o.org_id = $1 AND o.order_date >= $2::date AND o.order_date < $3::date
        GROUP BY o.status ORDER BY order_count DESC LIMIT $4`;
    case "average_order_value":
      return `SELECT round(avg(t.order_total)::numeric, 2) AS average_order_value,
        count(*)::int AS order_count FROM (
          SELECT o.order_id, sum(oi.quantity * oi.unit_price) AS order_total
          FROM orders o JOIN order_items oi USING (org_id, order_id)
          WHERE o.org_id = $1 AND o.order_date >= $2::date AND o.order_date < $3::date
          GROUP BY o.order_id
        ) t LIMIT $4`;
    case "sales_by_city":
      return `SELECT c.city, round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS revenue
        FROM customers c JOIN orders o USING (org_id, customer_id)
        JOIN order_items oi USING (org_id, order_id)
        WHERE o.org_id = $1 AND o.order_date >= $2::date AND o.order_date < $3::date
        GROUP BY c.city ORDER BY revenue DESC LIMIT $4`;
    case "repeat_customers":
      return `SELECT c.customer_name, count(DISTINCT o.order_id)::int AS order_count
        FROM customers c JOIN orders o USING (org_id, customer_id)
        WHERE o.org_id = $1 AND o.order_date >= $2::date AND o.order_date < $3::date
        GROUP BY c.customer_id, c.customer_name HAVING count(DISTINCT o.order_id) > 1
        ORDER BY order_count DESC LIMIT $4`;
    case "revenue_by_category":
      return `SELECT cat.category_name, round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS revenue
        FROM categories cat JOIN products p USING (org_id, category_id)
        JOIN order_items oi USING (org_id, product_id)
        JOIN orders o USING (org_id, order_id)
        WHERE o.org_id = $1 AND o.order_date >= $2::date AND o.order_date < $3::date
        GROUP BY cat.category_id, cat.category_name ORDER BY revenue DESC LIMIT $4`;
    case "units_sold_by_product":
      return `SELECT p.product_name, sum(oi.quantity)::int AS units_sold
        FROM products p JOIN order_items oi USING (org_id, product_id)
        JOIN orders o USING (org_id, order_id)
        WHERE o.org_id = $1 AND o.order_date >= $2::date AND o.order_date < $3::date
        GROUP BY p.product_id, p.product_name ORDER BY units_sold DESC LIMIT $4`;
    case "recent_orders":
      return `SELECT o.order_id, o.order_date, o.status, c.customer_name,
        round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS total
        FROM orders o JOIN customers c USING (org_id, customer_id)
        JOIN order_items oi USING (org_id, order_id)
        WHERE o.org_id = $1 AND o.order_date >= $2::date AND o.order_date < $3::date
        GROUP BY o.order_id, o.order_date, o.status, c.customer_name
        ORDER BY o.order_date DESC LIMIT $4`;
    default:
      throw new Error("Unsupported business question. Choose one of the named GearStock questions.");
  }
}