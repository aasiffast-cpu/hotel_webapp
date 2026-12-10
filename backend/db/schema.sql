CREATE TABLE IF NOT EXISTS app_migrations (
  name TEXT PRIMARY KEY,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL,
  account_status TEXT NOT NULL,
  data JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS hotels (
  id TEXT PRIMARY KEY,
  owner_id TEXT,
  approval_status TEXT,
  is_active BOOLEAN,
  data JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS menu_items (
  id TEXT PRIMARY KEY,
  hotel_id TEXT,
  category TEXT,
  is_available BOOLEAN,
  data JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS restaurant_tables (
  id TEXT PRIMARY KEY,
  hotel_id TEXT,
  table_number TEXT,
  status TEXT,
  data JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  hotel_id TEXT,
  consumer_id TEXT,
  status TEXT,
  created_at TIMESTAMPTZ,
  data JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS reservations (
  id TEXT PRIMARY KEY,
  hotel_id TEXT,
  consumer_id TEXT,
  table_id TEXT,
  status TEXT,
  reservation_at TIMESTAMPTZ,
  data JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  order_id TEXT,
  consumer_id TEXT,
  hotel_id TEXT,
  status TEXT,
  amount NUMERIC(12, 2),
  data JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS hotels_owner_id_idx ON hotels (owner_id);
CREATE INDEX IF NOT EXISTS menu_items_hotel_id_idx ON menu_items (hotel_id);
CREATE INDEX IF NOT EXISTS restaurant_tables_hotel_id_idx ON restaurant_tables (hotel_id);
CREATE INDEX IF NOT EXISTS orders_consumer_id_idx ON orders (consumer_id);
CREATE INDEX IF NOT EXISTS orders_hotel_id_idx ON orders (hotel_id);
CREATE INDEX IF NOT EXISTS reservations_consumer_id_idx ON reservations (consumer_id);
CREATE INDEX IF NOT EXISTS reservations_hotel_id_idx ON reservations (hotel_id);
CREATE INDEX IF NOT EXISTS payments_order_id_idx ON payments (order_id);
