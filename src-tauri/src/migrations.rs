use tauri_plugin_sql::{Migration, MigrationKind};

pub fn get_migrations() -> Vec<Migration> {
    vec![Migration {
        version: 1,
        description: "create_initial_schema",
        sql: r#"
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS accounts (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                type TEXT NOT NULL CHECK (type IN ('card', 'wallet', 'e_wallet')),
                total_balance INTEGER NOT NULL DEFAULT 0,
                maintaining_balance INTEGER NOT NULL DEFAULT 0 CHECK (maintaining_balance >= 0),
                visual_color TEXT NOT NULL DEFAULT '#1e293b',
                visual_icon TEXT NOT NULL DEFAULT 'credit-card',
                issuer TEXT NOT NULL DEFAULT '',
                is_archived INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS categories (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL UNIQUE,
                icon TEXT NOT NULL DEFAULT 'tag',
                color TEXT NOT NULL DEFAULT '#64748b',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS account_allocations (
                id TEXT PRIMARY KEY,
                account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
                target_percent REAL NOT NULL DEFAULT 0 CHECK (target_percent >= 0 AND target_percent <= 100),
                allocated_amount INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT NOT NULL DEFAULT (datetime('now')),
                UNIQUE(account_id, category_id)
            );

            CREATE TABLE IF NOT EXISTS transactions (
                id TEXT PRIMARY KEY,
                type TEXT NOT NULL CHECK (type IN ('income', 'expense', 'transfer')),
                account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                to_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
                category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
                to_category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
                amount INTEGER NOT NULL CHECK (amount > 0),
                note TEXT NOT NULL DEFAULT '',
                occurred_at TEXT NOT NULL DEFAULT (datetime('now')),
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            INSERT OR IGNORE INTO settings (key, value) VALUES ('currency', 'PHP');
            INSERT OR IGNORE INTO settings (key, value) VALUES ('theme', 'system');

            CREATE INDEX IF NOT EXISTS idx_allocations_account ON account_allocations(account_id);
            CREATE INDEX IF NOT EXISTS idx_transactions_account ON transactions(account_id);
            CREATE INDEX IF NOT EXISTS idx_transactions_occurred ON transactions(occurred_at DESC);
            CREATE INDEX IF NOT EXISTS idx_transactions_category ON transactions(category_id);
        "#,
        kind: MigrationKind::Up,
    },
    Migration {
        version: 2,
        description: "add_card_network_to_accounts",
        sql: r#"
            ALTER TABLE accounts ADD COLUMN card_network TEXT NOT NULL DEFAULT 'none'
                CHECK (card_network IN ('visa', 'mastercard', 'none'));
        "#,
        kind: MigrationKind::Up,
    },
    Migration {
        version: 3,
        description: "add_split_json_to_transactions",
        sql: r#"
            ALTER TABLE transactions ADD COLUMN split_json TEXT NOT NULL DEFAULT '{}';
        "#,
        kind: MigrationKind::Up,
    },
    Migration {
        version: 4,
        description: "create_recurring_transactions",
        sql: r#"
            CREATE TABLE IF NOT EXISTS recurring_transactions (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
                account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
                amount INTEGER NOT NULL CHECK (amount > 0),
                cadence TEXT NOT NULL CHECK (cadence IN ('weekly', 'biweekly', 'monthly')),
                next_due_date TEXT NOT NULL,
                is_active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            CREATE INDEX IF NOT EXISTS idx_recurring_due ON recurring_transactions(next_due_date ASC);
        "#,
        kind: MigrationKind::Up,
    }]
}
