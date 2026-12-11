-- ============================================================================
-- TERANGA PRESTIGE DIGITAL — SNAPSHOT RUNTIME FALLBACK TABLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.app_runtime_state (
  state_key TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.app_runtime_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS app_runtime_state_service_only ON public.app_runtime_state;
CREATE POLICY app_runtime_state_service_only
  ON public.app_runtime_state
  FOR ALL
  USING (FALSE)
  WITH CHECK (FALSE);
