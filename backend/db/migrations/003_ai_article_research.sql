-- AI-generated article/news proposals stay private until the configured admin approves.
CREATE TABLE IF NOT EXISTS ai_article_research_runs (
  id BIGSERIAL PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('running','completed','failed','skipped')),
  trigger TEXT NOT NULL DEFAULT 'cron',
  scope TEXT NOT NULL DEFAULT 'both',
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  articles_found INT NOT NULL DEFAULT 0,
  articles_added INT NOT NULL DEFAULT 0,
  articles_skipped INT NOT NULL DEFAULT 0,
  error TEXT NOT NULL DEFAULT '',
  report JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS ai_article_research_runs_started_idx ON ai_article_research_runs(started_at DESC);

CREATE TABLE IF NOT EXISTS ai_article_candidates (
  id BIGSERIAL PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','archived')),
  fingerprint TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  title JSONB NOT NULL DEFAULT '{}'::jsonb,
  excerpt JSONB NOT NULL DEFAULT '{}'::jsonb,
  content JSONB NOT NULL DEFAULT '{}'::jsonb,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  geographic_location JSONB NOT NULL DEFAULT '{}'::jsonb,
  source_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_titles JSONB NOT NULL DEFAULT '{}'::jsonb,
  event_date DATE,
  verification JSONB NOT NULL DEFAULT '{}'::jsonb,
  research_run_id BIGINT REFERENCES ai_article_research_runs(id) ON DELETE SET NULL,
  public_article_id INT REFERENCES articles(id) ON DELETE SET NULL,
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_article_candidates_status_date_idx ON ai_article_candidates(status,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS ai_article_candidates_category_idx ON ai_article_candidates(category,created_at DESC);

CREATE TABLE IF NOT EXISTS ai_article_approvals (
  id BIGSERIAL PRIMARY KEY,
  candidate_id BIGINT NOT NULL REFERENCES ai_article_candidates(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('approve','reject','archive')),
  admin_email TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  public_article_id INT REFERENCES articles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_article_approvals_candidate_idx ON ai_article_approvals(candidate_id,created_at DESC);

INSERT INTO schema_migrations(version) VALUES('003_ai_article_research') ON CONFLICT(version) DO NOTHING;
