CREATE TABLE menu_photos (
  target TEXT PRIMARY KEY,
  content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  data BLOB NOT NULL,
  revision TEXT NOT NULL
) STRICT;
