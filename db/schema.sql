-- =========================================================
-- BAPFUT — Skema database PostgreSQL (Neon / Postgres lokal)
-- Aman dijalankan berulang kali (idempotent).
-- =========================================================

CREATE TABLE IF NOT EXISTS admins (
  id            SERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ
);

-- Nomor urut kode kasus: UAP-YY-NNNN
CREATE SEQUENCE IF NOT EXISTS case_code_seq START 1;

CREATE TABLE IF NOT EXISTS cases (
  id              SERIAL PRIMARY KEY,
  code            TEXT NOT NULL UNIQUE,
  reporter_name   TEXT NOT NULL,
  reporter_email  TEXT NOT NULL,
  reporter_phone  TEXT,
  contact_pref    TEXT NOT NULL DEFAULT 'Email',
  observed_date   DATE NOT NULL,
  observed_time   TIME,
  region          TEXT NOT NULL,
  location        TEXT,
  category        TEXT NOT NULL CHECK (category IN ('Cahaya','Objek','Atmosfer','Jejak Visual','Belum Ditentukan')),
  duration        TEXT,
  description     TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'Diterima'
                  CHECK (status IN ('Diterima','Menunggu Data','Dalam Penelaahan','Selesai Ditinjau','Ditolak')),
  is_public       BOOLEAN NOT NULL DEFAULT false,
  admin_note      TEXT,
  public_summary  TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cases_public_idx   ON cases (is_public, observed_date DESC);
CREATE INDEX IF NOT EXISTS cases_status_idx   ON cases (status);
CREATE INDEX IF NOT EXISTS cases_email_idx    ON cases (lower(reporter_email));

CREATE TABLE IF NOT EXISTS attachments (
  id           SERIAL PRIMARY KEY,
  case_id      INTEGER NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  url          TEXT NOT NULL,
  pathname     TEXT NOT NULL,
  filename     TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes   INTEGER NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS attachments_case_idx ON attachments (case_id);

CREATE TABLE IF NOT EXISTS publications (
  id           SERIAL PRIMARY KEY,
  slug         TEXT NOT NULL UNIQUE,
  title        TEXT NOT NULL,
  type         TEXT NOT NULL CHECK (type IN ('Panduan','Metodologi','Edukasi')),
  summary      TEXT NOT NULL,
  body         TEXT NOT NULL,
  published    BOOLEAN NOT NULL DEFAULT true,
  published_at DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS publications_pub_idx ON publications (published, published_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  subject    TEXT NOT NULL,
  message    TEXT NOT NULL,
  is_read    BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_read_idx ON messages (is_read, created_at DESC);

-- Riwayat perubahan status kasus (audit sederhana)
CREATE TABLE IF NOT EXISTS case_events (
  id         SERIAL PRIMARY KEY,
  case_id    INTEGER NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  admin_id   INTEGER REFERENCES admins(id) ON DELETE SET NULL,
  event      TEXT NOT NULL,
  detail     TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS case_events_case_idx ON case_events (case_id, created_at DESC);
