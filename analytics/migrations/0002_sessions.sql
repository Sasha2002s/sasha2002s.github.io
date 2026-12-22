-- Additive: old daily metric rows and historical aggregates remain unchanged.
CREATE TABLE IF NOT EXISTS session_state (
  day TEXT NOT NULL,
  id TEXT NOT NULL,
  last_seen INTEGER NOT NULL,
  pageviews INTEGER NOT NULL,
  seconds INTEGER NOT NULL,
  engaged INTEGER NOT NULL,
  PRIMARY KEY(day,id)
);
CREATE TABLE IF NOT EXISTS consent_browsers (
  day TEXT NOT NULL,
  id TEXT NOT NULL,
  PRIMARY KEY(day,id)
);
CREATE TABLE IF NOT EXISTS analytics_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT OR IGNORE INTO analytics_meta(key,value) VALUES ('enhanced_since',strftime('%Y-%m-%d','now'));
