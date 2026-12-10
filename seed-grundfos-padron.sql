-- ============================================================================
-- GRUNDFOS — seed del padrón (grundfos_personas + grundfos_identificadores).
-- Correr en Supabase → SQL Editor DESPUÉS de supabase-grundfos.sql.
-- Re-ejecutable: no duplica. Una persona se reconoce por su nombre (sin
-- distinguir mayúsculas ni espacios); si ya existe, se actualizan grupo, DNI,
-- cargo y se reactiva.
--
-- Identificadores ya NORMALIZADOS como los compara el parser del TXT
-- (lib/grundfos/core.ts):
--   teléfono → solo dígitos, sin el 51 inicial  (ej. "+51 951 210 877" → 951210877)
--   handle   → minúsculas, sin "~" ni "@", sin tildes (ej. "~IRON.RULES" → iron.rules)
-- Un identificador que ya existe (tipo + valor) no se toca.
-- ============================================================================

BEGIN;

CREATE TEMP TABLE _seed_personas (nombre text, grupo text, dni text, cargo text) ON COMMIT DROP;
INSERT INTO _seed_personas (nombre, grupo, dni, cargo) VALUES
    ('CESAR UGARTE', 'gpe', '46210345', NULL),
    ('CINDY BRIONES', 'gpe', '47446369', NULL),
    ('CRISTINA QUINTO', 'gpe', NULL, NULL),
    ('DAVID GOMEZ', 'gpe', NULL, NULL),
    ('ELVIN ESPINOZA', 'gpe', '46139959', NULL),
    ('FELIPE SOSA', 'gpe', '42578788', NULL),
    ('FRANK SOLIS', 'gpe', '41570688', NULL),
    ('JESSICA SOLANO', 'gpe', '70519373', NULL),
    ('JOHANA PANTA', 'gpe', '72501641', NULL),
    ('JORGE GARCIA', 'gpe', '10159267', NULL),
    ('JOSE CARLOS CASTAÑEDA', 'gpe', '5642171', NULL),
    ('JUAN DE LA CRUZ', 'gpe', '74544927', NULL),
    ('JOSUE SOTOMAYOR', 'gpe', '46144241', NULL),
    ('JULIO TUESTA', 'gpe', '42156496', NULL),
    ('LEYDI BUSTAMANTE', 'gpe', '42764196', NULL),
    ('ROY CERRON', 'gpe', '72204759', NULL),
    ('CONSUELO MESONES', 'externo', NULL, NULL),
    ('JOSEPH LUJAN', 'externo', NULL, NULL),
    ('CARLOS AÑASCO', 'lider', NULL, 'COUNTRY DIRECTOR'),
    ('CAROLINA CASAS', 'lider', NULL, 'CSSC'),
    ('BERNARDO RIAÑO', 'lider', NULL, 'OPS'),
    ('LUIS PRIETO', 'lider', NULL, 'SERVICE'),
    ('ALEXANDRA GUTIERREZ', 'lider', NULL, 'OPS'),
    ('MARCELA LAVERDE', 'lider', NULL, 'FINANZAS');

-- Actualiza los que ya existen (por nombre)
UPDATE public.grundfos_personas p
SET grupo = s.grupo,
    dni = COALESCE(s.dni, p.dni),
    cargo = COALESCE(s.cargo, p.cargo),
    activo = true
FROM _seed_personas s
WHERE upper(btrim(p.nombre)) = upper(btrim(s.nombre));

-- Inserta los que faltan
INSERT INTO public.grundfos_personas (nombre, grupo, dni, cargo, activo)
SELECT s.nombre, s.grupo, s.dni, s.cargo, true
FROM _seed_personas s
WHERE NOT EXISTS (
  SELECT 1 FROM public.grundfos_personas p
  WHERE upper(btrim(p.nombre)) = upper(btrim(s.nombre))
);

-- Identificadores de WhatsApp
CREATE TEMP TABLE _seed_ids (nombre text, tipo text, valor text) ON COMMIT DROP;
INSERT INTO _seed_ids (nombre, tipo, valor) VALUES
    ('CESAR UGARTE', 'telefono', '951210877'), -- 951210877
    ('CINDY BRIONES', 'telefono', '947605746'), -- 947605746
    ('CRISTINA QUINTO', 'telefono', '982470438'), -- 982470438
    ('DAVID GOMEZ', 'telefono', '994815626'), -- 994815626
    ('DAVID GOMEZ', 'telefono', '957056605'), -- 957056605
    ('ELVIN ESPINOZA', 'handle', 'iron.rules'), -- IRON.RULES
    ('FELIPE SOSA', 'telefono', '990090703'), -- 990090703
    ('FRANK SOLIS', 'telefono', '989336276'), -- 989336276
    ('JESSICA SOLANO', 'telefono', '963959535'), -- 963959535
    ('JOHANA PANTA', 'handle', 'grundfosperu_johana'), -- GrundfosPeru_Johana
    ('JORGE GARCIA', 'handle', 'jorge.garcia.wu'), -- jorge.garcia.wu
    ('JOSE CARLOS CASTAÑEDA', 'telefono', '994741288'), -- 994741288
    ('JUAN DE LA CRUZ', 'telefono', '948090468'), -- 948090468
    ('JOSUE SOTOMAYOR', 'telefono', '948619999'), -- 948619999
    ('JOSUE SOTOMAYOR', 'handle', 'jjosuesq'), -- JJosueSQ
    ('JULIO TUESTA', 'handle', 'jctd28'), -- jctd28
    ('LEYDI BUSTAMANTE', 'handle', 'leidyleyssibustamante'), -- LeidyLeyssiBustamante
    ('ROY CERRON', 'handle', 'royfcerron'), -- royfcerron
    ('CONSUELO MESONES', 'handle', 'lkonchy'), -- lKonchy
    ('JOSEPH LUJAN', 'telefono', '931468643')  -- 931468643
;

INSERT INTO public.grundfos_identificadores (persona_id, tipo, valor)
SELECT DISTINCT ON (i.tipo, i.valor) p.id, i.tipo, i.valor
FROM _seed_ids i
JOIN public.grundfos_personas p ON upper(btrim(p.nombre)) = upper(btrim(i.nombre))
ORDER BY i.tipo, i.valor, p.created_at
ON CONFLICT (tipo, valor) DO NOTHING;

COMMIT;

-- Verificación (opcional):
-- SELECT p.grupo, p.nombre, p.dni, p.cargo, string_agg(i.tipo || ':' || i.valor, ', ') AS identificadores
-- FROM public.grundfos_personas p LEFT JOIN public.grundfos_identificadores i ON i.persona_id = p.id
-- GROUP BY p.id ORDER BY p.grupo, p.nombre;
