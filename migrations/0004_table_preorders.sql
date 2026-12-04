ALTER TABLE orders ADD COLUMN scheduled_for TEXT CHECK (scheduled_for IS NULL OR mode = 'table');
