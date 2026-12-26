-- =============================================================================
-- 002 — Hazır antrenman programları.
--
-- Program tek belge olarak tutulur: `days` jsonb = gün listesi, her günde
-- sıralı hareketler + hedefler (bkz. src/lib/program.ts → ProgramDay).
-- workouts.program_day_id: antrenmanın hangi program gününden başlatıldığı.
-- =============================================================================

CREATE TABLE programs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid REFERENCES auth.users ON DELETE CASCADE NOT NULL DEFAULT auth.uid(),
  name       text NOT NULL,
  days       jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(days) = 'array'),
  is_active  boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Kullanıcı başına en fazla bir aktif program (user_id aramalarını da karşılar)
CREATE UNIQUE INDEX programs_one_active ON programs (user_id) WHERE is_active;
CREATE INDEX programs_user_id ON programs (user_id);

ALTER TABLE programs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "programs_all" ON programs FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

GRANT SELECT, INSERT, UPDATE, DELETE ON programs TO authenticated;

ALTER TABLE workouts
  ADD COLUMN program_id uuid REFERENCES programs ON DELETE SET NULL,
  ADD COLUMN program_day_id text;
CREATE INDEX workouts_program_id ON workouts (program_id);
