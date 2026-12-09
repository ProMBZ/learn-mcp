CREATE SCHEMA IF NOT EXISTS staging;

CREATE TABLE IF NOT EXISTS staging.flat_sales (
  source_row INTEGER NOT NULL,
  org_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  order_date DATE NOT NULL,
  status TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_city TEXT NOT NULL,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  category_name TEXT NOT NULL,
  catalog_price NUMERIC(12,2) NOT NULL CHECK (catalog_price >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
  product_names_cell TEXT NOT NULL,
  PRIMARY KEY (org_id, source_row)
);

INSERT INTO staging.flat_sales (
  source_row, org_id, order_id, order_date, status,
  customer_id, customer_name, customer_email, customer_city,
  product_id, product_name, category_name, catalog_price,
  quantity, unit_price, product_names_cell
) VALUES
  (1,'demo-org','order-001','2026-01-08','completed','cust-001','Maya Chen','maya@example.test','Brooklyn','prod-001','Ceramic brake pads','Brakes',74.00,1,69.00,'Ceramic brake pads; Brake fluid'),
  (2,'demo-org','order-001','2026-01-08','completed','cust-001','Maya Chen','maya@example.test','Brooklyn','prod-005','DOT 4 brake fluid','Fluids',12.00,2,10.50,'Ceramic brake pads; Brake fluid'),
  (3,'demo-org','order-002','2026-01-19','open','cust-002','Andre Lewis','andre@example.test','Queens','prod-002','Oil filter','Filters',9.50,4,9.50,'Oil filter'),
  (4,'demo-org','order-003','2026-02-02','completed','cust-003','Priya Shah','priya@example.test','Bronx','prod-003','Cabin air filter','Filters',21.00,2,19.00,'Cabin air filter'),
  (5,'demo-org','order-004','2026-02-10','completed','cust-001','Maya Chen','maya@example.test','Brooklyn','prod-004','AGM battery','Electrical',185.00,1,179.00,'AGM battery'),
  (6,'demo-org','order-005','2026-02-18','cancelled','cust-004','Noah Rivera','noah@example.test','Staten Island','prod-006','Synthetic oil 5W-30','Fluids',31.00,3,29.00,'Synthetic oil 5W-30; Oil filter'),
  (7,'demo-org','order-006','2026-03-04','completed','cust-002','Andre Lewis','andre@example.test','Queens','prod-001','Ceramic brake pads','Brakes',74.00,2,70.00,'Ceramic brake pads'),
  (8,'demo-org','order-007','2026-03-11','open','cust-005','Elena Brooks','elena@example.test','Manhattan','prod-007','Wiper blade set','Visibility',28.00,2,25.00,'Wiper blade set'),
  (9,'demo-org','order-008','2026-03-14','completed','cust-003','Priya Shah','priya@example.test','Bronx','prod-002','Oil filter','Filters',9.50,6,8.75,'Oil filter; Drain plug'),
  (10,'demo-org','order-009','2026-03-20','completed','cust-006','Sam Taylor','sam@example.test','Brooklyn','prod-008','Wheel bearing','Chassis',96.00,1,92.00,'Wheel bearing'),
  (11,'demo-org','order-010','2026-04-02','completed','cust-004','Noah Rivera','noah@example.test','Staten Island','prod-006','Synthetic oil 5W-30','Fluids',31.00,5,28.50,'Synthetic oil 5W-30'),
  (12,'demo-org','order-011','2026-04-13','completed','cust-001','Maya Chen','maya@example.test','Jersey City','prod-005','DOT 4 brake fluid','Fluids',12.00,4,10.00,'DOT 4 brake fluid'),
  (13,'demo-org','order-012','2026-04-17','open','cust-002','Andre Lewis','andre@example.test','Queens','prod-004','AGM battery','Electrical',185.00,1,175.00,'AGM battery'),
  (14,'demo-org','order-013','2026-05-03','completed','cust-005','Elena Brooks','elena@example.test','Manhattan','prod-003','Cabin air filter','Filters',21.00,3,18.50,'Cabin air filter'),
  (15,'demo-org','order-014','2026-05-22','completed','cust-006','Sam Taylor','sam@example.test','Brooklyn','prod-007','Wiper blade set','Visibility',28.00,1,24.00,'Wiper blade set; Washer fluid')
ON CONFLICT (org_id, source_row) DO NOTHING;

