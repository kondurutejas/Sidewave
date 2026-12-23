CREATE TABLE IF NOT EXISTS circles (
  id TEXT PRIMARY KEY,
  name TEXT,
  code TEXT UNIQUE
);
CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  token TEXT UNIQUE,
  name TEXT,
  circle TEXT,
  role TEXT NOT NULL DEFAULT 'speaker'
);
CREATE TABLE IF NOT EXISTS live (
  id TEXT PRIMARY KEY,
  member TEXT UNIQUE,
  seen INTEGER,
  room TEXT
);
CREATE INDEX IF NOT EXISTS members_circle ON members(circle);
