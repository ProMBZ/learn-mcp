CREATE TABLE IF NOT EXISTS customers (
  org_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  email TEXT NOT NULL,
  city TEXT NOT NULL,
  PRIMARY KEY (org_id, customer_id),
  UNIQUE (org_id, email)
);

CREATE TABLE IF NOT EXISTS categories (
  org_id TEXT NOT NULL,
  category_id TEXT NOT NULL,
  category_name TEXT NOT NULL,
  PRIMARY KEY (org_id, category_id),
  UNIQUE (org_id, category_name)
);

CREATE TABLE IF NOT EXISTS products (
  org_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  category_id TEXT NOT NULL,
  catalog_price NUMERIC(12,2) NOT NULL CHECK (catalog_price >= 0),
  PRIMARY KEY (org_id, product_id),
  UNIQUE (org_id, product_name),
  FOREIGN KEY (org_id, category_id) REFERENCES categories (org_id, category_id)
);

CREATE TABLE IF NOT EXISTS orders (
  org_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  order_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, order_id),
  FOREIGN KEY (org_id, customer_id) REFERENCES customers (org_id, customer_id)
);

CREATE TABLE IF NOT EXISTS order_items (
  org_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  line_no INTEGER NOT NULL CHECK (line_no > 0),
  product_id TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
  PRIMARY KEY (org_id, order_id, line_no),
  FOREIGN KEY (org_id, order_id) REFERENCES orders (org_id, order_id) ON DELETE CASCADE,
  FOREIGN KEY (org_id, product_id) REFERENCES products (org_id, product_id)
);

INSERT INTO customers (org_id, customer_id, customer_name, email, city)
SELECT DISTINCT ON (org_id, customer_id)
  org_id, customer_id, customer_name, customer_email, customer_city
FROM staging.flat_sales
ORDER BY org_id, customer_id, source_row
ON CONFLICT DO NOTHING;

INSERT INTO categories (org_id, category_id, category_name)
SELECT DISTINCT org_id, lower(regexp_replace(category_name, '[^a-zA-Z0-9]+', '-', 'g')), category_name
FROM staging.flat_sales
ON CONFLICT DO NOTHING;

INSERT INTO products (org_id, product_id, product_name, category_id, catalog_price)
SELECT DISTINCT ON (s.org_id, s.product_id)
  s.org_id,
  s.product_id,
  s.product_name,
  lower(regexp_replace(s.category_name, '[^a-zA-Z0-9]+', '-', 'g')),
  s.catalog_price
FROM staging.flat_sales s
ORDER BY s.org_id, s.product_id, s.source_row
ON CONFLICT DO NOTHING;

INSERT INTO orders (org_id, order_id, customer_id, order_date, status)
SELECT DISTINCT ON (org_id, order_id)
  org_id, order_id, customer_id, order_date, status
FROM staging.flat_sales
ORDER BY org_id, order_id, source_row
ON CONFLICT DO NOTHING;

INSERT INTO order_items (org_id, order_id, line_no, product_id, quantity, unit_price)
SELECT
  org_id,
  order_id,
  row_number() OVER (PARTITION BY org_id, order_id ORDER BY source_row)::int,
  product_id,
  quantity,
  unit_price
FROM staging.flat_sales
ON CONFLICT DO NOTHING;
