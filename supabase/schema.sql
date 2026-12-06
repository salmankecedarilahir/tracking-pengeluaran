-- ============================================================================
-- SKEMA DATABASE SUPABASE — TRACKING PENGELUARAN PRIBADI
-- ============================================================================
-- Jalankan seluruh isi file ini satu kali di Supabase Dashboard > SQL Editor.
-- File ini bersifat idempoten (aman dijalankan ulang tanpa merusak data).
-- ============================================================================

-- Ekstensi UUID (biasanya sudah aktif di Supabase)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABEL KATEGORI UTAMA
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  emoji TEXT NOT NULL DEFAULT '•',
  color TEXT NOT NULL DEFAULT '#64748b',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 2. TABEL SUBKATEGORI
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subcategories (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES public.categories(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT subcategories_category_name_unique UNIQUE (category_id, name)
);

CREATE INDEX IF NOT EXISTS idx_subcategories_category_order
  ON public.subcategories (category_id, sort_order, name);

-- ----------------------------------------------------------------------------
-- 3. TABEL TRANSAKSI PENGELUARAN
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id TEXT NOT NULL REFERENCES public.categories(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  subcategory_id TEXT NOT NULL REFERENCES public.subcategories(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  amount BIGINT NOT NULL CHECK (amount > 0),
  note TEXT,
  source TEXT NOT NULL CHECK (source IN ('telegram', 'web')),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  telegram_update_id BIGINT UNIQUE,
  telegram_message_id BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expenses_occurred_at
  ON public.expenses (occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_expenses_category_occurred
  ON public.expenses (category_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_expenses_subcategory_occurred
  ON public.expenses (subcategory_id, occurred_at DESC);

-- Fungsi trigger untuk memastikan subkategori benar-benar milik kategori yang dipilih
CREATE OR REPLACE FUNCTION public.validate_expense_subcategory()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  expected_category_id TEXT;
BEGIN
  SELECT category_id INTO expected_category_id
  FROM public.subcategories
  WHERE id = NEW.subcategory_id;

  IF expected_category_id IS NULL THEN
    RAISE EXCEPTION 'Subkategori "%" tidak ditemukan.', NEW.subcategory_id;
  END IF;

  IF expected_category_id <> NEW.category_id THEN
    RAISE EXCEPTION 'Subkategori "%" tidak termasuk dalam kategori "%".', NEW.subcategory_id, NEW.category_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_expense_subcategory ON public.expenses;
CREATE TRIGGER trg_validate_expense_subcategory
  BEFORE INSERT OR UPDATE OF category_id, subcategory_id ON public.expenses
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_expense_subcategory();

-- Fungsi trigger untuk memperbarui kolom updated_at secara otomatis
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_expenses_updated_at ON public.expenses;
CREATE TRIGGER trg_expenses_updated_at
  BEFORE UPDATE ON public.expenses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. TABEL SESI PERCAKAPAN TELEGRAM (STATELESS SERVERLESS SAFE)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.telegram_sessions (
  telegram_user_id BIGINT PRIMARY KEY,
  chat_id BIGINT NOT NULL,
  step TEXT NOT NULL DEFAULT 'idle' CHECK (
    step IN ('idle', 'awaiting_category', 'awaiting_subcategory', 'awaiting_amount')
  ),
  selected_category_id TEXT REFERENCES public.categories(id) ON UPDATE CASCADE ON DELETE SET NULL,
  selected_subcategory_id TEXT REFERENCES public.subcategories(id) ON UPDATE CASCADE ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_telegram_sessions_updated_at ON public.telegram_sessions;
CREATE TRIGGER trg_telegram_sessions_updated_at
  BEFORE UPDATE ON public.telegram_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. TABEL IDEMPOTENSI UPDATE TELEGRAM
--    Mencegah pemrosesan ganda bila Telegram mengirim ulang webhook/callback.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.telegram_processed_updates (
  update_id BIGINT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'completed')),
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 6. TABEL LOG PENGIRIMAN PESAN TERJADWAL (IDEMPOTENSI CRON)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.scheduled_job_runs (
  job_key TEXT PRIMARY KEY,
  job_type TEXT NOT NULL CHECK (job_type IN ('morning', 'daily_summary', 'monthly_summary')),
  target_date DATE NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- ----------------------------------------------------------------------------
-- 7. DATA AWAL KATEGORI & SUBKATEGORI (PERSIS SESUAI SPESIFIKASI)
--    Catatan: "Nongkrong" (Sekunder) dan "Nongkrong sama teman" (Tersier)
--    sengaja dipisahkan sebagai dua entitas berbeda.
-- ----------------------------------------------------------------------------
INSERT INTO public.categories (id, name, emoji, color, sort_order, is_active)
VALUES
  ('primer',   'Primer',   '🟢', '#059669', 1, TRUE),
  ('sekunder', 'Sekunder', '🟡', '#d97706', 2, TRUE),
  ('tersier',  'Tersier',  '🔵', '#2563eb', 3, TRUE)
ON CONFLICT (id) DO UPDATE SET
  name       = EXCLUDED.name,
  emoji      = EXCLUDED.emoji,
  color      = EXCLUDED.color,
  sort_order = EXCLUDED.sort_order,
  is_active  = EXCLUDED.is_active;

INSERT INTO public.subcategories (id, category_id, name, sort_order, is_active)
VALUES
  -- A. PRIMER
  ('primer_makanan',                  'primer',   'Makanan',                                1, TRUE),
  ('primer_minuman',                  'primer',   'Minuman',                                2, TRUE),
  ('primer_kebutuhan_rumah',          'primer',   'Kebutuhan rumah',                        3, TRUE),

  -- B. SEKUNDER
  ('sekunder_nongkrong',              'sekunder', 'Nongkrong',                              1, TRUE),
  ('sekunder_jalan_sama_pacar',       'sekunder', 'Jalan sama pacar',                       2, TRUE),
  ('sekunder_keluar_sama_keluarga',   'sekunder', 'Keluar sama keluarga',                   3, TRUE),

  -- C. TERSIER
  ('tersier_rokok',                   'tersier',  'Rokok',                                  1, TRUE),
  ('tersier_nongkrong_sama_teman',    'tersier',  'Nongkrong sama teman',                   2, TRUE),
  ('tersier_belanja_kebutuhan_sendiri','tersier', 'Belanja kebutuhan sendiri (non-primer)', 3, TRUE)
ON CONFLICT (id) DO UPDATE SET
  category_id = EXCLUDED.category_id,
  name        = EXCLUDED.name,
  sort_order  = EXCLUDED.sort_order,
  is_active   = EXCLUDED.is_active;

-- ----------------------------------------------------------------------------
-- 8. KEAMANAN: ROW LEVEL SECURITY (RLS)
--    Seluruh tabel diaktifkan RLS tanpa policy untuk role anon/authenticated.
--    Artinya publik TIDAK BISA membaca/menulis data lewat API Supabase secara
--    langsung. Hanya backend server Next.js (menggunakan service_role key)
--    yang dapat mengakses database.
-- ----------------------------------------------------------------------------
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subcategories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_processed_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_job_runs ENABLE ROW LEVEL SECURITY;
