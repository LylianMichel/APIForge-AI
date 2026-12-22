CREATE TABLE IF NOT EXISTS categories (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS apis (
    uid CHAR(64) PRIMARY KEY,
    catalog_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    category_id INTEGER NOT NULL REFERENCES categories(id),
    documentation_url TEXT NOT NULL,
    auth TEXT NOT NULL,
    https BOOLEAN,
    cors TEXT NOT NULL,
    postman_url TEXT,
    additional_links JSONB NOT NULL DEFAULT '[]',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS verifications (
    api_uid CHAR(64) PRIMARY KEY REFERENCES apis(uid),
    pricing TEXT NOT NULL DEFAULT 'unknown'
        CHECK (pricing IN ('free', 'freemium', 'paid', 'unknown')),
    pricing_source TEXT,
    free_quota TEXT,
    documentation_status TEXT NOT NULL DEFAULT 'unknown'
        CHECK (documentation_status IN (
            'online', 'offline', 'restricted', 'unknown'
        )),
    endpoint_status TEXT NOT NULL DEFAULT 'unknown'
        CHECK (endpoint_status IN (
            'online', 'offline', 'restricted', 'unknown'
        )),
    endpoint_url TEXT,
    http_status INTEGER,
    response_time INTEGER,
    checked_at TIMESTAMPTZ,
    executable BOOLEAN NOT NULL DEFAULT FALSE,
    error TEXT
);

CREATE TABLE IF NOT EXISTS endpoints (
    id BIGSERIAL PRIMARY KEY,
    api_uid CHAR(64) NOT NULL REFERENCES apis(uid),
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    method TEXT NOT NULL DEFAULT 'GET'
        CHECK (method = 'GET'),
    parameters JSONB NOT NULL DEFAULT '{}',
    approved BOOLEAN NOT NULL DEFAULT FALSE,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(api_uid, url, method)
);

CREATE TABLE IF NOT EXISTS execution_logs (
    id BIGSERIAL PRIMARY KEY,
    endpoint_id BIGINT REFERENCES endpoints(id),
    http_status INTEGER,
    response_time INTEGER,
    success BOOLEAN NOT NULL,
    error TEXT,
    executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sync_runs (
    id BIGSERIAL PRIMARY KEY,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ,
    imported INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'running',
    error TEXT
);

CREATE INDEX IF NOT EXISTS idx_apis_name
    ON apis(name);

CREATE INDEX IF NOT EXISTS idx_apis_category
    ON apis(category_id);

CREATE INDEX IF NOT EXISTS idx_apis_auth
    ON apis(auth);

CREATE INDEX IF NOT EXISTS idx_verifications_pricing
    ON verifications(pricing);

CREATE INDEX IF NOT EXISTS idx_verifications_executable
    ON verifications(executable);

CREATE INDEX IF NOT EXISTS idx_execution_date
    ON execution_logs(executed_at);

-- Migration v0.5 additive: preserves all documentation checks.
ALTER TABLE verifications ADD COLUMN IF NOT EXISTS pricing_checked_at TIMESTAMPTZ;
ALTER TABLE endpoints ADD COLUMN IF NOT EXISTS tested_at TIMESTAMPTZ;
ALTER TABLE endpoints ADD COLUMN IF NOT EXISTS last_test_ok BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE endpoints ADD COLUMN IF NOT EXISTS free_use_confirmed BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_verifications_checked_at ON verifications(checked_at);
CREATE TABLE IF NOT EXISTS pricing_reviews (
    id BIGSERIAL PRIMARY KEY,
    api_uid CHAR(64) NOT NULL REFERENCES apis(uid),
    pricing TEXT NOT NULL CHECK (pricing IN ('free','freemium','paid','unknown')),
    source TEXT NOT NULL,
    quota TEXT NOT NULL,
    notes TEXT NOT NULL,
    reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_pricing_reviews_api_date ON pricing_reviews(api_uid, reviewed_at DESC);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='verifications'::regclass
        AND conname='verifications_pricing_check' AND pg_get_constraintdef(oid) NOT LIKE '%trial%') THEN
        ALTER TABLE verifications DROP CONSTRAINT verifications_pricing_check;
        ALTER TABLE verifications ADD CONSTRAINT verifications_pricing_check
            CHECK (pricing IN ('free','freemium','paid','trial','unknown'));
    END IF;
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='pricing_reviews'::regclass
        AND conname='pricing_reviews_pricing_check' AND pg_get_constraintdef(oid) NOT LIKE '%trial%') THEN
        ALTER TABLE pricing_reviews DROP CONSTRAINT pricing_reviews_pricing_check;
        ALTER TABLE pricing_reviews ADD CONSTRAINT pricing_reviews_pricing_check
            CHECK (pricing IN ('free','freemium','paid','trial','unknown'));
    END IF;
END $$;

ALTER TABLE pricing_reviews ADD COLUMN IF NOT EXISTS details JSONB NOT NULL DEFAULT '{}';
ALTER TABLE endpoints ADD COLUMN IF NOT EXISTS specification_url TEXT;

CREATE TABLE IF NOT EXISTS catalog_jobs (
    api_uid CHAR(64) NOT NULL REFERENCES apis(uid),
    kind TEXT NOT NULL CHECK (kind IN ('pricing','discovery','documentation')),
    source TEXT NOT NULL,
    priority INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','retry','review','done','failed')),
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (api_uid, kind, source)
);
CREATE INDEX IF NOT EXISTS idx_catalog_jobs_queue ON catalog_jobs(kind, state, next_attempt_at, priority);

CREATE TABLE IF NOT EXISTS catalog_job_attempts (
    id BIGSERIAL PRIMARY KEY,
    api_uid CHAR(64) NOT NULL,
    kind TEXT NOT NULL,
    source TEXT NOT NULL,
    attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    http_status INTEGER,
    result JSONB NOT NULL,
    FOREIGN KEY (api_uid,kind,source) REFERENCES catalog_jobs(api_uid,kind,source)
);
CREATE INDEX IF NOT EXISTS idx_catalog_job_attempts_api ON catalog_job_attempts(api_uid, kind, attempted_at DESC);

CREATE TABLE IF NOT EXISTS documentation_history (
    id BIGSERIAL PRIMARY KEY,
    api_uid CHAR(64) NOT NULL REFERENCES apis(uid),
    checked_at TIMESTAMPTZ NOT NULL,
    url TEXT NOT NULL,
    final_url TEXT,
    status TEXT NOT NULL,
    http_status INTEGER,
    latency_ms INTEGER,
    error TEXT,
    UNIQUE (api_uid, checked_at)
);
CREATE INDEX IF NOT EXISTS idx_documentation_history_api ON documentation_history(api_uid, checked_at DESC);

INSERT INTO documentation_history(api_uid,checked_at,url,status,http_status,latency_ms,error)
SELECT v.api_uid,v.checked_at,a.documentation_url,v.documentation_status,v.http_status,v.response_time,v.error
FROM verifications v JOIN apis a ON a.uid=v.api_uid WHERE v.checked_at IS NOT NULL
ON CONFLICT(api_uid,checked_at) DO NOTHING;

CREATE TABLE IF NOT EXISTS research_host_limits (
    host TEXT PRIMARY KEY,
    next_request_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS provider_limits (
    hostname TEXT PRIMARY KEY,
    quota_group TEXT NOT NULL CHECK (quota_group ~ '^[a-z0-9.-]{1,253}$'),
    spacing_ms INTEGER NOT NULL DEFAULT 0 CHECK(spacing_ms BETWEEN 0 AND 86400000),
    per_minute INTEGER CHECK(per_minute > 0),
    per_day INTEGER CHECK(per_day > 0),
    per_month INTEGER CHECK(per_month > 0),
    source TEXT NOT NULL
);
INSERT INTO provider_limits(hostname,quota_group,spacing_ms,source)
VALUES ('opentdb.com','opentdb.com',5000,'https://opentdb.com/api_config.php'),
       ('openlibrary.org','openlibrary.org',1000,'https://openlibrary.org/developers/api')
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS mcp_activity (
    event TEXT PRIMARY KEY,
    observed_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS discovered_operations (
    api_uid CHAR(64) NOT NULL REFERENCES apis(uid),
    source TEXT NOT NULL,
    protocol TEXT NOT NULL CHECK(protocol IN ('rest','graphql','mcp')),
    operation_key TEXT NOT NULL,
    method TEXT NOT NULL,
    path TEXT NOT NULL,
    auth TEXT NOT NULL CHECK(auth IN ('required','none','unknown')),
    parameters JSONB NOT NULL,
    discovered_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY(api_uid,source,protocol,operation_key)
);
CREATE INDEX IF NOT EXISTS idx_discovered_operations_api ON discovered_operations(api_uid,protocol);

CREATE TABLE IF NOT EXISTS platform_projects (
    id UUID PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS project_apis (
    project_id UUID NOT NULL REFERENCES platform_projects(id) ON DELETE CASCADE,
    api_uid CHAR(64) NOT NULL REFERENCES apis(uid),
    PRIMARY KEY(project_id,api_uid)
);
CREATE TABLE IF NOT EXISTS vault_keys (
    id UUID PRIMARY KEY,
    project_id UUID REFERENCES platform_projects(id),
    provider TEXT NOT NULL,
    label TEXT NOT NULL,
    encrypted JSONB,
    expires_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS vault_events (
    id BIGSERIAL PRIMARY KEY,
    key_id UUID NOT NULL REFERENCES vault_keys(id),
    action TEXT NOT NULL CHECK(action IN ('create','rotate','revoke')),
    happened_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

INSERT INTO platform_projects(id,name)
SELECT gen_random_uuid(),name FROM unnest(ARRAY['StageMatch AI','JobForge AI','WebForge Studio','Pokémon Randomizer',
    'LylianOS','The World Defence','Assistant quotidien','FractaLens']) AS seed(name)
ON CONFLICT(name) DO NOTHING;

CREATE TABLE IF NOT EXISTS workflows (
    id UUID PRIMARY KEY,
    project_id UUID REFERENCES platform_projects(id),
    name TEXT NOT NULL,
    definition JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS workflow_runs (
    id UUID PRIMARY KEY,
    workflow_id UUID NOT NULL REFERENCES workflows(id),
    status TEXT NOT NULL CHECK(status IN ('running','success','failed')),
    result JSONB NOT NULL DEFAULT '{}',
    steps_done INTEGER NOT NULL DEFAULT 0,
    started_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    finished_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS assistant_conversations (
    id UUID PRIMARY KEY,
    title TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS assistant_messages (
    id BIGSERIAL PRIMARY KEY,
    conversation_id UUID NOT NULL REFERENCES assistant_conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('user','assistant')),
    content TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS idx_assistant_messages_conversation ON assistant_messages(conversation_id,id);
