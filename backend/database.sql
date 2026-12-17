CREATE TABLE IF NOT EXISTS species (
  id INTEGER PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('plants','animals','underwater','birds')),
  image TEXT DEFAULT '',
  video TEXT DEFAULT '',
  aliases TEXT DEFAULT '',
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  name_uz TEXT NOT NULL,
  name_ru TEXT DEFAULT '',
  name_en TEXT DEFAULT '',
  status_uz TEXT DEFAULT '',
  status_ru TEXT DEFAULT '',
  status_en TEXT DEFAULT '',
  description_uz TEXT DEFAULT '',
  description_ru TEXT DEFAULT '',
  description_en TEXT DEFAULT ''
);
