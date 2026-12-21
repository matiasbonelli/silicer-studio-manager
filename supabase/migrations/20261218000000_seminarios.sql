-- Seminarios: tablas, reglas de cupo y funciones públicas.
--
-- Reglas (mismas que las inscripciones a talleres, ver EnrollmentsManager):
--   * status:         pending | contacted | confirmed | cancelled
--   * payment_status: pending | deposit (señado) | paid (pagado)
--   * Una inscripción SIN seña NO ocupa lugar. Ocupa lugar solo si tiene seña o
--     pago total y no está cancelada. Cancelar libera el lugar (la seña no se devuelve:
--     queda registrada en la inscripción).
--   * El cupo se valida en el servidor, en el momento de registrar la seña (trigger),
--     así que dos personas no pueden quedarse con el último lugar a la vez.

-- 1. Tablas ---------------------------------------------------------------------

CREATE TABLE public.seminarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  nombre text NOT NULL,
  bajada text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  precio numeric NOT NULL CHECK (precio >= 0),        -- por persona
  sena numeric NOT NULL CHECK (sena >= 0),            -- por persona
  cupo integer NOT NULL CHECK (cupo > 0),
  activo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);

CREATE TABLE public.seminario_inscripciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seminario_id uuid NOT NULL REFERENCES public.seminarios(id),
  first_name text NOT NULL,
  last_name text NOT NULL,
  phone text NOT NULL,
  lugares integer NOT NULL CHECK (lugares >= 1),
  tiene_restricciones boolean NOT NULL DEFAULT false,
  restricciones text,
  acepta_contacto boolean NOT NULL DEFAULT false,
  -- Montos al momento de inscribirse (si después cambia el precio, no los pisa)
  precio_total numeric NOT NULL,
  sena_total numeric NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'contacted', 'confirmed', 'cancelled')),
  payment_status text NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'deposit', 'paid')),
  -- Total cobrado hasta ahora (seña + saldo). Saldo = precio_total - payment_amount.
  payment_amount numeric NOT NULL DEFAULT 0,
  payment_date timestamptz,
  payment_notes text,
  notes text,                                          -- notas internas
  whatsapp_status text NOT NULL DEFAULT 'pending'
    CHECK (whatsapp_status IN ('pending', 'sent', 'failed')),
  whatsapp_error text,
  whatsapp_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT tiene_restricciones OR length(trim(COALESCE(restricciones, ''))) > 0)
);

CREATE INDEX seminario_inscripciones_seminario_idx
  ON public.seminario_inscripciones (seminario_id, created_at DESC);

CREATE TRIGGER update_seminarios_updated_at
  BEFORE UPDATE ON public.seminarios
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_seminario_inscripciones_updated_at
  BEFORE UPDATE ON public.seminario_inscripciones
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2. Seguridad: solo admin lee/edita. La web pública usa solo las funciones de abajo.
--    (Las restricciones alimentarias pueden ser datos de salud: nunca salen de acá
--    hacia la web pública.)

ALTER TABLE public.seminarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seminario_inscripciones ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage seminarios"
  ON public.seminarios FOR ALL
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can manage seminario_inscripciones"
  ON public.seminario_inscripciones FOR ALL
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- 3. Lugares ocupados (solo con seña o pago total, no cancelados) ---------------

CREATE OR REPLACE FUNCTION public.seminario_lugares_ocupados(p_seminario_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(SUM(lugares), 0)::integer
  FROM public.seminario_inscripciones
  WHERE seminario_id = p_seminario_id
    AND status <> 'cancelled'
    AND payment_status IN ('deposit', 'paid');
$$;

-- Función interna: no se expone a la web pública ni al panel.
REVOKE EXECUTE ON FUNCTION public.seminario_lugares_ocupados(uuid) FROM PUBLIC, anon, authenticated;

-- 4. Trigger de cupo: al registrar una seña (o reactivar una cancelada, o cambiar la
--    cantidad de lugares) se bloquea el seminario y se verifica que entren. ----------

CREATE OR REPLACE FUNCTION public.check_seminario_cupo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cupo integer;
  v_ocupados integer;
BEGIN
  IF NEW.status <> 'cancelled' AND NEW.payment_status IN ('deposit', 'paid') THEN
    IF TG_OP = 'INSERT'
       OR OLD.status = 'cancelled'
       OR OLD.payment_status NOT IN ('deposit', 'paid')
       OR OLD.lugares <> NEW.lugares
       OR OLD.seminario_id <> NEW.seminario_id THEN

      -- Bloquea la fila del seminario: las confirmaciones simultáneas se hacen en fila.
      SELECT cupo INTO v_cupo
      FROM public.seminarios
      WHERE id = NEW.seminario_id
      FOR UPDATE;

      SELECT COALESCE(SUM(lugares), 0) INTO v_ocupados
      FROM public.seminario_inscripciones
      WHERE seminario_id = NEW.seminario_id
        AND id <> NEW.id
        AND status <> 'cancelled'
        AND payment_status IN ('deposit', 'paid');

      IF v_ocupados + NEW.lugares > v_cupo THEN
        RAISE EXCEPTION 'No quedan lugares suficientes: quedan % de %',
          GREATEST(v_cupo - v_ocupados, 0), v_cupo;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER seminario_inscripciones_check_cupo
  BEFORE INSERT OR UPDATE ON public.seminario_inscripciones
  FOR EACH ROW EXECUTE FUNCTION public.check_seminario_cupo();

-- 5. Datos públicos del seminario (sin datos de inscriptos) -----------------------
--    Con slug: ese seminario si está activo. Sin slug: el próximo activo con fecha
--    futura (lo usa la barra de aviso de la landing). Devuelve null si no hay.

CREATE OR REPLACE FUNCTION public.get_seminario_publico(p_slug text DEFAULT NULL)
RETURNS json
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT json_build_object(
    'id', s.id,
    'slug', s.slug,
    'nombre', s.nombre,
    'bajada', s.bajada,
    'starts_at', s.starts_at,
    'ends_at', s.ends_at,
    'precio', s.precio,
    'sena', s.sena,
    'cupo', s.cupo,
    'lugares_disponibles', GREATEST(s.cupo - public.seminario_lugares_ocupados(s.id), 0)
  )
  FROM public.seminarios s
  WHERE s.activo
    AND (
      (p_slug IS NOT NULL AND s.slug = p_slug)
      OR (p_slug IS NULL AND s.starts_at > now())
    )
  ORDER BY s.starts_at
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.get_seminario_publico(text) TO anon, authenticated;

-- 6. Inscripción desde la web pública ---------------------------------------------
--    Precio y seña se calculan acá con los valores de la base: lo que mande el
--    navegador no cuenta. La inscripción entra sin seña (no ocupa lugar todavía).

CREATE OR REPLACE FUNCTION public.submit_seminario_inscripcion(
  p_slug text,
  p_first_name text,
  p_last_name text,
  p_phone text,
  p_lugares integer,
  p_tiene_restricciones boolean,
  p_restricciones text,
  p_acepta_contacto boolean,
  p_website text DEFAULT NULL -- honeypot: los bots lo completan, las personas no
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sem public.seminarios%ROWTYPE;
  v_phone text;
  v_digits text;
  v_disponibles integer;
  v_restricciones text;
  v_id uuid;
BEGIN
  -- Honeypot: respondemos "ok" falso para no darle pistas al bot.
  IF p_website IS NOT NULL AND trim(p_website) <> '' THEN
    RETURN json_build_object('success', true, 'inscripcion_id', gen_random_uuid());
  END IF;

  -- Bloqueamos el seminario para que dos envíos simultáneos no se pisen.
  SELECT * INTO v_sem
  FROM public.seminarios
  WHERE slug = p_slug AND activo AND starts_at > now()
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN json_build_object('success', false, 'message', 'Este seminario no está disponible');
  END IF;

  IF p_first_name IS NULL OR length(trim(p_first_name)) < 1 OR length(p_first_name) > 100 THEN
    RETURN json_build_object('success', false, 'message', 'El nombre es requerido');
  END IF;
  IF p_last_name IS NULL OR length(trim(p_last_name)) < 1 OR length(p_last_name) > 100 THEN
    RETURN json_build_object('success', false, 'message', 'El apellido es requerido');
  END IF;

  v_phone := trim(COALESCE(p_phone, ''));
  v_digits := regexp_replace(v_phone, '\D', '', 'g');
  IF length(v_digits) < 8 OR length(v_digits) > 15 THEN
    RETURN json_build_object('success', false, 'message', 'Ingresá un WhatsApp válido');
  END IF;

  IF p_acepta_contacto IS NOT TRUE THEN
    RETURN json_build_object('success', false, 'message', 'Tenés que aceptar que te contactemos por WhatsApp');
  END IF;

  v_restricciones := NULLIF(trim(COALESCE(p_restricciones, '')), '');
  IF p_tiene_restricciones IS TRUE THEN
    IF v_restricciones IS NULL THEN
      RETURN json_build_object('success', false, 'message', 'Contanos cuáles son tus alergias o restricciones');
    END IF;
    IF length(v_restricciones) > 500 THEN
      RETURN json_build_object('success', false, 'message', 'El detalle de alergias es muy largo');
    END IF;
  ELSE
    v_restricciones := NULL;
  END IF;

  -- Rate limit simple: por teléfono y global.
  IF (SELECT count(*) FROM public.seminario_inscripciones
      WHERE created_at > now() - interval '1 hour'
        AND regexp_replace(phone, '\D', '', 'g') = v_digits) >= 5 THEN
    RETURN json_build_object('success', false, 'message', 'Enviaste varias inscripciones seguidas. Escribinos por WhatsApp.');
  END IF;
  IF (SELECT count(*) FROM public.seminario_inscripciones
      WHERE created_at > now() - interval '1 hour') >= 100 THEN
    RETURN json_build_object('success', false, 'message', 'Hay muchas consultas ahora. Probá de nuevo en un rato.');
  END IF;

  v_disponibles := GREATEST(v_sem.cupo - public.seminario_lugares_ocupados(v_sem.id), 0);
  IF v_disponibles <= 0 THEN
    RETURN json_build_object('success', false, 'message', 'Cupo completo');
  END IF;
  IF p_lugares IS NULL OR p_lugares < 1 OR p_lugares > v_disponibles THEN
    RETURN json_build_object('success', false, 'message',
      format('Elegí entre 1 y %s lugares', v_disponibles));
  END IF;

  INSERT INTO public.seminario_inscripciones (
    seminario_id, first_name, last_name, phone, lugares,
    tiene_restricciones, restricciones, acepta_contacto,
    precio_total, sena_total
  )
  VALUES (
    v_sem.id, trim(p_first_name), trim(p_last_name), v_phone, p_lugares,
    p_tiene_restricciones IS TRUE, v_restricciones, true,
    v_sem.precio * p_lugares, v_sem.sena * p_lugares
  )
  RETURNING id INTO v_id;

  RETURN json_build_object('success', true, 'inscripcion_id', v_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_seminario_inscripcion(text, text, text, text, integer, boolean, text, boolean, text)
  TO anon, authenticated;

-- 7. Primer seminario ---------------------------------------------------------------
--    Se carga INACTIVO: no aparece en la web hasta que se active a propósito, con
--      UPDATE public.seminarios SET activo = true WHERE slug = 'ceramica-y-arqueologia';
--    Jueves 7 de enero de 2027, 18:00 a 22:00 (hora de Argentina, UTC-3).

INSERT INTO public.seminarios (slug, nombre, bajada, starts_at, ends_at, precio, sena, cupo, activo)
VALUES (
  'ceramica-y-arqueologia',
  'Cerámica y Arqueología',
  'Un viaje al pasado',
  '2027-01-07 18:00:00-03',
  '2027-01-07 22:00:00-03',
  75000,
  37500,
  10,
  false
);
