-- Kamyob Tabiat — 1-BOSQICH: relyatsion arxitektura (ADDITIVE, idempotent).
-- Mavjud `species` jadvali O'CHIRILMAYDI — faqat yangi ustunlar qo'shiladi,
-- shuning uchun hozirgi sayt, admin panel va CSV import ishlashda davom etadi.

-- Yangi kategoriyalar (fish, reptiles, fungi...) uchun eski CHECK cheklovi olib tashlanadi
ALTER TABLE species DROP CONSTRAINT IF EXISTS species_category_check;

-- ---------- Lug'at (lookup) jadvallar ----------
CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name_uz TEXT NOT NULL, name_ru TEXT DEFAULT '', name_en TEXT DEFAULT '',
  icon TEXT DEFAULT '', sort_order INT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS red_book_statuses (
  code INT PRIMARY KEY CHECK (code BETWEEN 0 AND 4),
  color TEXT NOT NULL, icon TEXT NOT NULL,
  name_uz TEXT NOT NULL, name_ru TEXT NOT NULL, name_en TEXT NOT NULL,
  desc_uz TEXT DEFAULT '', desc_ru TEXT DEFAULT '', desc_en TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS iucn_statuses (
  code TEXT PRIMARY KEY,               -- EX, EW, CR, EN, VU, NT, LC, DD, NE
  color TEXT NOT NULL, sort_order INT DEFAULT 0,
  name_uz TEXT NOT NULL, name_ru TEXT NOT NULL, name_en TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS regions (
  id SERIAL PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  country_code TEXT NOT NULL DEFAULT 'UZ',
  name_uz TEXT NOT NULL, name_ru TEXT DEFAULT '', name_en TEXT DEFAULT '',
  latitude DOUBLE PRECISION, longitude DOUBLE PRECISION
);

-- ---------- Manbalar ----------
CREATE TABLE IF NOT EXISTS sources (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL, organization TEXT DEFAULT '',
  url TEXT DEFAULT '', year INT,
  type TEXT DEFAULT 'other' CHECK (type IN ('red_book','iucn','paper','book','database','government','website','other'))
);

-- ---------- Foydalanuvchilar ----------
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','editor','admin')),
  created_at TIMESTAMPTZ DEFAULT now(), last_login_at TIMESTAMPTZ
);

-- ---------- Species: kengaytirilgan ustunlar ----------
ALTER TABLE species
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS scientific_name TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS synonyms TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS category_id INT REFERENCES categories(id),
  ADD COLUMN IF NOT EXISTS subcategory TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS red_book_code INT REFERENCES red_book_statuses(code),   -- O'zbekiston Qizil Kitobi
  ADD COLUMN IF NOT EXISTS red_book_ref TEXT DEFAULT '',                           -- masalan: kitob nashri/raqami
  ADD COLUMN IF NOT EXISTS iucn_code TEXT REFERENCES iucn_statuses(code),          -- IUCN (Red Book'dan alohida)
  ADD COLUMN IF NOT EXISTS population TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS population_trend TEXT DEFAULT '' CHECK (population_trend IN ('','increasing','stable','decreasing','unknown')),
  ADD COLUMN IF NOT EXISTS is_uzbekistan BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS country TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS region_id INT REFERENCES regions(id),
  ADD COLUMN IF NOT EXISTS province TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS altitude TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS size TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS weight TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS lifespan TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS audio TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS international_protection TEXT DEFAULT '',   -- xalqaro muhofaza (masalan: CITES ilovasi), Global rejim uchun
  ADD COLUMN IF NOT EXISTS last_observed DATE,
  ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

-- Matnli maydonlar 3 tilda (til qatori = 1 yozuv)
CREATE TABLE IF NOT EXISTS species_translations (
  species_id INT NOT NULL REFERENCES species(id) ON DELETE CASCADE,
  lang TEXT NOT NULL CHECK (lang IN ('uz','ru','en')),
  common_name TEXT DEFAULT '', description TEXT DEFAULT '',
  habitat TEXT DEFAULT '', distribution TEXT DEFAULT '',
  diet TEXT DEFAULT '', reproduction TEXT DEFAULT '',
  threats TEXT DEFAULT '', conservation TEXT DEFAULT '',
  ecological_role TEXT DEFAULT '', status_text TEXT DEFAULT '',
  PRIMARY KEY (species_id, lang)
);

CREATE TABLE IF NOT EXISTS species_images (
  id SERIAL PRIMARY KEY,
  species_id INT NOT NULL REFERENCES species(id) ON DELETE CASCADE,
  url TEXT NOT NULL, alt_uz TEXT DEFAULT '', alt_ru TEXT DEFAULT '', alt_en TEXT DEFAULT '',
  credit TEXT DEFAULT '', sort_order INT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS species_sources (
  species_id INT NOT NULL REFERENCES species(id) ON DELETE CASCADE,
  source_id INT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  note TEXT DEFAULT '',
  PRIMARY KEY (species_id, source_id)
);

-- ---------- Muhofaza etiladigan hududlar ----------
CREATE TABLE IF NOT EXISTS protected_areas (
  id SERIAL PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('state_reserve','national_park','biosphere_reserve','zakaznik','natural_monument','other')),
  region_id INT REFERENCES regions(id), province TEXT DEFAULT '',
  area_ha DOUBLE PRECISION, established_year INT, protection_level TEXT DEFAULT '',
  latitude DOUBLE PRECISION, longitude DOUBLE PRECISION,
  address TEXT DEFAULT '', visiting_hours TEXT DEFAULT '',
  image TEXT DEFAULT '', gallery JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS protected_area_translations (
  protected_area_id INT NOT NULL REFERENCES protected_areas(id) ON DELETE CASCADE,
  lang TEXT NOT NULL CHECK (lang IN ('uz','ru','en')),
  name TEXT NOT NULL, description TEXT DEFAULT '', flora TEXT DEFAULT '', fauna TEXT DEFAULT '',
  PRIMARY KEY (protected_area_id, lang)
);

CREATE TABLE IF NOT EXISTS protected_area_species (
  protected_area_id INT NOT NULL REFERENCES protected_areas(id) ON DELETE CASCADE,
  species_id INT NOT NULL REFERENCES species(id) ON DELETE CASCADE,
  PRIMARY KEY (protected_area_id, species_id)
);

CREATE TABLE IF NOT EXISTS protected_area_sources (
  protected_area_id INT NOT NULL REFERENCES protected_areas(id) ON DELETE CASCADE,
  source_id INT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  PRIMARY KEY (protected_area_id, source_id)
);

-- ---------- Maqolalar (CMS) ----------
CREATE TABLE IF NOT EXISTS article_categories (
  id SERIAL PRIMARY KEY, slug TEXT UNIQUE NOT NULL,
  name_uz TEXT NOT NULL, name_ru TEXT DEFAULT '', name_en TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS articles (
  id SERIAL PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  category_id INT REFERENCES article_categories(id) ON DELETE SET NULL,
  image TEXT DEFAULT '', author TEXT DEFAULT '', tags TEXT[] DEFAULT '{}',
  source_id INT REFERENCES sources(id) ON DELETE SET NULL,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  publication_date DATE, created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS article_translations (
  article_id INT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  lang TEXT NOT NULL CHECK (lang IN ('uz','ru','en')),
  title TEXT NOT NULL, excerpt TEXT DEFAULT '', content TEXT DEFAULT '',
  PRIMARY KEY (article_id, lang)
);

-- ---------- Foydalanuvchi ma'lumotlari ----------
CREATE TABLE IF NOT EXISTS favorites (
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  species_id INT NOT NULL REFERENCES species(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (user_id, species_id)
);

CREATE TABLE IF NOT EXISTS comparisons (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  species_ids INT[] NOT NULL CHECK (array_length(species_ids,1) BETWEEN 2 AND 4),
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS donations (
  id SERIAL PRIMARY KEY,
  click_trans_id TEXT UNIQUE, merchant_trans_id TEXT, amount NUMERIC(14,2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','prepared','completed','cancelled','failed')),
  payload JSONB DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ DEFAULT now(), completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE SET NULL, actor TEXT DEFAULT '',
  action TEXT NOT NULL, entity TEXT NOT NULL, entity_id TEXT,
  details JSONB DEFAULT '{}'::jsonb, ip TEXT DEFAULT '', created_at TIMESTAMPTZ DEFAULT now()
);

-- ---------- Indekslar ----------
CREATE UNIQUE INDEX IF NOT EXISTS species_slug_uq ON species(slug) WHERE slug IS NOT NULL;
CREATE INDEX IF NOT EXISTS species_category_id_idx ON species(category_id);
CREATE INDEX IF NOT EXISTS species_red_book_idx ON species(red_book_code);
CREATE INDEX IF NOT EXISTS species_iucn_idx ON species(iucn_code);
CREATE INDEX IF NOT EXISTS species_region_idx ON species(region_id);
CREATE INDEX IF NOT EXISTS species_uz_idx ON species(is_uzbekistan);
CREATE INDEX IF NOT EXISTS species_sci_idx ON species(lower(scientific_name));
CREATE INDEX IF NOT EXISTS species_geo_idx ON species(lat, lng);
CREATE INDEX IF NOT EXISTS species_tr_lang_idx ON species_translations(lang);
CREATE INDEX IF NOT EXISTS species_sources_src_idx ON species_sources(source_id);
CREATE INDEX IF NOT EXISTS species_images_sp_idx ON species_images(species_id, sort_order);
CREATE INDEX IF NOT EXISTS pa_type_idx ON protected_areas(type);
CREATE INDEX IF NOT EXISTS pa_region_idx ON protected_areas(region_id);
CREATE INDEX IF NOT EXISTS pas_species_idx ON protected_area_species(species_id);
CREATE INDEX IF NOT EXISTS articles_pub_idx ON articles(is_published, publication_date DESC);
CREATE INDEX IF NOT EXISTS fav_species_idx ON favorites(species_id);
CREATE INDEX IF NOT EXISTS audit_created_idx ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS audit_entity_idx ON audit_logs(entity, entity_id);

-- ---------- Sessiyalar, xayriya moslashuvi (2-bosqich) ----------
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions(expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS donations_merchant_uq ON donations(merchant_trans_id);
ALTER TABLE donations DROP CONSTRAINT IF EXISTS donations_status_check;
ALTER TABLE donations ADD CONSTRAINT donations_status_check CHECK (status IN ('pending','prepared','paid','completed','cancelled','failed'));
