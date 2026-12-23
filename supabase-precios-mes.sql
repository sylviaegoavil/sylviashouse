-- ============================================================================
-- Precios por mes de productos manuales — RLS de manual_product_type_prices.
-- Correr en Supabase → SQL Editor. Es idempotente (se puede re-correr).
-- SOLO cambia permisos: no crea, modifica ni borra datos.
--
-- La tabla tenía RLS activado y CERO políticas: nadie (salvo service_role) podía
-- leerla ni escribirla. Por eso "Precios por mes" fallaba al guardar, y
-- Facturación / Excel nunca leían el precio del mes (usaban el precio base).
--
-- Lectura: anon + authenticated, igual que las demás tablas de precios
--   (group_prices, manual_product_types: "Allow all"). El Excel la lee sin sesión.
-- Escritura (INSERT/UPDATE): solo administradores activos, con el patrón de
--   public.is_staff_admin() (supabase-documentos.sql / supabase-grundfos.sql).
--
-- Meses ya facturados: el código solo usa filas con effective_from >= 2026-12-01
-- y solo para meses >= diciembre 2026 (lib/product-prices.ts). Abrir la lectura
-- NO cambia ningún mes anterior (la fila vieja de 2026-04-01 se ignora).
-- Requiere que public.is_staff_admin() ya exista (ya está creada).
-- ============================================================================

DROP POLICY IF EXISTS "Read manual_product_type_prices" ON public.manual_product_type_prices;
CREATE POLICY "Read manual_product_type_prices" ON public.manual_product_type_prices
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins insert manual_product_type_prices" ON public.manual_product_type_prices;
CREATE POLICY "Admins insert manual_product_type_prices" ON public.manual_product_type_prices
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff_admin());

DROP POLICY IF EXISTS "Admins update manual_product_type_prices" ON public.manual_product_type_prices;
CREATE POLICY "Admins update manual_product_type_prices" ON public.manual_product_type_prices
  FOR UPDATE TO authenticated
  USING (public.is_staff_admin())
  WITH CHECK (public.is_staff_admin());

-- Verificación (solo lectura):
-- SELECT policyname, cmd, roles, qual, with_check FROM pg_policies
-- WHERE schemaname = 'public' AND tablename = 'manual_product_type_prices';
