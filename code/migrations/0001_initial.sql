CREATE TABLE settings (id INTEGER PRIMARY KEY CHECK(id = 1), config TEXT NOT NULL);
CREATE TABLE completions (date TEXT NOT NULL, task_id TEXT NOT NULL, done INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY(date, task_id));
CREATE TABLE subscriptions (id TEXT PRIMARY KEY, subscription TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE deliveries (date TEXT NOT NULL, section_id TEXT NOT NULL, subscription_id TEXT NOT NULL, status TEXT NOT NULL, attempted_at INTEGER NOT NULL, PRIMARY KEY(date, section_id, subscription_id));
CREATE TABLE sessions (hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
CREATE TABLE login_limits (ip TEXT PRIMARY KEY, attempts INTEGER NOT NULL, reset_at INTEGER NOT NULL);
