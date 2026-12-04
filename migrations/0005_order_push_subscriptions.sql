CREATE TABLE order_push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  vapid_key TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  expires_at INTEGER
) STRICT;

CREATE INDEX order_push_vapid_key ON order_push_subscriptions (vapid_key);
