-- ============================================================================
-- GRUNDFOS — operación (modelo de liquidación). Tablas propias (prefijo
-- grundfos_), separadas de ILM. Correr una vez en Supabase → SQL Editor.
-- Es idempotente (se puede re-correr).
--
-- Acceso: igual que Documentos → SOLO administradores activos
-- (super_admin / client_admin), vía public.is_staff_admin().
-- ============================================================================

-- 0) Función de admin (la misma de supabase-documentos.sql; se re-crea igual
--    por si aquel script no se corrió en este proyecto).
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

-- 1) Padrón de personas
CREATE TABLE IF NOT EXISTS public.grundfos_personas (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre      text NOT NULL,
  dni         text,                                  -- GPE con DNI; Externo/Líder puede ir vacío
  grupo       text NOT NULL CHECK (grupo IN ('gpe', 'externo', 'lider')),
  cargo       text,                                  -- cargo / info (útil para líderes)
  activo      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS grundfos_personas_dni_uq
  ON public.grundfos_personas (dni) WHERE dni IS NOT NULL;

-- 2) Identificadores de WhatsApp (una persona puede tener varios)
--    valor se guarda normalizado: teléfono = solo dígitos (9, sin 51);
--    handle = minúsculas, sin "~"/"@" ni tildes.
CREATE TABLE IF NOT EXISTS public.grundfos_identificadores (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  persona_id  uuid NOT NULL REFERENCES public.grundfos_personas(id) ON DELETE CASCADE,
  tipo        text NOT NULL CHECK (tipo IN ('telefono', 'handle')),
  valor       text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT grundfos_identificadores_uq UNIQUE (tipo, valor)
);

CREATE INDEX IF NOT EXISTS grundfos_identificadores_persona_idx
  ON public.grundfos_identificadores (persona_id);

-- 3) Raciones (una fila por persona y día)
CREATE TABLE IF NOT EXISTS public.grundfos_raciones (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  persona_id  uuid NOT NULL REFERENCES public.grundfos_personas(id) ON DELETE CASCADE,
  fecha       date NOT NULL,
  cantidad    integer NOT NULL DEFAULT 1 CHECK (cantidad > 0),
  origen      text NOT NULL DEFAULT 'txt' CHECK (origen IN ('txt', 'manual')),
  nota        text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT grundfos_raciones_persona_fecha_uq UNIQUE (persona_id, fecha)
);

CREATE INDEX IF NOT EXISTS grundfos_raciones_fecha_idx ON public.grundfos_raciones (fecha);

-- 4) Productos manuales del periodo (ej. canasta de frutas S/30)
--    periodo = 'YYYY-MM' del mes de cierre (ej. '2026-11' = 16/10 al 15/11).
CREATE TABLE IF NOT EXISTS public.grundfos_productos (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  periodo         text NOT NULL CHECK (periodo ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  nombre          text NOT NULL,
  cantidad        numeric(10,2) NOT NULL DEFAULT 1 CHECK (cantidad >= 0),
  costo_unitario  numeric(10,2) NOT NULL DEFAULT 30 CHECK (costo_unitario >= 0),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS grundfos_productos_periodo_idx ON public.grundfos_productos (periodo);

-- 5) Configuración (una sola fila, id = 1)
CREATE TABLE IF NOT EXISTS public.grundfos_config (
  id                smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  precio_almuerzo   numeric(10,2) NOT NULL DEFAULT 15,     -- S/ por almuerzo, SIN IGV
  valor_descuento   numeric(10,2) NOT NULL DEFAULT 3.54,   -- S/ por ración (incl. IGV), informativo
  igv_pct           numeric(5,2)  NOT NULL DEFAULT 18,
  updated_at        timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.grundfos_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- updated_at automático
CREATE OR REPLACE FUNCTION public.grundfos_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS grundfos_personas_updated_at ON public.grundfos_personas;
CREATE TRIGGER grundfos_personas_updated_at
  BEFORE UPDATE ON public.grundfos_personas
  FOR EACH ROW EXECUTE FUNCTION public.grundfos_touch_updated_at();

DROP TRIGGER IF EXISTS grundfos_raciones_updated_at ON public.grundfos_raciones;
CREATE TRIGGER grundfos_raciones_updated_at
  BEFORE UPDATE ON public.grundfos_raciones
  FOR EACH ROW EXECUTE FUNCTION public.grundfos_touch_updated_at();

DROP TRIGGER IF EXISTS grundfos_config_updated_at ON public.grundfos_config;
CREATE TRIGGER grundfos_config_updated_at
  BEFORE UPDATE ON public.grundfos_config
  FOR EACH ROW EXECUTE FUNCTION public.grundfos_touch_updated_at();

-- 6) RLS: solo administradores
ALTER TABLE public.grundfos_personas        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grundfos_identificadores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grundfos_raciones        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grundfos_productos       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grundfos_config          ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage grundfos_personas" ON public.grundfos_personas;
CREATE POLICY "Admins manage grundfos_personas" ON public.grundfos_personas
  FOR ALL TO authenticated USING (public.is_staff_admin()) WITH CHECK (public.is_staff_admin());

DROP POLICY IF EXISTS "Admins manage grundfos_identificadores" ON public.grundfos_identificadores;
CREATE POLICY "Admins manage grundfos_identificadores" ON public.grundfos_identificadores
  FOR ALL TO authenticated USING (public.is_staff_admin()) WITH CHECK (public.is_staff_admin());

DROP POLICY IF EXISTS "Admins manage grundfos_raciones" ON public.grundfos_raciones;
CREATE POLICY "Admins manage grundfos_raciones" ON public.grundfos_raciones
  FOR ALL TO authenticated USING (public.is_staff_admin()) WITH CHECK (public.is_staff_admin());

DROP POLICY IF EXISTS "Admins manage grundfos_productos" ON public.grundfos_productos;
CREATE POLICY "Admins manage grundfos_productos" ON public.grundfos_productos
  FOR ALL TO authenticated USING (public.is_staff_admin()) WITH CHECK (public.is_staff_admin());

DROP POLICY IF EXISTS "Admins manage grundfos_config" ON public.grundfos_config;
CREATE POLICY "Admins manage grundfos_config" ON public.grundfos_config
  FOR ALL TO authenticated USING (public.is_staff_admin()) WITH CHECK (public.is_staff_admin());

-- 7) Pedidos manuales: un adicional suelto (concepto libre) puede llevar
--    el día y una nota. Ambas opcionales; los productos de siempre no las usan.
ALTER TABLE public.grundfos_productos ADD COLUMN IF NOT EXISTS fecha date;
ALTER TABLE public.grundfos_productos ADD COLUMN IF NOT EXISTS nota  text;
