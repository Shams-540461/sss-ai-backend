-- SSS Instagram Automation Database Schema
-- Migration: 0001_instagram_schema.sql
-- Compatible with Cloudflare D1 (SQLite)

-- Instagram accounts (Unified Login / Business Login)
CREATE TABLE instagram_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id TEXT NOT NULL,
    ig_user_id TEXT NOT NULL UNIQUE,
    ig_username TEXT NOT NULL,
    account_type TEXT NOT NULL CHECK (account_type IN ('business','creator')),
    access_token_encrypted TEXT NOT NULL,
    token_expires_at INTEGER NOT NULL,
    business_portfolio_id TEXT,
    status TEXT DEFAULT 'active' CHECK (status IN ('active','expired','revoked')),
    created_at INTEGER DEFAULT (unixepoch()*1000),
    updated_at INTEGER DEFAULT (unixepoch()*1000)
);

-- Content queue with approval enforcement
CREATE TABLE content_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER NOT NULL REFERENCES instagram_accounts(id),
    content_type TEXT NOT NULL CHECK (content_type IN ('post','reel','carousel','story')),
    media_urls TEXT NOT NULL,
    caption TEXT,
    hashtags TEXT,
    scheduled_for INTEGER,
    status TEXT DEFAULT 'draft' CHECK (status IN ('draft','pending_approval','approved','rejected','publishing','published','failed')),
    ai_generated BOOLEAN DEFAULT 0,
    generation_prompt TEXT,
    approval_approved_by TEXT,
    approval_approved_at INTEGER,
    approval_content_hash TEXT,
    approval_signature TEXT,
    published_at INTEGER,
    meta_media_id TEXT,
    error_message TEXT,
    created_at INTEGER DEFAULT (unixepoch()*1000),
    updated_at INTEGER DEFAULT (unixepoch()*1000)
);

-- Content calendar
CREATE TABLE content_calendar (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER NOT NULL REFERENCES instagram_accounts(id),
    title TEXT NOT NULL,
    description TEXT,
    content_type TEXT NOT NULL CHECK (content_type IN ('post','reel','carousel','story')),
    scheduled_for INTEGER NOT NULL,
    recurrence TEXT DEFAULT 'none',
    status TEXT DEFAULT 'planned' CHECK (status IN ('planned','in_progress','ready','published','skipped')),
    linked_content_id INTEGER REFERENCES content_queue(id),
    created_at INTEGER DEFAULT (unixepoch()*1000),
    updated_at INTEGER DEFAULT (unixepoch()*1000)
);

-- Comment moderation
CREATE TABLE comment_moderation (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER NOT NULL REFERENCES instagram_accounts(id),
    meta_comment_id TEXT NOT NULL UNIQUE,
    media_id TEXT NOT NULL,
    author_username TEXT NOT NULL,
    author_id TEXT NOT NULL,
    text TEXT NOT NULL,
    sentiment TEXT CHECK (sentiment IN ('positive','neutral','negative','spam')),
    action TEXT DEFAULT 'pending' CHECK (action IN ('pending','approve','hide','delete','report')),
    actioned_by TEXT,
    actioned_at INTEGER,
    created_at INTEGER DEFAULT (unixepoch()*1000)
);

-- Audit log (append-only)
CREATE TABLE audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_type TEXT NOT NULL CHECK (actor_type IN ('owner','system','ai')),
    actor_id TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id INTEGER NOT NULL,
    details TEXT,
    ip_address TEXT,
    created_at INTEGER DEFAULT (unixepoch()*1000)
);

-- Indexes
CREATE INDEX idx_content_queue_account_status ON content_queue(account_id, status);
CREATE INDEX idx_content_queue_scheduled ON content_queue(scheduled_for) WHERE status IN ('approved','publishing');
CREATE INDEX idx_calendar_account_date ON content_calendar(account_id, scheduled_for);
CREATE INDEX idx_comments_account_status ON comment_moderation(account_id, action);
CREATE INDEX idx_audit_entity ON audit_log(entity_type, entity_id);
CREATE INDEX idx_instagram_accounts_owner ON instagram_accounts(owner_id);
CREATE INDEX idx_instagram_accounts_status ON instagram_accounts(status);