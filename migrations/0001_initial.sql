CREATE TABLE menu_options (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  variant TEXT NOT NULL,
  price INTEGER CHECK (price IS NULL OR price >= 0),
  available INTEGER NOT NULL DEFAULT 1 CHECK (available IN (0, 1)),
  position INTEGER NOT NULL,
  image TEXT,
  description TEXT
);

CREATE TABLE orders (
  code TEXT PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  mode TEXT NOT NULL CHECK (mode IN ('table', 'delivery')),
  status TEXT NOT NULL DEFAULT 'received',
  name TEXT NOT NULL,
  phone TEXT,
  location TEXT NOT NULL,
  notes TEXT,
  items TEXT NOT NULL,
  subtotal INTEGER NOT NULL,
  delivery_fee INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX orders_by_created ON orders (created_at DESC);
CREATE INDEX orders_by_status_created ON orders (status, created_at DESC);

CREATE TABLE enquiries (
  code TEXT PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'received',
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  occasion TEXT NOT NULL,
  event_date TEXT NOT NULL,
  event_time TEXT NOT NULL,
  guests INTEGER NOT NULL,
  notes TEXT,
  quote_amount INTEGER,
  quote_details TEXT,
  revision INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX enquiries_by_created ON enquiries (created_at DESC);
CREATE INDEX enquiries_by_status_created ON enquiries (status, created_at DESC);
