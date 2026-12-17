-- Kamyob Tabiat AI researcher and review workflow. Additive; existing public species remain untouched.
ALTER TABLE species ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS species_candidates (
  id BIGSERIAL PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','archived')),
  common_name TEXT NOT NULL DEFAULT '',
  scientific_name TEXT NOT NULL,
  scientific_name_norm TEXT NOT NULL,
  synonyms JSONB NOT NULL DEFAULT '[]'::jsonb,
  identifiers JSONB NOT NULL DEFAULT '{}'::jsonb,
  category TEXT NOT NULL CHECK (category IN ('animals','birds','plants','underwater','fish','reptiles','amphibians','insects','fungi')),
  description TEXT NOT NULL DEFAULT '',
  habitat TEXT NOT NULL DEFAULT '',
  geographic_location JSONB NOT NULL DEFAULT '{}'::jsonb,
  conservation_status TEXT NOT NULL DEFAULT '',
  image_references JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  discovery_date DATE NOT NULL DEFAULT CURRENT_DATE,
  verification_details JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_evidence_at TIMESTAMPTZ,
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  public_species_id INT REFERENCES species(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (scientific_name_norm)
);
ALTER TABLE species_candidates ADD COLUMN IF NOT EXISTS synonyms JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE species_candidates ADD COLUMN IF NOT EXISTS identifiers JSONB NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS species_candidates_status_date_idx ON species_candidates(status, discovery_date DESC, id DESC);
CREATE INDEX IF NOT EXISTS species_candidates_scientific_idx ON species_candidates(scientific_name_norm);
CREATE UNIQUE INDEX IF NOT EXISTS species_candidates_gbif_id_uq ON species_candidates((identifiers->>'gbif_taxon_id')) WHERE COALESCE(identifiers->>'gbif_taxon_id','') <> '';
CREATE UNIQUE INDEX IF NOT EXISTS species_candidates_iucn_id_uq ON species_candidates((identifiers->>'iucn_id')) WHERE COALESCE(identifiers->>'iucn_id','') <> '';
CREATE UNIQUE INDEX IF NOT EXISTS species_candidates_powo_id_uq ON species_candidates((identifiers->>'powo_id')) WHERE COALESCE(identifiers->>'powo_id','') <> '';

CREATE TABLE IF NOT EXISTS ai_research_runs (
  id BIGSERIAL PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('running','completed','failed','skipped')),
  trigger TEXT NOT NULL DEFAULT 'cron',
  scope TEXT NOT NULL DEFAULT 'global',
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  candidates_found INT NOT NULL DEFAULT 0,
  candidates_added INT NOT NULL DEFAULT 0,
  candidates_updated INT NOT NULL DEFAULT 0,
  error TEXT NOT NULL DEFAULT '',
  report JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS ai_research_runs_started_idx ON ai_research_runs(started_at DESC);

CREATE TABLE IF NOT EXISTS ai_research_sources (
  id BIGSERIAL PRIMARY KEY,
  run_id BIGINT REFERENCES ai_research_runs(id) ON DELETE SET NULL,
  candidate_id BIGINT REFERENCES species_candidates(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL,
  organization TEXT NOT NULL DEFAULT '',
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(candidate_id, url)
);
CREATE INDEX IF NOT EXISTS ai_research_sources_run_idx ON ai_research_sources(run_id);

CREATE TABLE IF NOT EXISTS admin_approvals (
  id BIGSERIAL PRIMARY KEY,
  candidate_id BIGINT NOT NULL REFERENCES species_candidates(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('approve','reject','request_review','archive')),
  admin_email TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  previous_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_approvals_candidate_idx ON admin_approvals(candidate_id, created_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id BIGSERIAL PRIMARY KEY,
  type TEXT NOT NULL DEFAULT 'species_candidate',
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  candidate_id BIGINT REFERENCES species_candidates(id) ON DELETE CASCADE,
  source_url TEXT NOT NULL DEFAULT '',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_unread_idx ON notifications(is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS activity_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('ai','admin','system')),
  actor TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL DEFAULT '',
  previous_value JSONB,
  new_value JSONB,
  result TEXT NOT NULL DEFAULT 'success',
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activity_logs_created_idx ON activity_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS activity_logs_entity_idx ON activity_logs(entity, entity_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_research_config (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by TEXT NOT NULL DEFAULT 'system',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO ai_research_config(id, enabled) VALUES(1, TRUE) ON CONFLICT(id) DO NOTHING;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO schema_migrations(version) VALUES('002_ai_admin') ON CONFLICT(version) DO NOTHING;
