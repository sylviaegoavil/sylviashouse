-- ============================================================================
-- Documentos / Vigencias — personal de la empresa (no comensales).
-- Correr una vez en Supabase → SQL Editor. Es idempotente (se puede re-correr).
--
-- Acceso: SOLO administradores activos (super_admin / client_admin en
-- user_profiles). No se vincula a clientes. A diferencia de las tablas
-- operativas ("Allow all"), aquí hay DNIs del personal, así que la política
-- exige un admin autenticado: con la anon key sin sesión no se lee nada.
-- ============================================================================

-- 1) ¿El usuario de la sesión es admin activo?
--    SECURITY DEFINER para leer user_profiles sin depender de su propia RLS.
CREATE OR REPLACE FUNCTION public.is_staff_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles p
    WHERE p.user_id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('super_admin', 'client_admin')
  );
$$;

REVOKE ALL ON FUNCTION public.is_staff_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_staff_admin() TO authenticated;

-- 2) Tabla documentos
CREATE TABLE IF NOT EXISTS public.documentos (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo_documento   text NOT NULL,          -- ej. "SCTR SALUD", "SOAT", "CONTRATO DE TRABAJO"
  asegurado        text NOT NULL,          -- nombre de la persona
  dni              text NOT NULL,
  compania_seguro  text,                   -- COMPAÑÍA DE SEGUROS (ej. LA POSITIVA, PACÍFICO)
  numero_poliza    text,                   -- N° PÓLIZA / N° CONTRATO (o placa); NA/vacío = null
  inicio_vigencia  date,
  fin_vigencia     date NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT documentos_vigencia_ok
    CHECK (inicio_vigencia IS NULL OR fin_vigencia >= inicio_vigencia)
);

-- Si ya se corrió la versión anterior (con `referencia`): renombrar y agregar.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'documentos' AND column_name = 'referencia')
     AND NOT EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'documentos' AND column_name = 'numero_poliza') THEN
    ALTER TABLE public.documentos RENAME COLUMN referencia TO numero_poliza;
  END IF;
END $$;
ALTER TABLE public.documentos ADD COLUMN IF NOT EXISTS compania_seguro text;
ALTER TABLE public.documentos ADD COLUMN IF NOT EXISTS numero_poliza text;

CREATE INDEX IF NOT EXISTS documentos_fin_vigencia_idx ON public.documentos (fin_vigencia);
CREATE INDEX IF NOT EXISTS documentos_dni_idx ON public.documentos (dni);

-- updated_at automático
CREATE OR REPLACE FUNCTION public.documentos_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS documentos_updated_at ON public.documentos;
CREATE TRIGGER documentos_updated_at
  BEFORE UPDATE ON public.documentos
  FOR EACH ROW EXECUTE FUNCTION public.documentos_touch_updated_at();

ALTER TABLE public.documentos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage documentos" ON public.documentos;
CREATE POLICY "Admins manage documentos" ON public.documentos
  FOR ALL TO authenticated
  USING (public.is_staff_admin())
  WITH CHECK (public.is_staff_admin());

-- 3) Configuración de "Alertas por correo" (una sola fila, id = 1).
--    Solo se guarda la configuración; el envío real y el cron son el Paso B.
CREATE TABLE IF NOT EXISTS public.documentos_alertas_config (
  id                     smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  destinatarios          text[]   NOT NULL DEFAULT '{}',
  dias_aviso             int[]    NOT NULL DEFAULT '{30,15,7,1}',
  recordatorio_vencido   text     NOT NULL DEFAULT 'diario'
                         CHECK (recordatorio_vencido IN ('diario', 'semanal', 'no')),
  resumen_semanal        boolean  NOT NULL DEFAULT true,
  updated_at             timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.documentos_alertas_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.documentos_alertas_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage documentos_alertas_config" ON public.documentos_alertas_config;
CREATE POLICY "Admins manage documentos_alertas_config" ON public.documentos_alertas_config
  FOR ALL TO authenticated
  USING (public.is_staff_admin())
  WITH CHECK (public.is_staff_admin());
